# System Architecture Document: Daily Mastery Quiz App

**Version:** 1.0 (Local-First Desktop MVP)  
**Stack:** Tauri v2 (Rust) · React + TypeScript + Tailwind CSS (Vite) · SQLite

---

## 1. Architectural Overview

The application follows a **local-first, layered desktop architecture** powered by **Tauri v2**:
- **Presentation Layer (Frontend):** React + TypeScript + Tailwind CSS running in the system WebView. Responsible purely for UI, state management, and invoking typed IPC commands.
- **Application & Domain Layer (Rust / Tauri Backend):** Exposes typed Tauri commands, enforces domain rules (grading, $M$-of-$N$ sliding-window mastery, daily session selection, streak calculation), and manages local media files.
- **Persistence Layer (Local Storage):**
  - **SQLite** for structured relational data (profiles, quizzes, questions, options, sessions, attempts, mastery state).
  - **Local AppData Media Directory** for private diagrams and photos, referenced by relative filename in SQLite.

Keeping business logic and SQLite access in Rust (rather than raw SQL in the frontend) ensures atomic transactions, deterministic unit-testable mastery logic, clean security boundaries, and a straightforward path to swap or sync with a cloud API in Phase 2.

```mermaid
flowchart LR
    subgraph Frontend ["Frontend (WebView — React + TS + Tailwind)"]
        UI["Educator Studio & Student Runner UI"]
        Store["Client State / Hooks"]
        API["Typed Tauri IPC Client (invoke)"]
        UI --> Store --> API
    end

    subgraph Backend ["Tauri v2 Backend (Rust)"]
        CMD["Tauri Commands (IPC Handlers)"]
        SVC["Domain Services\n(Mastery Engine, Session Selector, Grader)"]
        MEDIA["Media Manager\n(Copy, Validate, Cleanup)"]
        REPO["SQLite Repository + Migrations"]
        CMD --> SVC
        CMD --> MEDIA
        SVC --> REPO
    end

    subgraph Storage ["Local OS AppData Directory"]
        DB[("quiz_maker.db\n(SQLite + WAL)")]
        FILES["media/\n<uuid>.png | .jpg | .webp | .svg"]
    end

    API -- "IPC (JSON)" --> CMD
    REPO --> DB
    MEDIA --> FILES
    UI -. "Tauri asset:// protocol" .-> FILES
```

---

## 2. Technology Choices

| Layer | Technology | Rationale |
|---|---|---|
| Desktop Shell | **Tauri v2** | Lightweight binary, native OS file dialogs, secure `asset://` file serving, strong Rust backend. |
| Frontend UI | **React 19 + TypeScript + Vite** | Fast iteration, strict type safety matching Rust DTOs, rich component ecosystem. |
| Styling | **Tailwind CSS** | Rapid, consistent UI development for both Educator forms and distraction-free Student quiz screens. |
| Routing | **React Router** | Clean separation between `/educator/*` and `/student/*` routes. |
| Database | **SQLite (`rusqlite` with `bundled` feature)** | Zero external runtime dependencies, single-file portability, ACID transactions, WAL mode for speed. |
| IDs | **UUID v4 (`uuid` crate)** | Globally unique IDs from day 1, preventing primary-key collisions if synced to a cloud DB later. |
| Serialization | **Serde (`serde`, `serde_json`)** | Strongly typed IPC request/response payloads between Rust and TypeScript. |

---

## 3. Data Model & SQLite Schema

### 3.1 Entity-Relationship Diagram

