import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
  Timestamp,
} from "firebase/firestore";
import { userQuery, userConfigDoc } from "./userScope";
import { getAuthorName } from "./authUser";
import {
  DEFAULT_IDEE_STATUSES,
  loadOrInitIdeaStatuses,
  findIdeaStatusMeta,
} from "./ideeStatusesUtils";
import {
  DEFAULT_TRIP_STATUSES,
  loadOrInitTripStatuses,
  findTripStatusMeta,
  backupAndMigrateTripStatuses,
} from "./tripStatusesUtils";
import {
  backupAndMigrateTripsUnified,
  normalizePaymentSource,
  isTripPaidOrClosed,
} from "./tripsUnifiedUtils";
import { mergeAppParamsWithDefaults } from "./appParamsUtils";
import { createInitialFerieConfig } from "./ferieUtils";
import { mergeBancaOreDocWithDefaults } from "./bancaOreUtils";

export const HUB_MIGRATION_VERSION = 1;

function isLegacyAuthorName(val) {
  if (!val || typeof val !== "string") return false;
  const s = val.trim().toLowerCase();
  return s === "gioele" || s === "instinct" || s === "utente";
}

function serializeForBackup(val) {
  if (val === null || val === undefined) return val;
  if (typeof val?.toDate === "function") {
    return { __firestoreTimestamp: val.toDate().toISOString() };
  }
  if (val instanceof Date) {
    return { __firestoreTimestamp: val.toISOString() };
  }
  if (Array.isArray(val)) return val.map(serializeForBackup);
  if (typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeForBackup(v);
    }
    return out;
  }
  return val;
}

async function safeGetDoc(ref) {
  try {
    const snap = await getDoc(ref);
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch {
    return null;
  }
}

async function safeGetCollection(colRef) {
  try {
    const snap = await getDocs(colRef);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    return [];
  }
}

async function commitBatches(db, ops) {
  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const slice = ops.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    for (const op of slice) {
      batch.set(op.ref, op.data, { merge: true });
    }
    await batch.commit();
  }
}

/**
 * Esegue una migrazione automatica, idempotente e non distruttiva da strutture legacy
 * (passi precedenti / doc non scopati / nomi in creato_da) verso la nuova struttura
 * per Idee, Vacanze e Ferie.
 */
