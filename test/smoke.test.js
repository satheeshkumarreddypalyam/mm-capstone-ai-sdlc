const request = require('supertest');
const { createTempDb } = require('./helpers/tempDb');

let temp;

beforeAll(() => {
  temp = createTempDb();
});

afterAll(() => {
  temp?.cleanup();
});

test('GET /tasks returns 200 and a JSON array', async () => {
  const res = await request(temp.app).get('/tasks');

  expect(res.status).toBe(200);
  expect(res.headers['content-type']).toMatch(/application\/json/);
  expect(Array.isArray(res.body)).toBe(true);
});
