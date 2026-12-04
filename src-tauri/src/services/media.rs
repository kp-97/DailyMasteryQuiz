use std::fs;
use std::path::{Component, Path, PathBuf};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub const MAX_IMAGE_BYTES: u64 = 10 * 1024 * 1024;

const ALLOWED_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "webp", "svg"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ImportedMedia {
    pub filename: String,
    pub full_path: String,
}

/// Returns the private local media directory inside the application data directory.
pub fn media_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("media")
}

/// Validates and copies a local image file into `<app_data_dir>/media/<uuid>.<ext>`.
pub fn import_image_file(app_data_dir: &Path, source_path: &Path) -> Result<ImportedMedia, String> {
    if !source_path.exists() {
        return Err("Selected image file does not exist.".to_string());
    }

    if !source_path.is_file() {
        return Err("Selected path is not a file.".to_string());
    }

    let ext = source_path
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .filter(|value| ALLOWED_EXTENSIONS.contains(&value.as_str()))
        .ok_or_else(|| {
            "Unsupported image format. Allowed formats: PNG, JPG, JPEG, WebP, SVG.".to_string()
        })?;

    let metadata = fs::metadata(source_path)
        .map_err(|e| format!("Failed to read image file metadata: {e}"))?;
    let size = metadata.len();

    if size == 0 {
        return Err("Selected image file is empty.".to_string());
    }

    if size > MAX_IMAGE_BYTES {
        return Err("Image file exceeds the maximum allowed size of 10 MB.".to_string());
    }

    let target_dir = media_dir(app_data_dir);
    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed to create media directory: {e}"))?;

    let filename = format!("{}.{ext}", Uuid::new_v4());
    let dest_path = target_dir.join(&filename);

    fs::copy(source_path, &dest_path)
        .map_err(|e| format!("Failed to copy image into private storage: {e}"))?;

    Ok(ImportedMedia {
        filename,
        full_path: dest_path.to_string_lossy().into_owned(),
    })
}

/// Resolves a single-segment media filename safely inside `<app_data_dir>/media/`.
/// Rejects path traversal attempts and multi-segment paths.
pub fn resolve_media_file(app_data_dir: &Path, filename: &str) -> Result<PathBuf, String> {
    if filename.trim().is_empty() {
        return Err("Media filename cannot be empty.".to_string());
    }

    if filename.contains("..") || filename.contains('/') || filename.contains('\\') {
        return Err("Invalid media filename: path traversal is not allowed.".to_string());
    }

    let mut components = Path::new(filename).components();
    match (components.next(), components.next()) {
        (Some(Component::Normal(_)), None) => Ok(media_dir(app_data_dir).join(filename)),
        _ => Err("Invalid media filename: must be a single filename.".to_string()),
    }
}

