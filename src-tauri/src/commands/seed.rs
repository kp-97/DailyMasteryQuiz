use std::fs;
use std::path::Path;

use rusqlite::Connection;
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;

use crate::commands::questions::{create_question_inner, QuestionInput, QuestionOptionInput};
use crate::commands::quizzes::{create_quiz_inner, get_quiz_detail_inner, QuizInput, QuizSummary};
use crate::db::DbState;
use crate::services::media::media_dir;

const SAMPLE_CELL_DIAGRAM_SVG: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <rect width="640" height="360" rx="20" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
  <text x="320" y="38" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="bold" fill="#1e293b">Eukaryotic Cell Cross-Section (Sample Diagram)</text>
  <ellipse cx="320" cy="200" rx="220" ry="125" fill="#e0e7ff" stroke="#4f46e5" stroke-width="4"/>
  <circle cx="265" cy="195" r="54" fill="#c7d2fe" stroke="#3730a3" stroke-width="3"/>
  <text x="265" y="199" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="bold" fill="#1e1b4b">Nucleus</text>
  <ellipse cx="420" cy="160" rx="46" ry="22" fill="#fed7aa" stroke="#ea580c" stroke-width="3"/>
  <text x="420" y="165" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="bold" fill="#7c2d12">Label A</text>
  <rect x="365" y="230" width="96" height="34" rx="12" fill="#bbf7d0" stroke="#16a34a" stroke-width="3"/>
  <text x="413" y="252" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="bold" fill="#14532d">Golgi Body</text>
  <text x="150" y="295" font-family="sans-serif" font-size="12" fill="#475569">Plasma Membrane</text>
</svg>
"##;

