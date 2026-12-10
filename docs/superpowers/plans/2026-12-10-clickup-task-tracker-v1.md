# clickUp-task-tracker v1 — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa a tarefa. Os passos usam checkbox (`- [ ]`) para acompanhamento.

**Objetivo:** transformar o protótipo React (Login, Minhas Tarefas, Pill) em um app de bandeja Tauri v2 conectado ao ClickUp, conforme `docs/SPEC.md`.

**Arquitetura:** o Rust (Tauri v2) faz todas as chamadas à API do ClickUp, guarda o token no cofre do SO e mantém um cache SQLite. Um `Engine` sem dependência do Tauri concentra as regras (login, sincronização, timer, status) e é testado com `wiremock`. A camada `app/` do Rust liga o Engine ao Tauri (comandos, evento `snapshot`, loops de polling, bandeja, pill, atalho). O React só lê um `Snapshot` completo (via `invoke('get_snapshot')` e evento `snapshot`) e chama comandos; os cálculos de horas/metas e a ordenação/filtros ficam em funções puras testadas com Vitest.

**Stack:** Tauri 2, Rust (reqwest + rustls, tokio, rusqlite bundled, keyring 3, thiserror, wiremock), React 19, Vite 8, Tailwind 4, TypeScript, Vitest, date-fns 4 + @date-fns/tz, GitHub Actions + tauri-action, Docker (devcontainer para desenvolvimento, Dockerfile próprio para release Linux).

## Restrições globais

Valem para todas as tarefas.

- Plataformas: Linux (`.AppImage`, `.deb`), Windows (`.exe` NSIS, `.msi`), macOS (`.dmg` universal).
- **Ambiente isolado em Docker.** Rust, Node e as bibliotecas de sistema do Tauri **não** são instalados no host. Todo comando de `npm`, `cargo`, `npx tauri` etc. deste plano roda **dentro do devcontainer** (`.devcontainer/`). Quem executa o plano fora do container usa `devcontainer exec --workspace-folder . <comando>` (CLI dos devcontainers) ou um terminal aberto no container.
- **Duas imagens, dois propósitos.** `.devcontainer/Dockerfile` (desenvolvimento): toolchain completa + tudo o que os testes e a verificação manual usam (Xvfb, DBus, Secret Service, `secret-tool`, clippy, rustfmt). `Dockerfile.release` (build de release Linux): só o necessário para compilar e empacotar, sem ferramentas de teste. As `dev-dependencies` do Cargo (wiremock etc.) não entram no `tauri build` por natureza, e o npm do release usa `npm ci --omit=dev` (ver Tarefa 0, Passo 4).
- A imagem de release só gera os pacotes Linux e serve para build **local**. O release oficial (Tarefa 14) e o CI rodam em runners nativos do GitHub Actions, para os três sistemas, sem Docker.
- Idioma da UI: pt-BR. Strings do frontend em `src/i18n/pt-BR.ts`; strings visíveis geradas pelo Rust (bandeja, erros de validação) em `src-tauri/src/i18n.rs`. As mensagens de `AppError` ficam nos atributos `#[error]` de `src-tauri/src/error.rs`, também em pt-BR.
- Autenticação v1: só Personal API Token (`pk_...`). Botão OAuth aparece desabilitado com "Em breve".
- O token nunca vai para o SQLite nem para o webview depois do login; fica no cofre do SO (serviço `clickup-task-tracker`, usuário = id do usuário ClickUp).
- Toda chamada HTTP ao ClickUp é feita no Rust. Base: `https://api.clickup.com/api/v2`. Header `Authorization: <token>` (sem `Bearer`).
- O app **não** cria, exclui nem edita campos de tarefas, exceto `PUT /task/{id}` com corpo **apenas** `{ "status": "<nome>" }`.
- Time entries: sem descrição, sem tags, sem `billable` (fica o padrão do workspace).
- Polling: tarefas + horas a cada 60 s com a janela principal visível e 300 s com ela oculta; timer atual a cada 30 s. `429` → backoff usando `X-RateLimit-Reset`, até 3 tentativas.
- Offline: mostra cache com "Sem conexão — dados de HH:MM", desabilita play/pause e troca de status, sem fila.
- Semana começa na segunda; fuso = `timezone` do usuário no ClickUp (fallback: fuso do SO).
- Atalho global padrão: `Ctrl+Alt+T`.
- Fora do escopo: detecção de inatividade, lembretes, OAuth, lançamento manual, edição de time entries, relatórios, assinatura de código.

## Decisões tomadas neste plano (a SPEC não fixava)

1. **Status `done`.** O ClickUp tem os tipos `open`, `custom`, `done` e `closed`. Ordem de agrupamento: `open → custom → done → closed`. Só `closed` fica oculto por padrão.
2. **Janela de time entries:** o Rust busca os últimos 40 dias (cobre o mês corrente mais a semana que começou no mês anterior). O recorte por hoje/semana/mês é feito no frontend, no fuso do usuário.
3. **Troca de tarefa com timer rodando:** o Rust sempre chama `stop` antes de `start` e ignora erro HTTP do `stop` (nada rodando). Depois relê as entries e o timer atual.
4. **Statuses de cada lista:** vêm de `GET /list/{id}`. Se vierem vazios, usa os statuses do space (`GET /team/{id}/space`). São buscados só para listas novas; "Sincronizar" refaz todas.
5. **"Retomar"** (bandeja, dock e pill) reinicia o timer na última tarefa que teve timer (`last_task_id` no SQLite).
6. **Fontes locais:** Inter, Plus Jakarta Sans, Sometype Mono e Material Symbols passam a vir de pacotes npm, não do Google Fonts, para funcionar offline.
7. **Autostart** é ativado na primeira execução só em build de release (`cfg!(not(debug_assertions))`), para não registrar o binário de dev.
8. **Updater e repositório privado:** o endpoint `releases/latest/download/latest.json` só funciona com releases públicas. Enquanto o repo for privado, o auto-update não acha atualizações (o app segue funcionando). Ver Tarefa 14.

## Estrutura de arquivos

```
src-tauri/
  Cargo.toml, build.rs, tauri.conf.json, capabilities/default.json, icons/
  src/
    main.rs                 # chama lib::run
    lib.rs                  # Builder do Tauri: plugins, setup, comandos
    error.rs                # AppError (serializa como string)
    i18n.rs                 # strings pt-BR do Rust
    domain.rs               # tipos enviados ao front (Snapshot, Task...) + conversões da API
    secrets.rs              # SecretStore: KeyringStore (SO) e MemorySecretStore (testes)
    clickup/{mod,error,models,client,tests}.rs   # cliente HTTP do ClickUp
    store/{mod,accounts,cache,tests}.rs + schema_v1.sql  # SQLite
    engine/{mod,tests}.rs   # regras: login, refresh, timer, status, snapshot
    app/{mod,commands,notify,loops,windows,tray,shortcut}.rs  # cola com o Tauri
src/
  main.tsx                  # escolhe MainApp ou PillApp pelo label da janela
  i18n/pt-BR.ts
  lib/{types,api,timer,periods,tasks}.ts (+ *.test.ts)
  hooks/{useSnapshot,useNow}.ts
  components/{MaterialIcon,IconButton,AppHeader,Banner,GoalMeter,TimerDock,StatusMenu,TaskCard,TaskFilterBar,Toggle,FloatingPill,UpdateBanner}.tsx
  views/{LoginView,TeamPickerView,AccountsView,TasksView,SettingsView}.tsx
  windows/{MainApp,PillApp}.tsx
.github/workflows/{ci,release}.yml
.devcontainer/{Dockerfile,devcontainer.json}   # ambiente de desenvolvimento
Dockerfile.release, .dockerignore               # build de release Linux
scripts/tauri-apt-deps.txt                      # única lista de pacotes apt do build do Tauri (Dockerfiles e workflows leem daqui)
scripts/release-linux.sh                        # chama o Dockerfile.release e extrai os pacotes
```

Removidos ao longo do plano: `metadata.json`, `src/App.tsx`, `src/types.ts`, `src/data/initialState.ts`, `src/components/LoginTrayView.tsx`, `src/components/TaskTrackerTrayView.tsx`.

## Ordem das tarefas

| # | Tarefa | Depende de |
|---|---|---|
| 0 | Ambiente: devcontainer e Dockerfile de release | — |
| 1 | Limpeza do protótipo, fontes locais, Vitest, `lib/timer.ts` | 0 |
| 2 | Scaffold do Tauri v2 | 1 |
| 3 | `lib/periods.ts` (horas e metas) | 1 |
| 4 | `lib/tasks.ts` (filtros, ordenação, status) | 1 |
| 5 | Rust: cliente ClickUp | 2 |
| 6 | Rust: domínio + SQLite | 5 |
| 7 | Rust: cofre + Engine | 6 |
| 8 | Rust: comandos, evento `snapshot`, loops | 7 |
| 9 | Front: tipos, API, hooks, i18n, componentes | 3, 4, 8 |
| 10 | Front: telas e MainApp | 9 |
| 11 | Rust: bandeja, fechar→ocultar, instância única, atalho, autostart | 10 |
| 12 | Front: tela de Configurações | 11 |
| 13 | Pill flutuante | 11 |
| 14 | CI, release, updater, README | 13 |

---

### Tarefa 0: Ambiente em Docker (devcontainer + Dockerfile de release)

**Arquivos:**
- Criar: `.devcontainer/Dockerfile`, `.devcontainer/devcontainer.json`, `Dockerfile.release`, `.dockerignore`, `scripts/tauri-apt-deps.txt`, `scripts/release-linux.sh`
- Modificar: `.gitignore`

**Interfaces:**
- Produz: um container de desenvolvimento com Node 24, Rust estável e as bibliotecas do Tauri; uma imagem de release que só compila e empacota o Linux. Nada é instalado no host além do Docker (e do VS Code com a extensão Dev Containers, ou a CLI `@devcontainers/cli`).
- Base das duas imagens: Ubuntu 22.04. É a mesma base dos runners `ubuntu-22.04` do CI e usa a glibc mais antiga suportada, o que deixa o `.AppImage` rodar em mais distros.

- [ ] **Passo 0: `scripts/tauri-apt-deps.txt` (fonte única dos pacotes apt)**

Um pacote por linha, só o que o **build** do Tauri precisa. Os dois Dockerfiles e os dois workflows leem este arquivo; para adicionar ou remover uma lib, edite só ele. Pacotes exclusivos do desenvolvimento (Xvfb, DBus, keyring, git, sudo) ficam no `.devcontainer/Dockerfile`; utilitários do próprio Dockerfile (`ca-certificates`, `curl`, `file`) ficam em cada Dockerfile.

```
build-essential
pkg-config
patchelf
libwebkit2gtk-4.1-dev
libxdo-dev
libssl-dev
libayatana-appindicator3-dev
librsvg2-dev
libdbus-1-dev
```

- [ ] **Passo 1: `.devcontainer/Dockerfile` (desenvolvimento)**

```dockerfile
FROM ubuntu:22.04

ARG DEBIAN_FRONTEND=noninteractive
ARG NODE_MAJOR=24
ARG RUST_VERSION=stable
ARG USER_UID=1000
ARG USER_GID=1000

# Bibliotecas do Tauri: vêm da lista única do repositório.
# Extras só de desenvolvimento: xvfb (janela sem monitor), dbus-x11 + gnome-keyring +
# libsecret-tools (cofre de senhas e `secret-tool`).
COPY scripts/tauri-apt-deps.txt /tmp/tauri-apt-deps.txt
RUN apt-get update \
    && xargs -a /tmp/tauri-apt-deps.txt apt-get install -y --no-install-recommends \
    && apt-get install -y --no-install-recommends \
      ca-certificates curl wget file git sudo \
      xvfb dbus-x11 gnome-keyring libsecret-tools libgl1-mesa-dri fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# Rust em /usr/local para qualquer usuário usar; o usuário `dev` escreve em CARGO_HOME.
ENV RUSTUP_HOME=/usr/local/rustup \
    CARGO_HOME=/usr/local/cargo \
    PATH=/usr/local/cargo/bin:$PATH
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
      | sh -s -- -y --profile minimal --default-toolchain "${RUST_VERSION}" -c clippy -c rustfmt \
    && chmod -R a+rwX "${RUSTUP_HOME}" "${CARGO_HOME}"

RUN groupadd --gid "${USER_GID}" dev \
    && useradd --uid "${USER_UID}" --gid "${USER_GID}" -m -s /bin/bash dev \
    && echo "dev ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/dev

USER dev
WORKDIR /workspace
```

- [ ] **Passo 2: `.devcontainer/devcontainer.json`**

O app é uma janela GTK. Para vê-la no seu desktop, o container usa o X11 do host (no Wayland, o XWayland), o barramento DBus da sessão (bandeja e cofre de senhas reais) e `/dev/dri` (renderização). Os caches do Cargo, o `target/` e o `node_modules/` ficam em volumes nomeados: o build fica rápido e o host não recebe lixo.

```jsonc
{
  "name": "clickup-task-tracker",
  "build": { "dockerfile": "Dockerfile", "context": ".." },
  "workspaceFolder": "/workspace",
  "workspaceMount": "source=${localWorkspaceFolder},target=/workspace,type=bind",
  "remoteUser": "dev",
  "updateRemoteUserUID": true,
  "initializeCommand": "xhost +SI:localuser:$USER || true",
  "runArgs": ["--device=/dev/dri"],
  "containerEnv": {
    "DISPLAY": "${localEnv:DISPLAY}",
    "DBUS_SESSION_BUS_ADDRESS": "unix:path=/run/user/1000/bus",
    "WEBKIT_DISABLE_DMABUF_RENDERER": "1"
  },
  "mounts": [
    "source=/tmp/.X11-unix,target=/tmp/.X11-unix,type=bind",
    "source=${localEnv:XDG_RUNTIME_DIR}/bus,target=/run/user/1000/bus,type=bind",
    "source=clickup-tt-cargo,target=/usr/local/cargo/registry,type=volume",
    "source=clickup-tt-target,target=/workspace/src-tauri/target,type=volume",
    "source=clickup-tt-node-modules,target=/workspace/node_modules,type=volume"
  ],
  "postCreateCommand": "sudo chown -R dev:dev /workspace/node_modules /workspace/src-tauri/target /usr/local/cargo/registry",
  "customizations": {
    "vscode": {
      "extensions": ["rust-lang.rust-analyzer", "tauri-apps.tauri-vscode", "bradlc.vscode-tailwindcss", "vitest.explorer"]
    }
  }
}
```

Observações:
- `/run/user/1000/bus` assume UID 1000 no host (confira com `id -u`; se for outro, troque os dois lugares).
- `updateRemoteUserUID` alinha o UID do `dev` ao seu, então os arquivos do projeto não ficam com dono errado.
- Se a janela abrir em branco ou o WebKit cair por causa do sandbox (bubblewrap) dentro do container, adicione `"WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS": "1"` em `containerEnv`. Só para desenvolvimento.

- [ ] **Passo 3: `.dockerignore`**

```
.git
node_modules
dist
src-tauri/target
src-tauri/gen
docs
design
*.log
.env*
```

- [ ] **Passo 4: `Dockerfile.release` (só o necessário para compilar e empacotar o Linux)**

Sem Xvfb, DBus, Secret Service, `git`, clippy ou rustfmt. O `cargo`/`tauri build` não compila `dev-dependencies`. As ferramentas de teste do npm ficam fora: o `npm ci --omit=dev` só instala `dependencies`, e a regra do projeto é que **tudo o que o build precisa fica em `dependencies`** (vite, plugins, tailwindcss, `@tauri-apps/cli`) e `devDependencies` guarda só o que não faz parte do build (vitest, typescript, `@types/*`). A chave de assinatura entra como *secret* do BuildKit: não fica em camada da imagem nem em `ENV`.

```dockerfile
# syntax=docker/dockerfile:1.7
FROM ubuntu:22.04 AS build

ARG DEBIAN_FRONTEND=noninteractive
ARG NODE_MAJOR=24
ARG RUST_VERSION=stable

COPY scripts/tauri-apt-deps.txt /tmp/tauri-apt-deps.txt
RUN apt-get update \
    && xargs -a /tmp/tauri-apt-deps.txt apt-get install -y --no-install-recommends \
    && apt-get install -y --no-install-recommends ca-certificates curl file \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

ENV RUSTUP_HOME=/usr/local/rustup \
    CARGO_HOME=/usr/local/cargo \
    PATH=/usr/local/cargo/bin:$PATH \
    APPIMAGE_EXTRACT_AND_RUN=1 \
    NO_STRIP=true
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
      | sh -s -- -y --profile minimal --default-toolchain "${RUST_VERSION}"

WORKDIR /app

# Dependências do npm primeiro, para aproveitar o cache de camadas.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund

COPY . .

RUN --mount=type=secret,id=tauri_key \
    --mount=type=secret,id=tauri_pass \
    --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/app/src-tauri/target \
    export TAURI_SIGNING_PRIVATE_KEY="$(cat /run/secrets/tauri_key)" \
    && export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat /run/secrets/tauri_pass)" \
    && npx tauri build --bundles appimage,deb \
    && mkdir -p /out \
    && cp -r src-tauri/target/release/bundle/. /out/

# Estágio final só com os pacotes: `--output` extrai isto para uma pasta do host.
FROM scratch AS artifacts
COPY --from=build /out/ /
```

- [ ] **Passo 5: `scripts/release-linux.sh`**

Gera `.AppImage`, `.deb` e as `.sig` em `src-tauri/target/release/bundle/`, o mesmo lugar onde o `tauri build` os deixaria. É para uso local; o release oficial não passa por aqui.

```bash
#!/usr/bin/env bash
# Build de release Linux dentro do Docker. Requer as variáveis de assinatura do updater.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${TAURI_SIGNING_PRIVATE_KEY:?defina TAURI_SIGNING_PRIVATE_KEY (conteúdo da chave)}"
: "${TAURI_SIGNING_PRIVATE_KEY_PASSWORD:?defina TAURI_SIGNING_PRIVATE_KEY_PASSWORD}"
export TAURI_SIGNING_PRIVATE_KEY TAURI_SIGNING_PRIVATE_KEY_PASSWORD

DOCKER_BUILDKIT=1 docker build \
  -f Dockerfile.release \
  --target artifacts \
  --secret id=tauri_key,env=TAURI_SIGNING_PRIVATE_KEY \
  --secret id=tauri_pass,env=TAURI_SIGNING_PRIVATE_KEY_PASSWORD \
  --output type=local,dest=src-tauri/target/release/bundle \
  .
```

Run: `chmod +x scripts/release-linux.sh`

- [ ] **Passo 6: conferir o `.gitignore`** — nada novo a ignorar; `src-tauri/target/` já cobre a saída do release.

Run: `grep -n "src-tauri/target" .gitignore`
Esperado: uma linha `src-tauri/target/`.

- [ ] **Passo 7: subir o container (manual, feita pelo usuário)**

No VS Code: **Dev Containers: Reopen in Container**. Ou, pela CLI:

```bash
npm i -g @devcontainers/cli   # só se for usar a CLI; é a única coisa global que o plano pede no host
devcontainer up --workspace-folder .
devcontainer exec --workspace-folder . bash
```

(Se preferir não instalar nada de Node no host, use o VS Code.)

- [ ] **Passo 8: verificar o ambiente (dentro do container)**

```bash
cargo --version && rustc --version && node --version && npm --version
pkg-config --modversion webkit2gtk-4.1
xvfb-run -a true && echo xvfb-ok
echo "DISPLAY=$DISPLAY"; ls /run/user/1000/bus
```

Esperado: `cargo 1.x`, `node v24.x`, uma versão do `webkit2gtk-4.1` (2.x), `xvfb-ok`, `DISPLAY` preenchido e o socket do DBus listado. No host, `cargo --version` continua dando `command not found`.

- [ ] **Passo 9: commit**

```bash
git add .devcontainer Dockerfile.release .dockerignore scripts/tauri-apt-deps.txt scripts/release-linux.sh
git commit -m "chore: ambiente isolado com devcontainer e Dockerfile de release"
```

O `Dockerfile.release` só é exercitado de ponta a ponta na Tarefa 14, quando o app e o `package-lock.json` já existem.

---

### Tarefa 1: Limpeza do protótipo, fontes locais, Vitest e `lib/timer.ts`

**Arquivos:**
- Remover: `metadata.json`
- Modificar: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `README.md`
- Criar: `src/lib/timer.ts`, `src/lib/timer.test.ts`

**Interfaces:**
- Produz: `elapsedSeconds(startMs, nowMs): number`, `formatTime(seconds): string` (`HH:MM:SS`), `formatHm(seconds): string` (`4h30`), `formatGoalHours(hours): string` (`08h`, `7,5h`), `formatClock(ms, tz): string` (`HH:MM`).

O protótipo continua rodando nesta tarefa; `App.tsx` e os componentes antigos só saem na Tarefa 10.

- [ ] **Passo 1: dependências e scripts**

```bash
rm metadata.json
npm pkg set name=clickup-task-tracker version=0.1.0
npm pkg set scripts.dev="vite" scripts.build="vite build" scripts.lint="tsc --noEmit" scripts.test="vitest run" scripts.tauri="tauri"
npm pkg delete scripts.clean
npm i @fontsource/inter @fontsource/plus-jakarta-sans @fontsource/sometype-mono material-symbols
npm i -D vitest
npm i tailwindcss   # o build precisa dele: sai de devDependencies e vai para dependencies
ls node_modules/@fontsource/sometype-mono/500.css node_modules/material-symbols/outlined.css
```

Esperado: os dois arquivos existem. Se `@fontsource/sometype-mono` não existir no npm, troque por `@fontsource/jetbrains-mono` aqui, no `src/main.tsx` e em `--font-mono` do `src/index.css`.

- [ ] **Passo 2: `vite.config.ts`** (sem o código do AI Studio)

```ts
/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: { target: 'es2022', sourcemap: !!process.env.TAURI_ENV_DEBUG },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
```

- [ ] **Passo 3: `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["vite/client"],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "isolatedModules": true,
    "moduleDetection": "force",
    "jsx": "react-jsx",
    "allowImportingTsExtensions": true,
    "noEmit": true
  },
  "include": ["src", "vite.config.ts"]
}
```

- [ ] **Passo 4: `index.html`** (sem Google Fonts, sem metatags de site)

```html
<!doctype html>
<html lang="pt-BR" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>clickUp-task-tracker</title>
  </head>
  <body class="bg-surface text-on-surface font-body antialiased">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Passo 5: `src/main.tsx`** (importa as fontes locais)

```tsx
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/sometype-mono/400.css';
import '@fontsource/sometype-mono/500.css';
import '@fontsource/sometype-mono/600.css';
import 'material-symbols/outlined.css';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
```

- [ ] **Passo 6: `README.md` provisório** (a versão final vem na Tarefa 14)

```markdown
# clickUp-task-tracker

App de bandeja (Tauri v2) para acompanhar tarefas do ClickUp, controlar o timer e ver horas do dia, da semana e do mês.

Especificação: [docs/SPEC.md](docs/SPEC.md). Plano: [docs/superpowers/plans/2026-12-10-clickup-task-tracker-v1.md](docs/superpowers/plans/2026-12-10-clickup-task-tracker-v1.md).
```

- [ ] **Passo 7: teste que falha — `src/lib/timer.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { elapsedSeconds, formatClock, formatGoalHours, formatHm, formatTime } from './timer';

describe('elapsedSeconds', () => {
  it('conta segundos inteiros desde o início', () => {
    expect(elapsedSeconds(1_000, 4_500)).toBe(3);
  });
  it('nunca fica negativo (relógio adiantado no servidor)', () => {
    expect(elapsedSeconds(10_000, 4_000)).toBe(0);
  });
});

describe('formatTime', () => {
  it('formata HH:MM:SS', () => {
    expect(formatTime(3725)).toBe('01:02:05');
    expect(formatTime(-5)).toBe('00:00:00');
  });
});

describe('formatHm', () => {
  it('formata horas e minutos compactos', () => {
    expect(formatHm(0)).toBe('0h00');
    expect(formatHm(3660)).toBe('1h01');
    expect(formatHm(16200)).toBe('4h30');
  });
});

describe('formatGoalHours', () => {
  it('usa dois dígitos para inteiros e vírgula para decimais', () => {
    expect(formatGoalHours(8)).toBe('08h');
    expect(formatGoalHours(184)).toBe('184h');
    expect(formatGoalHours(7.5)).toBe('7,5h');
  });
});

describe('formatClock', () => {
  it('mostra HH:MM no fuso pedido', () => {
    expect(formatClock(Date.parse('2026-12-10T18:05:00Z'), 'America/Sao_Paulo')).toBe('15:05');
  });
});
```

- [ ] **Passo 8: rodar e ver falhar**

Run: `npm test`
Esperado: FAIL — `Failed to resolve import "./timer"`.

- [ ] **Passo 9: implementar `src/lib/timer.ts`**

```ts
export function elapsedSeconds(startMs: number, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - startMs) / 1000));
}

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = String(Math.floor(safe / 3600)).padStart(2, '0');
  const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
}

export function formatHm(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  return `${hrs}h${mins}`;
}

export function formatGoalHours(hours: number): string {
  if (Number.isInteger(hours)) return `${String(hours).padStart(2, '0')}h`;
  return `${hours.toFixed(1).replace('.', ',')}h`;
}

export function formatClock(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(ms);
}
```

- [ ] **Passo 10: rodar testes, tipos e build**

Run: `npm test && npm run lint && npm run build`
Esperado: 1 arquivo de teste, todos PASS; `tsc` sem erros; build gera `dist/`.

- [ ] **Passo 11: commit**

```bash
git add -A
git commit -m "chore: limpa resquícios do AI Studio, fontes locais e Vitest"
```

---

### Tarefa 2: Scaffold do Tauri v2

**Arquivos:**
- Criar (via CLI e depois sobrescrever): `src-tauri/Cargo.toml`, `src-tauri/build.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, `src-tauri/src/main.rs`, `src-tauri/src/lib.rs`, `src-tauri/icons/*`
- Modificar: `package.json` (dependências), `.gitignore`

**Interfaces:**
- Produz: crate `clickup-task-tracker` com lib `clickup_task_tracker_lib` e `pub fn run()`; janela `main` (400×760, começa oculta e é exibida no setup).

- [ ] **Passo 1: CLI e API do Tauri**

```bash
npm i @tauri-apps/api@^2 @tauri-apps/plugin-opener@^2
npm i @tauri-apps/cli@^2   # sem -D: o build de release (npm ci --omit=dev) precisa da CLI
npx tauri init --ci \
  --app-name clickUp-task-tracker \
  --window-title clickUp-task-tracker \
  --frontend-dist ../dist \
  --dev-url http://localhost:1420 \
  --before-dev-command "npm run dev" \
  --before-build-command "npm run build"
```

Esperado: pasta `src-tauri/` com `Cargo.toml`, `tauri.conf.json`, `src/`, `icons/`, `capabilities/`.

- [ ] **Passo 2: sobrescrever `src-tauri/Cargo.toml`**

```toml
[package]
name = "clickup-task-tracker"
version = "0.1.0"
description = "App de bandeja para acompanhar tarefas e timer do ClickUp"
edition = "2021"

[lib]
name = "clickup_task_tracker_lib"
crate-type = ["staticlib", "cdylib", "rlib"]

[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = ["tray-icon", "macos-private-api"] }
tauri-plugin-opener = "2"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
```

- [ ] **Passo 3: `src-tauri/build.rs`**

```rust
fn main() {
    tauri_build::build()
}
```

- [ ] **Passo 4: `src-tauri/src/main.rs`**

```rust
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    clickup_task_tracker_lib::run()
}
```

- [ ] **Passo 5: `src-tauri/src/lib.rs`** (mínimo; cresce nas Tarefas 8, 11, 13 e 14)

```rust
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                window.show()?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o aplicativo");
}
```

- [ ] **Passo 6: `src-tauri/tauri.conf.json`**

