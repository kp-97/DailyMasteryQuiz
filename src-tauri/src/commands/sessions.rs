use chrono::Local;
use tauri::State;

use crate::db::DbState;
use crate::services::mastery::{submit_answer_inner, AnswerFeedback};
use crate::services::selector::{
    complete_session_inner, get_student_dashboard_inner, reset_quiz_mastery_inner,
    start_quiz_session_inner, ActiveSession, SessionSummary, StudentQuizCard,
};

fn today_local_date() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

#[tauri::command]
pub fn get_student_dashboard(
    state: State<'_, DbState>,
    student_id: String,
) -> Result<Vec<StudentQuizCard>, String> {
    let conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    get_student_dashboard_inner(&conn, &student_id, &today_local_date())
}

#[tauri::command]
pub fn start_quiz_session(
    state: State<'_, DbState>,
    student_id: String,
    quiz_id: String,
    mode: String,
) -> Result<ActiveSession, String> {
    let mut conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    start_quiz_session_inner(&mut conn, &student_id, &quiz_id, &mode, &today_local_date())
}

#[tauri::command]
pub fn submit_answer(
    state: State<'_, DbState>,
    session_id: String,
    question_id: String,
    selected_option_ids: Vec<String>,
) -> Result<AnswerFeedback, String> {
    let mut conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    submit_answer_inner(&mut conn, &session_id, &question_id, &selected_option_ids)
}

#[tauri::command]
pub fn complete_session(
    state: State<'_, DbState>,
    session_id: String,
) -> Result<SessionSummary, String> {
    let mut conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    complete_session_inner(&mut conn, &session_id, &today_local_date())
}

#[tauri::command]
pub fn reset_quiz_mastery(
    state: State<'_, DbState>,
    student_id: String,
    quiz_id: String,
) -> Result<(), String> {
    let mut conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    reset_quiz_mastery_inner(&mut conn, &student_id, &quiz_id)
}
