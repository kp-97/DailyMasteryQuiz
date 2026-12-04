use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;

use crate::db::DbState;
use crate::services::media::cleanup_orphan_media;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct QuestionOption {
    pub id: String,
    pub label: String,
    pub is_correct: bool,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Question {
    pub id: String,
    pub question_type: String,
    pub prompt_text: String,
    pub explanation: String,
    pub image_filename: Option<String>,
    pub image_alt: String,
    pub options: Vec<QuestionOption>,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionOptionInput {
    pub label: String,
    pub is_correct: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionInput {
    pub question_type: String,
    pub prompt_text: String,
    #[serde(default)]
    pub explanation: String,
    #[serde(default)]
    pub image_filename: Option<String>,
    #[serde(default)]
    pub image_alt: String,
    pub options: Vec<QuestionOptionInput>,
}

pub fn validate_question_input(input: &QuestionInput) -> Result<(), String> {
    if input.prompt_text.trim().is_empty() {
        return Err("Question prompt cannot be empty.".to_string());
    }

    let question_type = input.question_type.as_str();
    if !matches!(
        question_type,
        "single_choice" | "multi_select" | "true_false"
    ) {
        return Err(format!("Unsupported question type: '{question_type}'."));
    }

    for (idx, opt) in input.options.iter().enumerate() {
        if opt.label.trim().is_empty() {
            return Err(format!("Option {} cannot be empty.", idx + 1));
        }
    }

    let correct_count = input.options.iter().filter(|o| o.is_correct).count();

    match question_type {
        "single_choice" => {
            if !(2..=6).contains(&input.options.len()) {
                return Err(
                    "Single-choice questions must have between 2 and 6 options.".to_string()
                );
            }
            if correct_count != 1 {
                return Err(
                    "Single-choice questions must have exactly 1 correct option.".to_string(),
                );
            }
        }
        "multi_select" => {
            if !(2..=6).contains(&input.options.len()) {
                return Err("Multi-select questions must have between 2 and 6 options.".to_string());
            }
            if correct_count < 1 {
                return Err(
                    "Multi-select questions must have at least 1 correct option.".to_string(),
                );
            }
        }
        "true_false" => {
            if input.options.len() != 2 {
                return Err("True/False questions must have exactly 2 options.".to_string());
            }
            let first = input.options[0].label.trim();
            let second = input.options[1].label.trim();
            if first != "True" || second != "False" {
                return Err("True/False options must be 'True' and 'False' in order.".to_string());
            }
            if correct_count != 1 {
                return Err("True/False questions must have exactly 1 correct option.".to_string());
            }
        }
        _ => unreachable!(),
    }

    Ok(())
}

fn load_options_for_question(
    conn: &Connection,
    question_id: &str,
) -> Result<Vec<QuestionOption>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, label, is_correct, sort_order
             FROM question_options
             WHERE question_id = ?1
             ORDER BY sort_order ASC, rowid ASC",
        )
        .map_err(|e| format!("Failed to prepare options query: {e}"))?;

    let rows = stmt
        .query_map(params![question_id], |row| {
            let is_correct_int: i64 = row.get(2)?;
            Ok(QuestionOption {
                id: row.get(0)?,
                label: row.get(1)?,
                is_correct: is_correct_int != 0,
                sort_order: row.get(3)?,
            })
        })
        .map_err(|e| format!("Failed to query question options: {e}"))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to read option row: {e}"))
}

fn load_question_by_id(
    conn: &Connection,
    question_id: &str,
    sort_order: i64,
) -> Result<Question, String> {
    let (id, question_type, prompt_text, explanation, image_filename, image_alt, created_at, updated_at): (
        String,
        String,
        String,
        String,
        Option<String>,
        String,
        String,
        String,
    ) = conn
        .query_row(
            "SELECT id, question_type, prompt_text, explanation, image_filename, image_alt, created_at, updated_at
             FROM questions
             WHERE id = ?1",
            params![question_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                    row.get(5)?,
                    row.get(6)?,
                    row.get(7)?,
                ))
            },
        )
        .map_err(|e| format!("Question '{question_id}' not found: {e}"))?;

    let options = load_options_for_question(conn, &id)?;

    Ok(Question {
        id,
        question_type,
        prompt_text,
        explanation,
        image_filename,
        image_alt,
        options,
        sort_order,
        created_at,
        updated_at,
    })
}

