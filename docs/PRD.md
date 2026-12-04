# Product Requirements Document (PRD): Daily Mastery Quiz App

**Version:** 1.0 (Local-First Desktop MVP)  
**Target Platform:** Desktop (Tauri v2 — Windows, macOS, Linux)  
**Target Audience:** Educators (question & quiz authoring) and Students (daily exam practice)

---

## 1. Executive Summary & Problem Statement

Educators preparing students for exams often have their own curated questions, custom diagrams, and private photos that cannot be uploaded to public quiz platforms. Meanwhile, students struggle with cramming long, tedious practice tests and instead retain material much better through **short, repeatable daily quizzes** that focus on weak areas until each concept is genuinely mastered.

This application solves both problems in a **local-first desktop app** designed for an initial educator pilot (shared machine / demo mode):
- **Educators** can author private question banks with custom diagrams/photos, organize them into quiz pools, and define clear mastery thresholds.
- **Students** complete short, repeatable daily practice sessions that automatically track mastery and graduate mastered questions out of the active rotation.

If the pilot succeeds, the architecture is designed to evolve smoothly into a cloud-backed multi-device platform.

---

## 2. Target Personas

### 2.1 Educator
- **Goal:** Quickly create and maintain a private bank of exam-style questions (including custom diagrams/photos) and configure daily quizzes with clear mastery rules.
- **Pain Points:** Public quiz tools expose private/copyrighted diagrams, lack fine-grained mastery rules ("get it right 3 out of the last 4 times"), and encourage one-off tests instead of daily spaced repetition.

### 2.2 Student
- **Goal:** Spend 5–10 minutes each day practicing exam questions, get immediate feedback, and see tangible progress toward mastering the entire question pool.
- **Pain Points:** Long tests feel overwhelming; repeating already-mastered questions wastes time while tricky questions don't get enough repetition.

---

## 3. Core Product Concepts & Rules

### 3.1 Mode Switching (Single App, Local-First v1)
- The application runs in a single desktop binary with two modes:
  - **Educator Mode:** Create/edit quizzes, author questions, attach local images/diagrams, configure daily session & mastery rules, and view student progress.
  - **Student Mode:** Select a local student profile, take daily quizzes, view mastery progress & streaks, and optionally review mastered questions.
- Switching between modes is immediate via the top navigation bar so the educator can author content and immediately preview or hand the machine to a student.

### 3.2 Question Types (v1)
Every question belongs to the local question bank (linked to one or more quizzes) and supports:
1. **Multiple Choice (Single Correct Answer):** 2–6 options, exactly 1 marked correct.
2. **Multi-Select (Multiple Correct Answers):** 2–6 options, 1 or more marked correct. Graded strictly (all correct options selected and no incorrect options selected).
3. **True / False:** Fixed two-option format (`True`, `False`), 1 marked correct.

**Common Question Fields:**
- Prompt text (required)
- Optional attached diagram/photo (PNG, JPG, WebP, SVG) stored privately on disk
- Optional image caption / alt text
- Optional explanation / rationale shown to the student immediately after submitting an answer

### 3.3 Quizzes & Question Pools
An educator creates a **Quiz** (e.g., *"Biology Unit 3: Cell Division"*) containing:
- Title and optional description
- A **pool of questions**
- **Daily Session Size** (default: `5` questions; configurable, e.g., `1–50`)
- **Mastery Rule:**
  - `required_correct` ($M$): Minimum number of correct answers required (e.g., `3`)
  - `window_size` ($N$): Number of most recent tries evaluated (e.g., `4`, where $1 \le M \le N$)
  - *Example:* "Get the question right at least **3** times within the last **4** tries."

### 3.4 Mastery & Graduation Rule
Mastery is tracked per `(student, quiz, question)`:
- Every time a student answers a question in a quiz session, an attempt record (`is_correct`, `timestamp`) is saved.
- After each attempt, the app inspects the student's **most recent $N$ attempts** for that question in that quiz:
  - If the count of correct attempts in that sliding window is $\ge M$, the question's status becomes **`Mastered`**.
  - A **`Mastered`** question **graduates out of the active daily pool** so future daily sessions focus on unmastered questions.
