import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  Timestamp,
} from "firebase/firestore";
import { userQuery, userConfigDoc } from "./userScope";
import { getAuthorName } from "./authUser";
import { round2 } from "./appParamsUtils";
import {
  DEFAULT_TRIP_STATUSES,
  findTripStatusMeta,
  isTripCountedInFutureTotals,
} from "./tripStatusesUtils";

export const TRIP_UNIFIED_STATES = [
  "Idea",
  "Date fissate",
  "Prenotata",
  "In corso",
  "Conclusa",
  "Annullato",
];

export const TRIP_PAYMENT_SOURCES = [
  "Deposito",
  "Deposito o BBVA",
  "BBVA",
  "Budget mensile",
];

export function normalizeTripStatus(rawStatus) {
  const s = String(rawStatus || "").trim().toLowerCase();
  if (!s) return "Idea";
  if (s === "annullato") return "Annullato";
  if (s === "idea" || s === "forse") return "Idea";
  if (s === "date fissate" || s === "pianificato" || s === "obiettivo") return "Date fissate";
  if (s === "prenotata" || s === "prenotato") return "Prenotata";
  if (s === "in corso") return "In corso";
  if (s === "conclusa" || s === "fatto" || s === "pagato / chiuso" || s === "pagato" || s === "chiuso") {
    return "Conclusa";
  }
  return "Idea";
}

export function normalizePaymentSource(rawSource) {
  const s = String(rawSource || "").trim();
  if (!s) return "Budget mensile";
  const lower = s.toLowerCase();
  if (
    lower.includes("13esima") ||
    lower.includes("14esima") ||
    lower.includes("tredicesima") ||
    lower.includes("quattordicesima")
  ) {
    return "Deposito";
  }
  return s;
}

export function isTripPaidOrClosed(trip) {
  if (Boolean(trip?.pagato) || Boolean(trip?.chiuso)) return true;
  const raw = String(trip?.stato || "").trim().toLowerCase();
  return raw === "pagato / chiuso" || raw === "pagato" || raw === "chiuso";
}

export function isTripCancelled(trip, statuses = DEFAULT_TRIP_STATUSES) {
  return Boolean(findTripStatusMeta(trip, statuses)?.isCancelled);
}

export function isTripCompleted(trip) {
  return normalizeTripStatus(trip?.stato) === "Conclusa";
}

export function tripUsesDeposit(trip) {
  return String(trip?.fontePagamento || trip?.siPagaDa || "").toLowerCase().includes("deposito");
}

export function getTripNetCost(trip, statuses = DEFAULT_TRIP_STATUSES) {
  if (!isTripCountedInFutureTotals(trip, statuses)) return 0;
  const est = Number(trip?.costoStimato || 0);
  const acc = Number(trip?.acconto || trip?.accontoPagato || 0);
  return Math.max(0, round2(est - acc));
}