struct QuestionRow {
    id: String,
    question_type: String,
    prompt_text: String,
    explanation: String,
    image_filename: Option<String>,
    image_alt: String,
    sort_order: i64,
    created_at: String,
    updated_at: String,
}

pub fn list_quiz_questions_inner(
    conn: &Connection,
    quiz_id: &str,
) -> Result<Vec<Question>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT q.id, q.question_type, q.prompt_text, q.explanation, q.image_filename, q.image_alt,
                    qq.sort_order, q.created_at, q.updated_at
             FROM quiz_questions qq
             INNER JOIN questions q ON q.id = qq.question_id
             WHERE qq.quiz_id = ?1
             ORDER BY qq.sort_order ASC, q.created_at ASC",
        )
        .map_err(|e| format!("Failed to prepare quiz questions query: {e}"))?;

    let raw_rows = stmt
        .query_map(params![quiz_id], |row| {
            Ok(QuestionRow {
                id: row.get(0)?,
                question_type: row.get(1)?,
                prompt_text: row.get(2)?,
                explanation: row.get(3)?,
                image_filename: row.get(4)?,
                image_alt: row.get(5)?,
                sort_order: row.get(6)?,
                created_at: row.get(7)?,
                updated_at: row.get(8)?,
            })
        })
        .map_err(|e| format!("Failed to query quiz questions: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to read quiz question row: {e}"))?;

    let mut questions = Vec::with_capacity(raw_rows.len());
    for row in raw_rows {
        let options = load_options_for_question(conn, &row.id)?;
        questions.push(Question {
            id: row.id,
            question_type: row.question_type,
            prompt_text: row.prompt_text,
            explanation: row.explanation,
            image_filename: row.image_filename,
            image_alt: row.image_alt,
            options,
            sort_order: row.sort_order,
            created_at: row.created_at,
            updated_at: row.updated_at,
        });
    }

    Ok(questions)
}

