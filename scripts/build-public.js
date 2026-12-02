'use strict';

const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.join(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const files = ['index.html', 'script.js', 'styles.css', 'logo.png', 'login.jpg'];

fs.rmSync(publicDir, { recursive: true, force: true });
fs.mkdirSync(publicDir, { recursive: true });

for (const file of files) {
  fs.copyFileSync(path.join(rootDir, file), path.join(publicDir, file));
}

console.log(`[build] Copied ${files.length} frontend files into public/.`);
