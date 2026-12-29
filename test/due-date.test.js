const request = require('supertest');
const { createTempDb } = require('./helpers/tempDb');

let temp;

beforeAll(() => {
  temp = createTempDb();
});

afterAll(() => {
  temp?.cleanup();
});

async function createTask(body = {}) {
  const res = await request(temp.app).post('/tasks').send({ title: 'Task', ...body });
  expect(res.status).toBe(201);
  return res.body;
}

function patch(id, body) {
  return request(temp.app).patch(`/tasks/${id}`).send(body);
}

async function listedTask(id) {
  const res = await request(temp.app).get('/tasks');
  return res.body.find((task) => task.id === id);
}

test('POST with a due date returns it', async () => {
  const task = await createTask({ due_date: '2027-03-15' });

  expect(task.due_date).toBe('2027-03-15');
  expect(await listedTask(task.id)).toEqual(task);
});

test.each([
  ['omitted', {}],
  ['null', { due_date: null }],
])('POST with due_date %s returns null', async (name, body) => {
  const task = await createTask(body);

  expect(task.due_date).toBeNull();
});

test('PATCH sets a date, and null clears it', async () => {
  const task = await createTask();

  const set = await patch(task.id, { due_date: '2028-02-29' });
  expect(set.status).toBe(200);
  expect(set.body).toEqual({ ...task, due_date: '2028-02-29' });

  const cleared = await patch(task.id, { due_date: null });
  expect(cleared.status).toBe(200);
  expect(cleared.body).toEqual(task);
  expect(await listedTask(task.id)).toEqual(task);
});

describe.each([
  'tomorrow',
  '2027-02-30',
  '2027-02-29',
  '2027-13-01',
  '2027-1-1',
  '2027-01-01T00:00:00Z',
  '',
  20270101,
])('invalid due_date %j', (value) => {
  const error = {
    code: 'VALIDATION_ERROR',
    message: expect.any(String),
    details: { field: 'due_date', reason: 'invalid_date' },
  };

  test('POST returns 400 and creates nothing', async () => {
    const count = () => temp.db.prepare('SELECT COUNT(*) AS n FROM tasks').get().n;
    const before = count();

    const res = await request(temp.app).post('/tasks').send({ title: 'x', due_date: value });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error });
    expect(count()).toBe(before);
  });

  test('PATCH returns 400 and changes nothing', async () => {
    const task = await createTask({ due_date: '2027-03-15' });

    const res = await patch(task.id, { due_date: value });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error });
    expect(await listedTask(task.id)).toEqual(task);
  });
});
