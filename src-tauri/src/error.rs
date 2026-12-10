use serde::{Serialize, Serializer};

use crate::clickup::error::ApiError;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error(transparent)]
    Api(#[from] ApiError),
    /// O texto original (em inglês) só vai para o log; a interface mostra a mensagem em pt-BR.
    #[error("erro no banco de dados local")]
    Db(rusqlite::Error),
    #[error("erro no cofre de senhas do sistema")]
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

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        eprintln!("banco local: {e}");
        AppError::Db(e)
    }
}

impl AppError {
    /// Erro do cofre de senhas: registra o detalhe técnico e guarda só para depuração.
    pub fn secret(detail: impl ToString) -> Self {
        let detail = detail.to_string();
        eprintln!("cofre de senhas: {detail}");
        AppError::Secret(detail)
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
