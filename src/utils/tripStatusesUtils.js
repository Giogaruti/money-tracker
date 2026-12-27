import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
  Timestamp,
} from "firebase/firestore";
import { userQuery, userConfigDoc } from "./userScope";
import { getAuthorName } from "./authUser";
import { round2 } from "./appParamsUtils";

export const DEFAULT_TRIP_STATUSES = [
  {
    id: "idea",
    label: "Idea",
    color: "#475569",
    badgeClass: "bc-trip-idea",
    countInFutureTotals: true,
    showInActiveList: true,
    isClosingState: false,
    isCancelled: false,
    order: 0,
  },
  {
    id: "forse",
    label: "Forse",
    color: "#d97706",
    badgeClass: "bc-trip-forse",
    countInFutureTotals: true,
    showInActiveList: true,
    isClosingState: false,
    isCancelled: false,
    order: 1,
  },
  {
    id: "obiettivo",
    label: "Obiettivo",
    color: "#6d28d9",
    badgeClass: "bc-trip-obiettivo",
    countInFutureTotals: true,
    showInActiveList: true,
    isClosingState: false,
    isCancelled: false,
    order: 2,
  },
  {
    id: "date_fissate",
    label: "Date fissate",
    color: "#2563eb",
    badgeClass: "bc-trip-pianificato",
    countInFutureTotals: true,
    showInActiveList: true,
    isClosingState: false,
    isCancelled: false,
    order: 3,
  },
  {
    id: "pianificato",
    label: "Pianificato",
    color: "#1d4ed8",
    badgeClass: "bc-trip-pianificato",
    countInFutureTotals: true,
    showInActiveList: true,
    isClosingState: false,
    isCancelled: false,
    order: 4,
  },
  {
    id: "prenotata",
    label: "Prenotata",
    color: "#2ee6a6",
    badgeClass: "bc-trip-prenotato",
    countInFutureTotals: true,
    showInActiveList: true,
    isClosingState: false,
    isCancelled: false,
    order: 5,
  },
  {
    id: "in_corso",
    label: "In corso",
    color: "#0ea5e9",
    badgeClass: "bc-trip-prenotato",
    countInFutureTotals: true,
    showInActiveList: true,
    isClosingState: false,
    isCancelled: false,
    order: 6,
  },
  {
    id: "fatto",
    label: "Fatto",
    color: "#065f46",
    badgeClass: "bc-trip-fatto",
    countInFutureTotals: false,
    showInActiveList: false,
    isClosingState: true,
    isCancelled: false,
    order: 7,
  },
  {
    id: "conclusa",
    label: "Conclusa",
    color: "#065f46",
    badgeClass: "bc-trip-fatto",
    countInFutureTotals: false,
    showInActiveList: false,
    isClosingState: true,
    isCancelled: false,
    order: 8,
  },
  {
    id: "pagato_chiuso",
    label: "Pagato / Chiuso",
    color: "#047857",
    badgeClass: "bg-emerald-700 text-white",
    countInFutureTotals: false,
    showInActiveList: false,
    isClosingState: true,
    isCancelled: false,
    order: 9,
  },
  {
    id: "annullato",
    label: "Annullato",
    color: "#be123c",
    badgeClass: "bg-rose-700 text-white",
    countInFutureTotals: false,
    showInActiveList: false,
    isClosingState: true,
    isCancelled: true,
    order: 10,
  },
];

export function normalizeTripStatuses(rawStatuses) {
  const list = Array.isArray(rawStatuses) && rawStatuses.length > 0
    ? rawStatuses
    : DEFAULT_TRIP_STATUSES;

  const hasCancelled = list.some(
    (s) => s?.isCancelled || String(s?.label || "").trim().toLowerCase() === "annullato"
  );

  const merged = hasCancelled
    ? list
    : [
        ...list,
        {
          id: "annullato",
          label: "Annullato",
          color: "#be123c",
          badgeClass: "bg-rose-700 text-white",
          countInFutureTotals: false,
          showInActiveList: false,
          isClosingState: true,
          isCancelled: true,
          order: list.length,
        },
      ];

  return [...merged]
    .map((s, idx) => {
      const isClosingState = Boolean(s?.isClosingState);
      const isCancelled = Boolean(s?.isCancelled);
      const isClosingOrCancelled = isClosingState || isCancelled;
      return {
        id: s.id || `st_${idx}`,
        label: String(s.label || "").trim() || `Stato ${idx + 1}`,
        color: s.color || "#475569",
        badgeClass: s.badgeClass || "",
        countInFutureTotals: isClosingOrCancelled ? false : Boolean(s.countInFutureTotals),
        showInActiveList: isClosingOrCancelled ? false : s.showInActiveList !== false,
        isClosingState,
        isCancelled,
        order: typeof s.order === "number" ? s.order : idx,
      };
    })
    .sort((a, b) => a.order - b.order);
}

