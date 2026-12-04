use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::db::DbState;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct QuizSummary {
    pub id: String,
    pub title: String,
    pub description: String,
    pub daily_question_count: i64,
    pub mastery_required_correct: i64,
    pub mastery_window_size: i64,
    pub question_count: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct QuizInput {
    pub title: String,
    pub description: String,
    pub daily_question_count: i64,
    pub mastery_required_correct: i64,
    pub mastery_window_size: i64,
}

pub fn validate_quiz_input(input: &QuizInput) -> Result<(), String> {
    if input.title.trim().is_empty() {
        return Err("Quiz title is required.".to_string());
    }
    if input.daily_question_count < 1 {
        return Err("Daily session size must be at least 1.".to_string());
    }
    if input.mastery_required_correct < 1 {
        return Err("Required correct answers must be at least 1.".to_string());
    }
    if input.mastery_window_size < input.mastery_required_correct {
        return Err(
            "Mastery window size must be greater than or equal to required correct answers."
                .to_string(),
        );
    }
    Ok(())
}

fn row_to_quiz_summary(row: &Row<'_>) -> rusqlite::Result<QuizSummary> {
    Ok(QuizSummary {
        id: row.get(0)?,
        title: row.get(1)?,
        description: row.get(2)?,
        daily_question_count: row.get(3)?,
        mastery_required_correct: row.get(4)?,
        mastery_window_size: row.get(5)?,
        question_count: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

pub fn list_quizzes_inner(conn: &Connection) -> Result<Vec<QuizSummary>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT
                q.id,
                q.title,
                q.description,
                q.daily_question_count,
                q.mastery_required_correct,
                q.mastery_window_size,
                COUNT(qq.question_id) AS question_count,
                q.created_at,
                q.updated_at
             FROM quizzes q
             LEFT JOIN quiz_questions qq ON qq.quiz_id = q.id
             GROUP BY q.id
             ORDER BY q.updated_at DESC, q.created_at DESC",
        )
        .map_err(|e| format!("Failed to prepare list_quizzes query: {e}"))?;

    let rows = stmt
        .query_map([], row_to_quiz_summary)
        .map_err(|e| format!("Failed to query quizzes: {e}"))?;

    let mut quizzes = Vec::new();
    for row in rows {
        quizzes.push(row.map_err(|e| format!("Failed to read quiz row: {e}"))?);
    }

    Ok(quizzes)
}

pub fn get_quiz_detail_inner(conn: &Connection, quiz_id: &str) -> Result<QuizSummary, String> {
    conn.query_row(
        "SELECT
            q.id,
            q.title,
            q.description,
            q.daily_question_count,
            q.mastery_required_correct,
            q.mastery_window_size,
            COUNT(qq.question_id) AS question_count,
            q.created_at,
            q.updated_at
         FROM quizzes q
         LEFT JOIN quiz_questions qq ON qq.quiz_id = q.id
         WHERE q.id = ?1
         GROUP BY q.id",
        params![quiz_id],
        row_to_quiz_summary,
    )
    .optional()
    .map_err(|e| format!("Failed to fetch quiz detail: {e}"))?
    .ok_or_else(|| format!("Quiz not found: {quiz_id}"))
}

pub fn create_quiz_inner(conn: &Connection, input: &QuizInput) -> Result<QuizSummary, String> {
    validate_quiz_input(input)?;

    let id = Uuid::new_v4().to_string();
    let title = input.title.trim().to_string();
    let description = input.description.trim().to_string();
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO quizzes (
            id,
            title,
            description,
            daily_question_count,
            mastery_required_correct,
            mastery_window_size,
            created_at,
            updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            &id,
            &title,
            &description,
            input.daily_question_count,
            input.mastery_required_correct,
            input.mastery_window_size,
            &now,
            &now,
        ],
    )
    .map_err(|e| format!("Failed to create quiz: {e}"))?;

    Ok(QuizSummary {
        id,
        title,
        description,
        daily_question_count: input.daily_question_count,
        mastery_required_correct: input.mastery_required_correct,
        mastery_window_size: input.mastery_window_size,
        question_count: 0,
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_quiz_inner(
    conn: &Connection,
    quiz_id: &str,
    input: &QuizInput,
) -> Result<QuizSummary, String> {
    validate_quiz_input(input)?;

    let title = input.title.trim().to_string();
    let description = input.description.trim().to_string();
    let now = Utc::now().to_rfc3339();

    let affected = conn
        .execute(
            "UPDATE quizzes
             SET title = ?1,
                 description = ?2,
                 daily_question_count = ?3,
                 mastery_required_correct = ?4,
                 mastery_window_size = ?5,
                 updated_at = ?6
             WHERE id = ?7",
            params![
                &title,
                &description,
                input.daily_question_count,
                input.mastery_required_correct,
                input.mastery_window_size,
                &now,
                quiz_id,
            ],
        )
        .map_err(|e| format!("Failed to update quiz: {e}"))?;

    if affected == 0 {
        return Err(format!("Quiz not found: {quiz_id}"));
    }

    get_quiz_detail_inner(conn, quiz_id)
}

pub fn duplicate_quiz_inner(conn: &Connection, quiz_id: &str) -> Result<QuizSummary, String> {
    let original = get_quiz_detail_inner(conn, quiz_id)?;
    let new_id = Uuid::new_v4().to_string();
    let new_title = format!("{} (Copy)", original.title);
    let now = Utc::now().to_rfc3339();

    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("Failed to start duplicate quiz transaction: {e}"))?;

    tx.execute(
        "INSERT INTO quizzes (
            id,
            title,
            description,
            daily_question_count,
            mastery_required_correct,
            mastery_window_size,
            created_at,
            updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            &new_id,
            &new_title,
            &original.description,
            original.daily_question_count,
            original.mastery_required_correct,
            original.mastery_window_size,
            &now,
            &now,
        ],
    )
    .map_err(|e| format!("Failed to insert duplicated quiz: {e}"))?;

    tx.execute(
        "INSERT INTO quiz_questions (quiz_id, question_id, sort_order, added_at)
         SELECT ?1, question_id, sort_order, ?2
         FROM quiz_questions
         WHERE quiz_id = ?3",
        params![&new_id, &now, quiz_id],
    )
    .map_err(|e| format!("Failed to copy quiz questions: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit duplicate quiz transaction: {e}"))?;

    get_quiz_detail_inner(conn, &new_id)
}

pub fn delete_quiz_inner(conn: &Connection, quiz_id: &str) -> Result<(), String> {
    let affected = conn
        .execute("DELETE FROM quizzes WHERE id = ?1", params![quiz_id])
        .map_err(|e| format!("Failed to delete quiz: {e}"))?;

    if affected == 0 {
        return Err(format!("Quiz not found: {quiz_id}"));
    }

    Ok(())
}

#[tauri::command]
pub fn list_quizzes(state: tauri::State<'_, DbState>) -> Result<Vec<QuizSummary>, String> {
    let conn = state
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire database lock: {e}"))?;
    list_quizzes_inner(&conn)
}

#[tauri::command]
pub fn get_quiz_detail(
    state: tauri::State<'_, DbState>,
    quiz_id: String,
) -> Result<QuizSummary, String> {
    let conn = state
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire database lock: {e}"))?;
    get_quiz_detail_inner(&conn, &quiz_id)
}

#[tauri::command]
pub fn create_quiz(
    state: tauri::State<'_, DbState>,
    input: QuizInput,
) -> Result<QuizSummary, String> {
    let conn = state
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire database lock: {e}"))?;
    create_quiz_inner(&conn, &input)
}

#[tauri::command]
pub fn update_quiz(
    state: tauri::State<'_, DbState>,
    quiz_id: String,
    input: QuizInput,
) -> Result<QuizSummary, String> {
    let conn = state
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire database lock: {e}"))?;
    update_quiz_inner(&conn, &quiz_id, &input)
}

#[tauri::command]
pub fn duplicate_quiz(
    state: tauri::State<'_, DbState>,
    quiz_id: String,
) -> Result<QuizSummary, String> {
    let conn = state
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire database lock: {e}"))?;
    duplicate_quiz_inner(&conn, &quiz_id)
}

#[tauri::command]
pub fn delete_quiz(state: tauri::State<'_, DbState>, quiz_id: String) -> Result<(), String> {
    let conn = state
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire database lock: {e}"))?;
    delete_quiz_inner(&conn, &quiz_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::init_in_memory_db;

    fn sample_input(title: &str) -> QuizInput {
        QuizInput {
            title: title.to_string(),
            description: "Core concepts review".to_string(),
            daily_question_count: 5,
            mastery_required_correct: 3,
            mastery_window_size: 4,
        }
    }

    #[test]
    fn create_get_list_update_and_delete_quiz() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");

        let created = create_quiz_inner(&conn, &sample_input("  Cell Biology  "))
            .expect("create_quiz should succeed");
        assert_eq!(created.title, "Cell Biology");
        assert_eq!(created.description, "Core concepts review");
        assert_eq!(created.daily_question_count, 5);
        assert_eq!(created.mastery_required_correct, 3);
        assert_eq!(created.mastery_window_size, 4);
        assert_eq!(created.question_count, 0);

        let fetched =
            get_quiz_detail_inner(&conn, &created.id).expect("get_quiz_detail should succeed");
        assert_eq!(fetched, created);

        let list = list_quizzes_inner(&conn).expect("list_quizzes should succeed");
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, created.id);

        let updated = update_quiz_inner(
            &conn,
            &created.id,
            &QuizInput {
                title: "Cell Biology 101".to_string(),
                description: "Updated description".to_string(),
                daily_question_count: 8,
                mastery_required_correct: 4,
                mastery_window_size: 5,
            },
        )
        .expect("update_quiz should succeed");
        assert_eq!(updated.id, created.id);
        assert_eq!(updated.title, "Cell Biology 101");
        assert_eq!(updated.description, "Updated description");
        assert_eq!(updated.daily_question_count, 8);
        assert_eq!(updated.mastery_required_correct, 4);
        assert_eq!(updated.mastery_window_size, 5);

        delete_quiz_inner(&conn, &created.id).expect("delete_quiz should succeed");
        assert!(list_quizzes_inner(&conn).unwrap().is_empty());
        assert!(delete_quiz_inner(&conn, &created.id).is_err());
        assert!(get_quiz_detail_inner(&conn, &created.id).is_err());
    }

    #[test]
    fn duplicate_quiz_copies_metadata_and_question_links() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");
        let quiz =
            create_quiz_inner(&conn, &sample_input("Organic Chemistry")).expect("create quiz");

        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO questions (id, question_type, prompt_text, created_at, updated_at)
             VALUES ('qn-1', 'single_choice', 'What is an alkane?', ?1, ?1)",
            params![&now],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO questions (id, question_type, prompt_text, created_at, updated_at)
             VALUES ('qn-2', 'true_false', 'Benzene is aromatic.', ?1, ?1)",
            params![&now],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO quiz_questions (quiz_id, question_id, sort_order, added_at)
             VALUES (?1, 'qn-1', 0, ?2), (?1, 'qn-2', 1, ?2)",
            params![&quiz.id, &now],
        )
        .unwrap();

        let original = get_quiz_detail_inner(&conn, &quiz.id).expect("fetch original");
        assert_eq!(original.question_count, 2);

        let copy = duplicate_quiz_inner(&conn, &quiz.id).expect("duplicate_quiz should succeed");
        assert_ne!(copy.id, quiz.id);
        assert_eq!(copy.title, "Organic Chemistry (Copy)");
        assert_eq!(copy.description, original.description);
        assert_eq!(copy.daily_question_count, original.daily_question_count);
        assert_eq!(
            copy.mastery_required_correct,
            original.mastery_required_correct
        );
        assert_eq!(copy.mastery_window_size, original.mastery_window_size);
        assert_eq!(copy.question_count, 2);

        let copied_links: Vec<(String, i64)> = {
            let mut stmt = conn
                .prepare(
                    "SELECT question_id, sort_order
                     FROM quiz_questions
                     WHERE quiz_id = ?1
                     ORDER BY sort_order ASC",
                )
                .unwrap();
            stmt.query_map(params![&copy.id], |row| Ok((row.get(0)?, row.get(1)?)))
                .unwrap()
                .map(|r| r.unwrap())
                .collect()
        };
        assert_eq!(
            copied_links,
            vec![("qn-1".to_string(), 0), ("qn-2".to_string(), 1)]
        );
    }

    #[test]
    fn validation_rejects_invalid_inputs() {
        let conn = init_in_memory_db().expect("in-memory db should initialize");

        // Empty / whitespace-only title.
        let empty_title = QuizInput {
            title: "   ".to_string(),
            ..sample_input("Valid")
        };
        assert!(create_quiz_inner(&conn, &empty_title).is_err());

        // daily_question_count < 1.
        let bad_daily = QuizInput {
            daily_question_count: 0,
            ..sample_input("Valid")
        };
        assert!(create_quiz_inner(&conn, &bad_daily).is_err());

        // mastery_required_correct < 1.
        let bad_required = QuizInput {
            mastery_required_correct: 0,
            ..sample_input("Valid")
        };
        assert!(create_quiz_inner(&conn, &bad_required).is_err());

        // mastery_required_correct > mastery_window_size.
        let bad_window = QuizInput {
            mastery_required_correct: 5,
            mastery_window_size: 3,
            ..sample_input("Valid")
        };
        assert!(create_quiz_inner(&conn, &bad_window).is_err());
    }
}
