import {
  collection,
  getDocs,
  doc,
  getDoc,
  writeBatch,
  Timestamp,
} from "firebase/firestore";
import { db } from "../firebase/config";
import { userQuery, userConfigDoc, userCheckinDocId } from "./userScope";
import {
  getTransactionDate,
  getTransactionTipo,
  getContaNelBudget,
} from "./financeUtils";

const COLLECTIONS_TO_BACKUP = [
  "transactions",
  "subscriptions",
  "pacs",
  "checkins",
  "vacations",
  "planned_trips",
  "goals",
  "palestra_allenamenti",
];

const SETTINGS_DOCS_TO_BACKUP = [
  "shared",
  "app_params",
  "piano",
  "budget_mensile",
  "parita_foglio",
  "palestra_scheda",
  "brand",
];

/**
 * Converte ricorsivamente i Timestamp Firestore in oggetti serializzabili
 * così da poterli ripristinare fedelmente in fase di Importa JSON.
 */
function serializeValue(val) {
  if (val === null || val === undefined) return val;
  if (typeof val?.toDate === "function") {
    return { __firestoreTimestamp: val.toDate().toISOString() };
  }
  if (val instanceof Date) {
    return { __firestoreTimestamp: val.toISOString() };
  }
  if (Array.isArray(val)) {
    return val.map(serializeValue);
  }
  if (typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeValue(v);
    }
    return out;
  }
  return val;
}

/**
 * Ripristina ricorsivamente i Timestamp Firestore dal JSON esportato.
 */
function deserializeValue(val) {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) {
    return val.map(deserializeValue);
  }
  if (typeof val === "object") {
    if (typeof val.__firestoreTimestamp === "string") {
      const d = new Date(val.__firestoreTimestamp);
      return Number.isNaN(d.getTime()) ? val.__firestoreTimestamp : Timestamp.fromDate(d);
    }
    if (
      typeof val.seconds === "number" &&
      typeof val.nanoseconds === "number" &&
      Object.keys(val).length === 2
    ) {
      return new Timestamp(val.seconds, val.nanoseconds);
    }
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = deserializeValue(v);
    }
    return out;
  }
  return val;
}

function triggerDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(val) {
  const s = String(val ?? "").replace(/\r?\n/g, " ");
  if (s.includes(";") || s.includes('"')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Genera il CSV dei movimenti (separatore ; e BOM UTF-8 per Excel italiano).
 */
export function buildTransactionsCsv(transactions = []) {
  const headers = [
    "data",
    "descrizione",
    "importo",
    "tipo",
    "categoria",
    "conto",
    "conta_nel_budget",
    "busta",
    "rimborsa_movimento",
    "nota",
    "creato_da",
  ];

  const rows = transactions.map((t) => {
    const d = getTransactionDate(t);
    const dateStr =
      !Number.isNaN(d.getTime()) && d.getTime() > 0
        ? d.toLocaleDateString("it-IT")
        : "";
    const tipo = getTransactionTipo(t);
    const amt = Number(t.amount || 0);
    const signed = tipo === "uscita" ? -Math.abs(amt) : Math.abs(amt);
    const amountStr = signed.toFixed(2).replace(".", ",");
    const inBudget = getContaNelBudget(t) ? "si" : "no";

    return [
      dateStr,
      t.label || "",
      amountStr,
      tipo,
      t.category || "",
      t.conto || "Altro",
      inBudget,
      t.busta || "",
      t.rimborsa_movimento || "",
      t.nota || "",
      t.creato_da || "Gioele",
    ]
      .map(escapeCsvCell)
      .join(";");
  });

  return "\uFEFF" + [headers.join(";"), ...rows].join("\n");
}

/**
 * Legge tutto il database da Firestore, scarica il JSON completo
 * (inclusi riferimenti link degli allegati) e il CSV dei movimenti.
 */
export async function exportAllDataAndDownload(author = "Utente", uid = null) {
  const backup = {
    app: "Basecamp",
    backupVersion: 1,
    exportedAt: new Date().toISOString(),
    exportedBy: author,
    collections: {},
    settings: {},
  };

  let rawTransactions = [];

  for (const colName of COLLECTIONS_TO_BACKUP) {
    const snap = await getDocs(uid ? userQuery(db, colName, uid) : collection(db, colName));
    const docs = snap.docs.map((d) => ({
      id: d.id,
      ...serializeValue(d.data()),
    }));
    backup.collections[colName] = docs;
    if (colName === "transactions") {
      rawTransactions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }
  }

  for (const docId of SETTINGS_DOCS_TO_BACKUP) {
    const snap = await getDoc(uid ? userConfigDoc(db, "settings", uid, docId) : doc(db, "settings", docId));
    if (snap.exists()) {
      backup.settings[docId] = serializeValue(snap.data());
    }
  }

  const today = new Date().toISOString().split("T")[0];
  const jsonStr = JSON.stringify(backup, null, 2);
  const csvStr = buildTransactionsCsv(rawTransactions);

  triggerDownload(jsonStr, `mywealth_backup_${today}.json`, "application/json;charset=utf-8");
  setTimeout(() => {
    triggerDownload(csvStr, `mywealth_movimenti_${today}.csv`, "text/csv;charset=utf-8");
  }, 350);

  return {
    today,
    counts: {
      transactions: backup.collections.transactions?.length || 0,
      subscriptions: backup.collections.subscriptions?.length || 0,
      pacs: backup.collections.pacs?.length || 0,
      checkins: backup.collections.checkins?.length || 0,
      vacations: backup.collections.vacations?.length || 0,
      planned_trips: backup.collections.planned_trips?.length || 0,
      goals: backup.collections.goals?.length || 0,
      settingsDocs: Object.keys(backup.settings).length,
    },
  };
}

/**
 * Analizza un file JSON caricato e restituisce l'anteprima prima della conferma.
 */
export function parseBackupJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new Error("Il file non è un JSON valido.");
  }

  if (!parsed || typeof parsed !== "object" || (!parsed.collections && !parsed.settings)) {
    throw new Error("Formato backup non riconosciuto (mancano collections/settings).");
  }

  const cols = parsed.collections || {};
  const sets = parsed.settings || {};

  return {
    raw: parsed,
    exportedAt: parsed.exportedAt || null,
    exportedBy: parsed.exportedBy || "—",
    counts: {
      transactions: Array.isArray(cols.transactions) ? cols.transactions.length : 0,
      subscriptions: Array.isArray(cols.subscriptions) ? cols.subscriptions.length : 0,
      pacs: Array.isArray(cols.pacs) ? cols.pacs.length : 0,
      checkins: Array.isArray(cols.checkins) ? cols.checkins.length : 0,
      vacations: Array.isArray(cols.vacations) ? cols.vacations.length : 0,
      planned_trips: Array.isArray(cols.planned_trips) ? cols.planned_trips.length : 0,
      goals: Array.isArray(cols.goals) ? cols.goals.length : 0,
      settingsDocs: Object.keys(sets).length,
    },
  };
}

/**
 * Ripristina il backup JSON su Firestore usando writeBatch a blocchi da 400.
 */
export async function restoreBackupJson(parsedBackup, uid = null) {
  const ops = [];
  const cols = parsedBackup?.collections || {};
  const sets = parsedBackup?.settings || {};

  for (const colName of COLLECTIONS_TO_BACKUP) {
    const items = Array.isArray(cols[colName]) ? cols[colName] : [];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const { id, ...rest } = item;
      const ref = id ? doc(db, colName, String(id)) : doc(collection(db, colName));
      const restored = deserializeValue(rest);
      if (uid) restored.creato_da = uid;
      ops.push({ ref, data: restored });
    }
  }

  for (const [docId, docData] of Object.entries(sets)) {
    if (!docData || typeof docData !== "object") continue;
    ops.push({
      ref: uid ? userConfigDoc(db, "settings", uid, docId) : doc(db, "settings", docId),
      data: { ...deserializeValue(docData), ...(uid ? { creato_da: uid } : {}) },
    });
  }

  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      batch.set(op.ref, op.data, { merge: true });
    }
    await batch.commit();
  }

  return ops.length;
}
