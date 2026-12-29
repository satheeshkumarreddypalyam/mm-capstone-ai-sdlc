const Database = require('better-sqlite3');
const db = new Database(process.env.DB_FILE || 'tasks.db');

const SCHEMA_VERSION = 1;

// The due_date check uses IS, not =. date() returns NULL for values like
// '2027-13-01', and a CHECK that evaluates to NULL passes.
function createTasksTable(name) {
  db.exec(`
    CREATE TABLE ${name} (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      due_date TEXT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK (length(trim(title)) > 0),
      CHECK (done IN (0, 1)),
      CHECK (due_date IS NULL OR (due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(due_date) IS due_date))
    )
  `);
}

function createIndexes() {
  db.exec(`
    CREATE INDEX idx_tasks_done ON tasks (done);
    CREATE INDEX idx_tasks_due_date ON tasks (due_date);
  `);
}

// SQLite's trim() removes only spaces by default. Add tab, newline and carriage
// return, which the API's trim() also removes.
const TRIMMED_TITLE = "trim(title, ' ' || char(9) || char(10) || char(13))";

// SQLite cannot add CHECK constraints to a table, so rebuild it and clean the rows.
function rebuildTasksTable() {
  // Dropping the old table also drops its id counter, so read it first.
  const oldSequence = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'tasks'").get();

  createTasksTable('tasks_new');
  db.exec(`
    INSERT INTO tasks_new (id, title, done, due_date, created_at)
    SELECT id,
      CASE WHEN length(${TRIMMED_TITLE}) > 0 THEN ${TRIMMED_TITLE} ELSE 'Untitled' END,
      CASE WHEN done = 1 THEN 1 ELSE 0 END,
      NULL,
      created_at
    FROM tasks;
    DROP TABLE tasks;
    ALTER TABLE tasks_new RENAME TO tasks;
  `);
  createIndexes();

  // The copy only counts up to the highest surviving id. Restore the old counter
  // if it was higher, so ids of deleted tasks are not reused.
  if (oldSequence) {
    const copied = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'tasks'").get();
    db.prepare("DELETE FROM sqlite_sequence WHERE name = 'tasks'").run();
    db.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES ('tasks', ?)")
      .run(Math.max(oldSequence.seq, copied?.seq ?? 0));
  }
}

// Brings the database to SCHEMA_VERSION. Any failure rolls back and is thrown.
const migrate = db.transaction(() => {
  const hasTasks = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'tasks'").get();
  if (hasTasks) {
    rebuildTasksTable();
  } else {
    createTasksTable('tasks');
    createIndexes();
  }
  db.pragma(`user_version = ${SCHEMA_VERSION}`);
});

if (db.pragma('user_version', { simple: true }) < SCHEMA_VERSION) {
  migrate();
}

module.exports = db;
