use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::db::DbState;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub role: String,
    pub created_at: String,
}

/// Returns all student profiles ordered by creation time.
/// Seeds a default `"Demo Student"` profile if no student profiles exist yet.
pub fn list_profiles_inner(conn: &Connection) -> Result<Vec<Profile>, String> {
    let student_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM profiles WHERE role = 'student'",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to count student profiles: {e}"))?;

    if student_count == 0 {
        let id = Uuid::new_v4().to_string();
        let created_at = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO profiles (id, name, role, created_at) VALUES (?1, ?2, 'student', ?3)",
            params![id, "Demo Student", created_at],
        )
        .map_err(|e| format!("Failed to seed default student profile: {e}"))?;
    }

    let mut stmt = conn
        .prepare(
            "SELECT id, name, role, created_at
             FROM profiles
             WHERE role = 'student'
             ORDER BY created_at ASC, rowid ASC",
        )
        .map_err(|e| format!("Failed to prepare profile list query: {e}"))?;

    let rows = stmt
        .query_map([], |row| {
            Ok(Profile {
                id: row.get(0)?,
                name: row.get(1)?,
                role: row.get(2)?,
                created_at: row.get(3)?,
            })
        })
        .map_err(|e| format!("Failed to query student profiles: {e}"))?;

    let mut profiles = Vec::new();
    for row in rows {
        profiles.push(row.map_err(|e| format!("Failed to read profile row: {e}"))?);
    }

    Ok(profiles)
}

/// Creates a new local profile with a trimmed non-empty name and validated role
/// (defaults to `"student"`).
pub fn create_profile_inner(
    conn: &Connection,
    name: String,
    role: Option<String>,
) -> Result<Profile, String> {
    let trimmed_name = name.trim();
    if trimmed_name.is_empty() {
        return Err("Profile name cannot be empty.".to_string());
    }

    let resolved_role = role.unwrap_or_else(|| "student".to_string());
    if resolved_role != "student" && resolved_role != "educator" {
        return Err(format!(
            "Invalid profile role '{resolved_role}'. Expected 'student' or 'educator'."
        ));
    }

    let profile = Profile {
        id: Uuid::new_v4().to_string(),
        name: trimmed_name.to_string(),
        role: resolved_role,
        created_at: Utc::now().to_rfc3339(),
    };

    conn.execute(
        "INSERT INTO profiles (id, name, role, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![profile.id, profile.name, profile.role, profile.created_at],
    )
    .map_err(|e| format!("Failed to create profile: {e}"))?;

    Ok(profile)
}

/// Deletes a profile by ID. SQLite `ON DELETE CASCADE` removes associated
/// sessions, attempts, and mastery records automatically.
pub fn delete_profile_inner(conn: &Connection, profile_id: &str) -> Result<(), String> {
    let affected = conn
        .execute("DELETE FROM profiles WHERE id = ?1", params![profile_id])
        .map_err(|e| format!("Failed to delete profile: {e}"))?;

    if affected == 0 {
        return Err(format!("Profile '{profile_id}' not found."));
    }

    Ok(())
}

#[tauri::command]
pub fn list_profiles(db: tauri::State<'_, DbState>) -> Result<Vec<Profile>, String> {
    let conn =
        db.0.lock()
            .map_err(|e| format!("Failed to acquire database lock: {e}"))?;
    list_profiles_inner(&conn)
}

#[tauri::command]
pub fn create_profile(
    db: tauri::State<'_, DbState>,
    name: String,
    role: Option<String>,
) -> Result<Profile, String> {
    let conn =
        db.0.lock()
            .map_err(|e| format!("Failed to acquire database lock: {e}"))?;
    create_profile_inner(&conn, name, role)
}

