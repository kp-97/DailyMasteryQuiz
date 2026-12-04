use std::fs;
use std::path::Path;
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{params, Connection};

/// Thread-safe wrapper around the SQLite connection managed by Tauri app state.
pub struct DbState(pub Mutex<Connection>);

struct Migration {
    version: i64,
    sql: &'static str,
}

const MIGRATIONS: &[Migration] = &[Migration {
    version: 1,
    sql: include_str!("migrations/001_init.sql"),
}];

/// Opens (or creates) `quiz_maker.db` inside `app_data_dir`, configures SQLite pragmas,
/// and applies all pending schema migrations idempotently.
pub fn init_db(app_data_dir: &Path) -> Result<Connection, String> {
    fs::create_dir_all(app_data_dir)
        .map_err(|e| format!("Failed to create app data directory: {e}"))?;

    let db_path = app_data_dir.join("quiz_maker.db");
    let mut conn =
        Connection::open(&db_path).map_err(|e| format!("Failed to open SQLite database: {e}"))?;

    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
        .map_err(|e| format!("Failed to configure SQLite pragmas: {e}"))?;

    run_migrations(&mut conn)?;
    Ok(conn)
}

/// Opens an in-memory SQLite database with foreign keys enabled and all migrations applied.
/// Intended for fast unit and integration tests.
pub fn init_in_memory_db() -> Result<Connection, String> {
    let mut conn = Connection::open_in_memory()
        .map_err(|e| format!("Failed to open in-memory SQLite database: {e}"))?;

    conn.execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(|e| format!("Failed to enable SQLite foreign keys: {e}"))?;

    run_migrations(&mut conn)?;
    Ok(conn)
}

