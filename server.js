const express = require('express');
const path = require('path');
const db = require('./db');
const { ApiError, errorHandler } = require('./middleware/errorHandler');
const { validateCreateTask, validateDueDate, validateTaskId } = require('./middleware/validate');
const { requestLogger } = require('./middleware/requestLogger');

const app = express();
app.use(requestLogger);

// No error envelope here. Registered before express.json() so that a bad request
// body cannot produce one either.
app.get('/health', (req, res) => {
  try {
    db.prepare('SELECT 1').get();
  } catch {
    return res.status(503).json({ status: 'degraded', db: 'down' });
  }
  res.json({ status: 'ok', db: 'up' });
});

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Returns the WHERE conditions and their parameters, or throws a 400 ApiError.
function parseTaskFilters({ done, q }) {
  const conditions = [];
  const params = [];

  if (done !== undefined) {
    if (done !== 'true' && done !== 'false') {
      throw new ApiError(400, 'VALIDATION_ERROR', 'done must be true or false', {
        field: 'done',
        reason: 'must_be_true_or_false',
      });
    }
    conditions.push('done = ?');
    params.push(done === 'true' ? 1 : 0);
  }

  if (q !== undefined) {
    // A repeated q arrives as an array.
    if (typeof q !== 'string') {
      throw new ApiError(400, 'VALIDATION_ERROR', 'q must be a string', { field: 'q', reason: 'must_be_string' });
    }
    const term = q.trim();
    if (term !== '') {
      // LIKE ignores case for ASCII letters, so the term needs no lowercasing.
      conditions.push("LOWER(title) LIKE ? ESCAPE '\\'");
      params.push(`%${term.replace(/[\\%_]/g, '\\$&')}%`);
    }
  }

  return { conditions, params };
}

app.get('/tasks', (req, res) => {
  const { conditions, params } = parseTaskFilters(req.query);
  // Conditions are fixed strings; client values are only passed as parameters.
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  res.json(db.prepare(`SELECT * FROM tasks ${where} ORDER BY id DESC`).all(...params));
});

app.post('/tasks', (req, res) => {
  const { title, due_date } = validateCreateTask(req.body);
  const info = db.prepare('INSERT INTO tasks (title, due_date) VALUES (?, ?)').run(title, due_date);
  res.status(201).json(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid));
});

function taskNotFound() {
  return new ApiError(404, 'NOT_FOUND', 'Task not found', { field: 'id', reason: 'not_found' });
}

const PATCH_TASK_FIELDS = ['done', 'title', 'due_date'];

function invalidPatch(message, field, reason) {
  return new ApiError(400, 'VALIDATION_ERROR', message, { field, reason });
}

// Returns the columns to update and their values, or throws a 400 ApiError.
function validatePatchTask(body = {}) {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw invalidPatch('Body must be a JSON object', 'body', 'must_be_object');
  }

  const keys = Object.keys(body);
  const unknown = keys.find((key) => !PATCH_TASK_FIELDS.includes(key));
  if (unknown !== undefined) {
    throw invalidPatch(`Unknown field: ${unknown}`, unknown, 'not_allowed');
  }
  if (keys.length === 0) {
    throw invalidPatch('No fields to update', '_', 'empty_body');
  }

  const changes = {};
  if (body.done !== undefined) {
    if (typeof body.done !== 'boolean') {
      throw invalidPatch('done must be a boolean', 'done', 'must_be_boolean');
    }
    changes.done = body.done ? 1 : 0;
  }
  if (body.title !== undefined) {
    // Same title rules and errors as POST.
    changes.title = validateCreateTask({ title: body.title }).title;
  }
  if (body.due_date !== undefined) {
    changes.due_date = validateDueDate(body.due_date);
  }
  return changes;
}

app.patch('/tasks/:id', (req, res) => {
  const id = validateTaskId(req.params.id);
  const changes = validatePatchTask(req.body);
  // Column names come from the fixed list in validatePatchTask, never from the client.
  const assignments = Object.keys(changes).map((column) => `${column} = ?`).join(', ');
  const info = db.prepare(`UPDATE tasks SET ${assignments} WHERE id = ?`).run(...Object.values(changes), id);
  if (info.changes === 0) throw taskNotFound();
  res.json(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id));
});

app.delete('/tasks/:id', (req, res) => {
  const id = validateTaskId(req.params.id);
  const info = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  if (info.changes === 0) throw taskNotFound();
  res.status(204).end();
});

// Anything no route or static file handled.
app.use((req, res, next) => {
  next(new ApiError(404, 'NOT_FOUND', 'Route not found', { field: 'route', reason: 'not_found' }));
});
app.use(errorHandler);

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => console.log(`Task tracker running on http://localhost:${PORT}`));
}
module.exports = app;