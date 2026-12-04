use chrono::{Local, NaiveDate};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;
use crate::services::selector::calculate_streak;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StudentProgressRow {
    pub student_id: String,
    pub student_name: String,
    pub mastered_count: i64,
    pub total_questions: i64,
    pub total_attempts: i64,
    pub total_correct: i64,
    pub overall_accuracy_pct: f64,
    pub current_streak: i64,
    pub last_practiced_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MissedQuestionStat {
    pub question_id: String,
    pub prompt_text: String,
    pub total_attempts: i64,
    pub incorrect_count: i64,
    pub accuracy_pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EducatorProgressOverview {
    pub quiz_id: String,
    pub quiz_title: String,
    pub total_questions: i64,
    pub students: Vec<StudentProgressRow>,
    pub most_missed_questions: Vec<MissedQuestionStat>,
}

fn today_local_date() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

fn compute_accuracy_pct(total_correct: i64, total_attempts: i64) -> f64 {
    if total_attempts <= 0 {
        0.0
    } else {
        let pct = (total_correct as f64 / total_attempts as f64) * 100.0;
        (pct * 10.0).round() / 10.0
    }
}

fn compute_student_quiz_streak(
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

pub fn get_educator_progress_overview_inner(
    conn: &Connection,
    quiz_id: &str,
    today_local_date: &str,
) -> Result<EducatorProgressOverview, String> {
    let today = NaiveDate::parse_from_str(today_local_date, "%Y-%m-%d")
        .map_err(|e| format!("Invalid local date '{today_local_date}': {e}"))?;

    let quiz_title: String = conn
        .query_row(
            "SELECT title FROM quizzes WHERE id = ?1",
            params![quiz_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed to load quiz '{quiz_id}': {e}"))?
        .ok_or_else(|| format!("Quiz '{quiz_id}' not found."))?;

    let total_questions: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM quiz_questions WHERE quiz_id = ?1",
            params![quiz_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to count quiz questions: {e}"))?;

    let student_profiles: Vec<(String, String)> = {
        let mut stmt = conn
            .prepare(
                "SELECT id, name
                 FROM profiles
                 WHERE role = 'student'
                 ORDER BY name ASC, id ASC",
            )
            .map_err(|e| format!("Failed to prepare student profiles query: {e}"))?;

        let rows = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| format!("Failed to query student profiles: {e}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to read student profile row: {e}"))?
    };

    let mut students = Vec::with_capacity(student_profiles.len());
    for (student_id, student_name) in student_profiles {
        let mastered_count: i64 = conn
            .query_row(
                "SELECT COUNT(*)
                 FROM question_mastery qm
                 INNER JOIN quiz_questions qq
                     ON qq.quiz_id = qm.quiz_id
                    AND qq.question_id = qm.question_id
                 WHERE qm.student_id = ?1
                   AND qm.quiz_id = ?2
                   AND qm.status = 'mastered'",
                params![&student_id, quiz_id],
                |row| row.get(0),
            )
            .map_err(|e| format!("Failed to count mastered questions: {e}"))?;

        let (total_attempts, total_correct, last_practiced_at): (i64, i64, Option<String>) = conn
            .query_row(
                "SELECT
                     COUNT(*),
                     COALESCE(SUM(is_correct), 0),
                     MAX(answered_at)
                 FROM question_attempts
                 WHERE student_id = ?1
                   AND quiz_id = ?2",
                params![&student_id, quiz_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .map_err(|e| format!("Failed to aggregate student attempts: {e}"))?;

        let overall_accuracy_pct = compute_accuracy_pct(total_correct, total_attempts);
        let current_streak = compute_student_quiz_streak(conn, &student_id, quiz_id, today)?;

        students.push(StudentProgressRow {
            student_id,
            student_name,
            mastered_count,
            total_questions,
            total_attempts,
            total_correct,
            overall_accuracy_pct,
            current_streak,
            last_practiced_at,
        });
    }

    let most_missed_questions: Vec<MissedQuestionStat> = {
        let mut stmt = conn
            .prepare(
                "SELECT
                     q.id,
                     q.prompt_text,
                     COUNT(qa.id) AS total_attempts,
                     SUM(CASE WHEN qa.is_correct = 0 THEN 1 ELSE 0 END) AS incorrect_count,
                     SUM(CASE WHEN qa.is_correct = 1 THEN 1 ELSE 0 END) AS correct_count
                 FROM quiz_questions qq
                 INNER JOIN questions q ON q.id = qq.question_id
                 INNER JOIN question_attempts qa
                     ON qa.quiz_id = qq.quiz_id
                    AND qa.question_id = qq.question_id
                 INNER JOIN profiles p
                     ON p.id = qa.student_id
                    AND p.role = 'student'
                 WHERE qq.quiz_id = ?1
                 GROUP BY q.id, q.prompt_text, qq.sort_order
                 HAVING incorrect_count > 0
                 ORDER BY
                     incorrect_count DESC,
                     (CAST(correct_count AS REAL) / CAST(total_attempts AS REAL)) ASC,
                     qq.sort_order ASC,
                     q.id ASC
                 LIMIT 5",
            )
            .map_err(|e| format!("Failed to prepare most missed questions query: {e}"))?;

        let rows = stmt
            .query_map(params![quiz_id], |row| {
                let question_id: String = row.get(0)?;
                let prompt_text: String = row.get(1)?;
                let total_attempts: i64 = row.get(2)?;
                let incorrect_count: i64 = row.get(3)?;
                let correct_count: i64 = row.get(4)?;
                Ok(MissedQuestionStat {
                    question_id,
                    prompt_text,
                    total_attempts,
                    incorrect_count,
                    accuracy_pct: compute_accuracy_pct(correct_count, total_attempts),
                })
            })
            .map_err(|e| format!("Failed to query most missed questions: {e}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to read most missed question row: {e}"))?
    };

    Ok(EducatorProgressOverview {
        quiz_id: quiz_id.to_string(),
        quiz_title,
        total_questions,
        students,
        most_missed_questions,
    })
}

#[tauri::command]
pub fn get_educator_progress_overview(
    state: State<'_, DbState>,
    quiz_id: String,
) -> Result<EducatorProgressOverview, String> {
    let conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    get_educator_progress_overview_inner(&conn, &quiz_id, &today_local_date())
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
    use uuid::Uuid;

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
                        label: "Right".to_string(),
                        is_correct: true,
                    },
                    QuestionOptionInput {
                        label: "Wrong".to_string(),
                        is_correct: false,
                    },
                ],
            },
        )
        .expect("create question")
    }

    fn seed_session(
        conn: &Connection,
        student_id: &str,
        quiz_id: &str,
        mode: &str,
        local_date: &str,
        completed_at: Option<&str>,
    ) -> String {
        let session_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO quiz_sessions (
                 id, student_id, quiz_id, mode, local_date,
                 total_questions, correct_count, started_at, completed_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, 1, 1, ?6, ?7)",
            params![
                &session_id,
                student_id,
                quiz_id,
                mode,
                local_date,
                format!("{local_date}T09:00:00Z"),
                completed_at,
            ],
        )
        .expect("seed session");
        session_id
    }

    fn seed_attempt(
        conn: &Connection,
        session_id: &str,
        student_id: &str,
        quiz_id: &str,
        question_id: &str,
        is_correct: bool,
        answered_at: &str,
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
                answered_at,
            ],
        )
        .expect("seed attempt");
    }

    fn seed_mastered(
        conn: &Connection,
        student_id: &str,
        quiz_id: &str,
        question_id: &str,
        mastered_at: &str,
    ) {
        conn.execute(
            "INSERT INTO question_mastery (
                 student_id, quiz_id, question_id, status, mastered_at,
                 last_attempted_at, total_attempts, total_correct
             ) VALUES (?1, ?2, ?3, 'mastered', ?4, ?4, 3, 3)",
            params![student_id, quiz_id, question_id, mastered_at],
        )
        .expect("seed mastery");
    }

    #[test]
    fn returns_error_when_quiz_not_found() {
        let conn = init_in_memory_db().expect("init db");
        let err = get_educator_progress_overview_inner(&conn, "missing-quiz", "2026-05-10")
            .expect_err("expected error");
        assert!(err.contains("not found"));
    }

    #[test]
    fn returns_empty_stats_for_unpracticed_students_and_quiz() {
        let mut conn = init_in_memory_db().expect("init db");
        let quiz = create_quiz_inner(
            &conn,
            &QuizInput {
                title: "Cell Biology".to_string(),
                description: String::new(),
                daily_question_count: 5,
                mastery_required_correct: 3,
                mastery_window_size: 4,
            },
        )
        .expect("create quiz");
        add_mcq(&mut conn, &quiz.id, "What is ATP?");
        let student =
            create_profile_inner(&conn, "Alex".to_string(), None).expect("create student");

        let overview = get_educator_progress_overview_inner(&conn, &quiz.id, "2026-05-10")
            .expect("load overview");

        assert_eq!(overview.quiz_id, quiz.id);
        assert_eq!(overview.quiz_title, "Cell Biology");
        assert_eq!(overview.total_questions, 1);
        assert_eq!(overview.students.len(), 1);
        assert_eq!(
            overview.students[0],
            StudentProgressRow {
                student_id: student.id,
                student_name: "Alex".to_string(),
                mastered_count: 0,
                total_questions: 1,
                total_attempts: 0,
                total_correct: 0,
                overall_accuracy_pct: 0.0,
                current_streak: 0,
                last_practiced_at: None,
            }
        );
        assert!(overview.most_missed_questions.is_empty());
    }

    #[test]
    fn computes_multi_student_mastery_accuracy_streaks_and_most_missed_ordering() {
        let mut conn = init_in_memory_db().expect("init db");
        let quiz = create_quiz_inner(
            &conn,
            &QuizInput {
                title: "World Geography".to_string(),
                description: String::new(),
                daily_question_count: 5,
                mastery_required_correct: 3,
                mastery_window_size: 4,
            },
        )
        .expect("create quiz");

        let q1 = add_mcq(&mut conn, &quiz.id, "Question 1 (never missed)");
        let q2 = add_mcq(&mut conn, &quiz.id, "Question 2 (most missed: 3 wrong)");
        let q3 = add_mcq(&mut conn, &quiz.id, "Question 3 (2 wrong, lower accuracy)");
        let q4 = add_mcq(&mut conn, &quiz.id, "Question 4 (2 wrong, higher accuracy)");
        let q5 = add_mcq(&mut conn, &quiz.id, "Question 5 (1 wrong, 0% accuracy)");
        let q6 = add_mcq(&mut conn, &quiz.id, "Question 6 (1 wrong, 50% accuracy)");
        let q7 = add_mcq(&mut conn, &quiz.id, "Question 7 (1 wrong, 66.7% accuracy)");

        // Create students out of alphabetical order to verify name ASC sorting.
        let zoe = create_profile_inner(&conn, "Zoe".to_string(), None).expect("create Zoe");
        let anna = create_profile_inner(&conn, "Anna".to_string(), None).expect("create Anna");
        let ben = create_profile_inner(&conn, "Ben".to_string(), None).expect("create Ben");

        // Anna: completed daily sessions on 2026-05-08, 2026-05-09, 2026-05-10 => streak 3.
        let anna_s1 = seed_session(
            &conn,
            &anna.id,
            &quiz.id,
            "daily",
            "2026-05-08",
            Some("2026-05-08T10:00:00Z"),
        );
        let anna_s2 = seed_session(
            &conn,
            &anna.id,
            &quiz.id,
            "practice",
            "2026-05-09",
            Some("2026-05-09T10:00:00Z"),
        );
        let anna_s3 = seed_session(
            &conn,
            &anna.id,
            &quiz.id,
            "daily",
            "2026-05-10",
            Some("2026-05-10T11:30:00Z"),
        );
        // Anna attempts: 2 correct, 1 incorrect => 66.7%
        seed_attempt(
            &conn,
            &anna_s1,
            &anna.id,
            &quiz.id,
            &q1.id,
            true,
            "2026-05-08T09:50:00Z",
        );
        seed_attempt(
            &conn,
            &anna_s2,
            &anna.id,
            &quiz.id,
            &q2.id,
            false,
            "2026-05-09T09:55:00Z",
        );
        seed_attempt(
            &conn,
            &anna_s3,
            &anna.id,
            &quiz.id,
            &q4.id,
            true,
            "2026-05-10T11:25:00Z",
        );
        seed_mastered(&conn, &anna.id, &quiz.id, &q1.id, "2026-05-10T11:25:00Z");

        // Ben: completed yesterday only => streak 1, plus review_mastered today (ignored for streak).
        let ben_s1 = seed_session(
            &conn,
            &ben.id,
            &quiz.id,
            "daily",
            "2026-05-09",
            Some("2026-05-09T15:00:00Z"),
        );
        let _ben_review = seed_session(
            &conn,
            &ben.id,
            &quiz.id,
            "review_mastered",
            "2026-05-10",
            Some("2026-05-10T08:00:00Z"),
        );
        // Ben attempts across q2..q7 to exercise most-missed ordering and top-5 limit.
        // q2: +2 wrong (total 3 wrong, 0/3 = 0.0%)
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q2.id,
            false,
            "2026-05-09T14:01:00Z",
        );
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q2.id,
            false,
            "2026-05-09T14:02:00Z",
        );
        // q3: 2 wrong, 0 right => 0.0%
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q3.id,
            false,
            "2026-05-09T14:03:00Z",
        );
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q3.id,
            false,
            "2026-05-09T14:04:00Z",
        );
        // q4: 2 wrong (+ Anna's 1 right => 1/3 = 33.3%)
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q4.id,
            false,
            "2026-05-09T14:05:00Z",
        );
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q4.id,
            false,
            "2026-05-09T14:06:00Z",
        );
        // q5: 1 wrong, 0 right => 0.0%
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q5.id,
            false,
            "2026-05-09T14:07:00Z",
        );
        // q6: 1 wrong, 1 right => 50.0%
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q6.id,
            false,
            "2026-05-09T14:08:00Z",
        );
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q6.id,
            true,
            "2026-05-09T14:09:00Z",
        );
        // q7: 1 wrong, 2 right => 66.7% (should be excluded by LIMIT 5)
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q7.id,
            false,
            "2026-05-09T14:10:00Z",
        );
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q7.id,
            true,
            "2026-05-09T14:11:00Z",
        );
        seed_attempt(
            &conn,
            &ben_s1,
            &ben.id,
            &quiz.id,
            &q7.id,
            true,
            "2026-05-09T14:12:00Z",
        );

        // Zoe: completed 3 days ago => streak 0, no attempts recorded.
        let _zoe_old = seed_session(
            &conn,
            &zoe.id,
            &quiz.id,
            "daily",
            "2026-05-07",
            Some("2026-05-07T12:00:00Z"),
        );

        let overview = get_educator_progress_overview_inner(&conn, &quiz.id, "2026-05-10")
            .expect("load overview");

        assert_eq!(overview.total_questions, 7);
        assert_eq!(overview.students.len(), 3);

        // Alphabetical order: Anna, Ben, Zoe
        assert_eq!(overview.students[0].student_name, "Anna");
        assert_eq!(overview.students[0].mastered_count, 1);
        assert_eq!(overview.students[0].total_attempts, 3);
        assert_eq!(overview.students[0].total_correct, 2);
        assert_eq!(overview.students[0].overall_accuracy_pct, 66.7);
        assert_eq!(overview.students[0].current_streak, 3);
        assert_eq!(
            overview.students[0].last_practiced_at.as_deref(),
            Some("2026-05-10T11:25:00Z")
        );

        assert_eq!(overview.students[1].student_name, "Ben");
        assert_eq!(overview.students[1].mastered_count, 0);
        assert_eq!(overview.students[1].total_attempts, 12);
        assert_eq!(overview.students[1].total_correct, 3);
        assert_eq!(overview.students[1].overall_accuracy_pct, 25.0);
        assert_eq!(overview.students[1].current_streak, 1);
        assert_eq!(
            overview.students[1].last_practiced_at.as_deref(),
            Some("2026-05-09T14:12:00Z")
        );

        assert_eq!(overview.students[2].student_name, "Zoe");
        assert_eq!(overview.students[2].mastered_count, 0);
        assert_eq!(overview.students[2].total_attempts, 0);
        assert_eq!(overview.students[2].overall_accuracy_pct, 0.0);
        assert_eq!(overview.students[2].current_streak, 0);
        assert_eq!(overview.students[2].last_practiced_at, None);

        // Most-missed questions: top 5, ordered by incorrect_count DESC, accuracy_pct ASC.
        assert_eq!(overview.most_missed_questions.len(), 5);
        assert_eq!(overview.most_missed_questions[0].question_id, q2.id);
        assert_eq!(overview.most_missed_questions[0].incorrect_count, 3);
        assert_eq!(overview.most_missed_questions[0].accuracy_pct, 0.0);

        assert_eq!(overview.most_missed_questions[1].question_id, q3.id);
        assert_eq!(overview.most_missed_questions[1].incorrect_count, 2);
        assert_eq!(overview.most_missed_questions[1].accuracy_pct, 0.0);

        assert_eq!(overview.most_missed_questions[2].question_id, q4.id);
        assert_eq!(overview.most_missed_questions[2].incorrect_count, 2);
        assert_eq!(overview.most_missed_questions[2].total_attempts, 3);
        assert_eq!(overview.most_missed_questions[2].accuracy_pct, 33.3);

        assert_eq!(overview.most_missed_questions[3].question_id, q5.id);
        assert_eq!(overview.most_missed_questions[3].incorrect_count, 1);
        assert_eq!(overview.most_missed_questions[3].accuracy_pct, 0.0);

        assert_eq!(overview.most_missed_questions[4].question_id, q6.id);
        assert_eq!(overview.most_missed_questions[4].incorrect_count, 1);
        assert_eq!(overview.most_missed_questions[4].accuracy_pct, 50.0);
    }
}