export async function runAutomaticHubMigration(db, user, options = {}) {
  const { force = false } = options;
  if (!user?.uid) {
    throw new Error("Utente non autenticato.");
  }

  const uid = user.uid;
  const author = getAuthorName(user);
  const now = Timestamp.now();

  const markerRef = userConfigDoc(db, "settings", uid, "hub_migration_v1_done");
  if (!force) {
    const markerSnap = await safeGetDoc(markerRef);
    if (markerSnap?.completed) {
      return {
        skipped: true,
        version: HUB_MIGRATION_VERSION,
        completedAt: markerSnap.completedAt || null,
        counts: markerSnap.counts || {},
      };
    }
  }

  // 1. Backup preventivo non distruttivo su Firestore (se non già presente)
  const backupRef = userConfigDoc(db, "settings", uid, "migration_backup_hub");
  const existingBackup = await safeGetDoc(backupRef);

  const [
    scopedIdee,
    scopedTripsUnified,
    scopedPlannedTrips,
    scopedVacations,
    scopedFerieRecs,
    legacyFerieCfg,
    legacyBancaOre,
    legacyAppParams,
    legacyPiano,
    legacyBudget,
  ] = await Promise.all([
    safeGetCollection(userQuery(db, "idee", uid)),
    safeGetCollection(userQuery(db, "trips_unified", uid)),
    safeGetCollection(userQuery(db, "planned_trips", uid)),
    safeGetCollection(userQuery(db, "vacations", uid)),
    safeGetCollection(userQuery(db, "ferie_registro", uid)),
    safeGetDoc(doc(db, "ferie_config", "main")),
    safeGetDoc(doc(db, "ferie_banca_ore", "main")),
    safeGetDoc(doc(db, "settings", "app_params")),
    safeGetDoc(doc(db, "settings", "piano")),
    safeGetDoc(doc(db, "settings", "budget_mensile")),
  ]);

  if (!existingBackup || force) {
    await setDoc(
      backupRef,
      {
        version: HUB_MIGRATION_VERSION,
        backedUpAt: now,
        creato_da: uid,
        autore_nome: author,
        idee: serializeForBackup(scopedIdee),
        trips_unified: serializeForBackup(scopedTripsUnified),
        planned_trips: serializeForBackup(scopedPlannedTrips),
        vacations: serializeForBackup(scopedVacations),
        ferie_registro: serializeForBackup(scopedFerieRecs),
        legacyDocs: serializeForBackup({
          ferie_config_main: legacyFerieCfg,
          ferie_banca_ore_main: legacyBancaOre,
          settings_app_params: legacyAppParams,
          settings_piano: legacyPiano,
          settings_budget_mensile: legacyBudget,
        }),
      },
      { merge: true }
    );
  }

  // 2. IDEE: inizializza stati + normalizza statoId, letta_da, autore_nome, creato_da
  const ideaStatuses = await loadOrInitIdeaStatuses(db, user);
  const ideaOps = [];
  let ideeMigrated = 0;

  for (const idea of scopedIdee) {
    const meta = findIdeaStatusMeta(idea, ideaStatuses);
    const preservedAuthorName =
      idea.autore_nome ||
      (isLegacyAuthorName(idea.autore) ? idea.autore : "") ||
      (isLegacyAuthorName(idea.creato_da) ? idea.creato_da : "") ||
      author;

    const needsUpdate =
      idea.creato_da !== uid ||
      idea.userId !== uid ||
      idea.statoId !== meta.id ||
      !idea.autore_nome ||
      !Array.isArray(idea.letta_da);

    if (needsUpdate) {
      ideaOps.push({
        ref: doc(db, "idee", idea.id),
        data: {
          userId: uid,
          creato_da: uid,
          autore_nome: preservedAuthorName,
          autore: idea.autore || preservedAuthorName,
          stato: idea.stato || meta.label,
          statoId: meta.id,
          letta_da: Array.isArray(idea.letta_da) ? idea.letta_da : [preservedAuthorName],
          updatedAt: idea.updatedAt || now,
        },
      });
      ideeMigrated++;
    }
  }
  await commitBatches(db, ideaOps);

  // 3. VACANZE: backupAndMigrateTripsUnified + migrazione vacations orfane + allineamento statoId
  const tripStatuses = await loadOrInitTripStatuses(db, user);
  const unifiedResult = await backupAndMigrateTripsUnified(db, user);
  const statusMigResult = await backupAndMigrateTripStatuses(db, user, tripStatuses);

  const existingUnifiedIds = new Set(scopedTripsUnified.map((t) => t.id));
  const tripOps = [];
  let orphanVacationsMigrated = 0;

  for (const vac of scopedVacations) {
    const targetId = `vac_${vac.id}`;
    if (existingUnifiedIds.has(vac.id) || existingUnifiedIds.has(targetId)) continue;
    const nome = vac.name || vac.nome || "Vacanza";
    const meta = findTripStatusMeta({ stato: "Conclusa" }, tripStatuses);
    tripOps.push({
      ref: doc(db, "trips_unified", targetId),
      data: {
        nome,
        stato: meta.label,
        statoId: meta.id,
        pagato: true,
        annullato: false,
        quandoTesto: vac.startDate || "",
        dataInizio: vac.startDate || "",
        dataFine: vac.endDate || "",
        costoStimato: Number(vac.budget || 0),
        tetto: vac.budget !== undefined ? Number(vac.budget) : null,
        acconto: 0,
        fontePagamento: normalizePaymentSource("Deposito"),
        meseProiezione: String(vac.startDate || "").slice(0, 7),
        speseCollegateIds: [vac.id],
        legacyVacationId: vac.id,
        ferieCollegate: [],
        note: vac.note || "Migrata da vacations legacy",
        allegati: [],
        isIdeaOrigin: false,
        isConvertedIdea: true,
        userId: uid,
        creato_da: uid,
        autore_nome: vac.autore_nome || author,
        createdAt: vac.createdAt || now,
        updatedAt: now,
        schemaVersion: 15,
      },
    });
    orphanVacationsMigrated++;
  }

  for (const t of scopedTripsUnified) {
    const meta = findTripStatusMeta(t, tripStatuses);
    if (
      t.creato_da !== uid ||
      t.userId !== uid ||
      t.statoId !== meta.id ||
      typeof t.pagato !== "boolean"
    ) {
      tripOps.push({
        ref: doc(db, "trips_unified", t.id),
        data: {
          userId: uid,
          creato_da: uid,
          autore_nome: t.autore_nome || author,
          stato: t.stato || meta.label,
          statoId: meta.id,
          pagato: isTripPaidOrClosed(t),
          annullato: Boolean(meta.isCancelled),
          updatedAt: t.updatedAt || now,
        },
      });
    }
  }
  await commitBatches(db, tripOps);

  // 4. FERIE: migra configurazioni/banca ore legacy + normalizza ferie_registro
  const scopedFerieCfgRef = userConfigDoc(db, "ferie_config", uid);
  const scopedFerieCfg = await safeGetDoc(scopedFerieCfgRef);
  let ferieCfgMigrated = false;

  if (!scopedFerieCfg) {
    const baseCfg = createInitialFerieConfig();
    const mergedCfg = {
      ...baseCfg,
      ...(legacyFerieCfg || {}),
      anni: {
        ...baseCfg.anni,
        ...(legacyFerieCfg?.anni || {}),
      },
      scadenze: {
        ...baseCfg.scadenze,
        ...(legacyFerieCfg?.scadenze || {}),
      },
      orario: {
        ...baseCfg.orario,
        ...(legacyFerieCfg?.orario || {}),
      },
      creato_da: uid,
      autore_nome: legacyFerieCfg?.autore_nome || author,
      updatedAt: now,
    };
    await setDoc(scopedFerieCfgRef, mergedCfg, { merge: true });
    ferieCfgMigrated = true;
  }

  const scopedBancaOreRef = userConfigDoc(db, "ferie_banca_ore", uid);
  const scopedBancaOre = await safeGetDoc(scopedBancaOreRef);
  let bancaOreMigrated = false;

  if (!scopedBancaOre || !scopedBancaOre.ancora?.data || scopedBancaOre.ancora?.ore == null) {
    const normalizedBO = mergeBancaOreDocWithDefaults(legacyBancaOre || scopedBancaOre || null);
    await setDoc(
      scopedBancaOreRef,
      {
        ...normalizedBO,
        creato_da: uid,
        autore_nome: author,
        updatedAt: now,
      },
      { merge: true }
    );
    bancaOreMigrated = true;
  }

  const scopedAppParamsRef = userConfigDoc(db, "settings", uid, "app_params");
  const scopedAppParams = await safeGetDoc(scopedAppParamsRef);
  if (!scopedAppParams && legacyAppParams) {
    const mergedParams = mergeAppParamsWithDefaults(legacyAppParams);
    await setDoc(
      scopedAppParamsRef,
      {
        ...mergedParams,
        creato_da: uid,
        autore_nome: author,
        updatedAt: now,
      },
      { merge: true }
    );
  }

  const scopedPianoRef = userConfigDoc(db, "settings", uid, "piano");
  const scopedPiano = await safeGetDoc(scopedPianoRef);
  if (!scopedPiano && legacyPiano) {
    await setDoc(
      scopedPianoRef,
      { ...legacyPiano, creato_da: uid, autore_nome: author, updatedAt: now },
      { merge: true }
    );
  }

  const scopedBudgetRef = userConfigDoc(db, "settings", uid, "budget_mensile");
  const scopedBudget = await safeGetDoc(scopedBudgetRef);
  if (!scopedBudget && legacyBudget) {
    await setDoc(
      scopedBudgetRef,
      { ...legacyBudget, creato_da: uid, autore_nome: author, updatedAt: now },
      { merge: true }
    );
  }

  const ferieRecOps = [];
  let ferieRecsMigrated = 0;
  for (const rec of scopedFerieRecs) {
    const derivedAnno = rec.anno || String(rec.data || "").slice(0, 4) || "2026";
    if (rec.creato_da !== uid || rec.userId !== uid || !rec.anno) {
      ferieRecOps.push({
        ref: doc(db, "ferie_registro", rec.id),
        data: {
          userId: uid,
          creato_da: uid,
          autore_nome: rec.autore_nome || author,
          anno: derivedAnno,
        },
      });
      ferieRecsMigrated++;
    }
  }
  await commitBatches(db, ferieRecOps);

  const counts = {
    ideeMigrated,
    ideeStatusesCount: DEFAULT_IDEE_STATUSES.length,
    tripsUnifiedMigrated: unifiedResult.migratedCount + orphanVacationsMigrated,
    tripStatusesMigrated: statusMigResult.migrated,
    tripStatusesCount: DEFAULT_TRIP_STATUSES.length,
    ferieCfgMigrated,
    bancaOreMigrated,
    ferieRecsMigrated,
  };

  await setDoc(
    markerRef,
    {
      completed: true,
      version: HUB_MIGRATION_VERSION,
      completedAt: now,
      creato_da: uid,
      autore_nome: author,
      counts,
    },
    { merge: true }
  );

  return {
    skipped: false,
    version: HUB_MIGRATION_VERSION,
    counts,
  };
}