pub fn seed_sample_quiz_inner(
    conn: &mut Connection,
    app_data_dir: &Path,
) -> Result<QuizSummary, String> {
    let dir = media_dir(app_data_dir);
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create media directory: {e}"))?;
    let diagram_filename = format!("{}.svg", Uuid::new_v4());
    fs::write(dir.join(&diagram_filename), SAMPLE_CELL_DIAGRAM_SVG)
        .map_err(|e| format!("Failed to write sample diagram: {e}"))?;

    let quiz = create_quiz_inner(
        conn,
        &QuizInput {
            title: "Biology Unit 3: Cell Structure & Division".to_string(),
            description: "Sample daily practice pool covering organelles, mitosis, and membrane transport (includes a private diagram).".to_string(),
            daily_question_count: 5,
            mastery_required_correct: 2,
            mastery_window_size: 3,
        },
    )?;

    let sample_questions = vec![
        QuestionInput {
            question_type: "single_choice".to_string(),
            prompt_text: "In the cell diagram above, which organelle is marked as 'Label A' and generates most of the cell's ATP?".to_string(),
            explanation: "Mitochondria (Label A) carry out cellular respiration to produce ATP for the cell.".to_string(),
            image_filename: Some(diagram_filename),
            image_alt: "Eukaryotic cell cross-section highlighting the Nucleus, Label A (Mitochondrion), and Golgi Body".to_string(),
            options: vec![
                QuestionOptionInput { label: "Mitochondrion".to_string(), is_correct: true },
                QuestionOptionInput { label: "Ribosome".to_string(), is_correct: false },
                QuestionOptionInput { label: "Lysosome".to_string(), is_correct: false },
                QuestionOptionInput { label: "Chloroplast".to_string(), is_correct: false },
            ],
        },
        QuestionInput {
            question_type: "single_choice".to_string(),
            prompt_text: "During which phase of mitosis do sister chromatids line up along the cell's equatorial plate?".to_string(),
            explanation: "In metaphase ('M' for middle), chromosomes align at the metaphase plate before separation.".to_string(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput { label: "Prophase".to_string(), is_correct: false },
                QuestionOptionInput { label: "Metaphase".to_string(), is_correct: true },
                QuestionOptionInput { label: "Anaphase".to_string(), is_correct: false },
                QuestionOptionInput { label: "Telophase".to_string(), is_correct: false },
            ],
        },
        QuestionInput {
            question_type: "multi_select".to_string(),
            prompt_text: "Select ALL structures found in BOTH prokaryotic and eukaryotic cells.".to_string(),
            explanation: "All cells share a plasma membrane, cytoplasm, DNA, and ribosomes. Only eukaryotes have a membrane-bound nucleus and mitochondria.".to_string(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput { label: "Plasma membrane".to_string(), is_correct: true },
                QuestionOptionInput { label: "Ribosomes".to_string(), is_correct: true },
                QuestionOptionInput { label: "Membrane-bound nucleus".to_string(), is_correct: false },
                QuestionOptionInput { label: "Mitochondria".to_string(), is_correct: false },
            ],
        },
        QuestionInput {
            question_type: "true_false".to_string(),
            prompt_text: "Osmosis is the passive movement of water across a selectively permeable membrane from lower solute concentration to higher solute concentration.".to_string(),
            explanation: "True! Water diffuses down its own concentration gradient toward the region with higher solute concentration without requiring ATP.".to_string(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput { label: "True".to_string(), is_correct: true },
                QuestionOptionInput { label: "False".to_string(), is_correct: false },
            ],
        },
        QuestionInput {
            question_type: "single_choice".to_string(),
            prompt_text: "Which organelle modifies, sorts, and packages proteins into vesicles for secretion?".to_string(),
            explanation: "The Golgi apparatus acts as the cell's shipping and sorting center for proteins synthesized in the rough ER.".to_string(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput { label: "Smooth ER".to_string(), is_correct: false },
                QuestionOptionInput { label: "Golgi apparatus".to_string(), is_correct: true },
                QuestionOptionInput { label: "Peroxisome".to_string(), is_correct: false },
                QuestionOptionInput { label: "Centrosome".to_string(), is_correct: false },
            ],
        },
        QuestionInput {
            question_type: "multi_select".to_string(),
            prompt_text: "Which of the following processes require cellular energy (ATP)?".to_string(),
            explanation: "Active transport pumps (like the sodium-potassium pump) and endocytosis require ATP, whereas simple diffusion and osmosis are passive.".to_string(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput { label: "Sodium-potassium pump".to_string(), is_correct: true },
                QuestionOptionInput { label: "Endocytosis".to_string(), is_correct: true },
                QuestionOptionInput { label: "Simple diffusion of oxygen".to_string(), is_correct: false },
                QuestionOptionInput { label: "Osmosis".to_string(), is_correct: false },
            ],
        },
        QuestionInput {
            question_type: "true_false".to_string(),
            prompt_text: "DNA replication occurs during the M phase of the cell cycle.".to_string(),
            explanation: "False! DNA replication occurs during the S (synthesis) phase of interphase, before M phase (mitosis) begins.".to_string(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput { label: "True".to_string(), is_correct: false },
                QuestionOptionInput { label: "False".to_string(), is_correct: true },
            ],
        },
        QuestionInput {
            question_type: "single_choice".to_string(),
            prompt_text: "What is the primary role of ribosomes in a cell?".to_string(),
            explanation: "Ribosomes translate mRNA sequences into polypeptide chains (proteins).".to_string(),
            image_filename: None,
            image_alt: String::new(),
            options: vec![
                QuestionOptionInput { label: "Protein synthesis".to_string(), is_correct: true },
                QuestionOptionInput { label: "Lipid breakdown".to_string(), is_correct: false },
                QuestionOptionInput { label: "DNA replication".to_string(), is_correct: false },
                QuestionOptionInput { label: "Cell wall assembly".to_string(), is_correct: false },
            ],
        },
    ];

    for q in &sample_questions {
        create_question_inner(conn, &quiz.id, q)?;
    }

    get_quiz_detail_inner(conn, &quiz.id)
}

#[tauri::command]
pub fn seed_sample_quiz(app: AppHandle, state: State<'_, DbState>) -> Result<QuizSummary, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    let mut conn = state
        .0
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    seed_sample_quiz_inner(&mut conn, &app_data_dir)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::questions::list_quiz_questions_inner;
    use crate::db::init_in_memory_db;

    #[test]
    fn seed_sample_quiz_creates_8_questions_and_svg_diagram() {
        let mut conn = init_in_memory_db().expect("in-memory db");
        let temp_dir = std::env::temp_dir().join(format!("quiz_maker_seed_{}", Uuid::new_v4()));

        let quiz = seed_sample_quiz_inner(&mut conn, &temp_dir).expect("seed sample quiz");
        assert_eq!(quiz.question_count, 8);
        assert_eq!(quiz.daily_question_count, 5);
        assert_eq!(quiz.mastery_required_correct, 2);
        assert_eq!(quiz.mastery_window_size, 3);

        let questions = list_quiz_questions_inner(&conn, &quiz.id).expect("list seeded questions");
        assert_eq!(questions.len(), 8);
        let diagram_name = questions[0]
            .image_filename
            .as_ref()
            .expect("first question has sample diagram");
        assert!(media_dir(&temp_dir).join(diagram_name).exists());

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
