// Test titles match the scenarios in tests/features/tasks.feature.
const Database = require('better-sqlite3');
const { test, expect } = require('@playwright/test');

// A second connection to the server's temp database, for setup the UI cannot do.
let db;

test.beforeAll(() => {
  db = new Database(process.env.E2E_DB_FILE, { fileMustExist: true });
});

test.afterAll(() => {
  db?.close();
});

test.beforeEach(() => {
  db.exec('DELETE FROM tasks');
});

function seedTask(title, { done = false } = {}) {
  db.prepare('INSERT INTO tasks (title, done) VALUES (?, ?)').run(title, done ? 1 : 0);
}

const searchBox = (page) => page.getByRole('searchbox', { name: 'Search tasks' });
const titleBox = (page) => page.getByRole('textbox', { name: 'New task' });
const taskRow = (page, title) => page.getByRole('listitem').filter({ hasText: title });
const taskTitle = (page, title) => taskRow(page, title).getByText(title, { exact: true });

async function addTask(page, title) {
  await titleBox(page).fill(title);
  await page.getByRole('button', { name: 'Add' }).click();
}

// Done tasks are shown struck through; the UI has no other marker.
async function expectDone(page, title, done) {
  await expect(taskTitle(page, title)).toHaveCSS('text-decoration-line', done ? 'line-through' : 'none');
}

test('Load homepage shows the Task Tracker heading', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Task Tracker' })).toBeVisible();
});

test('Add a task with a title; it appears in the list', async ({ page }) => {
  await page.goto('/');

  await addTask(page, 'Buy milk');

  await expect(taskRow(page, 'Buy milk')).toBeVisible();
  await expect(titleBox(page)).toHaveValue('');
});

test('Add with a blank title shows "Title is required" and sends no request', async ({ page }) => {
  const posted = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') posted.push(request.postDataJSON());
  });
  await page.goto('/');

  await addTask(page, '   ');
  await expect(page.getByText('Title is required')).toBeVisible();

  // A valid add afterwards must be the only POST seen, so the blank one sent nothing.
  await addTask(page, 'Buy milk');
  await expect(taskRow(page, 'Buy milk')).toBeVisible();
  expect(posted).toEqual([{ title: 'Buy milk' }]);
});

test('Toggle marks a task done, and the state survives a page reload', async ({ page }) => {
  seedTask('Buy milk');
  await page.goto('/');
  await expectDone(page, 'Buy milk', false);

  await taskRow(page, 'Buy milk').getByRole('button', { name: 'Toggle' }).click();
  await expectDone(page, 'Buy milk', true);

  await page.reload();
  await expectDone(page, 'Buy milk', true);
});

test('Toggle again marks it not done', async ({ page }) => {
  seedTask('Buy milk', { done: true });
  await page.goto('/');
  await expectDone(page, 'Buy milk', true);

  await taskRow(page, 'Buy milk').getByRole('button', { name: 'Toggle' }).click();
  await expectDone(page, 'Buy milk', false);

  await page.reload();
  await expectDone(page, 'Buy milk', false);
});

test('Delete removes the task from the list', async ({ page }) => {
  seedTask('Buy milk');
  seedTask('Walk the dog');
  await page.goto('/');

  await taskRow(page, 'Buy milk').getByRole('button', { name: 'Delete' }).click();

  await expect(taskRow(page, 'Buy milk')).toHaveCount(0);
  await expect(taskRow(page, 'Walk the dog')).toBeVisible();
  await page.reload();
  await expect(taskRow(page, 'Walk the dog')).toBeVisible();
  await expect(taskRow(page, 'Buy milk')).toHaveCount(0);
});

