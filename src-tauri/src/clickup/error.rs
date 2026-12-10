#[derive(Debug, thiserror::Error)]
pub enum ApiError {
    // O detalhe técnico (em inglês) só vai para o log; o texto mostrado é pt-BR.
    #[error("sem conexão com o ClickUp")]
    Network(String),
    #[error("token do ClickUp inválido ou revogado")]
    Unauthorized,
    #[error("limite de requisições do ClickUp atingido; tente de novo em instantes")]
    RateLimited,
    #[error("o ClickUp respondeu {status}: {body}")]
    Http { status: u16, body: String },
    #[error("resposta inesperada do ClickUp")]
    Decode(String),
}

impl ApiError {
    pub fn network(e: impl ToString) -> Self {
        let detail = e.to_string();
        eprintln!("rede: {detail}");
        Self::Network(detail)
    }

    pub fn decode(e: impl ToString) -> Self {
        let detail = e.to_string();
        eprintln!("resposta do ClickUp: {detail}");
        Self::Decode(detail)
    }
}
