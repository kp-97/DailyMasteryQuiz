use std::path::Path;

use tauri::Manager;

use crate::services::media::{import_image_file, resolve_media_file, ImportedMedia};

#[tauri::command]
pub fn import_question_image(
    app: tauri::AppHandle,
    source_path: String,
) -> Result<ImportedMedia, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    import_image_file(&app_data_dir, Path::new(&source_path))
}

#[tauri::command]
pub fn resolve_media_path(app: tauri::AppHandle, filename: String) -> Result<String, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    let resolved = resolve_media_file(&app_data_dir, &filename)?;
    Ok(resolved.to_string_lossy().into_owned())
}