- **Optional Review of Mastered Questions:**
  - Students can explicitly launch a **"Review Mastered"** session for any quiz that has mastered questions.
  - Review sessions let students refresh graduated material before an exam without re-cluttering their active daily pool (educator/student can also manually reset a question or quiz's mastery if desired).

### 3.5 Short, Repeatable Daily Quiz Flow
- **Daily Selection Strategy:** When a student starts a daily session for a quiz:
  1. Pull from **unmastered (`active`)** questions in the quiz pool.
  2. Prioritize questions that have:
     - Never been attempted yet, or
     - Been answered incorrectly most recently, or
     - Not been seen for the longest time (least recently attempted).
  3. Shuffle option order on presentation (for MCQ and Multi-Select; keep `True`/`False` fixed) so students learn concepts rather than option positions.
  4. Cap the session at `daily_question_count` (or fewer if fewer active questions remain).
- **Repeatability:**
  - Once today's daily session is completed, the student's **daily goal** for that quiz is marked complete and their **daily streak** increments.
  - Students may optionally click **"Practice Again"** to run additional short sessions on the same day.
- **Pool Completion:**
  - When 100% of questions in a quiz are `Mastered`, the quiz displays a **Completed / Mastered** badge and offers **"Review Mastered Questions"** or **"Reset Progress"**.

---

## 4. Functional Requirements

### 4.1 Educator Mode
| ID | Requirement | Priority |
|---|---|---|
| E-01 | Create, edit, duplicate, and delete quizzes with title, description, daily question count, and $M$-of-$N$ mastery settings. | Must Have |
| E-02 | Create, edit, and delete questions (`single_choice`, `multi_select`, `true_false`) within a quiz pool. | Must Have |
| E-03 | Attach a local diagram/photo to a question via native file picker or drag-and-drop; preview and remove/replace the image. | Must Have |
| E-04 | Add an optional answer explanation shown to students after answering. | Must Have |
| E-05 | Search and filter questions in a quiz pool by text, question type, or image presence. | Should Have |
| E-06 | View a summary of local student profiles and their mastery progress per quiz (e.g., `14 / 20 mastered`, recent accuracy, streak). | Should Have |

### 4.2 Student Mode
| ID | Requirement | Priority |
|---|---|---|
| S-01 | Create and switch between local student profiles (name only; no password required for v1). | Must Have |
| S-02 | Dashboard displaying all available quizzes with mastery progress bar (`X / Y mastered`), daily completion status ("Done today" vs "Ready"), and current daily streak. | Must Have |
| S-03 | Launch a short daily quiz session with clean, distraction-free question runner UI. | Must Have |
| S-04 | View attached diagrams/photos clearly, with click-to-zoom lightbox for detailed diagrams. | Must Have |
| S-05 | Receive immediate feedback after submitting each question (correct/incorrect, highlight right answers, show explanation, and show live mastery progress e.g., *"2/3 toward mastery"* or *"Mastered!"*). | Must Have |
| S-06 | View end-of-session summary: score, newly mastered questions, remaining active pool count, daily streak update, and a **"Practice Again"** button. | Must Have |
| S-07 | Launch a **"Review Mastered"** session to revisit graduated questions at any time. | Must Have |

---

## 5. Non-Functional Requirements

- **100% Offline & Private (v1):** All questions, student progress, and private diagrams/photos stay strictly on the local machine. No external network calls are made.
- **Performance:** App startup < 2 seconds; question transitions and SQLite queries < 50 ms.
- **Data Safety & Integrity:** All quiz attempts and mastery updates happen atomically inside SQLite transactions. Imported images are copied into the app's private data directory so moving or deleting the original file on the Desktop never breaks a question.
- **Cloud-Ready Foundations:** Use UUID primary keys, normalized relational tables, append-only attempt logs, and file-based media references so future cloud sync requires minimal refactoring.

---

## 6. Scope Boundaries

### In Scope (v1 MVP)
- Tauri v2 desktop app (Windows primary, cross-platform compatible)
- Local SQLite database + local private media folder
- Educator & Student modes in one app
- Local student profile switcher
- Single-choice, Multi-select, and True/False questions with optional images and explanations
- Configurable daily session size and $M$-of-$N$ sliding-window mastery graduation
- Optional "Review Mastered" mode and daily streaks

### Out of Scope (v1 — Deferred to Phase 2+)
- Cloud accounts, authentication, and remote sync
- Portable `.quizpack` export/import between separate educator and student machines
- Short-answer / free-text / LaTeX equation editor
- Educator PIN lock / role-based access control
- Mobile companion apps (iOS / Android)
- Advanced spaced repetition (FSRS/SM-2) beyond $M$-of-$N$ mastery

---

## 7. Pilot Success Criteria

The v1 desktop app is ready for the educator pilot when:
1. An educator can build a 15-question quiz (including at least 5 questions with local diagrams/photos) in under 15 minutes.
2. A student can complete a 5-question daily session, see clear feedback and mastery progress, and observe a question graduate out of the active pool once it meets the educator's $M$-of-$N$ rule.
3. Closing and reopening the app preserves all questions, images, attempt history, mastery states, and daily streaks reliably.
