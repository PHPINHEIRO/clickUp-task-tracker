use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use tokio::sync::Notify;

use crate::clickup::client::ClickUpClient;
use crate::clickup::error::ApiError;
use crate::clickup::models::ApiStatus;
use crate::domain::*;
use crate::error::AppError;
use crate::i18n as t;
use crate::secrets::SecretStore;
use crate::store::Store;

#[cfg(test)]
mod tests;

const DAY_MS: i64 = 86_400_000;
/// Cobre o mês corrente + a semana que começou no mês anterior.
const ENTRY_WINDOW_MS: i64 = 40 * DAY_MS;

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

struct Runtime {
    online: bool,
    /// Quantas chamadas a `refresh` estão em andamento ou esperando a atual (`syncing` = `> 0`).
    refreshes: u32,
    /// A busca em andamento é completa (`full`).
    full_in_flight: bool,
    last_error: Option<String>,
}

/// Avisa a interface que o estado mudou (ex.: `syncing` ligou ou desligou).
type ChangeHook = Box<dyn Fn() + Send + Sync>;

struct Ctx {
    client: ClickUpClient,
    account_id: i64,
    team_id: String,
}

pub struct Engine {
    store: Mutex<Store>,
    secrets: Box<dyn SecretStore>,
    base_url: String,
    runtime: Mutex<Runtime>,
    /// Token em memória por conta (nunca vai para SQLite, snapshot ou webview).
    tokens: Mutex<HashMap<i64, String>>,
    /// Serializa buscar+gravar o timer atual contra as ações de iniciar/parar.
    timer_lock: tokio::sync::Mutex<()>,
    /// Uma sincronização por vez; as demais esperam e reaproveitam o resultado.
    refresh_lock: tokio::sync::Mutex<()>,
    on_change: OnceLock<ChangeHook>,
    pub wake: Notify,
}

/// Mantém `syncing` ligado enquanto houver `refresh` pendente, mesmo se o futuro for cancelado.
struct SyncingGuard<'a>(&'a Engine);

impl<'a> SyncingGuard<'a> {
    fn new(engine: &'a Engine) -> Self {
        let first = {
            let mut rt = engine.runtime();
            rt.refreshes += 1;
            rt.refreshes == 1
        };
        if first {
            engine.changed();
        }
        Self(engine)
    }
}

impl Drop for SyncingGuard<'_> {
    fn drop(&mut self) {
        let last = {
            let mut rt = self.0.runtime();
            rt.refreshes -= 1;
            rt.refreshes == 0
        };
        if last {
            self.0.changed();
        }
    }
}

impl Engine {
    pub fn new(store: Store, secrets: Box<dyn SecretStore>, base_url: &str) -> Self {
        Self {
            store: Mutex::new(store),
            secrets,
            base_url: base_url.to_string(),
            runtime: Mutex::new(Runtime {
                online: true,
                refreshes: 0,
                full_in_flight: false,
                last_error: None,
            }),
            tokens: Mutex::new(HashMap::new()),
            timer_lock: tokio::sync::Mutex::new(()),
            refresh_lock: tokio::sync::Mutex::new(()),
            on_change: OnceLock::new(),
            wake: Notify::new(),
        }
    }

    #[cfg(test)]
    pub(crate) fn set_base_url(&mut self, url: &str) {
        self.base_url = url.to_string();
    }

    /// Registra o aviso de mudança de estado (chamado uma vez na inicialização).
    pub fn set_on_change(&self, hook: impl Fn() + Send + Sync + 'static) {
        let _ = self.on_change.set(Box::new(hook));
    }

    fn changed(&self) {
        if let Some(hook) = self.on_change.get() {
            hook();
        }
    }

