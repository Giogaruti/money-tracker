import {
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  Timestamp,
} from "firebase/firestore";
import { userQuery } from "./userScope";
import { getAuthorName } from "./authUser";
import { DEFAULT_TRIP_STATUSES } from "./tripStatusesUtils";
import { normalizePaymentSource } from "./tripsUnifiedUtils";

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
