import fs from 'fs';
import path from 'path';

const IGNORE = ['ui', 'assets', 'node_modules'];
const EXTS = ['.js', '.jsx', '.ts', '.tsx', '.css', '.json'];

let out = '';

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE.includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (EXTS.includes(path.extname(entry.name))) {
      out += `\n=== ${full.replace(/\\/g, '/')} ===\n`;
      out += fs.readFileSync(full, 'utf8') + '\n';
    }
  }
}

walk('src');
fs.writeFileSync('codice_progetto.txt', out, 'utf8');
console.log('Fatto! Dimensione:', out.length, 'caratteri');