```json
{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "clickUp-task-tracker",
  "version": "../package.json",
  "identifier": "com.phpinheiro.clickup-task-tracker",
  "build": {
    "beforeDevCommand": "npm run dev",
    "devUrl": "http://localhost:1420",
    "beforeBuildCommand": "npm run build",
    "frontendDist": "../dist"
  },
  "app": {
    "macOSPrivateApi": true,
    "windows": [
      {
        "label": "main",
        "title": "clickUp-task-tracker",
        "width": 400,
        "height": 760,
        "minWidth": 360,
        "minHeight": 520,
        "visible": false,
        "center": true
      }
    ],
    "security": {
      "csp": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src ipc: http://ipc.localhost ws://localhost:1420"
    }
  },
  "bundle": {
    "active": true,
    "targets": ["appimage", "deb", "nsis", "msi", "dmg", "app"],
    "icon": [
      "icons/32x32.png",
      "icons/128x128.png",
      "icons/128x128@2x.png",
      "icons/icon.icns",
      "icons/icon.ico"
    ]
  }
}
```

- [ ] **Passo 7: `src-tauri/capabilities/default.json`**

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "description": "Permissões das janelas do app",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "opener:default",
    {
      "identifier": "opener:allow-open-url",
      "allow": [{ "url": "https://app.clickup.com/*" }]
    }
  ]
}
```

- [ ] **Passo 8: `.gitignore`** — garantir a linha `src-tauri/target/` (já existe) e adicionar:

```
src-tauri/gen/schemas/
```

- [ ] **Passo 9: compilar e abrir**

Run: `cargo build --manifest-path src-tauri/Cargo.toml`
Esperado: `Finished`.

Run: `npm run tauri dev`
Esperado: abre uma janela de 400×760 mostrando o protótipo. Feche com Ctrl+C no terminal.

- [ ] **Passo 10: commit**

```bash
git add -A
git commit -m "feat: scaffold do Tauri v2"
```

---
### Tarefa 3: `lib/types.ts` e `lib/periods.ts` (horas e metas)

**Arquivos:**
- Criar: `src/lib/types.ts`, `src/lib/periods.ts`, `src/lib/periods.test.ts`

**Interfaces:**
- Produz (`types.ts`, espelho exato do `Snapshot` serializado pelo Rust na Tarefa 6):

```ts
export interface Account { id: number; username: string; email: string; color: string | null; timezone: string | null; activeTeamId: string | null; activeTeamName: string | null }
export interface Team { id: string; name: string }
export interface AccountSettings { weeklyHours: number; workdays: number[]; showPill: boolean } // workdays: 1=seg … 7=dom
export interface AppSettings { shortcut: string }
export interface Status { name: string; color: string | null; kind: string; orderindex: number }
export interface Task { id: string; name: string; url: string; status: Status; listId: string; listName: string; spaceId: string; spaceName: string; dateUpdated: number; parentId: string | null }
export interface TimeEntry { id: string; taskId: string | null; start: number; end: number | null; duration: number }
export interface CurrentTimer { entryId: string; taskId: string | null; taskName: string | null; start: number }
export interface Snapshot { accounts: Account[]; activeAccount: Account | null; teams: Team[]; settings: AccountSettings; appSettings: AppSettings; tasks: Task[]; listStatuses: Record<string, Status[]>; timeEntries: TimeEntry[]; currentTimer: CurrentTimer | null; lastTaskId: string | null; online: boolean; syncing: boolean; lastSyncAt: number | null; lastError: string | null }
export type Runner = (fn: () => Promise<unknown>) => Promise<boolean>;
```

- Produz (`periods.ts`): `periodRanges(nowMs, tz): PeriodRanges`, `computeTotals(entries, current, nowMs, tz): Totals` (segundos), `totalsByTask(entries, current, range, nowMs): Record<string, number>` (segundos), `computeGoals(weeklyHours, workdays, nowMs, tz): Goals` (horas). Tipos `Range { start; end }`, `PeriodRanges { today; week; month }`, `Totals { today; week; month }`, `Goals { daily; weekly; monthly }`.

- [ ] **Passo 1: dependências**

```bash
npm i date-fns@^4 @date-fns/tz@^1
```

- [ ] **Passo 2: criar `src/lib/types.ts`** com exatamente o bloco de tipos acima, um `export` por linha.

- [ ] **Passo 3: teste que falha — `src/lib/periods.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { computeGoals, computeTotals, periodRanges, totalsByTask } from './periods';
import type { CurrentTimer, TimeEntry } from './types';

const TZ = 'America/Sao_Paulo';
const at = (iso: string) => Date.parse(iso);
const NOW = at('2026-12-10T15:00:00-03:00'); // quinta-feira

const entry = (id: string, start: string, end: string, taskId = 'a'): TimeEntry => ({
  id,
  taskId,
  start: at(start),
  end: at(end),
  duration: at(end) - at(start),
});

const ENTRIES: TimeEntry[] = [
  entry('e1', '2026-12-10T09:00:00-03:00', '2026-12-10T10:00:00-03:00'), // hoje 1h
  entry('e2', '2026-12-07T10:00:00-03:00', '2026-12-07T12:00:00-03:00'), // segunda 2h
  entry('e3', '2026-12-09T23:30:00-03:00', '2026-12-10T00:30:00-03:00'), // cruza meia-noite
  entry('e4', '2026-12-02T10:00:00-03:00', '2026-12-02T11:00:00-03:00'), // semana anterior
  entry('e5', '2026-11-30T10:00:00-03:00', '2026-11-30T11:00:00-03:00'), // mês anterior
];

const CURRENT: CurrentTimer = {
  entryId: 'run',
  taskId: 'b',
  taskName: 'B',
  start: at('2026-12-10T14:30:00-03:00'),
};

describe('periodRanges', () => {
  it('usa o fuso do usuário e semana começando na segunda', () => {
    const r = periodRanges(NOW, TZ);
    expect(r.today.start).toBe(at('2026-12-10T00:00:00-03:00'));
    expect(r.today.end).toBe(at('2026-12-11T00:00:00-03:00'));
    expect(r.week.start).toBe(at('2026-12-07T00:00:00-03:00'));
    expect(r.week.end).toBe(at('2026-12-14T00:00:00-03:00'));
    expect(r.month.start).toBe(at('2026-12-01T00:00:00-03:00'));
    expect(r.month.end).toBe(at('2027-01-01T00:00:00-03:00'));
  });

  it('domingo ainda pertence à semana iniciada na segunda', () => {
    const sunday = at('2026-12-13T20:00:00-03:00');
    expect(periodRanges(sunday, TZ).week.start).toBe(at('2026-12-07T00:00:00-03:00'));
  });
});

describe('computeTotals', () => {
  it('soma hoje, semana e mês recortando entradas que cruzam a meia-noite', () => {
    expect(computeTotals(ENTRIES, CURRENT, NOW, TZ)).toEqual({
      today: 7200, // e1 3600 + e3 1800 + timer 1800
      week: 16200, // e1 + e2 7200 + e3 3600 + timer
      month: 19800, // semana + e4
    });
  });

  it('não conta duas vezes o timer que já veio na lista de entries', () => {
    const running: TimeEntry = { id: 'run', taskId: 'b', start: CURRENT.start, end: null, duration: -1 };
    expect(computeTotals([running], CURRENT, NOW, TZ).today).toBe(1800);
  });

  it('o "hoje" depende do fuso', () => {
    const late = [entry('x', '2026-12-10T01:00:00Z', '2026-12-10T02:00:00Z')]; // 22h do dia 9 em SP
    expect(computeTotals(late, null, NOW, TZ).today).toBe(0);
    expect(computeTotals(late, null, NOW, 'UTC').today).toBe(3600);
  });
});

describe('totalsByTask', () => {
  it('agrupa por tarefa dentro do intervalo e ignora entries sem tarefa', () => {
    const today = periodRanges(NOW, TZ).today;
    const withoutTask: TimeEntry = { ...ENTRIES[0], id: 'nt', taskId: null };
    expect(totalsByTask([...ENTRIES, withoutTask], CURRENT, today, NOW)).toEqual({ a: 5400, b: 1800 });
  });
});

describe('computeGoals', () => {
  it('meta diária = semanal ÷ dias úteis; mensal = diária × dias úteis do mês', () => {
    // dezembro/2026: 23 dias de segunda a sexta
    expect(computeGoals(40, [1, 2, 3, 4, 5], NOW, TZ)).toEqual({ daily: 8, weekly: 40, monthly: 184 });
  });

  it('conta sábados quando são dias úteis', () => {
    // + 4 sábados (5, 12, 19, 26) = 27 dias; 36h / 6 dias = 6h/dia
    expect(computeGoals(36, [1, 2, 3, 4, 5, 6], NOW, TZ).monthly).toBe(162);
  });
});
```

- [ ] **Passo 4: rodar e ver falhar**

Run: `npx vitest run src/lib/periods.test.ts`
Esperado: FAIL — `Failed to resolve import "./periods"`.

- [ ] **Passo 5: implementar `src/lib/periods.ts`**

```ts
import { TZDate } from '@date-fns/tz';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  getISODay,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
} from 'date-fns';
import type { CurrentTimer, TimeEntry } from './types';

export interface Range {
  start: number;
  end: number;
}
export interface PeriodRanges {
  today: Range;
  week: Range;
  month: Range;
}
export interface Totals {
  today: number;
  week: number;
  month: number;
}
export interface Goals {
  daily: number;
  weekly: number;
  monthly: number;
}

interface Interval {
  taskId: string | null;
  start: number;
  end: number;
}

export function periodRanges(nowMs: number, tz: string): PeriodRanges {
  const now = new TZDate(nowMs, tz);
  const day = startOfDay(now);
  const week = startOfWeek(now, { weekStartsOn: 1 });
  const month = startOfMonth(now);
  return {
    today: { start: day.getTime(), end: addDays(day, 1).getTime() },
    week: { start: week.getTime(), end: addDays(week, 7).getTime() },
    month: { start: month.getTime(), end: addMonths(month, 1).getTime() },
  };
}

function entryEnd(entry: TimeEntry, nowMs: number): number {
  if (entry.end !== null) return entry.end;
  if (entry.duration >= 0) return entry.start + entry.duration;
  return nowMs; // duração negativa = timer rodando
}

function intervals(entries: TimeEntry[], current: CurrentTimer | null, nowMs: number): Interval[] {
  const list = entries.map((e) => ({ taskId: e.taskId, start: e.start, end: entryEnd(e, nowMs) }));
  if (current && !entries.some((e) => e.id === current.entryId)) {
    list.push({ taskId: current.taskId, start: current.start, end: nowMs });
  }
  return list;
}

function overlapSeconds(i: Interval, r: Range): number {
  return Math.max(0, Math.min(i.end, r.end) - Math.max(i.start, r.start)) / 1000;
}

export function computeTotals(
  entries: TimeEntry[],
  current: CurrentTimer | null,
  nowMs: number,
  tz: string,
): Totals {
  const ranges = periodRanges(nowMs, tz);
  const all = intervals(entries, current, nowMs);
  const sum = (r: Range) => Math.floor(all.reduce((acc, i) => acc + overlapSeconds(i, r), 0));
  return { today: sum(ranges.today), week: sum(ranges.week), month: sum(ranges.month) };
}

export function totalsByTask(
  entries: TimeEntry[],
  current: CurrentTimer | null,
  range: Range,
  nowMs: number,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const i of intervals(entries, current, nowMs)) {
    if (!i.taskId) continue;
    const secs = overlapSeconds(i, range);
    if (secs > 0) result[i.taskId] = Math.floor((result[i.taskId] ?? 0) + secs);
  }
  return result;
}

export function computeGoals(weeklyHours: number, workdays: number[], nowMs: number, tz: string): Goals {
  const daily = weeklyHours / Math.max(1, workdays.length);
  const { month } = periodRanges(nowMs, tz);
  const first = new TZDate(month.start, tz);
  const last = subDays(new TZDate(month.end, tz), 1);
  const workdaysInMonth = eachDayOfInterval({ start: first, end: last }).filter((d) =>
    workdays.includes(getISODay(d)),
  ).length;
  return { daily, weekly: weeklyHours, monthly: daily * workdaysInMonth };
}
```

- [ ] **Passo 6: rodar e ver passar**

Run: `npm test && npm run lint`
Esperado: todos PASS, `tsc` sem erros.

- [ ] **Passo 7: commit**

```bash
git add -A
git commit -m "feat: cálculo de horas e metas por período no fuso do usuário"
```

---

### Tarefa 4: `lib/tasks.ts` (filtros, ordenação, status)

**Arquivos:**
- Criar: `src/lib/tasks.ts`, `src/lib/tasks.test.ts`

**Interfaces:**
- Consome: `Task`, `Status`, `CurrentTimer` de `src/lib/types.ts`.
- Produz:
  - `STATUS_TYPE_ORDER: Record<string, number>`
  - `statusKey(name: string): string`
  - `interface StatusOption { key: string; label: string; color: string | null; kind: string }`
  - `interface TaskFilters { statusKey: string | null; spaceId: string | null; listId: string | null; query: string; showClosed: boolean }` e `DEFAULT_FILTERS`
  - `interface FacetOption { id: string; name: string }`
  - `statusFilterOptions(listStatuses, tasks): StatusOption[]`
  - `filterTasks(tasks, filters): Task[]`
  - `sortTasks(tasks, runningTaskId: string | null): Task[]`
  - `visibleTimer(current: CurrentTimer | null, tasks: Task[]): CurrentTimer | null`
  - `statusesForTask(task, listStatuses): Status[]`
  - `facetOptions(tasks): { spaces: FacetOption[]; lists: (FacetOption & { spaceId: string })[] }`

- [ ] **Passo 1: teste que falha — `src/lib/tasks.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FILTERS,
  facetOptions,
  filterTasks,
  sortTasks,
  statusesForTask,
  statusFilterOptions,
  visibleTimer,
} from './tasks';
import type { Status, Task } from './types';

const st = (name: string, kind: string, orderindex = 0, color: string | null = '#87909e'): Status => ({
  name,
  kind,
  orderindex,
  color,
});

const task = (id: string, status: Status, over: Partial<Task> = {}): Task => ({
  id,
  name: `Tarefa ${id}`,
  url: `https://app.clickup.com/t/${id}`,
  status,
  listId: 'l1',
  listName: 'Sprint',
  spaceId: 's1',
  spaceName: 'Produto',
  dateUpdated: 0,
  parentId: null,
  ...over,
});

const OPEN = st('a fazer', 'open', 0, '#d3d3d3');
const REVIEW = st('Em revisão', 'custom', 1, '#a875ff');
const DONE = st('concluído', 'done', 2);
const CLOSED = st('fechado', 'closed', 3);

describe('statusFilterOptions', () => {
  it('une statuses das listas sem diferenciar maiúsculas e mantém a cor da primeira ocorrência', () => {
    const options = statusFilterOptions(
      {
        l1: [OPEN, REVIEW, CLOSED],
        l2: [st('A FAZER', 'open', 0, '#000000'), st('em revisão', 'custom', 1, '#ffffff')],
      },
      [],
    );
    expect(options).toEqual([
      { key: 'a fazer', label: 'a fazer', color: '#d3d3d3', kind: 'open' },
      { key: 'em revisão', label: 'Em revisão', color: '#a875ff', kind: 'custom' },
      { key: 'fechado', label: 'fechado', color: '#87909e', kind: 'closed' },
    ]);
  });

  it('inclui o status da própria tarefa quando a lista não tem statuses em cache', () => {
    expect(statusFilterOptions({}, [task('a', DONE)]).map((o) => o.key)).toEqual(['concluído']);
  });
});

describe('filterTasks', () => {
  const tasks = [
    task('a', OPEN, { name: 'Revisão do orçamento' }),
    task('b', REVIEW, { spaceId: 's2', listId: 'l2' }),
    task('c', CLOSED),
  ];

  it('esconde fechadas por padrão', () => {
    expect(filterTasks(tasks, DEFAULT_FILTERS).map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('mostra fechadas quando pedido', () => {
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, showClosed: true }).map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });

  it('filtra por status sem diferenciar maiúsculas', () => {
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, statusKey: 'em revisão' }).map((t) => t.id)).toEqual(['b']);
  });

  it('filtra por space e por lista', () => {
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, spaceId: 's2' }).map((t) => t.id)).toEqual(['b']);
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, listId: 'l1' }).map((t) => t.id)).toEqual(['a']);
  });

  it('busca ignorando acentos e maiúsculas', () => {
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, query: 'REVISAO orc' }).map((t) => t.id)).toEqual([]);
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, query: 'REVISAO do orc' }).map((t) => t.id)).toEqual(['a']);
  });
});

describe('sortTasks', () => {
  it('fixa a tarefa com timer no topo, agrupa por tipo e ordena por atualização', () => {
    const tasks = [
      task('closed', CLOSED, { dateUpdated: 900 }),
      task('custom-old', REVIEW, { dateUpdated: 100 }),
      task('open-old', OPEN, { dateUpdated: 100 }),
      task('done', DONE, { dateUpdated: 800 }),
      task('open-new', OPEN, { dateUpdated: 500 }),
      task('running', CLOSED, { dateUpdated: 1 }),
      task('custom-new', REVIEW, { dateUpdated: 700 }),
    ];
    expect(sortTasks(tasks, 'running').map((t) => t.id)).toEqual([
      'running',
      'open-new',
      'open-old',
      'custom-new',
      'custom-old',
      'done',
      'closed',
    ]);
  });
});

describe('visibleTimer', () => {
  const timer = { entryId: 'e', taskId: 'a', taskName: 'A', start: 0 };
  it('mostra o timer de tarefa atribuída', () => {
    expect(visibleTimer(timer, [task('a', OPEN)])).toBe(timer);
  });
  it('ignora timer de tarefa que não está na lista do usuário', () => {
    expect(visibleTimer(timer, [task('b', OPEN)])).toBeNull();
    expect(visibleTimer({ ...timer, taskId: null }, [task('a', OPEN)])).toBeNull();
    expect(visibleTimer(null, [task('a', OPEN)])).toBeNull();
  });
});

describe('statusesForTask', () => {
  it('usa os statuses da lista da tarefa na ordem do ClickUp', () => {
    expect(statusesForTask(task('a', OPEN), { l1: [REVIEW, OPEN] }).map((s) => s.name)).toEqual([
      'a fazer',
      'Em revisão',
    ]);
  });
  it('sem cache da lista, oferece só o status atual', () => {
    expect(statusesForTask(task('a', OPEN), {})).toEqual([OPEN]);
  });
});

describe('facetOptions', () => {
  it('lista spaces e listas únicos em ordem alfabética', () => {
    const tasks = [
      task('a', OPEN, { spaceId: 's2', spaceName: 'Vendas', listId: 'l2', listName: 'Leads' }),
      task('b', OPEN),
      task('c', OPEN),
    ];
    expect(facetOptions(tasks)).toEqual({
      spaces: [
        { id: 's1', name: 'Produto' },
        { id: 's2', name: 'Vendas' },
      ],
      lists: [
        { id: 'l2', name: 'Leads', spaceId: 's2' },
        { id: 'l1', name: 'Sprint', spaceId: 's1' },
      ],
    });
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/tasks.test.ts`
Esperado: FAIL — `Failed to resolve import "./tasks"`.

- [ ] **Passo 3: implementar `src/lib/tasks.ts`**

```ts
import type { CurrentTimer, Status, Task } from './types';

export const STATUS_TYPE_ORDER: Record<string, number> = { open: 0, custom: 1, done: 2, closed: 3 };

const typeRank = (kind: string) => STATUS_TYPE_ORDER[kind] ?? STATUS_TYPE_ORDER.custom;

export const statusKey = (name: string) => name.trim().toLocaleLowerCase('pt-BR');

const normalize = (s: string) =>
  s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');

export interface StatusOption {
  key: string;
  label: string;
  color: string | null;
  kind: string;
}

export interface TaskFilters {
  statusKey: string | null;
  spaceId: string | null;
  listId: string | null;
  query: string;
  showClosed: boolean;
}

export const DEFAULT_FILTERS: TaskFilters = {
  statusKey: null,
  spaceId: null,
  listId: null,
  query: '',
  showClosed: false,
};

export interface FacetOption {
  id: string;
  name: string;
}

export function statusFilterOptions(listStatuses: Record<string, Status[]>, tasks: Task[]): StatusOption[] {
  const map = new Map<string, StatusOption & { order: number }>();
  const add = (s: Status) => {
    const key = statusKey(s.name);
    if (!map.has(key)) map.set(key, { key, label: s.name, color: s.color, kind: s.kind, order: s.orderindex });
  };
  Object.values(listStatuses).flat().forEach(add);
  tasks.forEach((t) => add(t.status));
  return [...map.values()]
    .sort(
      (a, b) =>
        typeRank(a.kind) - typeRank(b.kind) || a.order - b.order || a.label.localeCompare(b.label, 'pt-BR'),
    )
    .map(({ key, label, color, kind }) => ({ key, label, color, kind }));
}

export function filterTasks(tasks: Task[], f: TaskFilters): Task[] {
  const q = normalize(f.query.trim());
  return tasks.filter(
    (t) =>
      (f.showClosed || t.status.kind !== 'closed') &&
      (!f.statusKey || statusKey(t.status.name) === f.statusKey) &&
      (!f.spaceId || t.spaceId === f.spaceId) &&
      (!f.listId || t.listId === f.listId) &&
      (!q || normalize(t.name).includes(q)),
  );
}

export function sortTasks(tasks: Task[], runningTaskId: string | null): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.id === runningTaskId) return -1;
    if (b.id === runningTaskId) return 1;
    return typeRank(a.status.kind) - typeRank(b.status.kind) || b.dateUpdated - a.dateUpdated;
  });
}

export function visibleTimer(current: CurrentTimer | null, tasks: Task[]): CurrentTimer | null {
  if (!current?.taskId) return null;
  return tasks.some((t) => t.id === current.taskId) ? current : null;
}

export function statusesForTask(task: Task, listStatuses: Record<string, Status[]>): Status[] {
  const list = listStatuses[task.listId];
  if (!list || list.length === 0) return [task.status];
  return [...list].sort((a, b) => a.orderindex - b.orderindex);
}

export function facetOptions(tasks: Task[]): {
  spaces: FacetOption[];
  lists: (FacetOption & { spaceId: string })[];
} {
  const spaces = new Map<string, FacetOption>();
  const lists = new Map<string, FacetOption & { spaceId: string }>();
  for (const t of tasks) {
    spaces.set(t.spaceId, { id: t.spaceId, name: t.spaceName });
    lists.set(t.listId, { id: t.listId, name: t.listName, spaceId: t.spaceId });
  }
  const byName = (a: FacetOption, b: FacetOption) => a.name.localeCompare(b.name, 'pt-BR');
  return { spaces: [...spaces.values()].sort(byName), lists: [...lists.values()].sort(byName) };
}
```

Nota sobre o teste de busca: `'REVISAO orc'` não casa porque a busca é por substring contínua (`'revisao do orcamento'` não contém `'revisao orc'`). É o comportamento esperado.

- [ ] **Passo 4: rodar e ver passar**

Run: `npm test && npm run lint`
Esperado: todos PASS.

- [ ] **Passo 5: commit**

```bash
git add -A
git commit -m "feat: filtros, ordenação e statuses das tarefas"
```

---
### Tarefa 5: Rust — cliente da API do ClickUp

**Arquivos:**
- Criar: `src-tauri/src/clickup/mod.rs`, `src-tauri/src/clickup/error.rs`, `src-tauri/src/clickup/models.rs`, `src-tauri/src/clickup/client.rs`, `src-tauri/src/clickup/tests.rs`
- Modificar: `src-tauri/Cargo.toml` (via `cargo add`), `src-tauri/src/lib.rs` (declarar módulo)

**Interfaces:**
- Produz:
  - `clickup::client::DEFAULT_BASE_URL: &str = "https://api.clickup.com/api/v2"`
  - `ClickUpClient::new(base: &str, token: &str) -> Self`, `.with_backoff(floor: Duration, cap: Duration) -> Self`
  - métodos `async`, todos retornando `Result<_, ApiError>`: `get_user() -> ApiUser`, `get_teams() -> Vec<ApiTeam>`, `get_spaces(team_id) -> Vec<ApiSpace>`, `get_assigned_tasks(team_id, user_id: i64) -> Vec<ApiTask>`, `get_list_statuses(list_id) -> Vec<ApiStatus>`, `update_task_status(task_id, status) -> ()`, `start_timer(team_id, task_id) -> ApiTimeEntry`, `stop_timer(team_id) -> ()`, `current_timer(team_id) -> Option<ApiTimeEntry>`, `time_entries(team_id, start_ms: i64, end_ms: i64) -> Vec<ApiTimeEntry>`
  - `ApiError { Network(String), Unauthorized, RateLimited, Http { status: u16, body: String }, Decode(String) }`
  - Modelos: `ApiUser { id: i64, username, email, color, timezone: Option<String> }`, `ApiTeam { id, name }`, `ApiStatus { status, color: Option<String>, kind: String, orderindex: Option<i64> }`, `IdName { id, name: Option<String> }`, `ApiTask { id, name, status: ApiStatus, date_updated: i64, url, list: IdName, space: IdName, parent: Option<String> }`, `ApiSpace { id, name, statuses }`, `ApiTimeEntry { id, task: Option<Value>, start: i64, end: Option<i64>, duration: i64 }` com `task_id()` e `task_name()`.

- [ ] **Passo 1: dependências**

```bash
cd src-tauri
cargo add reqwest@0.12 --no-default-features --features json,rustls-tls
cargo add tokio@1 --features time,sync,macros
cargo add thiserror@2
cargo add --dev wiremock@0.6
cargo add --dev tokio@1 --features rt-multi-thread,macros,time,sync
cd ..
```

- [ ] **Passo 2: `src-tauri/src/clickup/mod.rs`**

```rust
pub mod client;
pub mod error;
pub mod models;

#[cfg(test)]
mod tests;
```

- [ ] **Passo 3: `src-tauri/src/clickup/error.rs`**

```rust
#[derive(Debug, thiserror::Error)]
pub enum ApiError {
    #[error("sem conexão com o ClickUp ({0})")]
    Network(String),
    #[error("token do ClickUp inválido ou revogado")]
    Unauthorized,
    #[error("limite de requisições do ClickUp atingido; tente de novo em instantes")]
    RateLimited,
    #[error("o ClickUp respondeu {status}: {body}")]
    Http { status: u16, body: String },
    #[error("resposta inesperada do ClickUp: {0}")]
    Decode(String),
}
```

- [ ] **Passo 4: `src-tauri/src/clickup/models.rs`**

O ClickUp manda vários números como string (`"date_updated": "1567780450202"`) e às vezes `orderindex` como string; os desserializadores abaixo aceitam os dois.

```rust
use serde::{Deserialize, Deserializer};
use serde_json::Value;

fn value_to_i64<E: serde::de::Error>(v: Value) -> Result<i64, E> {
    match v {
        Value::Number(n) => n
            .as_i64()
            .or_else(|| n.as_f64().map(|f| f as i64))
            .ok_or_else(|| E::custom("número inválido")),
        Value::String(s) => s.trim().parse::<i64>().map_err(E::custom),
        other => Err(E::custom(format!("esperava número, veio {other}"))),
    }
}

pub fn de_i64<'de, D: Deserializer<'de>>(d: D) -> Result<i64, D::Error> {
    value_to_i64(Value::deserialize(d)?)
}

pub fn de_opt_i64<'de, D: Deserializer<'de>>(d: D) -> Result<Option<i64>, D::Error> {
    match Value::deserialize(d)? {
        Value::Null => Ok(None),
        Value::String(s) if s.trim().is_empty() => Ok(None),
        v => value_to_i64(v).map(Some),
    }
}

