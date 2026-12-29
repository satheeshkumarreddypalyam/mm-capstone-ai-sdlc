const request = require('supertest');
const { createTempDb } = require('./helpers/tempDb');

let temp;
let log;

beforeEach(() => {
  temp = createTempDb();
  log = jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  temp?.cleanup();
});

test('GET /health returns 200 when the database is up', async () => {
  const res = await request(temp.app).get('/health');

  expect(res.status).toBe(200);
  expect(res.body).toStrictEqual({ status: 'ok', db: 'up' });
});

function expectDegraded(res) {
  expect(res.status).toBe(503);
  expect(res.body).toStrictEqual({ status: 'degraded', db: 'down' });
  expect(res.body).not.toHaveProperty('error');
}

test('GET /health returns 503 when the health query throws', async () => {
  // The app uses this same db object, so only the health query is made to fail.
  const prepare = temp.db.prepare.bind(temp.db);
  const stub = jest.spyOn(temp.db, 'prepare').mockImplementation((sql) => {
    if (sql === 'SELECT 1') throw new Error('simulated database failure');
    return prepare(sql);
  });

  const res = await request(temp.app).get('/health');

  expect(stub).toHaveBeenCalledWith('SELECT 1');
  expectDegraded(res);
});

test('GET /health returns 503 when the database connection is closed', async () => {
  temp.db.close();

  expectDegraded(await request(temp.app).get('/health'));
});

test('logs one line per request with method, path, status and duration_ms', async () => {
  await request(temp.app).get('/tasks?q=secret-query');
  await request(temp.app).post('/tasks').send({ title: 'secret-title' });
  await request(temp.app).get('/missing?token=secret-token');
  await request(temp.app).post('/tasks').set('Content-Type', 'application/json').send('{"secret-broken');

  const lines = log.mock.calls.map((args) => args.join(' '));
  const parsed = lines.map((line) => line.split(' '));

  expect(parsed.map((parts) => parts.slice(0, 3))).toEqual([
    ['GET', '/tasks', '200'],
    ['POST', '/tasks', '201'],
    ['GET', '/missing', '404'],
    ['POST', '/tasks', '400'],
  ]);
  for (const parts of parsed) {
    expect(parts).toHaveLength(4);
    expect(parts[3]).toMatch(/^\d+(\.\d+)?$/);
  }
  expect(lines.join('\n')).not.toContain('secret');
});
