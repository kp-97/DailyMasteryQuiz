use std::collections::HashSet;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AnswerFeedback {
    pub is_correct: bool,
    pub correct_option_ids: Vec<String>,
    pub explanation: String,
    pub window_correct: i64,
    pub required_correct: i64,
    pub window_size: i64,
    pub newly_mastered: bool,
    pub status: String,
}

/// Grades a student's selected option IDs against the question's correct option IDs.
///
/// - `single_choice` / `true_false`: requires exactly 1 selected option matching the single correct option.
/// - `multi_select`: requires an exact set match (all correct options selected, no incorrect options).
pub fn grade_answer(
    question_type: &str,
    correct_option_ids: &[String],
    selected_option_ids: &[String],
) -> bool {
    match question_type {
        "single_choice" | "true_false" => {
            selected_option_ids.len() == 1
                && correct_option_ids.len() == 1
                && selected_option_ids[0] == correct_option_ids[0]
        }
        "multi_select" => {
            let correct_set: HashSet<&str> =
                correct_option_ids.iter().map(String::as_str).collect();
            let selected_set: HashSet<&str> =
                selected_option_ids.iter().map(String::as_str).collect();
            !correct_set.is_empty() && selected_set == correct_set
        }
        _ => false,
    }
}

/// Counts how many of the most recent `window_size` attempts for `(student_id, quiz_id, question_id)`
/// were answered correctly.
pub fn get_window_correct(
    conn: &Connection,
    student_id: &str,
    quiz_id: &str,
    question_id: &str,
    window_size: i64,
) -> Result<i64, String> {
    conn.query_row(
        "SELECT COALESCE(SUM(is_correct), 0)
         FROM (
             SELECT is_correct
             FROM question_attempts
             WHERE student_id = ?1 AND quiz_id = ?2 AND question_id = ?3
             ORDER BY answered_at DESC, rowid DESC
             LIMIT ?4
         )",
        params![student_id, quiz_id, question_id, window_size],
        |row| row.get(0),
    )
    .map_err(|e| format!("Failed to compute sliding-window mastery count: {e}"))
}

