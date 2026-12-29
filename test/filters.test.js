const request = require('supertest');
const { createTempDb } = require('./helpers/tempDb');

// Oldest first; the API lists them in reverse.
const SEED = [
  { title: 'Pay bills', done: true },
  { title: 'BILLBOARD', done: false },
  { title: 'Walk dog', done: true },
  { title: '100% sure', done: false },
  { title: 'snake_case', done: false },
  { title: 'back\\slash', done: false },
];
const NEWEST_FIRST = SEED.map((task) => task.title).reverse();

let temp;

beforeAll(async () => {
  temp = createTempDb();
  for (const { title, done } of SEED) {
    const created = await request(temp.app).post('/tasks').send({ title });
    expect(created.status).toBe(201);
    if (done) {
      const patched = await request(temp.app).patch(`/tasks/${created.body.id}`).send({ done: true });
      expect(patched.status).toBe(200);
    }
  }
});

afterAll(() => {
  temp?.cleanup();
});

async function titles(query) {
  const res = await request(temp.app).get('/tasks').query(query);
  expect(res.status).toBe(200);
  return res.body.map((task) => task.title);
}

test('no filters returns all tasks, newest first', async () => {
  expect(await titles({})).toEqual(NEWEST_FIRST);
});

test.each([
  ['true', ['Walk dog', 'Pay bills']],
  ['false', ['back\\slash', 'snake_case', '100% sure', 'BILLBOARD']],
])('done=%s returns only matching tasks', async (done, expected) => {
  expect(await titles({ done })).toEqual(expected);
});

test.each([
  ['maybe', 'done=maybe'],
  ['empty', 'done='],
  ['uppercase', 'done=TRUE'],
  ['numeric', 'done=1'],
  ['repeated', 'done=true&done=false'],
])('%s done returns 400', async (name, query) => {
  const res = await request(temp.app).get(`/tasks?${query}`);

  expect(res.status).toBe(400);
  expect(res.body).toEqual({
    error: {
      code: 'VALIDATION_ERROR',
      message: expect.any(String),
      details: { field: 'done', reason: 'must_be_true_or_false' },
    },
  });
});

test.each([
  ['bill', ['BILLBOARD', 'Pay bills']],
  ['  BiLl  ', ['BILLBOARD', 'Pay bills']],
  ['%', ['100% sure']],
  ['_', ['snake_case']],
  ['\\', ['back\\slash']],
  ['nothing like this', []],
  ["' OR 1=1 --", []],
])('q=%j matches the title literally', async (q, expected) => {
  expect(await titles({ q })).toEqual(expected);
});

test.each(['', '   '])('blank q=%j is ignored', async (q) => {
  expect(await titles({ q })).toEqual(NEWEST_FIRST);
});

test('repeated q returns 400', async () => {
  const res = await request(temp.app).get('/tasks?q=a&q=b');

  expect(res.status).toBe(400);
  expect(res.body.error.details).toEqual({ field: 'q', reason: 'must_be_string' });
});

test.each([
  ['true', ['Pay bills']],
  ['false', ['BILLBOARD']],
])('done=%s and q=bill combine with AND', async (done, expected) => {
  expect(await titles({ done, q: 'bill' })).toEqual(expected);
});
