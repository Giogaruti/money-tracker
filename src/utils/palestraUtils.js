import { doc, getDoc, setDoc, Timestamp } from "firebase/firestore";
import { userConfigDoc } from "./userScope";
import { getAuthorName, resolveAuthorDisplay } from "./authUser";

export function createInitialPalestraScheda() {
  return {
    schemaVersion: 1,
    tipi: [],
  };
}

/**
 * Carica la scheda palestra da Firestore (`settings/{uid}_palestra_scheda`).
 * Se non esiste ancora, inizializza un documento vuoto senza schede/esercizi hardcoded.
 */
export async function loadOrInitPalestraScheda(db, user) {
  const ref = userConfigDoc(db, "settings", user.uid, "palestra_scheda");
  const snap = await getDoc(ref);
  if (snap.exists() && Array.isArray(snap.data().tipi)) {
    return snap.data();
  }
  const initial = {
    ...createInitialPalestraScheda(),
    creato_da: user.uid,
    autore_nome: getAuthorName(user),
    updatedAt: Timestamp.now(),
  };
  await setDoc(ref, initial, { merge: true });
  return initial;
}

export function formatIsoDateIt(iso) {
  if (!iso) return "—";
  const parts = String(iso).split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatTimeHmIt(val) {
  if (!val) return "";
  let d = null;
  if (typeof val?.toDate === "function") d = val.toDate();
  else if (typeof val?.seconds === "number") d = new Date(val.seconds * 1000);
  else d = new Date(val);
  if (!d || Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}

export function formatSetsInline(serie = []) {
  if (!Array.isArray(serie) || serie.length === 0) return "Fatto (senza serie)";
  return serie
    .map((s, idx) => {
      const r = s.reps !== "" && s.reps !== null && s.reps !== undefined ? s.reps : "—";
      const k = s.kg !== "" && s.kg !== null && s.kg !== undefined ? `${s.kg} kg` : "0 kg";
      return `S${idx + 1}: ${r}×${k}`;
    })
    .join(" | ");
}

/**
 * Restituisce SOLO allenamenti conclusi (mai bozze / in corso).
 * I documenti storici senza campo `stato` sono trattati come conclusi.
 */
export function getCompletedWorkouts(workouts = []) {
  return (Array.isArray(workouts) ? workouts : []).filter(
    (w) => w && w.stato !== "in_corso" && w.stato !== "bozza"
  );
}

export function getLatestWorkoutForType(workouts = [], tipoId, excludeWorkoutId = null) {
  const completed = getCompletedWorkouts(workouts);
  return (
    [...completed]
      .filter((w) => w.tipoId === tipoId && w.id !== excludeWorkoutId)
      .sort((a, b) => {
        const cmp = String(b.data || "").localeCompare(String(a.data || ""));
        if (cmp !== 0) return cmp;
        const msA = a.createdAt?.seconds || 0;
        const msB = b.createdAt?.seconds || 0;
        return msB - msA;
      })[0] || null
  );
}

export function getAllRecordedExerciseNames(workouts = []) {
  const completed = getCompletedWorkouts(workouts);
  const set = new Set();
  completed.forEach((w) => {
    (w.esercizi || []).forEach((ex) => {
      if (ex.fatto && ex.nome && String(ex.nome).trim()) {
        set.add(String(ex.nome).trim());
      }
    });
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, "it"));
}

export function computeExerciseHistory(workouts = [], exerciseName = "") {
  const completed = getCompletedWorkouts(workouts);
  const target = String(exerciseName || "").trim().toLowerCase();
  if (!target) return { rows: [], summary: null };

  const rows = [];
  completed.forEach((w) => {
    const matched = (w.esercizi || []).find(
      (ex) => ex.fatto && String(ex.nome || "").trim().toLowerCase() === target
    );
    if (!matched) return;

    const serie = Array.isArray(matched.serie) ? matched.serie : [];
    let maxKg = 0;
    let totalReps = 0;
    let volume = 0;

    serie.forEach((s) => {
      const reps = Number(s.reps) || 0;
      const kg = Number(s.kg) || 0;
      if (kg > maxKg) maxKg = kg;
      totalReps += reps;
      volume += reps * kg;
    });

    rows.push({
      workoutId: w.id,
      data: w.data || "",
      dataLabel: formatIsoDateIt(w.data),
      tipoNome: w.tipoNome || "",
      serie,
      serieLabel: formatSetsInline(serie),
      maxKg: Math.round(maxKg * 100) / 100,
      totalReps: Math.round(totalReps * 100) / 100,
      volume: Math.round(volume * 100) / 100,
      nota: matched.nota || "",
    });
  });

  rows.sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));

  let summary = null;
  if (rows.length > 0) {
    const first = rows[0];
    const last = rows[rows.length - 1];
    summary = {
      sessionsCount: rows.length,
      firstDate: first.dataLabel,
      lastDate: last.dataLabel,
      firstMaxKg: first.maxKg,
      lastMaxKg: last.maxKg,
      diffMaxKg: Math.round((last.maxKg - first.maxKg) * 100) / 100,
      firstTotalReps: first.totalReps,
      lastTotalReps: last.totalReps,
      diffTotalReps: Math.round((last.totalReps - first.totalReps) * 100) / 100,
      lastVolume: last.volume,
    };
  }

  return { rows, summary };
}

export function formatPalestraPlainText(scheda, workouts = []) {
  const completed = getCompletedWorkouts(workouts);
  const now = new Date();
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthCount = completed.filter((w) => String(w.data || "").startsWith(monthPrefix)).length;
  const tipi = Array.isArray(scheda?.tipi) ? scheda.tipi : [];

  const lines = [
    "PALESTRA (#/palestra)",
    `- Allenamenti conclusi nel mese corrente: ${monthCount}`,
    ...(tipi.length === 0
      ? ["- Nessun tipo di allenamento configurato."]
      : tipi.map((t) => {
          const latest = getLatestWorkoutForType(completed, t.id);
          return latest
            ? `- Ultimo "${t.nome}": ${formatIsoDateIt(latest.data)} (da ${resolveAuthorDisplay(latest)})`
            : `- Ultimo "${t.nome}": nessun allenamento registrato`;
        })),
  ];
  return lines.join("\n");
}