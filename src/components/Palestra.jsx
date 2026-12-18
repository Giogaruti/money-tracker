import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  setDoc,
  onSnapshot,
  query,
  Timestamp,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
  Dumbbell,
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
} from "lucide-react";
import { getAuthorName, resolveAuthorDisplay } from "../utils/authUser";
import { getSectionName } from "../utils/sectionsConfig";
import LastUpdatedBar from "./LastUpdatedBar";
import { SectionIcon } from "./BrandIcons";
import PalestraAnalisi from "./PalestraAnalisi";
import {
  loadOrInitPalestraScheda,
  formatIsoDateIt,
  formatSetsInline,
  getLatestWorkoutForType,
} from "../utils/palestraUtils";

function buildLogExercisesFromType(tipoObj, existingWorkout = null) {
  const schedaExercises = Array.isArray(tipoObj?.esercizi) ? tipoObj.esercizi : [];
  return schedaExercises.map((ex) => {
    const prev = existingWorkout?.esercizi?.find(
      (e) => e.esercizioId === ex.id || e.nome === ex.nome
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
        serie: Array.isArray(prev.serie) ? prev.serie : [],
        nota: prev.nota || "",
      };
    }

    const numSets = ex.senzaSerie ? 0 : Math.max(1, Number(ex.serie) || 3);
    const defaultSerie = Array.from({ length: numSets }, () => ({
      reps: "",
      kg: "",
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
    };
  });
}

export default function Palestra({ initialSubTab = "allenamento", brand = null }) {
  const auth = getAuth();
  const user = auth.currentUser;

  const [scheda, setScheda] = useState(null);
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [subTab, setSubTabState] = useState(initialSubTab || "allenamento"); // 'allenamento' | 'scheda' | 'analisi'
  const [selectedTipoId, setSelectedTipoId] = useState("");
  const [statusBanner, setStatusBanner] = useState("");

  // Form registra / modifica allenamento
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [editingWorkoutId, setEditingWorkoutId] = useState(null);
  const [logDate, setLogDate] = useState(new Date().toISOString().split("T")[0]);
  const [logTipoId, setLogTipoId] = useState("");
  const [logExercises, setLogExercises] = useState([]);
  const [logGeneralNote, setLogGeneralNote] = useState("");
  const [savingLog, setSavingLog] = useState(false);

  // Gestione scheda (nuovo tipo / nuovo esercizio)
  const [newTipoName, setNewTipoName] = useState("");
  const [savingScheda, setSavingScheda] = useState(false);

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

    const unsubScheda = onSnapshot(userConfigDoc(db, "settings", user.uid, "palestra_scheda"), (snap) => {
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
    });

    const unsubWorkouts = onSnapshot(userQuery(db, "palestra_allenamenti", user.uid), (snap) => {
      if (!mounted) return;
      setWorkouts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      mounted = false;
      unsubScheda();
      unsubWorkouts();
    };
  }, [user]);

  const tipi = useMemo(() => (Array.isArray(scheda?.tipi) ? scheda.tipi : []), [scheda]);
  const selectedTipo = useMemo(
    () => tipi.find((t) => t.id === selectedTipoId) || tipi[0] || null,
    [tipi, selectedTipoId]
  );

  // Ultimo allenamento del tipo selezionato (per blocco in testa)
  const latestForSelectedTipo = useMemo(
    () => (selectedTipo ? getLatestWorkoutForType(workouts, selectedTipo.id) : null),
    [workouts, selectedTipo]
  );

  // Ultimo allenamento del tipo in compilazione nel form (per riepilogo inline)
  const latestForLogTipo = useMemo(
    () => (logTipoId ? getLatestWorkoutForType(workouts, logTipoId, editingWorkoutId) : null),
    [workouts, logTipoId, editingWorkoutId]
  );

  const sortedWorkouts = useMemo(
    () =>
      [...workouts].sort((a, b) =>
        String(b.data || "").localeCompare(String(a.data || ""))
      ),
    [workouts]
  );

  // --- APRI FORM REGISTRA / MODIFICA ALLENAMENTO ---
  const openNewWorkoutForm = (tipoId = selectedTipo?.id) => {
    const tObj = tipi.find((t) => t.id === tipoId) || tipi[0];
    if (!tObj) {
      toast.error("Crea prima almeno un tipo di allenamento nella scheda.");
      return;
    }
    setEditingWorkoutId(null);
    setLogTipoId(tObj.id);
    setLogDate(new Date().toISOString().split("T")[0]);
    setLogExercises(buildLogExercisesFromType(tObj, null));
    setLogGeneralNote("");
    setIsLogOpen(true);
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
    setEditingWorkoutId(workout.id);
    setLogTipoId(workout.tipoId);
    setLogDate(workout.data || new Date().toISOString().split("T")[0]);
    setLogExercises(buildLogExercisesFromType(tObj, workout));
    setLogGeneralNote(workout.notaGenerale || "");
    setIsLogOpen(true);
  };

  const handleLogTipoChange = (newTipoId) => {
    setLogTipoId(newTipoId);
    const tObj = tipi.find((t) => t.id === newTipoId);
    if (tObj) {
      setLogExercises(buildLogExercisesFromType(tObj, null));
    }
  };

  const updateLogExercise = (idx, updater) => {
    setLogExercises((prev) =>
      prev.map((item, i) => (i === idx ? updater(item) : item))
    );
  };

  const handleSaveWorkout = async (e) => {
    e.preventDefault();
    if (!user || !logTipoId || !logDate) return;

    const tObj = tipi.find((t) => t.id === logTipoId);
    const cleanedExercises = logExercises.map((ex) => ({
      esercizioId: ex.esercizioId,
      nome: ex.nome,
      fatto: Boolean(ex.fatto),
      serie: ex.fatto && !ex.senzaSerie
        ? (ex.serie || []).map((s) => ({
            reps: s.reps === "" ? "" : Number(s.reps),
            kg: s.kg === "" ? 0 : Number(s.kg),
          }))
        : [],
      nota: (ex.nota || "").trim(),
    }));

    const doneCount = cleanedExercises.filter((ex) => ex.fatto).length;
    if (doneCount === 0) {
      toast.error("Spunta almeno un esercizio come fatto prima di salvare.");
      return;
    }

    setSavingLog(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const payload = {
        tipoId: logTipoId,
        tipoNome: tObj?.nome || "Allenamento",
        data: logDate,
        esercizi: cleanedExercises,
        notaGenerale: (logGeneralNote || "").trim(),
        userId: user.uid,
        creato_da: user.uid, autore_nome: author,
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
        setStatusBanner(
          `Allenamento "${payload.tipoNome}" del ${formatIsoDateIt(logDate)} salvato da ${author} (${doneCount} esercizi fatti).`
        );
        toast.success("Allenamento salvato!");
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

  // --- SALVA SCHEDA SU FIRESTORE ---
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
          creato_da: user.uid, autore_nome: author,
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
      {/* HEADER */}
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <SectionIcon section="palestra" variant={brand?.sectionIcons?.palestra} size={26} color="var(--bc-accent)" />
            {getSectionName(brand, "palestra")}
          </h2>
          <p className="text-slate-500 text-xs font-medium mt-1">
            Scheda modificabile, registro allenamenti serie per serie e analisi progressione.
          </p>
          <LastUpdatedBar items={[...workouts, scheda]} />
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

      {/* CONFERMA VISIBILE */}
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

      {/* ================================================================= */}
      {/* SUB-TAB ANALISI (#/palestra/analisi)                              */}
      {/* ================================================================= */}
      {subTab === "analisi" ? (
        <PalestraAnalisi
          workouts={workouts}
          onBack={() => setSubTab("allenamento")}
        />
      ) : subTab === "scheda" ? (
        /* ================================================================= */
        /* SUB-TAB MODIFICA SCHEDA (TIPI & ESERCIZI DINAMICI)                */
        /* ================================================================= */
        <div className="space-y-5">
          {/* AGGIUNGI TIPO DI ALLENAMENTO */}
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

          {/* EDITOR ESERCIZI DEL TIPO SELEZIONATO */}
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
        /* ================================================================= */
        /* VISTA PRINCIPALE (#/palestra): TIPI + ULTIMO + FORM + STORICO     */
        /* ================================================================= */
        <div className="space-y-5">
          {/* SELETTORE TIPO DI ALLENAMENTO */}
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

          {/* STATO VUOTO UNICO E COMPATTO SE NON CI SONO ANCORA ALLENAMENTI */}
          {sortedWorkouts.length === 0 && !isLogOpen && (
            <Card
              id="palestra-empty-state"
              data-testid="palestra-empty-state"
              className="border border-slate-200 shadow-sm rounded-2xl bg-white"
            >
              <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <p className="text-xs font-bold text-slate-600">
                  Nessun allenamento ancora salvato. Inizia registrando il primo allenamento.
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

          {/* BLOCCO "ULTIMO GIORNO X" A COLPO D'OCCHIO */}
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

          {/* FORM REGISTRA / MODIFICA ALLENAMENTO */}
          {isLogOpen && (
            <Card
              id="palestra-log-form"
              data-testid="palestra-log-form"
              className="border-2 border-blue-200 shadow-2xl rounded-[2.5rem] bg-white"
            >
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
                    <ClipboardList size={18} className="text-blue-600" />
                    {editingWorkoutId ? "Modifica allenamento" : "Registra allenamento"}
                  </CardTitle>
                  <p className="text-xs text-slate-500">
                    Spunta gli esercizi fatti e inserisci ripetizioni e carico (kg) per ogni serie.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setIsLogOpen(false);
                    setEditingWorkoutId(null);
                  }}
                  className="rounded-xl text-xs font-bold"
                >
                  Chiudi
                </Button>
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

                  {/* ELENCO ESERCIZI DA COMPILARE */}
                  <div className="space-y-3">
                    {logExercises.map((ex, exIdx) => {
                      const prevEx = latestForLogTipo?.esercizi?.find(
                        (pe) => pe.fatto && (pe.esercizioId === ex.esercizioId || pe.nome === ex.nome)
                      );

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

                            {ex.fatto && !ex.senzaSerie && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  updateLogExercise(exIdx, (item) => ({
                                    ...item,
                                    serie: [...(item.serie || []), { reps: "", kg: "" }],
                                  }))
                                }
                                className="rounded-xl text-[10px] font-bold h-8"
                              >
                                <Plus size={12} className="mr-1" /> Serie
                              </Button>
                            )}
                          </div>

                          {/* RIEPILOGO ULTIMA VOLTA INLINE SOTTO L'ESERCIZIO */}
                          <div className="px-3 py-2 rounded-xl bg-white border border-slate-200/80 text-[11px]">
                            <span className="font-black text-slate-500 uppercase text-[9px] mr-1.5">
                              Ultima volta:
                            </span>
                            {prevEx ? (
                              <span className="font-mono font-bold text-blue-700">
                                {formatIsoDateIt(latestForLogTipo.data)} — {formatSetsInline(prevEx.serie)}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-semibold">
                                Nessun dato precedente
                              </span>
                            )}
                          </div>

                          {/* SERIE (RIPETIZIONI E CARICO IN KG) */}
                          {ex.fatto && !ex.senzaSerie && (
                            <div className="space-y-2">
                              {(ex.serie || []).map((s, sIdx) => (
                                <div
                                  key={sIdx}
                                  className="grid grid-cols-12 gap-2 items-end bg-white p-2.5 rounded-xl border border-slate-200"
                                >
                                  <div className="col-span-2 text-xs font-black text-slate-500 pb-2">
                                    Serie {sIdx + 1}
                                  </div>
                                  <div className="col-span-4">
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
                                          nextS[sIdx] = { ...nextS[sIdx], reps: e.target.value };
                                          return { ...item, serie: nextS };
                                        })
                                      }
                                      className="h-10 bg-slate-50 border-none rounded-lg text-xs font-black mt-0.5"
                                    />
                                  </div>
                                  <div className="col-span-4">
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
                                          nextS[sIdx] = { ...nextS[sIdx], kg: e.target.value };
                                          return { ...item, serie: nextS };
                                        })
                                      }
                                      className="h-10 bg-slate-50 border-none rounded-lg text-xs font-black mt-0.5"
                                    />
                                  </div>
                                  <div className="col-span-2 flex justify-end pb-1">
                                    {ex.serie.length > 1 && (
                                      <button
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
                                    )}
                                  </div>
                                </div>
                              ))}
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
                    {savingLog ? "Salvataggio..." : "Salva allenamento"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* STORICO ALLENAMENTI SALVATI */}
          {sortedWorkouts.length > 0 && (
          <Card className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-black text-slate-900">
                Storico allenamenti ({sortedWorkouts.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {false ? null : (
                sortedWorkouts.map((w) => {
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
                })
              )}
            </CardContent>
          </Card>
          )}
        </div>
      )}
    </div>
  );
}
