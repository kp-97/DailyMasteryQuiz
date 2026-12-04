pub mod media;
pub mod profiles;
pub mod progress;
pub mod questions;
pub mod quizzes;
pub mod seed;
pub mod sessions;

use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HealthStatus {
    pub status: String,
    pub version: String,
}

#[tauri::command]
pub fn health_check() -> HealthStatus {
    HealthStatus {
        status: "ok".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn health_check_returns_ok_and_version() {
        let res = health_check();
        assert_eq!(res.status, "ok");
        assert!(!res.version.is_empty());
    }
}
