import React, { useMemo, useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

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
  Calendar,
  TrendingDown,
  TrendingUp,
  BarChart3,
  MousePointerClick,
  CheckCircle2,
  History,
  Heart,
  HelpCircle,
} from "lucide-react";
import { getAuth } from "firebase/auth";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { db } from '../firebase/config';
import { Badge } from "@/components/ui/badge";

export default function Dashboard({ transactions, settings }) {
  const auth = getAuth();
  const user = auth.currentUser;
  const [subscriptions, setSubscriptions] = useState([]);

  // --- 📅 LOGICA TEMPORALE ---
  const oggi = new Date();
  const meseCorrente = oggi.getMonth();
  const annoCorrente = oggi.getFullYear();
  const ultimoGiornoMese = new Date(
    oggi.getFullYear(),
    oggi.getMonth() + 1,
    0,
  ).getDate();
  const giorniRimanenti = ultimoGiornoMese - oggi.getDate() + 1;

  // --- DEFAULT SETTINGS (Fallback se non ancora caricati) ---
  const config = useMemo(
    () => ({
      monthlyBudget: settings?.monthlyBudget || 400,
      happinessCategories: settings?.happinessCategories || [
        "shopping",
        "salute",
        "regalo",
        "extra",
      ],
      votoSoglie: settings?.votoSoglie || { S: 0, A: 0.8, B: 1.2 },
    }),
    [settings],
  );

  const currentMonthTransactions = useMemo(() => {
    return transactions.filter((t) => {
      const d = t.date?.seconds
        ? new Date(t.date.seconds * 1000)
        : new Date(t.date);
      // Filtro per mese/anno e per sicurezza verifichiamo l'userId se Firestore non l'ha già fatto
      return (
        d.getMonth() === meseCorrente &&
        d.getFullYear() === annoCorrente &&
        t.userId === user?.uid
      );
    });
  }, [transactions, user, meseCorrente, annoCorrente]);

  // --- 🧮 LOGICA DI COMPENSAZIONE (NETTING) ---
  const {
    saldoTotale,
    totalExpensesMonth,
    totalGrossExpensesMonth,
    expensesDataMonth,
    allExps,
    allIncs
  } = useMemo(() => {
    // 1. Calcolo Saldo di Sempre (Tutte le transazioni dell'utente)
    const allExps = transactions.filter(
      (t) => t.type === "expense" && t.userId === user?.uid,
    );
    const allIncs = transactions.filter(
      (t) => t.type === "income" && t.userId === user?.uid,
    );
    const sumAllExps = allExps.reduce((acc, curr) => acc + curr.amount, 0);
    const sumAllIncs = allIncs.reduce((acc, curr) => acc + curr.amount, 0);

    // 2. Calcolo Mensile (Solo mese corrente per il budget)
    const monthExps = currentMonthTransactions.filter(
      (t) => t.type === "expense",
    );
    const monthIncs = currentMonthTransactions.filter(
      (t) => t.type === "income",
    );
    const sumMonthExps = monthExps.reduce((acc, curr) => acc + curr.amount, 0);
    const sumMonthIncs = monthIncs.reduce((acc, curr) => acc + curr.amount, 0);

    return {
      saldoTotale: sumAllIncs - sumAllExps, // Entrate Totali - Uscite Totali
      totalExpensesMonth: sumMonthExps - sumMonthIncs, // Netto mensile
      totalGrossExpensesMonth: sumMonthExps, // Uscite lorde del mese (per la barra progress)
      expensesDataMonth: monthExps,
      allExps: sumAllExps,
      allIncs: sumAllIncs,
    };
  }, [transactions, currentMonthTransactions, user]);

  // --- 🎯 CONFIGURAZIONE BUDGET DINAMICA ---
  const totalMonthlyImpact = subscriptions.reduce((acc, sub) => {
  return acc + (sub.cycle === 'annuale' ? sub.amount / 12 : sub.amount);
}, 0);

const monthlyBudget = config.monthlyBudget - totalMonthlyImpact;
  const budgetRimanente = monthlyBudget - totalExpensesMonth;
  const budgetGiornalieroSostenibile = (
    budgetRimanente / giorniRimanenti
  ).toFixed(2);
  const progressPercent = Math.max(
    0,
    Math.min((totalGrossExpensesMonth / monthlyBudget) * 100, 100),
  );

  // --- ⭐ WIDGET: VOTO GIORNATA (DINAMICO) ---
  const valutazioneOggi = useMemo(() => {
    const spesaNettaOggi = transactions
      .filter(
        (t) =>
          new Date(t.date?.seconds * 1000).toDateString() ===
          oggi.toDateString(),
      )
      .reduce(
        (acc, t) => (t.type === "expense" ? acc + t.amount : acc - t.amount),
        0,
      );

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
  }, [transactions, monthlyBudget, config]);

  // --- 📈 DATI PER GRAFICO (10 GIORNI - NETTI) ---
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
      const dataStr = new Date(t.date?.seconds * 1000).toLocaleDateString(
        "it-IT",
        { day: "2-digit", month: "2-digit" },
      );
      if (giorni[dataStr] !== undefined) {
        giorni[dataStr] += t.type === "expense" ? t.amount : -t.amount;
      }
    });
    return Object.keys(giorni).map((key) => ({
      data: key,
      importo: giorni[key],
    }));
  }, [transactions]);

  // --- ❤️ INDICE FELICITÀ (DINAMICO) ---
  const indiceFelicita = useMemo(() => {
    // Se non ho speso nulla in totale (lordo), la felicità è 0
    if (totalGrossExpensesMonth <= 0) return 0;

    const spesaPassioni = expensesDataMonth.reduce((acc, t) => {
      // Pulizia categoria della transazione (rimuove emoji e spazi)
      const cleanCat = t.category
        ? t.category
            .toLowerCase()
            .replace(/[^\w\s]/gi, "")
            .trim()
        : "";

      if (config.happinessCategories.includes(cleanCat)) {
        return acc + t.amount;
      }
      return acc;
    }, 0);

    // Rapporto tra spesa passioni e spesa totale lorda
    const percentuale = (spesaPassioni / totalGrossExpensesMonth) * 100;

    return Math.min(percentuale, 100).toFixed(0);
  }, [expensesDataMonth, totalGrossExpensesMonth, config]);

  // --- 🏅 NO SPEND DAYS & FREQUENZA ---
  const statsAbitudini = useMemo(() => {
    const giorniConSpese = new Set(
      expensesDataMonth.map((t) =>
        new Date(t.date?.seconds * 1000).toDateString(),
      ),
    ).size;
    return {
      noSpendDays: oggi.getDate() - giorniConSpese,
      frequenza: expensesDataMonth.length,
    };
  }, [expensesDataMonth]);

  const suggerimenti = useMemo(() => {
    const frequenti = ["cibo", "trasporti"];
    return expensesDataMonth
      .filter((t) => frequenti.includes(t.category))
      .slice(0, 1);
  }, [expensesDataMonth]);

  useEffect(() => {
  if (!user) return;
  const q = query(collection(db, "subscriptions"), where("userId", "==", user.uid));
  const unsubscribe = onSnapshot(q, (snapshot) => {
    setSubscriptions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
  });
  return unsubscribe;
}, [user]);

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-10">
      {/* 🏦 HEADER: SALDO & BUDGET */}
      {/* 🏦 HEADER: SALDO ALL-TIME & BUDGET MENSILE */}
      <div className="space-y-4">
        <Card className="border-none shadow-2xl bg-slate-900 text-white rounded-[2.5rem] overflow-hidden relative p-8">
          <div className="absolute top-0 right-0 p-8 opacity-10">
            <BarChart3 size={120} />
          </div>

          <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
            {/* SEZIONE 1: SALDO DI SEMPRE (ALL-TIME) */}
            <div>
              <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.2em] mb-2">
                Saldo Totale
              </p>
              <div className="flex items-baseline gap-2">
                <span
                  className={`text-6xl font-black tracking-tighter ${saldoTotale >= 0 ? "text-emerald-400" : "text-rose-400"}`}
                >
                  €{saldoTotale.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* SEZIONE 2: STATS VELOCI DEL MESE */}
            <div className="flex gap-6 border-l border-slate-800 pl-6">
              <div>
                <p className="text-slate-500 text-[8px] font-black uppercase mb-1">
                  Uscite {oggi.toLocaleDateString("it-IT", { month: "short" })}
                </p>
                <p className="text-red-400 font-black text-lg">-€{allExps.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
</div>
<div>
<p className="text-slate-500 text-[8px] font-black uppercase mb-1">
  Entrate Periodo
</p>
<p className="text-green-400 font-black text-lg">+€{allIncs.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
            </div>
          </div>

          {/* SEZIONE 3: BARRA PROGRESSO (SOLO MENSILE) */}
          <div className="mt-10 pt-6 border-t border-slate-800/50">
            <div className="flex justify-between items-end mb-3">
              <div>
                <p className="text-slate-400 text-[9px] font-black uppercase tracking-widest mb-1">
                  Disciplina Mensile
                </p>
                <p className="text-xs font-bold">
                  €{totalGrossExpensesMonth.toLocaleString("it-IT")}{" "}
                  <span className="text-slate-500">spesi su target di</span> €
                  {monthlyBudget}
                </p>
              </div>
              <Badge
                className={`rounded-lg font-black text-[10px] ${progressPercent > 90 ? "bg-rose-500" : "bg-blue-600"}`}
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
                __html: `.indicator-blue > div { background-color: ${progressPercent > 90 ? "#ef4444" : "#3b82f6"} !important; transition: all 0.5s ease; }`,
              }}
            />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* 📈 GRAFICO A LINEE */}
        <Card className="md:col-span-2 border-none shadow-lg bg-white rounded-[2rem] overflow-hidden">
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

        {/* ⭐ WIDGET: VOTO GIORNATA */}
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
      </div>

      {/* 🏅 ROW DI STATISTICHE VELOCI */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <QuickStat
          label="No Spend Days"
          value={statsAbitudini.noSpendDays}
          icon={CheckCircle2}
          color="text-emerald-500"
          sub="Giorni di controllo"
        />
        <QuickStat
          label="Frequenza"
          value={statsAbitudini.frequenza}
          icon={MousePointerClick}
          color="text-blue-500"
          sub="Transazioni totali"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* ❤️ INDICE FELICITÀ */}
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

        {/* ❓ DIMENTICATO QUALCOSA? */}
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

        {/* ⚡ RITMO GIORNALIERO */}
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
            Sostenibile per {giorniRimanenti} gg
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
