# Implementation Plan — MMCAP-1 (Task Tracker MVP+)

## Overview and scope

**Epic:** [MMCAP-1](https://epam-team-satheesh.atlassian.net/browse/MMCAP-1) — Task Tracker MVP+ (robust API + quality foundations)

**Goal (from Epic):** strengthen the Task Tracker API with proper validation, explicit/idempotent updates, correct 404 behaviors, due dates, filtering/search, and quality foundations (tests + observability).

### In-scope gaps (from Epic)
- **G-04** validation
- **G-05** consistent API errors
- **G-06** explicit/idempotent completion updates
- **G-07** 404 for missing tasks on update/delete
- **G-08** due dates
- **G-09** filter/search
- **G-11** constraints/data integrity
- **G-12** automated API tests
- **G-13** /health + request logging
- **G-01, G-02, G-03** UI work (plain HTML + fetch, plus E2E/spec artifacts)

### Out of scope / deferred
- **G-10** is deferred (explicitly out of scope per Epic).

### Repo snapshot (source of truth)
Current code (high level):
- `server.js`
  - `GET /tasks` returns all tasks, no filtering/search
  - `POST /tasks` inserts `title` without validation
  - `PATCH /tasks/:id` toggles `done`
  - `DELETE /tasks/:id` always returns 204 (even if not found)
- `db.js`
  - Creates `tasks(id, title, done, created_at)`
  - No migrations/constraints beyond `NOT NULL` on title
- `package.json`
  - `npm test` placeholder; no test framework
- `public/Index.html` exists (note uppercase filename)

---

## Breaking changes (API contract)

### PATCH `/tasks/:id` changes from “toggle done” to explicit updates
- **Old:** server flips `done` with `done = 1 - done`.
- **New:** PATCH accepts an object and sets fields explicitly. For `done`, it will set `done=true|false` (idempotent).
- **Impact:** frontend (and any clients) must stop calling PATCH as a toggle and instead send explicit state (e.g., `{ "done": true }` or `{ "done": false }`).
- **Delivery pairing decision:** **MMCAP-8 ships in the same branch and PR as MMCAP-6** (client change + API change ship together).

---

## Global design decisions (locked)

### Error shape
All errors returned by the API must follow:
```json
{
  "error": {
    "code": "SOME_CODE",
    "message": "Human readable message",
    "details": {}
  }
}
```
- `details` is optional and used for validation errors (field-level reasons), etc.

### PATCH contract
`PATCH /tasks/:id`:
- Accepts **only** these fields: `done`, `due_date`, `title`
- Rejects unknown fields with `400` validation error
- `done` must be boolean when provided
- `title` must be a non-empty string when provided
- `due_date` format/constraints defined under MMCAP-13/G-11 below

### GET filtering/search
`GET /tasks` supports query params:
- `done=true|false`
- `q=<substring>` (case-insensitive substring match on title)
No other query params (sort, etc.) are implemented as part of this epic.

### /health endpoint
`GET /health` returns:
```json
{ "status": "ok|degraded", "db": "up|down" }
```
- If DB is down/unreachable → HTTP **503** and `{ status: "degraded", db: "down" }`
- If DB is up → HTTP 200 and `{ status: "ok", db: "up" }`

---

## Story-to-work mapping table

> “Files to change” includes likely new files. Sizes are relative to this repo.

| Jira Key | Summary | Files to change (expected) | Size |
|---|---|---|---|
| MMCAP-22 *(subtask of MMCAP-21)* | Add test framework and update npm test script | `package.json`, **new:** `test/` harness (`test/helpers/`), possibly `db.js` for test friendliness | M |
| MMCAP-23 *(subtask of MMCAP-21)* | **Harness plus one smoke test** | `test/**` (add one passing smoke test hitting `/tasks` or `/health` once added), ensure temp DB helper works | S |
| MMCAP-2 | Validate inputs and return consistent API errors (G-04, G-05) | `server.js`, **new:** `middleware/errorHandler.js`, **new:** `middleware/validate.js` or `validation/tasks.js`, tests in `test/**` | L |
| MMCAP-10 | Return 404 for missing tasks on update/delete (G-07) | `server.js`, tests | S/M |
| MMCAP-28A *(new; split from MMCAP-28)* | UI build and README (plain HTML + fetch) | `public/index.html` (rename from `Index.html`), **new:** `README.md` | M |
| MMCAP-6 (+ MMCAP-8 in same PR) | Make task completion updates explicit and idempotent (G-06) + client update | `server.js`, `public/index.html`, tests, possibly minimal client JS in HTML | M |
| MMCAP-13 | Add due dates to tasks (DB + API + UI hooks) (G-08, G-11) | `db.js`, `server.js`, `public/index.html` (show due date if present), tests (incl. migration test) | L |
| MMCAP-17 | Filter and search tasks via query params (G-09) | `server.js`, tests | M |
| MMCAP-25 | Add /health endpoint and request logging (G-13) | `server.js`, `db.js`, **new:** `middleware/requestLogger.js`, tests | M |
| MMCAP-28B *(new; split from MMCAP-28)* | Gherkin and Playwright | **new:** `tests/features/*.feature`, **new:** `e2e/**` (Playwright specs + html report output), (optional) `playwright.config.*` | M/L |
| MMCAP-21 | Automated API tests — complete coverage and CI polish (stretch CI) | `test/**`, `package.json`, optional `.github/workflows/*` (stretch), coverage config | M/L |

---

## Recommended implementation order (revised)

### 0) Start with the test harness (dependency: **supertest**)
1. **MMCAP-22: Test harness**
   - Runner: **Jest**
   - HTTP test helper dependency: **supertest**
   - Temp DB helper:
     - Create per-test-suite temp SQLite file path.
     - Set `process.env.DB_FILE` before loading `db.js`/`server.js`.
     - Use `jest.resetModules()` so module cache doesn’t reuse old DB handles.
   - Update `npm test`.

2. **MMCAP-23: Harness plus one smoke test**
   - Add a single smoke test to prove wiring works (e.g., `GET /tasks` returns array).
   - From this point forward: **every story adds/updates its own tests**.

### 1) API correctness foundations
3. **MMCAP-2: Validation + consistent error shape**
4. **MMCAP-10: Correct 404 behavior**

### 2) UI foundation before API breaking change
5. **MMCAP-28A: UI build and README**
   - Plain HTML + fetch UI.
   - Rename `public/Index.html` → `public/index.html`.
   - Add `README.md` basics (run, endpoints, and note that PATCH will become explicit).

### 3) Behavior changes + schema evolution
6. **MMCAP-6 + MMCAP-8 together: explicit/idempotent PATCH + client update**
7. **MMCAP-13: Due dates + G-11 constraints + migration test with old-schema DB**
8. **MMCAP-17: GET filtering/search**

### 4) Observability + spec/e2e artifacts + polish
9. **MMCAP-25: /health + request logging**
10. **MMCAP-28B: Gherkin and Playwright**
11. **MMCAP-21: Complete coverage and CI polish**
    - **CI is a stretch item** (token may lack workflow scope). Primary evidence is local `npm test` run.

---

## Dependencies between stories

- **Test harness first**
  - MMCAP-22 (Jest + **supertest** + temp DB helper) is the base dependency for all story work.

- **MMCAP-2 (validation + error middleware)** is a functional dependency for:
  - MMCAP-6 (PATCH contract + unknown field rejection + type checks)
  - MMCAP-10 (consistent 404 error payload)
  - MMCAP-13 (due_date and title constraints/validation)
  - MMCAP-17 (query param validation)
  - MMCAP-25 (consistent 503 payload if DB down)

- **MMCAP-6 + MMCAP-8 must ship together**
  - Prevents breaking UI/client behavior by aligning UI PATCH requests with new API semantics.

---

## Branching and commit convention

- **One feature branch per Story** (except MMCAP-6 includes MMCAP-8 by decision).
- Branch name: `feature/<KEY>-<slug>`
  - Example: `feature/MMCAP-2-validation-errors`
- Commit messages start with Jira key:
  - Example: `MMCAP-2: standardize API error responses`

Never push to `main` directly.

---

## Implementation notes by area

### A) Validation + error handling (MMCAP-2)
**Approach**
- Add typed error utility (e.g., `ApiError`) with:
  - `status`
  - `code`
  - `message`
  - `details` (optional)
- Express error middleware emits standard error JSON.

**Validation rules (core)**
- POST `/tasks`:
  - `title`: required, non-empty string
  - `due_date`: optional (when implemented), must satisfy due_date constraints
- PATCH `/tasks/:id`:
  - Only `done`, `title`, `due_date`
  - Reject empty body and unknown fields

### B) 404 behavior (MMCAP-10)
- For PATCH and DELETE:
  - Check `run(...).changes` from better-sqlite3 update/delete statements.
  - If `changes === 0` → respond `404` with `{ error: { code, message } }`

### C) Explicit/idempotent PATCH + client update (MMCAP-6 + MMCAP-8)
- Replace toggle logic with explicit updates:
  - If `done` provided → set `done = done ? 1 : 0`
  - If `title` provided → update `title`
  - If `due_date` provided → update `due_date` (allow null to clear)
- Ensure idempotency:
  - PATCH `{done:true}` twice returns same state.
- Client update:
  - Update UI code so “mark complete” sends `{ "done": true }` and “mark incomplete” sends `{ "done": false }`.

### D) Due dates + G-11 constraints via SQLite table rebuild (MMCAP-13 / G-11)

**Decisions**
- `due_date` stored as `TEXT` in SQLite.
- `due_date` represents an ISO date string `YYYY-MM-DD`.

**CHECK constraints (G-11)**
1. `title` must not be empty after trimming:
   - `CHECK (length(trim(title)) > 0)`
2. `done` must be 0 or 1:
   - `CHECK (done IN (0,1))`
3. `due_date` must be NULL or a valid ISO date string that SQLite recognizes as a date:
   - `CHECK (due_date IS NULL OR (due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(due_date) IS due_date))`
   - Use `IS`, not `=`: a NULL result from `date()` must fail the CHECK. `date()` returns NULL for values such as `2027-13-01`, so `=` would make the CHECK evaluate to NULL, which SQLite treats as passing.

**Migration approach: table rebuild**
- In `db.js` on startup, detect schema and constraints; if not compliant, run a migration transaction:
  1. `BEGIN`
  2. `ALTER TABLE tasks RENAME TO tasks_old;`
  3. `CREATE TABLE tasks (...)` with the desired schema + CHECK constraints + defaults
  4. Copy data with cleanup:
     - **Blank titles cleaned**: `title = trim(title)` and skip/replace if empty
     - **Invalid done values cleaned**: coerce to 0/1
     - Preserve `created_at` where present
     - Set `due_date` from old column if it existed, otherwise NULL
  5. `DROP TABLE tasks_old;`
  6. `COMMIT`

**Migration test requirement (explicit)**
- Add a test that:
  - Creates an **old-schema DB file** (no `due_date`, no CHECKs) with rows including:
    - whitespace/blank titles
    - done values outside {0,1}
  - Starts the app pointing to that DB
  - Asserts migration occurred and data is cleaned to satisfy constraints
  - Asserts API can read tasks and DB accepts new inserts without constraint failure

### E) GET filtering/search (MMCAP-17)
- Implement only:
  - `done=true|false` → filter by `done = 1|0`
  - `q=...` → case-insensitive substring match on title
- Parameterized query required (avoid injection).

### F) /health + request logging (MMCAP-25)
- Logger middleware: method, path, status, duration_ms (no secrets, no bodies by default)
- `/health`:
  - try `SELECT 1`
  - DB up → 200 `{status:"ok", db:"up"}`
  - DB down → 503 `{status:"degraded", db:"down"}`

---

## Test strategy

### Framework & tooling
- Runner: **Jest**
- HTTP test library: **supertest**
- Temp DB helper:
  - Set `process.env.DB_FILE` per suite
  - `jest.resetModules()` before requiring app
  - Ensure DB file cleanup between suites

### Per-story testing rule
- Every story PR must:
  - add tests for its new behavior
  - update affected tests if behavior changed

### MMCAP-21 scope (redefined)
- “Complete coverage and CI polish”
- **CI is a stretch item** (token may lack workflow scope). Primary evidence is:
  - local `npm test` run producing passing results
  - test report summary captured in PR description or attached as artifact if applicable

---

## Delivery tasks (shipping requirements)

These tasks are required to deliver the epic cleanly (even if tracked as checklist items across PRs).

### 1) Build script & artifact (required)

**Artifact definition**
- `npm run build` produces:
  - `dist/task-tracker-<version>.zip`
- Implementation:
  - add `scripts/build.js` to package the app (server, db bootstrap, public, package manifests, README, etc.)

**Local deployment script**
- Add `scripts/deploy-local.ps1` that:
  - installs dependencies
  - starts the server
  - runs `curl http://localhost:<port>/health` and prints the result (pass/fail)

**Optional**
- Provide a `Dockerfile` (optional; only if time allows)

### 2) Documentation deliverables (Confluence pages)
Create/update these pages:
- **FRD**
- **Architecture**
- **HLD**
- **LLD**
- **Wireframes** (for plain HTML UI)
- **API Contract** (endpoints, examples, error shape, PATCH breaking change)
- **Test Report** (how to run tests, summary of coverage/scenarios executed)

### 3) Spec artifacts in repo
- Gherkin feature files live in: `tests/features/*.feature`
- Playwright specs live in: `e2e/**`
- Playwright HTML report is produced (location documented; e.g., `e2e/playwright-report/`)

### 4) PR hygiene / reviews
- **One PR review per story** (explicit review gate)
- PR description must include:
  - Jira links
  - test evidence (copy/paste `npm test` output summary or link to test report)
  - any breaking changes

---

## Risks and mitigations

1. **Breaking change impact (PATCH toggle removal)**
   - Mitigation: MMCAP-6 and MMCAP-8 ship together; update README; add tests proving explicit behavior.

2. **SQLite migration complexity (table rebuild + cleanup)**
   - Mitigation: wrap in transaction; add explicit migration test using old-schema DB with rows; ensure idempotency.

3. **Test isolation with better-sqlite3**
   - Mitigation: per-suite DB file + `jest.resetModules()` + helper factory.

4. **CI workflow permission**
   - Mitigation: treat as stretch; primary evidence is local `npm test` run.

---

## Definition of Done (DoD)

For each story:
- Work merged via PR (no direct pushes to main)
- Tests added/updated for the story; local `npm test` passes
- API responses follow:
  - standard error shape `{error:{code,message,details?}}`
  - correct HTTP status codes (400/404/503/etc.)
- No secrets committed; logs do not include request bodies by default
- README updated when API contract changes (especially breaking changes)
- For schema changes: migration is idempotent and covered by migration test

---

## Open questions
- None blocking for the implementation plan. Any new requirements discovered during implementation should be captured as Jira tickets or appended to this plan.