```mermaid
erDiagram
    PROFILES ||--o{ QUIZ_SESSIONS : "takes"
    PROFILES ||--o{ QUESTION_ATTEMPTS : "submits"
    PROFILES ||--o{ QUESTION_MASTERY : "tracks"

    QUIZZES ||--o{ QUIZ_QUESTIONS : "includes"
    QUESTIONS ||--o{ QUIZ_QUESTIONS : "belongs to"
    QUESTIONS ||--o{ QUESTION_OPTIONS : "has"

    QUIZZES ||--o{ QUIZ_SESSIONS : "instantiates"
    QUIZ_SESSIONS ||--o{ QUESTION_ATTEMPTS : "records"
    QUESTIONS ||--o{ QUESTION_ATTEMPTS : "answered in"
    QUIZZES ||--o{ QUESTION_MASTERY : "scopes"
    QUESTIONS ||--o{ QUESTION_MASTERY : "evaluated for"

    PROFILES {
        TEXT id PK
        TEXT name
        TEXT role
        TEXT created_at
    }

    QUIZZES {
        TEXT id PK
        TEXT title
        TEXT description
        INTEGER daily_question_count
        INTEGER mastery_required_correct
        INTEGER mastery_window_size
        TEXT created_at
        TEXT updated_at
    }

    QUESTIONS {
        TEXT id PK
        TEXT question_type
        TEXT prompt_text
        TEXT explanation
        TEXT image_filename
        TEXT image_alt
        TEXT created_at
        TEXT updated_at
    }

    QUIZ_QUESTIONS {
        TEXT quiz_id PK,FK
        TEXT question_id PK,FK
        INTEGER sort_order
        TEXT added_at
    }

    QUESTION_OPTIONS {
        TEXT id PK
        TEXT question_id FK
        TEXT label
        INTEGER is_correct
        INTEGER sort_order
    }

    QUIZ_SESSIONS {
        TEXT id PK
        TEXT student_id FK
        TEXT quiz_id FK
        TEXT mode
        TEXT local_date
        INTEGER total_questions
        INTEGER correct_count
        TEXT started_at
        TEXT completed_at
    }

    QUESTION_ATTEMPTS {
        TEXT id PK
        TEXT session_id FK
        TEXT student_id FK
        TEXT quiz_id FK
        TEXT question_id FK
        TEXT selected_option_ids_json
        INTEGER is_correct
        TEXT answered_at
    }

    QUESTION_MASTERY {
        TEXT student_id PK,FK
        TEXT quiz_id PK,FK
        TEXT question_id PK,FK
        TEXT status
        TEXT mastered_at
        TEXT last_attempted_at
        INTEGER total_attempts
        INTEGER total_correct
    }
```

### 3.2 Core SQL Schema (`migrations/001_init.sql`)

```sql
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
```

**Key Design Decisions:**
- **`quiz_questions` join table:** Even if v1 creates questions directly inside a quiz, keeping a join table lets educators reuse questions across multiple quizzes later with zero schema migration.
- **Append-only `question_attempts` + materialized `question_mastery`:** `question_attempts` is the immutable audit log (great for future analytics and cloud sync), while `question_mastery` gives $O(1)$ dashboard lookups and is updated inside the same SQLite transaction as each submitted answer.
- **`local_date` (`YYYY-MM-DD`):** Stored explicitly on `quiz_sessions` so daily streaks behave accurately across local midnight boundaries without timezone ambiguity.

---

## 4. Core Domain Algorithms

### 4.1 Grading Logic
- **`single_choice` / `true_false`:** `selected_option_ids` must have length 1 and match the single option where `is_correct = 1`.
- **`multi_select`:** The set of `selected_option_ids` must equal the exact set of option IDs where `is_correct = 1` (no missing correct options, no extra wrong options).

### 4.2 $M$-of-$N$ Sliding-Window Mastery Evaluation
Triggered transactionally inside `submit_answer` (for `daily` and `practice` sessions; `review_mastered` sessions record attempts for history without demoting mastery):
1. Insert the new row into `question_attempts`.
2. Load the quiz's `mastery_required_correct` ($M$) and `mastery_window_size` ($N$).
3. Query the most recent $N$ attempts for `(student_id, quiz_id, question_id)` ordered by `answered_at DESC LIMIT N`.
4. Compute `window_correct = count(is_correct == 1)`.
5. Upsert `question_mastery`:
   - Increment `total_attempts` and `total_correct`, update `last_attempted_at`.
   - If current status is `active` and `window_correct >= M`, set `status = 'mastered'` and `mastered_at = now`.
6. Return rich feedback to the UI: `{ is_correct, correct_option_ids, explanation, window_correct, required_correct: M, window_size: N, newly_mastered, status }`.

### 4.3 Daily Session Question Selection
When starting a `daily` or `practice` session for `(student_id, quiz_id)`:
1. Fetch all questions in `quiz_questions` for `quiz_id` whose `question_mastery.status` is `'active'` (or has no `question_mastery` row yet).
2. Score/order candidates using deterministic priority tiers + light randomization within ties:
   - **Tier 1 (Never seen):** `total_attempts == 0`
   - **Tier 2 (Recently struggled):** Last attempt was incorrect, ordered by oldest `last_attempted_at` first
   - **Tier 3 (In progress):** Active questions ordered by oldest `last_attempted_at` first (natural spacing)
