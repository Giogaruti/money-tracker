import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import {
  doc,
  setDoc,
  collection,
  addDoc,
  onSnapshot,
  Timestamp,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Sparkles,
  Plus,
  Trash2,
  Save,
  FlaskConical,
  RotateCcw,
  CheckCircle2,
  CalendarRange,
  ArrowRightCircle,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";

const INITIAL_PERIODS_2027 = [
  {
    id: "p2027_apr",
    nome: "Lunedì 19 aprile",
    dal: "2027-04-19",
    al: "2027-04-19",
    attivo: true,
    nota: "Pre-ferie",
  },
  {
    id: "p2027_giu",
    nome: "Ponte 2 giugno",
    dal: "2027-06-03",
    al: "2027-06-04",
    attivo: true,
    nota: "Giovedì + Venerdì",
  },
  {
    id: "p2027_lug",
    nome: "Estate — parte 1",
    dal: "2027-07-17",
    al: "2027-08-01",
    attivo: true,
    nota: "Due settimane piene",
  },
  {
    id: "p2027_ago",
    nome: "Estate — parte 2",
    dal: "2027-08-22",
    al: "2027-08-29",
    attivo: true,
    nota: "Settimana di fine agosto",
  },
  {
    id: "p2027_ott",
    nome: "Ponte 1–4 ottobre",
    dal: "2027-10-01",
    al: "2027-10-04",
    attivo: true,
    nota: "Venerdì 01/10 (04/10 San Francesco festivo)",
  },
  {
    id: "p2027_dic",
    nome: "Ponte Immacolata",
    dal: "2027-12-08",
    al: "2027-12-12",
    attivo: true,
    nota: "08/12 festivo, 09/12 ferie, 10/12 venerdì",
  },
];

function expandPeriodWorkingDays(dalIso, alIso, holidaysByYear, fridayHours = 5) {
  if (!dalIso || !alIso) return { giorniLunGio: 0, venerdiCount: 0, oreVenerdi: 0, dates: [] };
  const start = new Date(dalIso + "T12:00:00");
  const end = new Date(alIso + "T12:00:00");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return { giorniLunGio: 0, venerdiCount: 0, oreVenerdi: 0, dates: [] };
  }

  let giorniLunGio = 0;
  let venerdiCount = 0;
  const dates = [];

  const curr = new Date(start);
  let guard = 0;
  while (curr <= end && guard < 120) {
    guard++;
    const y = curr.getFullYear();
    const m = String(curr.getMonth() + 1).padStart(2, "0");
    const d = String(curr.getDate()).padStart(2, "0");
    const iso = `${y}-${m}-${d}`;
    const dow = curr.getDay(); // 0=Dom, 1=Lun..4=Gio, 5=Ven, 6=Sab
    const yearHolidaysSet =
      typeof holidaysByYear === "function" ? holidaysByYear(String(y)) : holidaysByYear;

    if (dow !== 0 && dow !== 6 && !(yearHolidaysSet && yearHolidaysSet.has(iso))) {
      if (dow === 5) {
        venerdiCount++;
        dates.push({ iso, type: "venerdi", qty: fridayHours, unita: "ore" });
      } else {
        giorniLunGio++;
        dates.push({ iso, type: "giorno", qty: 1, unita: "giorni" });
      }
    }
    curr.setDate(curr.getDate() + 1);
  }

  return {
    giorniLunGio,
    venerdiCount,
    oreVenerdi: Math.round(venerdiCount * fridayHours * 100) / 100,
    dates,
  };
}

