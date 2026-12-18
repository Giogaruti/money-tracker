import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { userQuery, userConfigDoc } from "../utils/userScope";
import { db } from "../firebase/config";
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  setDoc,
  onSnapshot,
  Timestamp,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import {
  Plus,
  Save,
  Trash2,
  Edit2,
  ArrowUp,
  ArrowDown,
  TrendingUp,
  CheckCircle2,
  ClipboardList,
  Settings2,
  X,
  RotateCcw,
  Play,
  AlertTriangle,
  Check,
} from "lucide-react";
import { getAuthorName, resolveAuthorDisplay } from "../utils/authUser";
import { getSectionName } from "../utils/sectionsConfig";
import LastUpdatedBar from "./LastUpdatedBar";
import { SectionIcon } from "./BrandIcons";
import PalestraAnalisi from "./PalestraAnalisi";
import {
  loadOrInitPalestraScheda,
  formatIsoDateIt,
  formatTimeHmIt,
  formatSetsInline,
  getCompletedWorkouts,
  getLatestWorkoutForType,
} from "../utils/palestraUtils";

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

function toMillisSafe(val) {
  if (!val) return 0;
  if (typeof val?.toMillis === "function") return val.toMillis();
  if (typeof val?.seconds === "number") return val.seconds * 1000;
  if (val instanceof Date) return val.getTime();
  const parsed = new Date(val).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function normalizeSeriesFromWorkout(serie = [], prefilled = false) {
  if (!Array.isArray(serie)) return [];
  return serie.map((s) => ({
    reps: s?.reps === "" || s?.reps === null || s?.reps === undefined ? "" : String(s.reps),
    kg: s?.kg === "" || s?.kg === null || s?.kg === undefined ? "" : String(s.kg),
    prefilled: Boolean(prefilled),
  }));
}

function buildLogExercisesFromType(tipoObj, existingWorkout = null, latestWorkout = null) {
  const schedaExercises = Array.isArray(tipoObj?.esercizi) ? tipoObj.esercizi : [];
  const usedPrevIndexes = new Set();

  const mappedScheda = schedaExercises.map((ex) => {
    if (existingWorkout) {
      const prevIdx = (existingWorkout.esercizi || []).findIndex(
        (e, idx) =>
          !usedPrevIndexes.has(idx) &&
          ((ex.id && e.esercizioId === ex.id) || e.nome === ex.nome)
      );
      const prev = prevIdx >= 0 ? existingWorkout.esercizi[prevIdx] : null;
      if (prevIdx >= 0) usedPrevIndexes.add(prevIdx);

      const latestMatch = latestWorkout?.esercizi?.find(
        (le) => (ex.id && le.esercizioId === ex.id) || le.nome === ex.nome
      );

      if (prev) {
        return {
          esercizioId: ex.id,
          nome: ex.nome,
          senzaSerie: Boolean(ex.senzaSerie),
          previste: ex.senzaSerie
            ? "Senza serie"
            : `${ex.serie}×${ex.ripetizioni}${ex.recupero ? ` • rec ${ex.recupero}` : ""}`,
          notaScheda: ex.nota || "",
          fatto: Boolean(prev.fatto),
          serie: normalizeSeriesFromWorkout(prev.serie, false),
          nota: prev.nota || "",
          lastSerie: Array.isArray(latestMatch?.serie) ? latestMatch.serie : [],
          lastDate: latestWorkout?.data || "",
        };
      }
    }

    const latestMatch = latestWorkout?.esercizi?.find(
      (le) => le.fatto && ((ex.id && le.esercizioId === ex.id) || le.nome === ex.nome)
    );

    if (latestMatch && !ex.senzaSerie) {
      const hasLastSets = Array.isArray(latestMatch.serie) && latestMatch.serie.length > 0;
      const targetSetsCount = Math.max(1, Number(ex.serie) || latestMatch.serie?.length || 3);
      const prefilledSerie = Array.from({ length: targetSetsCount }, (_, idx) => {
        const s = hasLastSets ? latestMatch.serie[idx] : null;
        if (s) {
          return {
            reps: s.reps === "" || s.reps === null || s.reps === undefined ? "" : String(s.reps),
            kg: s.kg === "" || s.kg === null || s.kg === undefined ? "" : String(s.kg),
            prefilled: true,
          };
        }
        return { reps: "", kg: "", prefilled: false };
      });

      return {
        esercizioId: ex.id,
        nome: ex.nome,
        senzaSerie: false,
        previste: `${ex.serie}×${ex.ripetizioni}${ex.recupero ? ` • rec ${ex.recupero}` : ""}`,
        notaScheda: ex.nota || "",
        fatto: true,
        serie: prefilledSerie,
        nota: "",
        lastSerie: hasLastSets ? latestMatch.serie : [],
        lastDate: latestWorkout?.data || "",
      };
    }

    const numSets = ex.senzaSerie ? 0 : Math.max(1, Number(ex.serie) || 3);
    const defaultSerie = Array.from({ length: numSets }, () => ({
      reps: "",
      kg: "",
      prefilled: false,
    }));

    return {
      esercizioId: ex.id,
      nome: ex.nome,
      senzaSerie: Boolean(ex.senzaSerie),
      previste: ex.senzaSerie
        ? "Senza serie"
        : `${ex.serie}×${ex.ripetizioni}${ex.recupero ? ` • rec ${ex.recupero}` : ""}`,
      notaScheda: ex.nota || "",
      fatto: false,
      serie: defaultSerie,
      nota: "",
      lastSerie: Array.isArray(latestMatch?.serie) ? latestMatch.serie : [],
      lastDate: latestWorkout?.data || "",
    };
  });

  if (existingWorkout) {
    const extraPrev = (existingWorkout.esercizi || [])
      .filter((_, idx) => !usedPrevIndexes.has(idx))
      .map((prev) => ({
        esercizioId: prev.esercizioId || `extra_${Date.now()}`,
        nome: prev.nome,
        senzaSerie: !Array.isArray(prev.serie) || prev.serie.length === 0,
        previste: "Extra",
        notaScheda: "",
        fatto: Boolean(prev.fatto),
        serie: normalizeSeriesFromWorkout(prev.serie, false),
        nota: prev.nota || "",
        lastSerie: [],
        lastDate: "",
      }));
    return [...mappedScheda, ...extraPrev];
  }

  return mappedScheda;
}

function buildEmptyExercisesFromType(tipoObj) {
  const schedaExercises = Array.isArray(tipoObj?.esercizi) ? tipoObj.esercizi : [];
  return schedaExercises.map((ex) => {
    const numSets = ex.senzaSerie ? 0 : Math.max(1, Number(ex.serie) || 3);
    return {
      esercizioId: ex.id,
      nome: ex.nome,
      senzaSerie: Boolean(ex.senzaSerie),
      previste: ex.senzaSerie
        ? "Senza serie"
        : `${ex.serie}×${ex.ripetizioni}${ex.recupero ? ` • rec ${ex.recupero}` : ""}`,
      notaScheda: ex.nota || "",
      fatto: false,
      serie: Array.from({ length: numSets }, () => ({
        reps: "",
        kg: "",
        prefilled: false,
      })),
      nota: "",
      lastSerie: [],
      lastDate: "",
    };
  });
}

function sanitizeExercisesForSave(logExercises = []) {
  return (Array.isArray(logExercises) ? logExercises : []).map((ex) => ({
    esercizioId: ex.esercizioId,
    nome: ex.nome,
    senzaSerie: Boolean(ex.senzaSerie),
    previste: ex.previste || "",
    notaScheda: ex.notaScheda || "",
    fatto: Boolean(ex.fatto),
    serie:
      ex.fatto && !ex.senzaSerie
        ? (ex.serie || []).map((s) => ({
            reps: s.reps === "" ? "" : Number(s.reps),
            kg: s.kg === "" ? 0 : Number(s.kg),
            prefilled: Boolean(s.prefilled),
          }))
        : [],
    nota: (ex.nota || "").trim(),
  }));
}

export default function Palestra({ initialSubTab = "allenamento", brand = null }) {
  const auth = getAuth();
  const user = auth.currentUser;

  const [scheda, setScheda] = useState(null);
  const [workouts, setWorkouts] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [subTab, setSubTabState] = useState(initialSubTab || "allenamento");
  const [selectedTipoId, setSelectedTipoId] = useState("");
  const [statusBanner, setStatusBanner] = useState("");

  // Form registra / modifica allenamento
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [editingWorkoutId, setEditingWorkoutId] = useState(null);
  const [activeDraftId, setActiveDraftId] = useState(null);
  const [draftStartedAt, setDraftStartedAt] = useState(null);
  const [logDate, setLogDate] = useState(new Date().toISOString().split("T")[0]);
  const [logTipoId, setLogTipoId] = useState("");
  const [logExercises, setLogExercises] = useState([]);
  const [logGeneralNote, setLogGeneralNote] = useState("");
  const [newExerciseName, setNewExerciseName] = useState("");
  const [savingLog, setSavingLog] = useState(false);
  const [draftSaveState, setDraftSaveState] = useState("");

  // Dialog conflitto bozza esistente
  const [pendingNewTipoId, setPendingNewTipoId] = useState(null);
  const [isDraftConflictOpen, setIsDraftConflictOpen] = useState(false);

  // Gestione scheda
  const [newTipoName, setNewTipoName] = useState("");
  const [savingScheda, setSavingScheda] = useState(false);

  const autosaveTimerRef = useRef(null);
  const hydratedDraftRef = useRef(false);

  const setSubTab = (tab) => {
    setSubTabState(tab);
    if (tab === "analisi" && window.location.hash !== "#/palestra/analisi") {
      window.location.hash = "#/palestra/analisi";
    } else if (tab !== "analisi" && window.location.hash === "#/palestra/analisi") {
      window.location.hash = "#/palestra";
    }
  };

  useEffect(() => {
    if (initialSubTab === "analisi") setSubTabState("analisi");
    else if (initialSubTab === "allenamento") setSubTabState("allenamento");
  }, [initialSubTab]);

  useEffect(() => {
    if (!user) return;
    let mounted = true;

    loadOrInitPalestraScheda(db, user).catch((err) =>
      console.error("Errore init palestra_scheda:", err)
    );

    const unsubScheda = onSnapshot(
      userConfigDoc(db, "settings", user.uid, "palestra_scheda"),
      (snap) => {
        if (!mounted) return;
        if (snap.exists()) {
          const data = snap.data();
          setScheda(data);
          if (Array.isArray(data.tipi) && data.tipi.length > 0) {
            setSelectedTipoId((prev) =>
              prev && data.tipi.some((t) => t.id === prev) ? prev : data.tipi[0].id
            );
          }
        }
        setLoading(false);
      }
    );

    const unsubWorkouts = onSnapshot(
      userQuery(db, "palestra_allenamenti", user.uid),
      (snap) => {
        if (!mounted) return;
        setWorkouts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      }
    );

    const unsubDrafts = onSnapshot(
      userQuery(db, "palestra_bozze", user.uid),
      (snap) => {
        if (!mounted) return;
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((d) => d.stato === "in_corso");
        list.sort((a, b) => toMillisSafe(b.updatedAt || b.createdAt) - toMillisSafe(a.updatedAt || a.createdAt));
        setDrafts(list);
      }
    );

    return () => {
      mounted = false;
      unsubScheda();
      unsubWorkouts();
      unsubDrafts();
    };
  }, [user]);

  const tipi = useMemo(() => (Array.isArray(scheda?.tipi) ? scheda.tipi : []), [scheda]);
  const selectedTipo = useMemo(
    () => tipi.find((t) => t.id === selectedTipoId) || tipi[0] || null,
    [tipi, selectedTipoId]
  );

  const completedWorkouts = useMemo(() => getCompletedWorkouts(workouts), [workouts]);
  const activeDraft = drafts[0] || null;
  const activeDraftIsOld = useMemo(() => {
    if (!activeDraft) return false;
    const startMs = toMillisSafe(activeDraft.startedAt || activeDraft.createdAt);
    if (!startMs) return false;
    return Date.now() - startMs > TWELVE_HOURS_MS;
  }, [activeDraft]);

  const latestForSelectedTipo = useMemo(
    () => (selectedTipo ? getLatestWorkoutForType(completedWorkouts, selectedTipo.id) : null),
    [completedWorkouts, selectedTipo]
  );

  const latestForLogTipo = useMemo(
    () => (logTipoId ? getLatestWorkoutForType(completedWorkouts, logTipoId, editingWorkoutId) : null),
    [completedWorkouts, logTipoId, editingWorkoutId]
  );

  const sortedWorkouts = useMemo(
    () =>
      [...completedWorkouts].sort((a, b) =>
        String(b.data || "").localeCompare(String(a.data || ""))
      ),
    [completedWorkouts]
  );

  const hasPrefilledValues = useMemo(
    () =>
      !editingWorkoutId &&
      logExercises.some((ex) => (ex.serie || []).some((s) => s.prefilled)),
    [editingWorkoutId, logExercises]
  );

  const persistDraftNow = useCallback(
    async ({
      draftId,
      tipoId,
      dateIso,
      exercises,
      generalNote,
      startedAtVal,
      silent = false,
    }) => {
      if (!user || !tipoId || editingWorkoutId) return null;
      const tObj = tipi.find((t) => t.id === tipoId);
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const payload = {
        stato: "in_corso",
        tipoId,
        tipoNome: tObj?.nome || "Allenamento",
        data: dateIso || new Date().toISOString().split("T")[0],
        esercizi: sanitizeExercisesForSave(exercises),
        notaGenerale: (generalNote || "").trim(),
        startedAt: startedAtVal || now,
        userId: user.uid,
        creato_da: user.uid,
        autore_nome: author,
        updatedAt: now,
      };

      if (draftId) {
        await setDoc(doc(db, "palestra_bozze", draftId), payload, { merge: true });
        if (!silent) setDraftSaveState("Bozza salvata");
        return draftId;
      }

      payload.createdAt = now;
      const ref = await addDoc(collection(db, "palestra_bozze"), payload);
      setActiveDraftId(ref.id);
      setDraftStartedAt(startedAtVal || now);
      if (!silent) setDraftSaveState("Bozza salvata");
      return ref.id;
    },
    [user, tipi, editingWorkoutId]
  );

  // Autosave debounced della bozza quando il form di nuovo allenamento è aperto
  useEffect(() => {
    if (!isLogOpen || editingWorkoutId || !user || !logTipoId) return;
    if (!hydratedDraftRef.current) return;

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }
    setDraftSaveState("Salvataggio bozza...");
    autosaveTimerRef.current = setTimeout(() => {
      persistDraftNow({
        draftId: activeDraftId,
        tipoId: logTipoId,
        dateIso: logDate,
        exercises: logExercises,
        generalNote: logGeneralNote,
        startedAtVal: draftStartedAt,
        silent: false,
      }).catch((err) => console.error("Errore autosave bozza:", err));
    }, 900);

    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [
    isLogOpen,
    editingWorkoutId,
    user,
    logTipoId,
    logDate,
    logExercises,
    logGeneralNote,
    activeDraftId,
    draftStartedAt,
    persistDraftNow,
  ]);

  const startFreshWorkoutForm = (tipoId = selectedTipo?.id) => {
    const tObj = tipi.find((t) => t.id === tipoId) || tipi[0];
    if (!tObj) {
      toast.error("Crea prima almeno un tipo di allenamento nella scheda.");
      return;
    }
    const latest = getLatestWorkoutForType(completedWorkouts, tObj.id);
    hydratedDraftRef.current = false;
    setEditingWorkoutId(null);
    setActiveDraftId(null);
    setDraftStartedAt(null);
    setLogTipoId(tObj.id);
    setLogDate(new Date().toISOString().split("T")[0]);
    setLogExercises(buildLogExercisesFromType(tObj, null, latest));
    setLogGeneralNote("");
    setNewExerciseName("");
    setDraftSaveState("");
    setIsLogOpen(true);
    setTimeout(() => {
      hydratedDraftRef.current = true;
    }, 50);
  };

  const openNewWorkoutForm = (tipoId = selectedTipo?.id) => {
    if (activeDraft && !editingWorkoutId) {
      setPendingNewTipoId(tipoId || selectedTipo?.id || tipi[0]?.id || "");
      setIsDraftConflictOpen(true);
      return;
    }
    startFreshWorkoutForm(tipoId);
  };

  const resumeDraft = (draft) => {
    if (!draft) return;
    const tObj = tipi.find((t) => t.id === draft.tipoId) || {
      id: draft.tipoId,
      nome: draft.tipoNome,
      esercizi: (draft.esercizi || []).map((e) => ({
        id: e.esercizioId,
        nome: e.nome,
        serie: e.serie?.length || 0,
        ripetizioni: "",
        recupero: "",
        senzaSerie: Boolean(e.senzaSerie),
      })),
    };
    const latest = getLatestWorkoutForType(completedWorkouts, draft.tipoId);
    hydratedDraftRef.current = false;
    setEditingWorkoutId(null);
    setActiveDraftId(draft.id);
    setDraftStartedAt(draft.startedAt || draft.createdAt || Timestamp.now());
    setSelectedTipoId(draft.tipoId);
    setLogTipoId(draft.tipoId);
    setLogDate(draft.data || new Date().toISOString().split("T")[0]);
    setLogExercises(buildLogExercisesFromType(tObj, draft, latest));
    setLogGeneralNote(draft.notaGenerale || "");
    setNewExerciseName("");
    setDraftSaveState("Bozza ripresa");
    setIsDraftConflictOpen(false);
    setIsLogOpen(true);
    setTimeout(() => {
      hydratedDraftRef.current = true;
    }, 50);
  };

  const discardDraft = async (draftToDiscard = activeDraft) => {
    if (!draftToDiscard) return;
    try {
      await deleteDoc(doc(db, "palestra_bozze", draftToDiscard.id));
      if (activeDraftId === draftToDiscard.id) {
        setActiveDraftId(null);
        setDraftStartedAt(null);
        setIsLogOpen(false);
      }
      setStatusBanner("Bozza scartata.");
      toast.success("Bozza scartata");
    } catch (err) {
      console.error("Errore scarto bozza:", err);
      toast.error("Errore durante l'eliminazione della bozza.");
    }
  };

  const openEditWorkoutForm = (workout) => {
    const tObj = tipi.find((t) => t.id === workout.tipoId) || {
      id: workout.tipoId,
      nome: workout.tipoNome,
      esercizi: (workout.esercizi || []).map((e) => ({
        id: e.esercizioId,
        nome: e.nome,
        serie: e.serie?.length || 0,
        ripetizioni: "",
        recupero: "",
        senzaSerie: !e.serie || e.serie.length === 0,
      })),
    };
    const latest = getLatestWorkoutForType(completedWorkouts, workout.tipoId, workout.id);
    hydratedDraftRef.current = false;
    setEditingWorkoutId(workout.id);
    setActiveDraftId(null);
    setDraftStartedAt(null);
    setLogTipoId(workout.tipoId);
    setLogDate(workout.data || new Date().toISOString().split("T")[0]);
    setLogExercises(buildLogExercisesFromType(tObj, workout, latest));
    setLogGeneralNote(workout.notaGenerale || "");
    setNewExerciseName("");
    setDraftSaveState("");
    setIsLogOpen(true);
  };

  const handleLogTipoChange = (newTipoId) => {
    setLogTipoId(newTipoId);
    const tObj = tipi.find((t) => t.id === newTipoId);
    if (tObj) {
      const latest = getLatestWorkoutForType(completedWorkouts, newTipoId, editingWorkoutId);
      setLogExercises(buildLogExercisesFromType(tObj, null, latest));
    }
  };

  const handleClearExercise = (exIdx) => {
    updateLogExercise(exIdx, (item) => ({
      ...item,
      serie: item.senzaSerie
        ? []
        : (item.serie || []).map(() => ({ reps: "", kg: "", prefilled: false })),
      nota: "",
    }));
    toast.info("Campi dell'esercizio azzerati.");
  };

  const handleSaveSingleExercise = async (exIdx) => {
    const ex = logExercises[exIdx];
    if (!ex || !user) return;
    updateLogExercise(exIdx, (item) => ({ ...item, fatto: true }));
    const nextExercises = logExercises.map((item, i) =>
      i === exIdx ? { ...item, fatto: true } : item
    );

    if (editingWorkoutId) {
      toast.success(`"${ex.nome}" aggiornato nel modulo (clicca Salva modifiche per confermare).`);
      return;
    }

    setSavingLog(true);
    try {
      await persistDraftNow({
        draftId: activeDraftId,
        tipoId: logTipoId,
        dateIso: logDate,
        exercises: nextExercises,
        generalNote: logGeneralNote,
        startedAtVal: draftStartedAt || Timestamp.now(),
        silent: false,
      });
      toast.success(`Esercizio "${ex.nome}" salvato nella bozza`);
    } catch (err) {
      console.error("Errore salvataggio esercizio:", err);
      toast.error("Errore nel salvataggio dell'esercizio.");
    } finally {
      setSavingLog(false);
    }
  };

  const handleAddExtraExerciseToLog = () => {
    const clean = newExerciseName.trim();
    if (!clean) return;
    setLogExercises((prev) => [
      ...prev,
      {
        esercizioId: `custom_${Date.now()}`,
        nome: clean,
        senzaSerie: false,
        previste: "Aggiunto ora",
        notaScheda: "",
        fatto: true,
        serie: [{ reps: "", kg: "", prefilled: false }],
        nota: "",
        lastSerie: [],
        lastDate: "",
      },
    ]);
    setNewExerciseName("");
  };

  const updateLogExercise = (idx, updater) => {
    setLogExercises((prev) =>
      prev.map((item, i) => (i === idx ? updater(item) : item))
    );
  };

  const handleSaveWorkout = async (e) => {
    e.preventDefault();
    if (!user || !logTipoId || !logDate) return;

    const cleanedExercises = sanitizeExercisesForSave(logExercises).map((ex) => ({
      esercizioId: ex.esercizioId,
      nome: ex.nome,
      fatto: ex.fatto,
      serie: ex.serie.map(({ prefilled: _p, ...rest }) => rest),
      nota: ex.nota,
    }));

    const doneCount = cleanedExercises.filter((ex) => ex.fatto).length;
    if (doneCount === 0) {
      toast.error("Spunta o salva almeno un esercizio prima di concludere l'allenamento.");
      return;
    }

    if (!editingWorkoutId) {
      const ok = window.confirm(
        `Concludere l'allenamento (${doneCount} esercizi fatti)? Entrerà nello storico, nella precompilazione e nell'Analisi.`
      );
      if (!ok) return;
    }

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    const tObj = tipi.find((t) => t.id === logTipoId);
    setSavingLog(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const payload = {
        stato: "concluso",
        tipoId: logTipoId,
        tipoNome: tObj?.nome || "Allenamento",
        data: logDate,
        esercizi: cleanedExercises,
        notaGenerale: (logGeneralNote || "").trim(),
        userId: user.uid,
        creato_da: user.uid,
        autore_nome: author,
        updatedAt: now,
      };

      if (editingWorkoutId) {
        await updateDoc(doc(db, "palestra_allenamenti", editingWorkoutId), payload);
        setStatusBanner(
          `Allenamento "${payload.tipoNome}" del ${formatIsoDateIt(logDate)} aggiornato da ${author}.`
        );
        toast.success("Allenamento aggiornato!");
      } else {
        payload.createdAt = now;
        await addDoc(collection(db, "palestra_allenamenti"), payload);
        if (activeDraftId) {
          await deleteDoc(doc(db, "palestra_bozze", activeDraftId));
        }
        setActiveDraftId(null);
        setDraftStartedAt(null);
        setDraftSaveState("");
        setStatusBanner(
          `Allenamento "${payload.tipoNome}" concluso e salvato nello storico (${doneCount} esercizi).`
        );
        toast.success("Allenamento concluso!");
      }

      setSelectedTipoId(logTipoId);
      setIsLogOpen(false);
      setEditingWorkoutId(null);
    } catch (err) {
      console.error("Errore salvataggio allenamento:", err);
      toast.error("Errore durante il salvataggio dell'allenamento.");
    } finally {
      setSavingLog(false);
    }
  };

  const handleDeleteWorkout = async (w) => {
    if (!window.confirm(`Eliminare l'allenamento "${w.tipoNome}" del ${formatIsoDateIt(w.data)}?`)) {
      return;
    }
    try {
      await deleteDoc(doc(db, "palestra_allenamenti", w.id));
      setStatusBanner(`Allenamento del ${formatIsoDateIt(w.data)} eliminato.`);
      toast.success("Allenamento eliminato");
    } catch (err) {
      console.error("Errore eliminazione allenamento:", err);
      toast.error("Errore durante l'eliminazione.");
    }
  };

  const persistScheda = async (nextTipi, msg = "Scheda aggiornata!") => {
    if (!user) return;
    setSavingScheda(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      await setDoc(
        userConfigDoc(db, "settings", user.uid, "palestra_scheda"),
        {
          schemaVersion: 1,
          tipi: nextTipi,
          creato_da: user.uid,
          autore_nome: author,
          updatedAt: now,
        },
        { merge: true }
      );
      setStatusBanner(`${msg} (da ${author})`);
      toast.success(msg);
    } catch (err) {
      console.error("Errore salvataggio scheda:", err);
      toast.error("Errore nel salvataggio della scheda.");
    } finally {
      setSavingScheda(false);
    }
  };

  const handleAddTipo = async (e) => {
    e.preventDefault();
    const nome = newTipoName.trim();
    if (!nome) return;
    const newId = `tipo_${Date.now()}`;
    const nextTipi = [...tipi, { id: newId, nome, esercizi: [] }];
    setNewTipoName("");
    setSelectedTipoId(newId);
    await persistScheda(nextTipi, `Tipo "${nome}" aggiunto.`);
  };

  const handleMoveTipo = async (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= tipi.length) return;
    const next = [...tipi];
    [next[idx], next[target]] = [next[target], next[idx]];
    await persistScheda(next, "Ordine tipi aggiornato.");
  };

  const handleDeleteTipo = async (tipoId) => {
    if (tipi.length <= 1) {
      toast.error("Mantieni almeno un tipo di allenamento.");
      return;
    }
    const tObj = tipi.find((t) => t.id === tipoId);
    if (!window.confirm(`Eliminare il tipo "${tObj?.nome}" dalla scheda? I vecchi allenamenti restano nello storico.`)) {
      return;
    }
    const next = tipi.filter((t) => t.id !== tipoId);
    await persistScheda(next, `Tipo "${tObj?.nome}" rimosso.`);
  };

  const handleUpdateSchedaLocal = (nextTipi) => {
    setScheda((prev) => ({ ...(prev || {}), tipi: nextTipi }));
  };

  if (loading) {
    return <div className="p-10 text-center font-bold">Caricamento Palestra...</div>;
  }

  return (
    <div id="palestra-page" data-testid="palestra-page" className="space-y-6 animate-in fade-in duration-500 pb-20">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <SectionIcon section="palestra" variant={brand?.sectionIcons?.palestra} size={26} color="var(--bc-accent)" />
            {getSectionName(brand, "palestra")}
          </h2>
          <p className="text-slate-500 text-xs font-medium mt-1">
            Scheda modificabile, bozze a più riprese, registro allenamenti e analisi progressione.
          </p>
          <LastUpdatedBar items={[...completedWorkouts, scheda]} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            id="btn-palestra-registra"
            data-testid="btn-palestra-registra"
            type="button"
            onClick={() => {
              setSubTab("allenamento");
              openNewWorkoutForm(selectedTipo?.id);
            }}
            className="rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs min-h-[44px] px-5"
          >
            <Plus size={15} className="mr-1.5" /> Registra allenamento
          </Button>
          <Button
            id="btn-palestra-tab-scheda"
            data-testid="btn-palestra-tab-scheda"
            type="button"
            variant={subTab === "scheda" ? "default" : "outline"}
            onClick={() => setSubTab(subTab === "scheda" ? "allenamento" : "scheda")}
            className="rounded-2xl text-xs font-bold min-h-[44px]"
          >
            <Settings2 size={14} className="mr-1.5" /> Modifica scheda
          </Button>
          <Button
            id="btn-palestra-tab-analisi"
            data-testid="btn-palestra-tab-analisi"
            type="button"
            variant={subTab === "analisi" ? "default" : "outline"}
            onClick={() => setSubTab(subTab === "analisi" ? "allenamento" : "analisi")}
            className="rounded-2xl text-xs font-bold min-h-[44px]"
          >
            <TrendingUp size={14} className="mr-1.5" /> Analisi
          </Button>
        </div>
      </header>

      {/* BANNER ALLENAMENTO IN CORSO (BOZZA RECUPERABILE IN ALTO) */}
      {activeDraft && !isLogOpen && (
        <Card
          id="palestra-draft-banner"
          data-testid="palestra-draft-banner"
          className={`border-2 rounded-[2rem] shadow-lg ${
            activeDraftIsOld ? "border-amber-300 bg-amber-50/70" : "border-blue-300 bg-blue-50/70"
          }`}
        >
          <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div className="space-y-1">
              <p className="text-sm font-black text-slate-900">
                Allenamento in corso: {activeDraft.tipoNome}
                {formatTimeHmIt(activeDraft.startedAt || activeDraft.createdAt)
                  ? `, iniziato alle ${formatTimeHmIt(activeDraft.startedAt || activeDraft.createdAt)}`
                  : ""}{" "}
                (
                {(activeDraft.esercizi || []).filter((e) => e.fatto).length} esercizi su{" "}
                {(activeDraft.esercizi || []).length})
              </p>
              {activeDraftIsOld && (
                <p className="text-xs font-black text-amber-800 flex items-center gap-1.5">
                  <AlertTriangle size={14} /> Allenamento vecchio, vuoi concluderlo o scartarlo?
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                id="btn-palestra-riprendi-bozza"
                data-testid="btn-palestra-riprendi-bozza"
                type="button"
                onClick={() => resumeDraft(activeDraft)}
                className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black min-h-[44px]"
              >
                <Play size={14} className="mr-1.5" /> Riprendi
              </Button>
              <Button
                id="btn-palestra-scarta-bozza-banner"
                type="button"
                variant="outline"
                onClick={() => {
                  if (window.confirm("Scartare la bozza in corso?")) {
                    discardDraft(activeDraft);
                  }
                }}
                className="rounded-xl text-xs font-bold min-h-[44px] text-rose-600"
              >
                Scarta bozza
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {statusBanner && (
        <div
          id="palestra-status-banner"
          data-testid="palestra-status-banner"
          role="status"
          className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-900 flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            {statusBanner}
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner("")}
            className="text-emerald-700 p-1"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {subTab === "analisi" ? (
        <PalestraAnalisi
          workouts={completedWorkouts}
          onBack={() => setSubTab("allenamento")}
        />
      ) : subTab === "scheda" ? (
        <div className="space-y-5">
          <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-black text-slate-900">
                Tipi di allenamento ({tipi.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddTipo} className="flex gap-2">
                <Input
                  id="palestra-nuovo-tipo-input"
                  data-testid="palestra-nuovo-tipo-input"
                  placeholder="Nuovo tipo (es. Giorno 3: Full Body)"
                  value={newTipoName}
                  onChange={(e) => setNewTipoName(e.target.value)}
                  className="bg-slate-50 border-none rounded-xl h-11 text-xs font-bold"
                />
                <Button
                  id="btn-palestra-aggiungi-tipo"
                  data-testid="btn-palestra-aggiungi-tipo"
                  type="submit"
                  className="rounded-xl bg-slate-900 text-xs font-bold h-11 px-5 shrink-0"
                >
                  <Plus size={14} className="mr-1" /> Aggiungi tipo
                </Button>
              </form>

              <div className="space-y-2">
                {tipi.map((t, idx) => (
                  <div
                    key={t.id}
                    className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 ${
                      t.id === selectedTipo?.id
                        ? "bg-blue-50/60 border-blue-200"
                        : "bg-slate-50 border-slate-100"
                    }`}
                  >
                    <Input
                      value={t.nome}
                      onChange={(e) => {
                        const next = tipi.map((item, i) =>
                          i === idx ? { ...item, nome: e.target.value } : item
                        );
                        handleUpdateSchedaLocal(next);
                      }}
                      className="bg-white border-slate-200 rounded-xl h-9 text-xs font-black flex-1 min-w-[180px]"
                    />
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedTipoId(t.id)}
                        className="rounded-xl text-[10px] font-black h-9"
                      >
                        Esercizi ({t.esercizi?.length || 0})
                      </Button>
                      <button
                        type="button"
                        onClick={() => handleMoveTipo(idx, -1)}
                        disabled={idx === 0}
                        className="p-2 text-slate-400 hover:text-slate-900 disabled:opacity-30"
                        title="Sposta su"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveTipo(idx, 1)}
                        disabled={idx === tipi.length - 1}
                        className="p-2 text-slate-400 hover:text-slate-900 disabled:opacity-30"
                        title="Sposta giù"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTipo(t.id)}
                        className="p-2 text-slate-400 hover:text-rose-600"
                        title="Elimina tipo"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {selectedTipo && (
            <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
              <CardHeader className="pb-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                <div>
                  <CardTitle className="text-base font-black text-slate-900">
                    Esercizi di: {selectedTipo.nome}
                  </CardTitle>
                  <p className="text-xs text-slate-500">
                    Aggiungi, modifica, riordina o rimuovi esercizi, poi clicca "Salva scheda".
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    id="btn-palestra-aggiungi-esercizio"
                    data-testid="btn-palestra-aggiungi-esercizio"
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const next = tipi.map((t) =>
                        t.id === selectedTipo.id
                          ? {
                              ...t,
                              esercizi: [
                                ...(t.esercizi || []),
                                {
                                  id: `ex_${Date.now()}`,
                                  nome: "Nuovo esercizio",
                                  serie: 3,
                                  ripetizioni: "10-12",
                                  recupero: "2 min",
                                  nota: "",
                                  senzaSerie: false,
                                },
                              ],
                            }
                          : t
                      );
                      handleUpdateSchedaLocal(next);
                    }}
                    className="rounded-xl text-xs font-bold min-h-[44px]"
                  >
                    <Plus size={14} className="mr-1" /> Aggiungi esercizio
                  </Button>
                  <Button
                    id="btn-palestra-salva-scheda"
                    data-testid="btn-palestra-salva-scheda"
                    type="button"
                    disabled={savingScheda}
                    onClick={() => persistScheda(tipi, "Scheda salvata su Firebase!")}
                    className="rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-black min-h-[44px]"
                  >
                    <Save size={14} className="mr-1.5" />
                    {savingScheda ? "Salvataggio..." : "Salva scheda"}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {(selectedTipo.esercizi || []).map((ex, eIdx) => {
                  const updateEx = (field, val) => {
                    const next = tipi.map((t) =>
                      t.id === selectedTipo.id
                        ? {
                            ...t,
                            esercizi: t.esercizi.map((item, i) =>
                              i === eIdx ? { ...item, [field]: val } : item
                            ),
                          }
                        : t
                    );
                    handleUpdateSchedaLocal(next);
                  };
                  const moveEx = (dir) => {
                    const list = [...(selectedTipo.esercizi || [])];
                    const target = eIdx + dir;
                    if (target < 0 || target >= list.length) return;
                    [list[eIdx], list[target]] = [list[target], list[eIdx]];
                    handleUpdateSchedaLocal(
                      tipi.map((t) => (t.id === selectedTipo.id ? { ...t, esercizi: list } : t))
                    );
                  };
                  const removeEx = () => {
                    handleUpdateSchedaLocal(
                      tipi.map((t) =>
                        t.id === selectedTipo.id
                          ? { ...t, esercizi: t.esercizi.filter((_, i) => i !== eIdx) }
                          : t
                      )
                    );
                  };

                  return (
                    <div
                      key={ex.id || eIdx}
                      className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <div className="sm:col-span-4">
                          <Label className="text-[9px] font-black uppercase text-slate-400">
                            Nome esercizio
                          </Label>
                          <Input
                            id={`scheda-ex-nome-${eIdx}`}
                            value={ex.nome}
                            onChange={(e) => updateEx("nome", e.target.value)}
                            className="h-9 bg-white border-slate-200 rounded-xl text-xs font-bold mt-0.5"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-[9px] font-black uppercase text-slate-400">
                            Serie
                          </Label>
                          <Input
                            type="number"
                            min="0"
                            disabled={ex.senzaSerie}
                            value={ex.senzaSerie ? 0 : ex.serie}
                            onChange={(e) => updateEx("serie", parseInt(e.target.value, 10) || 0)}
                            className="h-9 bg-white border-slate-200 rounded-xl text-xs font-black mt-0.5"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <Label className="text-[9px] font-black uppercase text-slate-400">
                            Ripetizioni (es. 10-12)
                          </Label>
                          <Input
                            disabled={ex.senzaSerie}
                            value={ex.ripetizioni || ""}
                            onChange={(e) => updateEx("ripetizioni", e.target.value)}
                            className="h-9 bg-white border-slate-200 rounded-xl text-xs font-bold mt-0.5"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <Label className="text-[9px] font-black uppercase text-slate-400">
                            Recupero
                          </Label>
                          <Input
                            disabled={ex.senzaSerie}
                            value={ex.recupero || ""}
                            onChange={(e) => updateEx("recupero", e.target.value)}
                            className="h-9 bg-white border-slate-200 rounded-xl text-xs font-bold mt-0.5"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Input
                          placeholder="Nota libera..."
                          value={ex.nota || ""}
                          onChange={(e) => updateEx("nota", e.target.value)}
                          className="h-8 bg-white border-slate-200 rounded-xl text-[11px] flex-1 min-w-[180px]"
                        />
                        <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(ex.senzaSerie)}
                            onChange={(e) => updateEx("senzaSerie", e.target.checked)}
                            className="h-4 w-4 accent-slate-900 rounded"
                          />
                          Senza serie
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveEx(-1)}
                            disabled={eIdx === 0}
                            className="p-1.5 text-slate-400 hover:text-slate-900 disabled:opacity-30"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveEx(1)}
                            disabled={eIdx === (selectedTipo.esercizi?.length || 1) - 1}
                            className="p-1.5 text-slate-400 hover:text-slate-900 disabled:opacity-30"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={removeEx}
                            className="p-1.5 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {tipi.map((t) => {
              const active = t.id === selectedTipo?.id;
              return (
                <button
                  key={t.id}
                  id={`btn-tipo-${t.id}`}
                  data-testid={`btn-tipo-${t.id}`}
                  type="button"
                  onClick={() => setSelectedTipoId(t.id)}
                  className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-black transition-all ${
                    active ? "bc-tab-active shadow-md" : "bc-tab-inactive"
                  }`}
                >
                  {t.nome}
                </button>
              );
            })}
          </div>

          {sortedWorkouts.length === 0 && !isLogOpen && !activeDraft && (
            <Card
              id="palestra-empty-state"
              data-testid="palestra-empty-state"
              className="border border-slate-200 shadow-sm rounded-2xl bg-white"
            >
              <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <p className="text-xs font-bold text-slate-600">
                  Nessun allenamento concluso ancora salvato. Inizia registrando il primo allenamento.
                </p>
                <Button
                  type="button"
                  onClick={() => openNewWorkoutForm(selectedTipo?.id)}
                  className="rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-black min-h-[44px] px-4 shrink-0"
                >
                  <Plus size={14} className="mr-1.5" /> Registra allenamento
                </Button>
              </CardContent>
            </Card>
          )}

          {/* BLOCCO "ULTIMO ..." INVARIATO (solo conclusi) */}
          {selectedTipo && sortedWorkouts.length > 0 && (
            <Card
              id="palestra-ultimo-allenamento"
              data-testid="palestra-ultimo-allenamento"
              className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden"
            >
              <CardHeader className="pb-2 border-b border-slate-100 flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-black text-slate-900">
                    Ultimo {selectedTipo.nome}
                  </CardTitle>
                  <p className="text-xs text-slate-500">
                    {latestForSelectedTipo
                      ? `Data: ${formatIsoDateIt(latestForSelectedTipo.data)} • Registrato da ${resolveAuthorDisplay(latestForSelectedTipo, user)}`
                      : `Nessun allenamento salvato per ${selectedTipo.nome}.`}
                  </p>
                </div>
                {latestForSelectedTipo && (
                  <Badge className="bg-emerald-100 text-emerald-800 border-none text-xs font-black">
                    {formatIsoDateIt(latestForSelectedTipo.data)}
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="p-0">
                {!latestForSelectedTipo ? (
                  <div className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs">
                    <span className="text-slate-500 font-semibold">
                      Registra il primo {selectedTipo.nome}.
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openNewWorkoutForm(selectedTipo.id)}
                      className="rounded-xl bg-blue-600 text-xs font-black min-h-[44px]"
                    >
                      <Plus size={14} className="mr-1" /> Registra
                    </Button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-slate-50">
                        <TableRow>
                          <TableHead className="pl-5 text-xs font-black uppercase text-slate-400">
                            Esercizio
                          </TableHead>
                          <TableHead className="pr-5 text-xs font-black uppercase text-slate-400">
                            Serie (ripetizioni × carico)
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(latestForSelectedTipo.esercizi || [])
                          .filter((ex) => ex.fatto)
                          .map((ex, idx) => (
                            <TableRow key={idx}>
                              <TableCell className="pl-5 text-xs font-black text-slate-900">
                                {ex.nome}
                              </TableCell>
                              <TableCell className="pr-5 text-xs font-mono text-slate-700">
                                {formatSetsInline(ex.serie)}
                              </TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {isLogOpen && (
            <Card
              id="palestra-log-form"
              data-testid="palestra-log-form"
              className="border-2 border-blue-200 shadow-2xl rounded-[2.5rem] bg-white"
            >
              <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
                    <ClipboardList size={18} className="text-blue-600" />
                    {editingWorkoutId ? "Modifica allenamento" : "Allenamento in corso (bozza)"}
                  </CardTitle>
                  <p className="text-xs text-slate-500">
                    {!editingWorkoutId && draftSaveState
                      ? `${draftSaveState} • `
                      : ""}
                    {!editingWorkoutId && latestForLogTipo
                      ? `Precompilato dall'ultimo allenamento concluso del ${formatIsoDateIt(latestForLogTipo.data)}.`
                      : "Spunta gli esercizi fatti e inserisci ripetizioni e carico (kg) per ogni serie."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!editingWorkoutId && activeDraftId && (
                    <Button
                      id="btn-palestra-scarta-bozza"
                      data-testid="btn-palestra-scarta-bozza"
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (window.confirm("Scartare la bozza in corso?")) {
                          discardDraft({ id: activeDraftId });
                        }
                      }}
                      className="rounded-xl text-xs font-bold min-h-[44px] text-rose-600"
                    >
                      Scarta bozza
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setIsLogOpen(false);
                      setEditingWorkoutId(null);
                    }}
                    className="rounded-xl text-xs font-bold min-h-[44px]"
                  >
                    Chiudi
                  </Button>
                </div>
              </CardHeader>

              <CardContent>
                <form onSubmit={handleSaveWorkout} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label
                        htmlFor="palestra-log-tipo"
                        className="text-[10px] font-black uppercase text-slate-400"
                      >
                        Tipo di allenamento
                      </Label>
                      <select
                        id="palestra-log-tipo"
                        data-testid="palestra-log-tipo"
                        name="tipoId"
                        value={logTipoId}
                        onChange={(e) => handleLogTipoChange(e.target.value)}
                        className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-black outline-none"
                      >
                        {tipi.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor="palestra-log-data"
                        className="text-[10px] font-black uppercase text-slate-400"
                      >
                        Data allenamento
                      </Label>
                      <Input
                        id="palestra-log-data"
                        data-testid="palestra-log-data"
                        name="data"
                        type="date"
                        required
                        value={logDate}
                        onChange={(e) => setLogDate(e.target.value)}
                        className="h-11 bg-slate-50 border-slate-200 rounded-xl text-xs font-bold"
                      />
                    </div>
                  </div>

                  {hasPrefilledValues && (
                    <div
                      id="palestra-prefill-notice"
                      data-testid="palestra-prefill-notice"
                      className="px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 font-semibold flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        Valori in <strong className="text-slate-400">grigio tenue</strong> = precompilati dall'ultimo allenamento concluso.
                      </span>
                      <Badge className="bg-slate-200 text-slate-700 border-none text-[10px] font-black">
                        Bozza in corso
                      </Badge>
                    </div>
                  )}

                  {/* AGGIUNGI ESERCIZIO FUORI SCHEDA */}
                  <div className="flex flex-col sm:flex-row gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <Label htmlFor="palestra-log-nuovo-esercizio" className="sr-only">
                      Aggiungi esercizio a questo allenamento
                    </Label>
                    <Input
                      id="palestra-log-nuovo-esercizio"
                      data-testid="palestra-log-nuovo-esercizio"
                      placeholder="Aggiungi esercizio fuori scheda..."
                      value={newExerciseName}
                      onChange={(e) => setNewExerciseName(e.target.value)}
                      className="h-10 bg-white border-slate-200 rounded-xl text-xs font-bold flex-1"
                    />
                    <Button
                      id="btn-palestra-log-aggiungi-esercizio"
                      data-testid="btn-palestra-log-aggiungi-esercizio"
                      type="button"
                      variant="outline"
                      onClick={handleAddExtraExerciseToLog}
                      className="rounded-xl text-xs font-black min-h-[40px] px-4 shrink-0"
                    >
                      <Plus size={14} className="mr-1" /> Aggiungi esercizio
                    </Button>
                  </div>

                  <div className="space-y-3">
                    {logExercises.map((ex, exIdx) => {
                      const prevEx =
                        latestForLogTipo?.esercizi?.find(
                          (pe) =>
                            pe.fatto &&
                            ((ex.esercizioId && pe.esercizioId === ex.esercizioId) ||
                              pe.nome === ex.nome)
                        ) || null;
                      const refSets = prevEx?.serie || ex.lastSerie || [];

                      return (
                        <div
                          key={ex.esercizioId || exIdx}
                          className={`p-4 rounded-2xl border space-y-3 ${
                            ex.fatto
                              ? "bg-emerald-50/40 border-emerald-200"
                              : "bg-slate-50 border-slate-200"
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <label
                              htmlFor={`log-ex-fatto-${exIdx}`}
                              className="flex items-start gap-2.5 cursor-pointer flex-1"
                            >
                              <input
                                id={`log-ex-fatto-${exIdx}`}
                                data-testid={`log-ex-fatto-${exIdx}`}
                                type="checkbox"
                                checked={ex.fatto}
                                onChange={(e) =>
                                  updateLogExercise(exIdx, (item) => ({
                                    ...item,
                                    fatto: e.target.checked,
                                  }))
                                }
                                className="mt-1 h-5 w-5 accent-emerald-600 rounded cursor-pointer"
                              />
                              <div>
                                <p className="text-sm font-black text-slate-900">{ex.nome}</p>
                                <p className="text-[11px] font-semibold text-slate-500">
                                  Scheda: {ex.previste}
                                  {ex.notaScheda ? ` • ${ex.notaScheda}` : ""}
                                </p>
                              </div>
                            </label>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {!editingWorkoutId && (
                                <Button
                                  id={`btn-log-salva-ex-${exIdx}`}
                                  data-testid={`btn-log-salva-ex-${exIdx}`}
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={savingLog}
                                  onClick={() => handleSaveSingleExercise(exIdx)}
                                  className="rounded-xl text-[10px] font-black h-8"
                                >
                                  <Check size={12} className="mr-1" /> Salva esercizio
                                </Button>
                              )}
                              <Button
                                id={`btn-log-svuota-ex-${exIdx}`}
                                data-testid={`btn-log-svuota-ex-${exIdx}`}
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleClearExercise(exIdx)}
                                className="rounded-xl text-[10px] font-bold h-8"
                              >
                                <RotateCcw size={12} className="mr-1" /> Svuota
                              </Button>
                              {ex.fatto && !ex.senzaSerie && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    updateLogExercise(exIdx, (item) => ({
                                      ...item,
                                      serie: [
                                        ...(item.serie || []),
                                        { reps: "", kg: "", prefilled: false },
                                      ],
                                    }))
                                  }
                                  className="rounded-xl text-[10px] font-bold h-8"
                                >
                                  <Plus size={12} className="mr-1" /> Serie
                                </Button>
                              )}
                              <button
                                id={`btn-log-rimuovi-ex-${exIdx}`}
                                data-testid={`btn-log-rimuovi-ex-${exIdx}`}
                                type="button"
                                onClick={() =>
                                  setLogExercises((prev) =>
                                    prev.filter((_, i) => i !== exIdx)
                                  )
                                }
                                className="p-2 text-slate-400 hover:text-rose-600 rounded-lg"
                                title="Rimuovi esercizio da questo allenamento"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>

                          {ex.fatto && !ex.senzaSerie && (
                            <div className="space-y-2">
                              {(ex.serie || []).map((s, sIdx) => {
                                const refSet = refSets[sIdx] || null;
                                const isPrefilled = Boolean(s.prefilled);
                                const refText = refSet
                                  ? `${refSet.reps !== "" && refSet.reps !== undefined ? refSet.reps : "—"}×${refSet.kg ?? 0} kg`
                                  : "Vuota";

                                return (
                                  <div
                                    key={sIdx}
                                    className="grid grid-cols-12 gap-2 items-end bg-white p-2.5 rounded-xl border border-slate-200"
                                  >
                                    <div className="col-span-12 sm:col-span-3 pb-1 sm:pb-2">
                                      <span className="text-xs font-black text-slate-600 block">
                                        Serie {sIdx + 1}
                                      </span>
                                      <span
                                        data-testid={`log-ex-${exIdx}-s-${sIdx}-ref`}
                                        className="text-[10px] font-mono text-slate-400 block"
                                      >
                                        {refText}
                                      </span>
                                    </div>
                                    <div className="col-span-5 sm:col-span-4">
                                      <Label
                                        htmlFor={`log-ex-${exIdx}-s-${sIdx}-reps`}
                                        className="text-[9px] font-black uppercase text-slate-400"
                                      >
                                        Ripetizioni
                                      </Label>
                                      <Input
                                        id={`log-ex-${exIdx}-s-${sIdx}-reps`}
                                        data-testid={`log-ex-${exIdx}-s-${sIdx}-reps`}
                                        type="number"
                                        step="1"
                                        min="0"
                                        placeholder="10"
                                        value={s.reps}
                                        onChange={(e) =>
                                          updateLogExercise(exIdx, (item) => {
                                            const nextS = [...item.serie];
                                            nextS[sIdx] = {
                                              ...nextS[sIdx],
                                              reps: e.target.value,
                                              prefilled: false,
                                            };
                                            return { ...item, serie: nextS };
                                          })
                                        }
                                        className={`h-10 bg-slate-50 border-none rounded-lg text-xs font-black mt-0.5 ${
                                          isPrefilled ? "opacity-60 italic" : ""
                                        }`}
                                      />
                                    </div>
                                    <div className="col-span-5 sm:col-span-3">
                                      <Label
                                        htmlFor={`log-ex-${exIdx}-s-${sIdx}-kg`}
                                        className="text-[9px] font-black uppercase text-slate-400"
                                      >
                                        Carico (kg)
                                      </Label>
                                      <Input
                                        id={`log-ex-${exIdx}-s-${sIdx}-kg`}
                                        data-testid={`log-ex-${exIdx}-s-${sIdx}-kg`}
                                        type="number"
                                        step="0.5"
                                        min="0"
                                        placeholder="0"
                                        value={s.kg}
                                        onChange={(e) =>
                                          updateLogExercise(exIdx, (item) => {
                                            const nextS = [...item.serie];
                                            nextS[sIdx] = {
                                              ...nextS[sIdx],
                                              kg: e.target.value,
                                              prefilled: false,
                                            };
                                            return { ...item, serie: nextS };
                                          })
                                        }
                                        className={`h-10 bg-slate-50 border-none rounded-lg text-xs font-black mt-0.5 ${
                                          isPrefilled ? "opacity-60 italic" : ""
                                        }`}
                                      />
                                    </div>
                                    <div className="col-span-2 flex justify-end pb-1">
                                      <button
                                        id={`btn-log-ex-${exIdx}-s-${sIdx}-remove`}
                                        data-testid={`btn-log-ex-${exIdx}-s-${sIdx}-remove`}
                                        type="button"
                                        onClick={() =>
                                          updateLogExercise(exIdx, (item) => ({
                                            ...item,
                                            serie: item.serie.filter((_, i) => i !== sIdx),
                                          }))
                                        }
                                        className="p-2 text-slate-400 hover:text-rose-600"
                                        title="Rimuovi serie"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {ex.fatto && (
                            <Input
                              placeholder="Nota libera per questo esercizio..."
                              value={ex.nota || ""}
                              onChange={(e) =>
                                updateLogExercise(exIdx, (item) => ({
                                  ...item,
                                  nota: e.target.value,
                                }))
                              }
                              className="h-9 bg-white border-slate-200 rounded-xl text-xs"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <Label
                      htmlFor="palestra-log-nota-generale"
                      className="text-[10px] font-black uppercase text-slate-400"
                    >
                      Nota generale dell'allenamento
                    </Label>
                    <Input
                      id="palestra-log-nota-generale"
                      name="notaGenerale"
                      placeholder="Sensazioni, energia, tempi..."
                      value={logGeneralNote}
                      onChange={(e) => setLogGeneralNote(e.target.value)}
                      className="h-10 bg-slate-50 border-slate-200 rounded-xl text-xs"
                    />
                  </div>

                  <Button
                    id="btn-palestra-salva-allenamento"
                    data-testid="btn-palestra-salva-allenamento"
                    type="submit"
                    disabled={savingLog}
                    className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-widest"
                  >
                    <Save size={15} className="mr-2" />
                    {savingLog
                      ? "Salvataggio..."
                      : editingWorkoutId
                      ? "Salva modifiche"
                      : "Concludi allenamento"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {sortedWorkouts.length > 0 && (
            <Card className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-black text-slate-900">
                  Storico allenamenti conclusi ({sortedWorkouts.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {sortedWorkouts.map((w) => {
                  const doneList = (w.esercizi || []).filter((e) => e.fatto);
                  return (
                    <div
                      key={w.id}
                      className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-slate-900">
                            {w.tipoNome}
                          </span>
                          <Badge className="bg-slate-900 text-white border-none text-[10px] font-black">
                            {formatIsoDateIt(w.data)}
                          </Badge>
                          <span className="text-[11px] font-bold text-slate-500">
                            {doneList.length} esercizi fatti • da {resolveAuthorDisplay(w, user)}
                          </span>
                        </div>
                        {w.notaGenerale && (
                          <p className="text-xs text-slate-500 italic">{w.notaGenerale}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 self-end sm:self-center">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEditWorkoutForm(w)}
                          className="rounded-xl text-xs font-bold h-9"
                        >
                          <Edit2 size={13} className="mr-1" /> Modifica
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteWorkout(w)}
                          className="rounded-xl text-rose-500 hover:bg-rose-50 h-9 px-2.5"
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* DIALOG CONFLITTO BOZZA APERTA */}
      <Dialog open={isDraftConflictOpen} onOpenChange={setIsDraftConflictOpen}>
        <DialogContent className="sm:max-w-[440px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">Bozza già aperta</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Hai già un allenamento in corso ({activeDraft?.tipoNome}). Vuoi riprenderlo o scartarlo per iniziarne uno nuovo?
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <Button
              type="button"
              onClick={() => resumeDraft(activeDraft)}
              className="flex-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black min-h-[44px]"
            >
              Riprendi bozza
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                if (!window.confirm("Scartare definitivamente la bozza aperta?")) return;
                await discardDraft(activeDraft);
                setIsDraftConflictOpen(false);
                startFreshWorkoutForm(pendingNewTipoId);
              }}
              className="flex-1 rounded-xl text-xs font-black min-h-[44px] text-rose-600"
            >
              Scarta e inizia nuovo
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}