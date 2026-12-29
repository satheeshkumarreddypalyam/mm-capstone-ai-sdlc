const fs = require('fs');
const os = require('os');
const path = require('path');

// Loads a fresh copy of the app backed by a throwaway SQLite file.
function createTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tasks-test-'));
  const dbFile = path.join(dir, 'tasks.db');
  const previousDbFile = process.env.DB_FILE;

  // db.js reads DB_FILE at load time, so set it and clear the module cache first.
  process.env.DB_FILE = dbFile;
  jest.resetModules();
  const db = require('../../db');
  const app = require('../../server');

  function cleanup() {
    // Close before deleting: Windows cannot remove an open file.
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
    if (previousDbFile === undefined) {
      delete process.env.DB_FILE;
    } else {
      process.env.DB_FILE = previousDbFile;
    }
  }

  return { app, db, dbFile, cleanup };
}

module.exports = { createTempDb };
