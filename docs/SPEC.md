# clickUp-task-tracker — Especificação v1

App de system tray (Tauri v2) conectado ao ClickUp para acompanhar as tarefas atribuídas ao usuário, controlar o timer e ver horas do dia/semana/mês.

Status: especificação acordada em 2026-12-09. Plano de implementação: [docs/superpowers/plans/2026-12-10-clickup-task-tracker-v1.md](superpowers/plans/2026-12-10-clickup-task-tracker-v1.md).

## 1. Produto e distribuição

- **Nome:** clickUp-task-tracker (repo homônimo, privado por enquanto).
  - Se o repo/app virar público, revisar o uso da marca "ClickUp" no nome (brand guidelines do ClickUp).
- **Público:** inicialmente o autor e colegas; no futuro, qualquer pessoa/empresa.
- **Plataformas:** Linux, Windows e macOS (`.dmg` universal: Intel + Apple Silicon).
- **Distribuição:** GitHub Releases via `tauri-action`, disparado por tags `v*`.
  - Linux: `.AppImage` e `.deb`.
  - Windows: `.exe` (NSIS) e `.msi`.
  - macOS: `.dmg` universal.
- **Auto-update:** `tauri-plugin-updater`, assinado com chave do updater do Tauri.
- **Sem code signing / notarização** no v1. O README documenta:
  - Windows: aviso do SmartScreen → "Executar mesmo assim".
  - macOS: Ajustes → Privacidade e Segurança → "Abrir mesmo assim", ou `xattr -dr com.apple.quarantine /Applications/<App>.app`.
- **Idioma:** pt-BR, com strings centralizadas em arquivo de i18n.

## 2. Autenticação e contas

- **v1: apenas Personal API Token** (`pk_...`, obtido em ClickUp → Settings → Apps).
  - Na tela de login, o botão OAuth aparece desabilitado ("em breve").
- **OAuth2 fica para v2**, com uma função serverless que guarda o `client_secret` e faz a troca code → token.
  - Motivo: o `client_id`/`client_secret` pertencem ao app, não ao usuário. O ClickUp não suporta PKCE, então embutir o secret no binário o exporia.
- **Múltiplas contas** salvas; **uma ativa por vez**; troca via "Trocar conta".
- **Um workspace (team) ativo por conta** (um token pode enxergar vários).
- **Token** guardado no cofre do SO (Secret Service / Credential Manager / Keychain), nunca no SQLite.

## 3. Arquitetura

- **Frontend:** React 19 + Vite + Tailwind 4, reaproveitando o design system e as três telas do protótipo (Login, Minhas Tarefas, Pill flutuante).
- **Backend:** Rust (Tauri v2).
  - Todas as chamadas à API do ClickUp acontecem no Rust (sem CORS, token fora do webview).
  - O React fala com o Rust apenas via `invoke`/eventos.
- **Persistência:** SQLite via `rusqlite`, para configuração por conta e cache de tarefas, status e time entries.
- **Limpeza do protótipo:** remover barra de troca de telas, referências ao Gemini/AI Studio, `metadata.json`, dados mock, `localStorage` e status fixos.

## 4. Tarefas

- **Listadas:** tarefas em que o usuário logado é **assignee** no workspace ativo, incluindo subtarefas.
- **Tarefas fechadas** ficam ocultas por padrão; um filtro permite exibi-las.
- **Filtros:**
  - **Status:** união dos nomes de status de todas as listas, agrupados sem diferenciar maiúsculas/minúsculas, com a cor do ClickUp.
  - **Lista / Space.**
  - **Busca por texto.**
- **Ordenação:**
  1. Tarefa com timer rodando fixada no topo.
  2. Agrupamento por tipo de status: open → custom → closed (este último só se visível).
  3. Dentro do grupo: `date_updated` mais recente primeiro.
- **Abrir no ClickUp:** ícone na tarefa abre a URL dela no navegador (somente leitura).

### 4.1 O que o app pode e não pode fazer

| Pode | Não pode |
|---|---|
| Ler tarefas atribuídas ao usuário | Criar tarefas |
| Alterar o status da tarefa | Editar campos da tarefa (título, descrição, datas etc.) |
| Iniciar/parar timer | Excluir tarefas |
| Ler time entries do usuário | Mudar responsável/proprietário |
| Abrir a tarefa no navegador | Criar status |