export default function FeriePiano2027({ config }) {
  const auth = getAuth();
  const user = auth.currentUser;

  const [savedPeriods, setSavedPeriods] = useState(INITIAL_PERIODS_2027);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Modalità "E se" (prova giorni aggiuntivi senza salvarli)
  const [isWhatIf, setIsWhatIf] = useState(false);
  const [whatIfPeriods, setWhatIfPeriods] = useState(INITIAL_PERIODS_2027);

  // Form nuovo periodo
  const [newNome, setNewNome] = useState("");
  const [newDal, setNewDal] = useState("2027-05-03");
  const [newAl, setNewAl] = useState("2027-05-06");
  const [newNota, setNewNota] = useState("");

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(userConfigDoc(db, "ferie_piano_2027", user.uid), (snap) => {
      if (snap.exists() && Array.isArray(snap.data().periodi)) {
        setSavedPeriods(snap.data().periodi);
        if (!isWhatIf) {
          setWhatIfPeriods(snap.data().periodi);
        }
      } else {
        setSavedPeriods(INITIAL_PERIODS_2027);
        if (!isWhatIf) {
          setWhatIfPeriods(INITIAL_PERIODS_2027);
        }
      }
      setLoading(false);
    });
    return unsub;
  }, [user]);

  const activeList = isWhatIf ? whatIfPeriods : savedPeriods;
  const setActiveList = isWhatIf ? setWhatIfPeriods : setSavedPeriods;

  const rawFri = config?.orario?.blocchi?.venerdiIntero;
  const fridayHours = rawFri !== null && rawFri !== undefined && rawFri !== "" ? Number(rawFri) : null;

  // Legge festività nazionali, festivi locali e chiusure aziendali SOLO dalla pagina Festività (config)
  const getHolidaysSetForYear = useMemo(() => {
    const cache = new Map();
    return (yearStr) => {
      const y = String(yearStr || "2027");
      if (cache.has(y)) return cache.get(y);
      const list = Array.isArray(config?.anni?.[y]?.festivita)
        ? config.anni[y].festivita
        : [];
      const set = new Set();
      list.forEach((h) => {
        const iso = String(h?.data || "").trim().slice(0, 10);
        if (iso && h?.tipo !== "semi_festivo") {
          set.add(iso);
        }
      });
      cache.set(y, set);
      return set;
    };
  }, [config]);

  // Dotazioni 2027 lette dalle Impostazioni (se vuote -> null / "da definire")
  const dotazione2027 = useMemo(() => {
    const d = config?.anni?.["2027"]?.dotazioni || {};
    const parseOpt = (v) =>
      v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v))
        ? Number(v)
        : null;
    const gg = parseOpt(d.ferie_giorni?.valore);
    const oreFerie = parseOpt(d.ferie_ore?.valore);
    const exFest = parseOpt(d.ex_festivita?.valore);
    const art39 = parseOpt(d.art_39?.valore);

    return {
      ferieGiorni: gg,
      ferieOre: oreFerie,
      exFestivita: exFest,
      art39,
    };
  }, [config]);

  // Calcolo live dei periodi
  const enrichedPeriods = useMemo(() => {
    return activeList.map((p) => {
      const calc = expandPeriodWorkingDays(p.dal, p.al, getHolidaysSetForYear, fridayHours ?? 0);
      return { ...p, ...calc };
    });
  }, [activeList, getHolidaysSetForYear, fridayHours]);

  const totals = useMemo(() => {
    const activeOnly = enrichedPeriods.filter((p) => p.attivo !== false);
    const giorniUsati = activeOnly.reduce((s, p) => s + p.giorniLunGio, 0);
    const venerdiUsati = activeOnly.reduce((s, p) => s + p.venerdiCount, 0);
    const oreVenerdi =
      fridayHours !== null ? Math.round(venerdiUsati * fridayHours * 100) / 100 : null;

    const residuoGiorni =
      dotazione2027.ferieGiorni !== null
        ? Math.round((dotazione2027.ferieGiorni - giorniUsati) * 100) / 100
        : null;
    const residuoOreFerie =
      dotazione2027.ferieOre !== null && oreVenerdi !== null
        ? Math.round((dotazione2027.ferieOre - oreVenerdi) * 100) / 100
        : null;

    return {
      giorniUsati,
      venerdiUsati,
      oreVenerdi,
      residuoGiorni,
      residuoOreFerie,
    };
  }, [enrichedPeriods, fridayHours, dotazione2027]);

  const handleToggleWhatIf = () => {
    if (!isWhatIf) {
      setWhatIfPeriods(JSON.parse(JSON.stringify(savedPeriods)));
      setIsWhatIf(true);
      toast.info('Modalità "E se" attiva: le modifiche non vengono salvate.');
    } else {
      setIsWhatIf(false);
      setWhatIfPeriods(savedPeriods);
      toast.info('Modalità "E se" disattivata: ripristinato il piano salvato.');
    }
  };

  const handleTogglePeriod = (id) => {
    setActiveList((prev) =>
      prev.map((p) => (p.id === id ? { ...p, attivo: p.attivo === false } : p))
    );
  };

  const handleDeletePeriod = (id) => {
    setActiveList((prev) => prev.filter((p) => p.id !== id));
  };

  const handleAddPeriod = (e) => {
    e.preventDefault();
    if (!newNome.trim() || !newDal || !newAl) return;
    const entry = {
      id: `p2027_${Date.now()}`,
      nome: newNome.trim(),
      dal: newDal,
      al: newAl,
      attivo: true,
      nota: newNota.trim(),
    };
    setActiveList((prev) => [...prev, entry]);
    setNewNome("");
    setNewNota("");
  };

  const handleAddQuickWeek = () => {
    const entry = {
      id: `p2027_sim_${Date.now()}`,
      nome: "Settimana extra Lun–Gio (prova)",
      dal: "2027-05-03",
      al: "2027-05-06",
      attivo: true,
      nota: "Simulazione settimana piena Lun–Gio",
    };
    setActiveList((prev) => [...prev, entry]);
  };

  const handleSavePlan = async () => {
    if (!user || isWhatIf) return;
    setSaving(true);
    try {
      await setDoc(
        userConfigDoc(db, "ferie_piano_2027", user.uid),
        {
          periodi: savedPeriods,
          creato_da: user.uid, autore_nome: getAuthorName(user),
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      );
      toast.success("Piano 2027 (pre-ferie) salvato!");
    } catch (err) {
      console.error("Errore salvataggio piano 2027:", err);
      toast.error("Errore durante il salvataggio.");
    } finally {
      setSaving(false);
    }
  };

  const handlePromoteToRegistro = async (period) => {
    if (!user) return;
    if (
      !window.confirm(
        `Confermare "${period.nome}" nel Registro 2027 come assenze Pianificate (${period.giorniLunGio} gg + ${period.oreVenerdi}h)?`
      )
    ) {
      return;
    }
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      for (const item of period.dates) {
        await addDoc(collection(db, "ferie_registro"), {
          data: item.iso,
          anno: "2027",
          categoria: item.type === "venerdi" ? "ferie_ore" : "ferie_giorni",
          quantita: item.qty,
          unita: item.unita,
          momento: "Intera giornata",
          stato: "Pianificato",
          voce: period.nome,
          nota: period.nota || "Confermato da Piano 2027",
          userId: user.uid,
          creato_da: user.uid, autore_nome: author,
          createdAt: now,
          updatedAt: now,
        });
      }
      toast.success(`"${period.nome}" confermato nel Registro 2027!`);
    } catch (err) {
      console.error("Errore conferma nel registro:", err);
      toast.error("Errore durante la conferma.");
    }
  };

  if (loading) {
    return <div className="p-8 text-center font-bold">Caricamento Piano 2027...</div>;
  }

  return (
    <div className="space-y-6">
      {/* BARRA SUPERIORE: INTERRUTTORE "E SE" + SALVA */}
      <div
        className={`p-4 rounded-[2rem] border-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 transition-all ${
          isWhatIf
            ? "bg-amber-50 border-amber-300"
            : "bg-white border-slate-100 shadow-sm"
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`p-2.5 rounded-xl ${
              isWhatIf
                ? "bg-amber-200 text-amber-900"
                : "bg-blue-50 text-blue-600"
            }`}
          >
            {isWhatIf ? <FlaskConical size={20} /> : <CalendarRange size={20} />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-black text-slate-900">
                Piano 2027 — Pre-ferie (nessuna deduzione finché non confermate)
              </p>
              {isWhatIf && (
                <Badge className="bg-amber-500 text-white border-none text-[9px] font-black uppercase">
                  Modalità E se attiva
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {isWhatIf
                ? "Stai simulando modifiche temporanee: nulla verrà salvato finché l'interruttore è attivo."
                : "Bozza separata dal Registro: i saldi ufficiali 2027 non vengono scalati finché non confermi un periodo."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          <Button
            id="btn-toggle-whatif-2027"
            type="button"
            variant={isWhatIf ? "default" : "outline"}
            onClick={handleToggleWhatIf}
            className={`rounded-xl text-xs font-black h-10 ${
              isWhatIf
                ? "bg-amber-600 hover:bg-amber-700 text-white"
                : "border-slate-200"
            }`}
          >
            {isWhatIf ? (
              <>
                <RotateCcw size={14} className="mr-1.5" /> Esci da "E se"
              </>
            ) : (
              <>
                <FlaskConical size={14} className="mr-1.5" /> Modalità "E se"
              </>
            )}
          </Button>

          {!isWhatIf && (
            <Button
              type="button"
              onClick={handleSavePlan}
              disabled={saving}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold h-10"
            >
              <Save size={14} className="mr-1.5" />
              {saving ? "Salvataggio..." : "Salva piano"}
            </Button>
          )}
        </div>
      </div>

      {/* CRUSCOTTO RESIDUO 2027 IN TEMPO REALE */}
      <Card className="border-none shadow-2xl rounded-[2.5rem] bg-slate-900 text-white">
        <CardContent className="p-6 md:p-8 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-3xl bg-white/5 border border-white/10">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Ferie in giorni (Lun–Gio)
              </p>
              <p className="text-3xl font-black text-white mt-1">
                {totals.giorniUsati} gg{" "}
                <span className="text-sm text-slate-400 font-bold">
                  / {dotazione2027.ferieGiorni !== null ? `${dotazione2027.ferieGiorni} gg` : "da definire"}
                </span>
              </p>
              <p
                className={`text-xs font-black mt-1 ${
                  totals.residuoGiorni < 0 ? "text-rose-400" : "text-emerald-400"
                }`}
              >
                Residuo: {totals.residuoGiorni === null ? "da definire" : `${totals.residuoGiorni >= 0 ? "+" : ""}${totals.residuoGiorni} giorni`}
              </p>
            </div>

            <div className="p-4 rounded-3xl bg-white/5 border border-white/10">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Venerdì a ore ({totals.venerdiUsati} venerdì × {fridayHours !== null ? `${fridayHours}h` : "da definire"})
              </p>
              <p className="text-3xl font-black text-amber-400 mt-1">
                {totals.oreVenerdi !== null ? `${totals.oreVenerdi} ore` : "da definire"}
              </p>
              <p className="text-xs text-slate-300 font-medium mt-1">
                Vs Ferie in ore 2027 ({dotazione2027.ferieOre !== null ? `${dotazione2027.ferieOre}h` : "da definire"}):{" "}
                <strong
                  className={
                    totals.residuoOreFerie < 0 ? "text-amber-300" : "text-emerald-400"
                  }
                >
                  {totals.residuoOreFerie >= 0
                    ? `+${totals.residuoOreFerie}h`
                    : `${Math.abs(totals.residuoOreFerie)}h da coprire con Ex fest./Art.39/Banca ore`}
                </strong>
              </p>
            </div>

            <div className="p-4 rounded-3xl bg-white/5 border border-white/10 flex flex-col justify-between">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Spazio residuo
              </p>
              <p className="text-sm font-black text-emerald-300 mt-1 flex items-center gap-1.5">
                <Sparkles size={15} className="shrink-0" />
                {totals.residuoGiorni >= 4
                  ? "Resta spazio per almeno 1 settimana piena Lun–Gio (4 gg)!"
                  : totals.residuoGiorni > 0
                  ? `Restano ${totals.residuoGiorni} giorni (meno di una settimana Lun–Gio).`
                  : totals.residuoGiorni === 0
                  ? "Dotazione giorni 2027 utilizzata al 100%."
                  : `Sforati di ${Math.abs(totals.residuoGiorni)} giorni rispetto alla dotazione 2027.`}
              </p>
              <p className="text-[10px] text-slate-400 mt-1">
                Più eventuale riporto 2026 (fino a {config?.limiteRiportoGiorni ?? "da definire"} gg).
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* AGGIUNGI PERIODO / PROVA RAPIDA */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
        <CardHeader className="pb-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <CardTitle className="text-base font-black text-slate-900">
            {isWhatIf ? "Aggiungi periodo di prova (E se)" : "Aggiungi periodo pre-ferie 2027"}
          </CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddQuickWeek}
            className="rounded-xl text-xs font-bold"
          >
            <Plus size={13} className="mr-1" /> Prova +1 settimana Lun–Gio (4 gg)
          </Button>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleAddPeriod}
            className="grid grid-cols-1 sm:grid-cols-5 gap-2.5"
          >
            <Input
              required
              placeholder="Nome periodo (es. Maggio)"
              value={newNome}
              onChange={(e) => setNewNome(e.target.value)}
              className="bg-slate-50 border-none rounded-xl h-10 text-xs font-bold"
            />
            <Input
              required
              type="date"
              min="2027-01-01"
              max="2027-12-31"
              value={newDal}
              onChange={(e) => setNewDal(e.target.value)}
              className="bg-slate-50 border-none rounded-xl h-10 text-xs font-bold"
            />
            <Input
              required
              type="date"
              min="2027-01-01"
              max="2027-12-31"
              value={newAl}
              onChange={(e) => setNewAl(e.target.value)}
              className="bg-slate-50 border-none rounded-xl h-10 text-xs font-bold"
            />
            <Input
              placeholder="Nota (opzionale)"
              value={newNota}
              onChange={(e) => setNewNota(e.target.value)}
              className="bg-slate-50 border-none rounded-xl h-10 text-xs font-medium"
            />
            <Button
              type="submit"
              className="h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold"
            >
              <Plus size={14} className="mr-1" /> Aggiungi
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* ELENCO PERIODI PIANO 2027 */}
      <div className="space-y-3">
        {enrichedPeriods.map((p) => {
          const isActive = p.attivo !== false;
          return (
            <Card
              key={p.id}
              className={`border shadow-sm rounded-2xl transition-all ${
                isActive
                  ? "bg-white border-emerald-100"
                  : "bg-slate-50 border-slate-100 opacity-60"
              }`}
            >
              <CardContent className="p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={() => handleTogglePeriod(p.id)}
                    title="Includi/escludi dal calcolo"
                    className="mt-1 h-4 w-4 accent-emerald-600 rounded cursor-pointer"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-black text-slate-900">{p.nome}</p>
                      <Badge className="bg-emerald-100 text-emerald-800 border-none text-[9px] font-black uppercase">
                        Pre-ferie
                      </Badge>
                    </div>
                    <p className="text-xs font-bold text-slate-500 mt-0.5">
                      {new Date(p.dal + "T12:00:00").toLocaleDateString("it-IT")} →{" "}
                      {new Date(p.al + "T12:00:00").toLocaleDateString("it-IT")}
                      {p.nota ? ` • ${p.nota}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end sm:self-center">
                  <div className="text-right text-xs font-black">
                    <span className="text-slate-900">{p.giorniLunGio} gg</span>
                    {p.oreVenerdi > 0 && (
                      <span className="text-amber-600 ml-2">+{p.oreVenerdi}h ven.</span>
                    )}
                  </div>

                  {!isWhatIf && isActive && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handlePromoteToRegistro(p)}
                      title="Conferma nel Registro 2027 come Pianificato"
                      className="h-8 rounded-xl text-[10px] font-black uppercase"
                    >
                      <ArrowRightCircle size={12} className="mr-1 text-blue-600" />
                      Conferma
                    </Button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeletePeriod(p.id)}
                    title="Rimuovi periodo"
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}




