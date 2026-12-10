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
        keyring::Entry::new(SERVICE, &account_id.to_string())
            .map_err(|e| AppError::Secret(e.to_string()))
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