    // Um pânico com o lock preso não pode derrubar todos os comandos seguintes: o estado
    // guardado aqui continua consistente (cada escrita é uma transação ou um campo simples).
    fn store(&self) -> MutexGuard<'_, Store> {
        self.store.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn runtime(&self) -> MutexGuard<'_, Runtime> {
        self.runtime.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn tokens(&self) -> MutexGuard<'_, HashMap<i64, String>> {
        self.tokens.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Trava o store só se a conta ainda existir: uma busca em andamento não pode regravar
    /// dados de uma conta removida enquanto ela esperava a rede.
    fn live_store(&self, account_id: i64) -> Result<MutexGuard<'_, Store>, AppError> {
        let store = self.store();
        if store.account_exists(account_id)? {
            Ok(store)
        } else {
            Err(AppError::NotLoggedIn)
        }
    }

    fn client(&self, token: &str) -> ClickUpClient {
        ClickUpClient::new(&self.base_url, token)
    }

    fn ctx(&self) -> Result<Ctx, AppError> {
        let account = self
            .store()
            .active_account()?
            .ok_or(AppError::NotLoggedIn)?;
        let team_id = account.active_team_id.clone().ok_or(AppError::NoTeam)?;
        let token = self.token(account.id)?;
        Ok(Ctx {
            client: self.client(&token),
            account_id: account.id,
            team_id,
        })
    }

    fn token(&self, account_id: i64) -> Result<String, AppError> {
        if let Some(token) = self.tokens().get(&account_id) {
            return Ok(token.clone());
        }
        let token = self.secrets.get(account_id)?.ok_or(AppError::NotLoggedIn)?;
        self.tokens().insert(account_id, token.clone());
        Ok(token)
    }

    /// Guarda no estado o resultado de uma tarefa em segundo plano: erros que não são de
    /// rede viram `last_error` (a rede já aparece em `online`); um sucesso limpa.
    fn record<T>(&self, result: &Result<T, AppError>) {
        let mut rt = self.runtime();
        match result {
            Ok(_) => rt.last_error = None,
            Err(AppError::NotLoggedIn | AppError::NoTeam) => {}
            Err(AppError::Api(ApiError::Unauthorized)) => {
                rt.last_error = Some(t::ERR_RELOGIN.into())
            }
            Err(e) => rt.last_error = Some(e.to_string()),
        }
    }

    /// Atualiza o estado online conforme o resultado de uma chamada à API.
    fn track<T>(&self, result: Result<T, ApiError>) -> Result<T, AppError> {
        match &result {
            Ok(_) => self.runtime().online = true,
            Err(ApiError::Network(_)) => self.runtime().online = false,
            Err(ApiError::Unauthorized) => self.tokens().clear(),
            Err(_) => {}
        }
        result.map_err(AppError::from)
    }

    fn ensure_online(&self) -> Result<(), AppError> {
        if self.runtime().online {
            Ok(())
        } else {
            Err(AppError::Offline)
        }
    }

    pub fn is_online(&self) -> bool {
        self.runtime().online
    }

    // ---------- contas ----------

    pub async fn login_with_token(&self, token: &str) -> Result<(), AppError> {
        let token = token.trim();
        if !token.starts_with("pk_") {
            return Err(AppError::Invalid(t::ERR_TOKEN_PREFIX.into()));
        }
        let client = self.client(token);
        let user = self.track(client.get_user().await)?;
        let teams = self.track(client.get_teams().await)?;
        self.secrets.set(user.id, token)?;
        self.tokens().remove(&user.id);
        self.runtime().last_error = None;

        let store = self.store();
        store.upsert_account(&NewAccount::from(&user))?;
        store.replace_teams(user.id, &teams.iter().map(Team::from).collect::<Vec<_>>())?;
        store.set_active_account(user.id)?;
        if let [only] = teams.as_slice() {
            store.set_active_team(user.id, &only.id)?;
        }
        Ok(())
    }

    pub fn select_team(&self, team_id: &str) -> Result<(), AppError> {
        let store = self.store();
        let account = store.active_account()?.ok_or(AppError::NotLoggedIn)?;
        if !store.set_active_team(account.id, team_id)? {
            return Err(AppError::Invalid(t::ERR_UNKNOWN_TEAM.into()));
        }
        Ok(())
    }

    pub fn switch_account(&self, account_id: i64) -> Result<(), AppError> {
        let store = self.store();
        if !store.list_accounts()?.iter().any(|a| a.id == account_id) {
            return Err(AppError::Invalid(t::ERR_UNKNOWN_ACCOUNT.into()));
        }
        store.set_active_account(account_id)?;
        Ok(())
    }

    pub fn remove_account(&self, account_id: i64) -> Result<(), AppError> {
        self.secrets.delete(account_id)?;
        self.tokens().remove(&account_id);
        let store = self.store();
        store.remove_account(account_id)?;
        if store.active_account()?.is_none() {
            if let Some(next) = store.list_accounts()?.first() {
                store.set_active_account(next.id)?;
            }
        }
        Ok(())
    }

    pub fn update_settings(&self, settings: &AccountSettings) -> Result<(), AppError> {
        settings.validate().map_err(AppError::Invalid)?;
        let store = self.store();
        let account = store.active_account()?.ok_or(AppError::NotLoggedIn)?;
        store.save_account_settings(account.id, settings)?;
        Ok(())
    }

    pub fn app_setting(&self, key: &str) -> Result<Option<String>, AppError> {
        Ok(self.store().app_setting(key)?)
    }

    pub fn set_app_setting(&self, key: &str, value: &str) -> Result<(), AppError> {
        Ok(self.store().set_app_setting(key, value)?)
    }

    // ---------- sincronização ----------

    pub async fn refresh(&self, full: bool) -> Result<(), AppError> {
        let ctx = self.ctx()?;
        let _syncing = SyncingGuard::new(self);
        // Já há uma busca em andamento: espera ela terminar e reaproveita o resultado
        // (só refaz se esta pediu a busca completa e a anterior não era).
        let _turn = match self.refresh_lock.try_lock() {
            Ok(turn) => turn,
            Err(_) => {
                let covered = !full || self.runtime().full_in_flight;
                let turn = self.refresh_lock.lock().await;
                if covered {
                    return Ok(());
                }
                turn
            }
        };
        self.runtime().full_in_flight = full;
        let result = self.refresh_inner(&ctx, full).await;
        self.record(&result);
        result
    }

    async fn refresh_inner(&self, ctx: &Ctx, full: bool) -> Result<(), AppError> {
        let mut spaces = self.track(ctx.client.get_spaces(&ctx.team_id).await)?;
        let api_tasks = self.track(
            ctx.client
                .get_assigned_tasks(&ctx.team_id, ctx.account_id)
                .await,
        )?;

        // A listagem omite alguns spaces (privados, de convidado, arquivados): busca cada um
        // dos ausentes uma única vez. Falha que não seja de sessão/limite/rede só deixa o nome vazio.
        let missing: BTreeSet<&str> = api_tasks
            .iter()
            .map(|t| t.space.id.as_str())
            .filter(|id| !spaces.iter().any(|s| s.id == *id))
            .collect();
        let mut extra = Vec::new();
        for id in missing {
            match ctx.client.get_space(id).await {
                Ok(space) => {
                    self.track(Ok(()))?;
                    extra.push(space);
                }
                // 401 aqui é "sem acesso a este space" (o ClickUp responde assim por recurso), não token
                // inválido: não pode derrubar o refresh nem mostrar o aviso de login.
                Err(e @ (ApiError::RateLimited | ApiError::Network(_))) => {
                    self.track::<()>(Err(e))?;
                }
                Err(_) => {}
            }
        }
        spaces.extend(extra);

        let space_names: HashMap<&str, &str> = spaces
            .iter()
            .map(|s| (s.id.as_str(), s.name.as_str()))
            .collect();
        let space_statuses: HashMap<&str, &Vec<ApiStatus>> = spaces
            .iter()
            .map(|s| (s.id.as_str(), &s.statuses))
            .collect();

        let tasks: Vec<Task> = api_tasks
            .iter()
            .map(|t| {
                Task::from_api(
                    t,
                    space_names.get(t.space.id.as_str()).copied().unwrap_or(""),
                )
            })
            .collect();

        let known = self.store().known_list_ids(ctx.account_id)?;
        let lists: BTreeMap<String, String> = tasks
            .iter()
            .map(|t| (t.list_id.clone(), t.space_id.clone()))
            .collect();
        for (list_id, space_id) in &lists {
            if !full && known.contains(list_id) {
                continue;
            }
            let mut statuses = self.track(ctx.client.get_list_statuses(list_id).await)?;
            if statuses.is_empty() {
                statuses = space_statuses
                    .get(space_id.as_str())
                    .map(|v| (*v).clone())
                    .unwrap_or_default();
            }
            let mapped: Vec<Status> = statuses.iter().map(Status::from).collect();
            self.live_store(ctx.account_id)?.replace_list_statuses(
                ctx.account_id,
                list_id,
                &mapped,
            )?;
        }

        self.live_store(ctx.account_id)?
            .replace_tasks(ctx.account_id, &ctx.team_id, &tasks)?;
        self.refresh_entries(ctx).await?;
        self.live_store(ctx.account_id)?
            .set_last_sync(ctx.account_id, &ctx.team_id, now_ms())?;
        Ok(())
    }

    async fn refresh_entries(&self, ctx: &Ctx) -> Result<(), AppError> {
        let _guard = self.timer_lock.lock().await;
        self.refresh_entries_locked(ctx).await
    }

    /// Exige `timer_lock` já adquirido pelo chamador.
    async fn refresh_entries_locked(&self, ctx: &Ctx) -> Result<(), AppError> {
        let now = now_ms();
        let entries = self.track(
            ctx.client
                .time_entries(&ctx.team_id, now - ENTRY_WINDOW_MS, now)
                .await,
        )?;
        let current = self.track(ctx.client.current_timer(&ctx.team_id).await)?;
        let store = self.live_store(ctx.account_id)?;
        store.replace_time_entries(
            ctx.account_id,
            &ctx.team_id,
            &entries.iter().map(TimeEntry::from).collect::<Vec<_>>(),
        )?;
        store.set_current_timer(
            ctx.account_id,
            &ctx.team_id,
            current.as_ref().map(CurrentTimer::from).as_ref(),
        )?;
        Ok(())
    }

    /// Retorna `true` se o timer atual mudou (iniciado/parado em outro lugar).
    pub async fn poll_current(&self) -> Result<bool, AppError> {
        let result = self.poll_current_inner().await;
        self.record(&result);
        result
    }

    async fn poll_current_inner(&self) -> Result<bool, AppError> {
        let ctx = self.ctx()?;
        let _guard = self.timer_lock.lock().await;
        let current = self.track(ctx.client.current_timer(&ctx.team_id).await)?;
        let new = current.as_ref().map(CurrentTimer::from);
        let store = self.live_store(ctx.account_id)?;
        let old = store.sync_state(ctx.account_id, &ctx.team_id)?.current;
        let changed = old.as_ref().map(|c| &c.entry_id) != new.as_ref().map(|c| &c.entry_id);
        if changed {
            store.set_current_timer(ctx.account_id, &ctx.team_id, new.as_ref())?;
        }
        Ok(changed)
    }

    // ---------- ações ----------

    pub async fn start_timer(&self, task_id: &str) -> Result<(), AppError> {
        self.ensure_online()?;
        let ctx = self.ctx()?;
        let _guard = self.timer_lock.lock().await;
        let current = self
            .store()
            .sync_state(ctx.account_id, &ctx.team_id)?
            .current;
        if current.as_ref().and_then(|c| c.task_id.as_deref()) == Some(task_id) {
            return Ok(());
        }
        // Para qualquer timer (inclusive um iniciado fora do app). Erro HTTP = nada rodando.
        match ctx.client.stop_timer(&ctx.team_id).await {
            Ok(()) | Err(ApiError::Http { .. }) => {}
            Err(e) => return self.track(Err(e)),
        }
        self.track(ctx.client.start_timer(&ctx.team_id, task_id).await)?;
        self.refresh_entries_locked(&ctx).await
    }

    pub async fn stop_timer(&self) -> Result<(), AppError> {
        self.ensure_online()?;
        let ctx = self.ctx()?;
        let _guard = self.timer_lock.lock().await;
        match ctx.client.stop_timer(&ctx.team_id).await {
            Ok(()) | Err(ApiError::Http { .. }) => {}
            Err(e) => return self.track(Err(e)),
        }
        self.refresh_entries_locked(&ctx).await
    }

    pub async fn resume(&self) -> Result<(), AppError> {
        let ctx = self.ctx()?;
        let last = {
            let store = self.store();
            let last = store
                .sync_state(ctx.account_id, &ctx.team_id)?
                .last_task_id
                .ok_or_else(|| AppError::Invalid(t::ERR_NO_LAST_TASK.into()))?;
            // Só retoma tarefa da lista do usuário (SPEC §5), nunca uma tarefa alheia ou sumida.
            if !store
                .tasks(ctx.account_id, &ctx.team_id)?
                .iter()
                .any(|t| t.id == last)
            {
                return Err(AppError::Invalid(t::ERR_NO_LAST_TASK.into()));
            }
            last
        };
        self.start_timer(&last).await
    }

    pub async fn set_task_status(&self, task_id: &str, status: &str) -> Result<(), AppError> {
        self.ensure_online()?;
        let ctx = self.ctx()?;
        let target = {
            let store = self.store();
            let task = store
                .tasks(ctx.account_id, &ctx.team_id)?
                .into_iter()
                .find(|t| t.id == task_id)
                .ok_or_else(|| AppError::Invalid(t::ERR_TASK_NOT_FOUND.into()))?;
            let wanted = status.trim().to_lowercase();
            store
                .list_statuses(ctx.account_id)?
                .remove(&task.list_id)
                .unwrap_or_default()
                .into_iter()
                .find(|s| s.name.to_lowercase() == wanted)
                .ok_or_else(|| AppError::Invalid(t::err_unknown_status(status)))?
        };
        self.track(ctx.client.update_task_status(task_id, &target.name).await)?;
        self.live_store(ctx.account_id)?.update_task_status(
            ctx.account_id,
            &ctx.team_id,
            task_id,
            &target,
            now_ms(),
        )?;
        Ok(())
    }

    // ---------- leitura ----------

    pub fn snapshot(&self) -> Result<Snapshot, AppError> {
        let store = self.store();
        let (online, syncing, last_error) = {
            let rt = self.runtime();
            (rt.online, rt.refreshes > 0, rt.last_error.clone())
        };
        let active = store.active_account()?;
        let mut snap = Snapshot {
            accounts: store.list_accounts()?,
            active_account: active.clone(),
            teams: vec![],
            settings: AccountSettings::default(),
            app_settings: AppSettings {
                shortcut: store
                    .app_setting(SHORTCUT_KEY)?
                    .unwrap_or_else(|| DEFAULT_SHORTCUT.into()),
            },
            tasks: vec![],
            list_statuses: HashMap::new(),
            time_entries: vec![],
            current_timer: None,
            last_task_id: None,
            online,
            syncing,
            last_sync_at: None,
            last_error,
        };
        if let Some(account) = active {
            snap.teams = store.teams(account.id)?;
            snap.settings = store.account_settings(account.id)?;
            if let Some(team) = &account.active_team_id {
                snap.tasks = store.tasks(account.id, team)?;
                snap.list_statuses = store.list_statuses(account.id)?;
                snap.time_entries = store.time_entries(account.id, team)?;
                let state = store.sync_state(account.id, team)?;
                snap.current_timer = state.current;
                snap.last_task_id = state
                    .last_task_id
                    .filter(|id| snap.tasks.iter().any(|t| &t.id == id));
                snap.last_sync_at = state.last_sync_at;
            }
        }
        Ok(snap)
    }
}
