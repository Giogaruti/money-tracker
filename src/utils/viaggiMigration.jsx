import { collection, doc, getDoc, setDoc, addDoc, updateDoc, Timestamp } from "firebase/firestore";
import { userConfigDoc } from "./userScope";
import { getAuthorName } from "./authUser";
import { normalizeDescription } from "./duplicateUtils";
import { normalizePaymentSource, normalizeTripState } from "./viaggiUtils";

const COMPLETED_TRIP_NAMES = ["copenhagen", "polonia", "stoccolma", "balcani"];

export function createBackupSnapshot(plannedTrips = [], vacations = [], transactions = []) {
  return {
    exportedAt: new Date().toISOString(),
    schema: "step55_viaggi_backup_v1",
    counts: {
      planned_trips: plannedTrips.length,
      vacations: vacations.length,
      transactions: transactions.length,
    },
    planned_trips: plannedTrips,
    vacations,
    transactions,
  };
}

export async function runViaggiUnificationMigration({
  db,
  user,
  plannedTrips = [],
  vacations = [],
  transactions = [],
}) {
  if (!user) throw new Error("Utente non autenticato");
  const now = Timestamp.now();
  const author = getAuthorName(user);

  const backupRef = userConfigDoc(db, "settings", user.uid, "viaggi_backup_step55");
  const existingBackup = await getDoc(backupRef);
  if (!existingBackup.exists()) {
    await setDoc(backupRef, {
      ...createBackupSnapshot(plannedTrips, vacations, transactions),
      creato_da: user.uid,
      autore_nome: author,
      createdAt: now,
    });
  }

  const unifiedRef = collection(db, "viaggi");
  const byNormName = new Map();

  for (const vac of vacations) {
    const norm = normalizeDescription(vac.name || "");
    const isCompleted = COMPLETED_TRIP_NAMES.some((k) => norm.includes(k));
    const isMontagna = norm.includes("montagna");
    const docId = vac.id;
    const tripData = {
      nome: isMontagna ? "Montagna Val di Fassa" : vac.name,
      startDate: vac.startDate || "",
      endDate: vac.endDate || "",
      quando: vac.quando || (vac.startDate ? `${vac.startDate}${vac.endDate ? ` - ${vac.endDate}` : ""}` : ""),
      costoStimato: isMontagna ? 1000 : Number(vac.costoStimato || 0),
      costoTetto: vac.costoTetto ?? null,
      siPagaDa: isMontagna ? "Deposito o BBVA" : normalizePaymentSource(vac.siPagaDa || "BBVA"),
      stato: isCompleted ? "Conclusa" : isMontagna ? "Prenotata" : normalizeTripState(vac.stato, vac),
      meseProiezione: isMontagna ? "2026-12" : vac.meseProiezione || "",
      note: vac.note || "",
      legacyVacationId: vac.id,
      legacyPlannedTripId: "",
      sourceIdeaId: vac.sourceIdeaId || "",
      allegati: Array.isArray(vac.allegati) ? vac.allegati : [],
      userId: vac.userId || user.uid,
      creato_da: vac.creato_da || user.uid,
      autore_nome: vac.autore_nome || author,
      createdAt: vac.createdAt || now,
      updatedAt: now,
    };
    await setDoc(doc(unifiedRef, docId), tripData, { merge: true });
    byNormName.set(isMontagna ? "montagna val di fassa" : norm, { id: docId, ...tripData });
  }

  for (const pt of plannedTrips) {
    const norm = normalizeDescription(pt.nome || "");
    const isMontagna = norm.includes("montagna");
    const key = isMontagna ? "montagna val di fassa" : norm;
    const existing = byNormName.get(key);

    if (existing) {
      await updateDoc(doc(unifiedRef, existing.id), {
        nome: isMontagna ? "Montagna Val di Fassa" : existing.nome,
        quando: pt.quando || existing.quando || "",
        costoStimato: isMontagna ? 1000 : Number(pt.costoStimato || existing.costoStimato || 0),
        costoTetto: pt.costoTetto ?? existing.costoTetto ?? null,
        siPagaDa: normalizePaymentSource(pt.siPagaDa || existing.siPagaDa),
        stato: isMontagna ? "Prenotata" : existing.stato,
        meseProiezione: pt.meseProiezione || existing.meseProiezione || "",
        note: pt.note || existing.note || "",
        legacyPlannedTripId: pt.id,
        sourceIdeaId: pt.sourceIdeaId || existing.sourceIdeaId || "",
        allegati: Array.isArray(pt.allegati) && pt.allegati.length > 0 ? pt.allegati : existing.allegati || [],
        updatedAt: now,
      });
      if (isMontagna && existing.legacyVacationId) {
        const linkedTxs = transactions.filter((t) => t.vacationId === existing.legacyVacationId);
        for (const tx of linkedTxs) {
          if (tx.vacationId !== existing.id) {
            await updateDoc(doc(db, "transactions", tx.id), { vacationId: existing.id });
          }
        }
      }
    } else {
      const isCompleted = COMPLETED_TRIP_NAMES.some((k) => norm.includes(k));
      const state = isCompleted
        ? "Conclusa"
        : normalizeTripState(pt.stato, { startDate: pt.startDate, endDate: pt.endDate });
      const newDoc = {
        nome: pt.nome,
        startDate: pt.startDate || "",
        endDate: pt.endDate || "",
        quando: pt.quando || "",
        costoStimato: Number(pt.costoStimato || 0),
        costoTetto: pt.costoTetto ?? null,
        siPagaDa: normalizePaymentSource(pt.siPagaDa),
        stato: state,
        meseProiezione: pt.meseProiezione || "",
        note: pt.note || "",
        legacyVacationId: pt.linkedVacationId || "",
        legacyPlannedTripId: pt.id,
        sourceIdeaId: pt.sourceIdeaId || "",
        allegati: Array.isArray(pt.allegati) ? pt.allegati : [],
        userId: pt.userId || user.uid,
        creato_da: pt.creato_da || user.uid,
        autore_nome: pt.autore_nome || author,
        createdAt: pt.createdAt || now,
        updatedAt: now,
      };
      await setDoc(doc(unifiedRef, pt.id), newDoc, { merge: true });
      byNormName.set(key, { id: pt.id, ...newDoc });
    }
  }

  return { ok: true, count: byNormName.size };
}
