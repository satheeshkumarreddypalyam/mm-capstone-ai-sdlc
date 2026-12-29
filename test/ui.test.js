const request = require('supertest');
const { createTempDb } = require('./helpers/tempDb');

let temp;

beforeAll(() => {
  temp = createTempDb();
});

afterAll(() => {
  temp?.cleanup();
});

test('GET / serves the Task Tracker page as HTML', async () => {
  const res = await request(temp.app).get('/');

  expect(res.status).toBe(200);
  expect(res.headers['content-type']).toMatch(/text\/html/);
  expect(res.text).toContain('Task Tracker');
});

test('GET /index.html returns 200', async () => {
  const res = await request(temp.app).get('/index.html');

  expect(res.status).toBe(200);
});