fn default_kind() -> String {
    "custom".to_string()
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiUser {
    pub id: i64,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub timezone: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UserResponse {
    pub user: ApiUser,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiTeam {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub struct TeamsResponse {
    pub teams: Vec<ApiTeam>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiStatus {
    pub status: String,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(rename = "type", default = "default_kind")]
    pub kind: String,
    #[serde(default, deserialize_with = "de_opt_i64")]
    pub orderindex: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct IdName {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiTask {
    pub id: String,
    pub name: String,
    pub status: ApiStatus,
    #[serde(deserialize_with = "de_i64")]
    pub date_updated: i64,
    pub url: String,
    pub list: IdName,
    pub space: IdName,
    #[serde(default)]
    pub parent: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct TasksPage {
    #[serde(default)]
    pub tasks: Vec<ApiTask>,
    #[serde(default)]
    pub last_page: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct ApiList {
    #[serde(default)]
    pub statuses: Vec<ApiStatus>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiSpace {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub statuses: Vec<ApiStatus>,
}

#[derive(Debug, Deserialize)]
pub struct SpacesResponse {
    #[serde(default)]
    pub spaces: Vec<ApiSpace>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiTimeEntry {
    pub id: String,
    #[serde(default)]
    pub task: Option<Value>,
    #[serde(deserialize_with = "de_i64")]
    pub start: i64,
    #[serde(default, deserialize_with = "de_opt_i64")]
    pub end: Option<i64>,
    #[serde(deserialize_with = "de_i64")]
    pub duration: i64,
}

impl ApiTimeEntry {
    pub fn task_id(&self) -> Option<String> {
        self.task.as_ref()?.get("id")?.as_str().map(str::to_owned)
    }

    pub fn task_name(&self) -> Option<String> {
        self.task.as_ref()?.get("name")?.as_str().map(str::to_owned)
    }
}

#[derive(Debug, Deserialize)]
pub struct TimeEntriesResponse {
    #[serde(default)]
    pub data: Vec<ApiTimeEntry>,
}

#[derive(Debug, Deserialize)]
pub struct EntryResponse {
    pub data: ApiTimeEntry,
}

#[derive(Debug, Deserialize)]
pub struct CurrentEntryResponse {
    #[serde(default)]
    pub data: Option<Value>,
}
```

- [ ] **Passo 5: testes que falham — `src-tauri/src/clickup/tests.rs`**

```rust
use std::time::Duration;

use serde_json::{json, Value};
use wiremock::matchers::{body_json, header, method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::client::ClickUpClient;
use super::error::ApiError;

fn client(server: &MockServer) -> ClickUpClient {
    ClickUpClient::new(&server.uri(), "pk_test")
        .with_backoff(Duration::from_millis(5), Duration::from_millis(20))
}

fn task(id: &str) -> Value {
    json!({
        "id": id,
        "name": format!("Tarefa {id}"),
        "status": { "status": "a fazer", "color": "#d3d3d3", "type": "open", "orderindex": "2" },
        "date_updated": "1700000000000",
        "url": format!("https://app.clickup.com/t/{id}"),
        "list": { "id": "l1", "name": "Sprint" },
        "space": { "id": "s1" },
        "parent": null
    })
}

#[tokio::test]
async fn get_user_sends_raw_token_and_parses_user() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/user"))
        .and(header("Authorization", "pk_test"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "user": { "id": 42, "username": "Ana", "email": "ana@ex.com", "color": null, "timezone": "America/Sao_Paulo" }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let user = client(&server).get_user().await.unwrap();
    assert_eq!(user.id, 42);
    assert_eq!(user.timezone.as_deref(), Some("America/Sao_Paulo"));
}

#[tokio::test]
async fn assigned_tasks_follow_pagination_and_parse_lenient_numbers() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/team/t1/task"))
        .and(query_param("page", "0"))
        .and(query_param("assignees[]", "42"))
        .and(query_param("subtasks", "true"))
        .and(query_param("include_closed", "true"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "tasks": [task("a")], "last_page": false })))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/task"))
        .and(query_param("page", "1"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "tasks": [task("b")], "last_page": true })))
        .expect(1)
        .mount(&server)
        .await;

    let tasks = client(&server).get_assigned_tasks("t1", 42).await.unwrap();
    let ids: Vec<_> = tasks.iter().map(|t| t.id.as_str()).collect();
    assert_eq!(ids, ["a", "b"]);
    assert_eq!(tasks[0].date_updated, 1_700_000_000_000);
    assert_eq!(tasks[0].status.orderindex, Some(2));
}

#[tokio::test]
async fn retries_after_429() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/team"))
        .respond_with(ResponseTemplate::new(429).insert_header("X-RateLimit-Reset", "0"))
        .up_to_n_times(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "teams": [{ "id": "t1", "name": "Studio" }] })))
        .mount(&server)
        .await;

    let teams = client(&server).get_teams().await.unwrap();
    assert_eq!(teams[0].name, "Studio");
}

#[tokio::test]
async fn gives_up_after_repeated_429() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/team"))
        .respond_with(ResponseTemplate::new(429))
        .expect(4) // 1 tentativa + 3 novas
        .mount(&server)
        .await;

    let err = client(&server).get_teams().await.unwrap_err();
    assert!(matches!(err, ApiError::RateLimited));
}

#[tokio::test]
async fn maps_401_to_unauthorized() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/user"))
        .respond_with(ResponseTemplate::new(401).set_body_json(json!({ "err": "Token invalid", "ECODE": "OAUTH_025" })))
        .mount(&server)
        .await;

    assert!(matches!(client(&server).get_user().await.unwrap_err(), ApiError::Unauthorized));
}

#[tokio::test]
async fn maps_connection_failure_to_network() {
    let c = ClickUpClient::new("http://127.0.0.1:9", "pk_test");
    assert!(matches!(c.get_user().await.unwrap_err(), ApiError::Network(_)));
}

#[tokio::test]
async fn current_timer_handles_empty_and_running() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries/current"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "data": null })))
        .up_to_n_times(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries/current"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "data": { "id": "e1", "task": { "id": "a", "name": "Tarefa a" }, "start": "1000", "duration": "-500" }
        })))
        .mount(&server)
        .await;

    let c = client(&server);
    assert!(c.current_timer("t1").await.unwrap().is_none());
    let running = c.current_timer("t1").await.unwrap().unwrap();
    assert_eq!(running.task_id().as_deref(), Some("a"));
    assert_eq!(running.task_name().as_deref(), Some("Tarefa a"));
    assert_eq!(running.start, 1000);
    assert!(running.duration < 0);
    assert_eq!(running.end, None);
}

#[tokio::test]
async fn update_status_sends_only_status() {
    let server = MockServer::start().await;
    Mock::given(method("PUT"))
        .and(path("/task/abc"))
        .and(body_json(json!({ "status": "em revisão" })))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "id": "abc" })))
        .expect(1)
        .mount(&server)
        .await;

    client(&server).update_task_status("abc", "em revisão").await.unwrap();
}

#[tokio::test]
async fn start_and_stop_timer() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/start"))
        .and(body_json(json!({ "tid": "abc" })))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "data": { "id": "e9", "task": { "id": "abc" }, "start": "9000", "duration": "-1" }
        })))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/stop"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "data": {} })))
        .expect(1)
        .mount(&server)
        .await;

    let c = client(&server);
    let entry = c.start_timer("t1", "abc").await.unwrap();
    assert_eq!(entry.id, "e9");
    c.stop_timer("t1").await.unwrap();
}

#[tokio::test]
async fn time_entries_send_range_in_ms() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries"))
        .and(query_param("start_date", "100"))
        .and(query_param("end_date", "200"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "data": [{ "id": "e1", "task": { "id": "a" }, "start": "120", "end": "180", "duration": "60" }]
        })))
        .expect(1)
        .mount(&server)
        .await;

    let entries = client(&server).time_entries("t1", 100, 200).await.unwrap();
    assert_eq!(entries[0].end, Some(180));
    assert_eq!(entries[0].duration, 60);
}
```

- [ ] **Passo 6: declarar o módulo**

Adicione `pub mod clickup;` no topo de `src-tauri/src/lib.rs` e crie `src-tauri/src/clickup/client.rs` vazio.

- [ ] **Passo 7: rodar e ver falhar**

Run: `cargo test --manifest-path src-tauri/Cargo.toml clickup`
Esperado: erro de compilação `cannot find type ClickUpClient in module client`.

- [ ] **Passo 8: implementar `src-tauri/src/clickup/client.rs`**

```rust
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::header::HeaderValue;
use reqwest::{Method, StatusCode};
use serde::de::DeserializeOwned;
use serde_json::{json, Value};

use super::error::ApiError;
use super::models::*;

pub const DEFAULT_BASE_URL: &str = "https://api.clickup.com/api/v2";
const PAGE_SIZE: usize = 100;
const MAX_PAGES: u32 = 50;

#[derive(Clone)]
pub struct ClickUpClient {
    http: reqwest::Client,
    base: String,
    token: String,
    max_retries: u32,
    backoff_floor: Duration,
    backoff_cap: Duration,
}

impl ClickUpClient {
    pub fn new(base: &str, token: &str) -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .user_agent(concat!("clickup-task-tracker/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("cliente HTTP");
        Self {
            http,
            base: base.trim_end_matches('/').to_string(),
            token: token.to_string(),
            max_retries: 3,
            backoff_floor: Duration::from_secs(1),
            backoff_cap: Duration::from_secs(60),
        }
    }

    pub fn with_backoff(mut self, floor: Duration, cap: Duration) -> Self {
        self.backoff_floor = floor;
        self.backoff_cap = cap;
        self
    }

    fn backoff(&self, reset: Option<&HeaderValue>, attempt: u32) -> Duration {
        let from_header = reset
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.trim().parse::<u64>().ok())
            .and_then(|reset_secs| {
                let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();
                Some(Duration::from_secs(reset_secs.saturating_sub(now)))
            });
        let exponential = self.backoff_floor * 2u32.pow(attempt);
        from_header
            .unwrap_or(exponential)
            .clamp(self.backoff_floor, self.backoff_cap)
    }

    async fn request<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        query: &[(&str, String)],
        body: Option<Value>,
    ) -> Result<T, ApiError> {
        let url = format!("{}{}", self.base, path);
        let mut attempt = 0;
        loop {
            let mut req = self
                .http
                .request(method.clone(), &url)
                .header("Authorization", &self.token)
                .query(query);
            if let Some(b) = &body {
                req = req.json(b);
            }
            let resp = req.send().await.map_err(|e| ApiError::Network(e.to_string()))?;
            let status = resp.status();

            if status == StatusCode::TOO_MANY_REQUESTS {
                if attempt >= self.max_retries {
                    return Err(ApiError::RateLimited);
                }
                let wait = self.backoff(resp.headers().get("X-RateLimit-Reset"), attempt);
                tokio::time::sleep(wait).await;
                attempt += 1;
                continue;
            }
            if status == StatusCode::UNAUTHORIZED {
                return Err(ApiError::Unauthorized);
            }

            let text = resp.text().await.map_err(|e| ApiError::Network(e.to_string()))?;
            if !status.is_success() {
                return Err(ApiError::Http {
                    status: status.as_u16(),
                    body: text.chars().take(300).collect(),
                });
            }
            let text = if text.trim().is_empty() { "null".to_string() } else { text };
            return serde_json::from_str(&text).map_err(|e| ApiError::Decode(e.to_string()));
        }
    }

    pub async fn get_user(&self) -> Result<ApiUser, ApiError> {
        let r: UserResponse = self.request(Method::GET, "/user", &[], None).await?;
        Ok(r.user)
    }

    pub async fn get_teams(&self) -> Result<Vec<ApiTeam>, ApiError> {
        let r: TeamsResponse = self.request(Method::GET, "/team", &[], None).await?;
        Ok(r.teams)
    }

    pub async fn get_spaces(&self, team_id: &str) -> Result<Vec<ApiSpace>, ApiError> {
        let q = [("archived", "false".to_string())];
        let r: SpacesResponse = self
            .request(Method::GET, &format!("/team/{team_id}/space"), &q, None)
            .await?;
        Ok(r.spaces)
    }

    pub async fn get_assigned_tasks(&self, team_id: &str, user_id: i64) -> Result<Vec<ApiTask>, ApiError> {
        let mut all = Vec::new();
        for page in 0..MAX_PAGES {
            let q = [
                ("page", page.to_string()),
                ("assignees[]", user_id.to_string()),
                ("subtasks", "true".to_string()),
                ("include_closed", "true".to_string()),
                ("order_by", "updated".to_string()),
            ];
            let r: TasksPage = self
                .request(Method::GET, &format!("/team/{team_id}/task"), &q, None)
                .await?;
            let count = r.tasks.len();
            all.extend(r.tasks);
            let last = r.last_page.unwrap_or(count < PAGE_SIZE);
            if last || count == 0 {
                break;
            }
        }
        Ok(all)
    }

    pub async fn get_list_statuses(&self, list_id: &str) -> Result<Vec<ApiStatus>, ApiError> {
        let r: ApiList = self.request(Method::GET, &format!("/list/{list_id}"), &[], None).await?;
        Ok(r.statuses)
    }

    pub async fn update_task_status(&self, task_id: &str, status: &str) -> Result<(), ApiError> {
        let _: Value = self
            .request(Method::PUT, &format!("/task/{task_id}"), &[], Some(json!({ "status": status })))
            .await?;
        Ok(())
    }

    pub async fn start_timer(&self, team_id: &str, task_id: &str) -> Result<ApiTimeEntry, ApiError> {
        let r: EntryResponse = self
            .request(
                Method::POST,
                &format!("/team/{team_id}/time_entries/start"),
                &[],
                Some(json!({ "tid": task_id })),
            )
            .await?;
        Ok(r.data)
    }

    pub async fn stop_timer(&self, team_id: &str) -> Result<(), ApiError> {
        let _: Value = self
            .request(Method::POST, &format!("/team/{team_id}/time_entries/stop"), &[], None)
            .await?;
        Ok(())
    }

    pub async fn current_timer(&self, team_id: &str) -> Result<Option<ApiTimeEntry>, ApiError> {
        let r: CurrentEntryResponse = self
            .request(Method::GET, &format!("/team/{team_id}/time_entries/current"), &[], None)
            .await?;
        match r.data {
            Some(v) if v.get("id").is_some() => serde_json::from_value(v)
                .map(Some)
                .map_err(|e| ApiError::Decode(e.to_string())),
            _ => Ok(None),
        }
    }

    pub async fn time_entries(&self, team_id: &str, start_ms: i64, end_ms: i64) -> Result<Vec<ApiTimeEntry>, ApiError> {
        let q = [("start_date", start_ms.to_string()), ("end_date", end_ms.to_string())];
        let r: TimeEntriesResponse = self
            .request(Method::GET, &format!("/team/{team_id}/time_entries"), &q, None)
            .await?;
        Ok(r.data)
    }
}
```

- [ ] **Passo 9: rodar e ver passar**

Run: `cargo test --manifest-path src-tauri/Cargo.toml clickup`
Esperado: 10 testes PASS. Avisos de "unused" são esperados até a Tarefa 7.

- [ ] **Passo 10: conferir dois formatos contra a API real (manual, opcional mas recomendado)**

Com um token pessoal em `$CU` e um `list_id` qualquer de uma tarefa sua:

```bash
curl -s -H "Authorization: $CU" https://api.clickup.com/api/v2/user | head -c 400; echo
curl -s -H "Authorization: $CU" https://api.clickup.com/api/v2/list/<list_id> | grep -o '"statuses":\[[^]]*\]' | head -c 400; echo
```

Esperado: `user` traz `timezone`; a lista traz `statuses` com `status`, `type`, `orderindex`, `color`. Se `timezone` não vier, nada quebra (fallback para o fuso do SO). Se `statuses` vier vazio, o fallback de space da Tarefa 7 cobre.

- [ ] **Passo 11: commit**

```bash
git add -A
git commit -m "feat(rust): cliente da API do ClickUp com backoff para 429"
```

---
### Tarefa 6: Rust — domínio, i18n e cache SQLite

**Arquivos:**
- Criar: `src-tauri/src/i18n.rs`, `src-tauri/src/domain.rs`, `src-tauri/src/store/mod.rs`, `src-tauri/src/store/schema_v1.sql`, `src-tauri/src/store/accounts.rs`, `src-tauri/src/store/cache.rs`, `src-tauri/src/store/tests.rs`
- Modificar: `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`

**Interfaces:**
- Consome: modelos `Api*` da Tarefa 5.
- Produz (`domain.rs`, todos `Serialize` com `rename_all = "camelCase"` — é exatamente o `src/lib/types.ts` da Tarefa 3):
  - `Account`, `NewAccount`, `Team`, `AccountSettings` (também `Deserialize`, `Default` = 40h, `[1,2,3,4,5]`, pill ligada; `validate() -> Result<(), String>`), `AppSettings { shortcut }`, `Status`, `Task` (`Task::from_api(&ApiTask, space_name)`), `TimeEntry`, `CurrentTimer`, `SyncState { current, last_task_id, last_sync_at }`, `Snapshot` (`visible_timer() -> Option<&CurrentTimer>`)
  - `DEFAULT_SHORTCUT = "Ctrl+Alt+T"`, `SHORTCUT_KEY = "shortcut"`, `AUTOSTART_INIT_KEY = "autostart_initialized"`
  - `format_hm(secs: i64) -> String` (`"1:05"`), `truncate_chars(s, max) -> String`
  - Conversões `From<&ApiStatus> for Status`, `From<&ApiUser> for NewAccount`, `From<&ApiTeam> for Team`, `From<&ApiTimeEntry> for TimeEntry`, `From<&ApiTimeEntry> for CurrentTimer`
- Produz (`Store`, todos retornando `rusqlite::Result`):
  - `Store::open(&Path)`, `Store::in_memory()`
  - contas: `upsert_account(&NewAccount)`, `set_active_account(i64)`, `active_account() -> Option<Account>`, `list_accounts() -> Vec<Account>`, `remove_account(i64)`, `replace_teams(i64, &[Team])`, `teams(i64) -> Vec<Team>`, `set_active_team(i64, &str) -> bool`, `account_settings(i64) -> AccountSettings`, `save_account_settings(i64, &AccountSettings)`, `app_setting(&str) -> Option<String>`, `set_app_setting(&str, &str)`
  - cache: `replace_tasks(i64, &str, &[Task])`, `tasks(i64, &str) -> Vec<Task>`, `update_task_status(i64, &str, &str, &Status, i64)`, `replace_list_statuses(i64, &str, &[Status])`, `list_statuses(i64) -> HashMap<String, Vec<Status>>`, `known_list_ids(i64) -> HashSet<String>`, `replace_time_entries(i64, &str, &[TimeEntry])`, `time_entries(i64, &str) -> Vec<TimeEntry>`, `set_current_timer(i64, &str, Option<&CurrentTimer>)`, `sync_state(i64, &str) -> SyncState`, `set_last_sync(i64, &str, i64)`

- [ ] **Passo 1: dependência**

```bash
cargo add --manifest-path src-tauri/Cargo.toml rusqlite@0.32 --features bundled
```

- [ ] **Passo 2: `src-tauri/src/i18n.rs`**

```rust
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
```

- [ ] **Passo 3: `src-tauri/src/domain.rs`**

```rust
use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::clickup::models::{ApiStatus, ApiTask, ApiTeam, ApiTimeEntry, ApiUser};
use crate::i18n as t;

