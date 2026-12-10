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
