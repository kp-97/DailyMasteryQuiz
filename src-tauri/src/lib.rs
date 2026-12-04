use std::sync::Mutex;

use tauri::Manager;

pub mod commands;
pub mod db;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
            let conn = db::init_db(&app_data_dir)?;
            app.manage(db::DbState(Mutex::new(conn)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::health_check,
            commands::profiles::list_profiles,
            commands::profiles::create_profile,
            commands::profiles::delete_profile,
            commands::quizzes::list_quizzes,
            commands::quizzes::get_quiz_detail,
            commands::quizzes::create_quiz,
            commands::quizzes::update_quiz,
            commands::quizzes::duplicate_quiz,
            commands::quizzes::delete_quiz,
            commands::questions::list_quiz_questions,
            commands::questions::create_question,
            commands::questions::update_question,
            commands::questions::delete_question,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