pub const DEFAULT_SHORTCUT: &str = "Ctrl+Alt+T";
pub const SHORTCUT_KEY: &str = "shortcut";
pub const AUTOSTART_INIT_KEY: &str = "autostart_initialized";

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: i64,
    pub username: String,
    pub email: String,
    pub color: Option<String>,
    pub timezone: Option<String>,
    pub active_team_id: Option<String>,
    pub active_team_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct NewAccount {
    pub id: i64,
    pub username: String,
    pub email: String,
    pub color: Option<String>,
    pub timezone: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Team {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountSettings {
    pub weekly_hours: f64,
    /// 1 = segunda … 7 = domingo
    pub workdays: Vec<u8>,
    pub show_pill: bool,
}

impl Default for AccountSettings {
    fn default() -> Self {
        Self { weekly_hours: 40.0, workdays: vec![1, 2, 3, 4, 5], show_pill: true }
    }
}

impl AccountSettings {
    pub fn validate(&self) -> Result<(), String> {
        if !(1.0..=168.0).contains(&self.weekly_hours) {
            return Err(t::ERR_WEEKLY_HOURS.into());
        }
        if self.workdays.is_empty() || self.workdays.iter().any(|d| !(1..=7).contains(d)) {
            return Err(t::ERR_WORKDAYS.into());
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub shortcut: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Status {
    pub name: String,
    pub color: Option<String>,
    pub kind: String,
    pub orderindex: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub name: String,
    pub url: String,
    pub status: Status,
    pub list_id: String,
    pub list_name: String,
    pub space_id: String,
    pub space_name: String,
    pub date_updated: i64,
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeEntry {
    pub id: String,
    pub task_id: Option<String>,
    pub start: i64,
    pub end: Option<i64>,
    pub duration: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentTimer {
    pub entry_id: String,
    pub task_id: Option<String>,
    pub task_name: Option<String>,
    pub start: i64,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct SyncState {
    pub current: Option<CurrentTimer>,
    pub last_task_id: Option<String>,
    pub last_sync_at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub accounts: Vec<Account>,
    pub active_account: Option<Account>,
    pub teams: Vec<Team>,
    pub settings: AccountSettings,
    pub app_settings: AppSettings,
    pub tasks: Vec<Task>,
    pub list_statuses: HashMap<String, Vec<Status>>,
    pub time_entries: Vec<TimeEntry>,
    pub current_timer: Option<CurrentTimer>,
    pub last_task_id: Option<String>,
    pub online: bool,
    pub syncing: bool,
    pub last_sync_at: Option<i64>,
    pub last_error: Option<String>,
}

impl Snapshot {
    /// Timer só conta para a UI se a tarefa estiver entre as atribuídas ao usuário.
    pub fn visible_timer(&self) -> Option<&CurrentTimer> {
        let timer = self.current_timer.as_ref()?;
        let task_id = timer.task_id.as_ref()?;
        self.tasks.iter().any(|t| &t.id == task_id).then_some(timer)
    }
}

impl From<&ApiStatus> for Status {
    fn from(s: &ApiStatus) -> Self {
        Self {
            name: s.status.clone(),
            color: s.color.clone(),
            kind: s.kind.clone(),
            orderindex: s.orderindex.unwrap_or(0),
        }
    }
}

impl From<&ApiUser> for NewAccount {
    fn from(u: &ApiUser) -> Self {
        Self {
            id: u.id,
            username: u.username.clone().unwrap_or_default(),
            email: u.email.clone().unwrap_or_default(),
            color: u.color.clone(),
            timezone: u.timezone.clone(),
        }
    }
}

impl From<&ApiTeam> for Team {
    fn from(t: &ApiTeam) -> Self {
        Self { id: t.id.clone(), name: t.name.clone() }
    }
}

impl Task {
    pub fn from_api(t: &ApiTask, space_name: &str) -> Self {
        Self {
            id: t.id.clone(),
            name: t.name.clone(),
            url: t.url.clone(),
            status: Status::from(&t.status),
            list_id: t.list.id.clone(),
            list_name: t.list.name.clone().unwrap_or_default(),
            space_id: t.space.id.clone(),
            space_name: space_name.to_string(),
            date_updated: t.date_updated,
            parent_id: t.parent.clone(),
        }
    }
}

impl From<&ApiTimeEntry> for TimeEntry {
    fn from(e: &ApiTimeEntry) -> Self {
        let end = e.end.or_else(|| (e.duration >= 0).then(|| e.start + e.duration));
        Self { id: e.id.clone(), task_id: e.task_id(), start: e.start, end, duration: e.duration }
    }
}

impl From<&ApiTimeEntry> for CurrentTimer {
    fn from(e: &ApiTimeEntry) -> Self {
        Self { entry_id: e.id.clone(), task_id: e.task_id(), task_name: e.task_name(), start: e.start }
    }
}

pub fn format_hm(secs: i64) -> String {
    let secs = secs.max(0);
    format!("{}:{:02}", secs / 3600, (secs % 3600) / 60)
}

pub fn truncate_chars(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let cut: String = s.chars().take(max.saturating_sub(1)).collect();
    format!("{cut}…")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn task(id: &str) -> Task {
        Task {
            id: id.into(),
            name: id.into(),
            url: String::new(),
            status: Status { name: "a fazer".into(), color: None, kind: "open".into(), orderindex: 0 },
            list_id: "l1".into(),
            list_name: String::new(),
            space_id: "s1".into(),
            space_name: String::new(),
            date_updated: 0,
            parent_id: None,
        }
    }

    fn snapshot(tasks: Vec<Task>, timer: Option<CurrentTimer>) -> Snapshot {
        Snapshot {
            accounts: vec![],
            active_account: None,
            teams: vec![],
            settings: AccountSettings::default(),
            app_settings: AppSettings { shortcut: DEFAULT_SHORTCUT.into() },
            tasks,
            list_statuses: HashMap::new(),
            time_entries: vec![],
            current_timer: timer,
            last_task_id: None,
            online: true,
            syncing: false,
            last_sync_at: None,
            last_error: None,
        }
    }

    fn timer(task_id: Option<&str>) -> CurrentTimer {
        CurrentTimer { entry_id: "e".into(), task_id: task_id.map(Into::into), task_name: None, start: 0 }
    }

    #[test]
    fn visible_timer_only_for_assigned_tasks() {
        assert!(snapshot(vec![task("a")], Some(timer(Some("a")))).visible_timer().is_some());
        assert!(snapshot(vec![task("a")], Some(timer(Some("b")))).visible_timer().is_none());
        assert!(snapshot(vec![task("a")], Some(timer(None))).visible_timer().is_none());
        assert!(snapshot(vec![task("a")], None).visible_timer().is_none());
    }

    #[test]
    fn formats_hours_and_minutes() {
        assert_eq!(format_hm(0), "0:00");
        assert_eq!(format_hm(3900), "1:05");
        assert_eq!(format_hm(-10), "0:00");
    }

    #[test]
    fn truncates_by_chars() {
        assert_eq!(truncate_chars("revisão", 10), "revisão");
        assert_eq!(truncate_chars("revisão do fluxo", 8), "revisão…");
    }

    #[test]
    fn validates_settings() {
        assert!(AccountSettings::default().validate().is_ok());
        assert!(AccountSettings { weekly_hours: 0.0, ..Default::default() }.validate().is_err());
        assert!(AccountSettings { workdays: vec![], ..Default::default() }.validate().is_err());
        assert!(AccountSettings { workdays: vec![8], ..Default::default() }.validate().is_err());
    }

    #[test]
    fn finished_entry_gets_end_from_duration() {
        let api: ApiTimeEntry = serde_json::from_value(serde_json::json!({
            "id": "e", "start": "1000", "duration": "500"
        }))
        .unwrap();
        assert_eq!(TimeEntry::from(&api).end, Some(1500));
        let running: ApiTimeEntry = serde_json::from_value(serde_json::json!({
            "id": "r", "start": "1000", "duration": "-500"
        }))
        .unwrap();
        assert_eq!(TimeEntry::from(&running).end, None);
    }
}
```

- [ ] **Passo 4: `src-tauri/src/store/schema_v1.sql`**

```sql
CREATE TABLE accounts (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  color TEXT,
  timezone TEXT,
  active_team_id TEXT,
  is_active INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE teams (
  account_id INTEGER NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (account_id, id)
);

CREATE TABLE account_settings (
  account_id INTEGER PRIMARY KEY,
  weekly_hours REAL NOT NULL DEFAULT 40,
  workdays TEXT NOT NULL DEFAULT '1,2,3,4,5',
  show_pill INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE tasks (
  account_id INTEGER NOT NULL,
  team_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  status TEXT NOT NULL,
  status_color TEXT,
  status_type TEXT NOT NULL,
  status_orderindex INTEGER NOT NULL,
  list_id TEXT NOT NULL,
  list_name TEXT NOT NULL,
  space_id TEXT NOT NULL,
  space_name TEXT NOT NULL,
  date_updated INTEGER NOT NULL,
  parent_id TEXT,
  PRIMARY KEY (account_id, team_id, id)
);

CREATE TABLE list_statuses (
  account_id INTEGER NOT NULL,
  list_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT,
  type TEXT NOT NULL,
  orderindex INTEGER NOT NULL,
  PRIMARY KEY (account_id, list_id, name)
);

CREATE TABLE time_entries (
  account_id INTEGER NOT NULL,
  team_id TEXT NOT NULL,
  id TEXT NOT NULL,
  task_id TEXT,
  start INTEGER NOT NULL,
  "end" INTEGER,
  duration INTEGER NOT NULL,
  PRIMARY KEY (account_id, team_id, id)
);

CREATE TABLE sync_state (
  account_id INTEGER NOT NULL,
  team_id TEXT NOT NULL,
  last_sync_at INTEGER,
  current_entry_id TEXT,
  current_task_id TEXT,
  current_task_name TEXT,
  current_start INTEGER,
  last_task_id TEXT,
  PRIMARY KEY (account_id, team_id)
);
```

- [ ] **Passo 5: `src-tauri/src/store/mod.rs`**

```rust
mod accounts;
mod cache;
#[cfg(test)]
mod tests;

use std::path::Path;

use rusqlite::Connection;

const MIGRATIONS: &[&str] = &[include_str!("schema_v1.sql")];

pub struct Store {
    conn: Connection,
}

impl Store {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        Self::init(Connection::open(path)?)
    }

    pub fn in_memory() -> rusqlite::Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(conn: Connection) -> rusqlite::Result<Self> {
        let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
        for (i, sql) in MIGRATIONS.iter().enumerate() {
            let target = i as i64 + 1;
            if version < target {
                conn.execute_batch(sql)?;
                conn.pragma_update(None, "user_version", target)?;
            }
        }
        Ok(Self { conn })
    }
}
```

- [ ] **Passo 6: `src-tauri/src/store/accounts.rs`**

```rust
use rusqlite::{params, OptionalExtension, Row};

use super::Store;
use crate::domain::{Account, AccountSettings, NewAccount, Team};

const ACCOUNT_SELECT: &str = "SELECT a.id, a.username, a.email, a.color, a.timezone, a.active_team_id, t.name
     FROM accounts a
     LEFT JOIN teams t ON t.account_id = a.id AND t.id = a.active_team_id";

const ACCOUNT_TABLES: &[&str] =
    &["teams", "account_settings", "tasks", "list_statuses", "time_entries", "sync_state"];

fn row_to_account(r: &Row) -> rusqlite::Result<Account> {
    Ok(Account {
        id: r.get(0)?,
        username: r.get(1)?,
        email: r.get(2)?,
        color: r.get(3)?,
        timezone: r.get(4)?,
        active_team_id: r.get(5)?,
        active_team_name: r.get(6)?,
    })
}

fn parse_workdays(csv: &str) -> Vec<u8> {
    csv.split(',')
        .filter_map(|d| d.trim().parse::<u8>().ok())
        .filter(|d| (1..=7).contains(d))
        .collect()
}

impl Store {
    pub fn upsert_account(&self, a: &NewAccount) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO accounts (id, username, email, color, timezone) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET username = excluded.username, email = excluded.email,
               color = excluded.color, timezone = excluded.timezone",
            params![a.id, a.username, a.email, a.color, a.timezone],
        )?;
        self.conn.execute(
            "INSERT OR IGNORE INTO account_settings (account_id) VALUES (?1)",
            params![a.id],
        )?;
        Ok(())
    }

    pub fn set_active_account(&self, id: i64) -> rusqlite::Result<()> {
        self.conn.execute(
            "UPDATE accounts SET is_active = CASE WHEN id = ?1 THEN 1 ELSE 0 END",
            params![id],
        )?;
        Ok(())
    }

    pub fn active_account(&self) -> rusqlite::Result<Option<Account>> {
        self.conn
            .query_row(&format!("{ACCOUNT_SELECT} WHERE a.is_active = 1"), [], row_to_account)
            .optional()
    }

    pub fn list_accounts(&self) -> rusqlite::Result<Vec<Account>> {
        let mut stmt = self.conn.prepare(&format!("{ACCOUNT_SELECT} ORDER BY a.username"))?;
        let rows = stmt.query_map([], row_to_account)?;
        rows.collect()
    }

    pub fn remove_account(&self, id: i64) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        for table in ACCOUNT_TABLES {
            tx.execute(&format!("DELETE FROM {table} WHERE account_id = ?1"), params![id])?;
        }
        tx.execute("DELETE FROM accounts WHERE id = ?1", params![id])?;
        tx.commit()
    }

    pub fn replace_teams(&self, account_id: i64, teams: &[Team]) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute("DELETE FROM teams WHERE account_id = ?1", params![account_id])?;
        for t in teams {
            tx.execute(
                "INSERT INTO teams (account_id, id, name) VALUES (?1, ?2, ?3)",
                params![account_id, t.id, t.name],
            )?;
        }
        tx.execute(
            "UPDATE accounts SET active_team_id = NULL
             WHERE id = ?1 AND active_team_id IS NOT NULL
               AND active_team_id NOT IN (SELECT id FROM teams WHERE account_id = ?1)",
            params![account_id],
        )?;
        tx.commit()
    }

    pub fn teams(&self, account_id: i64) -> rusqlite::Result<Vec<Team>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name FROM teams WHERE account_id = ?1 ORDER BY name")?;
        let rows = stmt.query_map(params![account_id], |r| Ok(Team { id: r.get(0)?, name: r.get(1)? }))?;
        rows.collect()
    }

    /// Retorna `false` se o team não pertence à conta.
    pub fn set_active_team(&self, account_id: i64, team_id: &str) -> rusqlite::Result<bool> {
        let changed = self.conn.execute(
            "UPDATE accounts SET active_team_id = ?2
             WHERE id = ?1 AND EXISTS (SELECT 1 FROM teams WHERE account_id = ?1 AND id = ?2)",
            params![account_id, team_id],
        )?;
        Ok(changed == 1)
    }

    pub fn account_settings(&self, account_id: i64) -> rusqlite::Result<AccountSettings> {
        let found = self
            .conn
            .query_row(
                "SELECT weekly_hours, workdays, show_pill FROM account_settings WHERE account_id = ?1",
                params![account_id],
                |r| {
                    let csv: String = r.get(1)?;
                    Ok(AccountSettings {
                        weekly_hours: r.get(0)?,
                        workdays: parse_workdays(&csv),
                        show_pill: r.get::<_, i64>(2)? != 0,
                    })
                },
            )
            .optional()?;
        Ok(found.unwrap_or_default())
    }

    pub fn save_account_settings(&self, account_id: i64, s: &AccountSettings) -> rusqlite::Result<()> {
        let csv = s.workdays.iter().map(u8::to_string).collect::<Vec<_>>().join(",");
        self.conn.execute(
            "INSERT INTO account_settings (account_id, weekly_hours, workdays, show_pill) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(account_id) DO UPDATE SET weekly_hours = excluded.weekly_hours,
               workdays = excluded.workdays, show_pill = excluded.show_pill",
            params![account_id, s.weekly_hours, csv, s.show_pill as i64],
        )?;
        Ok(())
    }

    pub fn app_setting(&self, key: &str) -> rusqlite::Result<Option<String>> {
        self.conn
            .query_row("SELECT value FROM app_settings WHERE key = ?1", params![key], |r| r.get(0))
            .optional()
    }

    pub fn set_app_setting(&self, key: &str, value: &str) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }
}
```

- [ ] **Passo 7: `src-tauri/src/store/cache.rs`**

```rust
use std::collections::{HashMap, HashSet};

use rusqlite::{params, OptionalExtension, Row};

use super::Store;
use crate::domain::{CurrentTimer, Status, SyncState, Task, TimeEntry};

const TASK_COLS: &str = "id, name, url, status, status_color, status_type, status_orderindex,
  list_id, list_name, space_id, space_name, date_updated, parent_id";

fn row_to_task(r: &Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: r.get(0)?,
        name: r.get(1)?,
        url: r.get(2)?,
        status: Status { name: r.get(3)?, color: r.get(4)?, kind: r.get(5)?, orderindex: r.get(6)? },
        list_id: r.get(7)?,
        list_name: r.get(8)?,
        space_id: r.get(9)?,
        space_name: r.get(10)?,
        date_updated: r.get(11)?,
        parent_id: r.get(12)?,
    })
}

impl Store {
    pub fn replace_tasks(&self, account_id: i64, team_id: &str, tasks: &[Task]) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "DELETE FROM tasks WHERE account_id = ?1 AND team_id = ?2",
            params![account_id, team_id],
        )?;
        for t in tasks {
            tx.execute(
                &format!(
                    "INSERT INTO tasks (account_id, team_id, {TASK_COLS})
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)"
                ),
                params![
                    account_id, team_id, t.id, t.name, t.url, t.status.name, t.status.color,
                    t.status.kind, t.status.orderindex, t.list_id, t.list_name, t.space_id,
                    t.space_name, t.date_updated, t.parent_id
                ],
            )?;
        }
        tx.commit()
    }

    pub fn tasks(&self, account_id: i64, team_id: &str) -> rusqlite::Result<Vec<Task>> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {TASK_COLS} FROM tasks WHERE account_id = ?1 AND team_id = ?2"
        ))?;
        let rows = stmt.query_map(params![account_id, team_id], row_to_task)?;
        rows.collect()
    }

    pub fn update_task_status(
        &self,
        account_id: i64,
        team_id: &str,
        task_id: &str,
        status: &Status,
        date_updated: i64,
    ) -> rusqlite::Result<()> {
        self.conn.execute(
            "UPDATE tasks SET status = ?4, status_color = ?5, status_type = ?6, status_orderindex = ?7,
               date_updated = ?8
             WHERE account_id = ?1 AND team_id = ?2 AND id = ?3",
            params![
                account_id, team_id, task_id, status.name, status.color, status.kind,
                status.orderindex, date_updated
            ],
        )?;
        Ok(())
    }

    pub fn replace_list_statuses(&self, account_id: i64, list_id: &str, statuses: &[Status]) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "DELETE FROM list_statuses WHERE account_id = ?1 AND list_id = ?2",
            params![account_id, list_id],
        )?;
        for s in statuses {
            tx.execute(
                "INSERT OR REPLACE INTO list_statuses (account_id, list_id, name, color, type, orderindex)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![account_id, list_id, s.name, s.color, s.kind, s.orderindex],
            )?;
        }
        tx.commit()
    }

    pub fn list_statuses(&self, account_id: i64) -> rusqlite::Result<HashMap<String, Vec<Status>>> {
        let mut stmt = self.conn.prepare(
            "SELECT list_id, name, color, type, orderindex FROM list_statuses
             WHERE account_id = ?1 ORDER BY list_id, orderindex",
        )?;
        let rows = stmt.query_map(params![account_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                Status { name: r.get(1)?, color: r.get(2)?, kind: r.get(3)?, orderindex: r.get(4)? },
            ))
        })?;
        let mut map: HashMap<String, Vec<Status>> = HashMap::new();
        for row in rows {
            let (list_id, status) = row?;
            map.entry(list_id).or_default().push(status);
        }
        Ok(map)
    }

    pub fn known_list_ids(&self, account_id: i64) -> rusqlite::Result<HashSet<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT DISTINCT list_id FROM list_statuses WHERE account_id = ?1")?;
        let rows = stmt.query_map(params![account_id], |r| r.get::<_, String>(0))?;
        rows.collect()
    }

    pub fn replace_time_entries(&self, account_id: i64, team_id: &str, entries: &[TimeEntry]) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "DELETE FROM time_entries WHERE account_id = ?1 AND team_id = ?2",
            params![account_id, team_id],
        )?;
        for e in entries {
            tx.execute(
                "INSERT OR REPLACE INTO time_entries (account_id, team_id, id, task_id, start, \"end\", duration)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![account_id, team_id, e.id, e.task_id, e.start, e.end, e.duration],
            )?;
        }
        tx.commit()
    }

    pub fn time_entries(&self, account_id: i64, team_id: &str) -> rusqlite::Result<Vec<TimeEntry>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, task_id, start, \"end\", duration FROM time_entries
             WHERE account_id = ?1 AND team_id = ?2 ORDER BY start",
        )?;
        let rows = stmt.query_map(params![account_id, team_id], |r| {
            Ok(TimeEntry { id: r.get(0)?, task_id: r.get(1)?, start: r.get(2)?, end: r.get(3)?, duration: r.get(4)? })
        })?;
        rows.collect()
    }

    fn ensure_sync_row(&self, account_id: i64, team_id: &str) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT OR IGNORE INTO sync_state (account_id, team_id) VALUES (?1, ?2)",
            params![account_id, team_id],
        )?;
        Ok(())
    }

    /// Ao limpar o timer, a tarefa que estava rodando vira `last_task_id` (usada por "Retomar").
    pub fn set_current_timer(&self, account_id: i64, team_id: &str, timer: Option<&CurrentTimer>) -> rusqlite::Result<()> {
        self.ensure_sync_row(account_id, team_id)?;
        match timer {
            Some(t) => self.conn.execute(
                "UPDATE sync_state SET current_entry_id = ?3, current_task_id = ?4, current_task_name = ?5,
                   current_start = ?6, last_task_id = COALESCE(?4, last_task_id)
                 WHERE account_id = ?1 AND team_id = ?2",
                params![account_id, team_id, t.entry_id, t.task_id, t.task_name, t.start],
            )?,
            None => self.conn.execute(
                "UPDATE sync_state SET last_task_id = COALESCE(current_task_id, last_task_id),
                   current_entry_id = NULL, current_task_id = NULL, current_task_name = NULL, current_start = NULL
                 WHERE account_id = ?1 AND team_id = ?2",
                params![account_id, team_id],
            )?,
        };
        Ok(())
    }

    pub fn sync_state(&self, account_id: i64, team_id: &str) -> rusqlite::Result<SyncState> {
        let found = self
            .conn
            .query_row(
                "SELECT current_entry_id, current_task_id, current_task_name, current_start, last_task_id, last_sync_at
                 FROM sync_state WHERE account_id = ?1 AND team_id = ?2",
                params![account_id, team_id],
                |r| {
                    let entry_id: Option<String> = r.get(0)?;
                    let start: Option<i64> = r.get(3)?;
                    let current = match (entry_id, start) {
                        (Some(entry_id), Some(start)) => Some(CurrentTimer {
                            entry_id,
                            task_id: r.get(1)?,
                            task_name: r.get(2)?,
                            start,
                        }),
                        _ => None,
                    };
                    Ok(SyncState { current, last_task_id: r.get(4)?, last_sync_at: r.get(5)? })
                },
            )
            .optional()?;
        Ok(found.unwrap_or_default())
    }

    pub fn set_last_sync(&self, account_id: i64, team_id: &str, at: i64) -> rusqlite::Result<()> {
        self.ensure_sync_row(account_id, team_id)?;
        self.conn.execute(
            "UPDATE sync_state SET last_sync_at = ?3 WHERE account_id = ?1 AND team_id = ?2",
            params![account_id, team_id, at],
        )?;
        Ok(())
    }
}
```

- [ ] **Passo 8: testes — `src-tauri/src/store/tests.rs`**

```rust
use super::Store;
use crate::domain::*;

fn account(id: i64) -> NewAccount {
    NewAccount {
        id,
        username: format!("user{id}"),
        email: format!("u{id}@ex.com"),
        color: None,
        timezone: Some("America/Sao_Paulo".into()),
    }
}

fn team(id: &str, name: &str) -> Team {
    Team { id: id.into(), name: name.into() }
}

fn status(name: &str, kind: &str, orderindex: i64) -> Status {
    Status { name: name.into(), color: Some("#87909e".into()), kind: kind.into(), orderindex }
}

fn task(id: &str) -> Task {
    Task {
        id: id.into(),
        name: format!("Tarefa {id}"),
        url: format!("https://app.clickup.com/t/{id}"),
        status: status("a fazer", "open", 0),
        list_id: "l1".into(),
        list_name: "Sprint".into(),
        space_id: "s1".into(),
        space_name: "Produto".into(),
        date_updated: 1,
        parent_id: None,
    }
}

fn timer(entry: &str, task_id: &str) -> CurrentTimer {
    CurrentTimer { entry_id: entry.into(), task_id: Some(task_id.into()), task_name: None, start: 10 }
}

#[test]
fn migrations_are_idempotent_on_disk() {
    let path = std::env::temp_dir().join(format!("cutt-store-{}.sqlite3", std::process::id()));
    let _ = std::fs::remove_file(&path);
    {
        let s = Store::open(&path).unwrap();
        s.set_app_setting("k", "v").unwrap();
    }
    let s = Store::open(&path).unwrap();
    assert_eq!(s.app_setting("k").unwrap().as_deref(), Some("v"));
    let version: i64 = s.conn.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
    assert_eq!(version, 1);
    drop(s);
    std::fs::remove_file(&path).unwrap();
}

#[test]
fn active_account_and_team() {
    let s = Store::in_memory().unwrap();
    s.upsert_account(&account(1)).unwrap();
    s.upsert_account(&account(2)).unwrap();
    s.replace_teams(1, &[team("t1", "Studio")]).unwrap();
    assert!(s.active_account().unwrap().is_none());

    s.set_active_account(1).unwrap();
    assert!(!s.set_active_team(1, "desconhecido").unwrap());
    assert!(s.set_active_team(1, "t1").unwrap());
    let a = s.active_account().unwrap().unwrap();
    assert_eq!(a.id, 1);
    assert_eq!(a.active_team_name.as_deref(), Some("Studio"));

    s.set_active_account(2).unwrap();
    assert_eq!(s.active_account().unwrap().unwrap().id, 2);
    assert_eq!(s.list_accounts().unwrap().len(), 2);
}

#[test]
fn replace_teams_clears_vanished_active_team() {
    let s = Store::in_memory().unwrap();
    s.upsert_account(&account(1)).unwrap();
    s.set_active_account(1).unwrap();
    s.replace_teams(1, &[team("t1", "Studio")]).unwrap();
    s.set_active_team(1, "t1").unwrap();
    s.replace_teams(1, &[team("t2", "Outro")]).unwrap();
    assert_eq!(s.active_account().unwrap().unwrap().active_team_id, None);
}

#[test]
fn settings_default_then_saved() {
    let s = Store::in_memory().unwrap();
    s.upsert_account(&account(1)).unwrap();
    assert_eq!(s.account_settings(1).unwrap(), AccountSettings::default());
    let custom = AccountSettings { weekly_hours: 30.0, workdays: vec![1, 3, 5], show_pill: false };
    s.save_account_settings(1, &custom).unwrap();
    assert_eq!(s.account_settings(1).unwrap(), custom);
}

#[test]
fn replace_tasks_drops_old_rows_and_updates_status() {
    let s = Store::in_memory().unwrap();
    s.replace_tasks(1, "t1", &[task("a"), task("b")]).unwrap();
    s.replace_tasks(1, "t1", &[task("b")]).unwrap();
    let tasks = s.tasks(1, "t1").unwrap();
    assert_eq!(tasks.len(), 1);
    assert_eq!(tasks[0], task("b"));

    let review = status("em revisão", "custom", 1);
    s.update_task_status(1, "t1", "b", &review, 99).unwrap();
    let updated = &s.tasks(1, "t1").unwrap()[0];
    assert_eq!(updated.status, review);
    assert_eq!(updated.date_updated, 99);
}

#[test]
fn list_statuses_are_ordered_and_tracked() {
    let s = Store::in_memory().unwrap();
    s.replace_list_statuses(1, "l1", &[status("b", "custom", 1), status("a", "open", 0)]).unwrap();
    let map = s.list_statuses(1).unwrap();
    let names: Vec<_> = map["l1"].iter().map(|st| st.name.as_str()).collect();
    assert_eq!(names, ["a", "b"]);
    assert!(s.known_list_ids(1).unwrap().contains("l1"));
}

#[test]
fn time_entries_roundtrip() {
    let s = Store::in_memory().unwrap();
    let e = TimeEntry { id: "e1".into(), task_id: Some("a".into()), start: 1, end: Some(5), duration: 4 };
    s.replace_time_entries(1, "t1", &[e.clone()]).unwrap();
    assert_eq!(s.time_entries(1, "t1").unwrap(), vec![e]);
}

#[test]
fn clearing_current_timer_keeps_last_task() {
    let s = Store::in_memory().unwrap();
    s.set_current_timer(1, "t1", Some(&timer("e1", "a"))).unwrap();
    assert_eq!(s.sync_state(1, "t1").unwrap().current, Some(timer("e1", "a")));
    s.set_current_timer(1, "t1", None).unwrap();
    let st = s.sync_state(1, "t1").unwrap();
    assert_eq!(st.current, None);
    assert_eq!(st.last_task_id.as_deref(), Some("a"));
    s.set_last_sync(1, "t1", 1234).unwrap();
    assert_eq!(s.sync_state(1, "t1").unwrap().last_sync_at, Some(1234));
}

#[test]
fn remove_account_deletes_its_cache() {
    let s = Store::in_memory().unwrap();
    s.upsert_account(&account(1)).unwrap();
    s.set_active_account(1).unwrap();
    s.replace_tasks(1, "t1", &[task("a")]).unwrap();
    s.set_current_timer(1, "t1", Some(&timer("e1", "a"))).unwrap();
    s.remove_account(1).unwrap();
    assert!(s.list_accounts().unwrap().is_empty());
    assert!(s.tasks(1, "t1").unwrap().is_empty());
    assert_eq!(s.sync_state(1, "t1").unwrap(), SyncState::default());
}
```

- [ ] **Passo 9: declarar módulos em `src-tauri/src/lib.rs`** (topo do arquivo)

```rust
pub mod clickup;
pub mod domain;
pub mod i18n;
pub mod store;
```

- [ ] **Passo 10: rodar**

Run: `cargo test --manifest-path src-tauri/Cargo.toml`
Esperado: testes de `clickup`, `domain` e `store` PASS.

- [ ] **Passo 11: commit**

```bash
git add -A
git commit -m "feat(rust): tipos de domínio e cache SQLite"
```

---
### Tarefa 7: Rust — cofre de senhas e Engine

**Arquivos:**
- Criar: `src-tauri/src/error.rs`, `src-tauri/src/secrets.rs`, `src-tauri/src/engine/mod.rs`, `src-tauri/src/engine/tests.rs`
- Modificar: `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`

**Interfaces:**
- Consome: `ClickUpClient`, `ApiError` (Tarefa 5); `Store` e tipos de `domain` (Tarefa 6).
- Produz:
  - `AppError { Api(ApiError), Db(rusqlite::Error), Secret(String), NotLoggedIn, NoTeam, Offline, Invalid(String) }`, serializado como string pt-BR
  - `trait SecretStore: Send + Sync { get(i64) -> Result<Option<String>, AppError>; set(i64, &str); delete(i64) }`, `KeyringStore`, `MemorySecretStore`
  - `engine::now_ms() -> i64`
  - `Engine::new(Store, Box<dyn SecretStore>, base_url: &str)`, campo público `wake: tokio::sync::Notify`
  - `async`: `login_with_token(&str)`, `refresh(full: bool)`, `poll_current() -> bool` (mudou?), `start_timer(&str)`, `stop_timer()`, `resume()`, `set_task_status(task_id: &str, status: &str)`
  - síncronos: `snapshot() -> Snapshot`, `select_team(&str)`, `switch_account(i64)`, `remove_account(i64)`, `update_settings(&AccountSettings)`, `app_setting(&str) -> Option<String>`, `set_app_setting(&str, &str)`, `is_online() -> bool`
  - todos retornam `Result<_, AppError>` (exceto `now_ms`, `new`, `is_online`)

- [ ] **Passo 1: dependência**

```bash
cargo add --manifest-path src-tauri/Cargo.toml keyring@3 --features apple-native,windows-native,sync-secret-service,crypto-rust
```

- [ ] **Passo 2: `src-tauri/src/error.rs`**

```rust
use serde::{Serialize, Serializer};

use crate::clickup::error::ApiError;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error(transparent)]
    Api(#[from] ApiError),
    #[error("erro no banco local: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("erro no cofre de senhas do sistema: {0}")]
    Secret(String),
    #[error("nenhuma conta conectada")]
    NotLoggedIn,
    #[error("nenhum workspace selecionado")]
    NoTeam,
    #[error("sem conexão com o ClickUp")]
    Offline,
    #[error("{0}")]
    Invalid(String),
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
```

- [ ] **Passo 3: `src-tauri/src/secrets.rs`**

```rust
use std::collections::HashMap;
use std::sync::Mutex;

use crate::error::AppError;

const SERVICE: &str = "clickup-task-tracker";

pub trait SecretStore: Send + Sync {
    fn get(&self, account_id: i64) -> Result<Option<String>, AppError>;
    fn set(&self, account_id: i64, token: &str) -> Result<(), AppError>;
    fn delete(&self, account_id: i64) -> Result<(), AppError>;
}

/// Cofre do SO: Secret Service (Linux), Credential Manager (Windows), Keychain (macOS).
pub struct KeyringStore;

impl KeyringStore {
    fn entry(account_id: i64) -> Result<keyring::Entry, AppError> {
        keyring::Entry::new(SERVICE, &account_id.to_string()).map_err(|e| AppError::Secret(e.to_string()))
    }
}

impl SecretStore for KeyringStore {
    fn get(&self, account_id: i64) -> Result<Option<String>, AppError> {
        match Self::entry(account_id)?.get_password() {
            Ok(token) => Ok(Some(token)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(AppError::Secret(e.to_string())),
        }
    }

    fn set(&self, account_id: i64, token: &str) -> Result<(), AppError> {
        Self::entry(account_id)?
            .set_password(token)
            .map_err(|e| AppError::Secret(e.to_string()))
    }

    fn delete(&self, account_id: i64) -> Result<(), AppError> {
        match Self::entry(account_id)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(AppError::Secret(e.to_string())),
        }
    }
}

/// Usado nos testes.
#[derive(Default)]
pub struct MemorySecretStore(Mutex<HashMap<i64, String>>);

impl SecretStore for MemorySecretStore {
    fn get(&self, account_id: i64) -> Result<Option<String>, AppError> {
        Ok(self.0.lock().unwrap().get(&account_id).cloned())
    }

    fn set(&self, account_id: i64, token: &str) -> Result<(), AppError> {
        self.0.lock().unwrap().insert(account_id, token.to_string());
        Ok(())
    }

    fn delete(&self, account_id: i64) -> Result<(), AppError> {
        self.0.lock().unwrap().remove(&account_id);
        Ok(())
    }
}
```

- [ ] **Passo 4: testes que falham — `src-tauri/src/engine/tests.rs`**

```rust
use serde_json::{json, Value};
use wiremock::matchers::{body_json, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::Engine;
use crate::clickup::error::ApiError;
use crate::domain::AccountSettings;
use crate::error::AppError;
use crate::secrets::{MemorySecretStore, SecretStore};
use crate::store::Store;

fn task(id: &str, status: &str, kind: &str) -> Value {
    json!({
        "id": id,
        "name": format!("Tarefa {id}"),
        "status": { "status": status, "color": "#87909e", "type": kind, "orderindex": 0 },
        "date_updated": "1000",
        "url": format!("https://app.clickup.com/t/{id}"),
        "list": { "id": "l1", "name": "Sprint" },
        "space": { "id": "s1" },
        "parent": null
    })
}

fn ok(body: Value) -> ResponseTemplate {
    ResponseTemplate::new(200).set_body_json(body)
}

async fn mount_login(server: &MockServer, teams: Value) {
    Mock::given(method("GET"))
        .and(path("/user"))
        .respond_with(ok(json!({ "user": { "id": 42, "username": "Ana", "email": "ana@ex.com", "timezone": "America/Sao_Paulo" } })))
        .mount(server)
        .await;
    Mock::given(method("GET")).and(path("/team")).respond_with(ok(teams)).mount(server).await;
}

/// Monta tudo o que `refresh` chama, exceto `/time_entries/current` (cada teste monta o seu).
async fn mount_sync(server: &MockServer) {
    Mock::given(method("GET"))
        .and(path("/team/t1/space"))
        .respond_with(ok(json!({ "spaces": [{ "id": "s1", "name": "Produto", "statuses": [] }] })))
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/task"))
        .respond_with(ok(json!({
            "tasks": [task("a", "a fazer", "open"), task("b", "concluído", "closed")],
            "last_page": true
        })))
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/list/l1"))
        .respond_with(ok(json!({ "id": "l1", "statuses": [
            { "status": "a fazer", "type": "open", "orderindex": 0, "color": "#d3d3d3" },
            { "status": "em revisão", "type": "custom", "orderindex": 1, "color": "#a875ff" },
            { "status": "concluído", "type": "closed", "orderindex": 2, "color": "#6bc950" }
        ] })))
        .expect(1) // refresh(false) repetido não busca de novo
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries"))
        .respond_with(ok(json!({ "data": [
            { "id": "e1", "task": { "id": "a" }, "start": "1000", "end": "4600", "duration": "3600" }
        ] })))
        .mount(server)
        .await;
}

async fn mount_current(server: &MockServer, data: Value, times: Option<u64>) {
    let mock = Mock::given(method("GET"))
        .and(path("/team/t1/time_entries/current"))
        .respond_with(ok(json!({ "data": data })));
    match times {
        Some(n) => mock.up_to_n_times(n).mount(server).await,
        None => mock.mount(server).await,
    }
}

fn engine(server: &MockServer) -> Engine {
    Engine::new(Store::in_memory().unwrap(), Box::new(MemorySecretStore::default()), &server.uri())
}

async fn logged_in(server: &MockServer) -> Engine {
    mount_login(server, json!({ "teams": [{ "id": "t1", "name": "Studio" }] })).await;
    let e = engine(server);
    e.login_with_token("pk_test").await.unwrap();
    e
}

#[tokio::test]
async fn login_saves_account_token_and_single_team() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    let snap = e.snapshot().unwrap();
    let account = snap.active_account.unwrap();
    assert_eq!(account.id, 42);
    assert_eq!(account.active_team_id.as_deref(), Some("t1"));
    assert_eq!(account.timezone.as_deref(), Some("America/Sao_Paulo"));
    assert_eq!(e.secrets.get(42).unwrap().as_deref(), Some("pk_test"));
}

#[tokio::test]
async fn login_with_several_teams_waits_for_choice() {
    let server = MockServer::start().await;
    mount_login(&server, json!({ "teams": [{ "id": "t1", "name": "A" }, { "id": "t2", "name": "B" }] })).await;
    let e = engine(&server);
    e.login_with_token("pk_test").await.unwrap();
    let snap = e.snapshot().unwrap();
    assert_eq!(snap.active_account.unwrap().active_team_id, None);
    assert_eq!(snap.teams.len(), 2);
    assert!(matches!(e.refresh(false).await, Err(AppError::NoTeam)));
    e.select_team("t2").unwrap();
    assert!(e.select_team("t9").is_err());
}

#[tokio::test]
async fn login_rejects_bad_tokens() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/user"))
        .respond_with(ResponseTemplate::new(401))
        .mount(&server)
        .await;
    let e = engine(&server);
    assert!(matches!(e.login_with_token("abc").await, Err(AppError::Invalid(_))));
    assert!(matches!(e.login_with_token("pk_ruim").await, Err(AppError::Api(ApiError::Unauthorized))));
    assert!(e.snapshot().unwrap().accounts.is_empty());
    assert_eq!(e.secrets.get(42).unwrap(), None);
}

