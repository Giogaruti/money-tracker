import { doc, getDoc, setDoc, Timestamp } from "firebase/firestore";
import { userQuery, userConfigDoc, userCheckinDocId } from "./userScope";
import { getAuthorName, resolveAuthorDisplay } from "./authUser";

export function createInitialPalestraScheda() {
  return {
    schemaVersion: 1,
    tipi: [
      {
        id: "tipo_giorno_1",
        nome: "Giorno 1: Petto e Schiena",
        esercizi: [
          {
            id: "ex_lat_machine",
            nome: "Lat Machine presa larga",
            serie: 4,
            ripetizioni: "10-12",
            recupero: "2 min",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_pulley_basso",
            nome: "Pulley basso presa stretta",
            serie: 3,
            ripetizioni: "10-12",
            recupero: "2 min",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_panca_piana",
            nome: "Panca piana",
            serie: 4,
            ripetizioni: "8-10",
            recupero: "2 min",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_tricep_pushdown",
            nome: "Tricep pushdown",
            serie: 3,
            ripetizioni: "12-14",
            recupero: "1 min e 30",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_curl_ez",
            nome: "Curl in piedi con bilanciere EZ",
            serie: 3,
            ripetizioni: "10-12",
            recupero: "2 min",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_leg_raises_g1",
            nome: "Leg Raises",
            serie: 3,
            ripetizioni: "20",
            recupero: "2 min",
            nota: "progressione verso la spalliera",
            senzaSerie: false,
          },
          {
            id: "ex_plank_g1",
            nome: "Plank",
            serie: 3,
            ripetizioni: "40 sec",
            recupero: "2 min",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_stretching_g1",
            nome: "Stretching generale",
            serie: 0,
            ripetizioni: "",
            recupero: "",
            nota: "In coda all'allenamento",
            senzaSerie: true,
          },
        ],
      },
      {
        id: "tipo_giorno_2",
        nome: "Giorno 2: Gambe e Spalle",
        esercizi: [
          {
            id: "ex_squat",
            nome: "Squat con bilancere",
            serie: 4,
            ripetizioni: "10-12",
            recupero: "2 min e 30",
            nota: "in dropset",
            senzaSerie: false,
          },
          {
            id: "ex_leg_curl",
            nome: "Leg Curl",
            serie: 3,
            ripetizioni: "10-12",
            recupero: "2 min",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_military_press",
            nome: "Military Press",
            serie: 4,
            ripetizioni: "10-12",
            recupero: "2 min e 30",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_alzate_laterali",
            nome: "Alzate laterali",
            serie: 3,
            ripetizioni: "12",
            recupero: "2 min",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_face_pull",
            nome: "Rear delt Face pull",
            serie: 3,
            ripetizioni: "12-16",
            recupero: "1 min e 30",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_leg_raises_g2",
            nome: "Leg Raises",
            serie: 3,
            ripetizioni: "20",
            recupero: "2 min",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_plank_g2",
            nome: "Plank",
            serie: 3,
            ripetizioni: "40 sec",
            recupero: "2 min",
            nota: "",
            senzaSerie: false,
          },
          {
            id: "ex_stretching_g2",
            nome: "Stretching generale",
            serie: 0,
            ripetizioni: "",
            recupero: "",
            nota: "In coda all'allenamento",
            senzaSerie: true,
          },
        ],
      },
    ],
  };
}

/**
 * Carica la scheda palestra da Firestore (`settings/palestra_scheda`).
 * Se non esiste ancora, scrive la scheda iniziale StayUp Palestre su Firestore una sola volta.
 */
export async function loadOrInitPalestraScheda(db, user) {
  const ref = userConfigDoc(db, "settings", user.uid, "palestra_scheda");
  const snap = await getDoc(ref);
  if (snap.exists() && Array.isArray(snap.data().tipi)) {
    return snap.data();
  }
  const initial = {
    ...createInitialPalestraScheda(),
    creato_da: user.uid, autore_nome: getAuthorName(user),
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

export function getLatestWorkoutForType(workouts = [], tipoId, excludeWorkoutId = null) {
  return (
    [...workouts]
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
  const set = new Set();
  workouts.forEach((w) => {
    (w.esercizi || []).forEach((ex) => {
      if (ex.fatto && ex.nome && String(ex.nome).trim()) {
        set.add(String(ex.nome).trim());
      }
    });
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, "it"));
}

export function computeExerciseHistory(workouts = [], exerciseName = "") {
  const target = String(exerciseName || "").trim().toLowerCase();
  if (!target) return { rows: [], summary: null };

  const rows = [];
  workouts.forEach((w) => {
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

  // Ordine cronologico crescente per grafico e confronto primo -> ultimo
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
  const now = new Date();
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthCount = workouts.filter((w) => String(w.data || "").startsWith(monthPrefix)).length;
  const tipi = Array.isArray(scheda?.tipi) ? scheda.tipi : [];

  const lines = [
    "PALESTRA (#/palestra)",
    `- Allenamenti nel mese corrente: ${monthCount}`,
    ...(tipi.length === 0
      ? ["- Nessun tipo di allenamento configurato."]
      : tipi.map((t) => {
          const latest = getLatestWorkoutForType(workouts, t.id);
          return latest
            ? `- Ultimo "${t.nome}": ${formatIsoDateIt(latest.data)} (da ${resolveAuthorDisplay(latest)})`
            : `- Ultimo "${t.nome}": nessun allenamento registrato`;
        })),
  ];
  return lines.join("\n");
}


