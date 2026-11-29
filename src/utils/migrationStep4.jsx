import {
  collection,
  getDocs,
  writeBatch,
  doc,
  setDoc,
  Timestamp,
} from "firebase/firestore";
import { db } from "../firebase/config";
import { userQuery, userConfigDoc, userCheckinDocId } from "./userScope";
import { getTransactionTipo, getContaNelBudget } from "./financeUtils";

export const STEP4_SCHEMA_VERSION = 4;

/**
 * Verifica se un documento di `transactions` ha bisogno della migrazione Step 4.
 * Non sovrascrive mai campi già valorizzati.
 */
export function needsStep4Migration(data) {
  if (!data) return false;
  return (
    data.schemaVersion !== STEP4_SCHEMA_VERSION ||
    typeof data.tipo !== "string" ||
    typeof data.conto !== "string" ||
    typeof data.conta_nel_budget !== "boolean" ||
    data.busta === undefined ||
    data.rimborsa_movimento === undefined ||
    data.nota === undefined ||
    typeof data.creato_da !== "string"
  );
}

/**
 * Costruisce il patch non distruttivo per un singolo movimento.
 */
export function buildStep4Patch(data) {
  const patch = {};
  const inferredTipo = getTransactionTipo(data);
  const inferredBudget = getContaNelBudget({ ...data, tipo: inferredTipo });

  if (typeof data.tipo !== "string" || !data.tipo) {
    patch.tipo = inferredTipo;
  }
  if (typeof data.conto !== "string" || !data.conto) {
    patch.conto = "Altro";
  }
  if (typeof data.conta_nel_budget !== "boolean") {
    patch.conta_nel_budget = inferredBudget;
  }
  if (data.busta === undefined) {
    patch.busta = "";
  }
  if (data.rimborsa_movimento === undefined) {
    patch.rimborsa_movimento = null;
  }
  if (data.nota === undefined) {
    patch.nota = "";
  }
  if (typeof data.creato_da !== "string" || !data.creato_da) {
    patch.creato_da = "Gioele";
  }
  if (data.schemaVersion !== STEP4_SCHEMA_VERSION) {
    patch.schemaVersion = STEP4_SCHEMA_VERSION;
  }

  return patch;
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/**
 * Esegue la migrazione automatica non distruttiva su tutta la collezione `transactions`
 * e verifica conteggio e somma importi prima e dopo.
 */
export async function runStep4MigrationAndVerify() {
  const colRef = collection(db, "transactions");

  // 1. Snapshot PRIMA della migrazione
  const beforeSnap = await getDocs(colRef);
  const beforeDocs = beforeSnap.docs.map((d) => ({ id: d.id, data: d.data() }));
  const beforeCount = beforeDocs.length;
  const beforeSum = round2(
    beforeDocs.reduce((acc, item) => acc + Number(item.data.amount || 0), 0)
  );

  // 2. Identifica i documenti da aggiornare (non distruttivo: solo update dei campi mancanti)
  const toMigrate = beforeDocs.filter((item) => needsStep4Migration(item.data));

  // Commit in blocchi da 400 (limite Firestore: 500 ops per batch)
  const CHUNK_SIZE = 400;
  for (let i = 0; i < toMigrate.length; i += CHUNK_SIZE) {
    const chunk = toMigrate.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const patch = buildStep4Patch(item.data);
      if (Object.keys(patch).length > 0) {
        batch.update(doc(db, "transactions", item.id), patch);
      }
    }
    await batch.commit();
  }

  // 3. Snapshot DOPO la migrazione (verifica indipendente dal DB)
  const afterSnap = await getDocs(colRef);
  const afterDocs = afterSnap.docs.map((d) => ({ id: d.id, data: d.data() }));
  const afterCount = afterDocs.length;
  const afterSum = round2(
    afterDocs.reduce((acc, item) => acc + Number(item.data.amount || 0), 0)
  );
  const remainingUnmigrated = afterDocs.filter((item) =>
    needsStep4Migration(item.data)
  ).length;

  const integrityOk =
    beforeCount === afterCount &&
    Math.abs(beforeSum - afterSum) < 0.01 &&
    remainingUnmigrated === 0;

  const report = {
    schemaVersion: STEP4_SCHEMA_VERSION,
    beforeCount,
    afterCount,
    beforeSum,
    afterSum,
    migratedCount: toMigrate.length,
    remainingUnmigrated,
    integrityOk,
    verifiedAt: Timestamp.now(),
  };

  // Salva il report di verifica in Firestore
  await setDoc(userConfigDoc(db, "settings", user.uid, "migration_step4"), report, { merge: true });

  return report;
}

