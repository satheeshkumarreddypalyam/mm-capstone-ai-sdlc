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
| `GET /tasks?done=`  | Filter by `done=true` or `done=false`                    | Planned (MMCAP-17); currently ignored |
| `GET /tasks?q=`     | Case-insensitive substring search on the title           | Planned (MMCAP-17); currently ignored |
| `POST /tasks`       | Create a task from `{"title": "..."}`; returns `201`     | Available |
| `PATCH /tasks/:id`  | Change a task's `done` state (see the note below)        | Available |
| `DELETE /tasks/:id` | Delete a task; returns `204`                             | Available |
| `GET /health`       | Service and database status                              | Planned (MMCAP-25); currently returns `404` |

### PATCH note

The server still **toggles** `done` on every `PATCH /tasks/:id` and ignores the request body, until MMCAP-6 ships. After that, it sets `done` from the body, for example `{"done": true}`. The UI already sends this body.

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

`GET /health` is the exception. Once it ships, it returns its own shape instead of the envelope: `200` with `{"status": "ok", "db": "up"}`, or `503` with `{"status": "degraded", "db": "down"}`.
