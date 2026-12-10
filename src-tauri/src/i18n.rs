//! Strings em pt-BR geradas pelo Rust (bandeja e validações).

pub const TRAY_TOOLTIP: &str = "clickUp-task-tracker";
pub const TRAY_NO_TIMER: &str = "Nenhum timer rodando";
pub const TRAY_PAUSE: &str = "Pausar";
pub const TRAY_RESUME: &str = "Retomar";
pub const TRAY_OPEN: &str = "Abrir";
pub const TRAY_SYNC: &str = "Sincronizar";
pub const TRAY_QUIT: &str = "Sair";

pub const ERR_TOKEN_PREFIX: &str = "O token pessoal do ClickUp começa com pk_.";
pub const ERR_UNKNOWN_TEAM: &str = "Workspace não encontrado para esta conta.";
pub const ERR_UNKNOWN_ACCOUNT: &str = "Conta não encontrada.";
pub const ERR_TASK_NOT_FOUND: &str = "Tarefa não encontrada. Sincronize e tente de novo.";
pub const ERR_NO_LAST_TASK: &str = "Nenhuma tarefa recente para retomar.";
pub const ERR_SHORTCUT: &str = "Atalho inválido ou já usado por outro programa";
pub const ERR_WEEKLY_HOURS: &str = "A carga semanal deve ficar entre 1 e 168 horas.";
pub const ERR_WORKDAYS: &str = "Escolha ao menos um dia útil.";

pub fn err_unknown_status(status: &str) -> String {
    format!("O status \"{status}\" não existe na lista desta tarefa.")
}

pub const ERR_RELOGIN: &str =
    "O ClickUp recusou o token (inválido ou revogado). Entre novamente com um novo token em Contas.";
