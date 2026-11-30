import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import {
  doc,
  setDoc,
  collection,
  query,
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
import { toast } from "sonner";
import {
  CalendarDays,
  Save,
  Clock,
  Calendar as CalendarIcon,
  Layers,
  Plus,
  Trash2,
  Edit2,
  Info,
  Calculator,
  ClipboardList,
  Grid3X3,
  Sparkles,
  ClipboardCheck,
  Upload,
  FileText,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import LastUpdatedBar from "./LastUpdatedBar";
import { SectionIcon } from "./BrandIcons";
import { getSectionName } from "../utils/sectionsConfig";
import FerieRegistro from "./FerieRegistro";
import FerieCruscotto from "./FerieCruscotto";
import FerieBancaOre from "./FerieBancaOre";
import FerieAnno from "./FerieAnno";
import FeriePiano2027 from "./FeriePiano2027";
import FerieRevisione from "./FerieRevisione";
import FerieImporta from "./FerieImporta";
import FerieStato from "./FerieStato";
import { createInitialBancaOreDoc, mergeBancaOreDocWithDefaults } from "../utils/bancaOreUtils";
import { buildFerieConfigFromAppParams, buildBancaOreDocFromAppParams } from "../utils/appParamsUtils";
import {
  FERIE_CATEGORIES_META,
  HOLIDAY_TYPES,
  createInitialFerieConfig,
  createDefaultYearData,
  calcOreScalate,
} from "../utils/ferieUtils";

const EMPTY_HOLIDAY_FORM = {
  data: "",
  nome: "",
  tipo: "festivita_nazionale",
  orario: "",
  oreEffettive: "",
  oreScalate: "",
};

function getHolidayBadgeClass(tipo) {
  if (tipo === "chiusura_aziendale") return "bc-holiday-chiusura";
  if (tipo === "semi_festivo") return "bc-holiday-semifestivo";
  if (tipo === "festivo_locale") return "bc-holiday-locale";
  return "bc-holiday-nazionale";
}

function getHolidayTypeLabel(tipo) {
  return HOLIDAY_TYPES.find((t) => t.id === tipo)?.label || tipo;
}

export default function Ferie({ initialSubTab = null, appParams = null, brand = null }) {
  const [rawConfig, setConfig] = useState(null);
  const [draftHolidaysByYear, setDraftHolidaysByYear] = useState({});
  const config = useMemo(() => {
    const base = buildFerieConfigFromAppParams(rawConfig, appParams);
    if (!base) return base;
    const draftYears = Object.keys(draftHolidaysByYear);
    if (draftYears.length === 0) return base;
    const nextAnni = { ...(base.anni || {}) };
    draftYears.forEach((yr) => {
      nextAnni[yr] = {
        ...(nextAnni[yr] || createDefaultYearData(yr)),
        festivita: draftHolidaysByYear[yr],
      };
    });
    return { ...base, anni: nextAnni };
  }, [rawConfig, appParams, draftHolidaysByYear]);
  const [records, setRecords] = useState([]);
  const [rawBancaOreDoc, setBancaOreDoc] = useState(createInitialBancaOreDoc());
  const bancaOreDoc = useMemo(() => buildBancaOreDocFromAppParams(rawBancaOreDoc, appParams), [rawBancaOreDoc, appParams]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [selectedYear, setSelectedYear] = useState("2026");
  const [subTab, setSubTabState] = useState(initialSubTab || "registro"); // 'registro' | 'anno' | 'banca_ore' | 'dotazioni' | 'orario' | 'festivita'
  const [prefillDate, setPrefillDate] = useState(null);

  const setSubTab = (tab) => {
    setSubTabState(tab);
    if (tab === "anno" && window.location.hash !== "#/ferie/anno") {
      window.location.hash = "#/ferie/anno";
    } else if (tab === "piano2027" && window.location.hash !== "#/ferie/2027") {
      window.location.hash = "#/ferie/2027";
    } else if (tab === "revisione" && window.location.hash !== "#/ferie/revisione") {
      window.location.hash = "#/ferie/revisione";
    } else if (tab === "importa" && window.location.hash !== "#/ferie/importa") {
      window.location.hash = "#/ferie/importa";
    } else if (tab === "stato" && window.location.hash !== "#/ferie/stato") {
      window.location.hash = "#/ferie/stato";
    } else if (
      tab !== "anno" &&
      tab !== "piano2027" &&
      tab !== "revisione" &&
      tab !== "importa" &&
      tab !== "stato" &&
      (window.location.hash === "#/ferie/anno" ||
        window.location.hash === "#/ferie/2027" ||
        window.location.hash === "#/ferie/revisione" ||
        window.location.hash === "#/ferie/importa" ||
        window.location.hash === "#/ferie/stato")
    ) {
      window.location.hash = "#/ferie";
    }
  };

  useEffect(() => {
    if (
      initialSubTab === "anno" ||
      initialSubTab === "piano2027" ||
      initialSubTab === "revisione" ||
      initialSubTab === "importa" ||
      initialSubTab === "stato"
    ) {
      setSubTabState(initialSubTab);
    }
  }, [initialSubTab]);

  // Calcolatore rapido arrotondamento
  const [sampleEffettive, setSampleEffettive] = useState("3.5");

  // Dialog festività / chiusure
  const [isHolidayDialogOpen, setIsHolidayDialogOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState(null);
  const [holidayForm, setHolidayForm] = useState(EMPTY_HOLIDAY_FORM);

  const auth = getAuth();
  const user = auth.currentUser;

  useEffect(() => {
    if (!user) return;
    const unsubConfig = onSnapshot(userConfigDoc(db, "ferie_config", user.uid), (snap) => {
      const defaults = createInitialFerieConfig();
      if (snap.exists()) {
        const data = snap.data();
        setConfig({
          ...defaults,
          ...data,
          anni: {
            ...defaults.anni,
            ...(data.anni || {}),
          },
          scadenze: {
            ...defaults.scadenze,
            ...(data.scadenze || {}),
          },
          orario: {
            ...defaults.orario,
            ...(data.orario || {}),
            blocchi: {
              ...defaults.orario.blocchi,
              ...(data.orario?.blocchi || {}),
            },
          },
        });
      } else {
        setConfig(defaults);
      }
      setLoading(false);
    });

    const unsubRegistro = onSnapshot(userQuery(db, "ferie_registro", user.uid), (snap) => {
      setRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const unsubBancaOre = onSnapshot(userConfigDoc(db, "ferie_banca_ore", user.uid), (snap) => {
      setBancaOreDoc(mergeBancaOreDocWithDefaults(snap.exists() ? snap.data() : null));
    });

    return () => {
      unsubConfig();
      unsubRegistro();
      unsubBancaOre();
    };
  }, [user]);

  const availableYears = useMemo(() => {
    if (!config?.anni) return ["2026", "2027"];
    return Object.keys(config.anni).sort();
  }, [config]);

  const currentYearData = useMemo(() => {
    if (!config?.anni) return createDefaultYearData(selectedYear);
    return config.anni[selectedYear] || createDefaultYearData(selectedYear);
  }, [config, selectedYear]);

  const sortedHolidays = useMemo(() => {
    const list = Array.isArray(currentYearData?.festivita)
      ? currentYearData.festivita
      : [];
    return [...list].sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));
  }, [currentYearData]);

  const yearRecordsCount = useMemo(
    () => records.filter((r) => String(r.data || "").startsWith(String(selectedYear))).length,
    [records, selectedYear]
  );

  const totalWeeklyHours = useMemo(() => {
    if (!config?.orario) return 37;
    const lg = Number(config.orario.lunGioOre || 0);
    const ven = Number(config.orario.venerdiOre || 0);
    return Math.round((lg * 4 + ven) * 100) / 100;
  }, [config]);

  // --- AGGIORNAMENTO STATO LOCALE ---
  const updateDotazione = (catId, field, value) => {
    setConfig((prev) => {
      const yearObj = prev.anni?.[selectedYear] || createDefaultYearData(selectedYear);
      const prevCat = yearObj.dotazioni?.[catId] || { valore: "", fonte: "" };
      return {
        ...prev,
        anni: {
          ...prev.anni,
          [selectedYear]: {
            ...yearObj,
            dotazioni: {
              ...(yearObj.dotazioni || {}),
              [catId]: {
                ...prevCat,
                [field]: value,
              },
            },
          },
        },
      };
    });
  };

  const updateScadenza = (catId, field, value) => {
    setConfig((prev) => ({
      ...prev,
      scadenze: {
        ...(prev.scadenze || {}),
        [catId]: {
          ...(prev.scadenze?.[catId] || { scadenza: "", riporto: "" }),
          [field]: value,
        },
      },
    }));
  };

  const updateOrario = (field, value) => {
    setConfig((prev) => ({
      ...prev,
      orario: {
        ...prev.orario,
        [field]: value,
      },
    }));
  };

  const updateBlocco = (field, value) => {
    setConfig((prev) => ({
      ...prev,
      orario: {
        ...prev.orario,
        blocchi: {
          ...(prev.orario?.blocchi || {}),
          [field]: value,
        },
      },
    }));
  };

  const handleAddYear = () => {
    const nextYear = String(
      Math.max(...availableYears.map((y) => parseInt(y, 10) || 2026)) + 1
    );
    setConfig((prev) => ({
      ...prev,
      anni: {
        ...prev.anni,
        [nextYear]: createDefaultYearData(nextYear),
      },
    }));
    setSelectedYear(nextYear);
    toast.info(`Anno ${nextYear} aggiunto (ricordati di salvare).`);
  };

  // --- GESTIONE FESTIVITÀ / CHIUSURE ---
  const openCreateHoliday = () => {
    setEditingHoliday(null);
    setHolidayForm({
      ...EMPTY_HOLIDAY_FORM,
      data: `${selectedYear}-01-01`,
    });
    setIsHolidayDialogOpen(true);
  };

  const openEditHoliday = (h) => {
    setEditingHoliday(h);
    setHolidayForm({
      data: h.data || "",
      nome: h.nome || "",
      tipo: h.tipo || "festivita_nazionale",
      orario: h.orario || "",
      oreEffettive: h.oreEffettive !== null && h.oreEffettive !== undefined ? String(h.oreEffettive) : "",
      oreScalate: h.oreScalate !== null && h.oreScalate !== undefined ? String(h.oreScalate) : "",
    });
    setIsHolidayDialogOpen(true);
  };

  const handleSaveHoliday = (e) => {
    e.preventDefault();
    if (!holidayForm.data || !holidayForm.nome.trim()) return;

    const eff =
      holidayForm.oreEffettive !== ""
        ? parseFloat(holidayForm.oreEffettive.replace(",", "."))
        : null;
    const scal =
      holidayForm.oreScalate !== ""
        ? parseFloat(holidayForm.oreScalate.replace(",", "."))
        : eff !== null
        ? calcOreScalate(eff, Boolean(config?.orario?.arrotondaPerEccesso))
        : null;

    const entry = {
      id: editingHoliday?.id || `h_${Date.now()}`,
      data: holidayForm.data,
      nome: holidayForm.nome.trim(),
      tipo: holidayForm.tipo,
      orario: (holidayForm.orario || "").trim(),
      oreEffettive: Number.isFinite(eff) ? eff : null,
      oreScalate: Number.isFinite(scal) ? scal : null,
    };

    const currentList = Array.isArray(currentYearData?.festivita)
      ? currentYearData.festivita
      : [];
    const nextList = editingHoliday
      ? currentList.map((item) => (item.id === editingHoliday.id ? entry : item))
      : [...currentList, entry];

    setDraftHolidaysByYear((prev) => ({
      ...prev,
      [selectedYear]: nextList,
    }));

    setConfig((prev) => {
      const basePrev = prev || createInitialFerieConfig();
      const yearObj = basePrev.anni?.[selectedYear] || createDefaultYearData(selectedYear);
      return {
        ...basePrev,
        anni: {
          ...(basePrev.anni || {}),
          [selectedYear]: {
            ...yearObj,
            festivita: nextList,
          },
        },
      };
    });

    setIsHolidayDialogOpen(false);
    setEditingHoliday(null);
    toast.success("Giornata salvata nella bozza (clicca Salva configurazione per confermare su Firebase).");
  };

  const handleDeleteHoliday = (h) => {
    if (!window.confirm(`Eliminare "${h.nome}" (${h.data})?`)) return;
    const currentList = Array.isArray(currentYearData?.festivita)
      ? currentYearData.festivita
      : [];
    const nextList = currentList.filter((item) => item.id !== h.id);

    setDraftHolidaysByYear((prev) => ({
      ...prev,
      [selectedYear]: nextList,
    }));

    setConfig((prev) => {
      const basePrev = prev || createInitialFerieConfig();
      const yearObj = basePrev.anni?.[selectedYear] || createDefaultYearData(selectedYear);
      return {
        ...basePrev,
        anni: {
          ...(basePrev.anni || {}),
          [selectedYear]: {
            ...yearObj,
            festivita: nextList,
          },
        },
      };
    });
    toast.info('Giornata rimossa dalla bozza (clicca "Salva configurazione" per confermare su Firebase).');
  };

  // --- SALVA SU FIRESTORE (ferie_config + sync festivitaPerAnno in app_params, per utente e per anno) ---
  const handleSaveAll = async () => {
    if (!user || !config) return;
    setSaving(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);

      // Costruisce la mappa completa festivitaPerAnno preservando tutti gli anni esistenti
      const nextFestivitaPerAnno = {
        ...(appParams?.orario?.festivitaPerAnno || {}),
      };
      Object.entries(config.anni || {}).forEach(([yr, yObj]) => {
        if (Array.isArray(yObj?.festivita)) {
          nextFestivitaPerAnno[yr] = yObj.festivita;
        }
      });

      await setDoc(
        userConfigDoc(db, "ferie_config", user.uid),
        {
          ...config,
          creato_da: user.uid,
          autore_nome: author,
          updatedAt: now,
        },
        { merge: true }
      );

      // Sincronizza le festività per anno anche in app_params (senza toccare dotazioni, saldi o altri parametri)
      await setDoc(
        userConfigDoc(db, "settings", user.uid, "app_params"),
        {
          orario: {
            ...(appParams?.orario || {}),
            festivitaPerAnno: nextFestivitaPerAnno,
          },
          creato_da: user.uid,
          autore_nome: author,
          updatedAt: now,
        },
        { merge: true }
      );

      setDraftHolidaysByYear({});
      toast.success("Configurazione Ferie e Banca Ore salvata!");
    } catch (err) {
      console.error("Errore salvataggio Ferie:", err);
      toast.error("Errore durante il salvataggio.");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !config) {
    return <div className="p-10 text-center font-bold">Caricamento Ferie e Banca Ore...</div>;
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      {/* HEADER */}
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <SectionIcon section="ferie" variant={brand?.sectionIcons?.ferie} size={26} color="var(--bc-accent)" />
            {getSectionName(brand, "ferie")}
          </h2>
          <p className="hidden md:block text-slate-500 text-xs font-medium mt-1">
            Registro assenze, dotazioni annue, scadenze, orario di lavoro e festività aziendali.
          </p>
          <LastUpdatedBar items={[...records, config]} />
        </div>
        {subTab !== "registro" && subTab !== "banca_ore" && subTab !== "anno" && subTab !== "piano2027" && subTab !== "revisione" && subTab !== "importa" && subTab !== "stato" && (
          <Button
            id="btn-salva-ferie-config"
            onClick={handleSaveAll}
            disabled={saving}
            className="rounded-2xl bg-slate-900 hover:bg-slate-800 px-5 font-bold h-11"
          >
            <Save className="mr-1.5" size={16} />
            {saving ? "Salvataggio..." : "Salva configurazione"}
          </Button>
        )}
      </header>

      {/* SELETTORE ANNO + SUB-TAB (Mobile: barra compatta <=48px; Desktop: schede complete) */}
      <div className="md:hidden h-12 flex items-center gap-2">
        <select
          id="ferie-mobile-year"
          aria-label="Anno Ferie"
          value={selectedYear}
          onChange={(e) => setSelectedYear(e.target.value)}
          className="h-11 px-3 rounded-xl border border-slate-200 text-xs font-black shrink-0"
        >
          {availableYears.map((yr) => (
            <option key={yr} value={yr}>
              {yr}
            </option>
          ))}
        </select>

        <select
          id="ferie-mobile-subtab"
          data-testid="ferie-mobile-subtab"
          aria-label="Vista interna Ferie"
          value={subTab}
          onChange={(e) => setSubTab(e.target.value)}
          className="h-11 flex-1 min-w-0 px-3 rounded-xl border border-slate-200 text-xs font-black"
        >
          <option value="registro">Registro ({yearRecordsCount})</option>
          <option value="anno">Vista Anno</option>
          <option value="piano2027">Piano 2027</option>
          <option value="revisione">Revisione</option>
          <option value="importa">Importa</option>
          <option value="stato">Stato</option>
          <option value="banca_ore">Banca ore</option>
          <option value="dotazioni">Dotazioni & Scadenze</option>
          <option value="orario">Orario & Blocchi</option>
          <option value="festivita">Festività ({sortedHolidays.length})</option>
        </select>
      </div>

      <div className="hidden md:flex flex-row justify-between items-center gap-3">
        <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-100 shadow-sm shrink-0">
          {availableYears.map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => setSelectedYear(yr)}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
                selectedYear === yr
                  ? "bc-tab-active shadow-sm"
                  : "bc-tab-inactive"
              }`}
            >
              {yr}
            </button>
          ))}
          <button
            type="button"
            onClick={handleAddYear}
            title="Aggiungi nuovo anno"
            className="px-2.5 py-2 rounded-xl text-xs font-black bc-tab-inactive"
          >
            <Plus size={14} />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-100 shadow-sm">
          {[
            { id: "registro", label: `Registro (${yearRecordsCount})`, icon: ClipboardList },
            { id: "anno", label: "Vista Anno", icon: Grid3X3 },
            { id: "piano2027", label: "Piano 2027", icon: Sparkles },
            { id: "revisione", label: "Revisione", icon: ClipboardCheck },
            { id: "importa", label: "Importa", icon: Upload },
            { id: "stato", label: "Stato", icon: FileText },
            { id: "banca_ore", label: "Banca ore", icon: Clock },
            { id: "dotazioni", label: "Dotazioni & Scadenze", icon: Layers },
            { id: "orario", label: "Orario & Blocchi", icon: Clock },
            { id: "festivita", label: `Festività (${sortedHolidays.length})`, icon: CalendarIcon },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all ${
                  active ? "bc-tab-active shadow-sm" : "bc-tab-inactive"
                }`}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* CRUSCOTTO SALDI IN ALTO (STEP 19) — nascosto in Vista Anno per tenere i 12 mesi in un solo schermo */}
      {subTab !== "anno" && subTab !== "piano2027" && subTab !== "stato" && (
        <FerieCruscotto
          records={records}
          config={config}
          bancaOreDoc={bancaOreDoc}
          selectedYear={selectedYear}
        />
      )}

      {/* ================================================================= */}
      {/* TAB 0: REGISTRO DELLE ASSENZE (STEP 18)                           */}
      {/* ================================================================= */}
      {subTab === "registro" && (
        <FerieRegistro
          records={records}
          config={config}
          selectedYear={selectedYear}
          prefillDate={prefillDate}
          onConsumePrefill={() => setPrefillDate(null)}
        />
      )}

      {/* ================================================================= */}
      {/* TAB VISTA ANNO (#/ferie/anno — STEP 21)                           */}
      {/* ================================================================= */}
      {subTab === "anno" && (
        <FerieAnno
          records={records}
          config={config}
          selectedYear={selectedYear}
          onSelectYear={setSelectedYear}
          onAddAbsenceForDate={(isoDate) => {
            setPrefillDate(isoDate);
            setSubTab("registro");
          }}
        />
      )}

      {/* ================================================================= */}
      {/* TAB PIANO 2027 (#/ferie/2027 — STEP 22)                           */}
      {/* ================================================================= */}
      {subTab === "piano2027" && <FeriePiano2027 config={config} />}

      {/* ================================================================= */}
      {/* TAB REVISIONE QUINDICINALE (#/ferie/revisione — STEP 23)          */}
      {/* ================================================================= */}
      {subTab === "revisione" && (
        <FerieRevisione
          records={records}
          config={config}
          bancaOreDoc={bancaOreDoc}
          selectedYear={selectedYear}
        />
      )}

      {/* ================================================================= */}
      {/* TAB IMPORTA & PARITÀ (#/ferie/importa — STEP 24)                  */}
      {/* ================================================================= */}
      {subTab === "importa" && (
        <FerieImporta
          records={records}
          config={config}
          bancaOreDoc={bancaOreDoc}
          selectedYear={selectedYear}
        />
      )}

      {/* ================================================================= */}
      {/* TAB STATO & EXPORT JSON (#/ferie/stato — STEP 25)                 */}
      {/* ================================================================= */}
      {subTab === "stato" && (
        <FerieStato
          records={records}
          config={config}
          bancaOreDoc={bancaOreDoc}
          selectedYear={selectedYear}
        />
      )}

      {/* ================================================================= */}
      {/* TAB BANCA ORE A DIFFERENZA E LOTTI (STEP 20)                      */}
      {/* ================================================================= */}
      {subTab === "banca_ore" && (
        <FerieBancaOre bancaOreDoc={bancaOreDoc} records={records} />
      )}

      {/* ================================================================= */}
      {/* TAB 1: CATEGORIE, DOTAZIONI PER ANNO E SCADENZE                   */}
      {/* ================================================================= */}
      {subTab === "dotazioni" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {FERIE_CATEGORIES_META.map((cat) => {
            const dot = currentYearData?.dotazioni?.[cat.id] || { valore: "", fonte: "" };
            const scad = config.scadenze?.[cat.id] || {
              scadenza: cat.defaultScadenza,
              riporto: cat.defaultRiporto,
            };
            const isEmpty =
              dot.valore === "" || dot.valore === null || dot.valore === undefined;

            return (
              <Card
                key={cat.id}
                className="border-none shadow-xl rounded-[2rem] bg-white flex flex-col justify-between"
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base font-black text-slate-900">
                        {cat.nome}
                      </CardTitle>
                      <p className="text-[10px] font-bold uppercase text-slate-400 mt-0.5">
                        Unità: {cat.unita} {cat.consuma ? "• A consumo" : "• Solo conteggio"}
                      </p>
                    </div>
                    <Badge
                      className={`border-none text-[9px] font-black uppercase ${
                        !cat.consuma
                          ? "bg-slate-100 text-slate-600"
                          : isEmpty
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {!cat.consuma
                        ? "Solo conteggio"
                        : isEmpty
                        ? "da definire"
                        : `${dot.valore} ${cat.unita}`}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3.5">
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <Label className="text-[9px] font-black uppercase text-slate-400">
                          Dotazione {selectedYear} ({cat.unita})
                        </Label>
                        <Input
                          type="number"
                          step="0.5"
                          placeholder={cat.consuma ? "da definire" : "—"}
                          disabled={!cat.consuma}
                          value={dot.valore ?? ""}
                          onChange={(e) =>
                            updateDotazione(
                              cat.id,
                              "valore",
                              e.target.value === "" ? "" : parseFloat(e.target.value)
                            )
                          }
                          className="bg-white border-slate-200 rounded-xl h-9 text-sm font-black mt-1"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label className="text-[9px] font-black uppercase text-slate-400">
                          Fonte / Nota {selectedYear}
                        </Label>
                        <Input
                          placeholder="Es. Busta paga, HR, da riconfermare..."
                          value={dot.fonte ?? ""}
                          onChange={(e) => updateDotazione(cat.id, "fonte", e.target.value)}
                          className="bg-white border-slate-200 rounded-xl h-9 text-xs font-medium mt-1"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <Label className="text-[9px] font-black uppercase text-slate-400">
                        Scadenza
                      </Label>
                      <Input
                        value={scad.scadenza ?? ""}
                        onChange={(e) => updateScadenza(cat.id, "scadenza", e.target.value)}
                        className="bg-slate-50 border-none rounded-xl h-9 text-xs font-semibold mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-[9px] font-black uppercase text-slate-400">
                        Riporto
                      </Label>
                      <Input
                        value={scad.riporto ?? ""}
                        onChange={(e) => updateScadenza(cat.id, "riporto", e.target.value)}
                        className="bg-slate-50 border-none rounded-xl h-9 text-xs font-semibold mt-1"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: ORARIO DI LAVORO, BLOCCHI E ARROTONDAMENTO                 */}
      {/* ================================================================= */}
      {subTab === "orario" && (
        <div className="space-y-6">
          <Card className="border-none shadow-xl rounded-[2.5rem] bg-slate-900 text-white">
            <CardContent className="p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Orario settimanale contrattuale
                </p>
                <p className="text-4xl font-black text-emerald-400 mt-1">
                  {totalWeeklyHours} ore / settimana
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Lun–Gio: {config.orario.lunGioOre}h ({config.orario.lunGioMattina}, pausa {config.orario.pausaOre}h, {config.orario.lunGioPomeriggio}) • Ven: {config.orario.venerdiOre}h ({config.orario.venerdiOrario})
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg font-black text-slate-900">
                  Orario giornaliero (modificabile)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-[9px] font-black uppercase text-slate-400">
                      Ore Lunedì–Giovedì
                    </Label>
                    <Input
                      type="number"
                      step="0.5"
                      value={config.orario.lunGioOre}
                      onChange={(e) =>
                        updateOrario("lunGioOre", parseFloat(e.target.value) || 0)
                      }
                      className="bg-slate-50 border-none rounded-xl h-10 font-black mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[9px] font-black uppercase text-slate-400">
                      Pausa pranzo (ore)
                    </Label>
                    <Input
                      type="number"
                      step="0.5"
                      value={config.orario.pausaOre}
                      onChange={(e) =>
                        updateOrario("pausaOre", parseFloat(e.target.value) || 0)
                      }
                      className="bg-slate-50 border-none rounded-xl h-10 font-black mt-1"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-[9px] font-black uppercase text-slate-400">
                      Fascia mattina (Lun–Gio)
                    </Label>
                    <Input
                      value={config.orario.lunGioMattina}
                      onChange={(e) => updateOrario("lunGioMattina", e.target.value)}
                      className="bg-slate-50 border-none rounded-xl h-10 font-bold text-xs mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[9px] font-black uppercase text-slate-400">
                      Fascia pomeriggio (Lun–Gio)
                    </Label>
                    <Input
                      value={config.orario.lunGioPomeriggio}
                      onChange={(e) => updateOrario("lunGioPomeriggio", e.target.value)}
                      className="bg-slate-50 border-none rounded-xl h-10 font-bold text-xs mt-1"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <Label className="text-[9px] font-black uppercase text-slate-400">
                      Ore Venerdì
                    </Label>
                    <Input
                      type="number"
                      step="0.5"
                      value={config.orario.venerdiOre}
                      onChange={(e) =>
                        updateOrario("venerdiOre", parseFloat(e.target.value) || 0)
                      }
                      className="bg-slate-50 border-none rounded-xl h-10 font-black mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[9px] font-black uppercase text-slate-400">
                      Fascia Venerdì
                    </Label>
                    <Input
                      value={config.orario.venerdiOrario}
                      onChange={(e) => updateOrario("venerdiOrario", e.target.value)}
                      className="bg-slate-50 border-none rounded-xl h-10 font-bold text-xs mt-1"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg font-black text-slate-900">
                  Blocchi permessi a ore & Arrotondamento
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-[9px] font-black uppercase text-slate-400">
                      Mattina (ore)
                    </Label>
                    <Input
                      type="number"
                      step="0.5"
                      value={config.orario.blocchi.mattina}
                      onChange={(e) =>
                        updateBlocco("mattina", parseFloat(e.target.value) || 0)
                      }
                      className="bg-slate-50 border-none rounded-xl h-10 font-black mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[9px] font-black uppercase text-slate-400">
                      Pomeriggio (ore)
                    </Label>
                    <Input
                      type="number"
                      step="0.5"
                      value={config.orario.blocchi.pomeriggio}
                      onChange={(e) =>
                        updateBlocco("pomeriggio", parseFloat(e.target.value) || 0)
                      }
                      className="bg-slate-50 border-none rounded-xl h-10 font-black mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[9px] font-black uppercase text-slate-400">
                      Venerdì intero (ore)
                    </Label>
                    <Input
                      type="number"
                      step="0.5"
                      value={config.orario.blocchi.venerdiIntero}
                      onChange={(e) =>
                        updateBlocco("venerdiIntero", parseFloat(e.target.value) || 0)
                      }
                      className="bg-slate-50 border-none rounded-xl h-10 font-black mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[9px] font-black uppercase text-slate-400">
                      Giornata intera (ore)
                    </Label>
                    <Input
                      type="number"
                      step="0.5"
                      value={config.orario.blocchi.giornataIntera}
                      onChange={(e) =>
                        updateBlocco("giornataIntera", parseFloat(e.target.value) || 0)
                      }
                      className="bg-slate-50 border-none rounded-xl h-10 font-black mt-1"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-100 space-y-2.5">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-black text-blue-950">
                        Arrotonda per eccesso all'ora intera
                      </p>
                      <p className="text-[10px] text-blue-800">
                        Es. 08:30–12:00 = 3,5 ore effettive → 4 ore scalate
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(config.orario.arrotondaPerEccesso)}
                      onChange={(e) =>
                        updateOrario("arrotondaPerEccesso", e.target.checked)
                      }
                      className="h-5 w-5 accent-blue-600 rounded cursor-pointer"
                    />
                  </label>

                  <div className="flex items-center gap-2 pt-2 border-t border-blue-100 text-xs">
                    <Calculator size={14} className="text-blue-600 shrink-0" />
                    <span className="font-bold text-slate-600">Prova:</span>
                    <Input
                      type="number"
                      step="0.5"
                      value={sampleEffettive}
                      onChange={(e) => setSampleEffettive(e.target.value)}
                      className="w-20 h-8 bg-white border-blue-200 rounded-lg text-xs font-black"
                    />
                    <span className="text-slate-500 font-semibold">
                      h effettive ={" "}
                      <strong className="text-blue-700">
                        {calcOreScalate(
                          parseFloat(sampleEffettive),
                          Boolean(config.orario.arrotondaPerEccesso)
                        )}{" "}
                        h scalate
                      </strong>
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: FESTIVITÀ, CHIUSURE AZIENDALI E SEMI-FESTIVI PER ANNO      */}
      {/* ================================================================= */}
      {subTab === "festivita" && (
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3">
            <div>
              <CardTitle className="text-lg font-black text-slate-900">
                Festività, Chiusure e Semi-festivi — {selectedYear}
              </CardTitle>
              <p className="text-xs text-slate-500">
                Calendario modificabile per anno. Dopo le modifiche clicca "Salva configurazione" in alto.
              </p>
            </div>
            <Button
              type="button"
              onClick={openCreateHoliday}
              className="rounded-xl bg-slate-900 text-xs font-bold h-10"
            >
              <Plus size={14} className="mr-1.5" /> Aggiungi giornata
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {sortedHolidays.length === 0 ? (
              <p className="text-center text-slate-400 py-8 text-xs font-bold">
                Nessuna festività o chiusura registrata per il {selectedYear}.
              </p>
            ) : (
              sortedHolidays.map((h) => (
                <div
                  key={h.id}
                  className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-black text-slate-800 shrink-0">
                      {h.data
                        ? new Date(h.data + "T12:00:00").toLocaleDateString("it-IT", {
                            day: "2-digit",
                            month: "short",
                            weekday: "short",
                          })
                        : "—"}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-black text-slate-900">{h.nome}</p>
                        <Badge
                          className={`${getHolidayBadgeClass(h.tipo)} hover:opacity-90 border-none text-[9px] font-black uppercase`}
                        >
                          {getHolidayTypeLabel(h.tipo)}
                        </Badge>
                      </div>
                      {(h.orario || h.oreEffettive !== null) && (
                        <p className="text-[11px] font-semibold text-blue-700 mt-0.5 flex items-center gap-1">
                          <Info size={11} />
                          {h.orario ? `Orario ${h.orario}` : ""}
                          {h.oreEffettive !== null ? ` • ${h.oreEffettive}h effettive` : ""}
                          {h.oreScalate !== null ? ` • ${h.oreScalate}h scalate` : ""}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => openEditHoliday(h)}
                      title="Modifica giornata"
                      className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHoliday(h)}
                      title="Elimina giornata"
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* DIALOG AGGIUNGI / MODIFICA FESTIVITÀ */}
      <Dialog open={isHolidayDialogOpen} onOpenChange={setIsHolidayDialogOpen}>
        <DialogContent className="sm:max-w-[440px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-black">
              {editingHoliday ? "Modifica Giornata" : "Nuova Festività / Chiusura"}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Aggiungi una festività nazionale, chiusura aziendale o giornata semi-festiva per il {selectedYear}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveHoliday} className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">Data</Label>
                <Input
                  required
                  type="date"
                  value={holidayForm.data}
                  onChange={(e) => setHolidayForm({ ...holidayForm, data: e.target.value })}
                  className="bg-slate-50 border-none rounded-xl font-bold text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">Tipo</Label>
                <select
                  value={holidayForm.tipo}
                  onChange={(e) => setHolidayForm({ ...holidayForm, tipo: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border-none text-xs font-bold outline-none"
                >
                  {HOLIDAY_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-slate-400">Nome</Label>
              <Input
                required
                placeholder="Es. Chiusura aziendale, Semi-festivo 31/12"
                value={holidayForm.nome}
                onChange={(e) => setHolidayForm({ ...holidayForm, nome: e.target.value })}
                className="bg-slate-50 border-none rounded-xl font-bold"
              />
            </div>

            {holidayForm.tipo === "semi_festivo" && (
              <div className="grid grid-cols-3 gap-2.5 p-3 rounded-2xl bg-blue-50/70 border border-blue-100">
                <div>
                  <Label className="text-[9px] font-black uppercase text-blue-800">Orario</Label>
                  <Input
                    placeholder="08:30-12:00"
                    value={holidayForm.orario}
                    onChange={(e) => setHolidayForm({ ...holidayForm, orario: e.target.value })}
                    className="bg-white border-blue-200 rounded-xl h-9 text-xs font-bold mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[9px] font-black uppercase text-blue-800">Ore eff.</Label>
                  <Input
                    type="number"
                    step="0.5"
                    placeholder="3.5"
                    value={holidayForm.oreEffettive}
                    onChange={(e) =>
                      setHolidayForm({ ...holidayForm, oreEffettive: e.target.value })
                    }
                    className="bg-white border-blue-200 rounded-xl h-9 text-xs font-black mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[9px] font-black uppercase text-blue-800">Ore scal.</Label>
                  <Input
                    type="number"
                    step="0.5"
                    placeholder="4"
                    value={holidayForm.oreScalate}
                    onChange={(e) =>
                      setHolidayForm({ ...holidayForm, oreScalate: e.target.value })
                    }
                    className="bg-white border-blue-200 rounded-xl h-9 text-xs font-black mt-1"
                  />
                </div>
              </div>
            )}

            <Button
              type="submit"
              className="w-full bg-slate-900 hover:bg-slate-800 rounded-xl h-11 font-bold"
            >
              {editingHoliday ? "Aggiorna Giornata" : "Aggiungi Giornata"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