pub fn create_question_inner(
    conn: &mut Connection,
    quiz_id: &str,
    input: &QuestionInput,
) -> Result<Question, String> {
    validate_question_input(input)?;

    let quiz_exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM quizzes WHERE id = ?1",
            params![quiz_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to check quiz existence: {e}"))?;
    if quiz_exists == 0 {
        return Err(format!("Quiz '{quiz_id}' not found."));
    }

    let question_id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let prompt = input.prompt_text.trim().to_string();
    let explanation = input.explanation.trim().to_string();
    let image_filename = input
        .image_filename
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let image_alt = input.image_alt.trim().to_string();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to begin create_question transaction: {e}"))?;

    let next_sort_order: i64 = tx
        .query_row(
            "SELECT COALESCE(MAX(sort_order) + 1, 0) FROM quiz_questions WHERE quiz_id = ?1",
            params![quiz_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to determine next sort order: {e}"))?;

    tx.execute(
        "INSERT INTO questions (id, question_type, prompt_text, explanation, image_filename, image_alt, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            &question_id,
            &input.question_type,
            &prompt,
            &explanation,
            &image_filename,
            &image_alt,
            &now,
            &now,
        ],
    )
    .map_err(|e| format!("Failed to insert question: {e}"))?;

    tx.execute(
        "INSERT INTO quiz_questions (quiz_id, question_id, sort_order, added_at)
         VALUES (?1, ?2, ?3, ?4)",
        params![quiz_id, &question_id, next_sort_order, &now],
    )
    .map_err(|e| format!("Failed to link question to quiz: {e}"))?;

    for (idx, opt) in input.options.iter().enumerate() {
        let opt_id = Uuid::new_v4().to_string();
        let is_correct_int: i64 = if opt.is_correct { 1 } else { 0 };
        tx.execute(
            "INSERT INTO question_options (id, question_id, label, is_correct, sort_order)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                opt_id,
                &question_id,
                opt.label.trim(),
                is_correct_int,
                idx as i64
            ],
        )
        .map_err(|e| format!("Failed to insert question option: {e}"))?;
    }

    tx.execute(
        "UPDATE quizzes SET updated_at = ?1 WHERE id = ?2",
        params![&now, quiz_id],
    )
    .map_err(|e| format!("Failed to update quiz timestamp: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit create_question transaction: {e}"))?;

    load_question_by_id(conn, &question_id, next_sort_order)
}

pub fn update_question_inner(
    conn: &mut Connection,
    question_id: &str,
    input: &QuestionInput,
) -> Result<Question, String> {
    validate_question_input(input)?;

    let existing_sort_order: i64 = conn
        .query_row(
            "SELECT COALESCE((SELECT sort_order FROM quiz_questions WHERE question_id = ?1 LIMIT 1), 0)",
            params![question_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to fetch question sort order: {e}"))?;

    let now = Utc::now().to_rfc3339();
    let prompt = input.prompt_text.trim().to_string();
    let explanation = input.explanation.trim().to_string();
    let image_filename = input
        .image_filename
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let image_alt = input.image_alt.trim().to_string();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to begin update_question transaction: {e}"))?;

    let updated_rows = tx
        .execute(
            "UPDATE questions
             SET question_type = ?1,
                 prompt_text = ?2,
                 explanation = ?3,
                 image_filename = ?4,
                 image_alt = ?5,
                 updated_at = ?6
             WHERE id = ?7",
            params![
                &input.question_type,
                &prompt,
                &explanation,
                &image_filename,
                &image_alt,
                &now,
                question_id,
            ],
        )
        .map_err(|e| format!("Failed to update question: {e}"))?;

    if updated_rows == 0 {
        return Err(format!("Question '{question_id}' not found."));
    }

    tx.execute(
        "DELETE FROM question_options WHERE question_id = ?1",
        params![question_id],
    )
    .map_err(|e| format!("Failed to replace question options: {e}"))?;

    for (idx, opt) in input.options.iter().enumerate() {
        let opt_id = Uuid::new_v4().to_string();
        let is_correct_int: i64 = if opt.is_correct { 1 } else { 0 };
        tx.execute(
            "INSERT INTO question_options (id, question_id, label, is_correct, sort_order)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                opt_id,
                question_id,
                opt.label.trim(),
                is_correct_int,
                idx as i64
            ],
        )
        .map_err(|e| format!("Failed to insert updated option: {e}"))?;
    }

    tx.execute(
        "UPDATE quizzes
         SET updated_at = ?1
         WHERE id IN (SELECT quiz_id FROM quiz_questions WHERE question_id = ?2)",
        params![&now, question_id],
    )
    .map_err(|e| format!("Failed to update parent quiz timestamps: {e}"))?;

    tx.commit()
        .map_err(|e| format!("Failed to commit update_question transaction: {e}"))?;

    load_question_by_id(conn, question_id, existing_sort_order)
}

pub fn delete_question_inner(conn: &mut Connection, question_id: &str) -> Result<(), String> {
    let now = Utc::now().to_rfc3339();
    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to begin delete_question transaction: {e}"))?;

    tx.execute(
        "UPDATE quizzes
         SET updated_at = ?1
         WHERE id IN (SELECT quiz_id FROM quiz_questions WHERE question_id = ?2)",
        params![&now, question_id],
    )
    .map_err(|e| format!("Failed to update parent quiz timestamps: {e}"))?;

    let deleted = tx
        .execute("DELETE FROM questions WHERE id = ?1", params![question_id])
        .map_err(|e| format!("Failed to delete question: {e}"))?;

    if deleted == 0 {
        return Err(format!("Question '{question_id}' not found."));
    }

    tx.commit()
        .map_err(|e| format!("Failed to commit delete_question transaction: {e}"))?;

    Ok(())
}

#[tauri::command]
pub fn list_quiz_questions(
    state: State<'_, DbState>,
    quiz_id: String,
) -> Result<Vec<Question>, String> {
    let conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    list_quiz_questions_inner(&conn, &quiz_id)
}

#[tauri::command]
pub fn create_question(
    state: State<'_, DbState>,
    quiz_id: String,
    input: QuestionInput,
) -> Result<Question, String> {
    let mut conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    create_question_inner(&mut conn, &quiz_id, &input)
}

#[tauri::command]
pub fn update_question(
    app: AppHandle,
    state: State<'_, DbState>,
    question_id: String,
    input: QuestionInput,
) -> Result<Question, String> {
    let mut conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    let previous_image: Option<String> = conn
        .query_row(
            "SELECT image_filename FROM questions WHERE id = ?1",
            params![&question_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed to read existing image filename: {e}"))?
        .flatten();

    let updated = update_question_inner(&mut conn, &question_id, &input)?;

    if let Some(old_filename) = previous_image {
        if updated.image_filename.as_deref() != Some(old_filename.as_str()) {
            if let Ok(app_data_dir) = app.path().app_data_dir() {
                let _ = cleanup_orphan_media(&conn, &app_data_dir, &old_filename);
            }
        }
    }

    Ok(updated)
}

#[tauri::command]
pub fn delete_question(
    app: AppHandle,
    state: State<'_, DbState>,
    question_id: String,
) -> Result<(), String> {
    let mut conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    let previous_image: Option<String> = conn
        .query_row(
            "SELECT image_filename FROM questions WHERE id = ?1",
            params![&question_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed to read existing image filename: {e}"))?
        .flatten();

    delete_question_inner(&mut conn, &question_id)?;

    if let Some(old_filename) = previous_image {
        if let Ok(app_data_dir) = app.path().app_data_dir() {
            let _ = cleanup_orphan_media(&conn, &app_data_dir, &old_filename);
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::quizzes::{create_quiz_inner, QuizInput};
    use crate::db::init_in_memory_db;

    fn seed_quiz(conn: &Connection) -> String {
        create_quiz_inner(
            conn,
            &QuizInput {
                title: "Biology Unit 1".to_string(),
                description: "Cell structure".to_string(),
                daily_question_count: 5,
                mastery_required_correct: 3,
                mastery_window_size: 4,
            },
        )
        .expect("seed quiz")
        .id
    }

    #[test]
    fn crud_supports_single_choice_multi_select_and_true_false() {
        let mut conn = init_in_memory_db().expect("in-memory db");
        let quiz_id = seed_quiz(&conn);

        let q1 = create_question_inner(
            &mut conn,
            &quiz_id,
            &QuestionInput {
                question_type: "single_choice".to_string(),
                prompt_text: "  What is the powerhouse of the cell? ".to_string(),
                explanation: "Mitochondria generate ATP.".to_string(),
                image_filename: None,
                image_alt: String::new(),
                options: vec![
                    QuestionOptionInput {
                        label: "Nucleus".to_string(),
                        is_correct: false,
                    },
                    QuestionOptionInput {
                        label: "Mitochondria".to_string(),
                        is_correct: true,
                    },
                ],
            },
        )
        .expect("create single_choice");
        assert_eq!(q1.prompt_text, "What is the powerhouse of the cell?");
        assert_eq!(q1.options.len(), 2);
        assert_eq!(q1.sort_order, 0);

        let q2 = create_question_inner(
            &mut conn,
            &quiz_id,
            &QuestionInput {
                question_type: "multi_select".to_string(),
                prompt_text: "Select all pyrimidines.".to_string(),
                explanation: "Cytosine, Thymine, and Uracil are pyrimidines.".to_string(),
                image_filename: None,
                image_alt: String::new(),
                options: vec![
                    QuestionOptionInput {
                        label: "Cytosine".to_string(),
                        is_correct: true,
                    },
                    QuestionOptionInput {
                        label: "Adenine".to_string(),
                        is_correct: false,
                    },
                    QuestionOptionInput {
                        label: "Thymine".to_string(),
                        is_correct: true,
                    },
                ],
            },
        )
        .expect("create multi_select");
        assert_eq!(q2.sort_order, 1);

        let q3 = create_question_inner(
            &mut conn,
            &quiz_id,
            &QuestionInput {
                question_type: "true_false".to_string(),
                prompt_text: "Prokaryotes lack a membrane-bound nucleus.".to_string(),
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
        .expect("create true_false");
        assert_eq!(q3.sort_order, 2);

        let listed = list_quiz_questions_inner(&conn, &quiz_id).expect("list questions");
        assert_eq!(listed.len(), 3);
        assert_eq!(listed[0].id, q1.id);
        assert_eq!(listed[1].id, q2.id);
        assert_eq!(listed[2].id, q3.id);

        // Update q1 to true_false and verify options replaced cleanly
        let updated = update_question_inner(
            &mut conn,
            &q1.id,
            &QuestionInput {
                question_type: "true_false".to_string(),
                prompt_text: "Mitochondria produce ATP.".to_string(),
                explanation: "Yes, via oxidative phosphorylation.".to_string(),
                image_filename: Some("diagram.png".to_string()),
                image_alt: "Mitochondrion diagram".to_string(),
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
        .expect("update question");
        assert_eq!(updated.question_type, "true_false");
        assert_eq!(updated.image_filename.as_deref(), Some("diagram.png"));
        assert_eq!(updated.options.len(), 2);
        assert!(updated.options[0].is_correct);

        // Delete q2 and verify cascade removes options and quiz link
        delete_question_inner(&mut conn, &q2.id).expect("delete question");
        let after_delete = list_quiz_questions_inner(&conn, &quiz_id).expect("list after delete");
        assert_eq!(after_delete.len(), 2);
        let orphan_opts: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM question_options WHERE question_id = ?1",
                params![&q2.id],
                |row| row.get(0),
            )
            .expect("count orphan options");
        assert_eq!(orphan_opts, 0);
    }

    #[test]
    fn validation_rejects_malformed_questions() {
        // Empty prompt
        assert!(validate_question_input(&QuestionInput {
            question_type: "single_choice".to_string(),
            prompt_text: "   ".to_string(),
            explanation: String::new(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput {
                    label: "A".to_string(),
                    is_correct: true,
                },
                QuestionOptionInput {
                    label: "B".to_string(),
                    is_correct: false,
                },
            ],
        })
        .is_err());

        // Single-choice with 2 correct options
        assert!(validate_question_input(&QuestionInput {
            question_type: "single_choice".to_string(),
            prompt_text: "Pick one".to_string(),
            explanation: String::new(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput {
                    label: "A".to_string(),
                    is_correct: true,
                },
                QuestionOptionInput {
                    label: "B".to_string(),
                    is_correct: true,
                },
            ],
        })
        .is_err());

        // Multi-select with 0 correct options
        assert!(validate_question_input(&QuestionInput {
            question_type: "multi_select".to_string(),
            prompt_text: "Pick any".to_string(),
            explanation: String::new(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput {
                    label: "A".to_string(),
                    is_correct: false,
                },
                QuestionOptionInput {
                    label: "B".to_string(),
                    is_correct: false,
                },
            ],
        })
        .is_err());

        // True/False with wrong option labels
        assert!(validate_question_input(&QuestionInput {
            question_type: "true_false".to_string(),
            prompt_text: "Is this valid?".to_string(),
            explanation: String::new(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput {
                    label: "Yes".to_string(),
                    is_correct: true,
                },
                QuestionOptionInput {
                    label: "No".to_string(),
                    is_correct: false,
                },
            ],
        })
        .is_err());
    }
}