export function findTripStatusMeta(trip, statuses = DEFAULT_TRIP_STATUSES) {
  const list = normalizeTripStatuses(statuses);
  const statusId = String(trip?.statoId || "").trim().toLowerCase();
  const statusLabel = String(trip?.stato || "").trim().toLowerCase();

  const found = list.find(
    (s) =>
      (statusId && s.id.toLowerCase() === statusId) ||
      (statusLabel && s.label.toLowerCase() === statusLabel)
  );

  if (found) return found;

  if (Boolean(trip?.annullato) || statusLabel === "annullato") {
    return (
      list.find((s) => s.isCancelled) || {
        id: "annullato",
        label: "Annullato",
        color: "#be123c",
        countInFutureTotals: false,
        showInActiveList: false,
        isClosingState: true,
        isCancelled: true,
      }
    );
  }

  return list[0];
}

export function isTripCancelledByMeta(trip, statuses = DEFAULT_TRIP_STATUSES) {
  return Boolean(findTripStatusMeta(trip, statuses)?.isCancelled);
}

export function isTripShownInActiveList(trip, statuses = DEFAULT_TRIP_STATUSES) {
  const meta = findTripStatusMeta(trip, statuses);
  return !meta.isCancelled && meta.showInActiveList !== false;
}

export function isTripCountedInFutureTotals(trip, statuses = DEFAULT_TRIP_STATUSES) {
  if (Boolean(trip?.pagato) || Boolean(trip?.chiuso)) return false;
  const meta = findTripStatusMeta(trip, statuses);
  if (meta.isCancelled) return false;
  return Boolean(meta.countInFutureTotals);
}

export async function loadOrInitTripStatuses(db, user) {
  const ref = userConfigDoc(db, "settings", user.uid, "trip_statuses");
  const snap = await getDoc(ref);
  if (snap.exists() && Array.isArray(snap.data()?.items)) {
    return normalizeTripStatuses(snap.data().items);
  }
  const now = Timestamp.now();
  const author = getAuthorName(user);
  const items = normalizeTripStatuses(DEFAULT_TRIP_STATUSES);
  await setDoc(
    ref,
    {
      items,
      schemaVersion: 15,
      creato_da: user.uid,
      autore_nome: author,
      updatedAt: now,
    },
    { merge: true }
  );
  return items;
}

export async function saveTripStatuses(db, user, items) {
  const normalized = normalizeTripStatuses(
    items.map((it, idx) => ({ ...it, order: idx }))
  );
  const now = Timestamp.now();
  const author = getAuthorName(user);
  await setDoc(
    userConfigDoc(db, "settings", user.uid, "trip_statuses"),
    {
      items: normalized,
      schemaVersion: 15,
      creato_da: user.uid,
      autore_nome: author,
      updatedAt: now,
    },
    { merge: true }
  );
  return normalized;
}

export async function backupAndMigrateTripStatuses(db, user, statuses = DEFAULT_TRIP_STATUSES) {
  if (!user) return { backedUp: 0, migrated: 0 };
  const normalizedStatuses = normalizeTripStatuses(statuses);

  const [plannedSnap, unifiedSnap] = await Promise.all([
    getDocs(userQuery(db, "planned_trips", user.uid)),
    getDocs(userQuery(db, "trips_unified", user.uid)),
  ]);

  const plannedDocs = plannedSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const unifiedDocs = unifiedSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const now = Timestamp.now();
  const author = getAuthorName(user);

  await setDoc(
    userConfigDoc(db, "settings", user.uid, "trips_backup_15"),
    {
      backedUpAt: now,
      planned_trips: plannedDocs,
      trips_unified: unifiedDocs,
      statuses: normalizedStatuses,
      creato_da: user.uid,
      autore_nome: author,
    },
    { merge: true }
  );

  let migrated = 0;
  const batch = writeBatch(db);

  for (const p of plannedDocs) {
    const meta = findTripStatusMeta(p, normalizedStatuses);
    if (p.statoId !== meta.id || Boolean(p.annullato) !== Boolean(meta.isCancelled)) {
      batch.update(doc(db, "planned_trips", p.id), {
        stato: meta.label,
        statoId: meta.id,
        annullato: Boolean(meta.isCancelled),
        updatedAt: now,
      });
      migrated++;
    }
  }

  for (const u of unifiedDocs) {
    const meta = findTripStatusMeta(u, normalizedStatuses);
    if (u.statoId !== meta.id || Boolean(u.annullato) !== Boolean(meta.isCancelled)) {
      batch.update(doc(db, "trips_unified", u.id), {
        stato: meta.label,
        statoId: meta.id,
        annullato: Boolean(meta.isCancelled),
        updatedAt: now,
      });
      migrated++;
    }
  }

  if (migrated > 0) {
    await batch.commit();
  }

  return { backedUp: plannedDocs.length + unifiedDocs.length, migrated };
}