- **Troca de status:** o menu mostra **apenas os status da lista daquela tarefa**, na ordem do ClickUp.
  - Chamada: `PUT /task/{id}` enviando somente `{ status }`.

## 5. Timer e horas

- **Fonte da verdade:** o ClickUp. O SQLite é só cache.
- **Iniciar:** `POST /team/{team_id}/time_entries/start` com a task.
  - O cronômetro na tela é **local**: `agora − start` retornado pela API. Não há polling por segundo.
- **Pausar:** `POST /team/{team_id}/time_entries/stop`.
  - O ClickUp calcula a duração; o app não envia tempo.
  - No ClickUp não existe "pausa": cada retomada cria uma nova time entry.
- **Trocar de tarefa com timer rodando:** para a atual e inicia a nova automaticamente, sem confirmação (o ClickUp permite um timer por usuário).
- **Status fechado** não para o timer; quem para é o usuário.
- **Time entry:** sem descrição, sem tags; billable no padrão do workspace.
- **Timer rodando em tarefa onde o usuário não é assignee** (iniciado fora do app): ignorado pela UI. Ao dar play em outra tarefa, o ClickUp encerra esse timer naturalmente.

### 5.1 Horas e metas

- **Horas de hoje, semana e mês:** calculadas a partir das **time entries do usuário no ClickUp** no workspace ativo. Incluem horas lançadas pelo navegador ou celular.
- **Semana** começa na segunda-feira; **fuso** do usuário no ClickUp.
- **Configuração por conta:** meta semanal de horas e dias úteis.
  - Meta diária = meta semanal ÷ nº de dias úteis.
  - Meta mensal = meta diária × dias úteis do mês.
- **UI:** dia, semana e mês exibem "feito / meta" com barra de progresso.

## 6. Sincronização e offline

- **Polling de tarefas e horas:** a cada 60 s com a janela aberta e a cada 5 min com ela oculta, mais botão "Sincronizar".
- **Timer atual** (`GET /team/{team_id}/time_entries/current`): a cada 30 s, para detectar timer iniciado/parado em outro lugar.
- **Rate limit:** 100 req/min por token nos planos Free/Unlimited/Business. O cliente deve respeitar `429` com backoff.
- **Sem webhooks** (app desktop não tem URL pública).
- **Offline:**
  - Mostra dados do cache com aviso "sem conexão — dados de HH:MM".
  - Desabilita play/pause e troca de status.
  - **Sem fila** de ações offline.

## 7. Interface desktop

- **Bandeja (system tray):** ícone na área de notificação.
  - Menu: tarefa atual + tempo, pausar/retomar, abrir, sincronizar, sair.
  - No Linux, o clique no ícone só abre o menu (limitação do Tauri/libappindicator); a janela abre pelo item "Abrir" ou pelo atalho global.
- **Janela principal:** fechar oculta na bandeja, não encerra o app.
- **Iniciar com o sistema:** ligado por padrão, desativável.
- **Atalho global** para abrir a janela (padrão `Ctrl+Alt+T`, configurável).
- **Pill flutuante:** janela pequena, sempre no topo, arrastável.
  - Visível enquanto houver timer rodando, com pausar/retomar.
  - Lembra a posição; pode ser desligada nas configurações.

## 8. Qualidade e CI

- **Rust:** `cargo test`, com cliente da API testado contra `wiremock` e testes do cache SQLite.
- **Frontend:** Vitest para cálculo de períodos/metas e para o relógio do timer.
- **CI (GitHub Actions):** `tsc --noEmit`, `cargo test` e `vitest` em todo push; build de release só em tags `v*`.

## 9. Fora do escopo

**Não teremos:**
- Detecção de inatividade.
- Lembrete de "nenhum timer rodando no horário de trabalho".

**v2:**
- OAuth2 (com função serverless).
- Lançamento manual de horas.
- Editar/apagar time entries.
- Relatórios exportáveis.
- Descrição na time entry.
- Assinatura de código / notarização.
