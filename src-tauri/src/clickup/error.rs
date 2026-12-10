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
