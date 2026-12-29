// Stages the runtime files and zips them into dist/task-tracker-<version>.zip.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const { name, version } = require(path.join(root, 'package.json'));

const FILES = ['server.js', 'db.js', 'middleware', 'public', 'package.json', 'package-lock.json', 'README.md'];
// Skipped even when found inside a copied folder.
const EXCLUDED_NAMES = new Set(['node_modules', 'tests', 'e2e', 'tasks.db', '.codemie', '.git', 'docs']);

const distDir = path.join(root, 'dist');
const stagingDir = path.join(distDir, 'staging');
const folderName = `task-tracker-${version}`;
const packageDir = path.join(stagingDir, folderName);
const zipPath = path.join(distDir, `${folderName}.zip`);

function isIncluded(source) {
  const base = path.basename(source);
  return !EXCLUDED_NAMES.has(base) && !base.endsWith('.bak');
}

function createZip() {
  if (process.platform === 'win32') {
    // Windows' own bsdtar, not a GNU tar on PATH. -a picks zip from the extension, and
    // entries get forward slashes, so the zip also extracts correctly on Linux and macOS.
    const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe');
    execFileSync(tar, ['-a', '-c', '-f', zipPath, '-C', stagingDir, folderName], { stdio: 'inherit' });
  } else {
    execFileSync('zip', ['-r', '-q', zipPath, folderName], { cwd: stagingDir, stdio: 'inherit' });
  }
}

console.log(`Building ${name} ${version}`);

// An old zip must go first, because zip would add to it.
fs.rmSync(stagingDir, { recursive: true, force: true });
fs.rmSync(zipPath, { force: true });

try {
  fs.mkdirSync(packageDir, { recursive: true });
  for (const file of FILES) {
    fs.cpSync(path.join(root, file), path.join(packageDir, file), { recursive: true, filter: isIncluded });
  }
  createZip();
} finally {
  fs.rmSync(stagingDir, { recursive: true, force: true });
}

console.log(`Created ${zipPath} (${fs.statSync(zipPath).size} bytes)`);
