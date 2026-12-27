
import React, { useMemo, useState, useEffect } from "react";
import { userQuery } from "../utils/userScope";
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
import { onSnapshot } from "firebase/firestore";
import { db } from "../firebase/config";
import { Badge } from "@/components/ui/badge";
import LastUpdatedBar from "./LastUpdatedBar";
import { SectionIcon } from "./BrandIcons";
import { getSectionName } from "../utils/sectionsConfig";
import {
  formatCurrency,
  formatPeriodMonthLabel,
  computeMonthlyBudgetStatus,
  getBudgetMonthForDate,
  getTransactionDate,
  getTransactionTipo,
  isInternalTransfer,
  getLinkedRefundsMap,
  getNetExpenseAmount,
} from "../utils/financeUtils";

export default function Dashboard({ transactions, settings, appParams = null, brand = null }) {
  const auth = getAuth();
  const user = auth.currentUser;
  const [subscriptions, setSubscriptions] = useState([]);
  const showExtraWidgets = Boolean(settings?.showExtraWidgets);

  const oggi = new Date();
  const activeTodayPeriod = useMemo(
    () => getBudgetMonthForDate(oggi, transactions, appParams),
    [transactions, appParams]
  );
  const currentPeriodKey = activeTodayPeriod.monthKey;
  const [selectedMonth, setSelectedMonth] = useState(currentPeriodKey);

  useEffect(() => {
    setSelectedMonth((prev) => {
      if (!prev) return currentPeriodKey;
      const [py, pm] = prev.split("-").map(Number);
      const prevPeriod = getBudgetMonthForDate(
        new Date(py, (pm || 1) - 1, 15),
        transactions,
        appParams
      );
      if (prevPeriod.monthKey === activeTodayPeriod.monthKey && prev !== currentPeriodKey) {
        return currentPeriodKey;
      }
      return prev;
    });
  }, [currentPeriodKey, activeTodayPeriod.monthKey, transactions, appParams]);

  const [selectedYear, selectedMonthNum] = (selectedMonth || currentPeriodKey).split("-").map(Number);
  const selectedMonthIdx = (selectedMonthNum || 1) - 1;
  const isCurrentPeriod = selectedMonth === currentPeriodKey;

  const refundsMap = useMemo(() => getLinkedRefundsMap(transactions), [transactions]);

  // Unica funzione condivisa per il budget (identica a Home e Budget)
  const budgetStatus = useMemo(
    () =>
      computeMonthlyBudgetStatus(
        transactions,
        settings,
        appParams,
        selectedYear,
        selectedMonthIdx
      ),
    [transactions, settings, appParams, selectedYear, selectedMonthIdx]
  );

  const periodObj = budgetStatus.period;
  const selectedMonthLabel = periodObj?.endDate
    ? formatPeriodMonthLabel(periodObj.endDate)
    : periodObj?.periodMonthLabel || "";
  const selectedMonthShort = periodObj?.endDate
    ? formatPeriodMonthLabel(periodObj.endDate, { short: true })
    : periodObj?.periodMonthShort || "";
  const ultimoGiornoMese = periodObj?.totalDays || 30;

  const availableMonths = useMemo(() => {
    const map = new Map();
    const addPeriodOption = (p) => {
      if (!p?.monthKey || map.has(p.monthKey)) return;
      const lbl = p.endDate ? formatPeriodMonthLabel(p.endDate) : p.periodMonthLabel;
      map.set(p.monthKey, {
        id: p.monthKey,
        label: `${lbl} (${p.shortRange})`,
        timestamp: p.endDate?.getTime() || 0,
      });
    };

    addPeriodOption(activeTodayPeriod);
    addPeriodOption(periodObj);

    transactions.forEach((t) => {
      const d = getTransactionDate(t);
      if (Number.isNaN(d.getTime()) || d.getTime() === 0) return;
      const p = getBudgetMonthForDate(d, transactions, appParams);
      addPeriodOption(p);
    });

    return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp);
  }, [transactions, appParams, activeTodayPeriod, periodObj]);

  const monthlyBudget = budgetStatus.budget;
  const budgetExpensesMonth = budgetStatus.spent;
  const totalMonthSpentWithExtra = budgetStatus.totalMonthExpenses;
  const monthExtraBudgetSpent = budgetStatus.extraBudgetSpent;
  const budgetRimanente = budgetStatus.remaining;
  const realPercent = budgetStatus.percent;
  const isOverBudget = budgetStatus.isOverBudget;
  const isWarning = budgetStatus.isWarning;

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

  const periodRealTransactions = useMemo(() => {
    if (!periodObj) return [];
    const startMs = periodObj.startDate.getTime();
    const endMs = periodObj.endDate.getTime();
    return transactions.filter((t) => {
      if (isInternalTransfer(t)) return false;
      const ms = getTransactionDate(t).getTime();
      return ms >= startMs && ms <= endMs;
    });
  }, [transactions, periodObj]);

  const {
    monthExpensesTotal,
    monthIncomesTotal,
    monthNetBalance,
    expensesDataMonth,
  } = useMemo(() => {
    const periodExps = periodRealTransactions.filter(
      (t) => getTransactionTipo(t) === "uscita"
    );

    return {
      monthExpensesTotal: budgetStatus.totalMonthExpenses,
      monthIncomesTotal: budgetStatus.monthIncomes,
      monthNetBalance: budgetStatus.monthNetBalance,
      expensesDataMonth: periodExps,
    };
  }, [periodRealTransactions, budgetStatus]);

  // Calcolo Ritmo Giornaliero sul periodo stipendio-stipendio
  const dailyPaceInfo = useMemo(() => {
    const period = budgetStatus.period;
    const nowMs = oggi.getTime();
    const isWithinPeriod =
      period && nowMs >= period.startDate.getTime() && nowMs <= period.endDate.getTime();
    const giorniRimanenti = isWithinPeriod
      ? Math.max(1, Math.ceil((period.endDate.getTime() - nowMs) / (1000 * 60 * 60 * 24)))
      : period?.totalDays || ultimoGiornoMese;

    if (monthlyBudget === null || budgetRimanente === null) {
      return {
        exhausted: false,
        mainText: "Da definire",
        subText: "Imposta il budget in Impostazioni",
      };
    }
    if (budgetRimanente <= 0) {
      const excess = Math.abs(budgetRimanente);
      return {
        exhausted: true,
        mainText: "Budget esaurito",
        subText:
          excess > 0
            ? `Superato di ${formatCurrency(excess)}`
            : "Limite mensile raggiunto",
      };
    }
    const perDay = budgetRimanente / giorniRimanenti;
    return {
      exhausted: false,
      mainText: formatCurrency(perDay),
      subText: isWithinPeriod
        ? `Sostenibile per ${giorniRimanenti} gg (${period.label})`
        : `Media residua su ${giorniRimanenti} gg (${period?.label || ""})`,
    };
  }, [monthlyBudget, budgetRimanente, budgetStatus.period, ultimoGiornoMese]);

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

    const mediaIdeale = (monthlyBudget || 0) / 30;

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
        new Intl.DateTimeFormat("it-IT", {
          day: "2-digit",
          month: "2-digit",
        }).format(d)
      ] = 0;
    }
    transactions.forEach((t) => {
      if (isInternalTransfer(t)) return;
      const d = getTransactionDate(t);
      const dataStr = new Intl.DateTimeFormat("it-IT", {
        day: "2-digit",
        month: "2-digit",
      }).format(d);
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
    const giorniTrascorsi = isCurrentPeriod ? oggi.getDate() : ultimoGiornoMese;
    return {
      noSpendDays: Math.max(0, giorniTrascorsi - giorniConSpese),
      frequenza: expensesDataMonth.length,
    };
  }, [expensesDataMonth, isCurrentPeriod, ultimoGiornoMese]);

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

  const barScalePercent = realPercent !== null ? Math.min(realPercent, 100) : 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex items-center gap-2.5 px-1">
        <SectionIcon section="soldi" variant={brand?.sectionIcons?.soldi} size={24} color="var(--bc-accent)" />
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">
          {getSectionName(brand, "soldi")}
        </h2>
      </div>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 px-1">
        <LastUpdatedBar items={[...transactions, ...subscriptions, settings]} />
        <Select value={selectedMonth} onValueChange={setSelectedMonth}>
          <SelectTrigger className="w-56 bg-white border border-slate-200 rounded-xl font-bold h-11 shadow-sm capitalize">
            <SelectValue placeholder="Seleziona Periodo" />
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

      {/* HEADER: BILANCIO DEL PERIODO & DISCIPLINA MENSILE */}
      <div className="space-y-4">
        <Card className="border-none shadow-2xl bg-slate-900 text-white rounded-[2.5rem] overflow-hidden relative p-6 sm:p-8">
          <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
            <BarChart3 size={120} />
          </div>

          <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <p className="text-slate-400 text-xs font-black uppercase tracking-wider mb-2 capitalize">
                Bilancio {selectedMonthLabel}
              </p>
              <div className="flex items-baseline gap-2">
                <span
                  data-testid="soldi-bilancio-mese"
                  className={`text-4xl sm:text-5xl md:text-6xl font-black tracking-tighter ${
                    monthNetBalance >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {formatCurrency(monthNetBalance, { showPlus: true })}
                </span>
              </div>
              <p className="text-xs text-slate-400 font-medium mt-2">
                Entrate meno uscite nette del periodo (esclusi trasferimenti PAC / deposito)
              </p>
            </div>

            <div className="flex flex-wrap gap-6 border-t md:border-t-0 md:border-l border-slate-800 pt-4 md:pt-0 md:pl-6">
              <div>
                <p className="text-slate-500 text-xs font-black uppercase mb-1">
                  Uscite nette {selectedMonthShort}
                </p>
                <p data-testid="soldi-totale-speso-mese" className="text-red-400 font-black text-lg">
                  {formatCurrency(-Math.abs(totalMonthSpentWithExtra))}
                </p>
                {monthExtraBudgetSpent > 0 && (
                  <p className="text-xs text-indigo-300 font-bold mt-0.5">
                    di cui Extra budget: {formatCurrency(monthExtraBudgetSpent)}
                  </p>
                )}
              </div>
              <div>
                <p className="text-slate-500 text-xs font-black uppercase mb-1">
                  Entrate {selectedMonthShort}
                </p>
                <p className="text-green-400 font-black text-lg">
                  {formatCurrency(monthIncomesTotal, { showPlus: true })}
                </p>
              </div>
            </div>
          </div>

          {/* BARRA PROGRESSO (BUDGET UNICO: supporta >100% e allerta visiva) */}
          <div className="mt-8 pt-6 border-t border-slate-800/50">
            <div className="flex flex-wrap justify-between items-end gap-2 mb-3">
              <div>
                <p className="text-slate-400 text-xs font-black uppercase tracking-wider mb-1">
                  Disciplina Mensile • {periodObj?.labelWithStatus || periodObj?.label}
                </p>
                <p
                  data-testid="soldi-budget-riepilogo"
                  className="text-xs sm:text-sm font-bold"
                >
                  {formatCurrency(budgetExpensesMonth)}{" "}
                  <span className="text-slate-500">spesi netti su budget di</span>{" "}
                  {formatCurrency(monthlyBudget)}
                  {isOverBudget && budgetRimanente !== null && (
                    <span className="ml-2 text-rose-400 font-black">
                      (+{formatCurrency(Math.abs(budgetRimanente))} oltre il limite)
                    </span>
                  )}
                </p>
              </div>
              <Badge
                data-testid="soldi-budget-percent"
                className={`rounded-lg font-black text-xs px-2.5 py-1 ${
                  isOverBudget || isWarning ? "bg-rose-500 text-white" : "bg-blue-600"
                }`}
              >
                {realPercent !== null ? `${realPercent}% UTILIZZATO` : "DA DEFINIRE"}
              </Badge>
            </div>

            <div className="relative">
              <Progress
                value={barScalePercent}
                className={`h-2.5 bg-slate-800 indicator-blue ${
                  isOverBudget ? "ring-2 ring-rose-500/60" : ""
                }`}
              />
            </div>
            <style
              dangerouslySetInnerHTML={{
                __html: `.indicator-blue > div { background-color: ${
                  isOverBudget || isWarning ? "#ef4444" : "#3b82f6"
                } !important; transition: all 0.5s ease; }`,
              }}
            />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className={`${showExtraWidgets ? "md:col-span-2" : "md:col-span-3"} border-none shadow-lg bg-white rounded-[2rem] overflow-hidden`}>
          <CardHeader className="pb-2">
            <CardTitle className="text-slate-400 text-xs font-black uppercase tracking-wider flex items-center gap-2">
              <History size={15} className="text-blue-500" /> Trend Netto ultimi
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
                  tick={{ fontSize: 12, fontWeight: 700, fill: "#94a3b8" }}
                  dy={10}
                />
                <YAxis hide domain={["auto", "auto"]} />
                <Tooltip
                  formatter={(value) => [formatCurrency(value), "Netto"]}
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
              className={`font-black text-xs uppercase tracking-wider ${valutazioneOggi.color}`}
            >
              {valutazioneOggi.label}
            </h4>
            <p className="text-slate-500 text-xs font-medium mt-2 leading-tight">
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
              <p className="text-xs font-black text-pink-900 uppercase tracking-wider">
                Qualità Spesa
              </p>
            </div>
            <div className="text-4xl font-black text-pink-600">
              {indiceFelicita}%
            </div>
            <p className="text-xs text-pink-700/70 font-medium mt-2 leading-tight uppercase italic">
              del budget è andato in ciò che ami.
            </p>
          </Card>
        )}

        <Card className="border-none shadow-lg rounded-[2rem] bg-slate-50 p-6 border border-slate-200">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-white rounded-xl shadow-sm">
              <HelpCircle className="text-slate-600" size={20} />
            </div>
            <p className="text-xs font-black text-slate-900 uppercase tracking-wider">
              Dimenticato?
            </p>
          </div>
          <p className="text-xs text-slate-500 font-medium leading-relaxed">
            Hai inserito i rimborsi o i micro-acquisti di oggi?
          </p>
          {suggerimenti.length > 0 && (
            <div className="mt-4 p-2.5 bg-white rounded-lg text-xs font-bold text-slate-400 uppercase tracking-tight text-center border border-dashed border-slate-300">
              Esempio: {suggerimenti[0].label}
            </div>
          )}
        </Card>

        <Card
          id="card-ritmo-giornaliero"
          data-testid="card-ritmo-giornaliero"
          className={`border-none shadow-lg rounded-[2rem] p-6 border flex flex-col justify-center ${
            dailyPaceInfo.exhausted
              ? "bg-rose-50 border-rose-200"
              : "bg-yellow-50 border-yellow-100"
          }`}
        >
          <div className="flex items-center gap-3 mb-2">
            <Zap
              className={dailyPaceInfo.exhausted ? "text-rose-500" : "text-yellow-600"}
              size={20}
            />
            <p
              className={`text-xs font-black uppercase tracking-wider ${
                dailyPaceInfo.exhausted ? "text-rose-700" : "text-yellow-900"
              }`}
            >
              Ritmo Giornaliero
            </p>
          </div>
          <div
            data-testid="ritmo-giornaliero-valore"
            className={`text-2xl sm:text-3xl font-black ${
              dailyPaceInfo.exhausted ? "text-rose-600" : "text-yellow-700"
            }`}
          >
            {dailyPaceInfo.mainText}
          </div>
          <p
            data-testid="ritmo-giornaliero-sottotitolo"
            className={`text-xs font-bold uppercase mt-1 tracking-tight ${
              dailyPaceInfo.exhausted ? "text-rose-600" : "text-yellow-800/70"
            }`}
          >
            {dailyPaceInfo.subText}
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
        <p className="text-xs font-black text-slate-400 uppercase tracking-wider leading-none mb-1">
          {label}
        </p>
        <p className="text-lg font-black text-slate-900">{value}</p>
        <p className="text-xs text-slate-400 font-bold uppercase tracking-tight">
          {sub}
        </p>
      </div>
    </Card>
  );
}
