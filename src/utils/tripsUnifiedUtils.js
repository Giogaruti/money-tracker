import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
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