export function parseIsoDateSafe(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso).trim())) return null;
  const [y, m, d] = String(iso).trim().split("-").map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function toIsoDateSafe(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function computeTripLeaveProposal(trip, ferieConfig = null, existingLeaveRecords = [], statuses = DEFAULT_TRIP_STATUSES) {
  if (!trip || isTripCancelled(trip, statuses)) {
    return { eligible: false, totalDays: 0, fullDays: 0, halfFridays: 0, days: [] };
  }
  const start = parseIsoDateSafe(trip.dataInizio);
  const end = parseIsoDateSafe(trip.dataFine || trip.dataInizio);
  if (!start || !end || end < start) {
    return { eligible: false, totalDays: 0, fullDays: 0, halfFridays: 0, days: [] };
  }

  const holidaySet = new Set();
  const anni = ferieConfig?.anni || {};
  Object.values(anni).forEach((yObj) => {
    (yObj?.festivita || []).forEach((h) => {
      if (h?.data && h?.tipo !== "semi_festivo") {
        holidaySet.add(String(h.data).slice(0, 10));
      }
    });
  });

  const existingByDate = new Set(
    (existingLeaveRecords || [])
      .filter((r) => r.tripId === trip.id || (r.data && r.voce === trip.nome))
      .map((r) => String(r.data || "").slice(0, 10))
  );

  const days = [];
  let fullDays = 0;
  let halfFridays = 0;

  const curr = new Date(start);
  let guard = 0;
  while (curr <= end && guard < 180) {
    guard++;
    const iso = toIsoDateSafe(curr);
    const dow = curr.getDay();
    if (dow !== 0 && dow !== 6 && !holidaySet.has(iso)) {
      const isFriday = dow === 5;
      const qty = isFriday ? 0.5 : 1;
      if (isFriday) halfFridays++;
      else fullDays++;

      days.push({
        data: iso,
        quantita: qty,
        unita: "giorni",
        momento: isFriday ? "Mezza giornata (Venerdì)" : "Intera giornata",
        alreadyInRegistro: existingByDate.has(iso),
      });
    }
    curr.setDate(curr.getDate() + 1);
  }

  const totalDays = round2(fullDays + halfFridays * 0.5);
  return {
    eligible: days.length > 0,
    totalDays,
    fullDays,
    halfFridays,
    days,
  };
}

export function getTripDepositImpactByMonth(trips = [], statuses = DEFAULT_TRIP_STATUSES) {
  const map = {};
  (trips || []).forEach((trip) => {
    if (!trip || !isTripCountedInFutureTotals(trip, statuses)) return;
    if (!tripUsesDeposit(trip)) return;
    const monthKey = String(trip.meseProiezione || "").slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(monthKey)) return;
    const net = getTripNetCost(trip, statuses);
    if (net <= 0) return;
    map[monthKey] = round2((map[monthKey] || 0) + net);
  });
  return map;
}

export async function backupAndMigrateTripsUnified(db, user) {
  if (!user) return { migratedCount: 0, totalUnified: 0 };

  const backupDocRef = userConfigDoc(db, "settings", user.uid, "trips_backup_14a");
  const existingBackup = await getDoc(backupDocRef);

  const [plannedSnap, vacSnap, unifiedSnap] = await Promise.all([
    getDocs(userQuery(db, "planned_trips", user.uid)),
    getDocs(userQuery(db, "vacations", user.uid)),
    getDocs(userQuery(db, "trips_unified", user.uid)),
  ]);

  const plannedDocs = plannedSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const vacDocs = vacSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  if (!existingBackup.exists()) {
    await setDoc(
      backupDocRef,
      {
        backedUpAt: Timestamp.now(),
        plannedCount: plannedDocs.length,
        vacationsCount: vacDocs.length,
        planned_trips: plannedDocs,
        vacations: vacDocs,
        creato_da: user.uid,
        autore_nome: getAuthorName(user),
      },
      { merge: true }
    );
  }

  const unifiedById = new Map(unifiedSnap.docs.map((d) => [d.id, d.data()]));
  const now = Timestamp.now();
  const author = getAuthorName(user);
  let migratedCount = 0;

  for (const p of plannedDocs) {
    if (unifiedById.has(p.id)) continue;
    const linkedVac = p.linkedVacationId
      ? vacDocs.find((v) => v.id === p.linkedVacationId)
      : null;

    const docPayload = {
      nome: p.nome || "Viaggio",
      stato: normalizeTripStatus(p.stato),
      legacyStato: p.stato || "Idea",
      pagato: isTripPaidOrClosed(p),
      annullato: Boolean(p.annullato),
      quandoTesto: p.quando || "",
      dataInizio: linkedVac?.startDate || "",
      dataFine: linkedVac?.endDate || "",
      costoStimato: Number(p.costoStimato || 0),
      tetto: p.costoTetto !== undefined ? p.costoTetto : null,
      acconto: Number(p.accontoPagato || 0),
      fontePagamento: normalizePaymentSource(p.siPagaDa),
      meseProiezione: p.meseProiezione || "",
      speseCollegateIds: linkedVac ? [linkedVac.id] : [],
      legacyVacationId: p.linkedVacationId || "",
      ferieCollegate: Array.isArray(p.ferieCollegate) ? p.ferieCollegate : [],
      note: p.note || "",
      allegati: Array.isArray(p.allegati) ? p.allegati : [],
      isIdeaOrigin: true,
      isConvertedIdea: Boolean(p.linkedVacationId) || normalizeTripStatus(p.stato) !== "Idea",
      convertedFromIdeaId: p.id,
      userId: user.uid,
      creato_da: user.uid,
      autore_nome: p.autore_nome || author,
      createdAt: p.createdAt || now,
      updatedAt: p.updatedAt || now,
      schemaVersion: 15,
    };

    await setDoc(doc(db, "trips_unified", p.id), docPayload, { merge: true });
    unifiedById.set(p.id, docPayload);
    migratedCount++;
  }

  return { migratedCount, totalUnified: unifiedById.size };
}