#[tokio::test]
async fn refresh_caches_everything() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(&server, json!({ "id": "e2", "task": { "id": "a", "name": "Tarefa a" }, "start": "5000", "duration": "-10" }), None).await;

    e.refresh(false).await.unwrap();
    e.refresh(false).await.unwrap();

    let snap = e.snapshot().unwrap();
    assert_eq!(snap.tasks.len(), 2);
    assert_eq!(snap.tasks[0].space_name, "Produto");
    assert_eq!(snap.list_statuses["l1"].len(), 3);
    assert_eq!(snap.time_entries[0].duration, 3600);
    assert_eq!(snap.current_timer.as_ref().unwrap().entry_id, "e2");
    assert!(snap.visible_timer().is_some());
    assert!(snap.last_sync_at.is_some());
    assert!(snap.online);
    assert!(!snap.syncing);
}

#[tokio::test]
async fn start_timer_stops_previous_then_starts() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(&server, Value::Null, Some(1)).await; // refresh inicial: nada rodando
    mount_current(&server, json!({ "id": "e9", "task": { "id": "a" }, "start": "9000", "duration": "-1" }), None).await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/stop"))
        .respond_with(ResponseTemplate::new(404))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/start"))
        .and(body_json(json!({ "tid": "a" })))
        .respond_with(ok(json!({ "data": { "id": "e9", "task": { "id": "a" }, "start": "9000", "duration": "-1" } })))
        .expect(1)
        .mount(&server)
        .await;

    e.refresh(false).await.unwrap();
    e.start_timer("a").await.unwrap();
    assert_eq!(e.snapshot().unwrap().current_timer.unwrap().entry_id, "e9");

    // mesma tarefa já rodando: não chama a API de novo (expect(1) acima)
    e.start_timer("a").await.unwrap();
}

#[tokio::test]
async fn stop_timer_keeps_last_task_for_resume() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(&server, json!({ "id": "e2", "task": { "id": "a" }, "start": "5000", "duration": "-10" }), Some(1)).await;
    mount_current(&server, Value::Null, None).await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/stop"))
        .respond_with(ok(json!({ "data": {} })))
        .mount(&server)
        .await;

    e.refresh(false).await.unwrap();
    e.stop_timer().await.unwrap();
    let snap = e.snapshot().unwrap();
    assert!(snap.current_timer.is_none());
    assert_eq!(snap.last_task_id.as_deref(), Some("a"));
}

#[tokio::test]
async fn set_task_status_only_accepts_statuses_of_the_list() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(&server, Value::Null, None).await;
    Mock::given(method("PUT"))
        .and(path("/task/a"))
        .and(body_json(json!({ "status": "em revisão" })))
        .respond_with(ok(json!({ "id": "a" })))
        .expect(1)
        .mount(&server)
        .await;

    e.refresh(false).await.unwrap();
    assert!(matches!(e.set_task_status("a", "inexistente").await, Err(AppError::Invalid(_))));
    e.set_task_status("a", "EM REVISÃO").await.unwrap();

    let snap = e.snapshot().unwrap();
    let a = snap.tasks.iter().find(|t| t.id == "a").unwrap();
    assert_eq!(a.status.name, "em revisão");
    assert_eq!(a.status.kind, "custom");
}

#[tokio::test]
async fn network_failure_marks_offline_and_keeps_cache() {
    let server = MockServer::start().await;
    let mut e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(&server, Value::Null, None).await;
    e.refresh(false).await.unwrap();

    e.set_base_url("http://127.0.0.1:9");
    assert!(matches!(e.refresh(false).await, Err(AppError::Api(ApiError::Network(_)))));
    let snap = e.snapshot().unwrap();
    assert!(!snap.online);
    assert_eq!(snap.tasks.len(), 2);
    assert!(snap.last_error.is_some());
    assert!(matches!(e.start_timer("a").await, Err(AppError::Offline)));
    assert!(matches!(e.set_task_status("a", "em revisão").await, Err(AppError::Offline)));
}

#[tokio::test]
async fn poll_current_reports_changes() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_current(&server, Value::Null, Some(1)).await;
    mount_current(&server, json!({ "id": "e5", "task": { "id": "a" }, "start": "1", "duration": "-1" }), None).await;
    assert!(!e.poll_current().await.unwrap());
    assert!(e.poll_current().await.unwrap());
    assert!(!e.poll_current().await.unwrap());
}

#[tokio::test]
async fn settings_and_account_removal() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    assert!(e.update_settings(&AccountSettings { weekly_hours: 0.0, ..Default::default() }).is_err());
    let custom = AccountSettings { weekly_hours: 30.0, workdays: vec![1, 2, 3], show_pill: false };
    e.update_settings(&custom).unwrap();
    assert_eq!(e.snapshot().unwrap().settings, custom);

    e.remove_account(42).unwrap();
    let snap = e.snapshot().unwrap();
    assert!(snap.active_account.is_none());
    assert!(snap.accounts.is_empty());
    assert_eq!(e.secrets.get(42).unwrap(), None);
}
```

- [ ] **Passo 5: declarar módulos e ver falhar**

Em `src-tauri/src/lib.rs`, a lista de módulos fica:

```rust
pub mod clickup;
pub mod domain;
pub mod engine;
pub mod error;
pub mod i18n;
pub mod secrets;
pub mod store;
```

Crie `src-tauri/src/engine/mod.rs` só com `#[cfg(test)] mod tests;`.

Run: `cargo test --manifest-path src-tauri/Cargo.toml engine`
Esperado: erro de compilação `cannot find struct Engine`.

- [ ] **Passo 6: implementar `src-tauri/src/engine/mod.rs`**

Regra importante: nunca segurar o `MutexGuard` do `Store` ou do `Runtime` através de um `.await` (o future precisa ser `Send` para rodar no runtime do Tauri). Por isso todo acesso é `self.store().metodo()?` numa única expressão, ou dentro de um bloco `{ }` que termina antes do próximo `.await`.

```rust
use std::collections::{BTreeMap, HashMap};
use std::sync::{Mutex, MutexGuard};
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
    syncing: bool,
    last_error: Option<String>,
}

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
    pub wake: Notify,
}

impl Engine {
    pub fn new(store: Store, secrets: Box<dyn SecretStore>, base_url: &str) -> Self {
        Self {
            store: Mutex::new(store),
            secrets,
            base_url: base_url.to_string(),
            runtime: Mutex::new(Runtime { online: true, syncing: false, last_error: None }),
            wake: Notify::new(),
        }
    }

    #[cfg(test)]
    pub(crate) fn set_base_url(&mut self, url: &str) {
        self.base_url = url.to_string();
    }

    fn store(&self) -> MutexGuard<'_, Store> {
        self.store.lock().expect("store envenenado")
    }

    fn runtime(&self) -> MutexGuard<'_, Runtime> {
        self.runtime.lock().expect("runtime envenenado")
    }

    fn client(&self, token: &str) -> ClickUpClient {
        ClickUpClient::new(&self.base_url, token)
    }

    fn ctx(&self) -> Result<Ctx, AppError> {
        let account = self.store().active_account()?.ok_or(AppError::NotLoggedIn)?;
        let team_id = account.active_team_id.clone().ok_or(AppError::NoTeam)?;
        let token = self.secrets.get(account.id)?.ok_or(AppError::NotLoggedIn)?;
        Ok(Ctx { client: self.client(&token), account_id: account.id, team_id })
    }

    /// Atualiza o estado online conforme o resultado de uma chamada à API.
    fn track<T>(&self, result: Result<T, ApiError>) -> Result<T, AppError> {
        match &result {
            Ok(_) => self.runtime().online = true,
            Err(ApiError::Network(_)) => self.runtime().online = false,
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
        self.runtime().syncing = true;
        let result = self.refresh_inner(&ctx, full).await;
        let mut rt = self.runtime();
        rt.syncing = false;
        rt.last_error = result.as_ref().err().map(ToString::to_string);
        result
    }

    async fn refresh_inner(&self, ctx: &Ctx, full: bool) -> Result<(), AppError> {
        let spaces = self.track(ctx.client.get_spaces(&ctx.team_id).await)?;
        let api_tasks = self.track(ctx.client.get_assigned_tasks(&ctx.team_id, ctx.account_id).await)?;

        let space_names: HashMap<&str, &str> = spaces.iter().map(|s| (s.id.as_str(), s.name.as_str())).collect();
        let space_statuses: HashMap<&str, &Vec<ApiStatus>> =
            spaces.iter().map(|s| (s.id.as_str(), &s.statuses)).collect();

        let tasks: Vec<Task> = api_tasks
            .iter()
            .map(|t| Task::from_api(t, space_names.get(t.space.id.as_str()).copied().unwrap_or("")))
            .collect();

        let known = self.store().known_list_ids(ctx.account_id)?;
        let lists: BTreeMap<String, String> =
            tasks.iter().map(|t| (t.list_id.clone(), t.space_id.clone())).collect();
        for (list_id, space_id) in &lists {
            if !full && known.contains(list_id) {
                continue;
            }
            let mut statuses = self.track(ctx.client.get_list_statuses(list_id).await)?;
            if statuses.is_empty() {
                statuses = space_statuses.get(space_id.as_str()).map(|v| (*v).clone()).unwrap_or_default();
            }
            let mapped: Vec<Status> = statuses.iter().map(Status::from).collect();
            self.store().replace_list_statuses(ctx.account_id, list_id, &mapped)?;
        }

        self.store().replace_tasks(ctx.account_id, &ctx.team_id, &tasks)?;
        self.refresh_entries(ctx).await?;
        self.store().set_last_sync(ctx.account_id, &ctx.team_id, now_ms())?;
        Ok(())
    }

    async fn refresh_entries(&self, ctx: &Ctx) -> Result<(), AppError> {
        let now = now_ms();
        let entries = self.track(ctx.client.time_entries(&ctx.team_id, now - ENTRY_WINDOW_MS, now).await)?;
        let current = self.track(ctx.client.current_timer(&ctx.team_id).await)?;
        let store = self.store();
        store.replace_time_entries(
            ctx.account_id,
            &ctx.team_id,
            &entries.iter().map(TimeEntry::from).collect::<Vec<_>>(),
        )?;
        store.set_current_timer(ctx.account_id, &ctx.team_id, current.as_ref().map(CurrentTimer::from).as_ref())?;
        Ok(())
    }

    /// Retorna `true` se o timer atual mudou (iniciado/parado em outro lugar).
    pub async fn poll_current(&self) -> Result<bool, AppError> {
        let ctx = self.ctx()?;
        let current = self.track(ctx.client.current_timer(&ctx.team_id).await)?;
        let new = current.as_ref().map(CurrentTimer::from);
        let store = self.store();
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
        let current = self.store().sync_state(ctx.account_id, &ctx.team_id)?.current;
        if current.as_ref().and_then(|c| c.task_id.as_deref()) == Some(task_id) {
            return Ok(());
        }
        // Para qualquer timer (inclusive um iniciado fora do app). Erro HTTP = nada rodando.
        match ctx.client.stop_timer(&ctx.team_id).await {
            Ok(()) | Err(ApiError::Http { .. }) => {}
            Err(e) => return self.track(Err(e)),
        }
        self.track(ctx.client.start_timer(&ctx.team_id, task_id).await)?;
        self.refresh_entries(&ctx).await
    }

    pub async fn stop_timer(&self) -> Result<(), AppError> {
        self.ensure_online()?;
        let ctx = self.ctx()?;
        match ctx.client.stop_timer(&ctx.team_id).await {
            Ok(()) | Err(ApiError::Http { .. }) => {}
            Err(e) => return self.track(Err(e)),
        }
        self.refresh_entries(&ctx).await
    }

    pub async fn resume(&self) -> Result<(), AppError> {
        let ctx = self.ctx()?;
        let last = self
            .store()
            .sync_state(ctx.account_id, &ctx.team_id)?
            .last_task_id
            .ok_or_else(|| AppError::Invalid(t::ERR_NO_LAST_TASK.into()))?;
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
        self.store()
            .update_task_status(ctx.account_id, &ctx.team_id, task_id, &target, now_ms())?;
        Ok(())
    }

    // ---------- leitura ----------

    pub fn snapshot(&self) -> Result<Snapshot, AppError> {
        let store = self.store();
        let (online, syncing, last_error) = {
            let rt = self.runtime();
            (rt.online, rt.syncing, rt.last_error.clone())
        };
        let active = store.active_account()?;
        let mut snap = Snapshot {
            accounts: store.list_accounts()?,
            active_account: active.clone(),
            teams: vec![],
            settings: AccountSettings::default(),
            app_settings: AppSettings {
                shortcut: store.app_setting(SHORTCUT_KEY)?.unwrap_or_else(|| DEFAULT_SHORTCUT.into()),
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
                snap.last_task_id = state.last_task_id;
                snap.last_sync_at = state.last_sync_at;
            }
        }
        Ok(snap)
    }
}
```

- [ ] **Passo 7: rodar e ver passar**

Run: `cargo test --manifest-path src-tauri/Cargo.toml`
Esperado: todos PASS (clickup, domain, store, engine).

- [ ] **Passo 8: conferir o cofre real (manual, Linux)**

Os testes usam `MemorySecretStore`; o `KeyringStore` real é verificado de ponta a ponta na Tarefa 10 (login real e reabrir o app sem pedir token). Dentro do devcontainer o app fala com o Secret Service **do host** pelo socket do DBus montado (o `KeyringStore` real grava no seu cofre). Se o login falhar com "erro no cofre de senhas", confira no container se `secret-tool search service clickup-task-tracker` responde sem erro de conexão; se não responder, o socket `/run/user/1000/bus` não foi montado (ver Tarefa 0, Passo 2).

- [ ] **Passo 9: commit**

```bash
git add -A
git commit -m "feat(rust): engine de login, sincronização, timer e status"
```

---
### Tarefa 8: Rust — comandos Tauri, evento `snapshot` e loops de polling

**Arquivos:**
- Criar: `src-tauri/src/app/mod.rs`, `src-tauri/src/app/commands.rs`, `src-tauri/src/app/notify.rs`, `src-tauri/src/app/loops.rs`, `src-tauri/src/app/windows.rs`
- Modificar: `src-tauri/src/lib.rs`

**Interfaces:**
- Consome: `Engine` (Tarefa 7).
- Produz:
  - Estado gerenciado: `Arc<Engine>`.
  - Evento global `"snapshot"` com payload `Snapshot`, emitido após toda mudança.
  - Comandos (nomes do `invoke` → argumentos JS em camelCase):
    `get_snapshot()`, `login_with_token({ token })`, `select_team({ teamId })`, `switch_account({ accountId })`, `remove_account({ accountId })`, `sync_now()`, `start_timer({ taskId })`, `stop_timer()`, `resume_timer()`, `set_task_status({ taskId, status })`, `update_settings({ settings })`, `show_main_window()`. Erros chegam ao JS como string.
  - `app::notify::notify(&AppHandle)`; `app::windows::show_main(&AppHandle)`.

- [ ] **Passo 1: `src-tauri/src/app/windows.rs`**

```rust
use tauri::{AppHandle, Manager};

pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
```

- [ ] **Passo 2: `src-tauri/src/app/notify.rs`**

```rust
use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager};

use crate::engine::Engine;

/// Reenvia o estado completo para todas as janelas.
pub fn notify(app: &AppHandle) {
    let engine = app.state::<Arc<Engine>>();
    match engine.snapshot() {
        Ok(snapshot) => {
            let _ = app.emit("snapshot", &snapshot);
        }
        Err(e) => eprintln!("snapshot: {e}"),
    }
}
```

- [ ] **Passo 3: `src-tauri/src/app/commands.rs`**

```rust
use std::sync::Arc;

use tauri::{AppHandle, State};

use super::notify::notify;
use crate::domain::{AccountSettings, Snapshot};
use crate::engine::Engine;
use crate::error::AppError;

type Eng<'a> = State<'a, Arc<Engine>>;

#[tauri::command]
pub fn get_snapshot(engine: Eng<'_>) -> Result<Snapshot, AppError> {
    engine.snapshot()
}

#[tauri::command]
pub async fn login_with_token(app: AppHandle, engine: Eng<'_>, token: String) -> Result<(), AppError> {
    engine.login_with_token(&token).await?;
    notify(&app);
    engine.wake.notify_one();
    Ok(())
}

#[tauri::command]
pub fn select_team(app: AppHandle, engine: Eng<'_>, team_id: String) -> Result<(), AppError> {
    engine.select_team(&team_id)?;
    notify(&app);
    engine.wake.notify_one();
    Ok(())
}

#[tauri::command]
pub fn switch_account(app: AppHandle, engine: Eng<'_>, account_id: i64) -> Result<(), AppError> {
    engine.switch_account(account_id)?;
    notify(&app);
    engine.wake.notify_one();
    Ok(())
}

#[tauri::command]
pub fn remove_account(app: AppHandle, engine: Eng<'_>, account_id: i64) -> Result<(), AppError> {
    engine.remove_account(account_id)?;
    notify(&app);
    engine.wake.notify_one();
    Ok(())
}

#[tauri::command]
pub async fn sync_now(app: AppHandle, engine: Eng<'_>) -> Result<(), AppError> {
    let result = engine.refresh(true).await;
    notify(&app);
    result
}

#[tauri::command]
pub async fn start_timer(app: AppHandle, engine: Eng<'_>, task_id: String) -> Result<(), AppError> {
    let result = engine.start_timer(&task_id).await;
    notify(&app);
    result
}

#[tauri::command]
pub async fn stop_timer(app: AppHandle, engine: Eng<'_>) -> Result<(), AppError> {
    let result = engine.stop_timer().await;
    notify(&app);
    result
}

#[tauri::command]
pub async fn resume_timer(app: AppHandle, engine: Eng<'_>) -> Result<(), AppError> {
    let result = engine.resume().await;
    notify(&app);
    result
}

#[tauri::command]
pub async fn set_task_status(app: AppHandle, engine: Eng<'_>, task_id: String, status: String) -> Result<(), AppError> {
    let result = engine.set_task_status(&task_id, &status).await;
    notify(&app);
    result
}

#[tauri::command]
pub fn update_settings(app: AppHandle, engine: Eng<'_>, settings: AccountSettings) -> Result<(), AppError> {
    engine.update_settings(&settings)?;
    notify(&app);
    Ok(())
}

#[tauri::command]
pub fn show_main_window(app: AppHandle) {
    super::windows::show_main(&app);
}
```

- [ ] **Passo 4: `src-tauri/src/app/loops.rs`**

```rust
use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Manager};

use super::notify::notify;
use crate::engine::Engine;
use crate::error::AppError;

const VISIBLE_INTERVAL: Duration = Duration::from_secs(60);
const HIDDEN_INTERVAL: Duration = Duration::from_secs(300);
const CURRENT_INTERVAL: Duration = Duration::from_secs(30);

fn engine(app: &AppHandle) -> Arc<Engine> {
    app.state::<Arc<Engine>>().inner().clone()
}

fn main_visible(app: &AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

fn log_unexpected(context: &str, err: &AppError) {
    if !matches!(err, AppError::NotLoggedIn | AppError::NoTeam) {
        eprintln!("{context}: {err}");
    }
}

pub fn spawn(app: AppHandle) {
    // Tarefas + horas: 60 s com a janela visível, 5 min oculta; acorda antes via `engine.wake`.
    let a = app.clone();
    tauri::async_runtime::spawn(async move {
        let engine = engine(&a);
        loop {
            if let Err(e) = engine.refresh(false).await {
                log_unexpected("refresh", &e);
            }
            notify(&a);
            let wait = if main_visible(&a) { VISIBLE_INTERVAL } else { HIDDEN_INTERVAL };
            tokio::select! {
                _ = tokio::time::sleep(wait) => {}
                _ = engine.wake.notified() => {}
            }
        }
    });

    // Timer atual a cada 30 s: detecta play/pause feito no navegador ou celular.
    tauri::async_runtime::spawn(async move {
        let engine = engine(&app);
        loop {
            tokio::time::sleep(CURRENT_INTERVAL).await;
            let was_online = engine.is_online();
            match engine.poll_current().await {
                Ok(true) => engine.wake.notify_one(), // recarrega as horas
                Ok(false) if !was_online => engine.wake.notify_one(), // voltou a conexão
                Ok(false) => {}
                Err(e) => log_unexpected("timer atual", &e),
            }
            notify(&app);
        }
    });
}
```

- [ ] **Passo 5: `src-tauri/src/app/mod.rs`**

```rust
pub mod commands;
pub mod loops;
pub mod notify;
pub mod windows;

use std::sync::Arc;

use tauri::{App, Manager};

use crate::clickup::client::DEFAULT_BASE_URL;
use crate::engine::Engine;
use crate::secrets::KeyringStore;
use crate::store::Store;

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    let store = Store::open(&dir.join("cache.sqlite3"))?;
    let engine = Arc::new(Engine::new(store, Box::new(KeyringStore), DEFAULT_BASE_URL));
    app.manage(engine);

    if !std::env::args().any(|a| a == "--hidden") {
        windows::show_main(app.handle());
    }
    loops::spawn(app.handle().clone());
    Ok(())
}
```

- [ ] **Passo 6: `src-tauri/src/lib.rs` completo**

```rust
mod app;
pub mod clickup;
pub mod domain;
pub mod engine;
pub mod error;
pub mod i18n;
pub mod secrets;
pub mod store;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| app::setup(app))
        .invoke_handler(tauri::generate_handler![
            app::commands::get_snapshot,
            app::commands::login_with_token,
            app::commands::select_team,
            app::commands::switch_account,
            app::commands::remove_account,
            app::commands::sync_now,
            app::commands::start_timer,
            app::commands::stop_timer,
            app::commands::resume_timer,
            app::commands::set_task_status,
            app::commands::update_settings,
            app::commands::show_main_window,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o aplicativo");
}
```

- [ ] **Passo 7: compilar e testar**

Run: `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings && cargo test --manifest-path src-tauri/Cargo.toml`
Esperado: sem avisos (se `clippy` não estiver instalado: `rustup component add clippy`); todos os testes PASS.

- [ ] **Passo 8: conferir o IPC pelo console (manual)**

Run: `npm run tauri dev`. Na janela, abra o DevTools (botão direito → Inspecionar) e rode no console:

```js
await window.__TAURI_INTERNALS__.invoke('get_snapshot')
```

Esperado: objeto com `accounts: []`, `activeAccount: null`, `online: true`, `appSettings.shortcut: "Ctrl+Alt+T"`.

- [ ] **Passo 9: commit**

```bash
git add -A
git commit -m "feat(rust): comandos Tauri, evento snapshot e polling"
```

---
### Tarefa 9: Front — i18n, API, hooks e componentes de apresentação

**Arquivos:**
- Criar: `src/i18n/pt-BR.ts`, `src/lib/api.ts`, `src/hooks/useSnapshot.ts`, `src/hooks/useNow.ts`, `src/components/IconButton.tsx`, `src/components/AppHeader.tsx`, `src/components/Banner.tsx`, `src/components/Toggle.tsx`, `src/components/GoalMeter.tsx`, `src/components/TimerDock.tsx`, `src/components/StatusMenu.tsx`, `src/components/TaskCard.tsx`, `src/components/TaskFilterBar.tsx`
- Manter: `src/components/MaterialIcon.tsx`

**Interfaces:**
- Consome: `types.ts`, `timer.ts`, `periods.ts`, `tasks.ts` (Tarefas 1, 3, 4); comandos da Tarefa 8.
- Produz:
  - `t` (objeto de strings) em `src/i18n/pt-BR.ts`
  - `api.*` e `onSnapshot(cb): Promise<UnlistenFn>` em `src/lib/api.ts`
  - `useSnapshot(): Snapshot | null`, `useNow(intervalMs: number): number`
  - Componentes com as props listadas em cada arquivo.

Esta tarefa só cria peças; nada é renderizado ainda. Verificação: `tsc` e testes.

- [ ] **Passo 1: `src/i18n/pt-BR.ts`**

```ts
export const t = {
  appName: 'clickUp-task-tracker',
  loading: 'Carregando…',
  close: 'Fechar',
  back: 'Voltar',
  login: {
    title: 'Conectar ao ClickUp',
    intro: 'Cole seu token pessoal para sincronizar tarefas, controlar o timer e mudar status direto da bandeja.',
    oauthTitle: 'Login com OAuth2',
    oauthDesc: 'Autorização pelo navegador. Chega em uma próxima versão.',
    oauthBadge: 'Em breve',
    oauthButton: 'Conectar com ClickUp',
    permissions: [
      'Ler tarefas atribuídas a você',
      'Iniciar e pausar o timer',
      'Mudar o status sem abrir o navegador',
    ],
    divider: 'USE UM TOKEN PESSOAL',
    tokenLabel: 'Personal API Token',
    show: 'Mostrar',
    hide: 'Ocultar',
    hintBefore: 'Encontre em',
    hintLink: 'Configurações → Apps',
    hintAfter: 'no ClickUp.',
    submit: 'Conectar com API Token',
    submitting: 'Validando token…',
    emptyToken: 'Cole um API Token do ClickUp para continuar.',
    vault: 'O token fica no cofre de senhas do sistema.',
  },
  teams: {
    title: 'Escolha o workspace',
    intro: 'Este token acessa mais de um workspace. Qual você quer acompanhar?',
  },
  accounts: {
    title: 'Contas',
    active: 'Ativa',
    use: 'Usar',
    remove: 'Remover',
    confirmRemove: 'Confirmar remoção',
    add: 'Adicionar conta',
    workspace: 'Workspace',
  },
  header: {
    connected: 'CLICKUP CONECTADO',
    syncing: 'SINCRONIZANDO…',
    offline: 'SEM CONEXÃO',
    sync: 'Sincronizar',
    settings: 'Configurações',
    accounts: 'Trocar conta',
  },
  offline: (hhmm: string | null) =>
    hhmm ? `Sem conexão — dados de ${hhmm}` : 'Sem conexão — ainda não há dados salvos',
  dock: {
    running: 'EM EXECUÇÃO',
    paused: 'PAUSADO',
    noTask: 'Nenhuma tarefa iniciada',
    noTaskHint: 'Dê play em uma tarefa abaixo.',
    pause: 'Pausar tarefa atual',
    resume: 'Retomar tarefa atual',
    open: 'Abrir no ClickUp',
    today: 'Hoje',
    week: 'Semana',
    month: 'Mês',
  },
  tasks: {
    title: 'Minhas tarefas',
    count: (n: number) => `${n} ${n === 1 ? 'tarefa' : 'tarefas'}`,
    search: 'Buscar tarefa',
    allStatuses: 'Todos',
    allSpaces: 'Todos os spaces',
    allLists: 'Todas as listas',
    showClosed: 'Mostrar fechadas',
    empty: 'Nenhuma tarefa com esses filtros.',
    emptyNoTasks: 'Nenhuma tarefa atribuída a você neste workspace.',
    clear: 'Limpar filtros',
    start: 'Iniciar timer',
    pause: 'Pausar timer',
    open: (name: string) => `Abrir ${name} no ClickUp`,
    changeStatus: 'Alterar status',
    subtask: 'Subtarefa',
    today: 'hoje',
  },
  settings: {
    title: 'Configurações',
    journey: 'Jornada semanal',
    journeyHint: 'Base das metas diária, semanal e mensal.',
    weeklyHours: 'Carga horária semanal',
    hours: 'horas',
    workdays: 'Dias úteis',
    perDay: (h: string) => `${h}/dia`,
    pill: 'Pill flutuante',
    pillHint: 'Mostra o timer sempre no topo enquanto uma tarefa estiver rodando.',
    autostart: 'Iniciar com o sistema',
    shortcut: 'Atalho para abrir a janela',
    shortcutHint: 'Ex.: Ctrl+Alt+T, CommandOrControl+Shift+K',
    save: 'Salvar',
    saved: 'Salvo',
  },
  workdays: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'],
  update: {
    available: (v: string) => `Versão ${v} disponível`,
    install: 'Atualizar e reiniciar',
    installing: 'Atualizando…',
  },
  pill: {
    region: (name: string) => `Timer flutuante: ${name}`,
    pause: 'Pausar',
    openMain: 'Abrir janela',
  },
} as const;
```

