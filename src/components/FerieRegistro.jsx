import React, { useState, useEffect, useMemo, useRef } from "react";
import { db } from "../firebase/config";
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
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
  Plus,
  CheckCircle2,
  Edit2,
  Trash2,
  Clock,
  Search,
  X,
  Check,
  Sparkles,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import { FERIE_CATEGORIES_META, calcOreScalate } from "../utils/ferieUtils";

const MOMENTI = [
  "Intera giornata",
  "Mattina",
  "Pomeriggio",
  "Spot ore",
];

const STATI = ["Pianificato", "Fatto"];

function getCategoryMeta(catId) {
  return (
    FERIE_CATEGORIES_META.find((c) => c.id === catId) || {
      id: catId,
      nome: catId,
      unita: "ore",
      consuma: true,
    }
  );
}

function getCategoryShortLabel(catId) {
  switch (catId) {
    case "ferie_giorni":
      return "Ferie (gg)";
    case "ferie_ore":
      return "Ferie (ore)";
    case "ex_festivita":
      return "Ex festività";
    case "art_39":
      return "Art. 39";
    case "banca_ore":
      return "Banca ore";
    case "assenze_giustificate":
      return "Giustificata";
    default:
      return catId;
  }
}

function getCategoryBadgeClass(catId) {
  switch (catId) {
    case "ferie_giorni":
      return "bc-ferie-cat-giorni";
    case "ferie_ore":
      return "bc-ferie-cat-ore";
    case "ex_festivita":
      return "bc-ferie-cat-exfest";
    case "art_39":
      return "bc-ferie-cat-art39";
    case "banca_ore":
      return "bc-ferie-cat-banca";
    case "assenze_giustificate":
      return "bc-ferie-cat-giustificate";
    default:
      return "bc-ferie-cat-giustificate";
  }
}

function getDefaultDateForYear(yearStr) {
  const today = new Date();
  if (String(today.getFullYear()) === String(yearStr)) {
    return today.toISOString().split("T")[0];
  }
  return `${yearStr}-01-02`;
}