export async function convertTripIdeaToVacation(db, trip, user) {
  if (!user || !trip?.id) return;
  const now = Timestamp.now();
  const author = getAuthorName(user);
  const nextStatus = trip.dataInizio ? "Date fissate" : "Prenotata";

  await updateDoc(doc(db, "trips_unified", trip.id), {
    stato: nextStatus,
    isConvertedIdea: true,
    convertedAt: now,
    creato_da: user.uid,
    autore_nome: author,
    updatedAt: now,
  });
}


function pickInitialTripStatusMeta(statuses = DEFAULT_TRIP_STATUSES) {
  const list = Array.isArray(statuses) && statuses.length > 0 ? statuses : DEFAULT_TRIP_STATUSES;
  const nonClosing = list.filter((s) => !s?.isCancelled && !s?.isClosingState);
  return nonClosing[0] || list[0] || DEFAULT_TRIP_STATUSES[0];
}

export async function convertIdeaToUnifiedTrip(db, user, idea, tripStatuses = DEFAULT_TRIP_STATUSES) {
  if (!user?.uid || !idea?.id) {
    throw new Error("Utente o idea non validi per la conversione.");
  }

  const uid = user.uid;
  const author = getAuthorName(user);
  const now = Timestamp.now();

  const existingSnap = await getDocs(userQuery(db, "trips_unified", uid));
  const existingDocs = existingSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  let linkedTrip = null;
  if (idea.viaggioCollegatoId) {
    linkedTrip = existingDocs.find((t) => t.id === idea.viaggioCollegatoId) || null;
  }
  if (!linkedTrip) {
    linkedTrip = existingDocs.find((t) => t.convertedFromIdeaId === idea.id) || null;
  }

  if (linkedTrip) {
    await updateDoc(doc(db, "idee", idea.id), {
      convertita: true,
      viaggioCollegatoId: linkedTrip.id,
      modificato_da: author,
      updatedAt: now,
    });
    return { tripId: linkedTrip.id, created: false, trip: linkedTrip };
  }

  const statusMeta = pickInitialTripStatusMeta(tripStatuses);
  const periodoText = String(idea.periodo || "").trim();
  const dateMatch = periodoText.match(/(\d{4}-\d{2}-\d{2})/);
  const monthMatch = periodoText.match(/(\d{4}-\d{2})/);

  const notesParts = [];
  if (idea.testo && String(idea.testo).trim()) notesParts.push(String(idea.testo).trim());
  if (Array.isArray(idea.tags) && idea.tags.length > 0) {
    notesParts.push(`Tag: ${idea.tags.map((t) => `#${t}`).join(", ")}`);
  }
  if (idea.fonte && String(idea.fonte).trim()) {
    notesParts.push(`Fonte: ${String(idea.fonte).trim()}`);
  }

  const payload = {
    nome: String(idea.titolo || "Viaggio").trim(),
    stato: statusMeta.label,
    statoId: statusMeta.id,
    pagato: false,
    annullato: false,
    quandoTesto: periodoText,
    dataInizio: idea.dataInizio || (dateMatch ? dateMatch[1] : ""),
    dataFine: idea.dataFine || "",
    costoStimato:
      idea.costoStimato !== undefined && idea.costoStimato !== null && idea.costoStimato !== ""
        ? Number(idea.costoStimato) || 0
        : 0,
    tetto:
      idea.costoTetto !== undefined && idea.costoTetto !== null && idea.costoTetto !== ""
        ? Number(idea.costoTetto) || null
        : null,
    acconto: 0,
    fontePagamento: normalizePaymentSource(idea.fontePagamento || "Budget mensile"),
    meseProiezione: idea.meseProiezione || (monthMatch ? monthMatch[1] : ""),
    tags: Array.isArray(idea.tags) ? idea.tags : [],
    ferieCollegate: [],
    speseCollegateIds: [],
    allegati: Array.isArray(idea.links) ? idea.links : [],
    note: notesParts.join("\n\n"),
    isIdeaOrigin: true,
    isConvertedIdea: true,
    convertedFromIdeaId: idea.id,
    userId: uid,
    creato_da: uid,
    autore_nome: author,
    createdAt: now,
    updatedAt: now,
    schemaVersion: 15,
  };

  const createdRef = await addDoc(collection(db, "trips_unified"), payload);

  await updateDoc(doc(db, "idee", idea.id), {
    convertita: true,
    viaggioCollegatoId: createdRef.id,
    modificato_da: author,
    updatedAt: now,
  });

  return { tripId: createdRef.id, created: true, trip: { id: createdRef.id, ...payload } };
}



export function normalizeTripName(name) {
  return String(name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function areTripNamesSimilar(nameA, nameB) {
  const a = normalizeTripName(nameA);
  const b = normalizeTripName(nameB);
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length >= 4 && longer.includes(shorter)) return true;
  const tokensA = new Set(a.split(" ").filter((w) => w.length >= 4));
  const tokensB = new Set(b.split(" ").filter((w) => w.length >= 4));
  if (tokensA.size > 0 && tokensB.size > 0) {
    let common = 0;
    for (const w of tokensA) {
      if (tokensB.has(w)) common++;
    }
    if (common >= 1) return true;
  }
  return false;
}

export function haveSameTripDates(tripA, tripB) {
  const sA = String(tripA?.dataInizio || "").trim();
  const sB = String(tripB?.dataInizio || "").trim();
  if (!sA || !sB || sA !== sB) return false;
  const eA = String(tripA?.dataFine || sA).trim();
  const eB = String(tripB?.dataFine || sB).trim();
  return eA === eB;
}

export function areTripsLikelyDuplicates(tripA, tripB) {
  if (!tripA || !tripB || tripA.id === tripB.id) return false;
  return haveSameTripDates(tripA, tripB) || areTripNamesSimilar(tripA.nome, tripB.nome);
}

export function findTripMergeProposals(trips = []) {
  const proposals = [];
  const list = Array.isArray(trips) ? trips : [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (!areTripsLikelyDuplicates(a, b)) continue;
      const sameDates = haveSameTripDates(a, b);
      const similarName = areTripNamesSimilar(a.nome, b.nome);
      const scoreA = (Number(a.costoStimato || 0) > 0 ? 10 : 0) + String(a.nome || "").length;
      const scoreB = (Number(b.costoStimato || 0) > 0 ? 10 : 0) + String(b.nome || "").length;
      const primary = scoreA >= scoreB ? a : b;
      const secondary = scoreA >= scoreB ? b : a;
      proposals.push({
        id: `${primary.id}__${secondary.id}`,
        primary,
        secondary,
        reason: sameDates && similarName ? "Stesse date e nome simile" : sameDates ? "Stesse date" : "Nome simile",
      });
    }
  }
  return proposals;
}

export async function mergeTwoTripsWithBackup(db, user, primary, secondary) {
  if (!user?.uid) throw new Error("Utente non autenticato.");
  if (!primary?.id || !secondary?.id || primary.id === secondary.id) {
    throw new Error("Seleziona due viaggi diversi da unire.");
  }

  const uid = user.uid;
  const author = getAuthorName(user);
  const now = Timestamp.now();

  const txSnap = await getDocs(userQuery(db, "transactions", uid));
  const affectedTxs = txSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((t) => t.vacationId === secondary.id);

  await setDoc(
    userConfigDoc(db, "settings", uid, "trips_backup_26"),
    {
      backedUpAt: now,
      creato_da: uid,
      autore_nome: author,
      primaryId: primary.id,
      secondaryId: secondary.id,
      primaryDoc: primary,
      secondaryDoc: secondary,
      relinkedTransactions: affectedTxs.map((t) => ({
        id: t.id,
        previousVacationId: t.vacationId,
      })),
    },
    { merge: true }
  );

  const mergedSpeseIds = Array.from(
    new Set([
      ...(Array.isArray(primary.speseCollegateIds) ? primary.speseCollegateIds : []),
      ...(Array.isArray(secondary.speseCollegateIds) ? secondary.speseCollegateIds : []),
      ...(secondary.legacyVacationId ? [secondary.legacyVacationId] : []),
    ].filter(Boolean))
  );

  const mergedFerieIds = Array.from(
    new Set([
      ...(Array.isArray(primary.ferieCollegate) ? primary.ferieCollegate : []),
      ...(Array.isArray(secondary.ferieCollegate) ? secondary.ferieCollegate : []),
    ].filter(Boolean))
  );

  const seenAttach = new Set();
  const mergedAllegati = [
    ...(Array.isArray(primary.allegati) ? primary.allegati : []),
    ...(Array.isArray(secondary.allegati) ? secondary.allegati : []),
  ].filter((a) => {
    const key = typeof a === "string" ? a : JSON.stringify(a || "");
    if (!key || seenAttach.has(key)) return false;
    seenAttach.add(key);
    return true;
  });

  const noteParts = [
    String(primary.note || "").trim(),
    String(secondary.note || "").trim(),
  ].filter(Boolean);
  const mergedNote = Array.from(new Set(noteParts)).join("\n\n");

  const batch = writeBatch(db);
  batch.update(doc(db, "trips_unified", primary.id), {
    costoStimato: Number(primary.costoStimato || 0),
    tetto: primary.tetto !== undefined ? primary.tetto : null,
    dataInizio: primary.dataInizio || "",
    dataFine: primary.dataFine || "",
    fontePagamento: primary.fontePagamento || primary.siPagaDa || "Budget mensile",
    meseProiezione: primary.meseProiezione || "",
    speseCollegateIds: mergedSpeseIds,
    ferieCollegate: mergedFerieIds,
    allegati: mergedAllegati,
    note: mergedNote,
    mergedFromIds: Array.from(
      new Set([...(Array.isArray(primary.mergedFromIds) ? primary.mergedFromIds : []), secondary.id])
    ),
    updatedAt: now,
  });

  for (const tx of affectedTxs) {
    batch.update(doc(db, "transactions", tx.id), {
      vacationId: primary.id,
      updatedAt: now,
    });
  }

  batch.delete(doc(db, "trips_unified", secondary.id));
  await batch.commit();

  return {
    primaryId: primary.id,
    secondaryId: secondary.id,
    relinkedCount: affectedTxs.length,
    mergedSpeseCount: mergedSpeseIds.length,
    mergedAllegatiCount: mergedAllegati.length,
  };
}

export async function rollbackTripMergeFromBackup(db, user) {
  if (!user?.uid) throw new Error("Utente non autenticato.");
  const snap = await getDoc(userConfigDoc(db, "settings", user.uid, "trips_backup_26"));
  if (!snap.exists()) {
    throw new Error("Nessun backup Passo 26 trovato.");
  }
  const data = snap.data();
  const batch = writeBatch(db);
  const now = Timestamp.now();

  if (data.primaryDoc?.id) {
    const { id, ...rest } = data.primaryDoc;
    batch.set(doc(db, "trips_unified", id), { ...rest, updatedAt: now }, { merge: false });
  }
  if (data.secondaryDoc?.id) {
    const { id, ...rest } = data.secondaryDoc;
    batch.set(doc(db, "trips_unified", id), { ...rest, updatedAt: now }, { merge: false });
  }
  for (const tx of Array.isArray(data.relinkedTransactions) ? data.relinkedTransactions : []) {
    if (!tx?.id) continue;
    batch.update(doc(db, "transactions", tx.id), {
      vacationId: tx.previousVacationId || null,
      updatedAt: now,
    });
  }

  await batch.commit();
  return { restored: true };
}


function normalizeTripLabel(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getTripLinkedIdsSet(trip) {
  const set = new Set();
  if (!trip) return set;
  if (trip.id) set.add(String(trip.id));
  if (trip.legacyVacationId) set.add(String(trip.legacyVacationId));
  if (trip.convertedFromIdeaId) set.add(String(trip.convertedFromIdeaId));
  if (Array.isArray(trip.speseCollegateIds)) {
    trip.speseCollegateIds.forEach((id) => id && set.add(String(id)));
  }
  if (Array.isArray(trip.mergedFromIds)) {
    trip.mergedFromIds.forEach((id) => id && set.add(String(id)));
  }
  return set;
}

export function isTransactionLinkedToTrip(tx, trip) {
  if (!tx || !trip) return false;
  const ids = getTripLinkedIdsSet(trip);
  if (tx.vacationId && ids.has(String(tx.vacationId))) return true;
  if (!tx.vacationId && tx.busta) {
    const txBusta = normalizeTripLabel(tx.busta);
    const tripName = normalizeTripLabel(trip.nome);
    if (txBusta && tripName && txBusta === tripName) return true;
  }
  return false;
}

export function getTripLinkedTransactions(trip, transactions = []) {
  return (Array.isArray(transactions) ? transactions : []).filter((tx) =>
    isTransactionLinkedToTrip(tx, trip)
  );
}

export async function relinkTripExpensesWithBackup(db, user, trips = [], transactions = []) {
  if (!user?.uid) throw new Error("Utente non autenticato.");
  const uid = user.uid;
  const author = getAuthorName(user);
  const now = Timestamp.now();

  const toRelink = [];
  for (const tx of Array.isArray(transactions) ? transactions : []) {
    const matchedTrip = (Array.isArray(trips) ? trips : []).find((trip) =>
      isTransactionLinkedToTrip(tx, trip)
    );
    if (matchedTrip && tx.vacationId !== matchedTrip.id) {
      toRelink.push({
        txId: tx.id,
        previousVacationId: tx.vacationId || null,
        targetTripId: matchedTrip.id,
        targetTripName: matchedTrip.nome || "",
      });
    }
  }

  if (toRelink.length === 0) {
    return { relinkedCount: 0, backedUp: false };
  }

  await setDoc(
    userConfigDoc(db, "settings", uid, "tx_relink_backup_26"),
    {
      backedUpAt: now,
      creato_da: uid,
      autore_nome: author,
      items: toRelink,
    },
    { merge: true }
  );

  const CHUNK = 400;
  for (let i = 0; i < toRelink.length; i += CHUNK) {
    const slice = toRelink.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    for (const item of slice) {
      batch.update(doc(db, "transactions", item.txId), {
        vacationId: item.targetTripId,
        updatedAt: now,
      });
    }
    await batch.commit();
  }

  return { relinkedCount: toRelink.length, backedUp: true };
}
