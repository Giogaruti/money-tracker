import React, { useState, useEffect, useMemo } from "react";
import { db } from "../firebase/config";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Save,
  RotateCcw,
  Plus,
  Trash2,
  CheckCircle2,
  Banknote,
  TrendingUp,
  PiggyBank,
  CalendarDays,
  Clock,
  Anchor,
  History,
} from "lucide-react";
import {
  createInitialAppParams,
  computeBudgetLibero,
  loadOrMigrateAppParams,
  saveAppParamsAndSync,
  formatHistoryLine,
} from "../utils/appParamsUtils";
import { HOLIDAY_TYPES, FERIE_CATEGORIES_META } from "../utils/ferieUtils";

const GROUPS = [
  { id: "stipendio", label: "Stipendio", icon: Banknote },
  { id: "risparmio", label: "Risparmio", icon: TrendingUp },
  { id: "budget", label: "Budget", icon: PiggyBank },
  { id: "ferie", label: "Ferie", icon: CalendarDays },
  { id: "orario", label: "Orario", icon: Clock },
  { id: "bancaOre", label: "Banca ore", icon: Anchor },
];

export default function ImpostazioniParametri({ user }) {
  const [params, setParams] = useState(null);
  const [activeGroup, setActiveGroup] = useState("stipendio");
  const [selectedFerieYear, setSelectedFerieYear] = useState("2026");
  const [selectedHolidayYear, setSelectedHolidayYear] = useState("2026");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveConfirmation, setSaveConfirmation] = useState("");

  const defaults = useMemo(() => createInitialAppParams(), []);

  useEffect(() => {
    if (!user) return;
    let mounted = true;
    loadOrMigrateAppParams(db, user)
      .then((loaded) => {
        if (mounted) {
          setParams(loaded);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error("Errore caricamento parametri:", err);
        if (mounted) {
          setParams(createInitialAppParams());
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [user]);

  const budgetCalc = useMemo(
    () => (params ? computeBudgetLibero(params) : { calcolato: 700, isForzato: false, effettivo: 700 }),
    [params]
  );

  const historyLine = useMemo(() => formatHistoryLine(params, user), [params, user]);

  const handleSave = async () => {
    if (!user || !params) return;
    setSaving(true);
    setSaveConfirmation("");
    try {
      const saved = await saveAppParamsAndSync(db, params, user, "Salvataggio da #/impostazioni");
      setParams(saved);
      const line = formatHistoryLine(saved, user);
      setSaveConfirmation(`Parametri salvati e sincronizzati in tutta l'app. ${line || ""}`);
      toast.success("Tutti i parametri salvati e sincronizzati!");
    } catch (err) {
      console.error("Errore salvataggio parametri:", err);
      toast.error("Errore durante il salvataggio dei parametri.");
    } finally {
      setSaving(false);
    }
  };

  const updateField = (group, key, field, value) => {
    setParams((prev) => ({
      ...prev,
      [group]: {
        ...prev[group],
        [key]: {
          ...prev[group][key],
          [field]: value,
        },
      },
    }));
  };

  const resetField = (group, key) => {
    const defVal = defaults[group]?.[key];
    if (defVal === undefined) return;
    setParams((prev) => ({
      ...prev,
      [group]: {
        ...prev[group],
        [key]: JSON.parse(JSON.stringify(defVal)),
      },
    }));
    toast.info("Valore iniziale ripristinato (clicca Salva parametri per confermare).");
  };

  if (loading || !params) {
    return (
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white p-8 text-center font-bold text-slate-500">
        Caricamento parametri configurabili...
      </Card>
    );
  }

  const ferieYears = Object.keys(params.ferie.dotazioniPerAnno || {}).sort();
  const holidayYears = Object.keys(params.orario.festivitaPerAnno || {}).sort();
  const weeklyHours =
    Math.round(
      ((Number(params.orario.lunGioOre.valore) || 0) * 4 +
        (Number(params.orario.venerdiOre.valore) || 0)) *
        100
    ) / 100;

  return (
    <div className="space-y-5">
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-slate-900 text-white">
        <CardContent className="p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="space-y-1">
            <h3 className="text-xl font-black tracking-tight">
              Parametri dell'App (Unica Fonte di Verità)
            </h3>
            <p className="text-xs text-slate-300">
              Modifica stipendio, mensilità, PAC, budget, dotazioni ferie, orario e banca ore senza toccare il codice.
            </p>
            {historyLine && (
              <p
                id="impostazioni-last-updated"
                data-testid="impostazioni-last-updated"
                className="text-[11px] font-bold text-emerald-400 flex items-center gap-1.5 pt-1"
              >
                <History size={12} /> {historyLine}
              </p>
            )}
          </div>
          <Button
            id="btn-salva-parametri-app"
            data-testid="btn-salva-parametri-app"
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase px-6 h-11 shrink-0"
          >
            <Save size={15} className="mr-1.5" />
            {saving ? "Salvataggio..." : "Salva parametri"}
          </Button>
        </CardContent>
      </Card>

      {saveConfirmation && (
        <div
          id="impostazioni-save-confirmation"
          data-testid="impostazioni-save-confirmation"
          role="status"
          className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-200 text-xs font-black text-emerald-900 flex items-center gap-2"
        >
          <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
          {saveConfirmation}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-100 shadow-sm">
        {GROUPS.map((g) => {
          const Icon = g.icon;
          const active = activeGroup === g.id;
          return (
            <button
              key={g.id}
              id={`tab-impostazioni-${g.id}`}
              data-testid={`tab-impostazioni-${g.id}`}
              type="button"
              onClick={() => setActiveGroup(g.id)}
              className={`flex-1 min-w-[110px] flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-black transition-all ${
                active
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon size={14} /> {g.label}
            </button>
          );
        })}
      </div>

      {/* GRUPPO 1: STIPENDIO E MENSILITÀ */}
      {activeGroup === "stipendio" && (
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-black text-slate-900">
              1. Stipendio e Mensilità Extra
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <ParamRow
              id="param-stipendio-netto"
              label="Stipendio netto mensile"
              param={params.stipendio.stipendioNetto}
              showDecorrenza
              onChange={(f, v) => updateField("stipendio", "stipendioNetto", f, v)}
              onReset={() => resetField("stipendio", "stipendioNetto")}
            />

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-3">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <p className="text-xs font-black uppercase text-slate-800">
                    Mensilità extra (lista modificabile)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Attiva la ricorrenza annuale per 13esima/14esima; lascia disattivata per eccezioni o premi una tantum.
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => resetField("stipendio", "mensilitaExtra")}
                    className="rounded-xl text-[10px] font-bold h-8"
                  >
                    <RotateCcw size={11} className="mr-1" /> Ripristina iniziali
                  </Button>
                  <Button
                    id="btn-aggiungi-mensilita-extra"
                    type="button"
                    size="sm"
                    onClick={() =>
                      setParams((prev) => ({
                        ...prev,
                        stipendio: {
                          ...prev.stipendio,
                          mensilitaExtra: [
                            ...prev.stipendio.mensilitaExtra,
                            {
                              id: `extra_${Date.now()}`,
                              nome: "Nuova mensilità",
                              importo: 0,
                              data: "",
                              ricorrenzaAnnuale: false,
                              giorno: 15,
                              mese: 12,
                              quotaDeposito: 0,
                              quotaRegaliSfizi: 0,
                              nota: "",
                            },
                          ],
                        },
                      }))
                    }
                    className="rounded-xl bg-slate-900 text-[10px] font-bold h-8"
                  >
                    <Plus size={12} className="mr-1" /> Aggiungi mensilità
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                {params.stipendio.mensilitaExtra.map((item, idx) => {
                  const isRecurring = Boolean(item.ricorrenzaAnnuale);
                  const derivedDay =
                    item.giorno ||
                    (item.data && /^\d{4}-\d{2}-\d{2}$/.test(item.data)
                      ? Number(item.data.slice(8, 10))
                      : 15);
                  const derivedMonth =
                    item.mese ||
                    (item.data && /^\d{4}-\d{2}-\d{2}$/.test(item.data)
                      ? Number(item.data.slice(5, 7))
                      : 12);

                  return (
                    <div
                      key={item.id || idx}
                      className="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100">
                        <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                          <input
                            id={`param-extra-ricorrente-${idx}`}
                            type="checkbox"
                            checked={isRecurring}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              const next = [...params.stipendio.mensilitaExtra];
                              next[idx] = {
                                ...next[idx],
                                ricorrenzaAnnuale: checked,
                                giorno: derivedDay,
                                mese: derivedMonth,
                              };
                              setParams((p) => ({
                                ...p,
                                stipendio: { ...p.stipendio, mensilitaExtra: next },
                              }));
                            }}
                            className="h-4 w-4 accent-emerald-600 rounded"
                          />
                          Ricorrenza annuale (ogni anno in tutta la proiezione)
                        </label>
                        {isRecurring ? (
                          <Badge className="bg-emerald-100 text-emerald-800 border-none text-[9px] font-black uppercase">
                            Ogni anno il {String(derivedDay).padStart(2, "0")}/{String(derivedMonth).padStart(2, "0")}
                          </Badge>
                        ) : (
                          <Badge className="bg-slate-100 text-slate-600 border-none text-[9px] font-black uppercase">
                            Voce singola / Eccezione
                          </Badge>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                        <div>
                          <Label className="text-[9px] font-black uppercase text-slate-400">Nome</Label>
                          <Input
                            id={`param-extra-nome-${idx}`}
                            value={item.nome}
                            onChange={(e) => {
                              const next = [...params.stipendio.mensilitaExtra];
                              next[idx] = { ...next[idx], nome: e.target.value };
                              setParams((p) => ({ ...p, stipendio: { ...p.stipendio, mensilitaExtra: next } }));
                            }}
                            className="h-9 bg-slate-50 border-none rounded-xl text-xs font-bold mt-0.5"
                          />
                        </div>
                        <div>
                          <Label className="text-[9px] font-black uppercase text-slate-400">Importo (EUR)</Label>
                          <Input
                            id={`param-extra-importo-${idx}`}
                            type="number"
                            step="1"
                            value={item.importo}
                            onChange={(e) => {
                              const next = [...params.stipendio.mensilitaExtra];
                              next[idx] = { ...next[idx], importo: parseFloat(e.target.value) || 0 };
                              setParams((p) => ({ ...p, stipendio: { ...p.stipendio, mensilitaExtra: next } }));
                            }}
                            className="h-9 bg-slate-50 border-none rounded-xl text-xs font-black mt-0.5"
                          />
                        </div>

                        {isRecurring ? (
                          <div className="grid grid-cols-2 gap-1.5">
                            <div>
                              <Label className="text-[9px] font-black uppercase text-slate-400">Giorno</Label>
                              <Input
                                id={`param-extra-giorno-${idx}`}
                                type="number"
                                min="1"
                                max="31"
                                value={derivedDay}
                                onChange={(e) => {
                                  const next = [...params.stipendio.mensilitaExtra];
                                  next[idx] = {
                                    ...next[idx],
                                    giorno: Math.min(31, Math.max(1, parseInt(e.target.value, 10) || 1)),
                                  };
                                  setParams((p) => ({ ...p, stipendio: { ...p.stipendio, mensilitaExtra: next } }));
                                }}
                                className="h-9 bg-slate-50 border-none rounded-xl text-xs font-bold mt-0.5"
                              />
                            </div>
                            <div>
                              <Label className="text-[9px] font-black uppercase text-slate-400">Mese</Label>
                              <Input
                                id={`param-extra-mese-${idx}`}
                                type="number"
                                min="1"
                                max="12"
                                value={derivedMonth}
                                onChange={(e) => {
                                  const next = [...params.stipendio.mensilitaExtra];
                                  next[idx] = {
                                    ...next[idx],
                                    mese: Math.min(12, Math.max(1, parseInt(e.target.value, 10) || 1)),
                                  };
                                  setParams((p) => ({ ...p, stipendio: { ...p.stipendio, mensilitaExtra: next } }));
                                }}
                                className="h-9 bg-slate-50 border-none rounded-xl text-xs font-bold mt-0.5"
                              />
                            </div>
                          </div>
                        ) : (
                          <div>
                            <Label className="text-[9px] font-black uppercase text-slate-400">Data</Label>
                            <Input
                              id={`param-extra-data-${idx}`}
                              type="date"
                              value={item.data}
                              onChange={(e) => {
                                const next = [...params.stipendio.mensilitaExtra];
                                next[idx] = { ...next[idx], data: e.target.value };
                                setParams((p) => ({ ...p, stipendio: { ...p.stipendio, mensilitaExtra: next } }));
                              }}
                              className="h-9 bg-slate-50 border-none rounded-xl text-xs font-bold mt-0.5"
                            />
                          </div>
                        )}

                        <div>
                          <Label className="text-[9px] font-black uppercase text-slate-400">Al deposito (EUR)</Label>
                          <Input
                            id={`param-extra-deposito-${idx}`}
                            type="number"
                            step="1"
                            value={item.quotaDeposito}
                            onChange={(e) => {
                              const next = [...params.stipendio.mensilitaExtra];
                              next[idx] = { ...next[idx], quotaDeposito: parseFloat(e.target.value) || 0 };
                              setParams((p) => ({ ...p, stipendio: { ...p.stipendio, mensilitaExtra: next } }));
                            }}
                            className="h-9 bg-slate-50 border-none rounded-xl text-xs font-black mt-0.5"
                          />
                        </div>
                        <div>
                          <Label className="text-[9px] font-black uppercase text-slate-400">Regali/sfizi (EUR)</Label>
                          <Input
                            id={`param-extra-regali-${idx}`}
                            type="number"
                            step="1"
                            value={item.quotaRegaliSfizi}
                            onChange={(e) => {
                              const next = [...params.stipendio.mensilitaExtra];
                              next[idx] = { ...next[idx], quotaRegaliSfizi: parseFloat(e.target.value) || 0 };
                              setParams((p) => ({ ...p, stipendio: { ...p.stipendio, mensilitaExtra: next } }));
                            }}
                            className="h-9 bg-slate-50 border-none rounded-xl text-xs font-black mt-0.5"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Input
                          placeholder="Nota libera..."
                          value={item.nota || ""}
                          onChange={(e) => {
                            const next = [...params.stipendio.mensilitaExtra];
                            next[idx] = { ...next[idx], nota: e.target.value };
                            setParams((p) => ({ ...p, stipendio: { ...p.stipendio, mensilitaExtra: next } }));
                          }}
                          className="h-8 bg-slate-50 border-none rounded-xl text-[11px]"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            const next = params.stipendio.mensilitaExtra.filter((_, i) => i !== idx);
                            setParams((p) => ({ ...p, stipendio: { ...p.stipendio, mensilitaExtra: next } }));
                          }}
                          className="text-rose-500 hover:bg-rose-50 rounded-xl h-8 px-2"
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* GRUPPO 2: RISPARMIO */}
      {activeGroup === "risparmio" && (
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-black text-slate-900">
              2. Risparmio, PAC e Proiezione
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ParamRow
              id="param-pac-totale"
              label="PAC mensile totale"
              param={params.risparmio.pacMensileTotale}
              showDecorrenza
              onChange={(f, v) => updateField("risparmio", "pacMensileTotale", f, v)}
              onReset={() => resetField("risparmio", "pacMensileTotale")}
            />

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-3">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <p className="text-xs font-black uppercase text-slate-800">
                  Ripartizione PAC tra strumenti (con data di decorrenza)
                </p>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => resetField("risparmio", "pacRipartizioni")}
                    className="rounded-xl text-[10px] font-bold h-8"
                  >
                    <RotateCcw size={11} className="mr-1" /> Ripristina iniziali
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      setParams((prev) => ({
                        ...prev,
                        risparmio: {
                          ...prev.risparmio,
                          pacRipartizioni: [
                            ...prev.risparmio.pacRipartizioni,
                            {
                              id: `pac_${Date.now()}`,
                              decorrenza: "2026-12-01",
                              nota: "Nuova ripartizione",
                              strumenti: [{ nome: "ETF", importo: 0 }],
                            },
                          ],
                        },
                      }))
                    }
                    className="rounded-xl bg-slate-900 text-[10px] font-bold h-8"
                  >
                    <Plus size={12} className="mr-1" /> Aggiungi decorrenza
                  </Button>
                </div>
              </div>

              {params.risparmio.pacRipartizioni.map((sched, sIdx) => (
                <div key={sched.id || sIdx} className="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                    <div>
                      <Label className="text-[9px] font-black uppercase text-slate-400">Decorrenza</Label>
                      <Input
                        type="date"
                        value={sched.decorrenza || ""}
                        onChange={(e) => {
                          const next = [...params.risparmio.pacRipartizioni];
                          next[sIdx] = { ...next[sIdx], decorrenza: e.target.value };
                          setParams((p) => ({ ...p, risparmio: { ...p.risparmio, pacRipartizioni: next } }));
                        }}
                        className="h-9 bg-slate-50 border-none rounded-xl text-xs font-bold mt-0.5"
                      />
                    </div>
                    <div>
                      <Label className="text-[9px] font-black uppercase text-slate-400">Nota</Label>
                      <Input
                        value={sched.nota || ""}
                        onChange={(e) => {
                          const next = [...params.risparmio.pacRipartizioni];
                          next[sIdx] = { ...next[sIdx], nota: e.target.value };
                          setParams((p) => ({ ...p, risparmio: { ...p.risparmio, pacRipartizioni: next } }));
                        }}
                        className="h-9 bg-slate-50 border-none rounded-xl text-xs mt-0.5"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const next = [...params.risparmio.pacRipartizioni];
                          next[sIdx] = {
                            ...next[sIdx],
                            strumenti: [...(next[sIdx].strumenti || []), { nome: "Nuovo ETF", importo: 0 }],
                          };
                          setParams((p) => ({ ...p, risparmio: { ...p.risparmio, pacRipartizioni: next } }));
                        }}
                        className="rounded-xl text-[10px] font-bold h-8"
                      >
                        <Plus size={11} className="mr-1" /> Strumento
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const next = params.risparmio.pacRipartizioni.filter((_, i) => i !== sIdx);
                          setParams((p) => ({ ...p, risparmio: { ...p.risparmio, pacRipartizioni: next } }));
                        }}
                        className="text-rose-500 hover:bg-rose-50 rounded-xl h-8 px-2"
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {(sched.strumenti || []).map((st, stIdx) => (
                      <div key={stIdx} className="flex items-center gap-2">
                        <Input
                          value={st.nome}
                          onChange={(e) => {
                            const next = [...params.risparmio.pacRipartizioni];
                            const nextSt = [...(next[sIdx].strumenti || [])];
                            nextSt[stIdx] = { ...nextSt[stIdx], nome: e.target.value };
                            next[sIdx] = { ...next[sIdx], strumenti: nextSt };
                            setParams((p) => ({ ...p, risparmio: { ...p.risparmio, pacRipartizioni: next } }));
                          }}
                          className="h-8 bg-slate-50 border-none rounded-xl text-xs font-bold flex-1"
                        />
                        <Input
                          type="number"
                          step="1"
                          value={st.importo}
                          onChange={(e) => {
                            const next = [...params.risparmio.pacRipartizioni];
                            const nextSt = [...(next[sIdx].strumenti || [])];
                            nextSt[stIdx] = { ...nextSt[stIdx], importo: parseFloat(e.target.value) || 0 };
                            next[sIdx] = { ...next[sIdx], strumenti: nextSt };
                            setParams((p) => ({ ...p, risparmio: { ...p.risparmio, pacRipartizioni: next } }));
                          }}
                          className="h-8 w-28 bg-slate-50 border-none rounded-xl text-xs font-black text-right"
                        />
                        <span className="text-[10px] font-black text-slate-400">EUR</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...params.risparmio.pacRipartizioni];
                            next[sIdx] = {
                              ...next[sIdx],
                              strumenti: (next[sIdx].strumenti || []).filter((_, i) => i !== stIdx),
                            };
                            setParams((p) => ({ ...p, risparmio: { ...p.risparmio, pacRipartizioni: next } }));
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <ParamRow
              id="param-versamento-deposito"
              label="Versamento mensile al deposito"
              param={params.risparmio.versamentoDeposito}
              showDecorrenza
              onChange={(f, v) => updateField("risparmio", "versamentoDeposito", f, v)}
              onReset={() => resetField("risparmio", "versamentoDeposito")}
            />
            <ParamRow
              id="param-interesse-deposito"
              label="Interesse annuo del deposito (lordo)"
              param={params.risparmio.interesseDeposito}
              step="0.1"
              showDecorrenza
              onChange={(f, v) => updateField("risparmio", "interesseDeposito", f, v)}
              onReset={() => resetField("risparmio", "interesseDeposito")}
            />
            <ParamRow
              id="param-etf-iniziali"
              label="ETF versati stimati fino a novembre 2026"
              param={params.risparmio.etfVersatiIniziali}
              showDecorrenza
              onChange={(f, v) => updateField("risparmio", "etfVersatiIniziali", f, v)}
              onReset={() => resetField("risparmio", "etfVersatiIniziali")}
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <ParamRow
                id="param-obiettivo-estate-min"
                label="Obiettivo estate minimo"
                param={params.risparmio.obiettivoEstateMin}
                onChange={(f, v) => updateField("risparmio", "obiettivoEstateMin", f, v)}
                onReset={() => resetField("risparmio", "obiettivoEstateMin")}
              />
              <ParamRow
                id="param-obiettivo-estate-max"
                label="Obiettivo estate massimo"
                param={params.risparmio.obiettivoEstateMax}
                onChange={(f, v) => updateField("risparmio", "obiettivoEstateMax", f, v)}
                onReset={() => resetField("risparmio", "obiettivoEstateMax")}
              />
            </div>
            <ParamRow
              id="param-mese-finale-proiezione"
              label="Mese finale della proiezione (YYYY-MM)"
              inputType="month"
              param={params.risparmio.meseFinaleProiezione}
              onChange={(f, v) => updateField("risparmio", "meseFinaleProiezione", f, v)}
              onReset={() => resetField("risparmio", "meseFinaleProiezione")}
            />
          </CardContent>
        </Card>
      )}

      {/* GRUPPO 3: BUDGET */}
      {activeGroup === "budget" && (
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-black text-slate-900">
              3. Budget, Semaforo, Buste Extra e Check-in
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <p className="text-xs font-black uppercase text-slate-900">
                    Budget mensile libero (EUR)
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Calcolato automaticamente (Stipendio − PAC − Deposito):{" "}
                    <strong className="text-emerald-700">{budgetCalc.calcolato} EUR</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {budgetCalc.isForzato && (
                    <Badge className="bg-amber-500 text-white border-none text-[10px] font-black uppercase">
                      Forzato a mano ({budgetCalc.effettivo} EUR)
                    </Badge>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => resetField("budget", "budgetLiberoForzato")}
                    className="rounded-xl text-[10px] font-bold h-8"
                  >
                    <RotateCcw size={11} className="mr-1" /> Ripristina valore iniziale
                  </Button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  id="param-budget-forza-checkbox"
                  type="checkbox"
                  checked={Boolean(params.budget.budgetLiberoForzato.attivo)}
                  onChange={(e) =>
                    updateField("budget", "budgetLiberoForzato", "attivo", e.target.checked)
                  }
                  className="h-4 w-4 accent-amber-500 rounded"
                />
                Forza un valore a mano (ignora la formula stipendio − PAC − deposito)
              </label>

              {params.budget.budgetLiberoForzato.attivo && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Input
                    id="param-budget-forzato-valore"
                    type="number"
                    step="1"
                    value={params.budget.budgetLiberoForzato.valore}
                    onChange={(e) =>
                      updateField("budget", "budgetLiberoForzato", "valore", parseFloat(e.target.value) || 0)
                    }
                    className="h-9 bg-white border-amber-300 rounded-xl text-xs font-black"
                  />
                  <Input
                    type="date"
                    value={params.budget.budgetLiberoForzato.decorrenza || ""}
                    onChange={(e) =>
                      updateField("budget", "budgetLiberoForzato", "decorrenza", e.target.value)
                    }
                    className="h-9 bg-white border-slate-200 rounded-xl text-xs font-bold"
                  />
                  <Input
                    placeholder="Nota libera..."
                    value={params.budget.budgetLiberoForzato.nota || ""}
                    onChange={(e) =>
                      updateField("budget", "budgetLiberoForzato", "nota", e.target.value)
                    }
                    className="h-9 bg-white border-slate-200 rounded-xl text-xs"
                  />
                </div>
              )}
            </div>

            <ParamRow
              id="param-soglia-semaforo"
              label="Soglia semaforo budget (margine minimo verde)"
              param={params.budget.sogliaSemaforoMargine}
              onChange={(f, v) => updateField("budget", "sogliaSemaforoMargine", f, v)}
              onReset={() => resetField("budget", "sogliaSemaforoMargine")}
            />

            <ParamRow
              id="param-checkin-giorno-ora"
              label="Giorno e ora del check-in settimanale"
              inputType="text"
              param={params.budget.checkinGiornoOra}
              onChange={(f, v) => updateField("budget", "checkinGiornoOra", f, v)}
              onReset={() => resetField("budget", "checkinGiornoOra")}
            />

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-3">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <p className="text-xs font-black uppercase text-slate-800">
                  Buste extra (tetto e periodo)
                </p>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => resetField("budget", "busteExtra")}
                    className="rounded-xl text-[10px] font-bold h-8"
                  >
                    <RotateCcw size={11} className="mr-1" /> Ripristina iniziali
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      setParams((prev) => ({
                        ...prev,
                        budget: {
                          ...prev.budget,
                          busteExtra: [
                            ...prev.budget.busteExtra,
                            {
                              id: `busta_${Date.now()}`,
                              nome: "Nuova busta",
                              tetto: 0,
                              dataInizio: "",
                              dataFine: "",
                              nota: "",
                            },
                          ],
                        },
                      }))
                    }
                    className="rounded-xl bg-slate-900 text-[10px] font-bold h-8"
                  >
                    <Plus size={12} className="mr-1" /> Aggiungi busta
                  </Button>
                </div>
              </div>

              {params.budget.busteExtra.map((b, idx) => (
                <div key={b.id || idx} className="p-3 rounded-2xl bg-white border border-slate-200 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <Input
                      placeholder="Nome busta"
                      value={b.nome}
                      onChange={(e) => {
                        const next = [...params.budget.busteExtra];
                        next[idx] = { ...next[idx], nome: e.target.value };
                        setParams((p) => ({ ...p, budget: { ...p.budget, busteExtra: next } }));
                      }}
                      className="h-9 bg-slate-50 border-none rounded-xl text-xs font-bold"
                    />
                    <Input
                      type="number"
                      step="1"
                      placeholder="Tetto (EUR)"
                      value={b.tetto}
                      onChange={(e) => {
                        const next = [...params.budget.busteExtra];
                        next[idx] = { ...next[idx], tetto: parseFloat(e.target.value) || 0 };
                        setParams((p) => ({ ...p, budget: { ...p.budget, busteExtra: next } }));
                      }}
                      className="h-9 bg-slate-50 border-none rounded-xl text-xs font-black"
                    />
                    <Input
                      type="date"
                      value={b.dataInizio || ""}
                      onChange={(e) => {
                        const next = [...params.budget.busteExtra];
                        next[idx] = { ...next[idx], dataInizio: e.target.value };
                        setParams((p) => ({ ...p, budget: { ...p.budget, busteExtra: next } }));
                      }}
                      className="h-9 bg-slate-50 border-none rounded-xl text-xs font-bold"
                    />
                    <Input
                      type="date"
                      value={b.dataFine || ""}
                      onChange={(e) => {
                        const next = [...params.budget.busteExtra];
                        next[idx] = { ...next[idx], dataFine: e.target.value };
                        setParams((p) => ({ ...p, budget: { ...p.budget, busteExtra: next } }));
                      }}
                      className="h-9 bg-slate-50 border-none rounded-xl text-xs font-bold"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      placeholder="Nota..."
                      value={b.nota || ""}
                      onChange={(e) => {
                        const next = [...params.budget.busteExtra];
                        next[idx] = { ...next[idx], nota: e.target.value };
                        setParams((p) => ({ ...p, budget: { ...p.budget, busteExtra: next } }));
                      }}
                      className="h-8 bg-slate-50 border-none rounded-xl text-[11px]"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const next = params.budget.busteExtra.filter((_, i) => i !== idx);
                        setParams((p) => ({ ...p, budget: { ...p.budget, busteExtra: next } }));
                      }}
                      className="text-rose-500 hover:bg-rose-50 rounded-xl h-8 px-2"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* GRUPPO 4: FERIE E PERMESSI */}
      {activeGroup === "ferie" && (
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="pb-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <CardTitle className="text-lg font-black text-slate-900">
              4. Ferie e Permessi (Dotazioni, Riporto e Scadenze)
            </CardTitle>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              {ferieYears.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedFerieYear(yr)}
                  className={`px-3 py-1 rounded-lg text-xs font-black ${
                    selectedFerieYear === yr ? "bg-blue-600 text-white" : "text-slate-600"
                  }`}
                >
                  {yr}
                </button>
              ))}
              <button
                type="button"
                title="Aggiungi anno"
                onClick={() => {
                  const nextYr = String(Math.max(...ferieYears.map((y) => Number(y) || 2026)) + 1);
                  setParams((prev) => ({
                    ...prev,
                    ferie: {
                      ...prev.ferie,
                      dotazioniPerAnno: {
                        ...prev.ferie.dotazioniPerAnno,
                        [nextYr]: {
                          ferie_giorni: { valore: "", unita: "giorni", decorrenza: `${nextYr}-01-01`, nota: "" },
                          ferie_ore: { valore: "", unita: "ore", decorrenza: `${nextYr}-01-01`, nota: "" },
                          ex_festivita: { valore: "", unita: "ore", decorrenza: `${nextYr}-01-01`, nota: "" },
                          art_39: { valore: "", unita: "ore", decorrenza: `${nextYr}-01-01`, nota: "" },
                        },
                      },
                    },
                  }));
                  setSelectedFerieYear(nextYr);
                }}
                className="px-2 py-1 text-slate-500 hover:text-slate-900"
              >
                <Plus size={13} />
              </button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              { key: "ferie_giorni", label: `Dotazione ${selectedFerieYear} — Ferie in giorni` },
              { key: "ferie_ore", label: `Dotazione ${selectedFerieYear} — Ferie in ore` },
              { key: "ex_festivita", label: `Dotazione ${selectedFerieYear} — Ex festività` },
              { key: "art_39", label: `Dotazione ${selectedFerieYear} — Art. 39` },
            ].map((item) => {
              const cur = params.ferie.dotazioniPerAnno?.[selectedFerieYear]?.[item.key] || {
                valore: "",
                unita: item.key === "ferie_giorni" ? "giorni" : "ore",
                decorrenza: `${selectedFerieYear}-01-01`,
                nota: "",
              };
              return (
                <ParamRow
                  key={`${selectedFerieYear}_${item.key}`}
                  id={`param-ferie-${selectedFerieYear}-${item.key}`}
                  label={item.label}
                  param={cur}
                  step="0.5"
                  showDecorrenza
                  onChange={(f, v) =>
                    setParams((prev) => ({
                      ...prev,
                      ferie: {
                        ...prev.ferie,
                        dotazioniPerAnno: {
                          ...prev.ferie.dotazioniPerAnno,
                          [selectedFerieYear]: {
                            ...(prev.ferie.dotazioniPerAnno?.[selectedFerieYear] || {}),
                            [item.key]: { ...cur, [f]: v },
                          },
                        },
                      },
                    }))
                  }
                  onReset={() => {
                    const defYear = defaults.ferie.dotazioniPerAnno?.[selectedFerieYear]?.[item.key];
                    if (!defYear) return;
                    setParams((prev) => ({
                      ...prev,
                      ferie: {
                        ...prev.ferie,
                        dotazioniPerAnno: {
                          ...prev.ferie.dotazioniPerAnno,
                          [selectedFerieYear]: {
                            ...(prev.ferie.dotazioniPerAnno?.[selectedFerieYear] || {}),
                            [item.key]: JSON.parse(JSON.stringify(defYear)),
                          },
                        },
                      },
                    }));
                    toast.info("Dotazione iniziale ripristinata (clicca Salva parametri).");
                  }}
                />
              );
            })}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <ParamRow
                id="param-ferie-limite-riporto"
                label="Limite massimo riporto ferie in giorni"
                param={params.ferie.limiteRiportoGiorni}
                onChange={(f, v) => updateField("ferie", "limiteRiportoGiorni", f, v)}
                onReset={() => resetField("ferie", "limiteRiportoGiorni")}
              />
              <ParamRow
                id="param-ferie-soglia-scadenza"
                label="Soglia avviso scadenza (anticipo)"
                param={params.ferie.sogliaAvvisoScadenzaMesi}
                onChange={(f, v) => updateField("ferie", "sogliaAvvisoScadenzaMesi", f, v)}
                onReset={() => resetField("ferie", "sogliaAvvisoScadenzaMesi")}
              />
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-3">
              <div className="flex justify-between items-center">
                <p className="text-xs font-black uppercase text-slate-800">
                  Scadenze e regole di riporto per categoria
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => resetField("ferie", "scadenzePerCategoria")}
                  className="rounded-xl text-[10px] font-bold h-8"
                >
                  <RotateCcw size={11} className="mr-1" /> Ripristina iniziali
                </Button>
              </div>
              {FERIE_CATEGORIES_META.filter((c) => c.consuma).map((c) => {
                const sc = params.ferie.scadenzePerCategoria?.[c.id] || { scadenza: "", riporto: "" };
                return (
                  <div key={c.id} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center bg-white p-2.5 rounded-xl border border-slate-200">
                    <span className="text-xs font-black text-slate-800">{c.nome}</span>
                    <Input
                      placeholder="Scadenza"
                      value={sc.scadenza || ""}
                      onChange={(e) =>
                        setParams((prev) => ({
                          ...prev,
                          ferie: {
                            ...prev.ferie,
                            scadenzePerCategoria: {
                              ...prev.ferie.scadenzePerCategoria,
                              [c.id]: { ...sc, scadenza: e.target.value },
                            },
                          },
                        }))
                      }
                      className="h-8 bg-slate-50 border-none rounded-lg text-xs"
                    />
                    <Input
                      placeholder="Riporto"
                      value={sc.riporto || ""}
                      onChange={(e) =>
                        setParams((prev) => ({
                          ...prev,
                          ferie: {
                            ...prev.ferie,
                            scadenzePerCategoria: {
                              ...prev.ferie.scadenzePerCategoria,
                              [c.id]: { ...sc, riporto: e.target.value },
                            },
                          },
                        }))
                      }
                      className="h-8 bg-slate-50 border-none rounded-lg text-xs"
                    />
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* GRUPPO 5: ORARIO DI LAVORO E FESTIVITÀ */}
      {activeGroup === "orario" && (
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-black text-slate-900">
              5. Orario di Lavoro, Blocchi e Festività ({weeklyHours} ore / settimana)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <ParamRow
                id="param-orario-lungio"
                label="Ore giornaliere Lunedì–Giovedì"
                param={params.orario.lunGioOre}
                step="0.5"
                onChange={(f, v) => updateField("orario", "lunGioOre", f, v)}
                onReset={() => resetField("orario", "lunGioOre")}
              />
              <ParamRow
                id="param-orario-venerdi"
                label="Ore Venerdì"
                param={params.orario.venerdiOre}
                step="0.5"
                onChange={(f, v) => updateField("orario", "venerdiOre", f, v)}
                onReset={() => resetField("orario", "venerdiOre")}
              />
              <ParamRow
                id="param-blocco-mattina"
                label="Blocco permesso Mattina"
                param={params.orario.bloccoMattina}
                step="0.5"
                onChange={(f, v) => updateField("orario", "bloccoMattina", f, v)}
                onReset={() => resetField("orario", "bloccoMattina")}
              />
              <ParamRow
                id="param-blocco-pomeriggio"
                label="Blocco permesso Pomeriggio"
                param={params.orario.bloccoPomeriggio}
                step="0.5"
                onChange={(f, v) => updateField("orario", "bloccoPomeriggio", f, v)}
                onReset={() => resetField("orario", "bloccoPomeriggio")}
              />
              <ParamRow
                id="param-blocco-venerdi"
                label="Blocco permesso Venerdì intero"
                param={params.orario.bloccoVenerdiIntero}
                step="0.5"
                onChange={(f, v) => updateField("orario", "bloccoVenerdiIntero", f, v)}
                onReset={() => resetField("orario", "bloccoVenerdiIntero")}
              />
              <ParamRow
                id="param-blocco-intera"
                label="Blocco permesso Giornata intera"
                param={params.orario.bloccoGiornataIntera}
                step="0.5"
                onChange={(f, v) => updateField("orario", "bloccoGiornataIntera", f, v)}
                onReset={() => resetField("orario", "bloccoGiornataIntera")}
              />
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-3">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  id="param-orario-arrotondamento"
                  type="checkbox"
                  checked={Boolean(params.orario.arrotondaPerEccesso.valore)}
                  onChange={(e) =>
                    updateField("orario", "arrotondaPerEccesso", "valore", e.target.checked)
                  }
                  className="h-5 w-5 accent-blue-600 rounded"
                />
                <div>
                  <p className="text-xs font-black text-slate-900">
                    Arrotonda per eccesso all'ora intera
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {params.orario.arrotondaPerEccesso.nota}
                  </p>
                </div>
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => resetField("orario", "arrotondaPerEccesso")}
                className="rounded-xl text-[10px] font-bold h-8"
              >
                <RotateCcw size={11} className="mr-1" /> Ripristina valore iniziale
              </Button>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-3">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-black uppercase text-slate-800">
                    Festività, Chiusure e Semi-festivi
                  </p>
                  <div className="flex bg-white p-0.5 rounded-lg border border-slate-200">
                    {holidayYears.map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setSelectedHolidayYear(yr)}
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-black ${
                          selectedHolidayYear === yr ? "bg-slate-900 text-white" : "text-slate-500"
                        }`}
                      >
                        {yr}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => resetField("orario", "festivitaPerAnno")}
                    className="rounded-xl text-[10px] font-bold h-8"
                  >
                    <RotateCcw size={11} className="mr-1" /> Ripristina iniziali
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      setParams((prev) => ({
                        ...prev,
                        orario: {
                          ...prev.orario,
                          festivitaPerAnno: {
                            ...prev.orario.festivitaPerAnno,
                            [selectedHolidayYear]: [
                              ...(prev.orario.festivitaPerAnno?.[selectedHolidayYear] || []),
                              {
                                id: `h_${Date.now()}`,
                                data: `${selectedHolidayYear}-01-01`,
                                nome: "Nuova giornata",
                                tipo: "chiusura_aziendale",
                                orario: "",
                                oreEffettive: null,
                                oreScalate: null,
                              },
                            ],
                          },
                        },
                      }))
                    }
                    className="rounded-xl bg-slate-900 text-[10px] font-bold h-8"
                  >
                    <Plus size={12} className="mr-1" /> Aggiungi giornata
                  </Button>
                </div>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {(params.orario.festivitaPerAnno?.[selectedHolidayYear] || []).map((h, idx) => (
                  <div key={h.id || idx} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center bg-white p-2 rounded-xl border border-slate-200">
                    <Input
                      type="date"
                      value={h.data || ""}
                      onChange={(e) => {
                        const list = [...(params.orario.festivitaPerAnno?.[selectedHolidayYear] || [])];
                        list[idx] = { ...list[idx], data: e.target.value };
                        setParams((p) => ({
                          ...p,
                          orario: { ...p.orario, festivitaPerAnno: { ...p.orario.festivitaPerAnno, [selectedHolidayYear]: list } },
                        }));
                      }}
                      className="sm:col-span-3 h-8 bg-slate-50 border-none rounded-lg text-[11px] font-bold"
                    />
                    <Input
                      value={h.nome || ""}
                      onChange={(e) => {
                        const list = [...(params.orario.festivitaPerAnno?.[selectedHolidayYear] || [])];
                        list[idx] = { ...list[idx], nome: e.target.value };
                        setParams((p) => ({
                          ...p,
                          orario: { ...p.orario, festivitaPerAnno: { ...p.orario.festivitaPerAnno, [selectedHolidayYear]: list } },
                        }));
                      }}
                      className="sm:col-span-4 h-8 bg-slate-50 border-none rounded-lg text-[11px] font-bold"
                    />
                    <select
                      value={h.tipo || "festivita_nazionale"}
                      onChange={(e) => {
                        const list = [...(params.orario.festivitaPerAnno?.[selectedHolidayYear] || [])];
                        list[idx] = { ...list[idx], tipo: e.target.value };
                        setParams((p) => ({
                          ...p,
                          orario: { ...p.orario, festivitaPerAnno: { ...p.orario.festivitaPerAnno, [selectedHolidayYear]: list } },
                        }));
                      }}
                      className="sm:col-span-4 h-8 px-2 bg-slate-50 rounded-lg text-[11px] font-bold outline-none"
                    >
                      {HOLIDAY_TYPES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const list = (params.orario.festivitaPerAnno?.[selectedHolidayYear] || []).filter((_, i) => i !== idx);
                        setParams((p) => ({
                          ...p,
                          orario: { ...p.orario, festivitaPerAnno: { ...p.orario.festivitaPerAnno, [selectedHolidayYear]: list } },
                        }));
                      }}
                      className="sm:col-span-1 p-1.5 text-slate-400 hover:text-rose-600 justify-self-end"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* GRUPPO 6: BANCA ORE */}
      {activeGroup === "bancaOre" && (
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-black text-slate-900">
              6. Banca Ore (Ancora, Durata e Ordine Lotti)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ParamRow
              id="param-banca-ore-ancora"
              label="Saldo di partenza e data dell'ancora"
              param={params.bancaOre.ancoraOre}
              step="0.25"
              showDecorrenza
              decorrenzaLabel="Data ancora"
              onChange={(f, v) => updateField("bancaOre", "ancoraOre", f, v)}
              onReset={() => resetField("bancaOre", "ancoraOre")}
            />
            <ParamRow
              id="param-banca-ore-durata"
              label="Durata dei lotti annui"
              inputType="text"
              param={params.bancaOre.durataLotti}
              onChange={(f, v) => updateField("bancaOre", "durataLotti", f, v)}
              onReset={() => resetField("bancaOre", "durataLotti")}
            />

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <Label htmlFor="param-banca-ore-ordine" className="text-xs font-black uppercase text-slate-900">
                  Ordine di consumo dei lotti
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => resetField("bancaOre", "ordineScalo")}
                  className="rounded-xl text-[10px] font-bold h-8"
                >
                  <RotateCcw size={11} className="mr-1" /> Ripristina valore iniziale
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  id="param-banca-ore-ordine"
                  value={params.bancaOre.ordineScalo.valore}
                  onChange={(e) => updateField("bancaOre", "ordineScalo", "valore", e.target.value)}
                  className="h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold outline-none"
                >
                  <option value="scadenza_prima">Scala prima dal lotto che scade prima (FIFO)</option>
                  <option value="recente_prima">Scala prima dal lotto più recente</option>
                </select>
                <Input
                  placeholder="Nota libera..."
                  value={params.bancaOre.ordineScalo.nota || ""}
                  onChange={(e) => updateField("bancaOre", "ordineScalo", "nota", e.target.value)}
                  className="h-10 bg-white border-slate-200 rounded-xl text-xs"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ParamRow({
  id,
  label,
  param,
  inputType = "number",
  step = "1",
  showDecorrenza = false,
  decorrenzaLabel = "Decorrenza",
  onChange,
  onReset,
}) {
  return (
    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className="flex items-center gap-2">
          <Label htmlFor={id} className="text-xs font-black uppercase text-slate-900">
            {label}
          </Label>
          {param?.unita && (
            <Badge className="bg-slate-200 text-slate-700 hover:bg-slate-200 border-none text-[9px] font-black uppercase">
              {param.unita}
            </Badge>
          )}
        </div>
        <Button
          id={`${id}-reset`}
          data-testid={`${id}-reset`}
          type="button"
          variant="outline"
          size="sm"
          onClick={onReset}
          className="rounded-xl text-[10px] font-bold h-7 px-2.5"
        >
          <RotateCcw size={11} className="mr-1" /> Ripristina valore iniziale
        </Button>
      </div>

      <div
        className={`grid grid-cols-1 ${
          showDecorrenza && param?.valorePrecedente !== undefined
            ? "sm:grid-cols-4"
            : showDecorrenza
            ? "sm:grid-cols-3"
            : "sm:grid-cols-2"
        } gap-2`}
      >
        <div>
          <Label className="text-[9px] font-black uppercase text-slate-400">
            Valore ({param?.unita || ""})
          </Label>
          <Input
            id={id}
            data-testid={id}
            type={inputType}
            step={inputType === "number" ? step : undefined}
            value={param?.valore ?? ""}
            onChange={(e) =>
              onChange(
                "valore",
                inputType === "number"
                  ? e.target.value === ""
                    ? ""
                    : parseFloat(e.target.value)
                  : e.target.value
              )
            }
            className="h-9 bg-white border-slate-200 rounded-xl text-xs font-black mt-0.5"
          />
        </div>

        {showDecorrenza && param?.valorePrecedente !== undefined && (
          <div>
            <Label className="text-[9px] font-black uppercase text-slate-400">
              Valore prec. ({param?.unita || ""})
            </Label>
            <Input
              id={`${id}-precedente`}
              data-testid={`${id}-precedente`}
              type="number"
              step={step}
              value={param?.valorePrecedente ?? ""}
              onChange={(e) =>
                onChange(
                  "valorePrecedente",
                  e.target.value === "" ? "" : parseFloat(e.target.value)
                )
              }
              className="h-9 bg-white border-slate-200 rounded-xl text-xs font-bold mt-0.5"
            />
          </div>
        )}

        {showDecorrenza && (
          <div>
            <Label className="text-[9px] font-black uppercase text-slate-400">
              {decorrenzaLabel}
            </Label>
            <Input
              id={`${id}-decorrenza`}
              data-testid={`${id}-decorrenza`}
              type="date"
              value={param?.decorrenza || ""}
              onChange={(e) => onChange("decorrenza", e.target.value)}
              className="h-9 bg-white border-slate-200 rounded-xl text-xs font-bold mt-0.5"
            />
          </div>
        )}

        <div>
          <Label className="text-[9px] font-black uppercase text-slate-400">
            Nota libera
          </Label>
          <Input
            id={`${id}-nota`}
            placeholder="Nota..."
            value={param?.nota || ""}
            onChange={(e) => onChange("nota", e.target.value)}
            className="h-9 bg-white border-slate-200 rounded-xl text-xs mt-0.5"
          />
        </div>
      </div>
    </div>
  );
}