- [ ] **Passo 2: `src/lib/api.ts`**

```ts
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { AccountSettings, Snapshot } from './types';

export const api = {
  getSnapshot: () => invoke<Snapshot>('get_snapshot'),
  loginWithToken: (token: string) => invoke<void>('login_with_token', { token }),
  selectTeam: (teamId: string) => invoke<void>('select_team', { teamId }),
  switchAccount: (accountId: number) => invoke<void>('switch_account', { accountId }),
  removeAccount: (accountId: number) => invoke<void>('remove_account', { accountId }),
  syncNow: () => invoke<void>('sync_now'),
  startTimer: (taskId: string) => invoke<void>('start_timer', { taskId }),
  stopTimer: () => invoke<void>('stop_timer'),
  resumeTimer: () => invoke<void>('resume_timer'),
  setTaskStatus: (taskId: string, status: string) => invoke<void>('set_task_status', { taskId, status }),
  updateSettings: (settings: AccountSettings) => invoke<void>('update_settings', { settings }),
  setShortcut: (shortcut: string) => invoke<void>('set_shortcut', { shortcut }),
  showMainWindow: () => invoke<void>('show_main_window'),
};

export function onSnapshot(cb: (snapshot: Snapshot) => void): Promise<UnlistenFn> {
  return listen<Snapshot>('snapshot', (event) => cb(event.payload));
}
```

(`set_shortcut` só passa a existir no Rust na Tarefa 11; nada o chama antes da Tarefa 12.)

- [ ] **Passo 3: `src/hooks/useSnapshot.ts`**

```ts
import { useEffect, useState } from 'react';
import { api, onSnapshot } from '../lib/api';
import type { Snapshot } from '../lib/types';

export function useSnapshot(): Snapshot | null {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | undefined;
    onSnapshot((s) => {
      if (alive) setSnapshot(s);
    }).then((fn) => {
      if (alive) unlisten = fn;
      else fn();
    });
    api
      .getSnapshot()
      .then((s) => {
        if (alive) setSnapshot(s);
      })
      .catch((e) => console.error('get_snapshot', e));
    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);

  return snapshot;
}
```

- [ ] **Passo 4: `src/hooks/useNow.ts`**

```ts
import { useEffect, useState } from 'react';

/** Relógio local; o timer exibido é sempre `agora − início` (sem polling por segundo na API). */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
```

- [ ] **Passo 5: `src/components/IconButton.tsx`**

```tsx
import { MaterialIcon } from './MaterialIcon';

interface IconButtonProps {
  icon: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  spinning?: boolean;
  filled?: boolean;
  size?: 'sm' | 'md';
  variant?: 'default' | 'primary';
}

const BASE =
  'inline-flex items-center justify-center rounded-full border transition-colors duration-150 ease-out shrink-0 ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ' +
  'cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

const VARIANTS = {
  default: 'bg-surface-container-low text-on-surface border-outline-variant hover:border-secondary hover:text-secondary',
  primary: 'bg-primary text-on-primary border-primary hover:bg-primary-container',
};

export function IconButton({
  icon,
  label,
  onClick,
  disabled,
  spinning,
  filled,
  size = 'md',
  variant = 'default',
}: IconButtonProps) {
  const dim = size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  const iconSize = size === 'sm' ? 'text-[16px]' : 'text-[18px]';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`${BASE} ${dim} ${VARIANTS[variant]}`}
    >
      <MaterialIcon name={icon} filled={filled} className={`${iconSize} ${spinning ? 'animate-spin' : ''}`} />
    </button>
  );
}
```

- [ ] **Passo 6: `src/components/AppHeader.tsx`**

```tsx
import type { ReactNode } from 'react';
import { MaterialIcon } from './MaterialIcon';

export type HeaderTone = 'ok' | 'busy' | 'off' | 'none';

interface AppHeaderProps {
  title: string;
  statusLabel?: string;
  tone?: HeaderTone;
  children?: ReactNode;
}

const DOT: Record<HeaderTone, string> = {
  ok: 'bg-success',
  busy: 'bg-secondary animate-pulse',
  off: 'bg-error',
  none: 'hidden',
};

export function AppHeader({ title, statusLabel, tone = 'none', children }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-20 bg-surface border-b border-outline-variant px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm">
      <div className="flex items-center gap-gutter-sm min-w-0">
        <div className="w-8 h-8 rounded-full bg-tertiary text-on-tertiary flex items-center justify-center shrink-0">
          <MaterialIcon name="timer" className="text-[18px]" filled />
        </div>
        <div className="flex flex-col min-w-0">
          <h1 className="font-title text-title-md text-on-surface leading-tight truncate">{title}</h1>
          {statusLabel && (
            <div className="flex items-center gap-gutter-xs">
              <span className={`w-2 h-2 rounded-full shrink-0 ${DOT[tone]}`} aria-hidden="true" />
              <span className="font-mono text-mono-sm text-on-surface-variant truncate">{statusLabel}</span>
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-gutter-xs shrink-0">{children}</div>
    </header>
  );
}
```

- [ ] **Passo 7: `src/components/Banner.tsx`**

```tsx
import { t } from '../i18n/pt-BR';
import { MaterialIcon } from './MaterialIcon';

interface BannerProps {
  tone: 'error' | 'warning' | 'info';
  icon: string;
  message: string;
  onClose?: () => void;
  action?: { label: string; onClick: () => void; disabled?: boolean };
}

const TONES = {
  error: 'bg-error-container text-on-error-container border-error',
  warning: 'bg-tertiary-container text-on-tertiary-container border-tertiary',
  info: 'bg-secondary-container text-on-secondary-container border-secondary',
};

export function Banner({ tone, icon, message, onClose, action }: BannerProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`mx-gutter-lg mt-gutter-sm px-gutter-md py-gutter-sm rounded-md border flex items-center gap-gutter-sm ${TONES[tone]}`}
    >
      <MaterialIcon name={icon} className="text-[18px] shrink-0" />
      <span className="font-body text-body-sm flex-1 min-w-0">{message}</span>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          disabled={action.disabled}
          className="font-label text-label-sm underline underline-offset-4 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          {action.label}
        </button>
      )}
      {onClose && (
        <button type="button" onClick={onClose} aria-label={t.close} className="cursor-pointer shrink-0">
          <MaterialIcon name="close" className="text-[16px]" />
        </button>
      )}
    </div>
  );
}
```

- [ ] **Passo 8: `src/components/Toggle.tsx`**

```tsx
interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}

export function Toggle({ checked, onChange, label, hint, disabled }: ToggleProps) {
  return (
    <label className="flex items-center justify-between gap-gutter-md cursor-pointer">
      <span className="flex flex-col">
        <span className="font-body text-body-md text-on-surface">{label}</span>
        {hint && <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="w-5 h-5 accent-secondary cursor-pointer shrink-0 disabled:cursor-not-allowed"
      />
    </label>
  );
}
```

- [ ] **Passo 9: `src/components/GoalMeter.tsx`**

```tsx
import { formatGoalHours, formatHm } from '../lib/timer';
import { MaterialIcon } from './MaterialIcon';

interface GoalMeterProps {
  icon: string;
  label: string;
  seconds: number;
  goalHours: number;
  iconClass: string;
  barClass: string;
}

export function GoalMeter({ icon, label, seconds, goalHours, iconClass, barClass }: GoalMeterProps) {
  const pct = goalHours > 0 ? Math.min(100, (seconds / (goalHours * 3600)) * 100) : 0;
  return (
    <div className="flex flex-col gap-gutter-xs min-w-0">
      <span className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-on-surface-variant">
        <MaterialIcon name={icon} className={`text-[15px] ${iconClass}`} />
        <span>{label}</span>
      </span>
      <span className="font-mono text-mono-sm tabular-nums text-on-surface whitespace-nowrap">
        {formatHm(seconds)} <span className="text-on-surface-variant">/ {formatGoalHours(goalHours)}</span>
      </span>
      <div
        role="progressbar"
        aria-label={`${label}: ${Math.round(pct)}%`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        className="w-full h-1.5 rounded-full bg-surface-container-low overflow-hidden"
      >
        <div
          className={`h-full rounded-full ${barClass} transition-all duration-150 ease-out`}
          style={{ width: `${pct.toFixed(1)}%` }}
        />
      </div>
    </div>
  );
}
```

- [ ] **Passo 10: `src/components/TimerDock.tsx`**

```tsx
import { t } from '../i18n/pt-BR';
import type { Goals, Totals } from '../lib/periods';
import { formatTime } from '../lib/timer';
import type { Task } from '../lib/types';
import { GoalMeter } from './GoalMeter';
import { IconButton } from './IconButton';

interface TimerDockProps {
  task: Task | null;
  running: boolean;
  seconds: number;
  totals: Totals;
  goals: Goals;
  canControl: boolean;
  onToggle: () => void;
  onOpen: (url: string) => void;
}

export function TimerDock({ task, running, seconds, totals, goals, canControl, onToggle, onOpen }: TimerDockProps) {
  return (
    <section aria-label={t.dock.running}>
      <div className="conic-ring rounded-md">
        <article className="w-full p-gutter-md bg-surface-container-lowest rounded-md flex flex-col gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${running ? 'bg-secondary' : 'bg-outline'}`}
                aria-hidden="true"
              />
              <span className={`font-mono text-mono-sm ${running ? 'text-on-surface' : 'text-on-surface-variant'}`}>
                {running ? t.dock.running : t.dock.paused}
              </span>
            </div>
            <span className="font-mono text-mono-lg tabular-nums text-on-surface">{formatTime(seconds)}</span>
          </header>

          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex flex-col gap-gutter-xs min-w-0">
              <h2 className="font-title text-title-md text-on-surface truncate">{task?.name ?? t.dock.noTask}</h2>
              <p className="font-body text-body-sm text-on-surface-variant truncate">
                {task ? `${task.spaceName} • ${task.listName}` : t.dock.noTaskHint}
              </p>
            </div>
            {task && (
              <div className="flex items-center gap-gutter-xs shrink-0">
                <IconButton icon="open_in_new" label={t.dock.open} onClick={() => onOpen(task.url)} />
                <IconButton
                  icon={running ? 'pause' : 'play_arrow'}
                  label={running ? t.dock.pause : t.dock.resume}
                  variant={running ? 'primary' : 'default'}
                  filled
                  disabled={!canControl}
                  onClick={onToggle}
                />
              </div>
            )}
          </div>

          <div className="pt-gutter-sm border-t border-outline-variant grid grid-cols-3 gap-gutter-sm">
            <GoalMeter
              icon="schedule"
              label={t.dock.today}
              seconds={totals.today}
              goalHours={goals.daily}
              iconClass="text-secondary"
              barClass="bg-secondary"
            />
            <GoalMeter
              icon="date_range"
              label={t.dock.week}
              seconds={totals.week}
              goalHours={goals.weekly}
              iconClass="text-success"
              barClass="bg-success"
            />
            <GoalMeter
              icon="calendar_month"
              label={t.dock.month}
              seconds={totals.month}
              goalHours={goals.monthly}
              iconClass="text-tertiary"
              barClass="bg-tertiary"
            />
          </div>
        </article>
      </div>
    </section>
  );
}
```

- [ ] **Passo 11: `src/components/StatusMenu.tsx`**

```tsx
import { t } from '../i18n/pt-BR';
import { statusKey } from '../lib/tasks';
import type { Status } from '../lib/types';
import { MaterialIcon } from './MaterialIcon';

interface StatusMenuProps {
  current: Status;
  options: Status[];
  open: boolean;
  disabled: boolean;
  onToggle: () => void;
  onSelect: (name: string) => void;
}

function Dot({ color }: { color: string | null }) {
  return (
    <span
      className="w-2 h-2 rounded-full shrink-0 bg-outline"
      style={color ? { backgroundColor: color } : undefined}
      aria-hidden="true"
    />
  );
}

export function StatusMenu({ current, options, open, disabled, onToggle, onSelect }: StatusMenuProps) {
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t.tasks.changeStatus}: ${current.name}`}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full border bg-surface-container-low text-on-surface border-outline-variant hover:border-primary transition-colors duration-150 cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Dot color={current.color} />
        <span className="font-label text-label-sm uppercase">{current.name}</span>
        <MaterialIcon name="expand_more" className="text-[14px]" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute left-0 bottom-full mb-1 z-30 w-52 max-h-64 overflow-y-auto bg-surface-container-lowest rounded-md border border-outline-variant p-gutter-xs flex flex-col gap-gutter-xs shadow-xl"
        >
          {options.map((opt) => (
            <button
              key={opt.name}
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(opt.name);
              }}
              className="w-full px-gutter-sm py-gutter-xs rounded-full text-left flex items-center justify-between gap-gutter-sm hover:bg-surface-container-low transition-colors duration-150 cursor-pointer"
            >
              <span className="inline-flex items-center gap-gutter-sm min-w-0">
                <Dot color={opt.color} />
                <span className="font-body text-body-sm text-on-surface uppercase truncate">{opt.name}</span>
              </span>
              {statusKey(opt.name) === statusKey(current.name) && (
                <MaterialIcon name="check" className="text-[16px] text-secondary" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Passo 12: `src/components/TaskCard.tsx`**

```tsx
import { t } from '../i18n/pt-BR';
import { formatTime } from '../lib/timer';
import type { Status, Task } from '../lib/types';
import { IconButton } from './IconButton';
import { MaterialIcon } from './MaterialIcon';
import { StatusMenu } from './StatusMenu';

interface TaskCardProps {
  task: Task;
  running: boolean;
  seconds: number;
  statuses: Status[];
  menuOpen: boolean;
  canControl: boolean;
  onToggleMenu: () => void;
  onSelectStatus: (name: string) => void;
  onToggleTimer: () => void;
  onOpen: () => void;
}

export function TaskCard({
  task,
  running,
  seconds,
  statuses,
  menuOpen,
  canControl,
  onToggleMenu,
  onSelectStatus,
  onToggleTimer,
  onOpen,
}: TaskCardProps) {
  return (
    <article
      className={`relative w-full p-gutter-md bg-surface-container-lowest rounded-md border ${
        running ? 'border-secondary' : 'border-outline-variant'
      } flex flex-col gap-gutter-sm transition-colors duration-150`}
    >
      <header className="flex items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <h3 className="font-title text-title-md text-on-surface break-words">{task.name}</h3>
          <p className="font-body text-body-sm text-on-surface-variant truncate">
            {task.parentId && (
              <span className="inline-flex items-center gap-0.5 mr-1" title={t.tasks.subtask}>
                <MaterialIcon name="subdirectory_arrow_right" className="text-[14px]" />
              </span>
            )}
            {task.spaceName} • {task.listName}
          </p>
        </div>
        <span
          className={`font-mono text-mono-sm tabular-nums shrink-0 ${running ? 'text-on-surface' : 'text-on-surface-variant'}`}
          title={t.tasks.today}
        >
          {formatTime(seconds)}
        </span>
      </header>

      <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-surface-container">
        <StatusMenu
          current={task.status}
          options={statuses}
          open={menuOpen}
          disabled={!canControl}
          onToggle={onToggleMenu}
          onSelect={onSelectStatus}
        />
        <div className="flex items-center gap-gutter-xs shrink-0">
          <IconButton icon="open_in_new" size="sm" label={t.tasks.open(task.name)} onClick={onOpen} />
          <IconButton
            icon={running ? 'pause' : 'play_arrow'}
            size="sm"
            label={running ? t.tasks.pause : t.tasks.start}
            variant={running ? 'primary' : 'default'}
            filled={running}
            disabled={!canControl}
            onClick={onToggleTimer}
          />
        </div>
      </footer>
    </article>
  );
}
```

- [ ] **Passo 13: `src/components/TaskFilterBar.tsx`**

```tsx
import { t } from '../i18n/pt-BR';
import type { FacetOption, StatusOption, TaskFilters } from '../lib/tasks';
import { MaterialIcon } from './MaterialIcon';

interface TaskFilterBarProps {
  filters: TaskFilters;
  onChange: (filters: TaskFilters) => void;
  statusOptions: StatusOption[];
  spaces: FacetOption[];
  lists: (FacetOption & { spaceId: string })[];
  count: number;
}

const CHIP_ON =
  'inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary text-on-primary border border-primary transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0';
const CHIP_OFF =
  'inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-container-low text-on-surface-variant border border-outline-variant hover:border-secondary hover:text-on-surface transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0';
const SELECT =
  'w-full min-w-0 px-gutter-sm py-gutter-xs bg-surface-container-low text-on-surface font-body text-body-sm rounded-sm border border-outline-variant focus:border-secondary focus:outline-none';

