import { getTransactionDate } from "./financeUtils";

/**
 * Normalizza una descrizione per il confronto anti-duplicati:
 * minuscolo, senza accenti, senza punteggiatura e spazi multipli.
 */
export function normalizeDescription(text) {
  if (!text) return "";
  return String(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toDateObj(val) {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val?.seconds === "number") return new Date(val.seconds * 1000);
  if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
    const [y, m, d] = val.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isSameCalendarDay(dateA, dateB) {
  const a = toDateObj(dateA);
  const b = toDateObj(dateB);
  if (!a || !b) return false;
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isSameAmount(amountA, amountB) {
  const a = Number(amountA);
  const b = Number(amountB);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) < 0.01;
}

function levenshteinDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

/**
 * Confronta due descrizioni:
 * - uguali dopo normalizzazione
 * - una contiene l'altra (es. "Esselunga" vs "Esselunga Bologna")
 * - alta sovrapposizione di parole significative
 * - distanza di Levenshtein ridotta (es. refusi o plurali)
 */
export function areDescriptionsSimilar(descA, descB) {
  const a = normalizeDescription(descA);
  const b = normalizeDescription(descB);
  if (!a || !b) return false;
  if (a === b) return true;

  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length >= 3 && longer.includes(shorter)) {
    return true;
  }

  const tokensA = new Set(a.split(" ").filter((w) => w.length >= 3));
  const tokensB = new Set(b.split(" ").filter((w) => w.length >= 3));
  if (tokensA.size > 0 && tokensB.size > 0) {
    let common = 0;
    for (const w of tokensA) {
      if (tokensB.has(w)) common++;
    }
    const minSize = Math.min(tokensA.size, tokensB.size);
    if (common / minSize >= 0.6) return true;
  }

  const maxLen = Math.max(a.length, b.length);
  if (maxLen >= 4) {
    const dist = levenshteinDistance(a, b);
    const similarity = 1 - dist / maxLen;
    if (similarity >= 0.72) return true;
  }

  return false;
}

/**
 * Cerca possibili duplicati (stessa data, stesso importo, descrizione simile).
 * Riutilizzabile sia nell'inserimento singolo (AddTransaction) sia nell'import in blocco (Step 6).
 */
export function findPossibleDuplicates(candidate, existingTransactions = [], options = {}) {
  const { excludeId = null } = options;
  if (!candidate || !Array.isArray(existingTransactions)) return [];

  return existingTransactions.filter((existing) => {
    if (!existing) return false;
    if (excludeId && existing.id === excludeId) return false;

    const existingDate = getTransactionDate(existing);
    if (!isSameCalendarDay(candidate.date, existingDate)) return false;
    if (!isSameAmount(candidate.amount, existing.amount)) return false;
    if (!areDescriptionsSimilar(candidate.label, existing.label)) return false;

    return true;
  });
}

export function findPossibleDuplicate(candidate, existingTransactions = [], options = {}) {
  const matches = findPossibleDuplicates(candidate, existingTransactions, options);
  return matches.length > 0 ? matches[0] : null;
}