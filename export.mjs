import fs from 'fs';
import path from 'path';

const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.vercel', 'assets']);
const EXTS = new Set(['.js', '.jsx', '.ts', '.tsx', '.css', '.json', '.mjs']);
const MAX_CHARS_PER_PART = 260_000; // ~260k caratteri per file, così resta leggibile senza tagli
const PREFIX = 'export_part_';

// Rimuove eventuali parti precedenti per non lasciare residui
for (const f of fs.readdirSync('.')) {
  if (f.startsWith(PREFIX) && f.endsWith('.txt')) {
    fs.unlinkSync(f);
  }
}

const files = [];

function collectFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full);
    } else {
      const ext = path.extname(entry.name);
      if (!EXTS.has(ext)) continue;
      if (entry.name === 'package-lock.json') continue;
      if (entry.name.startsWith(PREFIX) && entry.name.endsWith('.txt')) continue;
      files.push(full);
    }
  }
}

// 1. File chiave alla radice (se presenti)
for (const rootFile of ['package.json', 'firestore.rules', 'vite.config.js', 'tailwind.config.js']) {
  if (fs.existsSync(rootFile)) {
    files.push(rootFile);
  }
}

// 2. Tutto src/ (inclusi utils, firebase, components, ui)
if (fs.existsSync('src')) {
  collectFiles('src');
}

// Ordina in modo deterministico: prima utils/firebase/App, poi components
files.sort((a, b) => {
  const na = a.replace(/\\/g, '/');
  const nb = b.replace(/\\/g, '/');
  const rank = (p) => {
    if (p === 'package.json' || p === 'firestore.rules') return 0;
    if (p.startsWith('src/utils/') || p.startsWith('src/firebase/')) return 1;
    if (p === 'src/App.jsx' || p === 'src/main.jsx') return 2;
    if (p.includes('/ui/')) return 4;
    return 3;
  };
  const ra = rank(na);
  const rb = rank(nb);
  if (ra !== rb) return ra - rb;
  return na.localeCompare(nb);
});

let partIndex = 1;
let currentOut = '';
let totalChars = 0;
let writtenFiles = 0;

function flushPart() {
  if (!currentOut) return;
  const filename = `${PREFIX}${String(partIndex).padStart(2, '0')}.txt`;
  fs.writeFileSync(filename, currentOut, 'utf8');
  console.log(`Creato ${filename} (${currentOut.length} caratteri)`);
  totalChars += currentOut.length;
  writtenFiles++;
  partIndex++;
  currentOut = '';
}

for (const full of files) {
  const rel = full.replace(/\\/g, '/');
  const content = fs.readFileSync(full, 'utf8');
  const block = `\n=== ${rel} ===\n${content}\n`;

  if (currentOut.length > 0 && currentOut.length + block.length > MAX_CHARS_PER_PART) {
    flushPart();
  }

  // Se un singolo file è più grande del limite, lo scrive comunque in una parte dedicata
  currentOut += block;
  if (currentOut.length > MAX_CHARS_PER_PART) {
    flushPart();
  }
}

flushPart();
console.log(`Fatto! File inclusi: ${files.length}, Parti generate: ${writtenFiles}, Totale: ${totalChars} caratteri`);