test('Search by title shows only matching tasks (q)', async ({ page }) => {
  seedTask('Buy milk');
  seedTask('Walk the dog');
  await page.goto('/');
  await expect(page.getByRole('listitem')).toHaveCount(2);

  // The surrounding spaces must not be sent.
  const searched = page.waitForRequest((request) => new URL(request.url()).searchParams.get('q') === 'milk');
  await searchBox(page).fill('  milk  ');
  await searched;
  await expect(taskRow(page, 'Walk the dog')).toHaveCount(0);
  await expect(taskRow(page, 'Buy milk')).toBeVisible();

  // An empty search means no filter.
  const cleared = page.waitForRequest((request) => new URL(request.url()).search === '');
  await searchBox(page).fill('   ');
  await searchBox(page).press('Enter');
  await cleared;
  await expect(page.getByRole('listitem')).toHaveCount(2);
});

test('Filter by status shows only done or only not-done tasks (done=true / done=false)', async ({ page }) => {
  seedTask('Buy milk', { done: true });
  seedTask('Walk the dog');
  await page.goto('/');
  await expect(page.getByRole('listitem')).toHaveCount(2);
  const status = page.getByRole('combobox', { name: 'Filter by status' });

  for (const [label, done, shown, hidden] of [
    ['Done', 'true', 'Buy milk', 'Walk the dog'],
    ['Not done', 'false', 'Walk the dog', 'Buy milk'],
  ]) {
    const filtered = page.waitForRequest((request) => new URL(request.url()).searchParams.get('done') === done);
    await status.selectOption({ label });
    await filtered;
    await expect(taskRow(page, hidden)).toHaveCount(0);
    await expect(taskRow(page, shown)).toBeVisible();
  }

  await status.selectOption({ label: 'All' });
  await expect(page.getByRole('listitem')).toHaveCount(2);
});

test('Empty state shows "No tasks to show." when nothing matches', async ({ page }) => {
  const empty = page.getByText('No tasks to show.');
  await page.goto('/');
  await expect(empty).toBeVisible();

  await addTask(page, 'Buy milk');
  await expect(taskRow(page, 'Buy milk')).toBeVisible();
  await expect(empty).toBeHidden();

  await searchBox(page).fill('nothing like this');
  await expect(empty).toBeVisible();
  await searchBox(page).fill('');
  await expect(taskRow(page, 'Buy milk')).toBeVisible();

  await taskRow(page, 'Buy milk').getByRole('button', { name: 'Delete' }).click();
  await expect(empty).toBeVisible();
});

test("Error banner shows the server's message when the list cannot load, and Retry loads it again", async ({ page }) => {
  seedTask('Buy milk');
  const banner = page.getByRole('alert').filter({ hasText: 'Database error' });

  // Hiding the table makes the real server answer 500 "Database error".
  db.exec('ALTER TABLE tasks RENAME TO tasks_hidden');
  try {
    await page.goto('/');
    await expect(banner).toBeVisible();
  } finally {
    // Later tests need the table back even if this one fails.
    db.exec('ALTER TABLE tasks_hidden RENAME TO tasks');
  }

  await page.getByRole('button', { name: 'Retry' }).click();

  await expect(taskRow(page, 'Buy milk')).toBeVisible();
  await expect(banner).toBeHidden();
});

test('Due dates: a task created with a due date shows it, and the state is unchanged if you add the date', async ({ page }) => {
  await page.goto('/');
  const dueBox = page.getByLabel('Due date', { exact: true });

  await dueBox.fill('2027-04-15');
  await addTask(page, 'File taxes');

  await expect(taskRow(page, 'File taxes').getByText('Due: 2027-04-15')).toBeVisible();
  await expectDone(page, 'File taxes', false);
  await expect(dueBox).toHaveValue('');

  // The date is optional, and must not carry over to the next task.
  await addTask(page, 'Buy milk');
  await expect(taskRow(page, 'Buy milk')).toBeVisible();
  await expect(taskRow(page, 'Buy milk').getByText('Due:')).toHaveCount(0);

  await page.reload();
  await expect(taskRow(page, 'File taxes').getByText('Due: 2027-04-15')).toBeVisible();
});
