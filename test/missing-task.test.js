const request = require('supertest');
const { createTempDb } = require('./helpers/tempDb');

const MISSING_ID = 999999;

let temp;

beforeAll(() => {
  temp = createTempDb();
});

afterAll(() => {
  temp?.cleanup();
});

function expectTaskNotFound(res) {
  expect(res.status).toBe(404);
  expect(res.body).toEqual({
    error: {
      code: 'NOT_FOUND',
      message: expect.any(String),
      details: { field: 'id', reason: 'not_found' },
    },
  });
}

async function createTask(title) {
  const res = await request(temp.app).post('/tasks').send({ title });
  expect(res.status).toBe(201);
  return res.body;
}

test('PATCH a missing id returns 404 NOT_FOUND', async () => {
  const res = await request(temp.app).patch(`/tasks/${MISSING_ID}`).send({ done: true });

  expectTaskNotFound(res);
});

test('DELETE a missing id returns 404 NOT_FOUND', async () => {
  const res = await request(temp.app).delete(`/tasks/${MISSING_ID}`);

  expectTaskNotFound(res);
});

test('DELETE an existing id returns 204 and removes the task', async () => {
  const task = await createTask('Delete me');

  const res = await request(temp.app).delete(`/tasks/${task.id}`);

  expect(res.status).toBe(204);
  expect(res.text).toBe('');
  const list = await request(temp.app).get('/tasks');
  expect(list.status).toBe(200);
  expect(list.body.map((t) => t.id)).not.toContain(task.id);
});

test('PATCH an existing id returns 200 and sets done', async () => {
  const task = await createTask('Mark me');
  expect(task.done).toBe(0);

  const first = await request(temp.app).patch(`/tasks/${task.id}`).send({ done: true });
  expect(first.status).toBe(200);
  expect(first.body.done).toBe(1);

  const second = await request(temp.app).patch(`/tasks/${task.id}`).send({ done: false });
  expect(second.status).toBe(200);
  expect(second.body.done).toBe(0);
});
