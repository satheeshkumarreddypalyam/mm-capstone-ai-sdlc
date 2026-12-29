const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const request = require('supertest');

const GLOB = "GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'";
const OLD_SCHEMA = `
  CREATE TABLE tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`;
const CREATED_AT = '2026-01-02 03:04:05';

let dir;
let dbFile;
let previousDbFile;
let opened;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tasks-migration-'));
  dbFile = path.join(dir, 'tasks.db');
  previousDbFile = process.env.DB_FILE;
  process.env.DB_FILE = dbFile;
  opened = [];
});

afterEach(() => {
  // Close before deleting: Windows cannot remove an open file.
  opened.forEach((db) => db.close());
  fs.rmSync(dir, { recursive: true, force: true });
  if (previousDbFile === undefined) {
    delete process.env.DB_FILE;
  } else {
    process.env.DB_FILE = previousDbFile;
  }
});

function open() {
  const db = new Database(dbFile);
  opened.push(db);
  return db;
}

// Loads the app against dbFile, as a server start would.
function startApp() {
  jest.resetModules();
  const db = require('../db');
  opened.push(db);
  return { db, app: require('../server') };
}

// Writes a v0 database, then closes it.
function createOldDb(rows) {
  const db = new Database(dbFile);
  db.exec(OLD_SCHEMA);
  const insert = db.prepare('INSERT INTO tasks (title, done, created_at) VALUES (?, ?, ?)');
  rows.forEach(([title, done]) => insert.run(title, done, CREATED_AT));
  db.close();
}

function version(db) {
  return db.pragma('user_version', { simple: true });
}

function expectV1Schema(db) {
  expect(version(db)).toBe(1);

  const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'tasks'").get();
  expect(sql).toContain('due_date TEXT NULL');
  expect(sql).toContain('CHECK (length(trim(title)) > 0)');
  expect(sql).toContain('CHECK (done IN (0, 1))');
  expect(sql).toContain(`CHECK (due_date IS NULL OR (due_date ${GLOB} AND date(due_date) IS due_date))`);

  const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'tasks'").all();
  expect(indexes.map((index) => index.name).sort()).toEqual(['idx_tasks_done', 'idx_tasks_due_date']);
}

function expectChecksEnforced(db) {
  const insert = db.prepare('INSERT INTO tasks (title, done, due_date) VALUES (?, ?, ?)');
  const bad = [
    ['   ', 0, null],
    ['x', 2, null],
    ['x', 0, 'tomorrow'],
    ['x', 0, '2027-02-30'],
    ['x', 0, '2027-13-01'],
    ['x', 0, '2027-01-32'],
  ];
  bad.forEach((row) => expect(() => insert.run(...row)).toThrow(/CHECK constraint failed/));
  expect(() => insert.run('x', 1, '2027-12-31')).not.toThrow();
}

test('an old database is migrated and its rows are cleaned', async () => {
  createOldDb([[' Pay bills ', 1], ['   ', 0], ['X', 2]]);

  const { app, db } = startApp();

  expectV1Schema(db);
  expect(db.prepare('SELECT * FROM tasks ORDER BY id').all()).toEqual([
    { id: 1, title: 'Pay bills', done: 1, due_date: null, created_at: CREATED_AT },
    { id: 2, title: 'Untitled', done: 0, due_date: null, created_at: CREATED_AT },
    { id: 3, title: 'X', done: 0, due_date: null, created_at: CREATED_AT },
  ]);

  const list = await request(app).get('/tasks');
  expect(list.status).toBe(200);
  expect(list.body).toHaveLength(3);

  const created = await request(app).post('/tasks').send({ title: 'New' });
  expect(created.status).toBe(201);
  expect(created.body.id).toBe(4);

  expectChecksEnforced(db);
});

test('tabs and newlines are trimmed from old titles', () => {
  createOldDb([['\tPay bills\n', 0], ['\t\n', 0], ['\r\n Call \t mum \r\n', 0]]);

  const { db } = startApp();

  const titles = db.prepare('SELECT title FROM tasks ORDER BY id').all().map((row) => row.title);
  expect(titles).toEqual(['Pay bills', 'Untitled', 'Call \t mum']);
});

test.each([
  ['some rows remain', [['a', 0], ['b', 0], ['c', 0]], 'DELETE FROM tasks WHERE id > 1'],
  ['every row was deleted', [['a', 0], ['b', 0], ['c', 0]], 'DELETE FROM tasks'],
])('ids of deleted tasks are not reused when %s', (name, rows, deletion) => {
  createOldDb(rows);
  const old = new Database(dbFile);
  old.exec(deletion);
  old.close();

  const { db } = startApp();

  expect(db.prepare("SELECT name, seq FROM sqlite_sequence").all()).toEqual([{ name: 'tasks', seq: 3 }]);
  expect(db.prepare("INSERT INTO tasks (title) VALUES ('next')").run().lastInsertRowid).toBe(4);
});

test('an empty old database is migrated', () => {
  createOldDb([]);

  const { db } = startApp();

  expectV1Schema(db);
  expect(db.prepare("INSERT INTO tasks (title) VALUES ('first')").run().lastInsertRowid).toBe(1);
});

test('a failed migration throws and leaves the old database unchanged', () => {
  createOldDb([[' Pay bills ', 1]]);
  const setup = new Database(dbFile);
  // Takes an index name the migration needs, so it fails after the old table is dropped.
  setup.exec('CREATE TABLE other (x); CREATE INDEX idx_tasks_done ON other (x)');
  setup.close();

  // A separate process, because a failed load leaves no handle here to close.
  const run = spawnSync(process.execPath, ['-e', "require('./db')"], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DB_FILE: dbFile },
    encoding: 'utf8',
  });

  expect(run.status).not.toBe(0);
  expect(run.stderr).toContain('idx_tasks_done already exists');
  const db = open();
  expect(version(db)).toBe(0);
  expect(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'tasks'").get().sql).not.toContain('due_date');
  expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'tasks_new'").get()).toBeUndefined();
  expect(db.prepare('SELECT title, done FROM tasks').all()).toEqual([{ title: ' Pay bills ', done: 1 }]);
});

test('a fresh database gets the v1 schema directly', () => {
  const { db } = startApp();

  expectV1Schema(db);
  expectChecksEnforced(db);
});

test('a v1 database is not migrated again', () => {
  const first = startApp().db;
  // A rebuild would trim this title and drop the trigger.
  first.exec("INSERT INTO tasks (title) VALUES ('  keep  ')");
  first.exec('CREATE TRIGGER marker AFTER DELETE ON tasks BEGIN SELECT 1; END');
  first.close();
  opened = [];

  const { db } = startApp();

  expect(version(db)).toBe(1);
  expect(db.prepare('SELECT title FROM tasks').get().title).toBe('  keep  ');
  expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'marker'").get()).toBeDefined();
});
