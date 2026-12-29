const request = require('supertest');
const { createTempDb } = require('./helpers/tempDb');

let temp;

beforeAll(() => {
  temp = createTempDb();
});

afterAll(() => {
  temp?.cleanup();
});

// Asserts the status, the values and that the envelope has no missing or extra keys.
function expectError(res, status, code, field, reason) {
  expect(res.status).toBe(status);
  expect(Object.keys(res.body)).toEqual(['error']);
  expect(Object.keys(res.body.error).sort()).toEqual(['code', 'details', 'message']);
  expect(Object.keys(res.body.error.details).sort()).toEqual(['field', 'reason']);
  expect(res.body.error.code).toBe(code);
  expect(res.body.error.message).toEqual(expect.any(String));
  expect(res.body.error.details).toEqual({ field, reason });
}

test('POST /tasks with an empty object returns 400 title required', async () => {
  const res = await request(temp.app).post('/tasks').send({});

  expectError(res, 400, 'VALIDATION_ERROR', 'title', 'required');
});

test('POST /tasks with a blank title returns 400 title required', async () => {
  const res = await request(temp.app).post('/tasks').send({ title: '   ' });

  expectError(res, 400, 'VALIDATION_ERROR', 'title', 'required');
});

test('POST /tasks with an unknown field returns 400 not_allowed', async () => {
  const res = await request(temp.app).post('/tasks').send({ title: 'x', foo: 1 });

  expectError(res, 400, 'VALIDATION_ERROR', 'foo', 'not_allowed');
});

test('POST /tasks with malformed JSON returns 400 invalid_json', async () => {
  const res = await request(temp.app)
    .post('/tasks')
    .set('Content-Type', 'application/json')
    .send('{"title":');

  expectError(res, 400, 'VALIDATION_ERROR', 'body', 'invalid_json');
  expect(res.body.error.message).toBe('Invalid JSON body');
});

test('GET on an unknown route returns 404 NOT_FOUND', async () => {
  const res = await request(temp.app).get('/no-such-route');

  expectError(res, 404, 'NOT_FOUND', 'route', 'not_found');
});

test('PATCH /tasks/abc returns 400 must_be_integer', async () => {
  const res = await request(temp.app).patch('/tasks/abc');

  expectError(res, 400, 'VALIDATION_ERROR', 'id', 'must_be_integer');
});

test('POST /tasks stores the trimmed title', async () => {
  const res = await request(temp.app).post('/tasks').send({ title: '  Pay bills  ' });

  expect(res.status).toBe(201);
  expect(res.body.title).toBe('Pay bills');
  const row = temp.db.prepare('SELECT title FROM tasks WHERE id = ?').get(res.body.id);
  expect(row.title).toBe('Pay bills');
});

test('POST /tasks with a non-string title returns 400 must_be_string', async () => {
  const res = await request(temp.app).post('/tasks').send({ title: 5 });

  expectError(res, 400, 'VALIDATION_ERROR', 'title', 'must_be_string');
});

test('POST /tasks with an oversized body returns 413 too_large', async () => {
  const res = await request(temp.app)
    .post('/tasks')
    .send({ title: 'x'.repeat(200 * 1024) });

  expectError(res, 413, 'VALIDATION_ERROR', 'body', 'too_large');
});

test('PATCH with malformed percent-encoding returns 400 invalid_encoding', async () => {
  const res = await request(temp.app).patch('/tasks/%E0%A4%A');

  expectError(res, 400, 'VALIDATION_ERROR', 'id', 'invalid_encoding');
});

test('other client errors keep their 4xx status', async () => {
  const res = await request(temp.app)
    .post('/tasks')
    .set('Content-Type', 'application/json; charset=latin1')
    .send('{"title":"x"}');

  expectError(res, 415, 'VALIDATION_ERROR', 'body', 'invalid_request');
});

test('a database failure returns 500 DB_ERROR and is logged', async () => {
  // Uses its own database so dropping the table cannot affect other tests.
  const broken = createTempDb();
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    broken.db.exec('DROP TABLE tasks');

    const res = await request(broken.app).get('/tasks');

    expectError(res, 500, 'DB_ERROR', 'db', 'query_failed');
    expect(log).toHaveBeenCalledWith('GET /tasks: no such table: tasks');
  } finally {
    log.mockRestore();
    broken.cleanup();
  }
});

test('a 4xx error from outside the body parser returns field request', () => {
  // No current route raises one, so call the middleware directly.
  const { errorHandler } = require('../middleware/errorHandler');
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

  errorHandler(Object.assign(new Error('nope'), { status: 409 }), {}, res, jest.fn());

  expect(res.status).toHaveBeenCalledWith(409);
  expect(res.json).toHaveBeenCalledWith({
    error: {
      code: 'VALIDATION_ERROR',
      message: 'Invalid request',
      details: { field: 'request', reason: 'invalid_request' },
    },
  });
});
