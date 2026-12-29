const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { defineConfig, devices } = require('@playwright/test');

// Asks the OS for an unused port. The config must be synchronous, so use a child process.
function findFreePort() {
  const script = "const s = require('net').createServer().listen(0, () => { console.log(s.address().port); s.close(); });";
  return execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }).trim();
}

// Workers load this file again and inherit these variables, so only the first load sets them.
if (!process.env.E2E_DB_FILE) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tasks-e2e-'));
  process.env.E2E_DB_FILE = path.join(dir, 'tasks.db');
  process.env.E2E_PORT = findFreePort();
  // Runs after the web server has stopped, so Windows no longer holds the file open.
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
}

const baseURL = `http://localhost:${process.env.E2E_PORT}`;

module.exports = defineConfig({
  testDir: './e2e',
  // Not *.spec.js or *.test.js, which Jest would also pick up.
  testMatch: '**/*.e2e.js',
  // All tests share one server and database, so they run one at a time.
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'e2e/playwright-report', open: 'never' }]],
  outputDir: 'e2e/test-results',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node server.js',
    url: `${baseURL}/health`,
    env: { PORT: process.env.E2E_PORT, DB_FILE: process.env.E2E_DB_FILE },
    // Never attach to a server that may be using the developer's tasks.db.
    reuseExistingServer: false,
  },
});