export async function rollbackTripStatusesFromBackup(db, user) {
  if (!user) return { restored: 0 };
  const backupSnap = await getDoc(userConfigDoc(db, "settings", user.uid, "trips_backup_15"));
  if (!backupSnap.exists()) {
    throw new Error("Nessun backup Passo 15 trovato.");
  }

  const data = backupSnap.data();
  const plannedList = Array.isArray(data.planned_trips) ? data.planned_trips : [];
  const unifiedList = Array.isArray(data.trips_unified) ? data.trips_unified : [];
  const now = Timestamp.now();
  let restored = 0;

  const batch = writeBatch(db);
  for (const p of plannedList) {
    if (!p?.id) continue;
    const { id, ...rest } = p;
    batch.set(doc(db, "planned_trips", id), { ...rest, updatedAt: now }, { merge: false });
    restored++;
  }
  for (const u of unifiedList) {
    if (!u?.id) continue;
    const { id, ...rest } = u;
    batch.set(doc(db, "trips_unified", id), { ...rest, updatedAt: now }, { merge: false });
    restored++;
  }

  if (restored > 0) {
    await batch.commit();
  }
  return { restored };
}

export async function cancelTripWithMeta(db, user, collectionName, trip, reason, cancelDateIso, statuses) {
  const cancelledMeta =
    normalizeTripStatuses(statuses).find((s) => s.isCancelled) || {
      id: "annullato",
      label: "Annullato",
      isCancelled: true,
    };

  const now = Timestamp.now();
  const author = getAuthorName(user);
  const previousStato = trip.stato || "Idea";
  const previousStatoId = trip.statoId || "";

  await updateDoc(doc(db, collectionName, trip.id), {
    previousStato,
    previousStatoId,
    stato: cancelledMeta.label,
    statoId: cancelledMeta.id,
    annullato: true,
    motivoAnnullamento: String(reason || "").trim(),
    dataAnnullamento: cancelDateIso || new Date().toISOString().slice(0, 10),
    annullatoDa: author,
    updatedAt: now,
  });
}

export async function restoreCancelledTrip(db, user, collectionName, trip, statuses) {
  const normalized = normalizeTripStatuses(statuses);
  const fallbackActive =
    normalized.find((s) => !s.isCancelled && s.showInActiveList !== false) || {
      id: "idea",
      label: "Idea",
    };

  const targetLabel = trip.previousStato || fallbackActive.label;
  const targetMeta =
    normalized.find(
      (s) =>
        (trip.previousStatoId && s.id === trip.previousStatoId) ||
        s.label.toLowerCase() === String(targetLabel).toLowerCase()
    ) || fallbackActive;

  await updateDoc(doc(db, collectionName, trip.id), {
    stato: targetMeta.label,
    statoId: targetMeta.id,
    annullato: false,
    ripristinatoAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  });
}

export function sumFutureTripsDeposit(trips = [], statuses = DEFAULT_TRIP_STATUSES) {
  return round2(
    (trips || [])
      .filter((t) => {
        const src = String(t?.fontePagamento || t?.siPagaDa || "").toLowerCase();
        return src.includes("deposito") && isTripCountedInFutureTotals(t, statuses);
      })
      .reduce((sum, t) => {
        const est = Number(t?.costoStimato || 0);
        const acc = Number(t?.acconto ?? t?.accontoPagato ?? 0);
        return sum + Math.max(0, est - acc);
      }, 0)
  );
}


export async function backupAndRepairClosingStatuses(db, user, currentStatuses = DEFAULT_TRIP_STATUSES) {
  if (!user?.uid) return { backedUp: 0, fixedCount: 0, items: normalizeTripStatuses(currentStatuses) };
  const ref = userConfigDoc(db, "settings", user.uid, "trip_statuses");
  const snap = await getDoc(ref);
  const existingItems = snap.exists() && Array.isArray(snap.data()?.items)
    ? snap.data().items
    : currentStatuses;

  const now = Timestamp.now();
  const author = getAuthorName(user);

  await setDoc(
    userConfigDoc(db, "settings", user.uid, "trips_backup_25"),
    {
      backedUpAt: now,
      creato_da: user.uid,
      autore_nome: author,
      items: existingItems,
    },
    { merge: true }
  );

  let fixedCount = 0;
  const repaired = normalizeTripStatuses(
    (existingItems || []).map((st, idx) => {
      const isClosingOrCancelled = Boolean(st?.isClosingState) || Boolean(st?.isCancelled);
      if (isClosingOrCancelled && (st?.showInActiveList !== false || st?.countInFutureTotals !== false)) {
        fixedCount++;
      }
      return {
        ...st,
        order: typeof st?.order === "number" ? st.order : idx,
        showInActiveList: isClosingOrCancelled ? false : st?.showInActiveList !== false,
        countInFutureTotals: isClosingOrCancelled ? false : Boolean(st?.countInFutureTotals),
      };
    })
  );

  if (fixedCount > 0 || !snap.exists()) {
    await setDoc(
      ref,
      {
        items: repaired,
        schemaVersion: 25,
        creato_da: user.uid,
        autore_nome: author,
        updatedAt: now,
      },
      { merge: true }
    );
  }

  return { backedUp: existingItems.length, fixedCount, items: repaired };
}