/// Applies any unapplied schema migrations tracked in `schema_migrations`.
pub fn run_migrations(conn: &mut Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL
        );",
    )
    .map_err(|e| format!("Failed to ensure schema_migrations table: {e}"))?;

    for migration in MIGRATIONS {
        let already_applied: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = ?1)",
                params![migration.version],
                |row| row.get(0),
            )
            .map_err(|e| format!("Failed to query schema_migrations: {e}"))?;

        if already_applied {
            continue;
        }

        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to start migration transaction: {e}"))?;

        tx.execute_batch(migration.sql)
            .map_err(|e| format!("Failed to apply migration {}: {e}", migration.version))?;

        let applied_at = Utc::now().to_rfc3339();
        tx.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
            params![migration.version, applied_at],
        )
        .map_err(|e| format!("Failed to record migration {}: {e}", migration.version))?;

        tx.commit()
            .map_err(|e| format!("Failed to commit migration {}: {e}", migration.version))?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    fn now_iso() -> String {
        Utc::now().to_rfc3339()
    }

    #[test]
    fn migrations_apply_cleanly_and_are_idempotent() {
        let mut conn = init_in_memory_db().expect("in-memory db should initialize");

        let migration_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM schema_migrations", [], |row| {
                row.get(0)
            })
            .expect("should count schema_migrations");
        assert_eq!(migration_count, 1);

        // Running migrations a second time should be a no-op.
        run_migrations(&mut conn).expect("re-running migrations should be idempotent");

        let migration_count_after: i64 = conn
            .query_row("SELECT COUNT(*) FROM schema_migrations", [], |row| {
                row.get(0)
            })
            .expect("should count schema_migrations after rerun");
        assert_eq!(migration_count_after, 1);

        // Verify all expected tables and indexes exist.
        let expected_tables = [
            "profiles",
            "quizzes",
            "questions",
            "quiz_questions",
            "question_options",
            "quiz_sessions",
            "question_attempts",
            "question_mastery",
            "schema_migrations",
        ];
        for table in expected_tables {
            let exists: bool = conn
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
                    params![table],
                    |row| row.get(0),
                )
                .expect("should query sqlite_master for table");
            assert!(exists, "expected table '{table}' to exist");
        }

        let expected_indexes = [
            "idx_attempts_mastery_window",
            "idx_sessions_student_quiz_date",
        ];
        for index in expected_indexes {
            let exists: bool = conn
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?1)",
                    params![index],
                    |row| row.get(0),
                )
                .expect("should query sqlite_master for index");
            assert!(exists, "expected index '{index}' to exist");
        }
    }

    #[test]
    fn init_db_creates_file_enables_wal_and_persists_across_reopen() {
        let temp_dir = std::env::temp_dir().join(format!("quiz_maker_db_test_{}", Uuid::new_v4()));

        {
            let conn = init_db(&temp_dir).expect("init_db should succeed");
            assert!(temp_dir.join("quiz_maker.db").exists());

            let fk_enabled: i64 = conn
                .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
                .expect("should read foreign_keys pragma");
            assert_eq!(fk_enabled, 1);

            let journal_mode: String = conn
                .query_row("PRAGMA journal_mode", [], |row| row.get(0))
                .expect("should read journal_mode pragma");
            assert_eq!(journal_mode.to_lowercase(), "wal");

            conn.execute(
                "INSERT INTO profiles (id, name, role, created_at) VALUES (?1, ?2, ?3, ?4)",
                params!["p1", "Demo Student", "student", now_iso()],
            )
            .expect("should insert profile");
        }

        // Re-opening should not re-run migrations or lose data.
        {
            let conn = init_db(&temp_dir).expect("re-opening init_db should succeed");
            let name: String = conn
                .query_row("SELECT name FROM profiles WHERE id = 'p1'", [], |row| {
                    row.get(0)
                })
                .expect("persisted profile should remain after reopen");
            assert_eq!(name, "Demo Student");
        }

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn foreign_keys_and_cascades_are_enforced() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");
        let ts = now_iso();

        // Reject inserting a quiz_question for a nonexistent quiz/question.
        let bad_fk = conn.execute(
            "INSERT INTO quiz_questions (quiz_id, question_id, sort_order, added_at)
             VALUES ('missing-quiz', 'missing-question', 0, ?1)",
            params![&ts],
        );
        assert!(
            bad_fk.is_err(),
            "foreign key constraint should reject orphan row"
        );

        // Seed profile, quiz, question, option, quiz_question, session, attempt, mastery.
        conn.execute(
            "INSERT INTO profiles (id, name, role, created_at) VALUES ('s1', 'Alice', 'student', ?1)",
            params![&ts],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO quizzes (id, title, created_at, updated_at) VALUES ('q1', 'Biology', ?1, ?1)",
            params![&ts],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO questions (id, question_type, prompt_text, created_at, updated_at)
             VALUES ('qn1', 'single_choice', 'What is ATP?', ?1, ?1)",
            params![&ts],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO quiz_questions (quiz_id, question_id, sort_order, added_at)
             VALUES ('q1', 'qn1', 0, ?1)",
            params![&ts],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO question_options (id, question_id, label, is_correct, sort_order)
             VALUES ('opt1', 'qn1', 'Energy molecule', 1, 0)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO quiz_sessions (id, student_id, quiz_id, mode, local_date, started_at)
             VALUES ('sess1', 's1', 'q1', 'daily', '2026-05-01', ?1)",
            params![&ts],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO question_attempts
             (id, session_id, student_id, quiz_id, question_id, selected_option_ids_json, is_correct, answered_at)
             VALUES ('att1', 'sess1', 's1', 'q1', 'qn1', '[\"opt1\"]', 1, ?1)",
            params![&ts],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO question_mastery
             (student_id, quiz_id, question_id, status, total_attempts, total_correct)
             VALUES ('s1', 'q1', 'qn1', 'active', 1, 1)",
            [],
        )
        .unwrap();

        // Deleting a profile cascades sessions, attempts, and mastery, leaving quizzes/questions intact.
        conn.execute("DELETE FROM profiles WHERE id = 's1'", [])
            .unwrap();

        let session_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM quiz_sessions", [], |r| r.get(0))
            .unwrap();
        let attempt_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM question_attempts", [], |r| r.get(0))
            .unwrap();
        let mastery_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM question_mastery", [], |r| r.get(0))
            .unwrap();
        let quiz_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM quizzes", [], |r| r.get(0))
            .unwrap();
        assert_eq!(session_count, 0);
        assert_eq!(attempt_count, 0);
        assert_eq!(mastery_count, 0);
        assert_eq!(quiz_count, 1);

        // Deleting a quiz cascades quiz_questions while leaving the question row itself intact.
        conn.execute("DELETE FROM quizzes WHERE id = 'q1'", [])
            .unwrap();
        let join_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM quiz_questions", [], |r| r.get(0))
            .unwrap();
        let question_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM questions", [], |r| r.get(0))
            .unwrap();
        assert_eq!(join_count, 0);
        assert_eq!(question_count, 1);

        // Deleting a question cascades its options.
        conn.execute("DELETE FROM questions WHERE id = 'qn1'", [])
            .unwrap();
        let option_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM question_options", [], |r| r.get(0))
            .unwrap();
        assert_eq!(option_count, 0);
    }

    #[test]
    fn check_constraints_reject_invalid_values() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");
        let ts = now_iso();

        // Invalid profile role.
        let invalid_role = conn.execute(
            "INSERT INTO profiles (id, name, role, created_at) VALUES ('p1', 'Bob', 'admin', ?1)",
            params![&ts],
        );
        assert!(
            invalid_role.is_err(),
            "invalid profile role should be rejected"
        );

        // Invalid question_type.
        let invalid_qtype = conn.execute(
            "INSERT INTO questions (id, question_type, prompt_text, created_at, updated_at)
             VALUES ('qn1', 'essay', 'Explain gravity.', ?1, ?1)",
            params![&ts],
        );
        assert!(
            invalid_qtype.is_err(),
            "invalid question_type should be rejected"
        );

        // Invalid mastery window: mastery_window_size < mastery_required_correct.
        let invalid_window = conn.execute(
            "INSERT INTO quizzes
             (id, title, daily_question_count, mastery_required_correct, mastery_window_size, created_at, updated_at)
             VALUES ('q1', 'Bad Quiz', 5, 4, 3, ?1, ?1)",
            params![&ts],
        );
        assert!(
            invalid_window.is_err(),
            "mastery_window_size < mastery_required_correct should be rejected"
        );

        // Invalid daily_question_count < 1.
        let invalid_daily_count = conn.execute(
            "INSERT INTO quizzes
             (id, title, daily_question_count, mastery_required_correct, mastery_window_size, created_at, updated_at)
             VALUES ('q2', 'Zero Daily', 0, 3, 4, ?1, ?1)",
            params![&ts],
        );
        assert!(
            invalid_daily_count.is_err(),
            "daily_question_count < 1 should be rejected"
        );

        // Invalid mastery_required_correct < 1.
        let invalid_required = conn.execute(
            "INSERT INTO quizzes
             (id, title, daily_question_count, mastery_required_correct, mastery_window_size, created_at, updated_at)
             VALUES ('q3', 'Zero Required', 5, 0, 4, ?1, ?1)",
            params![&ts],
        );
        assert!(
            invalid_required.is_err(),
            "mastery_required_correct < 1 should be rejected"
        );
    }
}