/// Transactionally grades a submitted answer, records the attempt, updates session score,
/// evaluates the M-of-N sliding-window mastery rule, and upserts `question_mastery`.
///
/// In `review_mastered` mode, attempts are recorded for history but a `mastered` question
/// is never demoted.
pub fn submit_answer_inner(
    conn: &mut Connection,
    session_id: &str,
    question_id: &str,
    selected_option_ids: &[String],
) -> Result<AnswerFeedback, String> {
    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to begin submit_answer transaction: {e}"))?;

    // 1. Look up session and parent quiz mastery settings.
    let (student_id, quiz_id, mode, required_correct, window_size): (
        String,
        String,
        String,
        i64,
        i64,
    ) = tx
        .query_row(
            "SELECT s.student_id, s.quiz_id, s.mode, q.mastery_required_correct, q.mastery_window_size
             FROM quiz_sessions s
             INNER JOIN quizzes q ON q.id = s.quiz_id
             WHERE s.id = ?1",
            params![session_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .optional()
        .map_err(|e| format!("Failed to load session '{session_id}': {e}"))?
        .ok_or_else(|| format!("Quiz session '{session_id}' not found."))?;

    // 2. Look up question metadata and correct option IDs.
    let (question_type, explanation): (String, String) = tx
        .query_row(
            "SELECT question_type, explanation FROM questions WHERE id = ?1",
            params![question_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|e| format!("Failed to load question '{question_id}': {e}"))?
        .ok_or_else(|| format!("Question '{question_id}' not found."))?;

    let correct_option_ids: Vec<String> = {
        let mut stmt = tx
            .prepare(
                "SELECT id
                 FROM question_options
                 WHERE question_id = ?1 AND is_correct = 1
                 ORDER BY sort_order ASC, rowid ASC",
            )
            .map_err(|e| format!("Failed to prepare correct options query: {e}"))?;
        let rows = stmt
            .query_map(params![question_id], |row| row.get(0))
            .map_err(|e| format!("Failed to query correct options: {e}"))?;
        rows.collect::<Result<Vec<String>, _>>()
            .map_err(|e| format!("Failed to read correct option ID: {e}"))?
    };

    // 3. Grade answer.
    let is_correct = grade_answer(&question_type, &correct_option_ids, selected_option_ids);
    let is_correct_int: i64 = if is_correct { 1 } else { 0 };

    // 4. Insert attempt record.
    let attempt_id = Uuid::new_v4().to_string();
    let selected_json = serde_json::to_string(selected_option_ids)
        .map_err(|e| format!("Failed to serialize selected option IDs: {e}"))?;
    let now = Utc::now().to_rfc3339();

    tx.execute(
        "INSERT INTO question_attempts (
             id, session_id, student_id, quiz_id, question_id,
             selected_option_ids_json, is_correct, answered_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            &attempt_id,
            session_id,
            &student_id,
            &quiz_id,
            question_id,
            &selected_json,
            is_correct_int,
            &now,
        ],
    )
    .map_err(|e| format!("Failed to record question attempt: {e}"))?;

    // 5. Update quiz_sessions.correct_count if correct.
    if is_correct {
        tx.execute(
            "UPDATE quiz_sessions SET correct_count = correct_count + 1 WHERE id = ?1",
            params![session_id],
        )
        .map_err(|e| format!("Failed to increment session correct_count: {e}"))?;
    }

    // 6. Evaluate sliding window over the last N attempts.
    let window_correct = get_window_correct(&tx, &student_id, &quiz_id, question_id, window_size)?;

    // 7. Read existing question_mastery row (default to "active").
    let existing_mastery: Option<(String, Option<String>)> = tx
        .query_row(
            "SELECT status, mastered_at
             FROM question_mastery
             WHERE student_id = ?1 AND quiz_id = ?2 AND question_id = ?3",
            params![&student_id, &quiz_id, question_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|e| format!("Failed to query question_mastery: {e}"))?;

    let (current_status, existing_mastered_at) =
        existing_mastery.unwrap_or_else(|| ("active".to_string(), None));

    // 8. Determine new mastery status (never demote in review_mastered or once mastered).
    let mut new_status = current_status.clone();
    let mut newly_mastered = false;
    let mut new_mastered_at = existing_mastered_at;

    if mode != "review_mastered" && current_status == "active" && window_correct >= required_correct
    {
        new_status = "mastered".to_string();
        newly_mastered = true;
        new_mastered_at = Some(now.clone());
    }

    // 9. Upsert question_mastery.
    tx.execute(
        "INSERT INTO question_mastery (
             student_id, quiz_id, question_id, status, mastered_at,
             last_attempted_at, total_attempts, total_correct
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7)
         ON CONFLICT(student_id, quiz_id, question_id) DO UPDATE SET
             status = excluded.status,
             mastered_at = excluded.mastered_at,
             last_attempted_at = excluded.last_attempted_at,
             total_attempts = question_mastery.total_attempts + 1,
             total_correct = question_mastery.total_correct + excluded.total_correct",
        params![
            &student_id,
            &quiz_id,
            question_id,
            &new_status,
            &new_mastered_at,
            &now,
            is_correct_int,
        ],
    )
    .map_err(|e| format!("Failed to upsert question_mastery: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit submit_answer transaction: {e}"))?;

    Ok(AnswerFeedback {
        is_correct,
        correct_option_ids,
        explanation,
        window_correct,
        required_correct,
        window_size,
        newly_mastered,
        status: new_status,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::profiles::create_profile_inner;
    use crate::commands::questions::{create_question_inner, QuestionInput, QuestionOptionInput};
    use crate::commands::quizzes::{create_quiz_inner, QuizInput};
    use crate::db::init_in_memory_db;

    fn s(val: &str) -> String {
        val.to_string()
    }

    fn insert_session(
        conn: &Connection,
        student_id: &str,
        quiz_id: &str,
        mode: &str,
        local_date: &str,
    ) -> String {
        let session_id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO quiz_sessions (
                 id, student_id, quiz_id, mode, local_date,
                 total_questions, correct_count, started_at, completed_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, 1, 0, ?6, NULL)",
            params![&session_id, student_id, quiz_id, mode, local_date, &now],
        )
        .expect("insert quiz_session");
        session_id
    }

    #[test]
    fn grade_answer_single_choice() {
        let correct = vec![s("opt-b")];
        assert!(grade_answer("single_choice", &correct, &[s("opt-b")]));
        assert!(!grade_answer("single_choice", &correct, &[s("opt-a")]));
        assert!(!grade_answer("single_choice", &correct, &[]));
        assert!(!grade_answer(
            "single_choice",
            &correct,
            &[s("opt-b"), s("opt-a")]
        ));
    }

    #[test]
    fn grade_answer_true_false() {
        let correct = vec![s("opt-true")];
        assert!(grade_answer("true_false", &correct, &[s("opt-true")]));
        assert!(!grade_answer("true_false", &correct, &[s("opt-false")]));
        assert!(!grade_answer("true_false", &correct, &[]));
        assert!(!grade_answer(
            "true_false",
            &correct,
            &[s("opt-true"), s("opt-false")]
        ));
    }

    #[test]
    fn grade_answer_multi_select() {
        let correct = vec![s("opt-1"), s("opt-3")];
        // Exact match in any order
        assert!(grade_answer(
            "multi_select",
            &correct,
            &[s("opt-3"), s("opt-1")]
        ));
        // Duplicate of valid option deduplicates cleanly to exact set
        assert!(grade_answer(
            "multi_select",
            &correct,
            &[s("opt-1"), s("opt-3"), s("opt-1")]
        ));
        // Partial match rejected
        assert!(!grade_answer("multi_select", &correct, &[s("opt-1")]));
        // Empty selection rejected
        assert!(!grade_answer("multi_select", &correct, &[]));
        // Extra wrong option rejected
        assert!(!grade_answer(
            "multi_select",
            &correct,
            &[s("opt-1"), s("opt-2"), s("opt-3")]
        ));
    }

    #[test]
    fn sliding_window_drops_old_attempts_and_graduates_at_threshold() {
        let mut conn = init_in_memory_db().expect("in-memory db");
        let student = create_profile_inner(&conn, "Alice".to_string(), Some("student".to_string()))
            .expect("student");
        let quiz = create_quiz_inner(
            &conn,
            &QuizInput {
                title: "Mastery Test".to_string(),
                description: String::new(),
                daily_question_count: 5,
                mastery_required_correct: 3,
                mastery_window_size: 4,
            },
        )
        .expect("quiz");

        let question = create_question_inner(
            &mut conn,
            &quiz.id,
            &QuestionInput {
                question_type: "single_choice".to_string(),
                prompt_text: "What is 2 + 2?".to_string(),
                explanation: "Basic addition.".to_string(),
                image_filename: None,
                image_alt: String::new(),
                options: vec![
                    QuestionOptionInput {
                        label: "3".to_string(),
                        is_correct: false,
                    },
                    QuestionOptionInput {
                        label: "4".to_string(),
                        is_correct: true,
                    },
                ],
            },
        )
        .expect("question");

        let wrong_id = question.options[0].id.clone();
        let right_id = question.options[1].id.clone();
        let session_id = insert_session(&conn, &student.id, &quiz.id, "daily", "2026-05-10");

        // Sequence: [✓, ✓, ✗, ✗, ✓] -> window of last 4 is [✓, ✗, ✗, ✓] -> wait:
        // After [✓, ✓, ✗, ✗]: last 4 = [✓, ✓, ✗, ✗] -> window_correct = 2
        // After 5th attempt [✓]: last 4 = [✓, ✗, ✗, ✓] -> window_correct = 2
        // To test [✓, ✓, ✗, ✗, ✗, ✓] -> last 4 = [✗, ✗, ✗, ✓] -> window_correct = 1!
        let fb1 = submit_answer_inner(&mut conn, &session_id, &question.id, &[right_id.clone()])
            .expect("attempt 1");
        assert!(fb1.is_correct);
        assert_eq!(fb1.window_correct, 1);
        assert!(!fb1.newly_mastered);
        assert_eq!(fb1.status, "active");

        let fb2 = submit_answer_inner(&mut conn, &session_id, &question.id, &[right_id.clone()])
            .expect("attempt 2");
        assert_eq!(fb2.window_correct, 2);
        assert!(!fb2.newly_mastered);
        assert_eq!(fb2.status, "active");

        let fb3 = submit_answer_inner(&mut conn, &session_id, &question.id, &[wrong_id.clone()])
            .expect("attempt 3");
        assert!(!fb3.is_correct);
        assert_eq!(fb3.window_correct, 2);
        assert_eq!(fb3.status, "active");

        let fb4 = submit_answer_inner(&mut conn, &session_id, &question.id, &[wrong_id.clone()])
            .expect("attempt 4");
        assert_eq!(fb4.window_correct, 2);
        assert_eq!(fb4.status, "active");

        // 5th attempt wrong: window of last 4 is [✓, ✗, ✗, ✗] -> window_correct = 1
        let fb5 = submit_answer_inner(&mut conn, &session_id, &question.id, &[wrong_id.clone()])
            .expect("attempt 5");
        assert_eq!(fb5.window_correct, 1);
        assert_eq!(fb5.status, "active");

        // 6th attempt right: window of last 4 is [✗, ✗, ✗, ✓] -> window_correct = 1, still active
        let fb6 = submit_answer_inner(&mut conn, &session_id, &question.id, &[right_id.clone()])
            .expect("attempt 6");
        assert_eq!(fb6.window_correct, 1);
        assert!(!fb6.newly_mastered);
        assert_eq!(fb6.status, "active");

        // 7th attempt right: window of last 4 is [✗, ✗, ✓, ✓] -> window_correct = 2, still active
        let fb7 = submit_answer_inner(&mut conn, &session_id, &question.id, &[right_id.clone()])
            .expect("attempt 7");
        assert_eq!(fb7.window_correct, 2);
        assert!(!fb7.newly_mastered);
        assert_eq!(fb7.status, "active");

        // 8th attempt right: window of last 4 is [✗, ✓, ✓, ✓] -> window_correct = 3, mastered!
        let fb8 = submit_answer_inner(&mut conn, &session_id, &question.id, &[right_id])
            .expect("attempt 8");
        assert!(fb8.is_correct);
        assert_eq!(fb8.window_correct, 3);
        assert_eq!(fb8.required_correct, 3);
        assert_eq!(fb8.window_size, 4);
        assert!(fb8.newly_mastered);
        assert_eq!(fb8.status, "mastered");
        assert_eq!(fb8.explanation, "Basic addition.");

        // Verify session correct_count and question_mastery totals.
        let correct_count: i64 = conn
            .query_row(
                "SELECT correct_count FROM quiz_sessions WHERE id = ?1",
                params![&session_id],
                |row| row.get(0),
            )
            .expect("session correct_count");
        assert_eq!(correct_count, 5);

        let (total_attempts, total_correct, mastered_at): (i64, i64, Option<String>) = conn
            .query_row(
                "SELECT total_attempts, total_correct, mastered_at
                 FROM question_mastery
                 WHERE student_id = ?1 AND quiz_id = ?2 AND question_id = ?3",
                params![&student.id, &quiz.id, &question.id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .expect("question_mastery row");
        assert_eq!(total_attempts, 8);
        assert_eq!(total_correct, 5);
        assert!(mastered_at.is_some());
    }

    #[test]
    fn review_mastered_wrong_answer_does_not_demote_mastered_status() {
        let mut conn = init_in_memory_db().expect("in-memory db");
        let student = create_profile_inner(&conn, "Bob".to_string(), Some("student".to_string()))
            .expect("student");
        let quiz = create_quiz_inner(
            &conn,
            &QuizInput {
                title: "Review Mode Test".to_string(),
                description: String::new(),
                daily_question_count: 5,
                mastery_required_correct: 1,
                mastery_window_size: 2,
            },
        )
        .expect("quiz");

        let question = create_question_inner(
            &mut conn,
            &quiz.id,
            &QuestionInput {
                question_type: "true_false".to_string(),
                prompt_text: "Water boils at 100C at sea level.".to_string(),
                explanation: "Standard atmospheric pressure.".to_string(),
                image_filename: None,
                image_alt: String::new(),
                options: vec![
                    QuestionOptionInput {
                        label: "True".to_string(),
                        is_correct: true,
                    },
                    QuestionOptionInput {
                        label: "False".to_string(),
                        is_correct: false,
                    },
                ],
            },
        )
        .expect("question");

        let true_id = question.options[0].id.clone();
        let false_id = question.options[1].id.clone();

        // First master the question in a daily session.
        let daily_session = insert_session(&conn, &student.id, &quiz.id, "daily", "2026-05-10");
        let fb_master = submit_answer_inner(&mut conn, &daily_session, &question.id, &[true_id])
            .expect("master in daily session");
        assert!(fb_master.newly_mastered);
        assert_eq!(fb_master.status, "mastered");

        // Now miss it twice in a review_mastered session (window_correct drops to 0).
        let review_session = insert_session(
            &conn,
            &student.id,
            &quiz.id,
            "review_mastered",
            "2026-05-11",
        );
        let fb_rev1 = submit_answer_inner(
            &mut conn,
            &review_session,
            &question.id,
            &[false_id.clone()],
        )
        .expect("review wrong 1");
        assert!(!fb_rev1.is_correct);
        assert!(!fb_rev1.newly_mastered);
        assert_eq!(fb_rev1.status, "mastered");

        let fb_rev2 = submit_answer_inner(&mut conn, &review_session, &question.id, &[false_id])
            .expect("review wrong 2");
        assert!(!fb_rev2.is_correct);
        assert_eq!(fb_rev2.window_correct, 0);
        assert!(!fb_rev2.newly_mastered);
        assert_eq!(fb_rev2.status, "mastered");

        // Confirm DB row still shows mastered with mastered_at intact.
        let (status, mastered_at): (String, Option<String>) = conn
            .query_row(
                "SELECT status, mastered_at
                 FROM question_mastery
                 WHERE student_id = ?1 AND quiz_id = ?2 AND question_id = ?3",
                params![&student.id, &quiz.id, &question.id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .expect("mastery status");
        assert_eq!(status, "mastered");
        assert!(mastered_at.is_some());
    }
}
