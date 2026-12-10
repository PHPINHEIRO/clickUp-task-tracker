# clickUp-task-tracker

App de bandeja para Linux, Windows e macOS que mostra as tarefas do ClickUp atribuídas a você, controla o timer e soma as horas do dia, da semana e do mês contra as suas metas.

## Instalar

Baixe o arquivo do seu sistema na página de [Releases](https://github.com/PHPINHEIRO/clickUp-task-tracker/releases).

| Sistema | Arquivo |
|---|---|
| Linux | `.AppImage` (qualquer distro) ou `.deb` (Debian/Ubuntu) |
| Windows | `.exe` (instalador) ou `.msi` |
| macOS | `.dmg` (Intel e Apple Silicon) |

Os instaladores ainda não são assinados (e o app do macOS não é notarizado). Na primeira abertura:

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

### Build local sem a chave do updater

`createUpdaterArtifacts` está ligado em `tauri.conf.json`, então um `npm run tauri build` sem `TAURI_SIGNING_PRIVATE_KEY` falha ao assinar os artefatos do updater. Para só testar o instalador localmente, desligue-o por linha de comando (sem editar o arquivo):

```bash
npm run tauri build -- --config '{"bundle":{"createUpdaterArtifacts":false}}'
```

## Publicar uma versão

1. Atualize `version` no `package.json` e no `src-tauri/Cargo.toml`.
2. `git tag v0.2.0 && git push origin v0.2.0`. A tag precisa ser `v` + a versão do `package.json` (igual à do `Cargo.toml`).
3. O workflow **Release** roda lint e testes, confere a tag e só então gera os instaladores e o `latest.json` do auto-update (runners nativos de Linux, Windows e macOS).

O auto-update consulta `releases/latest/download/latest.json`. Enquanto o repositório for privado, esse arquivo não é acessível sem login e o app não encontra atualizações. Para ativar, torne as releases públicas (repo público ou um repositório público só de releases, trocando o endpoint em `src-tauri/tauri.conf.json`).