export default function FerieRegistro({
  records = [],
  config,
  selectedYear,
  prefillDate = null,
  onConsumePrefill = null,
}) {
  const auth = getAuth();
  const user = auth.currentUser;
  const formRef = useRef(null);

  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  // Filtri tabella
  const [filterStato, setFilterStato] = useState("all");
  const [search, setSearch] = useState("");

  // Form inserimento rapido
  const [form, setForm] = useState({
    data: getDefaultDateForYear(selectedYear),
    categoria: "ferie_giorni",
    momento: "Intera giornata",
    quantita: "1",
    unita: "giorni",
    oreEffettive: "",
    stato: "Pianificato",
    voce: "",
    nota: "",
  });

  useEffect(() => {
    if (!prefillDate) return;
    setEditingId(null);
    setForm((prev) => ({
      ...prev,
      data: prefillDate,
    }));
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
    if (onConsumePrefill) onConsumePrefill();
  }, [prefillDate]);

  const roundUp = Boolean(config?.orario?.arrotondaPerEccesso ?? true);
  const blocchi = config?.orario?.blocchi || {
    mattina: null,
    pomeriggio: null,
    venerdiIntero: null,
    giornataIntera: null,
  };

  // Controlla se una data è semi-festiva o venerdì
  const getDayContext = (isoDate) => {
    if (!isoDate) return { isFriday: false, semiFestivo: null };
    const yr = isoDate.slice(0, 4);
    const holidays = config?.anni?.[yr]?.festivita || [];
    const semiFestivo =
      holidays.find((h) => h.data === isoDate && h.tipo === "semi_festivo") || null;
    const d = new Date(isoDate + "T12:00:00");
    const isFriday = !Number.isNaN(d.getTime()) && d.getDay() === 5;
    return { isFriday, semiFestivo };
  };

  // Calcola quantità/unità suggerita in base a categoria + momento + data
  const computeSuggested = (catId, momento, isoDate) => {
    const meta = getCategoryMeta(catId);
    if (!meta.consuma) {
      // Assenza giustificata a giornata intera: quantità vuota e non consuma saldi
      return { quantita: "", unita: "", oreEffettive: "" };
    }
    if (catId === "ferie_giorni") {
      return { quantita: "1", unita: "giorni", oreEffettive: "" };
    }

    // Categorie a ore
    const { isFriday, semiFestivo } = getDayContext(isoDate);
    if (momento === "Mattina") {
      return { quantita: String(blocchi.mattina), unita: "ore", oreEffettive: "" };
    }
    if (momento === "Pomeriggio") {
      return { quantita: String(blocchi.pomeriggio), unita: "ore", oreEffettive: "" };
    }
    if (momento === "Intera giornata") {
      if (semiFestivo && semiFestivo.oreEffettive) {
        const scal = calcOreScalate(semiFestivo.oreEffettive, roundUp);
        return {
          quantita: String(scal),
          unita: "ore",
          oreEffettive: String(semiFestivo.oreEffettive),
        };
      }
      const hrs = isFriday ? blocchi.venerdiIntero : blocchi.giornataIntera;
      return { quantita: String(hrs), unita: "ore", oreEffettive: "" };
    }
    // Spot ore
    return { quantita: "", unita: "ore", oreEffettive: "" };
  };

  const handleSelectCategoria = (catId) => {
    const suggested = computeSuggested(catId, form.momento, form.data);
    setForm((prev) => ({
      ...prev,
      categoria: catId,
      quantita: suggested.quantita,
      unita: suggested.unita,
      oreEffettive: suggested.oreEffettive,
    }));
  };

  const handleSelectMomento = (momento) => {
    const suggested = computeSuggested(form.categoria, momento, form.data);
    setForm((prev) => ({
      ...prev,
      momento,
      quantita: suggested.quantita,
      unita: suggested.unita,
      oreEffettive: suggested.oreEffettive,
    }));
  };

  const handleDateChange = (newDate) => {
    const suggested = computeSuggested(form.categoria, form.momento, newDate);
    setForm((prev) => ({
      ...prev,
      data: newDate,
      ...(prev.unita === "ore" && prev.momento === "Intera giornata"
        ? {
            quantita: suggested.quantita,
            oreEffettive: suggested.oreEffettive,
          }
        : {}),
    }));
  };

  const handleOreEffettiveChange = (rawVal) => {
    const cleaned = rawVal.replace(",", ".");
    const num = parseFloat(cleaned);
    if (rawVal === "" || !Number.isFinite(num) || num <= 0) {
      setForm((prev) => ({ ...prev, oreEffettive: rawVal }));
      return;
    }
    const scalate = calcOreScalate(num, roundUp);
    setForm((prev) => ({
      ...prev,
      oreEffettive: rawVal,
      quantita: String(scalate),
      unita: "ore",
    }));
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({
      data: getDefaultDateForYear(selectedYear),
      categoria: "ferie_giorni",
      momento: "Intera giornata",
      quantita: "1",
      unita: "giorni",
      oreEffettive: "",
      stato: "Pianificato",
      voce: "",
      nota: "",
    });
  };

  const handleEditRow = (rec) => {
    setEditingId(rec.id);
    setForm({
      data: rec.data || getDefaultDateForYear(selectedYear),
      categoria: rec.categoria || "ferie_giorni",
      momento: rec.momento || "Intera giornata",
      quantita:
        rec.quantita !== null && rec.quantita !== undefined
          ? String(rec.quantita)
          : "",
      unita: rec.unita || "",
      oreEffettive: "",
      stato: rec.stato || "Pianificato",
      voce: rec.voce || "",
      nota: rec.nota || "",
    });
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user || !form.data) return;

    const meta = getCategoryMeta(form.categoria);
    const isGiustificataIntera =
      !meta.consuma && form.momento === "Intera giornata";

    let finalQuantita = null;
    let finalUnita = "";

    if (!isGiustificataIntera && meta.consuma) {
      const parsedQ = parseFloat(String(form.quantita).replace(",", "."));
      if (!Number.isFinite(parsedQ) || parsedQ <= 0) {
        toast.error("Inserisci una quantità valida maggiore di 0.");
        return;
      }
      finalUnita = form.unita || meta.unita;
      // Salva il valore esatto (interi o quarti d'ora) inserito nel campo "Ore scalate"
      // (l'arrotondamento da "Ore effettive" avviene già in handleOreEffettiveChange)
      finalQuantita = Math.round((parsedQ + Number.EPSILON) * 100) / 100;
    }

    // Se sono state indicate ore effettive, assicurati che compaiano nella nota
    let finalNota = (form.nota || "").trim();
    const effNum = parseFloat(String(form.oreEffettive).replace(",", "."));
    if (
      finalUnita === "ore" &&
      Number.isFinite(effNum) &&
      effNum > 0 &&
      !finalNota.toLowerCase().includes("effettiv")
    ) {
      const effLabel = `Ore effettive: ${String(effNum).replace(".", ",")}h`;
      finalNota = finalNota ? `${effLabel} — ${finalNota}` : effLabel;
    }

    setSaving(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const payload = {
        data: form.data,
        anno: form.data.slice(0, 4),
        categoria: form.categoria,
        quantita: finalQuantita,
        unita: finalUnita,
        momento: form.momento,
        stato: form.stato,
        voce: (form.voce || "").trim(),
        nota: finalNota,
        userId: user.uid,
        creato_da: user.uid, autore_nome: author,
        updatedAt: now,
      };

      if (editingId) {
        await updateDoc(doc(db, "ferie_registro", editingId), payload);
        toast.success("Assenza aggiornata nel registro");
      } else {
        payload.createdAt = now;
        await addDoc(collection(db, "ferie_registro"), payload);
        toast.success("Assenza aggiunta al registro");
      }

      resetForm();
    } catch (err) {
      console.error("Errore salvataggio assenza:", err);
      toast.error("Errore durante il salvataggio.");
    } finally {
      setSaving(false);
    }
  };

  // Cambio stato "Pianificato" -> "Fatto" con conferma esplicita (evita click accidentali sul saldo)
  const handleMarkAsFatto = async (rec) => {
    if (!user) return;
    const label = rec.voce || getCategoryShortLabel(rec.categoria);
    const qtyText =
      rec.quantita !== null && rec.quantita !== undefined && rec.quantita !== ""
        ? ` (${rec.quantita} ${rec.unita || ""})`
        : "";
    const confirmed = window.confirm(
      `Confermi di segnare come "Fatto" l'assenza del ${rec.data} — ${label}${qtyText}?\nIl saldo disponibile verrà aggiornato.`
    );
    if (!confirmed) return;

    try {
      await updateDoc(doc(db, "ferie_registro", rec.id), {
        stato: "Fatto",
        creato_da: user.uid, autore_nome: getAuthorName(user),
        updatedAt: Timestamp.now(),
      });
      toast.success(`"${label}" segnato come Fatto`);
    } catch (err) {
      console.error("Errore cambio stato:", err);
      toast.error("Errore nel cambio stato.");
    }
  };

  const handleDeleteRow = async (rec) => {
    if (
      !window.confirm(
        `Eliminare l'assenza del ${rec.data} (${getCategoryShortLabel(rec.categoria)})?`
      )
    ) {
      return;
    }
    try {
      await deleteDoc(doc(db, "ferie_registro", rec.id));
      toast.success("Assenza eliminata");
      if (editingId === rec.id) resetForm();
    } catch (err) {
      console.error("Errore eliminazione assenza:", err);
      toast.error("Errore durante l'eliminazione.");
    }
  };

  // Filtra per anno selezionato
  const yearRecords = useMemo(() => {
    return records.filter((r) => String(r.data || "").startsWith(String(selectedYear)));
  }, [records, selectedYear]);

  // Conta quante righe esistono per ciascuna data (se > 1 -> giorno "Misto")
  const dateCounts = useMemo(() => {
    const map = new Map();
    yearRecords.forEach((r) => {
      if (!r.data) return;
      map.set(r.data, (map.get(r.data) || 0) + 1);
    });
    return map;
  }, [yearRecords]);

  // Applica filtri di ricerca e stato
  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return yearRecords
      .filter((r) => {
        if (filterStato !== "all" && r.stato !== filterStato) return false;
        if (!q) return true;
        return (
          (r.voce || "").toLowerCase().includes(q) ||
          (r.nota || "").toLowerCase().includes(q) ||
          (r.data || "").includes(q) ||
          getCategoryMeta(r.categoria).nome.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
  }, [yearRecords, filterStato, search]);

  const currentMeta = getCategoryMeta(form.categoria);
  const isHourCategory = currentMeta.consuma && form.categoria !== "ferie_giorni";

  return (
    <div className="space-y-6">
      {/* FORM DI INSERIMENTO RAPIDO */}
      <div ref={formRef}>
        <Card
          className={`border-2 shadow-xl rounded-[2.5rem] bg-white ${
            editingId ? "border-blue-300" : "border-slate-100"
          }`}
        >
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
                <Plus size={18} className="text-blue-600" />
                {editingId ? "Modifica assenza nel Registro" : "Inserimento rapido assenza"}
              </CardTitle>
              <p className="text-xs text-slate-500">
                Più righe nella stessa data sono permesse (giorno "Misto"). Per i permessi a ore la quantità salvata è quella scalata.
              </p>
            </div>
            {editingId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetForm}
                className="rounded-xl text-xs font-bold text-slate-500"
              >
                <X size={14} className="mr-1" /> Annulla modifica
              </Button>
            )}
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 1. PULSANTI CATEGORIA */}
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">
                  Categoria
                </Label>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-1.5">
                  {FERIE_CATEGORIES_META.map((cat) => {
                    const active = form.categoria === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleSelectCategoria(cat.id)}
                        className={`py-2 px-2.5 rounded-xl text-[10px] font-black uppercase border-2 transition-all ${
                          active
                            ? "bg-slate-900 border-slate-900 text-white shadow-sm"
                            : "bg-slate-50 border-transparent text-slate-600 hover:border-slate-200"
                        }`}
                      >
                        {getCategoryShortLabel(cat.id)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. PULSANTI MOMENTO */}
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">
                  Momento
                </Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {MOMENTI.map((m) => {
                    const active = form.momento === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleSelectMomento(m)}
                        className={`py-2 px-3 rounded-xl text-[11px] font-black border-2 transition-all ${
                          active
                            ? "bg-blue-600 border-blue-600 text-white shadow-sm"
                            : "bg-slate-50 border-transparent text-slate-600 hover:border-slate-200"
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. DATA, QUANTITÀ, ORE EFFETTIVE (OPZ.), STATO */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label
                    htmlFor="reg-data"
                    className="text-[10px] font-black uppercase text-slate-400"
                  >
                    Data
                  </Label>
                  <Input
                    id="reg-data"
                    type="date"
                    required
                    value={form.data}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="bg-slate-50 border-none rounded-xl h-10 text-xs font-bold"
                  />
                </div>

                {!currentMeta.consuma ? (
                  <div className="sm:col-span-2 flex items-center px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] font-semibold text-slate-600">
                    Assenza giustificata: quantità vuota, non consuma nessun saldo.
                  </div>
                ) : (
                  <>
                    <div className="space-y-1">
                      <Label
                        htmlFor="reg-quantita"
                        className="text-[10px] font-black uppercase text-slate-400"
                      >
                        {isHourCategory
                          ? "Ore scalate (registro)"
                          : `Quantità (${form.unita || currentMeta.unita})`}
                      </Label>
                      <Input
                        id="reg-quantita"
                        type="number"
                        step={isHourCategory ? "0.25" : "0.5"}
                        min="0"
                        required
                        placeholder={isHourCategory ? "Es. 4" : "1"}
                        value={form.quantita}
                        onChange={(e) =>
                          setForm({ ...form, quantita: e.target.value })
                        }
                        className="bg-slate-50 border-none rounded-xl h-10 text-sm font-black"
                      />
                    </div>

                    {isHourCategory ? (
                      <div className="space-y-1">
                        <Label
                          htmlFor="reg-effettive"
                          className="text-[10px] font-black uppercase text-blue-600"
                        >
                          Ore effettive (→ nota)
                        </Label>
                        <Input
                          id="reg-effettive"
                          type="number"
                          step="0.25"
                          min="0"
                          placeholder="Es. 3.5"
                          value={form.oreEffettive}
                          onChange={(e) => handleOreEffettiveChange(e.target.value)}
                          className="bg-blue-50/70 border border-blue-200 rounded-xl h-10 text-xs font-black"
                        />
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <Label className="text-[10px] font-black uppercase text-slate-400">
                          Unità
                        </Label>
                        <Input
                          readOnly
                          value={form.unita || "giorni"}
                          className="bg-slate-100 border-none rounded-xl h-10 text-xs font-bold text-slate-500"
                        />
                      </div>
                    )}
                  </>
                )}

                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-slate-400">
                    Stato
                  </Label>
                  <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl h-10">
                    {STATI.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setForm({ ...form, stato: st })}
                        className={`rounded-lg text-[10px] font-black uppercase transition-all ${
                          form.stato === st
                            ? st === "Fatto"
                              ? "bg-emerald-600 text-white shadow-sm"
                              : "bg-amber-500 text-white shadow-sm"
                            : "text-slate-500"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 4. VOCE (MOTIVO / VIAGGIO) + NOTA */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label
                    htmlFor="reg-voce"
                    className="text-[10px] font-black uppercase text-slate-400"
                  >
                    Voce (motivo o viaggio, es. "malta", "montagna")
                  </Label>
                  <Input
                    id="reg-voce"
                    placeholder="Es. montagna, malta, visita medica, donazione sangue"
                    value={form.voce}
                    onChange={(e) => setForm({ ...form, voce: e.target.value })}
                    className="bg-slate-50 border-none rounded-xl h-10 text-xs font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <Label
                    htmlFor="reg-nota"
                    className="text-[10px] font-black uppercase text-slate-400"
                  >
                    Nota (es. ore effettive 08:30-12:00 = 3,5h)
                  </Label>
                  <Input
                    id="reg-nota"
                    placeholder="Dettagli opzionali..."
                    value={form.nota}
                    onChange={(e) => setForm({ ...form, nota: e.target.value })}
                    className="bg-slate-50 border-none rounded-xl h-10 text-xs font-medium"
                  />
                </div>
              </div>

              <Button
                id="btn-salva-assenza"
                type="submit"
                disabled={saving}
                className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs uppercase tracking-widest"
              >
                {saving
                  ? "Salvataggio..."
                  : editingId
                  ? "Salva modifiche assenza"
                  : "Aggiungi al Registro"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* TABELLA REGISTRO DELLE ASSENZE */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden">
        <CardHeader className="pb-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <CardTitle className="text-lg font-black text-slate-900">
              Registro Assenze — {selectedYear} ({filteredRecords.length} righe)
            </CardTitle>
            <p className="text-xs text-slate-500">
              Le date con più righe mostrano automaticamente il badge <strong>Misto</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-48">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <Input
                placeholder="Cerca voce o nota..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9 bg-slate-50 border-none rounded-xl text-xs font-medium"
              />
            </div>
            <div className="flex bg-slate-100 p-1 rounded-xl">
              {[
                { id: "all", label: "Tutti" },
                { id: "Pianificato", label: "Pianif." },
                { id: "Fatto", label: "Fatto" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterStato(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${
                    filterStato === opt.id
                      ? "bg-slate-900 text-white"
                      : "text-slate-500"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow className="border-slate-100">
                <TableHead className="pl-6 text-[10px] font-black uppercase text-slate-400 min-w-[140px]">
                  Data
                </TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 min-w-[120px]">
                  Categoria
                </TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 min-w-[95px]">
                  Quantità
                </TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 min-w-[120px]">
                  Momento
                </TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 min-w-[110px]">
                  Stato
                </TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 min-w-[180px]">
                  Voce & Nota
                </TableHead>
                <TableHead className="text-right pr-6 text-[10px] font-black uppercase text-slate-400 min-w-[130px]">
                  Azioni
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecords.map((rec) => {
                const isMisto = (dateCounts.get(rec.data) || 0) > 1;
                const dObj = rec.data ? new Date(rec.data + "T12:00:00") : null;
                const dateFormatted =
                  dObj && !Number.isNaN(dObj.getTime())
                    ? dObj.toLocaleDateString("it-IT", {
                        weekday: "short",
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                      })
                    : rec.data;

                return (
                  <TableRow key={rec.id} className="bc-ferie-row">
                    <TableCell className="pl-6 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-black text-slate-900 capitalize">
                          {dateFormatted}
                        </span>
                        {isMisto && (
                          <Badge className="bc-ferie-cat-misto text-[8px] font-black uppercase px-1.5 py-0.5 flex items-center gap-0.5">
                            <Sparkles size={8} /> Misto
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="py-3">
                      <Badge
                        className={`${getCategoryBadgeClass(rec.categoria)} text-[9px] font-black uppercase`}
                      >
                        {getCategoryShortLabel(rec.categoria)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right py-3 text-xs font-black text-slate-900">
                      {rec.quantita !== null &&
                      rec.quantita !== undefined &&
                      rec.quantita !== ""
                        ? `${rec.quantita} ${rec.unita || ""}`
                        : "—"}
                    </TableCell>
                    <TableCell className="py-3 text-xs font-bold text-slate-600">
                      {rec.momento || "—"}
                    </TableCell>
                    <TableCell className="py-3">
                      {rec.stato === "Fatto" ? (
                        <Badge className="bc-ferie-stato-fatto text-[9px] font-black uppercase flex items-center gap-1 w-fit">
                          <CheckCircle2 size={10} /> Fatto
                        </Badge>
                      ) : (
                        <Badge className="bc-ferie-stato-pianificato text-[9px] font-black uppercase flex items-center gap-1 w-fit">
                          <Clock size={10} /> Pianificato
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="py-3">
                      <p className="text-xs font-bold text-slate-900">
                        {rec.voce || "—"}
                      </p>
                      {rec.nota && (
                        <p className="text-[10px] text-slate-500 italic mt-0.5">
                          {rec.nota}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-right pr-6 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {rec.stato === "Pianificato" && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleMarkAsFatto(rec)}
                            title="Segna come Fatto (richiede conferma)"
                            className="bc-ferie-action-fatto h-8 px-3 rounded-xl text-[10px] font-black uppercase tracking-wide"
                          >
                            <Check size={12} className="mr-1" /> Segna fatto
                          </Button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleEditRow(rec)}
                          title="Modifica assenza"
                          className="bc-ferie-icon-btn bc-ferie-icon-edit p-2 rounded-lg"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(rec)}
                          title="Elimina assenza"
                          className="bc-ferie-icon-btn bc-ferie-icon-delete p-2 rounded-lg"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}

              {filteredRecords.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="text-center py-10 text-xs font-bold text-slate-400"
                  >
                    Nessuna assenza registrata per il {selectedYear}. Usa il form qui sopra per inserirne una.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}




