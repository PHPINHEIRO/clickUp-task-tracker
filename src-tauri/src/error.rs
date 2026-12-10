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
