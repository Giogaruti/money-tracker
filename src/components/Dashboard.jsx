import React, { useMemo, useState, useEffect } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  Zap,
  BarChart3,
  MousePointerClick,
  CheckCircle2,
  History,
  Heart,
  HelpCircle,
} from "lucide-react";
import { getAuth } from "firebase/auth";
import { collection, query, onSnapshot } from "firebase/firestore";
import { db } from "../firebase/config";
import { Badge } from "@/components/ui/badge";
import LastUpdatedBar from "./LastUpdatedBar";
import { SectionIcon } from "./BrandIcons";
import {
  getMonthlyBudget,
  getTransactionDate,
  getTransactionTipo,
  isInternalTransfer,
  countsInBudget,
  getLinkedRefundsMap,
  getNetExpenseAmount,
} from "../utils/financeUtils";

export default function Dashboard({ transactions, settings, appParams = null, brand = null }) {
  const auth = getAuth();
  const user = auth.currentUser;
  const [subscriptions, setSubscriptions] = useState([]);
  const showExtraWidgets = Boolean(settings?.showExtraWidgets);

  const oggi = new Date();
  const currentMonthKey = `${oggi.getMonth()}-${oggi.getFullYear()}`;
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);

  const [selectedMonthIdx, selectedYear] = selectedMonth.split("-").map(Number);
  const isCurrentCalendarMonth = selectedMonth === currentMonthKey;

  const selectedMonthDate = new Date(selectedYear, selectedMonthIdx, 1);
  const selectedMonthLabel = selectedMonthDate.toLocaleDateString("it-IT", {
    month: "long",
    year: "numeric",
  });
  const selectedMonthShort = selectedMonthDate.toLocaleDateString("it-IT", {
    month: "short",
  });

  const ultimoGiornoMese = new Date(selectedYear, selectedMonthIdx + 1, 0).getDate();
  const giorniRimanenti = isCurrentCalendarMonth
    ? Math.max(1, ultimoGiornoMese - oggi.getDate() + 1)
    : ultimoGiornoMese;

  const refundsMap = useMemo(() => getLinkedRefundsMap(transactions), [transactions]);

  const availableMonths = useMemo(() => {
    const map = new Map();
    map.set(currentMonthKey, {
      id: currentMonthKey,
      label: oggi.toLocaleDateString("it-IT", { month: "long", year: "numeric" }),
      timestamp: new Date(oggi.getFullYear(), oggi.getMonth(), 1).getTime(),
    });

    transactions.forEach((t) => {
      const d = getTransactionDate(t);
      if (Number.isNaN(d.getTime()) || d.getTime() === 0) return;
      const id = `${d.getMonth()}-${d.getFullYear()}`;
      if (!map.has(id)) {
        map.set(id, {
          id,
          label: d.toLocaleDateString("it-IT", { month: "long", year: "numeric" }),
          timestamp: new Date(d.getFullYear(), d.getMonth(), 1).getTime(),
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp);
  }, [transactions, currentMonthKey]);

  const monthlyBudget = getMonthlyBudget(settings, appParams) ?? 0;
  const config = useMemo(
    () => ({
      happinessCategories: settings?.happinessCategories || [
        "shopping",
        "salute",
        "regalo",
        "extra",
      ],
      votoSoglie: settings?.votoSoglie || { S: 0, A: 0.8, B: 1.2 },
    }),
    [settings]
  );

  const monthRealTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (isInternalTransfer(t)) return false;
      const d = getTransactionDate(t);
      return d.getMonth() === selectedMonthIdx && d.getFullYear() === selectedYear;
    });
  }, [transactions, selectedMonthIdx, selectedYear]);

  // Calcoli netti: le spese collegate a un rimborso contano al netto (spesa - rimborso),
  // e i rimborsi collegati non vengono sommati doppiamente nelle entrate.
  const {
    monthExpensesTotal,
    monthIncomesTotal,
    monthNetBalance,
    budgetExpensesMonth,
    expensesDataMonth,
  } = useMemo(() => {
    const monthExps = monthRealTransactions.filter(
      (t) => getTransactionTipo(t) === "uscita"
    );
    const monthIncs = monthRealTransactions.filter((t) => {
      const tipo = getTransactionTipo(t);
      if (tipo === "entrata") return true;
      if (tipo === "rimborso" && !t.rimborsa_movimento) return true;
      return false;
    });
    const budgetExps = monthRealTransactions.filter((t) => countsInBudget(t));

    const sumMonthExps = monthExps.reduce(
      (acc, curr) => acc + getNetExpenseAmount(curr, refundsMap),
      0
    );
    const sumMonthIncs = monthIncs.reduce(
      (acc, curr) => acc + Number(curr.amount || 0),
      0
    );
    const sumBudgetExps = budgetExps.reduce(
      (acc, curr) => acc + getNetExpenseAmount(curr, refundsMap),
      0
    );

    return {
      monthExpensesTotal: sumMonthExps,
      monthIncomesTotal: sumMonthIncs,
      monthNetBalance: sumMonthIncs - sumMonthExps,
      budgetExpensesMonth: sumBudgetExps,
      expensesDataMonth: monthExps,
    };
  }, [monthRealTransactions, refundsMap]);

  const budgetRimanente = monthlyBudget - budgetExpensesMonth;
  const budgetGiornalieroSostenibile = (budgetRimanente / giorniRimanenti).toFixed(2);
  const progressPercent = Math.max(
    0,
    Math.min((budgetExpensesMonth / monthlyBudget) * 100, 100)
  );

  // WIDGET EXTRA: VOTO GIORNATA
  const valutazioneOggi = useMemo(() => {
    const spesaNettaOggi = transactions
      .filter((t) => {
        if (isInternalTransfer(t)) return false;
        const d = getTransactionDate(t);
        return d.toDateString() === oggi.toDateString();
      })
      .reduce((acc, t) => {
        const tipo = getTransactionTipo(t);
        if (tipo === "uscita") return acc + getNetExpenseAmount(t, refundsMap);
        if (tipo === "entrata" || (tipo === "rimborso" && !t.rimborsa_movimento)) {
          return acc - Number(t.amount || 0);
        }
        return acc;
      }, 0);

    const mediaIdeale = monthlyBudget / 30;

    if (spesaNettaOggi <= config.votoSoglie.S)
      return {
        voto: "S",
        label: "ECCELLENTE",
        color: "text-emerald-500",
        bg: "bg-emerald-50",
        desc: "Sei in attivo o non hai speso!",
      };
    if (spesaNettaOggi <= mediaIdeale * config.votoSoglie.A)
      return {
        voto: "A",
        label: "OTTIMO",
        color: "text-emerald-600",
        bg: "bg-emerald-50",
        desc: "Sotto la media ideale.",
      };
    if (spesaNettaOggi <= mediaIdeale * config.votoSoglie.B)
      return {
        voto: "B",
        label: "BUONO",
        color: "text-blue-600",
        bg: "bg-blue-50",
        desc: "Ritmo rispettato.",
      };
    return {
      voto: "C",
      label: "ATTENZIONE",
      color: "text-rose-600",
      bg: "bg-rose-50",
      desc: "Oggi hai sforato la media.",
    };
  }, [transactions, monthlyBudget, config, refundsMap]);

  // GRAFICO 10 GIORNI (NETTI)
  const chartData = useMemo(() => {
    const giorni = {};
    for (let i = 9; i >= 0; i--) {
      const d = new Date();
      d.setDate(oggi.getDate() - i);
      giorni[
        d.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" })
      ] = 0;
    }
    transactions.forEach((t) => {
      if (isInternalTransfer(t)) return;
      const d = getTransactionDate(t);
      const dataStr = d.toLocaleDateString("it-IT", {
        day: "2-digit",
        month: "2-digit",
      });
      if (giorni[dataStr] !== undefined) {
        const tipo = getTransactionTipo(t);
        if (tipo === "uscita") {
          giorni[dataStr] += getNetExpenseAmount(t, refundsMap);
        } else if (tipo === "entrata" || (tipo === "rimborso" && !t.rimborsa_movimento)) {
          giorni[dataStr] -= Number(t.amount || 0);
        }
      }
    });
    return Object.keys(giorni).map((key) => ({
      data: key,
      importo: Number(giorni[key].toFixed(2)),
    }));
  }, [transactions, refundsMap]);

  // WIDGET EXTRA: INDICE FELICITÀ
  const indiceFelicita = useMemo(() => {
    if (monthExpensesTotal <= 0) return 0;

    const spesaPassioni = expensesDataMonth.reduce((acc, t) => {
      const cleanCat = t.category
        ? t.category
            .toLowerCase()
            .replace(/[^\w\s]/gi, "")
            .trim()
        : "";

      if (config.happinessCategories.includes(cleanCat)) {
        return acc + getNetExpenseAmount(t, refundsMap);
      }
      return acc;
    }, 0);

    const percentuale = (spesaPassioni / monthExpensesTotal) * 100;
    return Math.min(percentuale, 100).toFixed(0);
  }, [expensesDataMonth, monthExpensesTotal, config, refundsMap]);

  const statsAbitudini = useMemo(() => {
    const giorniConSpese = new Set(
      expensesDataMonth.map((t) => getTransactionDate(t).toDateString())
    ).size;
    const giorniTrascorsi = isCurrentCalendarMonth ? oggi.getDate() : ultimoGiornoMese;
    return {
      noSpendDays: Math.max(0, giorniTrascorsi - giorniConSpese),
      frequenza: expensesDataMonth.length,
    };
  }, [expensesDataMonth, isCurrentCalendarMonth, ultimoGiornoMese]);

  const suggerimenti = useMemo(() => {
    const frequenti = ["cibo", "trasporti"];
    return expensesDataMonth
      .filter((t) => frequenti.includes(t.category))
      .slice(0, 1);
  }, [expensesDataMonth]);

  useEffect(() => {
    if (!user) return;
    const q = userQuery(db, "subscriptions", user.uid);
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setSubscriptions(
        snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
      );
    });
    return unsubscribe;
  }, [user]);

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-10">
      <div className="flex items-center gap-2.5 px-1">
        <SectionIcon section="soldi" variant={brand?.sectionIcons?.soldi} size={24} color="var(--bc-accent)" />
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Soldi — Money Tracker</h2>
      </div>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 px-1">
        <LastUpdatedBar items={[...transactions, ...subscriptions, settings]} />
        <Select value={selectedMonth} onValueChange={setSelectedMonth}>
          <SelectTrigger className="w-48 bg-white border border-slate-200 rounded-xl font-bold h-10 shadow-sm capitalize">
            <SelectValue placeholder="Seleziona Mese" />
          </SelectTrigger>
          <SelectContent className="rounded-xl border-none shadow-2xl">
            {availableMonths.map((m) => (
              <SelectItem key={m.id} value={m.id} className="font-bold capitalize">
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* HEADER: BILANCIO DEL MESE & DISCIPLINA MENSILE */}
      <div className="space-y-4">
        <Card className="border-none shadow-2xl bg-slate-900 text-white rounded-[2.5rem] overflow-hidden relative p-8">
          <div className="absolute top-0 right-0 p-8 opacity-10">
            <BarChart3 size={120} />
          </div>

          <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.2em] mb-2 capitalize">
                Bilancio {selectedMonthLabel}
              </p>
              <div className="flex items-baseline gap-2">
                <span
                  className={`text-5xl md:text-6xl font-black tracking-tighter ${
                    monthNetBalance >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {monthNetBalance >= 0 ? "+" : "-"}€
                  {Math.abs(monthNetBalance).toLocaleString("it-IT", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-medium mt-2">
                Entrate meno uscite nette del mese (esclusi trasferimenti PAC / deposito)
              </p>
            </div>

            <div className="flex gap-6 border-l border-slate-800 pl-6">
              <div>
                <p className="text-slate-500 text-[8px] font-black uppercase mb-1">
                  Uscite {selectedMonthShort}
                </p>
                <p className="text-red-400 font-black text-lg">
                  -€
                  {monthExpensesTotal.toLocaleString("it-IT", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              </div>
              <div>
                <p className="text-slate-500 text-[8px] font-black uppercase mb-1">
                  Entrate {selectedMonthShort}
                </p>
                <p className="text-green-400 font-black text-lg">
                  +€
                  {monthIncomesTotal.toLocaleString("it-IT", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              </div>
            </div>
          </div>

          {/* BARRA PROGRESSO (BUDGET UNICO, AL NETTO DEI RIMBORSI E SENZA FUORI BUDGET) */}
          <div className="mt-10 pt-6 border-t border-slate-800/50">
            <div className="flex justify-between items-end mb-3">
              <div>
                <p className="text-slate-400 text-[9px] font-black uppercase tracking-widest mb-1">
                  Disciplina Mensile
                </p>
                <p className="text-xs font-bold">
                  €
                  {budgetExpensesMonth.toLocaleString("it-IT", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{" "}
                  <span className="text-slate-500">spesi su budget di</span> €
                  {monthlyBudget.toLocaleString("it-IT", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              </div>
              <Badge
                className={`rounded-lg font-black text-[10px] ${
                  progressPercent > 90 ? "bg-rose-500" : "bg-blue-600"
                }`}
              >
                {progressPercent.toFixed(0)}% UTILIZZATO
              </Badge>
            </div>

            <Progress
              value={progressPercent}
              className="h-2 bg-slate-800 indicator-blue"
            />
            <style
              dangerouslySetInnerHTML={{
                __html: `.indicator-blue > div { background-color: ${
                  progressPercent > 90 ? "#ef4444" : "#3b82f6"
                } !important; transition: all 0.5s ease; }`,
              }}
            />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className={`${showExtraWidgets ? "md:col-span-2" : "md:col-span-3"} border-none shadow-lg bg-white rounded-[2rem] overflow-hidden`}>
          <CardHeader className="pb-2">
            <CardTitle className="text-slate-400 text-[10px] font-black uppercase tracking-widest flex items-center gap-2">
              <History size={14} className="text-blue-500" /> Trend Netto ultimi
              10 giorni
            </CardTitle>
          </CardHeader>
          <CardContent className="h-48 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#f1f5f9"
                />
                <XAxis
                  dataKey="data"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fontWeight: 700, fill: "#94a3b8" }}
                  dy={10}
                />
                <YAxis hide domain={["auto", "auto"]} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "16px",
                    border: "none",
                    boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="importo"
                  stroke="#3b82f6"
                  strokeWidth={4}
                  dot={{
                    r: 4,
                    fill: "#3b82f6",
                    strokeWidth: 2,
                    stroke: "#fff",
                  }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {showExtraWidgets && (
          <Card
            className={`border-none shadow-lg rounded-[2rem] flex flex-col items-center justify-center p-6 text-center ${valutazioneOggi.bg}`}
          >
            <div
              className={`w-16 h-16 rounded-full flex items-center justify-center text-3xl font-black mb-3 ${valutazioneOggi.color} bg-white shadow-sm`}
            >
              {valutazioneOggi.voto}
            </div>
            <h4
              className={`font-black text-xs uppercase tracking-widest ${valutazioneOggi.color}`}
            >
              {valutazioneOggi.label}
            </h4>
            <p className="text-slate-500 text-[11px] font-medium mt-2 leading-tight">
              {valutazioneOggi.desc}
            </p>
          </Card>
        )}
      </div>

      <div className={`grid grid-cols-1 ${showExtraWidgets ? "md:grid-cols-2" : "md:grid-cols-1"} gap-4`}>
        {showExtraWidgets && (
          <QuickStat
            label="No Spend Days"
            value={statsAbitudini.noSpendDays}
            icon={CheckCircle2}
            color="text-emerald-500"
            sub="Giorni di controllo"
          />
        )}
        <QuickStat
          label="Frequenza"
          value={statsAbitudini.frequenza}
          icon={MousePointerClick}
          color="text-blue-500"
          sub={`Uscite in ${selectedMonthShort}`}
        />
      </div>

      <div className={`grid grid-cols-1 ${showExtraWidgets ? "md:grid-cols-3" : "md:grid-cols-2"} gap-6`}>
        {showExtraWidgets && (
          <Card className="border-none shadow-lg rounded-[2rem] bg-pink-50/50 p-6 border border-pink-100 flex flex-col justify-center">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-white rounded-xl shadow-sm">
                <Heart className="text-pink-500" size={20} />
              </div>
              <p className="text-[10px] font-black text-pink-900 uppercase tracking-widest">
                Qualità Spesa
              </p>
            </div>
            <div className="text-4xl font-black text-pink-600">
              {indiceFelicita}%
            </div>
            <p className="text-[11px] text-pink-700/70 font-medium mt-2 leading-tight uppercase italic">
              del budget è andato in ciò che ami.
            </p>
          </Card>
        )}

        <Card className="border-none shadow-lg rounded-[2rem] bg-slate-50 p-6 border border-slate-200">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-white rounded-xl shadow-sm">
              <HelpCircle className="text-slate-600" size={20} />
            </div>
            <p className="text-[10px] font-black text-slate-900 uppercase tracking-widest">
              Dimenticato?
            </p>
          </div>
          <p className="text-xs text-slate-500 font-medium leading-relaxed">
            Hai inserito i rimborsi o i micro-acquisti di oggi?
          </p>
          {suggerimenti.length > 0 && (
            <div className="mt-4 p-2 bg-white rounded-lg text-[10px] font-bold text-slate-400 uppercase tracking-tighter text-center border border-dashed border-slate-300">
              Esempio: {suggerimenti[0].label}
            </div>
          )}
        </Card>

        <Card className="border-none shadow-lg rounded-[2rem] bg-yellow-50 p-6 border border-yellow-100 flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-2">
            <Zap className="text-yellow-600" size={20} />
            <p className="text-[10px] font-black text-yellow-900 uppercase tracking-widest text-center">
              Ritmo Giornaliero
            </p>
          </div>
          <div className="text-3xl font-black text-yellow-700">
            €{budgetGiornalieroSostenibile}
          </div>
          <p className="text-[10px] text-yellow-800/60 font-bold uppercase mt-1 tracking-tighter">
            {isCurrentCalendarMonth
              ? `Sostenibile per ${giorniRimanenti} gg`
              : `Media residua su ${ultimoGiornoMese} gg`}
          </p>
        </Card>
      </div>
    </div>
  );
}

function QuickStat({ label, value, icon: Icon, color, sub }) {
  return (
    <Card className="border-none shadow-md rounded-[1.5rem] bg-white flex items-center p-4 gap-4 border border-slate-50">
      <div className={`p-3 rounded-2xl bg-slate-50 ${color}`}>
        <Icon size={20} />
      </div>
      <div>
        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">
          {label}
        </p>
        <p className="text-lg font-black text-slate-900">{value}</p>
        <p className="text-[8px] text-slate-400 font-bold uppercase tracking-tighter">
          {sub}
        </p>
      </div>
    </Card>
  );
}
