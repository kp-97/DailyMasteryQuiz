# DailyMasteryQuiz

A local-first desktop application for educators to author private exam question banks (including custom diagrams/photos) and for students to practice through short, repeatable daily quizzes with $M$-of-$N$ mastery graduation.

## Tech Stack (v1 Desktop Prototype)
- **Desktop Shell & Backend:** Tauri v2 (Rust)
- **Frontend:** React + TypeScript + Tailwind CSS (Vite)
- **Local Storage:** SQLite (`rusqlite`) + local AppData private media store

## Local Development & Verification

```bash
# Install frontend dependencies
npm ci

# Launch desktop app in dev mode
npm run tauri dev

# Run full pre-flight CI verification (typecheck, Vitest, cargo fmt, clippy, cargo test)
npm run test:ci
```

To bump versions locally across `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and `src-tauri/Cargo.lock`:

```bash
npm run bump:patch   # or bump:minor / bump:major
# Flags: --no-commit (stage only), --skip-tests (skip npm run test:ci)
```

## CI & Automated Release Pipeline

DailyMasteryQuiz uses four GitHub Actions workflows in `.github/workflows/`:

1. **`ci.yml` (CI Pipeline):** Triggered on pull requests and pushes to `main`. Uses `dorny/paths-filter@v3` to run only affected jobs:
   - `frontend` (`windows-latest`, Node 22): `npm ci`, `npm run typecheck`, `npm test`.
   - `backend` (`windows-latest`, `macos-latest`): `cargo fmt --check` (Windows), `cargo clippy -- -D warnings`, `cargo test`.
2. **`cut-release.yml` (Cut Release):** Manual `workflow_dispatch` accepting `patch`, `minor`, or `major`. Creates `release/vX.Y.Z`, runs `node scripts/bump-version.js <bump_type>`, pushes the branch, opens a PR to `main`, and enables auto-merge.
3. **`tag-on-release-merge.yml` (Tag on Release Merge):** Triggered on push to `main`. Detects merged `chore(release): bump version to X.Y.Z` commits or `release/vX.Y.Z` PR merges and mints + pushes the annotated `vX.Y.Z` tag.
4. **`release.yml` (Release Pipeline):** Triggered on `v*` tag pushes. Runs frontend and Rust test suites, then builds and publishes the Windows desktop installer via `tauri-apps/tauri-action@v0`.

### Repository Secrets

| Secret | Required? | Purpose |
|---|---|---|
| `RELEASE_PAT` | Recommended | Fine-grained or classic PAT with `contents: write` and `pull_requests: write` used by `cut-release.yml` and `tag-on-release-merge.yml` so automated release PRs and `v*` tag pushes trigger downstream workflows (GitHub blocks `GITHUB_TOKEN` pushes from triggering subsequent workflows). Falls back to `GITHUB_TOKEN` if unset. |
| `TAURI_SIGNING_PRIVATE_KEY` | Optional | Tauri updater signing private key used by `release.yml` if auto-updater signing is enabled. |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Optional | Passphrase for `TAURI_SIGNING_PRIVATE_KEY` (if password-protected). |

## Project Documentation
- [Product Requirements Document (PRD)](docs/PRD.md)
- [System Architecture Document](docs/ARCHITECTURE.md)
- [Prototype Issue Backlog](docs/ISSUES.md)
