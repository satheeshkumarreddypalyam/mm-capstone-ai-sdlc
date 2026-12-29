const express = require('express');
const path = require('path');
const db = require('./db');
const { ApiError, errorHandler } = require('./middleware/errorHandler');
const { validateCreateTask, validateTaskId } = require('./middleware/validate');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/tasks', (req, res) => {
  res.json(db.prepare('SELECT * FROM tasks ORDER BY id DESC').all());
});

app.post('/tasks', (req, res) => {
  const { title } = validateCreateTask(req.body);
  const info = db.prepare('INSERT INTO tasks (title) VALUES (?)').run(title);
  res.status(201).json(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid));
});

function taskNotFound() {
  return new ApiError(404, 'NOT_FOUND', 'Task not found', { field: 'id', reason: 'not_found' });
}

app.patch('/tasks/:id', (req, res) => {
  const id = validateTaskId(req.params.id);
  const info = db.prepare('UPDATE tasks SET done = 1 - done WHERE id = ?').run(id);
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