import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "_bundle_out");

// Soglia massima per singolo file (es. 350 KB) per evitare troncamenti
const MAX_BYTES_PER_FILE = 350 * 1024;

const INCLUDE_DIRS = ["src", "scripts"];
const INCLUDE_ROOT_FILES = [
  "package.json",
  "index.html",
  "vite.config.js",
  "vite.config.ts",
  "tsconfig.json",
  "vercel.json",
  "firestore.rules",
  "firestore.indexes.json",
];

const EXCLUDE_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".vercel",
  ".next",
  "_bundle_out",
]);

const TEXT_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".css",
  ".scss",
  ".html",
  ".json",
  ".md",
  ".mjs",
  ".cjs",
  ".rules",
  ".yml",
  ".yaml",
  ".svg",
]);

function isExcluded(relPath) {
  const parts = relPath.split(path.sep);
  return parts.some((p) => EXCLUDE_DIRS.has(p));
}

function collectFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full);
    if (isExcluded(rel)) continue;

    if (entry.isDirectory()) {
      collectFiles(full, acc);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (TEXT_EXTENSIONS.has(ext)) {
        acc.push(rel);
      }
    }
  }
  return acc;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Pulisci eventuali bundle precedenti
  for (const f of fs.readdirSync(OUT_DIR)) {
    if (f.startsWith("codice_parte_") || f === "indice_file.txt") {
      fs.unlinkSync(path.join(OUT_DIR, f));
    }
  }

  const files = [];
  for (const rf of INCLUDE_ROOT_FILES) {
    const full = path.join(ROOT, rf);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      files.push(rf);
    }
  }
  for (const d of INCLUDE_DIRS) {
    collectFiles(path.join(ROOT, d), files);
  }

  const uniqueFiles = Array.from(new Set(files)).sort((a, b) => a.localeCompare(b));

  // 1. Scrivi indice con dimensioni
  const indexLines = uniqueFiles.map((rel) => {
    const size = fs.statSync(path.join(ROOT, rel)).size;
    return `${rel} (${size} bytes)`;
  });
  fs.writeFileSync(path.join(OUT_DIR, "indice_file.txt"), indexLines.join("\n"), "utf8");

  // 2. Scrivi parti separate sotto MAX_BYTES_PER_FILE
  let partIndex = 1;
  let currentChunks = [];
  let currentBytes = 0;

  const flushPart = () => {
    if (currentChunks.length === 0) return;
    const filename = `codice_parte_${String(partIndex).padStart(2, "0")}.txt`;
    fs.writeFileSync(path.join(OUT_DIR, filename), currentChunks.join("\n"), "utf8");
    console.log(`Creato ${filename} (${currentBytes} bytes)`);
    partIndex++;
    currentChunks = [];
    currentBytes = 0;
  };

  for (const rel of uniqueFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const block = `=== ${rel} ===\n${content}\n\n`;
    const blockBytes = Buffer.byteLength(block, "utf8");

    if (currentBytes > 0 && currentBytes + blockBytes > MAX_BYTES_PER_FILE) {
      flushPart();
    }
    currentChunks.push(block);
    currentBytes += blockBytes;
  }
  flushPart();

  console.log(`Totale file inclusi: ${uniqueFiles.length}. Cartella output: _bundle_out/`);
}

main();