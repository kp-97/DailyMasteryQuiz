PRAGMA foreign_keys = ON;

CREATE TABLE profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('educator', 'student')),
    created_at TEXT NOT NULL
);

CREATE TABLE quizzes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    daily_question_count INTEGER NOT NULL DEFAULT 5 CHECK (daily_question_count >= 1),
    mastery_required_correct INTEGER NOT NULL DEFAULT 3 CHECK (mastery_required_correct >= 1),
    mastery_window_size INTEGER NOT NULL DEFAULT 4 CHECK (mastery_window_size >= mastery_required_correct),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE questions (
    id TEXT PRIMARY KEY,
    question_type TEXT NOT NULL CHECK (question_type IN ('single_choice', 'multi_select', 'true_false')),
    prompt_text TEXT NOT NULL,
    explanation TEXT NOT NULL DEFAULT '',
    image_filename TEXT,
    image_alt TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE quiz_questions (
    quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    added_at TEXT NOT NULL,
    PRIMARY KEY (quiz_id, question_id)
);

CREATE TABLE question_options (
    id TEXT PRIMARY KEY,
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    is_correct INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE quiz_sessions (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    mode TEXT NOT NULL CHECK (mode IN ('daily', 'practice', 'review_mastered')),
    local_date TEXT NOT NULL, -- YYYY-MM-DD in student's local timezone for streak tracking
    total_questions INTEGER NOT NULL DEFAULT 0,
    correct_count INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    completed_at TEXT
);

CREATE TABLE question_attempts (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES quiz_sessions(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    selected_option_ids_json TEXT NOT NULL, -- JSON array of option UUIDs
    is_correct INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
    answered_at TEXT NOT NULL
);

CREATE TABLE question_mastery (
    student_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'mastered')),
    mastered_at TEXT,
    last_attempted_at TEXT,
    total_attempts INTEGER NOT NULL DEFAULT 0,
    total_correct INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (student_id, quiz_id, question_id)
);

CREATE INDEX idx_attempts_mastery_window
    ON question_attempts (student_id, quiz_id, question_id, answered_at DESC);

CREATE INDEX idx_sessions_student_quiz_date
    ON quiz_sessions (student_id, quiz_id, local_date DESC);
