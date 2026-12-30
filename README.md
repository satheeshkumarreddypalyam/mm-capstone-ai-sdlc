# Task Tracker

A small task tracker: an Express API backed by SQLite (`better-sqlite3`), with a plain HTML + `fetch` UI served from `public/`.

## Prerequisites

- **Node.js 22 or later** (`"engines": { "node": ">=22" }` in `package.json`).
- **Visual Studio C++ Build Tools (Windows).** A clean install needs [Visual Studio Build Tools](https://visualstudio.microsoft.com/downloads/) with the **Desktop development with C++** workload, plus Python 3. `better-sqlite3` 13.2.0 ships a prebuilt Windows binary, but npm still runs `node-gyp rebuild` for it, and that step fails without the Build Tools.

**Clean-install status:** on 2026-12-29, `npm ci --omit=dev` in a clean folder **failed** on this development machine (Node 26.15.0, npm 11.21.3, no Visual Studio). Deployment was verified from the repository folder, using its existing `node_modules`, not from the zip. A clean install has not been verified.

## Commands

```sh
npm install   # install dependencies
npm start     # start the server, then open http://localhost:3000
npm test      # run the Jest test suite
npm run build # create dist/task-tracker-<version>.zip
```

## Local deployment (Windows)

Run this from the repository root:

```powershell
.\scripts\deploy-local.ps1
```

It prints `node -v` and warns, without stopping, if the version is below 22. It then runs `npm install --omit=dev` in the repository, starts `server.js` on port 3000 with a temporary database, prints the `GET /health` response and stops the server. Port 3000 must be free.

The script deploys from the repository, not from the zip that `npm run build` creates.

It runs `npm install --omit=dev`, which removes dev dependencies, so run `npm install` again before `npm test` or `npm run e2e`.

To leave the server running after the health check, add `-KeepRunning`. The script prints the URL, the process ID, the command to stop it and the temporary database folder, which you delete yourself after stopping.

```powershell
.\scripts\deploy-local.ps1 -KeepRunning
```

## Environment variables

| Variable  | Default    | Purpose                                                           |
|-----------|------------|-------------------------------------------------------------------|
| `PORT`    | `3000`     | Port the server listens on                                        |
| `DB_FILE` | `tasks.db` | SQLite database file (relative paths start at the current folder) |

## API

| Method and path     | Description                                              | Status |
|---------------------|----------------------------------------------------------|--------|
| `GET /tasks`        | List tasks, newest first                                 | Available |
| `GET /tasks?done=`  | Filter by `done=true` or `done=false`                    | Available |
| `GET /tasks?q=`     | Case-insensitive substring search on the title           | Available |
| `POST /tasks`       | Create a task from `{"title": "...", "due_date": "YYYY-MM-DD"}` (`due_date` optional); returns `201` | Available |
| `PATCH /tasks/:id`  | Change `done`, `title` or `due_date` (see the note below) | Available |
| `DELETE /tasks/:id` | Delete a task; returns `204`                             | Available |
| `GET /health`       | Service and database status (see [Health check](#health-check)) | Available |

### PATCH note

PATCH /tasks/:id sets the fields given in the body: `done` (`true` or `false`), `title` and `due_date`. It is idempotent and no longer toggles.

### Due dates

`due_date` is a real calendar date written as `YYYY-MM-DD`, or `null` when unset. Sending `null` in a PATCH clears it. Anything else returns `400` with reason `invalid_date`.

On first start, an older database is rebuilt to add `due_date` and the data constraints. Titles are trimmed, blank titles become `Untitled`, and any `done` value other than `1` becomes `0`. Back up the file first if you need the original values.

### Health check

`GET /health` runs `SELECT 1` against the database and returns one of two responses:

| Status | Body                                  | Meaning                  |
|--------|---------------------------------------|--------------------------|
| `200`  | `{"status": "ok", "db": "up"}`        | The database is reachable |
| `503`  | `{"status": "degraded", "db": "down"}` | The database query failed |

## Request logging

Each completed request writes one line: method, path, status and duration in milliseconds, for example `GET /tasks 200 1.4`. Query strings and request or response bodies are not logged.

## Errors

API errors use this envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "title is required",
    "details": { "field": "title", "reason": "required" }
  }
}
```

`GET /health` is the exception: it never uses this envelope (see [Health check](#health-check)).
