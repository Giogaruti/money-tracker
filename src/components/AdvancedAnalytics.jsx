
import React, { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line, Legend,
  RadarChart, PolarGrid, PolarAngleAxis, Radar,
  RadialBarChart, RadialBar,
  ScatterChart, Scatter, ZAxis
} from "recharts";
import { Activity, PieChart as PieIcon, TrendingUp, Palmtree, Target, Radar as RadarIcon, Sparkles } from "lucide-react";
import LastUpdatedBar from "./LastUpdatedBar";
import {
  getTransactionDate,
  getTransactionTipo,
  isInternalTransfer,
  computeMonthlyBudgetStatus,
  getLinkedRefundsMap,
  getNetExpenseAmount,
} from "../utils/financeUtils";

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#06b6d4"];

export default function AdvancedAnalytics({ transactions, settings, appParams = null }) {
  const [selectedMonth, setSelectedMonth] = useState(`${new Date().getMonth()}-${new Date().getFullYear()}`);
  const showExtraWidgets = Boolean(settings?.showExtraWidgets);

  const refundsMap = useMemo(() => getLinkedRefundsMap(transactions), [transactions]);

  const realTransactions = useMemo(
    () => transactions.filter((t) => !isInternalTransfer(t)),
    [transactions]
  );

  const availableMonths = useMemo(() => {
    const months = realTransactions.map((t) => {
      const d = getTransactionDate(t);
      return {
        id: `${d.getMonth()}-${d.getFullYear()}`,
        label: d.toLocaleDateString("it-IT", { month: "long", year: "numeric" }),
        timestamp: d.getTime(),
      };
    });

    const unique = Array.from(new Set(months.map((m) => m.id))).map((id) =>
      months.find((m) => m.id === id)
    );
    return unique.sort((a, b) => b.timestamp - a.timestamp);
  }, [realTransactions]);

  const currentMonthTransactions = useMemo(() => {
    return realTransactions.filter((t) => {
      const d = getTransactionDate(t);
      return `${d.getMonth()}-${d.getFullYear()}` === selectedMonth;
    });
  }, [realTransactions, selectedMonth]);

  const currentMonthExpenses = currentMonthTransactions.filter(
    (t) => getTransactionTipo(t) === "uscita"
  );

  // 1. CASHFLOW 6 MESI
  const cashflowData = useMemo(() => {
    const last6Months = [];
    const today = new Date();

    for (let i = 5; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);

      const monthTrans = realTransactions.filter((t) => {
        const td = getTransactionDate(t);
        return td.getMonth() === d.getMonth() && td.getFullYear() === d.getFullYear();
      });

      const entrate = monthTrans
        .filter((t) => {
          const tipo = getTransactionTipo(t);
          return tipo === "entrata" || (tipo === "rimborso" && !t.rimborsa_movimento);
        })
        .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

      const uscite = monthTrans
        .filter((t) => getTransactionTipo(t) === "uscita")
        .reduce((acc, curr) => acc + getNetExpenseAmount(curr, refundsMap), 0);

      last6Months.push({
        name: d.toLocaleDateString("it-IT", { month: "short" }),
        Entrate: Number(entrate.toFixed(2)),
        Uscite: Number(uscite.toFixed(2)),
      });
    }
    return last6Months;
  }, [realTransactions, refundsMap]);

  // 2. CATEGORIE (spese nette)
  const categoryData = useMemo(() => {
    const catMap = currentMonthExpenses.reduce((acc, t) => {
      const net = getNetExpenseAmount(t, refundsMap);
      acc[t.category] = (acc[t.category] || 0) + net;
      return acc;
    }, {});

    return Object.entries(catMap)
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [currentMonthExpenses, refundsMap]);

  // 3. ANDAMENTO GIORNALIERO
  const dailyTrendData = useMemo(() => {
    if (currentMonthExpenses.length === 0) return [];
    const [month, year] = selectedMonth.split("-");
    const daysInMonth = new Date(year, parseInt(month) + 1, 0).getDate();

    const trend = [];
    let cumulative = 0;

    for (let i = 1; i <= daysInMonth; i++) {
      const daySum = currentMonthExpenses
        .filter((t) => getTransactionDate(t).getDate() === i)
        .reduce((acc, t) => acc + getNetExpenseAmount(t, refundsMap), 0);

      cumulative += daySum;

      const isCurrentMonth = `${new Date().getMonth()}-${new Date().getFullYear()}` === selectedMonth;
      if (isCurrentMonth && i > new Date().getDate()) break;

      trend.push({ day: i, Totale: Number(cumulative.toFixed(2)) });
    }
    return trend;
  }, [currentMonthExpenses, selectedMonth, refundsMap]);

  // 4. ROUTINE VS VACANZE
  const vacationVsRoutineData = useMemo(() => {
    const routine = currentMonthExpenses
      .filter((t) => !t.vacationId)
      .reduce((acc, t) => acc + getNetExpenseAmount(t, refundsMap), 0);
    const vacanze = currentMonthExpenses
      .filter((t) => t.vacationId)
      .reduce((acc, t) => acc + getNetExpenseAmount(t, refundsMap), 0);

    return [
      { name: "Routine", value: Number(routine.toFixed(2)), fill: "#3b82f6" },
      { name: "Vacanze", value: Number(vacanze.toFixed(2)), fill: "#10b981" },
    ].filter((d) => d.value > 0);
  }, [currentMonthExpenses, refundsMap]);

  // 5. RADAR ABITUDINI
  const radarData = useMemo(() => {
    const days = [
      { subject: "Dom", A: 0 }, { subject: "Lun", A: 0 }, { subject: "Mar", A: 0 },
      { subject: "Mer", A: 0 }, { subject: "Gio", A: 0 }, { subject: "Ven", A: 0 },
      { subject: "Sab", A: 0 },
    ];
    currentMonthExpenses.forEach((t) => {
      const d = getTransactionDate(t);
      days[d.getDay()].A += getNetExpenseAmount(t, refundsMap);
    });
    return days;
  }, [currentMonthExpenses, refundsMap]);

  // 6. TERMOMETRO BUDGET (unica fonte: appParams via computeMonthlyBudgetStatus)
  const budgetGauge = useMemo(() => {
    const [mIdx, yr] = selectedMonth.split("-").map(Number);
    const status = computeMonthlyBudgetStatus(transactions, settings, appParams, yr, mIdx, { useSalaryPeriod: false });
    const totalSpent = status.spent;
    const effectiveBudget = status.budget;
    const hasBudget = effectiveBudget !== null && Number.isFinite(effectiveBudget) && effectiveBudget > 0;
    const percentage = hasBudget ? Math.min((totalSpent / effectiveBudget) * 100, 100) : 0;

    let fill = "#10b981";
    if (percentage > 50) fill = "#f59e0b";
    if (percentage > 80) fill = "#ef4444";

    return {
      spent: Number(totalSpent.toFixed(2)),
      budget: hasBudget ? effectiveBudget : null,
      radialData: [
        { name: "Budget", value: hasBudget ? effectiveBudget : 1, fill: "#f1f5f9" },
        { name: "Speso", value: Number(totalSpent.toFixed(2)), fill },
      ],
    };
  }, [transactions, settings, appParams, selectedMonth]);

  // 7. COSTELLAZIONE ACQUISTI (EXTRA)
  const scatterData = useMemo(() => {
    const categoriesMap = { casa: 1, cibo: 2, trasporti: 3, shopping: 4, svago: 5, salute: 6, altro: 7 };
    return currentMonthExpenses.map((t) => {
      const d = getTransactionDate(t);
      return {
        giorno: d.getDate(),
        categoriaNum: categoriesMap[t.category] || 7,
        nomeCategoria: t.category,
        importo: getNetExpenseAmount(t, refundsMap),
        descrizione: t.label,
      };
    });
  }, [currentMonthExpenses, refundsMap]);

  const tooltipStyle = { borderRadius: "16px", border: "none", boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)", backgroundColor: "white" };

  return (
    <div className="w-full space-y-8 pb-20 px-2 animate-in fade-in duration-500">

      {/* HEADER E FILTRO */}
      <header className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-100">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Esplorazione Globale</h2>
          <p className="text-slate-500 text-xs font-bold uppercase tracking-widest mt-1">L'intero panorama delle tue finanze</p>
          <LastUpdatedBar items={transactions} />
        </div>
        <Select value={selectedMonth} onValueChange={setSelectedMonth}>
          <SelectTrigger className="w-48 bg-slate-50 border-none rounded-xl font-bold h-12 shadow-sm">
            <SelectValue placeholder="Seleziona Mese" />
          </SelectTrigger>
          <SelectContent className="rounded-xl border-none shadow-2xl">
            {availableMonths.map((m) => (
              <SelectItem key={m.id} value={m.id} className="font-bold capitalize">{m.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </header>

      {/* METRICHE ESSENZIALI */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

        <Card className="border-none shadow-xl rounded-[2rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-black uppercase tracking-widest flex items-center gap-2 text-slate-400">
              <Activity size={16} className="text-blue-500" /> Cashflow (6 Mesi)
            </CardTitle>
          </CardHeader>
          <CardContent className="h-72 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cashflowData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fontWeight: "bold" }} />
                <YAxis hide />
                <RechartsTooltip contentStyle={tooltipStyle} cursor={{ fill: "transparent" }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: "12px", fontWeight: "bold" }} />
                <Bar dataKey="Entrate" fill="#10b981" radius={[4, 4, 0, 0]} barSize={12} />
                <Bar dataKey="Uscite" fill="#ef4444" radius={[4, 4, 0, 0]} barSize={12} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border-none shadow-xl rounded-[2rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-black uppercase tracking-widest flex items-center gap-2 text-slate-400">
              <TrendingUp size={16} className="text-orange-500" /> Andamento Cumulativo
            </CardTitle>
          </CardHeader>
          <CardContent className="h-72 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyTrendData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 12, fontWeight: "bold" }} />
                <YAxis hide domain={["auto", "auto"]} />
                <RechartsTooltip contentStyle={tooltipStyle} />
                <Line type="monotone" dataKey="Totale" stroke="#f97316" strokeWidth={4} dot={false} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border-none shadow-xl rounded-[2rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-black uppercase tracking-widest flex items-center gap-2 text-slate-400">
              <PieIcon size={16} className="text-purple-500" /> Categorie
            </CardTitle>
          </CardHeader>
          <CardContent className="h-72 pt-4">
            {categoryData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={categoryData} innerRadius={70} outerRadius={100} paddingAngle={5} dataKey="value" stroke="none">
                    {categoryData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} cornerRadius={8} />
                    ))}
                  </Pie>
                  <RechartsTooltip contentStyle={tooltipStyle} />
                  <Legend iconType="circle" layout="vertical" verticalAlign="middle" align="right" wrapperStyle={{ fontSize: "12px", fontWeight: "bold" }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm font-bold text-slate-400">Nessuna spesa nel mese</div>
            )}
          </CardContent>
        </Card>

        <Card className="border-none shadow-xl rounded-[2rem] bg-slate-900 text-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-black uppercase tracking-widest flex items-center gap-2 text-slate-400">
              <Palmtree size={16} className="text-emerald-400" /> Impatto Viaggi
            </CardTitle>
          </CardHeader>
          <CardContent className="h-72 pt-4">
            {vacationVsRoutineData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={vacationVsRoutineData} layout="vertical" margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                  <XAxis type="number" hide />
                  <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 12, fontWeight: "bold", fill: "#fff" }} />
                  <RechartsTooltip contentStyle={{ ...tooltipStyle, backgroundColor: "#1e293b", color: "#fff" }} cursor={{ fill: "rgba(255,255,255,0.05)" }} />
                  <Bar dataKey="value" radius={[0, 8, 8, 0]} barSize={30}>
                    {vacationVsRoutineData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm font-bold text-slate-500">Nessuna spesa nel mese</div>
            )}
          </CardContent>
        </Card>

      </div>

      {/* METRICHE AVANZATE */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">

        <Card className="border-none shadow-xl rounded-[2rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-black uppercase tracking-widest flex items-center gap-2 text-slate-400">
              <RadarIcon size={16} className="text-indigo-500" /> Impronta Settimanale
            </CardTitle>
          </CardHeader>
          <CardContent className="h-72 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart cx="50%" cy="50%" outerRadius="70%" data={radarData}>
                <PolarGrid stroke="#f1f5f9" />
                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 12, fontWeight: "bold", fill: "#94a3b8" }} />
                <Radar name="Spesa" dataKey="A" stroke="#6366f1" fill="#6366f1" fillOpacity={0.4} />
                <RechartsTooltip contentStyle={tooltipStyle} />
              </RadarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border-none shadow-xl rounded-[2rem] bg-slate-50">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-black uppercase tracking-widest flex items-center gap-2 text-slate-400">
              <Target size={16} className="text-emerald-500" /> Pressione Budget mensile
            </CardTitle>
          </CardHeader>
          <CardContent className="h-72 pt-4 flex flex-col items-center justify-center relative">
            <ResponsiveContainer width="100%" height="100%">
              <RadialBarChart
                cx="50%" cy="50%"
                innerRadius="60%" outerRadius="100%"
                barSize={20} data={budgetGauge.radialData}
                startAngle={180} endAngle={0}
              >
                <RadialBar minAngle={15} background clockWise dataKey="value" cornerRadius={10} />
                <RechartsTooltip contentStyle={tooltipStyle} cursor={{ fill: "transparent" }} />
              </RadialBarChart>
            </ResponsiveContainer>
            <div className="absolute top-[60%] left-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
              <p className="text-3xl font-black text-slate-900">€ {budgetGauge.spent.toFixed(2)}</p>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">
                {budgetGauge.budget !== null ? `su € ${budgetGauge.budget}` : "su —"}
              </p>
            </div>
          </CardContent>
        </Card>

        {showExtraWidgets && (
          <Card className="border-none shadow-xl rounded-[2rem] bg-white md:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-black uppercase tracking-widest flex items-center gap-2 text-slate-400">
                <Sparkles size={16} className="text-pink-500" /> Costellazione degli Acquisti
              </CardTitle>
              <p className="text-[10px] text-slate-500 font-medium italic mt-1">Grandi bolle indicano spese importanti nel corso del mese.</p>
            </CardHeader>
            <CardContent className="h-80 pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 20, right: 30, bottom: 20, left: -20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis type="number" dataKey="giorno" name="Giorno" domain={[1, 31]} tickCount={10} axisLine={false} tickLine={false} tick={{ fontSize: 12, fontWeight: "bold" }} label={{ value: "Giorno del mese", position: "insideBottom", offset: -10, fontSize: 12, fill: "#94a3b8" }} />
                  <YAxis type="number" dataKey="categoriaNum" name="Cat" domain={[0, 8]} hide />
                  <ZAxis type="number" dataKey="importo" range={[50, 800]} name="Importo" />
                  <RechartsTooltip
                    cursor={{ strokeDasharray: "3 3" }}
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload;
                        return (
                          <div className="bg-white p-4 rounded-2xl shadow-xl border border-slate-100">
                            <p className="text-[10px] font-black uppercase text-pink-500 mb-1">{data.nomeCategoria}</p>
                            <p className="text-sm font-black text-slate-900">{data.descrizione}</p>
                            <p className="text-xs font-bold text-slate-500 mt-1">€ {data.importo} (Giorno {data.giorno})</p>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Scatter data={scatterData} fill="#ec4899" fillOpacity={0.6} />
                </ScatterChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}

      </div>
    </div>
  );
}
