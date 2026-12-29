# Task Tracker

A small task tracker: an Express API backed by SQLite (`better-sqlite3`), with a plain HTML + `fetch` UI served from `public/`.

## Requirements

Node.js 22 or later (`"engines": { "node": ">=22" }` in `package.json`).

## Commands

```sh
npm install   # install dependencies
npm start     # start the server, then open http://localhost:3000
npm test      # run the Jest test suite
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
