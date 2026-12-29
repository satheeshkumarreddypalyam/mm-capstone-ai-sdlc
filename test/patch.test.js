const request = require('supertest');
const { createTempDb } = require('./helpers/tempDb');

const MISSING_ID = 999999;

let temp;
let task;

beforeAll(() => {
  temp = createTempDb();
});

afterAll(() => {
  temp?.cleanup();
});

// A fresh task per test, so no test depends on another's changes.
beforeEach(async () => {
  const res = await request(temp.app).post('/tasks').send({ title: 'Original' });
  expect(res.status).toBe(201);
  task = res.body;
});

function patch(body, id = task.id) {
  return request(temp.app).patch(`/tasks/${id}`).send(body);
}

function storedTask() {
  return temp.db.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id);
}

function expectValidationError(res, field, reason) {
  expect(res.status).toBe(400);
  expect(res.body).toEqual({
    error: {
      code: 'VALIDATION_ERROR',
      message: expect.any(String),
      details: { field, reason },
    },
  });
  expect(storedTask()).toEqual(task);
}

test('{done:true} sets done, and repeating it keeps it set', async () => {
  for (let i = 0; i < 2; i += 1) {
    const res = await patch({ done: true });

    expect(res.status).toBe(200);
    expect(res.body.done).toBe(1);
    expect(storedTask().done).toBe(1);
  }
});

test('{done:false} clears done', async () => {
  await patch({ done: true });

  const res = await patch({ done: false });

  expect(res.status).toBe(200);
  expect(res.body.done).toBe(0);
  expect(storedTask().done).toBe(0);
});

test('{title} is stored trimmed and leaves done unchanged', async () => {
  await patch({ done: true });

  const res = await patch({ title: '  New  ' });

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ...task, title: 'New', done: 1 });
  expect(storedTask()).toEqual(res.body);
});

test('{done, title} updates both', async () => {
  const res = await patch({ done: true, title: 'Both' });

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ...task, title: 'Both', done: 1 });
});

test.each([
  ['an empty object', {}, '_', 'empty_body'],
  ['an unknown field', { foo: 1 }, 'foo', 'not_allowed'],
  ['a valid field beside an unknown one', { done: true, foo: 1 }, 'foo', 'not_allowed'],
  ['a string done', { done: 'yes' }, 'done', 'must_be_boolean'],
  ['a numeric done', { done: 1 }, 'done', 'must_be_boolean'],
  ['a null done', { done: null }, 'done', 'must_be_boolean'],
  ['a blank title', { title: '   ' }, 'title', 'required'],
  ['a non-string title', { title: 5 }, 'title', 'must_be_string'],
  ['a valid done beside a blank title', { done: true, title: ' ' }, 'title', 'required'],
  ['a valid done beside an invalid due_date', { done: true, due_date: 'tomorrow' }, 'due_date', 'invalid_date'],
  ['an array', [], 'body', 'must_be_object'],
])('%s returns 400 and changes nothing', async (name, body, field, reason) => {
  const res = await patch(body);

  expectValidationError(res, field, reason);
});

test('a request with no body returns 400 empty_body', async () => {
  const res = await request(temp.app).patch(`/tasks/${task.id}`);

  expectValidationError(res, '_', 'empty_body');
});

test('a missing id returns 404 NOT_FOUND', async () => {
  const res = await patch({ done: true }, MISSING_ID);

  expect(res.status).toBe(404);
  expect(res.body.error.details).toEqual({ field: 'id', reason: 'not_found' });
});