export function TaskFilterBar({ filters, onChange, statusOptions, spaces, lists, count }: TaskFilterBarProps) {
  const visibleStatuses = statusOptions.filter((o) => filters.showClosed || o.kind !== 'closed');
  const visibleLists = lists.filter((l) => !filters.spaceId || l.spaceId === filters.spaceId);
  const set = (patch: Partial<TaskFilters>) => onChange({ ...filters, ...patch });

  return (
    <section aria-label={t.tasks.title} className="flex flex-col gap-gutter-sm">
      <div className="flex items-center justify-between gap-gutter-sm">
        <h2 className="font-label text-label-lg text-on-surface">{t.tasks.title}</h2>
        <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">{t.tasks.count(count)}</span>
      </div>

      <label className="relative flex items-center">
        <MaterialIcon name="search" className="absolute left-gutter-sm text-[16px] text-on-surface-variant" />
        <input
          type="search"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
          placeholder={t.tasks.search}
          aria-label={t.tasks.search}
          className="w-full pl-8 pr-gutter-sm py-gutter-xs bg-surface-container-low text-on-surface font-body text-body-sm rounded-full border border-outline-variant placeholder:text-outline focus:border-secondary focus:outline-none"
        />
      </label>

      <div className="flex gap-gutter-xs overflow-x-auto pb-1">
        <button
          type="button"
          aria-pressed={filters.statusKey === null}
          onClick={() => set({ statusKey: null })}
          className={filters.statusKey === null ? CHIP_ON : CHIP_OFF}
        >
          <span className="font-label text-label-sm">{t.tasks.allStatuses}</span>
        </button>
        {visibleStatuses.map((opt) => (
          <button
            key={opt.key}
            type="button"
            aria-pressed={filters.statusKey === opt.key}
            onClick={() => set({ statusKey: opt.key })}
            className={filters.statusKey === opt.key ? CHIP_ON : CHIP_OFF}
          >
            <span
              className="w-2 h-2 rounded-full bg-outline"
              style={opt.color ? { backgroundColor: opt.color } : undefined}
              aria-hidden="true"
            />
            <span className="font-label text-label-sm uppercase">{opt.label}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-gutter-xs">
        <select
          aria-label={t.tasks.allSpaces}
          value={filters.spaceId ?? ''}
          onChange={(e) => set({ spaceId: e.target.value || null, listId: null })}
          className={SELECT}
        >
          <option value="">{t.tasks.allSpaces}</option>
          {spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label={t.tasks.allLists}
          value={filters.listId ?? ''}
          onChange={(e) => set({ listId: e.target.value || null })}
          className={SELECT}
        >
          <option value="">{t.tasks.allLists}</option>
          {visibleLists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>

      <label className="inline-flex items-center gap-gutter-xs font-body text-body-sm text-on-surface-variant cursor-pointer self-start">
        <input
          type="checkbox"
          checked={filters.showClosed}
          onChange={(e) => set({ showClosed: e.target.checked })}
          className="accent-secondary"
        />
        {t.tasks.showClosed}
      </label>
    </section>
  );
}
```

- [ ] **Passo 14: verificar**

Run: `npm run lint && npm test`
Esperado: sem erros de tipo; testes PASS.

- [ ] **Passo 15: commit**

```bash
git add -A
git commit -m "feat(front): i18n, ponte com o Rust e componentes da bandeja"
```

---
### Tarefa 10: Front — telas, MainApp e remoção do protótipo

**Arquivos:**
- Criar: `src/views/LoginView.tsx`, `src/views/TeamPickerView.tsx`, `src/views/AccountsView.tsx`, `src/views/TasksView.tsx`, `src/windows/MainApp.tsx`
- Modificar: `src/main.tsx`, `tsconfig.json`
- Remover: `src/App.tsx`, `src/types.ts`, `src/data/initialState.ts`, `src/components/LoginTrayView.tsx`, `src/components/TaskTrackerTrayView.tsx`, `src/components/FloatingPill.tsx` (volta reescrito na Tarefa 13)

**Interfaces:**
- Consome: tudo da Tarefa 9.
- Produz: `MainApp` (default export) com as views `tasks | accounts | settings | add-account`. O item `settings` mostra um botão desabilitado até a Tarefa 12.

- [ ] **Passo 1: `src/views/LoginView.tsx`**

```tsx
import { openUrl } from '@tauri-apps/plugin-opener';
import { type FormEvent, useRef, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { IconButton } from '../components/IconButton';
import { MaterialIcon } from '../components/MaterialIcon';
import { t } from '../i18n/pt-BR';

interface LoginViewProps {
  onSubmit: (token: string) => Promise<void>;
  onBack?: () => void;
}

const SETTINGS_URL = 'https://app.clickup.com/settings/apps';

export function LoginView({ onSubmit, onBack }: LoginViewProps) {
  const [token, setToken] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setError(t.login.emptyToken);
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(trimmed);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AppHeader title={t.appName}>
        {onBack && <IconButton icon="arrow_back" label={t.back} size="sm" onClick={onBack} />}
      </AppHeader>

      <main className="flex-1 overflow-y-auto px-gutter-lg py-gutter-xl flex flex-col gap-gutter-lg">
        <section className="flex flex-col gap-gutter-sm">
          <h1 className="font-headline text-headline-lg text-on-surface text-balance">{t.login.title}</h1>
          <p className="font-body text-body-md text-on-surface-variant text-pretty">{t.login.intro}</p>
        </section>

        <section aria-label={t.login.oauthTitle}>
          <article className="w-full p-gutter-lg bg-surface-container-lowest rounded-md border border-outline-variant flex flex-col gap-gutter-md opacity-70">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-title text-title-md text-on-surface">{t.login.oauthTitle}</h2>
                <p className="font-body text-body-sm text-on-surface-variant">{t.login.oauthDesc}</p>
              </div>
              <span className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full bg-tertiary-container text-on-tertiary-container shrink-0 whitespace-nowrap">
                {t.login.oauthBadge}
              </span>
            </div>
            <ul className="flex flex-col gap-gutter-xs text-on-surface-variant">
              {t.login.permissions.map((p) => (
                <li key={p} className="flex items-center gap-gutter-sm">
                  <MaterialIcon name="check_circle" className="text-[18px] text-secondary shrink-0" />
                  <span className="font-body text-body-sm">{p}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md bg-primary text-on-primary rounded-full font-label text-label-lg border border-primary opacity-50 cursor-not-allowed whitespace-nowrap"
            >
              <MaterialIcon name="login" className="text-[18px]" />
              <span>{t.login.oauthButton}</span>
            </button>
          </article>
        </section>

        <div className="flex items-center gap-gutter-md">
          <div className="h-px flex-1 bg-outline-variant" />
          <span className="font-mono text-mono-sm text-on-surface-variant whitespace-nowrap">{t.login.divider}</span>
          <div className="h-px flex-1 bg-outline-variant" />
        </div>

        <section aria-label={t.login.tokenLabel}>
          <div className="conic-ring rounded-md">
            <form
              onSubmit={submit}
              className="p-gutter-md bg-surface-container-lowest rounded-md flex flex-col gap-gutter-md"
            >
              <label className="flex flex-col gap-gutter-xs w-full">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-lg text-on-surface">{t.login.tokenLabel}</span>
                  <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    className="font-label text-label-sm text-on-surface underline decoration-secondary decoration-2 underline-offset-4 cursor-pointer"
                  >
                    {show ? t.login.hide : t.login.show}
                  </button>
                </div>
                <input
                  ref={inputRef}
                  type={show ? 'text' : 'password'}
                  value={token}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => {
                    setToken(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="pk_12345678_ABCDEF..."
                  aria-invalid={error ? 'true' : undefined}
                  className="w-full px-gutter-md py-gutter-sm bg-surface-container-low text-on-surface font-mono text-mono-sm rounded-sm border border-outline-variant placeholder:text-outline focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none"
                />
                <span className="font-body text-body-sm text-on-surface-variant">
                  {t.login.hintBefore}{' '}
                  <button
                    type="button"
                    onClick={() => openUrl(SETTINGS_URL)}
                    className="text-on-surface underline decoration-secondary decoration-2 underline-offset-4 hover:text-secondary cursor-pointer"
                  >
                    {t.login.hintLink}
                  </button>{' '}
                  {t.login.hintAfter}
                </span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm bg-primary text-on-primary rounded-full font-label text-label-lg border border-primary hover:bg-primary-container transition-colors duration-150 cursor-pointer disabled:opacity-75 whitespace-nowrap"
              >
                <MaterialIcon name={busy ? 'sync' : 'key'} className={`text-[18px] ${busy ? 'animate-spin' : ''}`} />
                <span>{busy ? t.login.submitting : t.login.submit}</span>
              </button>

              {error && (
                <p className="font-body text-body-sm text-error" role="alert">
                  {error}
                </p>
              )}
            </form>
          </div>
        </section>

        <p className="font-body text-body-sm text-on-surface-variant inline-flex items-center gap-gutter-xs">
          <MaterialIcon name="lock" className="text-[16px]" />
          {t.login.vault}
        </p>
      </main>
    </>
  );
}
```

- [ ] **Passo 2: `src/views/TeamPickerView.tsx`**

```tsx
import { AppHeader } from '../components/AppHeader';
import { MaterialIcon } from '../components/MaterialIcon';
import { t } from '../i18n/pt-BR';
import type { Team } from '../lib/types';

interface TeamPickerViewProps {
  teams: Team[];
  onPick: (teamId: string) => void;
}

export function TeamPickerView({ teams, onPick }: TeamPickerViewProps) {
  return (
    <>
      <AppHeader title={t.appName} />
      <main className="flex-1 overflow-y-auto px-gutter-lg py-gutter-xl flex flex-col gap-gutter-lg">
        <section className="flex flex-col gap-gutter-sm">
          <h1 className="font-headline text-headline-lg text-on-surface">{t.teams.title}</h1>
          <p className="font-body text-body-md text-on-surface-variant">{t.teams.intro}</p>
        </section>
        <ul className="flex flex-col gap-gutter-sm">
          {teams.map((team) => (
            <li key={team.id}>
              <button
                type="button"
                onClick={() => onPick(team.id)}
                className="w-full p-gutter-md bg-surface-container-lowest rounded-md border border-outline-variant hover:border-secondary flex items-center justify-between gap-gutter-sm cursor-pointer transition-colors duration-150"
              >
                <span className="font-title text-title-md text-on-surface truncate">{team.name}</span>
                <MaterialIcon name="arrow_forward" className="text-[18px] text-on-surface-variant" />
              </button>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
```

- [ ] **Passo 3: `src/views/AccountsView.tsx`**

```tsx
import { useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { IconButton } from '../components/IconButton';
import { MaterialIcon } from '../components/MaterialIcon';
import { t } from '../i18n/pt-BR';
import { api } from '../lib/api';
import type { Runner, Snapshot } from '../lib/types';

interface AccountsViewProps {
  snapshot: Snapshot;
  run: Runner;
  onBack: () => void;
  onAddAccount: () => void;
}

export function AccountsView({ snapshot, run, onBack, onAddAccount }: AccountsViewProps) {
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const active = snapshot.activeAccount;

  return (
    <>
      <AppHeader title={t.accounts.title}>
        <IconButton icon="arrow_back" label={t.back} size="sm" onClick={onBack} />
      </AppHeader>
      <main className="flex-1 overflow-y-auto px-gutter-lg py-gutter-md flex flex-col gap-gutter-md">
        {active && snapshot.teams.length > 1 && (
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-on-surface-variant">{t.accounts.workspace}</span>
            <select
              value={active.activeTeamId ?? ''}
              onChange={(e) => run(() => api.selectTeam(e.target.value))}
              className="w-full px-gutter-sm py-gutter-sm bg-surface-container-low text-on-surface font-body text-body-md rounded-sm border border-outline-variant focus:border-secondary focus:outline-none"
            >
              {snapshot.teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <ul className="flex flex-col gap-gutter-sm">
          {snapshot.accounts.map((account) => {
            const isActive = account.id === active?.id;
            const confirming = confirmId === account.id;
            return (
              <li
                key={account.id}
                className={`p-gutter-md bg-surface-container-lowest rounded-md border ${
                  isActive ? 'border-secondary' : 'border-outline-variant'
                } flex items-center justify-between gap-gutter-sm`}
              >
                <div className="flex flex-col min-w-0">
                  <span className="font-title text-title-md text-on-surface truncate">{account.username}</span>
                  <span className="font-body text-body-sm text-on-surface-variant truncate">
                    {account.email}
                    {account.activeTeamName ? ` • ${account.activeTeamName}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-gutter-xs shrink-0">
                  {isActive ? (
                    <span className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container">
                      {t.accounts.active}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => run(() => api.switchAccount(account.id))}
                      className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full border border-outline-variant hover:border-secondary cursor-pointer"
                    >
                      {t.accounts.use}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirming) {
                        setConfirmId(account.id);
                        return;
                      }
                      setConfirmId(null);
                      run(() => api.removeAccount(account.id));
                    }}
                    className={`font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full border cursor-pointer ${
                      confirming ? 'bg-error-container text-on-error-container border-error' : 'border-outline-variant hover:border-error'
                    }`}
                  >
                    {confirming ? t.accounts.confirmRemove : t.accounts.remove}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          onClick={onAddAccount}
          className="self-start inline-flex items-center gap-gutter-xs font-label text-label-sm text-on-surface underline decoration-secondary decoration-2 underline-offset-4 hover:text-secondary cursor-pointer"
        >
          <MaterialIcon name="add" className="text-[16px]" />
          {t.accounts.add}
        </button>
      </main>
    </>
  );
}
```

- [ ] **Passo 4: `src/views/TasksView.tsx`**

```tsx
import { openUrl } from '@tauri-apps/plugin-opener';
import { useEffect, useMemo, useState } from 'react';
import { AppHeader, type HeaderTone } from '../components/AppHeader';
import { Banner } from '../components/Banner';
import { IconButton } from '../components/IconButton';
import { TaskCard } from '../components/TaskCard';
import { TaskFilterBar } from '../components/TaskFilterBar';
import { TimerDock } from '../components/TimerDock';
import { useNow } from '../hooks/useNow';
import { t } from '../i18n/pt-BR';
import { api } from '../lib/api';
import { computeGoals, computeTotals, periodRanges, totalsByTask } from '../lib/periods';
import {
  DEFAULT_FILTERS,
  facetOptions,
  filterTasks,
  sortTasks,
  statusesForTask,
  statusFilterOptions,
  type TaskFilters,
  visibleTimer,
} from '../lib/tasks';
import { elapsedSeconds, formatClock } from '../lib/timer';
import type { Runner, Snapshot } from '../lib/types';

interface TasksViewProps {
  snapshot: Snapshot;
  run: Runner;
  onOpenSettings?: () => void;
  onOpenAccounts: () => void;
}

const localTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function TasksView({ snapshot, run, onOpenSettings, onOpenAccounts }: TasksViewProps) {
  const timer = visibleTimer(snapshot.currentTimer, snapshot.tasks);
  const now = useNow(timer ? 1000 : 30_000);
  const tz = snapshot.activeAccount?.timezone ?? localTz();
  const [filters, setFilters] = useState<TaskFilters>(DEFAULT_FILTERS);
  const [menuTaskId, setMenuTaskId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const online = snapshot.online;

  useEffect(() => {
    if (!menuTaskId) return;
    const close = () => setMenuTaskId(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuTaskId]);

  const totals = useMemo(
    () => computeTotals(snapshot.timeEntries, snapshot.currentTimer, now, tz),
    [snapshot.timeEntries, snapshot.currentTimer, now, tz],
  );
  const goals = useMemo(
    () => computeGoals(snapshot.settings.weeklyHours, snapshot.settings.workdays, now, tz),
    [snapshot.settings, now, tz],
  );
  const todayByTask = useMemo(
    () => totalsByTask(snapshot.timeEntries, snapshot.currentTimer, periodRanges(now, tz).today, now),
    [snapshot.timeEntries, snapshot.currentTimer, now, tz],
  );
  const statusOptions = useMemo(
    () => statusFilterOptions(snapshot.listStatuses, snapshot.tasks),
    [snapshot.listStatuses, snapshot.tasks],
  );
  const facets = useMemo(() => facetOptions(snapshot.tasks), [snapshot.tasks]);
  const visible = useMemo(
    () => sortTasks(filterTasks(snapshot.tasks, filters), timer?.taskId ?? null),
    [snapshot.tasks, filters, timer?.taskId],
  );

  const dockTaskId = timer?.taskId ?? snapshot.lastTaskId;
  const dockTask = snapshot.tasks.find((task) => task.id === dockTaskId) ?? null;
  const dockSeconds = timer ? elapsedSeconds(timer.start, now) : dockTask ? (todayByTask[dockTask.id] ?? 0) : 0;

  const busy = syncing || snapshot.syncing;
  const tone: HeaderTone = !online ? 'off' : busy ? 'busy' : 'ok';
  const statusLabel = !online ? t.header.offline : busy ? t.header.syncing : t.header.connected;

  const sync = async () => {
    setSyncing(true);
    await run(() => api.syncNow());
    setSyncing(false);
  };

  const toggleTimer = (taskId: string) => {
    setMenuTaskId(null);
    if (timer?.taskId === taskId) run(() => api.stopTimer());
    else run(() => api.startTimer(taskId));
  };

  return (
    <>
      <AppHeader title={snapshot.activeAccount?.activeTeamName ?? t.appName} statusLabel={statusLabel} tone={tone}>
        <IconButton icon="sync" label={t.header.sync} size="sm" spinning={busy} disabled={busy} onClick={sync} />
        <IconButton
          icon="settings"
          label={t.header.settings}
          size="sm"
          disabled={!onOpenSettings}
          onClick={() => onOpenSettings?.()}
        />
        <IconButton icon="manage_accounts" label={t.header.accounts} size="sm" onClick={onOpenAccounts} />
      </AppHeader>

      {!online && (
        <Banner
          tone="warning"
          icon="cloud_off"
          message={t.offline(snapshot.lastSyncAt ? formatClock(snapshot.lastSyncAt, tz) : null)}
        />
      )}

      <main className="flex-1 overflow-y-auto px-gutter-lg py-gutter-md flex flex-col gap-gutter-md">
        <TimerDock
          task={dockTask}
          running={!!timer}
          seconds={dockSeconds}
          totals={totals}
          goals={goals}
          canControl={online}
          onToggle={() => (timer ? run(() => api.stopTimer()) : run(() => api.resumeTimer()))}
          onOpen={(url) => openUrl(url)}
        />

        <TaskFilterBar
          filters={filters}
          onChange={(f) => {
            setFilters(f);
            setMenuTaskId(null);
          }}
          statusOptions={statusOptions}
          spaces={facets.spaces}
          lists={facets.lists}
          count={visible.length}
        />

        <section aria-label={t.tasks.title} className="flex flex-col gap-gutter-sm pb-gutter-md">
          {visible.length === 0 ? (
            <div className="p-gutter-lg bg-surface-container-lowest rounded-md border border-outline-variant flex flex-col items-center text-center gap-gutter-sm">
              <p className="font-body text-body-sm text-on-surface-variant">
                {snapshot.tasks.length === 0 ? t.tasks.emptyNoTasks : t.tasks.empty}
              </p>
              {snapshot.tasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilters(DEFAULT_FILTERS)}
                  className="px-gutter-md py-gutter-xs rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary font-label text-label-sm cursor-pointer"
                >
                  {t.tasks.clear}
                </button>
              )}
            </div>
          ) : (
            visible.map((task) => {
              const running = timer?.taskId === task.id;
              return (
                <TaskCard
                  key={task.id}
                  task={task}
                  running={running}
                  seconds={todayByTask[task.id] ?? 0}
                  statuses={statusesForTask(task, snapshot.listStatuses)}
                  menuOpen={menuTaskId === task.id}
                  canControl={online}
                  onToggleMenu={() => setMenuTaskId(menuTaskId === task.id ? null : task.id)}
                  onSelectStatus={(name) => {
                    setMenuTaskId(null);
                    if (name !== task.status.name) run(() => api.setTaskStatus(task.id, name));
                  }}
                  onToggleTimer={() => toggleTimer(task.id)}
                  onOpen={() => openUrl(task.url)}
                />
              );
            })
          )}
        </section>
      </main>
    </>
  );
}
```

O tempo de cada cartão é o total **de hoje** daquela tarefa; inclui o timer rodando, porque `totalsByTask` recebe `currentTimer` e `now`.

- [ ] **Passo 5: `src/windows/MainApp.tsx`**

```tsx
import { useCallback, useState } from 'react';
import { Banner } from '../components/Banner';
import { useSnapshot } from '../hooks/useSnapshot';
import { t } from '../i18n/pt-BR';
import { api } from '../lib/api';
import type { Runner } from '../lib/types';
import { AccountsView } from '../views/AccountsView';
import { LoginView } from '../views/LoginView';
import { TasksView } from '../views/TasksView';
import { TeamPickerView } from '../views/TeamPickerView';

type View = 'tasks' | 'accounts' | 'settings' | 'add-account';

export default function MainApp() {
  const snapshot = useSnapshot();
  const [view, setView] = useState<View>('tasks');
  const [error, setError] = useState<string | null>(null);

  const run: Runner = useCallback(async (fn) => {
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  }, []);

  let content;
  if (!snapshot) {
    content = <p className="m-auto font-body text-body-md text-on-surface-variant">{t.loading}</p>;
  } else if (!snapshot.activeAccount || view === 'add-account') {
    content = (
      <LoginView
        onBack={snapshot.activeAccount ? () => setView('accounts') : undefined}
        onSubmit={async (token) => {
          await api.loginWithToken(token);
          setView('tasks');
        }}
      />
    );
  } else if (!snapshot.activeAccount.activeTeamId) {
    content = <TeamPickerView teams={snapshot.teams} onPick={(id) => run(() => api.selectTeam(id))} />;
  } else if (view === 'accounts') {
    content = (
      <AccountsView
        snapshot={snapshot}
        run={run}
        onBack={() => setView('tasks')}
        onAddAccount={() => setView('add-account')}
      />
    );
  } else {
    content = <TasksView snapshot={snapshot} run={run} onOpenAccounts={() => setView('accounts')} />;
  }

  return (
    <div className="h-screen w-full bg-surface text-on-surface flex flex-col overflow-hidden">
      {error && <Banner tone="error" icon="error" message={error} onClose={() => setError(null)} />}
      {content}
    </div>
  );
}
```

- [ ] **Passo 6: `src/main.tsx`** — trocar as duas últimas importações/linhas:

```tsx
import MainApp from './windows/MainApp.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<MainApp />);
```

(As importações de fontes do topo continuam iguais; a linha `import App from './App.tsx';` sai.)

- [ ] **Passo 7: remover o protótipo**

```bash
git rm src/App.tsx src/types.ts src/data/initialState.ts \
  src/components/LoginTrayView.tsx src/components/TaskTrackerTrayView.tsx src/components/FloatingPill.tsx
grep -rn "localStorage\|initialState\|GEMINI\|AI Studio\|PulseTray" src index.html README.md || echo "limpo"
```

Esperado: `limpo`.

- [ ] **Passo 8: TypeScript estrito** — em `tsconfig.json`, dentro de `compilerOptions`, adicionar:

```json
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
```

Run: `npm run lint && npm test`
Esperado: sem erros.

- [ ] **Passo 9: verificação de ponta a ponta (manual, com conta real)**

Run: `npm run tauri dev`

1. Tela "Conectar ao ClickUp": botão OAuth desabilitado com "Em breve".
2. Enviar `abc` → erro "O token pessoal do ClickUp começa com pk_.".
3. Colar um token válido → se houver 1 workspace, vai direto para "Minhas tarefas"; se houver mais, aparece "Escolha o workspace".
4. Lista mostra só tarefas atribuídas a você, incluindo subtarefas (ícone ↳); fechadas só com "Mostrar fechadas".
5. Play numa tarefa → ela sobe para o topo, dock mostra o cronômetro correndo; conferir no ClickUp web que o timer começou.
6. Play em outra tarefa → a primeira para sem pedir confirmação.
7. Pausar → no ClickUp web aparece a entry; "Hoje" no dock soma o tempo.
8. Trocar status pelo chip → o menu só mostra statuses da lista; conferir no ClickUp web.
9. Iniciar um timer pelo ClickUp web → em até 30 s o app mostra a tarefa rodando.
10. Desligar a rede, clicar em Sincronizar → faixa "Sem conexão — dados de HH:MM"; play/pause e status desabilitados. Religar → volta em até 30 s.
11. Fechar e reabrir o app (`Ctrl+C` e `npm run tauri dev`) → entra direto, sem pedir token (cofre do SO funcionando).
12. "Trocar conta" → adicionar uma segunda conta, alternar entre elas, remover uma (dois cliques).

- [ ] **Passo 10: commit**

```bash
git add -A
git commit -m "feat(front): telas de login, contas e tarefas ligadas ao Rust"
```

---
### Tarefa 11: Rust — bandeja, fechar→ocultar, instância única, atalho global e autostart

**Arquivos:**
- Criar: `src-tauri/src/app/tray.rs`, `src-tauri/src/app/shortcut.rs`
- Modificar: `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/src/app/mod.rs`, `src-tauri/src/app/windows.rs`, `src-tauri/src/app/notify.rs`, `src-tauri/src/app/loops.rs`, `src-tauri/src/app/commands.rs`, `src-tauri/capabilities/default.json`, `package.json`

**Interfaces:**
- Consome: `Engine`, `Snapshot::visible_timer`, `format_hm`, `truncate_chars`, `i18n::TRAY_*`.
- Produz:
  - Bandeja com menu: [tarefa atual — H:MM] (desabilitado, informativo), Pausar/Retomar, separador, Abrir, Sincronizar, Sair. Linux: clique abre o menu; Windows/macOS: clique esquerdo abre a janela.
  - `tray::refresh(&AppHandle, &Snapshot)`; `shortcut::register(&AppHandle, &str) -> Result<(), AppError>`
  - Comando `set_shortcut({ shortcut })`.
  - Fechar a janela `main` só oculta.

- [ ] **Passo 1: dependências**

```bash
cd src-tauri
cargo add tauri-plugin-autostart@2 tauri-plugin-global-shortcut@2 tauri-plugin-single-instance@2 tauri-plugin-window-state@2
cd ..
npm i @tauri-apps/plugin-autostart@^2
```

- [ ] **Passo 2: `src-tauri/src/app/windows.rs` completo**

```rust
use tauri::{AppHandle, Manager, Window, WindowEvent};

pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Fechar a janela principal só a esconde; o app continua na bandeja.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if window.label() == "main" {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}
```

- [ ] **Passo 3: `src-tauri/src/app/tray.rs`**

```rust
use std::sync::Arc;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, Manager, Wry};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

use super::notify::notify;
use super::windows::show_main;
use crate::domain::{format_hm, truncate_chars, Snapshot};
use crate::engine::{now_ms, Engine};
use crate::i18n as t;

pub struct TrayItems {
    current: MenuItem<Wry>,
    toggle: MenuItem<Wry>,
}

pub fn create(app: &App) -> tauri::Result<()> {
    let current = MenuItem::with_id(app, "current", t::TRAY_NO_TIMER, false, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", t::TRAY_RESUME, false, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", t::TRAY_OPEN, true, None::<&str>)?;
    let sync = MenuItem::with_id(app, "sync", t::TRAY_SYNC, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", t::TRAY_QUIT, true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&current, &toggle, &separator, &open, &sync, &quit])?;

    let icon = app.default_window_icon().cloned().expect("ícone padrão do app");
    TrayIconBuilder::with_id("main")
        .icon(icon)
        .tooltip(t::TRAY_TOOLTIP)
        .menu(&menu)
        // No Linux (libappindicator) o clique sempre abre o menu; nos outros, clique esquerdo abre a janela.
        .show_menu_on_left_click(cfg!(target_os = "linux"))
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "sync" => spawn_action(app, Action::Sync),
            "toggle" => spawn_action(app, Action::Toggle),
            "quit" => {
                let _ = app.save_window_state(StateFlags::POSITION);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;

    app.manage(TrayItems { current, toggle });
    Ok(())
}

enum Action {
    Sync,
    Toggle,
}

fn spawn_action(app: &AppHandle, action: Action) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let engine = app.state::<Arc<Engine>>().inner().clone();
        let result = match action {
            Action::Sync => engine.refresh(true).await,
            Action::Toggle => {
                let running = engine.snapshot().map(|s| s.visible_timer().is_some()).unwrap_or(false);
                if running {
                    engine.stop_timer().await
                } else {
                    engine.resume().await
                }
            }
        };
        if let Err(e) = result {
            eprintln!("bandeja: {e}");
        }
        notify(&app);
    });
}

pub fn refresh(app: &AppHandle, snapshot: &Snapshot) {
    let Some(items) = app.try_state::<TrayItems>() else { return };
    match snapshot.visible_timer() {
        Some(timer) => {
            let name = timer.task_name.clone().unwrap_or_default();
            let elapsed = (now_ms() - timer.start) / 1000;
            let _ = items.current.set_text(format!("{} — {}", truncate_chars(&name, 36), format_hm(elapsed)));
            let _ = items.toggle.set_text(t::TRAY_PAUSE);
            let _ = items.toggle.set_enabled(snapshot.online);
        }
        None => {
            let _ = items.current.set_text(t::TRAY_NO_TIMER);
            let _ = items.toggle.set_text(t::TRAY_RESUME);
            let _ = items.toggle.set_enabled(snapshot.online && snapshot.last_task_id.is_some());
        }
    }
}
```

- [ ] **Passo 4: `src-tauri/src/app/shortcut.rs`**

```rust
use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use super::windows::show_main;
use crate::error::AppError;
use crate::i18n as t;

/// Troca o atalho global para `accelerator` (ex.: "Ctrl+Alt+T").
pub fn register(app: &AppHandle, accelerator: &str) -> Result<(), AppError> {
    let shortcuts = app.global_shortcut();
    shortcuts
        .unregister_all()
        .map_err(|e| AppError::Invalid(format!("{}: {e}", t::ERR_SHORTCUT)))?;
    shortcuts
        .on_shortcut(accelerator, |app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                show_main(app);
            }
        })
        .map_err(|e| AppError::Invalid(format!("{}: {e}", t::ERR_SHORTCUT)))
}
```

- [ ] **Passo 5: `src-tauri/src/app/notify.rs` completo**

```rust
use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager};

use crate::engine::Engine;

/// Reenvia o estado completo para as janelas e atualiza a bandeja.
pub fn notify(app: &AppHandle) {
    let engine = app.state::<Arc<Engine>>();
    match engine.snapshot() {
        Ok(snapshot) => {
            let _ = app.emit("snapshot", &snapshot);
            super::tray::refresh(app, &snapshot);
        }
        Err(e) => eprintln!("snapshot: {e}"),
    }
}
```

- [ ] **Passo 6: `src-tauri/src/app/loops.rs`** — acrescentar um terceiro loop ao final de `spawn` (antes do `}` que fecha a função), para o tempo no menu da bandeja andar:

```rust
    // Atualiza o "H:MM" do menu da bandeja.
    let tray_app = app_for_tray;
    tauri::async_runtime::spawn(async move {
        let engine = engine(&tray_app);
        loop {
            tokio::time::sleep(TRAY_INTERVAL).await;
            if let Ok(snapshot) = engine.snapshot() {
                super::tray::refresh(&tray_app, &snapshot);
            }
        }
    });
```

E, para isso compilar: adicionar `const TRAY_INTERVAL: Duration = Duration::from_secs(30);` junto das outras constantes, e logo no início de `spawn` (antes de `let a = app.clone();`) a linha `let app_for_tray = app.clone();`.

- [ ] **Passo 7: comando `set_shortcut`** — acrescentar ao final de `src-tauri/src/app/commands.rs`:

```rust
#[tauri::command]
pub fn set_shortcut(app: AppHandle, engine: Eng<'_>, shortcut: String) -> Result<(), AppError> {
    let shortcut = shortcut.trim().to_string();
    let previous = engine.snapshot()?.app_settings.shortcut;
    if let Err(e) = super::shortcut::register(&app, &shortcut) {
        let _ = super::shortcut::register(&app, &previous);
        return Err(e);
    }
    engine.set_app_setting(crate::domain::SHORTCUT_KEY, &shortcut)?;
    notify(&app);
    Ok(())
}
```

- [ ] **Passo 8: `src-tauri/src/app/mod.rs` completo**

```rust
pub mod commands;
pub mod loops;
pub mod notify;
pub mod shortcut;
pub mod tray;
pub mod windows;

use std::sync::Arc;

use tauri::{App, Manager};
use tauri_plugin_autostart::ManagerExt;

use crate::clickup::client::DEFAULT_BASE_URL;
use crate::domain::{AUTOSTART_INIT_KEY, DEFAULT_SHORTCUT, SHORTCUT_KEY};
use crate::engine::Engine;
use crate::secrets::KeyringStore;
use crate::store::Store;

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    let store = Store::open(&dir.join("cache.sqlite3"))?;
    let engine = Arc::new(Engine::new(store, Box::new(KeyringStore), DEFAULT_BASE_URL));
    app.manage(engine.clone());

    tray::create(app)?;

    let accelerator = engine.app_setting(SHORTCUT_KEY)?.unwrap_or_else(|| DEFAULT_SHORTCUT.into());
    if let Err(e) = shortcut::register(app.handle(), &accelerator) {
        eprintln!("atalho global: {e}");
    }

    // Ligado por padrão, uma única vez; em dev não registra o binário de debug.
    if !cfg!(debug_assertions) && engine.app_setting(AUTOSTART_INIT_KEY)?.is_none() {
        if let Err(e) = app.autolaunch().enable() {
            eprintln!("autostart: {e}");
        }
        engine.set_app_setting(AUTOSTART_INIT_KEY, "1")?;
    }

    if !std::env::args().any(|a| a == "--hidden") {
        windows::show_main(app.handle());
    }
    loops::spawn(app.handle().clone());
    Ok(())
}
```

- [ ] **Passo 9: `src-tauri/src/lib.rs` completo**

```rust
mod app;
pub mod clickup;
pub mod domain;
pub mod engine;
pub mod error;
pub mod i18n;
pub mod secrets;
pub mod store;

use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_window_state::StateFlags;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Precisa ser o primeiro plugin: uma segunda instância só traz a janela da primeira.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            app::windows::show_main(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["main"])
                .with_state_flags(StateFlags::POSITION)
                .build(),
        )
        .setup(|app| app::setup(app))
        .on_window_event(app::windows::on_window_event)
        .invoke_handler(tauri::generate_handler![
            app::commands::get_snapshot,
            app::commands::login_with_token,
            app::commands::select_team,
            app::commands::switch_account,
            app::commands::remove_account,
            app::commands::sync_now,
            app::commands::start_timer,
            app::commands::stop_timer,
            app::commands::resume_timer,
            app::commands::set_task_status,
            app::commands::update_settings,
            app::commands::show_main_window,
            app::commands::set_shortcut,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o aplicativo");
}
```

- [ ] **Passo 10: `src-tauri/capabilities/default.json`** — acrescentar `"autostart:default"` à lista `permissions`.

- [ ] **Passo 11: compilar e testar**

Run: `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings && cargo test --manifest-path src-tauri/Cargo.toml`
Esperado: sem avisos; testes PASS.

Se o compilador reclamar de `show_menu_on_left_click` (versões do Tauri anteriores à 2.2), use `menu_on_left_click` com o mesmo argumento.

- [ ] **Passo 12: verificação manual**

Run: `npm run tauri dev`

1. Ícone aparece na bandeja. No Linux, clicar abre o menu; "Abrir" mostra a janela.
2. Fechar a janela (X) → ela some, o ícone fica; "Abrir" traz de volta.
3. Com um timer rodando, o menu mostra "Nome da tarefa — 0:03" e "Pausar"; o tempo avança em até 30 s.
4. "Pausar" no menu para o timer; o item vira "Retomar" e reinicia a última tarefa.
5. `Ctrl+Alt+T` com a janela oculta → ela aparece.
6. Com o `tauri dev` aberto, rodar em outro terminal `./src-tauri/target/debug/clickup-task-tracker` → a segunda instância encerra na hora e a janela da primeira aparece.
7. "Sair" encerra o app.

- [ ] **Passo 13: commit**

```bash
git add -A
git commit -m "feat(rust): bandeja, atalho global, instância única e autostart"
```

---
### Tarefa 12: Front — tela de Configurações

**Arquivos:**
- Criar: `src/views/SettingsView.tsx`
- Modificar: `src/windows/MainApp.tsx`

**Interfaces:**
- Consome: `api.updateSettings`, `api.setShortcut` (Tarefa 11), `@tauri-apps/plugin-autostart` (`isEnabled`, `enable`, `disable`), `Toggle`, `formatGoalHours`.
- Produz: `SettingsView({ snapshot, run, onBack })`.

- [ ] **Passo 1: `src/views/SettingsView.tsx`**

```tsx
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart';
import { useEffect, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { IconButton } from '../components/IconButton';
import { MaterialIcon } from '../components/MaterialIcon';
import { Toggle } from '../components/Toggle';
import { t } from '../i18n/pt-BR';
import { api } from '../lib/api';
import { formatGoalHours } from '../lib/timer';
import type { AccountSettings, Runner, Snapshot } from '../lib/types';

interface SettingsViewProps {
  snapshot: Snapshot;
  run: Runner;
  onBack: () => void;
}

const CARD = 'p-gutter-md bg-surface-container-lowest rounded-md border border-outline-variant flex flex-col gap-gutter-md';

export function SettingsView({ snapshot, run, onBack }: SettingsViewProps) {
  const [form, setForm] = useState<AccountSettings>(snapshot.settings);
  const [shortcut, setShortcut] = useState(snapshot.appSettings.shortcut);
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    isEnabled()
      .then(setAutostart)
      .catch(() => setAutostart(null));
  }, []);

  const perDay = form.weeklyHours / Math.max(1, form.workdays.length);

  const toggleDay = (day: number) => {
    setSaved(false);
    setForm((prev) => {
      const has = prev.workdays.includes(day);
      if (has && prev.workdays.length === 1) return prev;
      const workdays = has ? prev.workdays.filter((d) => d !== day) : [...prev.workdays, day].sort();
      return { ...prev, workdays };
    });
  };

  const save = async () => {
    const ok = await run(async () => {
      await api.updateSettings(form);
      if (shortcut.trim() !== snapshot.appSettings.shortcut) await api.setShortcut(shortcut.trim());
    });
    setSaved(ok);
  };

  const toggleAutostart = (on: boolean) =>
    run(async () => {
      if (on) await enable();
      else await disable();
      setAutostart(await isEnabled());
    });

  return (
    <>
      <AppHeader title={t.settings.title}>
        <IconButton icon="arrow_back" label={t.back} size="sm" onClick={onBack} />
      </AppHeader>

      <main className="flex-1 overflow-y-auto px-gutter-lg py-gutter-md flex flex-col gap-gutter-md">
        <section aria-label={t.settings.journey} className={CARD}>
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-label text-label-lg text-on-surface">{t.settings.journey}</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{t.settings.journeyHint}</p>
            </div>
            <span className="font-mono text-mono-sm tabular-nums px-gutter-sm py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container shrink-0 whitespace-nowrap">
              {t.settings.perDay(formatGoalHours(Math.round(perDay * 10) / 10))}
            </span>
          </div>

          <label className="flex items-center justify-between gap-gutter-md">
            <span className="font-body text-body-md text-on-surface">{t.settings.weeklyHours}</span>
            <span className="flex items-center gap-gutter-xs shrink-0">
              <input
                type="number"
                min={1}
                max={168}
                step={0.5}
                value={form.weeklyHours}
                onChange={(e) => {
                  setSaved(false);
                  const v = Number(e.target.value);
                  setForm((prev) => ({ ...prev, weeklyHours: Number.isFinite(v) ? Math.min(168, Math.max(1, v)) : 40 }));
                }}
                className="w-20 px-gutter-sm py-gutter-xs text-center bg-surface-container-low text-on-surface font-mono text-mono-sm tabular-nums rounded-sm border border-outline-variant focus:border-secondary focus:outline-none"
              />
              <span className="font-mono text-mono-sm text-on-surface-variant">{t.settings.hours}</span>
            </span>
          </label>

          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-on-surface-variant">{t.settings.workdays}</span>
            <div className="grid grid-cols-7 gap-gutter-xs">
              {t.workdays.map((label, i) => {
                const day = i + 1;
                const on = form.workdays.includes(day);
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDay(day)}
                    className={
                      on
                        ? 'py-gutter-xs rounded-full bg-primary text-on-primary border border-primary font-label text-label-sm cursor-pointer'
                        : 'py-gutter-xs rounded-full bg-surface-container-low text-on-surface-variant border border-outline-variant hover:border-secondary font-label text-label-sm cursor-pointer'
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className={CARD}>
          <Toggle
            label={t.settings.pill}
            hint={t.settings.pillHint}
            checked={form.showPill}
            onChange={(showPill) => {
              setSaved(false);
              setForm((prev) => ({ ...prev, showPill }));
            }}
          />
          <Toggle
            label={t.settings.autostart}
            checked={autostart ?? false}
            disabled={autostart === null}
            onChange={toggleAutostart}
          />
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-body-md text-on-surface">{t.settings.shortcut}</span>
            <input
              type="text"
              value={shortcut}
              onChange={(e) => {
                setSaved(false);
                setShortcut(e.target.value);
              }}
              spellCheck={false}
              className="w-full px-gutter-sm py-gutter-xs bg-surface-container-low text-on-surface font-mono text-mono-sm rounded-sm border border-outline-variant focus:border-secondary focus:outline-none"
            />
            <span className="font-body text-body-sm text-on-surface-variant">{t.settings.shortcutHint}</span>
          </label>
        </section>

        <button
          type="button"
          onClick={save}
          className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm bg-primary text-on-primary rounded-full font-label text-label-lg border border-primary hover:bg-primary-container cursor-pointer"
        >
          <MaterialIcon name={saved ? 'check' : 'save'} className="text-[18px]" />
          {saved ? t.settings.saved : t.settings.save}
        </button>
      </main>
    </>
  );
}
```

- [ ] **Passo 2: ligar em `src/windows/MainApp.tsx`**

Adicionar o import:

```tsx
import { SettingsView } from '../views/SettingsView';
```

Trocar o bloco `else if (view === 'accounts') { … } else { … }` por:

```tsx
  } else if (view === 'accounts') {
    content = (
      <AccountsView
        snapshot={snapshot}
        run={run}
        onBack={() => setView('tasks')}
        onAddAccount={() => setView('add-account')}
      />
    );
  } else if (view === 'settings') {
    content = <SettingsView snapshot={snapshot} run={run} onBack={() => setView('tasks')} />;
  } else {
    content = (
      <TasksView
        snapshot={snapshot}
        run={run}
        onOpenSettings={() => setView('settings')}
        onOpenAccounts={() => setView('accounts')}
      />
    );
  }
```

- [ ] **Passo 3: verificar**

Run: `npm run lint && npm test`
Esperado: sem erros.

Manual (`npm run tauri dev`):
1. Engrenagem abre "Configurações". Mudar a carga para 30h com 5 dias → selo mostra `06h/dia`; Salvar → voltar → metas do dock: Hoje `/ 06h`, Semana `/ 30h`.
2. Desmarcar todos os dias → o último não desmarca.
3. Atalho `Ctrl+Alt+Y` → Salvar → com a janela oculta, `Ctrl+Alt+Y` abre e `Ctrl+Alt+T` não abre mais.
4. Atalho inválido `Ctrl+Nada` → faixa de erro "Atalho inválido…", e o atalho anterior continua funcionando.
5. Toggle "Iniciar com o sistema" alterna sem erro (em dev ele registra o binário de debug; desligue de novo ao final).

- [ ] **Passo 4: commit**

```bash
git add -A
git commit -m "feat(front): tela de configurações (metas, pill, autostart, atalho)"
```

---

### Tarefa 13: Pill flutuante

**Arquivos:**
- Criar: `src/components/FloatingPill.tsx` (reescrito), `src/windows/PillApp.tsx`
- Modificar: `src/main.tsx`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, `src-tauri/src/app/windows.rs`, `src-tauri/src/app/notify.rs`

**Interfaces:**
- Consome: `useSnapshot`, `useNow`, `visibleTimer`, `elapsedSeconds`, `api.stopTimer`, `api.showMainWindow`, `Snapshot::visible_timer`, `settings.show_pill`.
- Produz: janela `pill` (232×60, sem borda, transparente, sempre no topo, fora da barra de tarefas), visível só quando há timer visível e `showPill` ligado; posição salva pelo `tauri-plugin-window-state`.

- [ ] **Passo 1: janela em `src-tauri/tauri.conf.json`** — acrescentar ao array `app.windows`, depois da `main`:

```json
      {
        "label": "pill",
        "title": "Timer",
        "url": "index.html",
        "width": 232,
        "height": 60,
        "decorations": false,
        "transparent": true,
        "alwaysOnTop": true,
        "skipTaskbar": true,
        "resizable": false,
        "shadow": false,
        "focus": false,
        "visible": false
      }
```

- [ ] **Passo 2: permissões** — em `src-tauri/capabilities/default.json`, `"windows": ["main", "pill"]` e acrescentar `"core:window:allow-start-dragging"` em `permissions`.

- [ ] **Passo 3: `src-tauri/src/app/windows.rs`** — acrescentar ao final:

```rust
/// Mostra a pill só com timer visível e a opção ligada.
pub fn sync_pill(app: &AppHandle, snapshot: &crate::domain::Snapshot) {
    let want = snapshot.settings.show_pill && snapshot.visible_timer().is_some();
    if let Some(pill) = app.get_webview_window("pill") {
        let visible = pill.is_visible().unwrap_or(false);
        if want && !visible {
            let _ = pill.show();
        } else if !want && visible {
            let _ = pill.hide();
        }
    }
}
```

- [ ] **Passo 4: `src-tauri/src/app/notify.rs`** — dentro do `Ok(snapshot) => { … }`, depois de `super::tray::refresh(app, &snapshot);`, acrescentar:

```rust
            super::windows::sync_pill(app, &snapshot);
```

- [ ] **Passo 5: `src/components/FloatingPill.tsx`**

```tsx
import { t } from '../i18n/pt-BR';
import { formatTime } from '../lib/timer';
import { MaterialIcon } from './MaterialIcon';

interface FloatingPillProps {
  seconds: number;
  taskTitle: string;
  disabled: boolean;
  onPause: () => void;
  onOpenMain: () => void;
}

export function FloatingPill({ seconds, taskTitle, disabled, onPause, onOpenMain }: FloatingPillProps) {
  return (
    <div className="conic-ring rounded-full" data-tauri-drag-region>
      <div
        role="region"
        aria-label={t.pill.region(taskTitle)}
        title={taskTitle}
        data-tauri-drag-region
        className="bg-surface-container-lowest rounded-full pl-4 pr-2 py-2 flex items-center justify-between gap-4 min-w-[208px] cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center gap-2.5" data-tauri-drag-region>
          <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-secondary" aria-hidden="true" data-tauri-drag-region />
          <button
            type="button"
            onClick={onOpenMain}
            title={t.pill.openMain}
            className="font-mono text-mono-lg tabular-nums text-on-surface tracking-tight hover:text-secondary transition-colors duration-150 cursor-pointer"
          >
            {formatTime(seconds)}
          </button>
        </div>
        <button
          type="button"
          onClick={onPause}
          disabled={disabled}
          aria-label={t.pill.pause}
          title={t.pill.pause}
          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-primary text-on-primary border border-primary hover:bg-primary-container transition-colors duration-150 shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <MaterialIcon name="pause" className="text-[20px]" filled />
        </button>
      </div>
    </div>
  );
}
```

A pill só existe com timer rodando (some ao pausar), então o botão é só "Pausar"; "Retomar" fica na bandeja e no dock.

- [ ] **Passo 6: `src/windows/PillApp.tsx`**

```tsx
import { useEffect } from 'react';
import { FloatingPill } from '../components/FloatingPill';
import { useNow } from '../hooks/useNow';
import { useSnapshot } from '../hooks/useSnapshot';
import { api } from '../lib/api';
import { visibleTimer } from '../lib/tasks';
import { elapsedSeconds } from '../lib/timer';

export default function PillApp() {
  const snapshot = useSnapshot();
  const now = useNow(1000);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.classList.remove('bg-surface');
    document.body.style.background = 'transparent';
  }, []);

  const timer = snapshot ? visibleTimer(snapshot.currentTimer, snapshot.tasks) : null;
  if (!snapshot || !timer) return null;
  const task = snapshot.tasks.find((x) => x.id === timer.taskId);

  return (
    <div className="h-screen w-screen flex items-center justify-center" data-tauri-drag-region>
      <FloatingPill
        seconds={elapsedSeconds(timer.start, now)}
        taskTitle={task?.name ?? timer.taskName ?? ''}
        disabled={!snapshot.online}
        onPause={() => api.stopTimer().catch((e) => console.error('stop_timer', e))}
        onOpenMain={() => api.showMainWindow()}
      />
    </div>
  );
}
```

- [ ] **Passo 7: `src/main.tsx`** — escolher a raiz pelo label da janela. Substituir as linhas finais por:

```tsx
import { getCurrentWindow } from '@tauri-apps/api/window';
import MainApp from './windows/MainApp.tsx';
import PillApp from './windows/PillApp.tsx';
import './index.css';

const isPill = getCurrentWindow().label === 'pill';

createRoot(document.getElementById('root')!).render(isPill ? <PillApp /> : <MainApp />);
```

- [ ] **Passo 8: verificar**

Run: `npm run lint && npm test && cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings`
Esperado: sem erros.

Manual (`npm run tauri dev`):
1. Dar play numa tarefa → a pill aparece sempre no topo, com fundo transparente ao redor e o tempo correndo.
2. Arrastar a pill pela borda/ponto → ela se move. "Sair" pela bandeja e abrir de novo → a pill volta na mesma posição quando houver timer.
3. Clicar no tempo → abre a janela principal. Clicar em pausar → timer para e a pill some.
4. Desligar "Pill flutuante" nas Configurações e salvar → com timer rodando, a pill não aparece.
5. Iniciar timer pelo ClickUp web numa tarefa **não** atribuída a você → a pill não aparece (timer ignorado).
6. macOS (se disponível): conferir a transparência; ela depende de `macOSPrivateApi: true` (já no config) e da feature `macos-private-api` (já no `Cargo.toml`).

- [ ] **Passo 9: commit**

```bash
git add -A
git commit -m "feat: pill flutuante sempre no topo com o timer atual"
```

---
### Tarefa 14: CI, release, auto-update e README

**Arquivos:**
- Criar: `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `src/components/UpdateBanner.tsx` (o `Dockerfile.release` e o `scripts/release-linux.sh`, só para build local, já vêm da Tarefa 0)
- Modificar: `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, `src/windows/MainApp.tsx`, `package.json`, `README.md`, `docs/SPEC.md`

**Interfaces:**
- Consome: todo o app.
- Produz: CI em todo push (`tsc`, `vitest`, `cargo test`) em runners nativos; release em tags `v*` em runners nativos (`.AppImage`, `.deb`, `.exe`, `.msi`, `.dmg` universal) e `latest.json` assinado; banner "Versão X disponível" no app.

- [ ] **Passo 1: chave do updater (manual, feita pelo usuário)**

```bash
npx tauri signer generate -w ~/.tauri/clickup-task-tracker.key
cat ~/.tauri/clickup-task-tracker.key.pub
```

Roda no devcontainer; para o `.key` ficar no host (e fora do repositório), monte `~/.tauri` no container (acrescente `"source=${localEnv:HOME}/.tauri,target=/home/dev/.tauri,type=bind"` em `mounts` do `devcontainer.json`) ou gere dentro do container e copie o arquivo com `docker cp`.

Guarde a senha escolhida. No GitHub do repositório → Settings → Secrets and variables → Actions, crie:
- `TAURI_SIGNING_PRIVATE_KEY` = conteúdo de `~/.tauri/clickup-task-tracker.key`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` = a senha

Nunca commite o arquivo `.key`.

- [ ] **Passo 2: dependências do updater**

```bash
cd src-tauri && cargo add tauri-plugin-updater@2 tauri-plugin-process@2 && cd ..
npm i @tauri-apps/plugin-updater@^2 @tauri-apps/plugin-process@^2
```

- [ ] **Passo 3: `src-tauri/tauri.conf.json`**

Em `bundle`, acrescentar `"createUpdaterArtifacts": true`. No nível raiz, acrescentar o bloco abaixo, colando em `pubkey` o conteúdo **inteiro** impresso pelo `cat` do Passo 1:

```json
  "plugins": {
    "updater": {
      "pubkey": "COLE_AQUI_O_CONTEUDO_DE_clickup-task-tracker.key.pub",
      "endpoints": [
        "https://github.com/PHPINHEIRO/clickUp-task-tracker/releases/latest/download/latest.json"
      ],
      "windows": { "installMode": "passive" }
    }
  }
```

Run: `grep -c COLE_AQUI src-tauri/tauri.conf.json`
Esperado: `0` (a chave foi colada).

- [ ] **Passo 4: plugins em `src-tauri/src/lib.rs`** — depois de `.plugin(tauri_plugin_opener::init())`, acrescentar:

```rust
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
```

- [ ] **Passo 5: permissões** — em `src-tauri/capabilities/default.json`, acrescentar a `permissions`: `"updater:default"` e `"process:allow-restart"`.

- [ ] **Passo 6: `src/components/UpdateBanner.tsx`**

```tsx
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { useEffect, useState } from 'react';
import { t } from '../i18n/pt-BR';
import { Banner } from './Banner';

export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    check()
      .then(setUpdate)
      .catch(() => setUpdate(null)); // sem rede, repo privado ou build de dev: ignora
  }, []);

  if (!update) return null;

  return (
    <Banner
      tone="info"
      icon="system_update"
      message={t.update.available(update.version)}
      action={{
        label: busy ? t.update.installing : t.update.install,
        disabled: busy,
        onClick: async () => {
          setBusy(true);
          try {
            await update.downloadAndInstall();
            await relaunch();
          } finally {
            setBusy(false);
          }
        },
      }}
    />
  );
}
```

- [ ] **Passo 7: `src/windows/MainApp.tsx`** — importar `import { UpdateBanner } from '../components/UpdateBanner';` e, no `return`, colocar `<UpdateBanner />` como primeiro filho da `div` raiz (antes da faixa de erro).

- [ ] **Passo 8: `.github/workflows/ci.yml`**

O CI **não** usa as imagens Docker do projeto. Roda direto no runner `ubuntu-22.04` (mesma base das imagens), com as actions oficiais e dois jobs em paralelo, para o frontend falhar rápido sem esperar a compilação do Rust. Os pacotes do `apt` vêm de `scripts/tauri-apt-deps.txt`, a mesma lista dos Dockerfiles.

```yaml
name: CI

on:
  push:
    branches: ['**']
  pull_request:

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  frontend:
    runs-on: ubuntu-22.04
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm test

  rust:
    runs-on: ubuntu-22.04
    steps:
      - uses: actions/checkout@v4
      - name: Dependências do Tauri
        run: |
          sudo apt-get update
          xargs -a scripts/tauri-apt-deps.txt sudo apt-get install -y
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - uses: dtolnay/rust-toolchain@stable
      - uses: swatinem/rust-cache@v2
        with:
          workspaces: src-tauri
      - run: npm ci --omit=dev
      - run: npm run build # o generate_context! exige ../dist
      - run: cargo test --manifest-path src-tauri/Cargo.toml
```

- [ ] **Passo 9: `.github/workflows/release.yml`**

Os três sistemas buildam em runners nativos com o `tauri-action`, que também monta o `latest.json` do auto-update juntando as plataformas. O `Dockerfile.release` fica só para build local (Passo 12); o release oficial não passa por ele. Como o `ubuntu-22.04` é a mesma base da imagem, os pacotes Linux saem equivalentes. Os pacotes do `apt` vêm de `scripts/tauri-apt-deps.txt`, a mesma lista dos Dockerfiles.

```yaml
name: Release

on:
  push:
    tags: ['v*']

permissions:
  contents: write

jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        include:
          - platform: macos-latest
            args: --target universal-apple-darwin
          - platform: ubuntu-22.04
            args: ''
          - platform: windows-latest
            args: ''
    runs-on: ${{ matrix.platform }}
    steps:
      - uses: actions/checkout@v4
      - name: Dependências do Tauri (Linux)
        if: matrix.platform == 'ubuntu-22.04'
        run: |
          sudo apt-get update
          xargs -a scripts/tauri-apt-deps.txt sudo apt-get install -y
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - uses: dtolnay/rust-toolchain@stable
        with:
          targets: ${{ matrix.platform == 'macos-latest' && 'aarch64-apple-darwin,x86_64-apple-darwin' || '' }}
      - uses: swatinem/rust-cache@v2
        with:
          workspaces: src-tauri
      - run: npm ci --omit=dev
      - uses: tauri-apps/tauri-action@v0
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}
          TAURI_SIGNING_PRIVATE_KEY_PASSWORD: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}
        with:
          tagName: ${{ github.ref_name }}
          releaseName: clickUp-task-tracker ${{ github.ref_name }}
          releaseBody: Veja o README para instalar em cada sistema.
          releaseDraft: false
          prerelease: false
          args: ${{ matrix.args }}
```

- [ ] **Passo 10: `README.md` final**

````markdown
# clickUp-task-tracker

App de bandeja para Linux, Windows e macOS que mostra as tarefas do ClickUp atribuídas a você, controla o timer e soma as horas do dia, da semana e do mês contra as suas metas.

## Instalar

Baixe o arquivo do seu sistema na página de [Releases](https://github.com/PHPINHEIRO/clickUp-task-tracker/releases).

| Sistema | Arquivo |
|---|---|
| Linux | `.AppImage` (qualquer distro) ou `.deb` (Debian/Ubuntu) |
| Windows | `.exe` (instalador) ou `.msi` |
| macOS | `.dmg` (Intel e Apple Silicon) |

Os instaladores ainda não são assinados. Na primeira abertura:

- **Windows:** o SmartScreen mostra "O Windows protegeu o computador". Clique em **Mais informações → Executar mesmo assim**.
- **macOS:** o sistema diz que o app não pode ser aberto. Vá em **Ajustes do Sistema → Privacidade e Segurança → Abrir mesmo assim**, ou rode no Terminal:
  ```bash
  xattr -dr com.apple.quarantine /Applications/clickUp-task-tracker.app
  ```
- **Linux (AppImage):** `chmod +x clickUp-task-tracker_*.AppImage` e execute. No GNOME, o ícone da bandeja precisa da extensão "AppIndicator and KStatusNotifierItem Support".

## Conectar

1. No ClickUp, abra **Configurações → Apps** e gere um **API Token** (começa com `pk_`).
2. Cole o token no app. Ele fica no cofre de senhas do sistema (Secret Service, Gerenciador de Credenciais ou Keychain), nunca em arquivo.
3. Se o token acessar mais de um workspace, escolha qual acompanhar. Dá para trocar depois em **Trocar conta**.

Login com OAuth chega numa próxima versão.

## Usar

- **Bandeja:** o menu mostra a tarefa rodando e o tempo, com Pausar/Retomar, Abrir, Sincronizar e Sair. No Linux, o clique no ícone só abre o menu; use **Abrir** ou o atalho.
- **Atalho global:** `Ctrl+Alt+T` abre a janela (dá para mudar nas Configurações).
- **Fechar a janela** só esconde; o app continua na bandeja.
- **Pill flutuante:** aparece sempre no topo enquanto houver timer rodando. Arraste para onde quiser; a posição fica salva.
- **Metas:** em Configurações, informe a carga semanal e os dias úteis. Meta diária = semanal ÷ dias úteis; meta mensal = diária × dias úteis do mês.
- **Offline:** o app mostra os últimos dados com o horário da sincronização e desabilita play/pause e troca de status até a conexão voltar.

O app só lê suas tarefas, muda o status, inicia/para o timer e lê suas horas. Ele não cria, edita nem exclui tarefas.

## Desenvolvimento

Nada de Rust ou Node no seu computador: o ambiente inteiro vive no devcontainer (`.devcontainer/`). Você só precisa de Docker e do VS Code com a extensão **Dev Containers** (ou a CLI `@devcontainers/cli`).

1. Abra a pasta no VS Code e rode **Dev Containers: Reopen in Container** (a primeira vez demora, pois compila a imagem).
2. No terminal do container:

```bash
npm install
npm run tauri dev     # app em modo dev (a janela abre no seu desktop via X11)
npm test              # Vitest
npm run lint          # tsc --noEmit
cargo test --manifest-path src-tauri/Cargo.toml
```

Para a janela aparecer, o container usa o X11 do host (`xhost` é liberado automaticamente) e o DBus da sessão, que dá ao app a bandeja e o cofre de senhas reais.

### Build de release local (Linux)

O build de release usa outra imagem (`Dockerfile.release`), enxuta e sem ferramentas de teste. A chave do updater entra como secret do BuildKit; não fica na imagem.

```bash
TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/clickup-task-tracker.key)" \
TAURI_SIGNING_PRIVATE_KEY_PASSWORD='<sua senha>' \
./scripts/release-linux.sh
```

Os pacotes (`.AppImage`, `.deb` e `.sig`) saem em `src-tauri/target/release/bundle/`. Isso é só para teste local; as releases oficiais (todos os sistemas) saem do GitHub Actions.

## Publicar uma versão

1. Atualize `version` no `package.json` e no `src-tauri/Cargo.toml`.
2. `git tag v0.2.0 && git push origin v0.2.0`.
3. O workflow **Release** gera os instaladores e o `latest.json` do auto-update (runners nativos de Linux, Windows e macOS).

O auto-update consulta `releases/latest/download/latest.json`. Enquanto o repositório for privado, esse arquivo não é acessível sem login e o app não encontra atualizações. Para ativar, torne as releases públicas (repo público ou um repositório público só de releases, trocando o endpoint em `src-tauri/tauri.conf.json`).
````

- [ ] **Passo 11: atualizar o status da SPEC** — em `docs/SPEC.md`, trocar a linha `Status: especificação acordada em 2026-12-09. Plano de implementação ainda não iniciado.` por:

```markdown
Status: especificação acordada em 2026-12-09. Plano de implementação: [docs/superpowers/plans/2026-12-10-clickup-task-tracker-v1.md](superpowers/plans/2026-12-10-clickup-task-tracker-v1.md).
```

- [ ] **Passo 12: verificar localmente**

No devcontainer:

Run: `npm run lint && npm test && cargo test --manifest-path src-tauri/Cargo.toml`
Esperado: tudo PASS.

No host (só precisa de Docker), build de release pela imagem enxuta:

Run: `TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/clickup-task-tracker.key)" TAURI_SIGNING_PRIVATE_KEY_PASSWORD='<sua senha>' ./scripts/release-linux.sh`
Esperado: em `src-tauri/target/release/bundle/` existem `appimage/*.AppImage`, `appimage/*.AppImage.sig`, `deb/*.deb`. Confira que a imagem de release não tem as ferramentas de teste: `docker run --rm --entrypoint sh $(docker build -q -f Dockerfile.release --target build .) -c 'command -v xvfb-run || echo sem-xvfb'` imprime `sem-xvfb` (o build usa o cache e é rápido).

Instale o `.deb` **no host** (é o app pronto, não o ambiente de dev): `sudo apt install ./src-tauri/target/release/bundle/deb/*.deb`, abra pelo menu do sistema e confira que o autostart foi criado: `ls ~/.config/autostart/` mostra um `.desktop` do app.

- [ ] **Passo 13: commit e primeira release**

```bash
git add -A
git commit -m "ci: CI, release multiplataforma e auto-update"
git push origin main
```

Esperado: workflow **CI** verde no GitHub (jobs `frontend` e `rust`). Depois:

```bash
git tag v0.1.0
git push origin v0.1.0
```

Esperado: workflow **Release** verde e uma release `v0.1.0` com `.AppImage`, `.deb`, `.exe`, `.msi`, `.dmg` e `latest.json`.

---

## Cobertura da SPEC

| SPEC | Tarefa |
|---|---|
| 1 Plataformas, artefatos, tauri-action por tag `v*` | 2, 14 |
| 1 Auto-update assinado | 14 |
| 1 README com SmartScreen e `xattr` | 14 |
| 1 pt-BR com strings centralizadas | 6 (`i18n.rs`), 9 (`pt-BR.ts`) |
| 2 Token pessoal; OAuth desabilitado "em breve" | 7, 10 |
| 2 Várias contas, uma ativa, "Trocar conta" | 6, 7, 10 |
| 2 Um workspace ativo por conta | 6, 7, 10 |
| 2 Token no cofre do SO | 7 |
| 3 React/Vite/Tailwind reaproveitando o design | 9, 10, 12, 13 |
| 3 Chamadas ao ClickUp só no Rust; React via invoke/eventos | 5, 8 |
| 3 SQLite (config por conta + cache) | 6 |
| 3 Limpeza do protótipo | 1, 10 |
| 4 Tarefas atribuídas, com subtarefas; fechadas ocultas | 5, 4, 10 |
| 4 Filtros status (união case-insensitive, cor), lista/space, busca | 4, 9 |
| 4 Ordenação (timer no topo, tipo, `date_updated`) | 4 |
| 4 Abrir no navegador | 10 |
| 4.1 Status só da lista, `PUT` só com `status` | 5, 7, 9 |
| 5 Start/stop, cronômetro local, troca automática | 5, 7, 3/1 (`elapsedSeconds`), 10 |
| 5 Status fechado não para o timer | 7 (nada para o timer além do usuário) |
| 5 Timer em tarefa não atribuída é ignorado | 4, 6 (`visible_timer`) |
| 5.1 Horas de hoje/semana/mês das time entries, segunda, fuso do ClickUp | 3, 7 |
| 5.1 Meta semanal, dias úteis, diária e mensal | 3, 12 |
| 6 Polling 60 s / 5 min / 30 s + Sincronizar | 8, 10, 11 |
| 6 429 com backoff | 5 |
| 6 Offline com aviso e ações desabilitadas, sem fila | 7, 10 |
| 7 Bandeja e menu; Linux abre só menu | 11 |
| 7 Fechar oculta | 11 |
| 7 Iniciar com o sistema (padrão ligado) | 11, 12 |
| 7 Atalho global configurável | 11, 12 |
| 7 Pill sempre no topo, arrastável, lembra posição, desligável | 13 |
| 8 `cargo test` com wiremock e testes do SQLite | 5, 6, 7 |
| 8 Vitest de períodos/metas e relógio | 1, 3 |
| 8 CI: `tsc`, `cargo test`, `vitest`; release em tags | 14 |