3. Take the top `min(daily_question_count, available_active_count)` questions.
4. For `review_mastered` sessions, select up to `daily_question_count` questions where `status = 'mastered'`, ordered by oldest `last_attempted_at` first.

### 4.4 Daily Streak Calculation
For a `(student_id, quiz_id)` (and optionally global across all quizzes):
- Query distinct `local_date` values from completed `quiz_sessions` where `mode IN ('daily', 'practice')`, ordered descending.
- Count consecutive calendar days ending on `today` or `yesterday` (so a student's streak remains intact until they miss a full day).

---

## 5. Private Media (Diagrams & Photos) Strategy

Educator diagrams and photos are private and must never break if moved/deleted from their original location:
1. **Import Flow:** Educator picks an image via Tauri's native file dialog (`tauri-plugin-dialog`) or drag-and-drop.
2. **Validation & Storage (Rust):**
   - Validate extension/MIME (`png`, `jpg`, `jpeg`, `webp`, `svg`) and max file size (e.g., 10 MB).
   - Copy the file into `<app_data_dir>/media/<uuid>.<ext>`.
   - Store only `<uuid>.<ext>` in `questions.image_filename`.
3. **Display (Frontend):** Resolve the local file URL via Tauri's `convertFileSrc` with `assetProtocol` scoped strictly to `$APPDATA/media/**`.
4. **Cleanup:** When a question's image is replaced or the question is deleted, check if any other question references that `image_filename`; if not, delete the file from `<app_data_dir>/media/`.

---

## 6. Tauri IPC Command Contract

All frontend-to-backend communication uses strongly typed Tauri `invoke` commands wrapped in a single `src/api/tauri.ts` module:

### Profiles
- `list_profiles() -> Profile[]`
- `create_profile(name: string, role: 'educator' | 'student') -> Profile`
- `delete_profile(profile_id: string) -> void`

### Educator: Quizzes & Questions
- `list_quizzes() -> QuizSummary[]`
- `get_quiz_detail(quiz_id: string) -> QuizDetail` (quiz metadata + all questions & options)
- `create_quiz(input: CreateQuizInput) -> Quiz`
- `update_quiz(quiz_id: string, input: UpdateQuizInput) -> Quiz`
- `delete_quiz(quiz_id: string) -> void`
- `create_question(quiz_id: string, input: CreateQuestionInput) -> Question`
- `update_question(question_id: string, input: UpdateQuestionInput) -> Question`
- `delete_question(question_id: string) -> void`
- `import_question_image(source_path: string) -> { filename: string, full_path: string }`

### Student: Dashboard, Sessions & Mastery
- `get_student_dashboard(student_id: string) -> StudentQuizCard[]` (mastered count, total count, done today, streak)
- `start_quiz_session(student_id: string, quiz_id: string, mode: SessionMode) -> ActiveSession`
- `submit_answer(session_id: string, question_id: string, selected_option_ids: string[]) -> AnswerFeedback`
- `complete_session(session_id: string) -> SessionSummary`
- `reset_quiz_mastery(student_id: string, quiz_id: string) -> void`
- `get_educator_progress_overview(quiz_id: string) -> StudentProgressRow[]`

---

## 7. Proposed Project Directory Structure

```text
quiz_maker/
├── docs/
│   ├── PRD.md
│   └── ARCHITECTURE.md
├── src/                          # React + TypeScript frontend
│   ├── api/
│   │   └── tauri.ts              # Typed invoke() wrappers + DTO types
│   ├── components/               # Reusable UI (ImageLightbox, MasteryBadge, OptionEditor)
│   ├── layouts/
│   │   └── AppShell.tsx          # Top bar with Educator/Student mode switch & profile selector
│   ├── pages/
│   │   ├── educator/
│   │   │   ├── QuizListPage.tsx
│   │   │   ├── QuizEditorPage.tsx
│   │   │   └── ProgressOverviewPage.tsx
│   │   └── student/
│   │       ├── StudentDashboardPage.tsx
│   │       ├── QuizRunnerPage.tsx
│   │       └── SessionSummaryPage.tsx
│   ├── App.tsx
│   └── main.tsx
├── src-tauri/                    # Rust backend
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── src/
│       ├── main.rs
│       ├── lib.rs                # App setup, DB init, command registration
│       ├── db/
│       │   ├── mod.rs            # SQLite connection pool/mutex + migrations
│       │   └── migrations/
│       │       └── 001_init.sql
│       ├── models/               # Serde DTOs matching TypeScript types
│       ├── services/
│       │   ├── mastery.rs        # M-of-N sliding window + grading logic
│       │   ├── selector.rs       # Daily session question selection + streaks
│       │   └── media.rs          # Private image import, validation, cleanup
│       └── commands/             # Thin Tauri IPC command handlers
├── package.json
└── vite.config.ts
```

---

## 8. Evolution Path to Cloud Infrastructure (Phase 2)

If the educator pilot validates the product, migrating to cloud infrastructure will require minimal structural changes because of the v1 design choices:

1. **Frontend Reuse:** The React UI talks exclusively through `src/api/tauri.ts`. Introducing a cloud mode means implementing the same interface against a REST/HTTPS API (or a local-first sync layer).
2. **Database Migration:** SQLite tables use UUID primary keys and standard SQL types, mapping 1:1 to **PostgreSQL** (e.g., Supabase, Neon, or Cloud SQL) with `organization_id` / `educator_id` columns added for multi-tenancy.
3. **Private Media in the Cloud:** `image_filename` (`<uuid>.<ext>`) maps directly to private object storage keys (e.g., S3 / Cloudflare R2 / GCS) served via short-lived signed URLs so educator diagrams remain private.
4. **Offline-First Sync Option:** Because `question_attempts` is append-only with UUIDs and timestamps, students can continue practicing offline in the desktop app and sync attempts to the cloud when reconnected.

---

## 9. Testing, CI & Release Pipeline

Modeled after the **FocusHUD** Tauri v2 workflow architecture:

### 9.1 Testing Strategy
- **Rust Unit Tests (`cargo test`):**
  - Exhaustive tests for `mastery.rs`: exact $M$-of-$N$ sliding window edge cases (e.g., 2/4 → miss → 3/4 → mastered; multi-select partial matches rejected; `review_mastered` does not demote mastery).
  - Tests for `selector.rs`: prioritization order, pool smaller than `daily_question_count`, streak across consecutive days and missed days.
  - In-memory SQLite (`Connection::open_in_memory()`) integration tests for all DB queries and cascade deletes.
- **Frontend Tests (Vitest):** `npm run typecheck` (`tsc --noEmit`) and `npm test` (Vitest) for component, validation, and quiz runner logic.
- **Unified Pre-Flight Gate (`npm run test:ci`):** Runs `typecheck`, `vitest`, `cargo fmt --check`, `cargo clippy -- -D warnings`, and `cargo test`.

### 9.2 GitHub Actions CI & Automated Releases
Four workflows in `.github/workflows/` + `scripts/bump-version.js`:
1. **`ci.yml` (PRs & pushes to `main`):**
   - Path-filtered (`dorny/paths-filter@v3`) into `frontend` and `backend` jobs.
   - **Frontend (`windows-latest`, Node 22):** `npm ci` → `npm run typecheck` → `npm test`.
   - **Backend (`windows-latest` & `macos-latest`):** `cargo fmt --check` (Windows) → `cargo clippy -- -D warnings` → `cargo test`.
2. **`cut-release.yml` (Manual `workflow_dispatch`: `patch` | `minor` | `major`):**
   - Creates `release/vX.Y.Z`, runs `node scripts/bump-version.js <bump_type>` to verify `npm run test:ci` and sync versions across `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and `Cargo.lock`.
   - Pushes the branch, opens a release PR against `main`, and enables auto-merge.
3. **`tag-on-release-merge.yml` (Push to `main`):**
   - Detects merged `chore(release): bump version to X.Y.Z` commits / `release/vX.Y.Z` PRs and mints + pushes the annotated `vX.Y.Z` tag (using `RELEASE_PAT` if configured so downstream workflows trigger).
4. **`release.yml` (Push to `v*` tags):**
   - Runs full frontend + Rust tests, then builds and publishes the Windows desktop installer (`.msi` / `.exe`) to GitHub Releases via `tauri-apps/tauri-action@v0` (with optional `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` secrets if auto-updater signing is enabled).
