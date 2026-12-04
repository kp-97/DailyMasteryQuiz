# Prototype Issue Backlog: Daily Mastery Quiz App

This backlog breaks down the v1 local-first desktop prototype into **14 self-contained issues** across 4 milestones, aligned with [PRD.md](./PRD.md) and [ARCHITECTURE.md](./ARCHITECTURE.md).

---

## Milestone 1: Foundation, CI & Persistence

### Issue #1: Scaffold Tauri v2 + React/TypeScript/Tailwind App & AppShell
**Labels:** `setup`, `frontend`, `backend`, `priority:must-have`  
**Depends on:** None

**Goal**  
Initialize the Tauri v2 desktop application with a React + TypeScript + Tailwind CSS (Vite) frontend, Vitest test setup, and a clean top-level layout that supports switching between Educator Mode and Student Mode.

**Tasks**
- [ ] Initialize Tauri v2 project with Vite, React, TypeScript, Tailwind CSS, and Vitest (`npm run typecheck`, `npm test`, `npm run test:ci`).
- [ ] Configure `react-router-dom` with `/educator/*` and `/student/*` route trees.
- [ ] Build `AppShell` with a persistent top navigation bar featuring an **Educator Mode / Student Mode** toggle and a placeholder slot for the active student profile selector.
- [ ] Create `src/api/tauri.ts` wrapper module with a `health_check` Tauri command to verify Rust ↔ TypeScript IPC.
- [ ] Configure `tauri.conf.json` window defaults (title, minimum dimensions `1024x700`, CSP/asset protocol placeholders).

**Acceptance Criteria**
- `npm run tauri dev` launches the desktop window cleanly on Windows with zero console/compiler errors.
- `npm run typecheck`, `npm test`, and `cargo test --manifest-path src-tauri/Cargo.toml` all pass.
- Users can toggle seamlessly between Educator Mode and Student Mode views.
- The frontend successfully invokes the `health_check` Rust command and renders the response.

---

### Issue #2: CI Pipeline & Automated Release Workflow (FocusHUD Pattern)
**Labels:** `ci`, `devops`, `priority:must-have`  
**Depends on:** #1

**Goal**  
Set up the GitHub Actions CI and automated semantic release pipeline mirroring `kp-97/FocusHUD` so every PR is verified automatically and cutting a Windows release is a one-click workflow dispatch.

**Tasks**
- [ ] Add `.github/workflows/ci.yml` with `dorny/paths-filter@v3`:
  - `frontend` job (`windows-latest`, Node 22): `npm ci`, `npm run typecheck`, `npm test`.
  - `backend` matrix (`windows-latest`, `macos-latest`): `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`.
