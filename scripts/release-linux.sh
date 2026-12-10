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