/// Removes `<app_data_dir>/media/<filename>` if no question in SQLite references it.
/// Returns `Ok(true)` if an orphaned file was deleted, or `Ok(false)` if still referenced
/// or already absent on disk.
pub fn cleanup_orphan_media(
    conn: &Connection,
    app_data_dir: &Path,
    filename: &str,
) -> Result<bool, String> {
    let target_path = resolve_media_file(app_data_dir, filename)?;

    let reference_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM questions WHERE image_filename = ?1",
            params![filename],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to check media references: {e}"))?;

    if reference_count > 0 {
        return Ok(false);
    }

    if target_path.is_file() {
        fs::remove_file(&target_path)
            .map_err(|e| format!("Failed to remove orphaned media file '{filename}': {e}"))?;
        return Ok(true);
    }

    Ok(false)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;

    use chrono::Utc;

    use crate::db::init_in_memory_db;

    struct TempDirGuard(PathBuf);

    impl TempDirGuard {
        fn new(prefix: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("{prefix}_{}", Uuid::new_v4()));
            fs::create_dir_all(&dir).expect("create temp dir");
            Self(dir)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TempDirGuard {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn import_image_file_copies_valid_images_with_lowercase_extension() {
        let temp = TempDirGuard::new("quiz_maker_media_valid");
        let app_data_dir = temp.path().join("app_data");
        let source_path = temp.path().join("Diagram.PNG");
        let bytes = b"\x89PNG\r\n\x1a\nfake-png-content";
        fs::write(&source_path, bytes).expect("write source image");

        let imported =
            import_image_file(&app_data_dir, &source_path).expect("import valid PNG image");

        assert!(imported.filename.ends_with(".png"));
        let stored_path = PathBuf::from(&imported.full_path);
        assert_eq!(
            stored_path,
            media_dir(&app_data_dir).join(&imported.filename)
        );
        assert!(stored_path.is_file());

        // Removing the original file must not affect the private copy.
        fs::remove_file(&source_path).expect("remove source image");
        assert_eq!(fs::read(&stored_path).expect("read stored copy"), bytes);
    }

    #[test]
    fn import_image_file_accepts_all_allowed_extensions() {
        let temp = TempDirGuard::new("quiz_maker_media_exts");
        let app_data_dir = temp.path().join("app_data");

        for ext in ["png", "jpg", "JPEG", "WebP", "SVG"] {
            let src = temp.path().join(format!("sample.{ext}"));
            fs::write(&src, b"sample-bytes").expect("write sample file");
            let imported =
                import_image_file(&app_data_dir, &src).expect("should accept allowed extension");
            assert!(
                imported
                    .filename
                    .ends_with(&format!(".{}", ext.to_ascii_lowercase())),
                "expected lowercase extension for {ext}"
            );
            assert!(Path::new(&imported.full_path).is_file());
        }
    }

    #[test]
    fn import_image_file_rejects_invalid_extensions_missing_empty_and_oversized() {
        let temp = TempDirGuard::new("quiz_maker_media_invalid");
        let app_data_dir = temp.path().join("app_data");

        // Non-existent file
        let missing = temp.path().join("missing.png");
        assert!(import_image_file(&app_data_dir, &missing).is_err());

        // Directory instead of file
        let subdir = temp.path().join("folder.png");
        fs::create_dir_all(&subdir).expect("create subdir");
        assert!(import_image_file(&app_data_dir, &subdir).is_err());

        // Disallowed extension
        let bad_ext = temp.path().join("notes.txt");
        fs::write(&bad_ext, b"hello").expect("write txt");
        assert!(import_image_file(&app_data_dir, &bad_ext).is_err());

        // Missing extension
        let no_ext = temp.path().join("diagram");
        fs::write(&no_ext, b"hello").expect("write no-ext file");
        assert!(import_image_file(&app_data_dir, &no_ext).is_err());

        // Empty (0-byte) file
        let empty = temp.path().join("empty.png");
        fs::write(&empty, b"").expect("write empty png");
        assert!(import_image_file(&app_data_dir, &empty).is_err());

        // Oversized (> 10 MB) file
        let oversized = temp.path().join("huge.jpg");
        let file = File::create(&oversized).expect("create huge file");
        file.set_len(MAX_IMAGE_BYTES + 1)
            .expect("set oversized length");
        drop(file);
        assert!(import_image_file(&app_data_dir, &oversized).is_err());
    }

    #[test]
    fn resolve_media_file_rejects_path_traversal_and_accepts_single_filename() {
        let temp = TempDirGuard::new("quiz_maker_media_resolve");
        let app_data_dir = temp.path().join("app_data");

        let resolved = resolve_media_file(&app_data_dir, "abc-123.png")
            .expect("valid filename should resolve");
        assert_eq!(resolved, app_data_dir.join("media").join("abc-123.png"));

        for invalid in [
            "",
            "   ",
            ".",
            "..",
            "../secret.png",
            "..\\secret.png",
            "nested/image.png",
            "nested\\image.png",
            "/etc/passwd",
        ] {
            assert!(
                resolve_media_file(&app_data_dir, invalid).is_err(),
                "expected '{invalid}' to be rejected"
            );
        }
    }

    #[test]
    fn cleanup_orphan_media_keeps_referenced_file_and_deletes_unreferenced_file() {
        let temp = TempDirGuard::new("quiz_maker_media_cleanup");
        let app_data_dir = temp.path().join("app_data");
        let source_path = temp.path().join("cell.svg");
        fs::write(&source_path, b"<svg></svg>").expect("write source svg");

        let imported = import_image_file(&app_data_dir, &source_path).expect("import svg");
        let stored_path = PathBuf::from(&imported.full_path);
        assert!(stored_path.is_file());

        let conn = init_in_memory_db().expect("init in-memory db");
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO questions (id, question_type, prompt_text, explanation, image_filename, image_alt, created_at, updated_at)
             VALUES (?1, 'single_choice', 'Identify organelle A', '', ?2, 'Cell diagram', ?3, ?3)",
            params!["q1", &imported.filename, &now],
        )
        .expect("insert question referencing image");

        // File is referenced -> must be kept.
        let deleted_while_referenced =
            cleanup_orphan_media(&conn, &app_data_dir, &imported.filename)
                .expect("cleanup while referenced");
        assert!(!deleted_while_referenced);
        assert!(stored_path.is_file());

        // Remove the question reference -> file becomes an orphan and is deleted.
        conn.execute("DELETE FROM questions WHERE id = 'q1'", [])
            .expect("delete referencing question");

        let deleted_when_orphan = cleanup_orphan_media(&conn, &app_data_dir, &imported.filename)
            .expect("cleanup when orphan");
        assert!(deleted_when_orphan);
        assert!(!stored_path.exists());

        // Subsequent cleanup when file is already absent returns Ok(false).
        let deleted_again = cleanup_orphan_media(&conn, &app_data_dir, &imported.filename)
            .expect("cleanup already absent");
        assert!(!deleted_again);
    }
}