- [ ] Add `scripts/bump-version.js` adapted for Quiz Maker (runs `npm run test:ci` gate, bumps `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, syncs `Cargo.lock`, and commits `chore(release): bump version to X.Y.Z`).
- [ ] Add `.github/workflows/cut-release.yml` (`workflow_dispatch` for `patch` / `minor` / `major` creating `release/vX.Y.Z` PR with auto-merge).
- [ ] Add `.github/workflows/tag-on-release-merge.yml` (mints and pushes `vX.Y.Z` tag on release merge to `main`).
- [ ] Add `.github/workflows/release.yml` (runs tests + publishes Windows installer via `tauri-apps/tauri-action@v0` on `v*` tags).
- [ ] Document required repo secrets (`RELEASE_PAT`, optional `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`) in `README.md`.

**Acceptance Criteria**
- Opening a PR triggers path-filtered frontend and/or backend CI checks and passes cleanly.
- Running `node scripts/bump-version.js patch --no-commit` locally runs `test:ci` and updates all version files in sync.
- Workflow files validate cleanly with zero YAML or GitHub Actions syntax errors.

---

### Issue #3: SQLite Database Initialization & Migration Runner
**Labels:** `backend`, `database`, `priority:must-have`  
**Depends on:** #1, #2

**Goal**  
Set up embedded SQLite storage in the Rust backend with automatic schema migrations on startup and shared thread-safe DB access across Tauri commands.

**Tasks**
- [ ] Add `rusqlite` (with `bundled` feature), `uuid` (`v4`), `chrono`, and `serde`/`serde_json` to `src-tauri/Cargo.toml`.
- [ ] Create `src-tauri/src/db/migrations/001_init.sql` implementing the full schema from `ARCHITECTURE.md` (`profiles`, `quizzes`, `questions`, `quiz_questions`, `question_options`, `quiz_sessions`, `question_attempts`, `question_mastery`, and indexes).
- [ ] Implement a lightweight migration runner (`schema_migrations` table) that runs idempotently at app startup.
- [ ] Store `quiz_maker.db` inside Tauri's `app_data_dir()` with `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`.
- [ ] Register a managed `DbState` (`Mutex<Connection>`) in Tauri's app state.
- [ ] Write an in-memory SQLite test verifying `001_init.sql` applies cleanly and enforces foreign keys and check constraints.

**Acceptance Criteria**
- Launching the app creates `quiz_maker.db` in the OS AppData directory and applies `001_init.sql`.
- Restarting the app does not re-run applied migrations or lose data.
- `cargo test` passes DB initialization and constraint tests.

---

### Issue #4: Local Student Profiles (Backend & UI Switcher)
**Labels:** `backend`, `frontend`, `priority:must-have`  
**Depends on:** #3

**Goal**  
Allow multiple students (or an educator testing as a demo student) to maintain separate progress, mastery states, and daily streaks on the same machine.

**Tasks**
- [ ] Implement Rust commands: `list_profiles`, `create_profile`, and `delete_profile`.
- [ ] Seed a default `"Demo Student"` profile on first launch if no student profiles exist.
- [ ] Build a profile selector dropdown in `AppShell` (visible in Student Mode) allowing users to switch active student, create a new student by name, or delete a profile (with confirmation).
- [ ] Persist the last selected `student_id` in `localStorage` so reopening the app restores the active student.

**Acceptance Criteria**
- Users can create, switch between, and delete local student profiles.
- Deleting a student profile cascades and removes their sessions, attempts, and mastery records without affecting quizzes or questions.
- Switching profiles immediately updates the active student context across Student Mode screens.

---

## Milestone 2: Educator Authoring Studio

### Issue #5: Quiz CRUD & Mastery Settings
**Labels:** `backend`, `frontend`, `educator`, `priority:must-have`  
**Depends on:** #3

**Goal**  
Enable educators to create, view, edit, duplicate, and delete quizzes, including configuring daily session size and the $M$-of-$N$ mastery rule.

**Tasks**
- [ ] Implement Rust commands: `list_quizzes` (with question count), `get_quiz_detail`, `create_quiz`, `update_quiz`, `duplicate_quiz`, and `delete_quiz`.
- [ ] Validate inputs on both frontend and backend: `daily_question_count >= 1`, `mastery_required_correct >= 1`, and `mastery_window_size >= mastery_required_correct`.
- [ ] Build `QuizListPage` showing quiz cards with title, description, question pool count, daily size, and mastery rule summary (e.g., *"3 of last 4 tries"*).
- [ ] Build a Quiz Create/Edit form with clear helper copy explaining the $M$-of-$N$ mastery rule.

**Acceptance Criteria**
- Educators can create, edit, duplicate, and delete quizzes, and changes persist across app restarts.
- Invalid mastery rules (e.g., `required_correct = 5`, `window_size = 3`) are rejected with a clear validation message.

---

### Issue #6: Question CRUD (Single-Choice, Multi-Select, True/False)
**Labels:** `backend`, `frontend`, `educator`, `priority:must-have`  
**Depends on:** #5

**Goal**  
Enable educators to author and edit questions of all three v1 types within a quiz pool, including optional explanations.

**Tasks**
- [ ] Implement Rust commands: `create_question`, `update_question`, and `delete_question` (updating `questions`, `quiz_questions`, and `question_options` transactionally).
- [ ] Enforce type-specific validation:
  - `single_choice`: 2–6 non-empty options, exactly 1 marked correct.
  - `multi_select`: 2–6 non-empty options, at least 1 marked correct.
  - `true_false`: exactly 2 options (`True`, `False`), exactly 1 marked correct.
- [ ] Build `QuestionEditor` modal/drawer with:
  - Question type selector
  - Prompt textarea
  - Dynamic option list (add/remove/reorder options, radio buttons for single-choice/T-F, checkboxes for multi-select)
  - Optional explanation textarea

**Acceptance Criteria**
- Educators can create, edit, and delete `single_choice`, `multi_select`, and `true_false` questions inside a quiz.
- Validation prevents saving malformed questions (e.g., empty prompt, no correct option selected).
- Switching question type in the editor adapts the options UI cleanly without crashing.

---

### Issue #7: Private Diagrams & Photos (Local Media Manager)
**Labels:** `backend`, `frontend`, `educator`, `priority:must-have`  
**Depends on:** #6

**Goal**  
Allow educators to attach private local diagrams or photos to questions, safely copied into the app's private storage directory so external file moves never break questions.

**Tasks**
- [ ] Add `tauri-plugin-dialog` for native OS image file picking and configure `assetProtocol` scope in `tauri.conf.json` strictly to `$APPDATA/media/**`.
- [ ] Implement Rust `services/media.rs`:
  - Validate file extension (`png`, `jpg`, `jpeg`, `webp`, `svg`) and max size (10 MB).
  - Copy selected file to `<app_data_dir>/media/<uuid>.<ext>` and return `{ filename, full_path }`.
  - Clean up unreferenced image files when a question's image is replaced or the question is deleted.
- [ ] Integrate image upload (file picker button + drag-and-drop), thumbnail preview, alt-text input, and remove/replace controls into `QuestionEditor`.

**Acceptance Criteria**
- Attaching an image copies it to `$APPDATA/media/` and renders the preview in the editor.
- Deleting or moving the original image file on the user's Desktop does not break the image inside the app.
- Removing the image or deleting the question removes the orphaned file from `$APPDATA/media/`.

---

### Issue #8: Quiz Pool Management UI
**Labels:** `frontend`, `educator`, `priority:should-have`  
**Depends on:** #6, #7

**Goal**  
Give educators a fast, organized workspace inside `QuizEditorPage` to review and maintain a quiz's entire question pool.

**Tasks**
- [ ] Build `QuizEditorPage` combining quiz header/settings summary with the question pool list.
- [ ] Display each question card with type badge (`MCQ`, `Multi-Select`, `T/F`), prompt snippet, image thumbnail indicator, and quick Edit / Delete actions.
- [ ] Add client-side search (by prompt/explanation text) and filters (by question type and "Has Image").
- [ ] Add empty-state guidance when a quiz has 0 questions.

**Acceptance Criteria**
- Educators can scan, search, filter, add, edit, and delete questions in a 20+ question quiz smoothly.
- Quiz settings can be edited directly from the quiz header without losing place.

---

## Milestone 3: Student Practice & Mastery Engine

### Issue #9: Core Rust Mastery, Grading & Daily Selection Engine (+ Unit Tests)
**Labels:** `backend`, `domain`, `testing`, `priority:must-have`  
**Depends on:** #3, #6

**Goal**  
Implement and thoroughly unit-test the core learning algorithms in Rust: answer grading, $M$-of-$N$ sliding-window mastery graduation, prioritized daily session selection, and local-date streak calculation.

**Tasks**
- [ ] Implement `services/mastery.rs`:
  - Exact grading for `single_choice`, `multi_select`, and `true_false`.
  - Transactional `submit_answer`: record `question_attempts`, query last $N$ attempts, compute `window_correct`, upsert `question_mastery`, and graduate `active -> mastered` when `window_correct >= M` (for `daily`/`practice` modes; `review_mastered` does not demote).
- [ ] Implement `services/selector.rs`:
  - `start_quiz_session`: select up to `daily_question_count` questions using priority tiers (never seen → recently missed → least recently seen) for `daily`/`practice`, or oldest-seen mastered questions for `review_mastered`.
  - Shuffle options for `single_choice` and `multi_select` (keep `True`/`False` fixed).
  - Streak calculator using distinct `local_date` values on completed `daily`/`practice` sessions.
- [ ] Expose Tauri commands: `get_student_dashboard`, `start_quiz_session`, `submit_answer`, `complete_session`, and `reset_quiz_mastery`.
- [ ] Write comprehensive `cargo test` unit & in-memory DB integration tests covering all edge cases.

**Acceptance Criteria**
- All Rust unit tests pass, including:
  - Sliding window drops attempts older than $N$ (e.g., `M=3, N=4`: `[✓, ✓, ✗, ✗, ✓]` is 1/4, not mastered; `[✗, ✓, ✓, ✓]` is 3/4, mastered).
  - Partial selections in `multi_select` are graded incorrect.
  - Pool with fewer active questions than `daily_question_count` returns only the remaining active questions.
  - `review_mastered` never demotes a mastered question.
  - Streaks hold across today/yesterday and reset after a missed day.

---

### Issue #10: Student Dashboard
**Labels:** `frontend`, `student`, `priority:must-have`  
**Depends on:** #4, #9

**Goal**  
Build the Student Mode home screen showing each quiz's mastery progress, daily status, streak, and clear launch actions.

**Tasks**
- [ ] Build `StudentDashboardPage` backed by `get_student_dashboard(student_id)`.
- [ ] Render quiz cards with:
  - Title & description
  - Mastery progress bar (`X / Y mastered`)
  - Status pill (`Ready for today`, `Done today`, or `All Mastered!`)
  - Current daily streak badge
  - Action buttons: **Start Daily Quiz** (or **Practice Again** if done today) and **Review Mastered** (enabled when `mastered_count > 0`).
- [ ] Handle empty states (no quizzes created yet, or quiz has 0 questions).

**Acceptance Criteria**
- Switching student profiles updates all progress bars, streaks, and daily completion badges accurately.
- Quizzes with 100% mastery highlight completion and promote **Review Mastered**.

---

### Issue #11: Interactive Quiz Runner UI & Diagram Lightbox
**Labels:** `frontend`, `student`, `priority:must-have`  
**Depends on:** #7, #9, #10

**Goal**  
Create a clean, distraction-free quiz-taking experience with zoomable diagrams, immediate answer feedback, explanations, and live mastery progress.

**Tasks**
- [ ] Build `QuizRunnerPage` showing session progress (`Question 2 of 5`), prompt text, optional diagram/photo, and selectable answer options.
- [ ] Build an `ImageLightbox` component so students can click any attached diagram/photo to zoom in full-screen and close via click or `Esc`.
- [ ] Support keyboard shortcuts (`1–6` to select options, `Enter` to submit / advance to next question).
- [ ] After submitting, lock inputs and display immediate feedback:
  - Correct / Incorrect banner
  - Highlighted correct answers (and any mistaken selections)
  - Educator's explanation (if provided)
  - Live mastery indicator (e.g., *"Progress: 2 / 3 correct in last 4 tries"* or a celebratory **"Mastered! Graduated from daily pool"** badge).

**Acceptance Criteria**
- Students can complete `single_choice`, `multi_select`, and `true_false` questions smoothly.
- Diagrams load reliably via `asset://` and open cleanly in the zoomable lightbox.
- Every submitted answer persists immediately to SQLite and displays accurate mastery feedback.

---

### Issue #12: Session Summary, Review Mastered & Reset Progress
**Labels:** `frontend`, `student`, `priority:must-have`  
**Depends on:** #11

**Goal**  
Close the daily practice loop with an encouraging end-of-session recap and controls for repeating practice, reviewing mastered questions, or resetting progress.

**Tasks**
- [ ] Build `SessionSummaryPage` called after `complete_session`:
  - Session score (e.g., `4 / 5 correct`)
  - List/count of **Newly Mastered** questions in this session
  - Remaining active pool count & updated overall mastery progress bar
  - Updated daily streak callout
  - CTA buttons: **Practice Again**, **Back to Dashboard**, and (if mastered > 0) **Review Mastered**.
- [ ] Add a **Reset Progress** action (with confirmation dialog) on the Student Dashboard / Quiz Card calling `reset_quiz_mastery`.

**Acceptance Criteria**
- Completing a session marks the quiz as "Done today" on the dashboard and updates the streak.
- Clicking **Practice Again** immediately launches a fresh short session of remaining unmastered questions.
- Clicking **Review Mastered** launches a session drawn only from mastered questions without altering their mastered status.
- Resetting progress restores all questions in that quiz to `active` for the current student.

---

## Milestone 4: Pilot Polish & Handoff

### Issue #13: Educator Progress Overview
**Labels:** `backend`, `frontend`, `educator`, `priority:should-have`  
**Depends on:** #4, #9

**Goal**  
Allow the educator to inspect how local student profiles are progressing on a given quiz during the pilot.

**Tasks**
- [ ] Implement Rust command `get_educator_progress_overview(quiz_id)` returning per-student stats (`mastered_count`, `total_questions`, `overall_accuracy`, `current_streak`, `last_practiced_at`).
- [ ] Build `ProgressOverviewPage` (accessible as a tab inside `QuizEditorPage`) showing a clean summary table of student progress and most-missed questions in that quiz.

**Acceptance Criteria**
- Educator can view accurate, up-to-date mastery and accuracy stats for every local student profile on each quiz.

---

### Issue #14: Pilot Polish, Demo Seed Data & First Release (`v0.1.0`)
**Labels:** `polish`, `packaging`, `priority:should-have`  
**Depends on:** #2, #12, #13

**Goal**  
Prepare a polished, installable Windows build and cut the first GitHub Release (`v0.1.0`) via the automated release pipeline to hand over to the educator for testing.

**Tasks**
- [ ] Add an optional **"Load Sample Quiz"** button in Educator Mode (empty state / settings) that seeds a realistic 8-question sample quiz (covering MCQ, Multi-Select, T/F, and a bundled sample diagram) for instant demoing.
- [ ] Audit loading states, toast notifications, error boundaries, and delete confirmation dialogs across Educator and Student modes.
- [ ] Configure app icon, identifier, and metadata in `tauri.conf.json`.
- [ ] Verify the full `Cut Release` → `Tag on Release Merge` → `Release Pipeline` flow publishes a working Windows installer (`.msi` / `.exe`) on GitHub Releases.

**Acceptance Criteria**
- `Cut Release` creates the version bump PR, passes CI, merges, tags `v0.1.0`, and publishes the Windows installer to GitHub Releases.
- Installing and launching the packaged app lets the educator load the sample quiz or create their own, attach local images, and run a full daily mastery cycle in Student Mode.
