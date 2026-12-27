import {
  getDocs,
  writeBatch,
  doc,
  setDoc,
  Timestamp,
} from "firebase/firestore";
import { db } from "../firebase/config";
import { userQuery, userConfigDoc } from "./userScope";
import { getTransactionTipo, getContaNelBudget } from "./financeUtils";

export const STEP4_SCHEMA_VERSION = 4;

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

export function buildStep4Patch(data, uid) {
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
  if (uid && data.creato_da !== uid) {
    patch.autore_nome = patch.autore_nome || data.autore_nome || data.creato_da || "Utente";
    patch.creato_da = uid;
  }
  if (data.schemaVersion !== STEP4_SCHEMA_VERSION) {
    patch.schemaVersion = STEP4_SCHEMA_VERSION;
  }

  return patch;
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export async function runStep4MigrationAndVerify(user) {
  if (!user?.uid) {
    throw new Error("Utente non autenticato per la migrazione Step 4.");
  }
  const uid = user.uid;
  const q = userQuery(db, "transactions", uid);

  const beforeSnap = await getDocs(q);
  const beforeDocs = beforeSnap.docs.map((d) => ({ id: d.id, data: d.data() }));
  const beforeCount = beforeDocs.length;
  const beforeSum = round2(
    beforeDocs.reduce((acc, item) => acc + Number(item.data.amount || 0), 0)
  );

  const toMigrate = beforeDocs.filter((item) => needsStep4Migration(item.data));

  const CHUNK_SIZE = 400;
  for (let i = 0; i < toMigrate.length; i += CHUNK_SIZE) {
    const chunk = toMigrate.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const patch = buildStep4Patch(item.data, uid);
      if (Object.keys(patch).length > 0) {
        batch.update(doc(db, "transactions", item.id), patch);
      }
    }
    await batch.commit();
  }

  const afterSnap = await getDocs(q);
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
    creato_da: uid,
    verifiedAt: Timestamp.now(),
  };

  await setDoc(userConfigDoc(db, "settings", uid, "migration_step4"), report, { merge: true });

  return report;
}
