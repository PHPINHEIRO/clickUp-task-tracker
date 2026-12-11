# clickUp-task-tracker

App de bandeja para Linux, Windows e macOS que mostra as tarefas do ClickUp atribuídas a você, controla o timer e soma as horas do dia, da semana e do mês contra as suas metas.

## Como é

<p align="center">
  <img src="docs/screenshots/tarefas.png" alt="Janela principal com o timer rodando, metas do dia, semana e mês e a lista de tarefas" width="320">
  &nbsp;
  <img src="docs/screenshots/configuracoes.png" alt="Tela de configurações: jornada semanal, pill, inicialização e atalho" width="320">
</p>

<p align="center">
  <img src="docs/screenshots/pill.png" alt="Pill flutuante com o timer e o botão de parar" width="260">
</p>

<sub>Dados de exemplo.</sub>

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

## Desinstalar por completo

Remover o programa não apaga o que o app guardou no seu computador. Para tirar tudo, siga os passos na ordem. Se quiser, antes de começar, abra o app e use **Remover** em cada conta (em **Trocar conta**), o que já apaga o token do cofre de senhas.

1. **Feche o app** (menu da bandeja → **Sair**).
2. **Desative a inicialização automática.** O app liga isso sozinho na primeira execução. Desligue **Iniciar com o sistema** em **Configurações** antes de desinstalar, ou apague a entrada depois (veja a tabela).
3. **Remova o programa.**
   - **Linux:** `.deb`: `sudo apt remove clickup-task-tracker`. `.AppImage`: apague o arquivo.
   - **Windows:** **Configurações → Aplicativos → clickUp-task-tracker → Desinstalar**.
   - **macOS:** arraste `clickUp-task-tracker.app` de `/Applications` para a Lixeira.
4. **Apague os dados locais** (cache de tarefas, configurações e posição da pill):

   | Sistema | Pastas e entradas a apagar |
   |---|---|
   | Linux | `~/.local/share/com.phpinheiro.clickup-task-tracker`, `~/.config/com.phpinheiro.clickup-task-tracker`, `~/.cache/com.phpinheiro.clickup-task-tracker` e `~/.config/autostart/clickUp-task-tracker.desktop` |
   | Windows | `%APPDATA%\com.phpinheiro.clickup-task-tracker` e `%LOCALAPPDATA%\com.phpinheiro.clickup-task-tracker`. A inicialização automática fica no `regedit`, em `HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run` (apague o valor `clickUp-task-tracker`) |
   | macOS | `~/Library/Application Support/com.phpinheiro.clickup-task-tracker`, `~/Library/Caches/com.phpinheiro.clickup-task-tracker`, `~/Library/WebKit/com.phpinheiro.clickup-task-tracker` e `~/Library/LaunchAgents/com.phpinheiro.clickup-task-tracker.plist` |

5. **Apague o token do cofre de senhas.** Ele fica sob o serviço `clickup-task-tracker`, uma entrada por conta.
   - **Linux:** `secret-tool clear service clickup-task-tracker` (pacote `libsecret-tools`), ou apague pelo **Senhas e Chaves** / KWallet.
   - **Windows:** **Gerenciador de Credenciais → Credenciais do Windows** e remova as entradas que contêm `clickup-task-tracker`.
   - **macOS:** **Acesso às Chaves**, busque `clickup-task-tracker` e apague, ou rode `security delete-generic-password -s clickup-task-tracker` (repita até aparecer "item not found").
6. **Revogue o token no ClickUp** (opcional, mas recomendado): em **Configurações → Apps**, apague o API Token que você gerou para o app.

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