#[tauri::command]
pub fn delete_profile(db: tauri::State<'_, DbState>, profile_id: String) -> Result<(), String> {
    let conn =
        db.0.lock()
            .map_err(|e| format!("Failed to acquire database lock: {e}"))?;
    delete_profile_inner(&conn, &profile_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::init_in_memory_db;

    #[test]
    fn list_profiles_seeds_default_demo_student_once() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");

        let first_list = list_profiles_inner(&conn).expect("list_profiles should succeed");
        assert_eq!(first_list.len(), 1);
        assert_eq!(first_list[0].name, "Demo Student");
        assert_eq!(first_list[0].role, "student");
        assert!(!first_list[0].id.is_empty());
        assert!(!first_list[0].created_at.is_empty());

        let second_list = list_profiles_inner(&conn).expect("second list_profiles should succeed");
        assert_eq!(second_list, first_list);
    }

    #[test]
    fn create_and_list_profiles_trims_name_and_filters_students() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");

        let alice = create_profile_inner(&conn, "  Alice  ".to_string(), None)
            .expect("creating default-role profile should succeed");
        assert_eq!(alice.name, "Alice");
        assert_eq!(alice.role, "student");

        let bob = create_profile_inner(&conn, "Bob".to_string(), Some("student".to_string()))
            .expect("creating student profile should succeed");
        assert_eq!(bob.name, "Bob");
        assert_eq!(bob.role, "student");

        let educator =
            create_profile_inner(&conn, "Dr. Smith".to_string(), Some("educator".to_string()))
                .expect("creating educator profile should succeed");
        assert_eq!(educator.role, "educator");

        let students = list_profiles_inner(&conn).expect("list_profiles should succeed");
        assert_eq!(students.len(), 2);
        assert_eq!(students[0].id, alice.id);
        assert_eq!(students[1].id, bob.id);
    }

    #[test]
    fn create_profile_rejects_empty_and_whitespace_names() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");

        let empty_err = create_profile_inner(&conn, String::new(), None)
            .expect_err("empty name should be rejected");
        assert!(empty_err.to_lowercase().contains("empty"));

        let whitespace_err = create_profile_inner(&conn, "   \t\n  ".to_string(), None)
            .expect_err("whitespace-only name should be rejected");
        assert!(whitespace_err.to_lowercase().contains("empty"));
    }

    #[test]
    fn create_profile_rejects_invalid_role() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");

        let err = create_profile_inner(&conn, "Charlie".to_string(), Some("admin".to_string()))
            .expect_err("invalid role should be rejected");
        assert!(err.contains("Invalid profile role"));
    }

    #[test]
    fn delete_profile_errors_when_not_found() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");

        let err = delete_profile_inner(&conn, "missing-profile-id")
            .expect_err("deleting missing profile should fail");
        assert!(err.contains("not found"));
    }

    #[test]
    fn delete_profile_cascades_student_records_without_affecting_quizzes() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");
        let ts = Utc::now().to_rfc3339();

        let student = create_profile_inner(&conn, "Dana".to_string(), None)
            .expect("student profile should be created");

        conn.execute(
            "INSERT INTO quizzes (id, title, created_at, updated_at) VALUES ('q1', 'Math', ?1, ?1)",
            params![&ts],
        )
        .expect("quiz should insert");
        conn.execute(
            "INSERT INTO questions (id, question_type, prompt_text, created_at, updated_at)
             VALUES ('qn1', 'true_false', '2 + 2 = 4', ?1, ?1)",
            params![&ts],
        )
        .expect("question should insert");
        conn.execute(
            "INSERT INTO quiz_questions (quiz_id, question_id, sort_order, added_at)
             VALUES ('q1', 'qn1', 0, ?1)",
            params![&ts],
        )
        .expect("quiz_question should insert");
        conn.execute(
            "INSERT INTO quiz_sessions (id, student_id, quiz_id, mode, local_date, started_at)
             VALUES ('sess1', ?1, 'q1', 'daily', '2026-05-01', ?2)",
            params![&student.id, &ts],
        )
        .expect("session should insert");
        conn.execute(
            "INSERT INTO question_attempts
             (id, session_id, student_id, quiz_id, question_id, selected_option_ids_json, is_correct, answered_at)
             VALUES ('att1', 'sess1', ?1, 'q1', 'qn1', '[\"opt1\"]', 1, ?2)",
            params![&student.id, &ts],
        )
        .expect("attempt should insert");
        conn.execute(
            "INSERT INTO question_mastery
             (student_id, quiz_id, question_id, status, total_attempts, total_correct)
             VALUES (?1, 'q1', 'qn1', 'active', 1, 1)",
            params![&student.id],
        )
        .expect("mastery should insert");

        delete_profile_inner(&conn, &student.id).expect("delete_profile should succeed");

        let profile_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM profiles WHERE id = ?1",
                params![&student.id],
                |r| r.get(0),
            )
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
        let question_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM questions", [], |r| r.get(0))
            .unwrap();

        assert_eq!(profile_count, 0);
        assert_eq!(session_count, 0);
        assert_eq!(attempt_count, 0);
        assert_eq!(mastery_count, 0);
        assert_eq!(quiz_count, 1);
        assert_eq!(question_count, 1);
    }
}
