use chrono::{NaiveDate, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::services::mastery::get_window_correct;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StudentQuizCard {
    pub quiz_id: String,
    pub title: String,
    pub description: String,
    pub total_questions: i64,
    pub mastered_count: i64,
    pub active_count: i64,
    pub daily_question_count: i64,
    pub mastery_required_correct: i64,
    pub mastery_window_size: i64,
    pub done_today: bool,
    pub current_streak: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionOption {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionQuestion {
    pub id: String,
    pub question_type: String,
    pub prompt_text: String,
    pub image_filename: Option<String>,
    pub image_alt: String,
    pub options: Vec<SessionOption>,
    pub mastery_status: String,
    pub window_correct: i64,
    pub required_correct: i64,
    pub window_size: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ActiveSession {
    pub session_id: String,
    pub quiz_id: String,
    pub quiz_title: String,
    pub mode: String,
    pub questions: Vec<SessionQuestion>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub session_id: String,
    pub quiz_id: String,
    pub quiz_title: String,
    pub mode: String,
    pub total_questions: i64,
    pub correct_count: i64,
    pub newly_mastered_count: i64,
    pub mastered_count: i64,
    pub pool_total: i64,
    pub remaining_active_count: i64,
    pub current_streak: i64,
}

struct DashboardQuizRow {
    quiz_id: String,
    title: String,
    description: String,
    daily_question_count: i64,
    mastery_required_correct: i64,
    mastery_window_size: i64,
    total_questions: i64,
    mastered_count: i64,
}

struct QuizConfig {
    title: String,
    daily_question_count: i64,
    mastery_required_correct: i64,
    mastery_window_size: i64,
}

struct SelectedQuestionRow {
    id: String,
    question_type: String,
    prompt_text: String,
    image_filename: Option<String>,
    image_alt: String,
    mastery_status: String,
}

struct SessionRecord {
    student_id: String,
    quiz_id: String,
    quiz_title: String,
    mode: String,
    total_questions: i64,
    correct_count: i64,
    started_at: String,
    completed_at: Option<String>,
}

/// Counts consecutive calendar days ending on `today` or `today - 1 day` from a descending list
/// of `YYYY-MM-DD` date strings. Resets to `0` if the most recent date is older than yesterday.
pub fn calculate_streak(distinct_dates_desc: &[String], today: NaiveDate) -> i64 {
    let mut parsed_dates: Vec<NaiveDate> = distinct_dates_desc
        .iter()
        .filter_map(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok())
        .filter(|d| *d <= today)
        .collect();

    parsed_dates.sort_unstable_by(|a, b| b.cmp(a));
    parsed_dates.dedup();

    let Some(&latest) = parsed_dates.first() else {
        return 0;
    };

    let yesterday = today.pred_opt();
    if latest != today && Some(latest) != yesterday {
        return 0;
    }

    let mut streak: i64 = 1;
    let mut expected = latest.pred_opt();

    for &date in parsed_dates.iter().skip(1) {
        if Some(date) == expected {
            streak += 1;
            expected = date.pred_opt();
        } else {
            break;
        }
    }

    streak
}

fn parse_local_date(today_local_date: &str) -> Result<NaiveDate, String> {
    NaiveDate::parse_from_str(today_local_date, "%Y-%m-%d")
        .map_err(|e| format!("Invalid local date '{today_local_date}': {e}"))
}

fn compute_quiz_streak(
    conn: &Connection,
    student_id: &str,
    quiz_id: &str,
    today: NaiveDate,
) -> Result<i64, String> {
    let mut stmt = conn
        .prepare(
            "SELECT DISTINCT local_date
             FROM quiz_sessions
             WHERE student_id = ?1
               AND quiz_id = ?2
               AND mode IN ('daily', 'practice')
               AND completed_at IS NOT NULL
             ORDER BY local_date DESC",
        )
        .map_err(|e| format!("Failed to prepare streak query: {e}"))?;

    let dates: Vec<String> = stmt
        .query_map(params![student_id, quiz_id], |row| row.get(0))
        .map_err(|e| format!("Failed to query streak dates: {e}"))?
        .collect::<Result<Vec<String>, _>>()
        .map_err(|e| format!("Failed to read streak date: {e}"))?;

    Ok(calculate_streak(&dates, today))
}

fn seed_from_uuid(uuid: &Uuid) -> u64 {
    let bytes = uuid.as_bytes();
    let lo = u64::from_le_bytes(bytes[0..8].try_into().unwrap_or([0; 8]));
    let hi = u64::from_le_bytes(bytes[8..16].try_into().unwrap_or([0; 8]));
    let combined = lo ^ hi.rotate_left(17);
    if combined == 0 {
        0x9E37_79B9_7F4A_7C15
    } else {
        combined
    }
}

fn next_u64(state: &mut u64) -> u64 {
    let mut x = *state;
    x ^= x << 13;
    x ^= x >> 7;
    x ^= x << 17;
    *state = x;
    x
}

fn shuffle_options(options: &mut [SessionOption], rng_state: &mut u64) {
    let len = options.len();
    if len <= 1 {
        return;
    }
    for i in (1..len).rev() {
        let j = (next_u64(rng_state) as usize) % (i + 1);
        options.swap(i, j);
    }
}

fn load_session_options(
    conn: &Connection,
    question_id: &str,
) -> Result<Vec<SessionOption>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, label
             FROM question_options
             WHERE question_id = ?1
             ORDER BY sort_order ASC, rowid ASC",
        )
        .map_err(|e| format!("Failed to prepare session options query: {e}"))?;

    let rows = stmt
        .query_map(params![question_id], |row| {
            Ok(SessionOption {
                id: row.get(0)?,
                label: row.get(1)?,
            })
        })
        .map_err(|e| format!("Failed to query session options: {e}"))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to read session option row: {e}"))
}

pub fn get_student_dashboard_inner(
    conn: &Connection,
    student_id: &str,
    today_local_date: &str,
) -> Result<Vec<StudentQuizCard>, String> {
    let today = parse_local_date(today_local_date)?;

    let student_exists: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM profiles WHERE id = ?1)",
            params![student_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to verify student profile: {e}"))?;
    if !student_exists {
        return Err(format!("Student profile '{student_id}' not found."));
    }

    let quiz_rows: Vec<DashboardQuizRow> = {
        let mut stmt = conn
            .prepare(
                "SELECT
                     q.id,
                     q.title,
                     q.description,
                     q.daily_question_count,
                     q.mastery_required_correct,
                     q.mastery_window_size,
                     COUNT(qq.question_id) AS total_questions,
                     COALESCE(SUM(CASE WHEN qm.status = 'mastered' THEN 1 ELSE 0 END), 0) AS mastered_count
                 FROM quizzes q
                 LEFT JOIN quiz_questions qq ON qq.quiz_id = q.id
                 LEFT JOIN question_mastery qm
                     ON qm.quiz_id = q.id
                    AND qm.question_id = qq.question_id
                    AND qm.student_id = ?1
                 GROUP BY q.id
                 ORDER BY q.updated_at DESC, q.created_at DESC",
            )
            .map_err(|e| format!("Failed to prepare student dashboard query: {e}"))?;

        let rows = stmt
            .query_map(params![student_id], |row| {
                Ok(DashboardQuizRow {
                    quiz_id: row.get(0)?,
                    title: row.get(1)?,
                    description: row.get(2)?,
                    daily_question_count: row.get(3)?,
                    mastery_required_correct: row.get(4)?,
                    mastery_window_size: row.get(5)?,
                    total_questions: row.get(6)?,
                    mastered_count: row.get(7)?,
                })
            })
            .map_err(|e| format!("Failed to query student dashboard: {e}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to read student dashboard row: {e}"))?
    };

    let mut cards = Vec::with_capacity(quiz_rows.len());
    for row in quiz_rows {
        let done_today: bool = conn
            .query_row(
                "SELECT EXISTS(
                     SELECT 1
                     FROM quiz_sessions
                     WHERE student_id = ?1
                       AND quiz_id = ?2
                       AND mode IN ('daily', 'practice')
                       AND local_date = ?3
                       AND completed_at IS NOT NULL
                 )",
                params![student_id, &row.quiz_id, today_local_date],
                |r| r.get(0),
            )
            .map_err(|e| format!("Failed to check daily completion: {e}"))?;

        let current_streak = compute_quiz_streak(conn, student_id, &row.quiz_id, today)?;
        let active_count = (row.total_questions - row.mastered_count).max(0);

        cards.push(StudentQuizCard {
            quiz_id: row.quiz_id,
            title: row.title,
            description: row.description,
            total_questions: row.total_questions,
            mastered_count: row.mastered_count,
            active_count,
            daily_question_count: row.daily_question_count,
            mastery_required_correct: row.mastery_required_correct,
            mastery_window_size: row.mastery_window_size,
            done_today,
            current_streak,
        });
    }

    Ok(cards)
}

pub fn start_quiz_session_inner(
    conn: &mut Connection,
    student_id: &str,
    quiz_id: &str,
    mode: &str,
    today_local_date: &str,
) -> Result<ActiveSession, String> {
    if !matches!(mode, "daily" | "practice" | "review_mastered") {
        return Err(format!("Unsupported session mode: '{mode}'."));
    }
    let _ = parse_local_date(today_local_date)?;

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to begin start_quiz_session transaction: {e}"))?;

    let student_exists: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM profiles WHERE id = ?1)",
            params![student_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to verify student profile: {e}"))?;
    if !student_exists {
        return Err(format!("Student profile '{student_id}' not found."));
    }

    let quiz = tx
        .query_row(
            "SELECT title, daily_question_count, mastery_required_correct, mastery_window_size
             FROM quizzes
             WHERE id = ?1",
            params![quiz_id],
            |row| {
                Ok(QuizConfig {
                    title: row.get(0)?,
                    daily_question_count: row.get(1)?,
                    mastery_required_correct: row.get(2)?,
                    mastery_window_size: row.get(3)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed to load quiz '{quiz_id}': {e}"))?
        .ok_or_else(|| format!("Quiz '{quiz_id}' not found."))?;

    let selected_rows: Vec<SelectedQuestionRow> = if mode == "review_mastered" {
        let mut stmt = tx
            .prepare(
                "SELECT
                     q.id,
                     q.question_type,
                     q.prompt_text,
                     q.image_filename,
                     q.image_alt,
                     qm.status AS mastery_status
                 FROM quiz_questions qq
                 INNER JOIN questions q ON q.id = qq.question_id
                 INNER JOIN question_mastery qm
                     ON qm.student_id = ?1
                    AND qm.quiz_id = qq.quiz_id
                    AND qm.question_id = qq.question_id
                 WHERE qq.quiz_id = ?2
                   AND qm.status = 'mastered'
                 ORDER BY COALESCE(qm.last_attempted_at, '') ASC, qq.sort_order ASC, q.id ASC
                 LIMIT ?3",
            )
            .map_err(|e| format!("Failed to prepare review_mastered selection query: {e}"))?;

        let rows = stmt
            .query_map(
                params![student_id, quiz_id, quiz.daily_question_count],
                |row| {
                    Ok(SelectedQuestionRow {
                        id: row.get(0)?,
                        question_type: row.get(1)?,
                        prompt_text: row.get(2)?,
                        image_filename: row.get(3)?,
                        image_alt: row.get(4)?,
                        mastery_status: row.get(5)?,
                    })
                },
            )
            .map_err(|e| format!("Failed to query review_mastered questions: {e}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to read review_mastered question row: {e}"))?
    } else {
        // Priority tiers for daily / practice:
        // Tier 1: never attempted (total_attempts == 0)
        // Tier 2: last attempt was incorrect, oldest last_attempted_at first
        // Tier 3: in progress (last attempt correct), oldest last_attempted_at first
        let mut stmt = tx
            .prepare(
                "SELECT
                     q.id,
                     q.question_type,
                     q.prompt_text,
                     q.image_filename,
                     q.image_alt,
                     COALESCE(qm.status, 'active') AS mastery_status
                 FROM quiz_questions qq
                 INNER JOIN questions q ON q.id = qq.question_id
                 LEFT JOIN question_mastery qm
                     ON qm.student_id = ?1
                    AND qm.quiz_id = qq.quiz_id
                    AND qm.question_id = qq.question_id
                 WHERE qq.quiz_id = ?2
                   AND COALESCE(qm.status, 'active') = 'active'
                 ORDER BY
                     CASE
                         WHEN COALESCE(qm.total_attempts, 0) = 0 THEN 1
                         WHEN (
                             SELECT qa.is_correct
                             FROM question_attempts qa
                             WHERE qa.student_id = ?1
                               AND qa.quiz_id = ?2
                               AND qa.question_id = q.id
                             ORDER BY qa.answered_at DESC, qa.rowid DESC
                             LIMIT 1
                         ) = 0 THEN 2
                         ELSE 3
                     END ASC,
                     COALESCE(qm.last_attempted_at, '') ASC,
                     qq.sort_order ASC,
                     q.id ASC
                 LIMIT ?3",
            )
            .map_err(|e| format!("Failed to prepare active question selection query: {e}"))?;

        let rows = stmt
            .query_map(
                params![student_id, quiz_id, quiz.daily_question_count],
                |row| {
                    Ok(SelectedQuestionRow {
                        id: row.get(0)?,
                        question_type: row.get(1)?,
                        prompt_text: row.get(2)?,
                        image_filename: row.get(3)?,
                        image_alt: row.get(4)?,
                        mastery_status: row.get(5)?,
                    })
                },
            )
            .map_err(|e| format!("Failed to query active questions: {e}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to read active question row: {e}"))?
    };

    let session_uuid = Uuid::new_v4();
    let session_id = session_uuid.to_string();
    let mut rng_state = seed_from_uuid(&session_uuid);
    let started_at = Utc::now().to_rfc3339();

    let mut questions = Vec::with_capacity(selected_rows.len());
    for row in selected_rows {
        let mut options = load_session_options(&tx, &row.id)?;
        if row.question_type != "true_false" {
            shuffle_options(&mut options, &mut rng_state);
        }

        let window_correct =
            get_window_correct(&tx, student_id, quiz_id, &row.id, quiz.mastery_window_size)?;

        questions.push(SessionQuestion {
            id: row.id,
            question_type: row.question_type,
            prompt_text: row.prompt_text,
            image_filename: row.image_filename,
            image_alt: row.image_alt,
            options,
            mastery_status: row.mastery_status,
            window_correct,
            required_correct: quiz.mastery_required_correct,
            window_size: quiz.mastery_window_size,
        });
    }

    tx.execute(
        "INSERT INTO quiz_sessions (
             id, student_id, quiz_id, mode, local_date,
             total_questions, correct_count, started_at, completed_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, NULL)",
        params![
            &session_id,
            student_id,
            quiz_id,
            mode,
            today_local_date,
            questions.len() as i64,
            &started_at,
        ],
    )
    .map_err(|e| format!("Failed to create quiz session: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit start_quiz_session transaction: {e}"))?;

    Ok(ActiveSession {
        session_id,
        quiz_id: quiz_id.to_string(),
        quiz_title: quiz.title,
        mode: mode.to_string(),
        questions,
    })
}

pub fn complete_session_inner(
    conn: &mut Connection,
    session_id: &str,
    today_local_date: &str,
) -> Result<SessionSummary, String> {
    let today = parse_local_date(today_local_date)?;

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to begin complete_session transaction: {e}"))?;

    let session = tx
        .query_row(
            "SELECT
                 s.student_id,
                 s.quiz_id,
                 q.title,
                 s.mode,
                 s.total_questions,
                 s.correct_count,
                 s.started_at,
                 s.completed_at
             FROM quiz_sessions s
             INNER JOIN quizzes q ON q.id = s.quiz_id
             WHERE s.id = ?1",
            params![session_id],
            |row| {
                Ok(SessionRecord {
                    student_id: row.get(0)?,
                    quiz_id: row.get(1)?,
                    quiz_title: row.get(2)?,
                    mode: row.get(3)?,
                    total_questions: row.get(4)?,
                    correct_count: row.get(5)?,
                    started_at: row.get(6)?,
                    completed_at: row.get(7)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed to load session '{session_id}': {e}"))?
        .ok_or_else(|| format!("Quiz session '{session_id}' not found."))?;

    if session.completed_at.is_none() {
        let now = Utc::now().to_rfc3339();
        tx.execute(
            "UPDATE quiz_sessions SET completed_at = ?1 WHERE id = ?2",
            params![&now, session_id],
        )
        .map_err(|e| format!("Failed to mark session completed: {e}"))?;
    }

    let newly_mastered_count: i64 = tx
        .query_row(
            "SELECT COUNT(*)
             FROM question_mastery qm
             WHERE qm.student_id = ?1
               AND qm.quiz_id = ?2
               AND qm.status = 'mastered'
               AND qm.mastered_at IS NOT NULL
               AND qm.mastered_at >= ?3
               AND qm.question_id IN (
                   SELECT DISTINCT qa.question_id
                   FROM question_attempts qa
                   WHERE qa.session_id = ?4
               )",
            params![
                &session.student_id,
                &session.quiz_id,
                &session.started_at,
                session_id
            ],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to count newly mastered questions: {e}"))?;

    let (pool_total, mastered_count): (i64, i64) = tx
        .query_row(
            "SELECT
                 COUNT(qq.question_id) AS pool_total,
                 COALESCE(SUM(CASE WHEN qm.status = 'mastered' THEN 1 ELSE 0 END), 0) AS mastered_count
             FROM quiz_questions qq
             LEFT JOIN question_mastery qm
                 ON qm.student_id = ?1
                AND qm.quiz_id = qq.quiz_id
                AND qm.question_id = qq.question_id
             WHERE qq.quiz_id = ?2",
            params![&session.student_id, &session.quiz_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|e| format!("Failed to compute quiz mastery totals: {e}"))?;

    let remaining_active_count = (pool_total - mastered_count).max(0);
    let current_streak = compute_quiz_streak(&tx, &session.student_id, &session.quiz_id, today)?;

    tx.commit()
        .map_err(|e| format!("Failed to commit complete_session transaction: {e}"))?;

    Ok(SessionSummary {
        session_id: session_id.to_string(),
        quiz_id: session.quiz_id,
        quiz_title: session.quiz_title,
        mode: session.mode,
        total_questions: session.total_questions,
        correct_count: session.correct_count,
        newly_mastered_count,
        mastered_count,
        pool_total,
        remaining_active_count,
        current_streak,
    })
}

pub fn reset_quiz_mastery_inner(
    conn: &mut Connection,
    student_id: &str,
    quiz_id: &str,
) -> Result<(), String> {
    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to begin reset_quiz_mastery transaction: {e}"))?;

    tx.execute(
        "DELETE FROM question_mastery WHERE student_id = ?1 AND quiz_id = ?2",
        params![student_id, quiz_id],
    )
    .map_err(|e| format!("Failed to reset question_mastery: {e}"))?;

    tx.execute(
        "DELETE FROM quiz_sessions WHERE student_id = ?1 AND quiz_id = ?2",
        params![student_id, quiz_id],
    )
    .map_err(|e| format!("Failed to reset quiz_sessions: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit reset_quiz_mastery transaction: {e}"))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::profiles::create_profile_inner;
    use crate::commands::questions::{
        create_question_inner, Question, QuestionInput, QuestionOptionInput,
    };
    use crate::commands::quizzes::{create_quiz_inner, QuizInput};
    use crate::db::init_in_memory_db;
    use crate::services::mastery::submit_answer_inner;

    fn add_mcq(conn: &mut Connection, quiz_id: &str, prompt: &str) -> Question {
        create_question_inner(
            conn,
            quiz_id,
            &QuestionInput {
                question_type: "single_choice".to_string(),
                prompt_text: prompt.to_string(),
                explanation: String::new(),
                image_filename: None,
                image_alt: String::new(),
                options: vec![
                    QuestionOptionInput {
                        label: "Wrong A".to_string(),
                        is_correct: false,
                    },
                    QuestionOptionInput {
                        label: "Right B".to_string(),
                        is_correct: true,
                    },
                    QuestionOptionInput {
                        label: "Wrong C".to_string(),
                        is_correct: false,
                    },
                ],
            },
        )
        .expect("create mcq")
    }

    fn add_tf(conn: &mut Connection, quiz_id: &str, prompt: &str) -> Question {
        create_question_inner(
            conn,
            quiz_id,
            &QuestionInput {
                question_type: "true_false".to_string(),
                prompt_text: prompt.to_string(),
                explanation: String::new(),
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
        .expect("create tf")
    }

    fn seed_attempt_and_mastery(
        conn: &Connection,
        session_id: &str,
        student_id: &str,
        quiz_id: &str,
        question_id: &str,
        is_correct: bool,
        timestamp: &str,
        status: &str,
    ) {
        let is_correct_int: i64 = if is_correct { 1 } else { 0 };
        conn.execute(
            "INSERT INTO question_attempts (
                 id, session_id, student_id, quiz_id, question_id,
                 selected_option_ids_json, is_correct, answered_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, '[]', ?6, ?7)",
            params![
                Uuid::new_v4().to_string(),
                session_id,
                student_id,
                quiz_id,
                question_id,
                is_correct_int,
                timestamp,
            ],
        )
        .expect("seed attempt");

        let mastered_at = if status == "mastered" {
            Some(timestamp.to_string())
        } else {
            None
        };
        conn.execute(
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
                student_id,
                quiz_id,
                question_id,
                status,
                mastered_at,
                timestamp,
                is_correct_int,
            ],
        )
        .expect("seed mastery");
    }

    #[test]
    fn priority_tiers_and_pool_smaller_than_daily_count() {
        let mut conn = init_in_memory_db().expect("in-memory db");
        let student =
            create_profile_inner(&conn, "Student A".to_string(), Some("student".to_string()))
                .expect("student");
        let quiz = create_quiz_inner(
            &conn,
            &QuizInput {
                title: "Priority Quiz".to_string(),
                description: String::new(),
                daily_question_count: 10, // larger than pool of 5 active questions
                mastery_required_correct: 3,
                mastery_window_size: 4,
            },
        )
        .expect("quiz");

        let q_in_progress_newer = add_mcq(&mut conn, &quiz.id, "In progress newer");
        let q_in_progress_older = add_mcq(&mut conn, &quiz.id, "In progress older");
        let q_missed_newer = add_mcq(&mut conn, &quiz.id, "Missed newer");
        let q_missed_older = add_mcq(&mut conn, &quiz.id, "Missed older");
        let q_never_seen = add_mcq(&mut conn, &quiz.id, "Never seen");
        let q_mastered = add_mcq(&mut conn, &quiz.id, "Already mastered");

        // Seed a prior completed session to attach historical attempts.
        let hist_sess = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO quiz_sessions (
                 id, student_id, quiz_id, mode, local_date,
                 total_questions, correct_count, started_at, completed_at
             ) VALUES (?1, ?2, ?3, 'daily', '2026-05-09', 5, 2, '2026-05-09T10:00:00Z', '2026-05-09T10:05:00Z')",
            params![&hist_sess, &student.id, &quiz.id],
        )
        .expect("historical session");

        seed_attempt_and_mastery(
            &conn,
            &hist_sess,
            &student.id,
            &quiz.id,
            &q_in_progress_newer.id,
            true,
            "2026-05-09T10:04:00Z",
            "active",
        );
        seed_attempt_and_mastery(
            &conn,
            &hist_sess,
            &student.id,
            &quiz.id,
            &q_in_progress_older.id,
            true,
            "2026-05-09T10:01:00Z",
            "active",
        );
        seed_attempt_and_mastery(
            &conn,
            &hist_sess,
            &student.id,
            &quiz.id,
            &q_missed_newer.id,
            false,
            "2026-05-09T10:03:00Z",
            "active",
        );
        seed_attempt_and_mastery(
            &conn,
            &hist_sess,
            &student.id,
            &quiz.id,
            &q_missed_older.id,
            false,
            "2026-05-09T10:02:00Z",
            "active",
        );
        seed_attempt_and_mastery(
            &conn,
            &hist_sess,
            &student.id,
            &quiz.id,
            &q_mastered.id,
            true,
            "2026-05-09T10:00:30Z",
            "mastered",
        );

        let session =
            start_quiz_session_inner(&mut conn, &student.id, &quiz.id, "daily", "2026-05-10")
                .expect("start daily session");

        // Pool has 5 active questions (< daily_question_count of 10); mastered is excluded.
        assert_eq!(session.questions.len(), 5);
        let ids: Vec<&str> = session.questions.iter().map(|q| q.id.as_str()).collect();
        assert_eq!(
            ids,
            vec![
                q_never_seen.id.as_str(),
                q_missed_older.id.as_str(),
                q_missed_newer.id.as_str(),
                q_in_progress_older.id.as_str(),
                q_in_progress_newer.id.as_str(),
            ]
        );
    }

    #[test]
    fn review_mastered_only_picks_mastered_questions_oldest_first() {
        let mut conn = init_in_memory_db().expect("in-memory db");
        let student =
            create_profile_inner(&conn, "Student B".to_string(), Some("student".to_string()))
                .expect("student");
        let quiz = create_quiz_inner(
            &conn,
            &QuizInput {
                title: "Review Quiz".to_string(),
                description: String::new(),
                daily_question_count: 5,
                mastery_required_correct: 2,
                mastery_window_size: 3,
            },
        )
        .expect("quiz");

        let q_active = add_mcq(&mut conn, &quiz.id, "Still active");
        let q_mastered_newer = add_mcq(&mut conn, &quiz.id, "Mastered newer");
        let q_mastered_older = add_mcq(&mut conn, &quiz.id, "Mastered older");

        let hist_sess = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO quiz_sessions (
                 id, student_id, quiz_id, mode, local_date,
                 total_questions, correct_count, started_at, completed_at
             ) VALUES (?1, ?2, ?3, 'daily', '2026-05-09', 3, 2, '2026-05-09T10:00:00Z', '2026-05-09T10:05:00Z')",
            params![&hist_sess, &student.id, &quiz.id],
        )
        .expect("historical session");

        seed_attempt_and_mastery(
            &conn,
            &hist_sess,
            &student.id,
            &quiz.id,
            &q_active.id,
            false,
            "2026-05-09T10:00:00Z",
            "active",
        );
        seed_attempt_and_mastery(
            &conn,
            &hist_sess,
            &student.id,
            &quiz.id,
            &q_mastered_newer.id,
            true,
            "2026-05-09T10:04:00Z",
            "mastered",
        );
        seed_attempt_and_mastery(
            &conn,
            &hist_sess,
            &student.id,
            &quiz.id,
            &q_mastered_older.id,
            true,
            "2026-05-09T10:01:00Z",
            "mastered",
        );

        let session = start_quiz_session_inner(
            &mut conn,
            &student.id,
            &quiz.id,
            "review_mastered",
            "2026-05-10",
        )
        .expect("start review_mastered");

        assert_eq!(session.questions.len(), 2);
        assert_eq!(session.questions[0].id, q_mastered_older.id);
        assert_eq!(session.questions[1].id, q_mastered_newer.id);
        assert!(session
            .questions
            .iter()
            .all(|q| q.mastery_status == "mastered"));
    }

    #[test]
    fn true_false_options_remain_in_true_false_order() {
        let mut conn = init_in_memory_db().expect("in-memory db");
        let student =
            create_profile_inner(&conn, "Student C".to_string(), Some("student".to_string()))
                .expect("student");
        let quiz = create_quiz_inner(
            &conn,
            &QuizInput {
                title: "T/F Order Quiz".to_string(),
                description: String::new(),
                daily_question_count: 5,
                mastery_required_correct: 1,
                mastery_window_size: 2,
            },
        )
        .expect("quiz");

        add_tf(&mut conn, &quiz.id, "The Earth orbits the Sun.");

        // Start multiple sessions to ensure random UUID seeds never swap True/False.
        for _ in 0..10 {
            let session = start_quiz_session_inner(
                &mut conn,
                &student.id,
                &quiz.id,
                "practice",
                "2026-05-10",
            )
            .expect("start session");
            assert_eq!(session.questions.len(), 1);
            let labels: Vec<&str> = session.questions[0]
                .options
                .iter()
                .map(|o| o.label.as_str())
                .collect();
            assert_eq!(labels, vec!["True", "False"]);
        }
    }

    #[test]
    fn calculate_streak_handles_today_yesterday_consecutive_and_gaps() {
        let today = NaiveDate::from_ymd_opt(2026, 5, 10).unwrap();

        // Empty
        assert_eq!(calculate_streak(&[], today), 0);

        // Today only
        assert_eq!(calculate_streak(&["2026-05-10".to_string()], today), 1);

        // Yesterday only (streak stays alive until full day missed)
        assert_eq!(calculate_streak(&["2026-05-09".to_string()], today), 1);

        // Consecutive multi-day ending today
        let dates_today = vec![
            "2026-05-10".to_string(),
            "2026-05-09".to_string(),
            "2026-05-08".to_string(),
            "2026-05-06".to_string(), // gap before May 8
        ];
        assert_eq!(calculate_streak(&dates_today, today), 3);

        // Consecutive multi-day ending yesterday
        let dates_yesterday = vec![
            "2026-05-09".to_string(),
            "2026-05-08".to_string(),
            "2026-05-07".to_string(),
        ];
        assert_eq!(calculate_streak(&dates_yesterday, today), 3);

        // Gap of 2 days (latest is May 8 when today is May 10) -> resets to 0
        let dates_stale = vec!["2026-05-08".to_string(), "2026-05-07".to_string()];
        assert_eq!(calculate_streak(&dates_stale, today), 0);
    }

    #[test]
    fn complete_session_dashboard_and_reset_mastery_end_to_end() {
        let mut conn = init_in_memory_db().expect("in-memory db");
        let student =
            create_profile_inner(&conn, "Student D".to_string(), Some("student".to_string()))
                .expect("student");
        let quiz = create_quiz_inner(
            &conn,
            &QuizInput {
                title: "End-to-End Quiz".to_string(),
                description: "Full flow".to_string(),
                daily_question_count: 2,
                mastery_required_correct: 1,
                mastery_window_size: 2,
            },
        )
        .expect("quiz");

        let q1 = add_tf(&mut conn, &quiz.id, "Q1");
        let q2 = add_tf(&mut conn, &quiz.id, "Q2");

        // Before practicing: dashboard shows 0 mastered, 2 active, not done today, 0 streak.
        let dash_before =
            get_student_dashboard_inner(&conn, &student.id, "2026-05-10").expect("dashboard");
        assert_eq!(dash_before.len(), 1);
        assert_eq!(dash_before[0].total_questions, 2);
        assert_eq!(dash_before[0].mastered_count, 0);
        assert_eq!(dash_before[0].active_count, 2);
        assert!(!dash_before[0].done_today);
        assert_eq!(dash_before[0].current_streak, 0);

        // Start daily session and answer Q1 right (graduates since M=1) and Q2 wrong.
        let session =
            start_quiz_session_inner(&mut conn, &student.id, &quiz.id, "daily", "2026-05-10")
                .expect("start session");
        assert_eq!(session.questions.len(), 2);

        let q1_true = q1.options[0].id.clone();
        let q2_false = q2.options[1].id.clone();
        let fb1 = submit_answer_inner(&mut conn, &session.session_id, &q1.id, &[q1_true])
            .expect("submit q1");
        assert!(fb1.newly_mastered);

        let fb2 = submit_answer_inner(&mut conn, &session.session_id, &q2.id, &[q2_false])
            .expect("submit q2");
        assert!(!fb2.is_correct);
        assert!(!fb2.newly_mastered);

        let summary =
            complete_session_inner(&mut conn, &session.session_id, "2026-05-10").expect("complete");
        assert_eq!(summary.total_questions, 2);
        assert_eq!(summary.correct_count, 1);
        assert_eq!(summary.newly_mastered_count, 1);
        assert_eq!(summary.mastered_count, 1);
        assert_eq!(summary.pool_total, 2);
        assert_eq!(summary.remaining_active_count, 1);
        assert_eq!(summary.current_streak, 1);

        let dash_after =
            get_student_dashboard_inner(&conn, &student.id, "2026-05-10").expect("dashboard after");
        assert_eq!(dash_after[0].mastered_count, 1);
        assert_eq!(dash_after[0].active_count, 1);
        assert!(dash_after[0].done_today);
        assert_eq!(dash_after[0].current_streak, 1);

        // Reset mastery: all questions return to active, streak & done_today reset.
        reset_quiz_mastery_inner(&mut conn, &student.id, &quiz.id).expect("reset mastery");

        let dash_reset =
            get_student_dashboard_inner(&conn, &student.id, "2026-05-10").expect("dashboard reset");
        assert_eq!(dash_reset[0].mastered_count, 0);
        assert_eq!(dash_reset[0].active_count, 2);
        assert!(!dash_reset[0].done_today);
        assert_eq!(dash_reset[0].current_streak, 0);

        let attempt_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM question_attempts WHERE student_id = ?1 AND quiz_id = ?2",
                params![&student.id, &quiz.id],
                |row| row.get(0),
            )
            .expect("count attempts after reset");
        assert_eq!(attempt_count, 0);
    }
}
