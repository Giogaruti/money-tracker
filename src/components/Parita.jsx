
import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc } from "../utils/userScope";
import { db } from "../firebase/config";
import { doc, setDoc, onSnapshot, Timestamp } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Scale,
  Save,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sparkles,
  History,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import {
  formatPeriodMonthLabel,
  getMonthlyBudget,
  getTransactionDate,
  getTransactionTipo,
  isInternalTransfer,
  computeMonthlyBudgetStatus,
  getBudgetMonthForDate,
  getLinkedRefundsMap,
} from "../utils/financeUtils";
import { areDescriptionsSimilar } from "../utils/duplicateUtils";
import {
  createInitialPiano,
  computePianoProjection,
  formatEuro,
} from "../utils/pianoUtils";
import {
  getBudgetLiberoForMonth,
  getCurrentMonthKey,
  mergeAppParamsWithDefaults,
} from "../utils/appParamsUtils";
import LastUpdatedBar from "./LastUpdatedBar";

function parseMonthKey(monthKey) {
  const m = String(monthKey || "").match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  if (!year || monthIdx < 0 || monthIdx > 11) return null;
  return {
    year,
    monthIdx,
    label: formatPeriodMonthLabel(new Date(year, monthIdx, 1)),
  };
}

function parseSheetNumber(raw) {
  if (raw === undefined || raw === null) return null;
  let s = String(raw).trim().replace(/€/g, "").replace(/eur/gi, "").replace(/\s+/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function getLatestSnapshot(acc) {
  const list = Array.isArray(acc?.saldi_reali) ? acc.saldi_reali : [];
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) =>
    String(b.date || "").localeCompare(String(a.date || ""))
  );
  return sorted[0];
}

function isSubscriptionActiveInMonth(sub, year, monthIdx) {
  if (!sub.endDate) return true;
  const parts = String(sub.endDate).split("-").map(Number);
  if (parts.length < 2 || !parts[0] || !parts[1]) return true;
  const endYear = parts[0];
  const endMonthIdx = parts[1] - 1;
  if (year > endYear) return false;
  if (year === endYear && monthIdx > endMonthIdx) return false;
  return true;
}

function isSubscriptionChargedInMonth(sub, monthExpenses) {
  const candidates = [sub.name, sub.matchText]
    .map((s) => (s || "").trim())
    .filter(Boolean);
  if (candidates.length === 0) return false;

  for (const tx of monthExpenses) {
    const label = tx.label || "";
    for (const term of candidates) {
      if (areDescriptionsSimilar(term, label)) return true;
    }
  }
  return false;
}

function computePendingRenewalsReserve(subscriptions, transactions, year, monthIdx) {
  const monthExpenses = transactions.filter((t) => {
    if (isInternalTransfer(t)) return false;
    if (getTransactionTipo(t) !== "uscita") return false;
    const d = getTransactionDate(t);
    return d.getFullYear() === year && d.getMonth() === monthIdx;
  });

  const pendingSubs = subscriptions.filter((sub) => {
    if (!isSubscriptionActiveInMonth(sub, year, monthIdx)) return false;
    return !isSubscriptionChargedInMonth(sub, monthExpenses);
  });

  return (
    Math.round(
      (pendingSubs.reduce((sum, sub) => {
        const monthly =
          sub.cycle === "annuale"
            ? Number(sub.amount || 0) / 12
            : Number(sub.amount || 0);
        return sum + monthly;
      }, 0) +
        Number.EPSILON) *
        100
    ) / 100
  );
}

export default function Parita({ transactions = [], settings = null, appParams: propAppParams = null }) {
  const [piano, setPiano] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [localAppParams, setLocalAppParams] = useState(null);
  const [sheetValues, setSheetValues] = useState({
    spese_periodo: "",
    deposito_fine_piano: "",
    etf_fine_piano: "",
    budget_libero: "",
    rinnovi_riserva: "",
  });
  const [checksHistory, setChecksHistory] = useState([]);
  const [paritaMeta, setParitaMeta] = useState(null);
  const [saving, setSaving] = useState(false);

  const auth = getAuth();
  const user = auth.currentUser;
  const effectiveAppParams = useMemo(
    () => mergeAppParamsWithDefaults(propAppParams || localAppParams),
    [propAppParams, localAppParams]
  );
  const refundsMap = useMemo(() => getLinkedRefundsMap(transactions), [transactions]);

  useEffect(() => {
    if (!user) return;
    const unsubPiano = onSnapshot(userConfigDoc(db, "settings", user.uid, "piano"), (snap) => {
      const defaults = createInitialPiano();
      if (snap.exists()) {
        const data = snap.data();
        setPiano({
          ...defaults,
          ...data,
          proiezioneOverrides: {
            ...defaults.proiezioneOverrides,
            ...(data.proiezioneOverrides || {}),
          },
        });
      } else {
        setPiano(defaults);
      }
    });

    const unsubAccounts = onSnapshot(userQuery(db, "pacs", user.uid), (snap) => {
      setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const unsubSubs = onSnapshot(userQuery(db, "subscriptions", user.uid), (snap) => {
      setSubscriptions(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const unsubParams = onSnapshot(userConfigDoc(db, "settings", user.uid, "app_params"), (snap) => {
      setLocalAppParams(snap.exists() ? snap.data() : null);
    });

    const unsubParita = onSnapshot(userConfigDoc(db, "settings", user.uid, "parita_foglio"), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setParitaMeta(data);
        if (data.sheetValues) {
          const sv = data.sheetValues;
          setSheetValues((prev) => ({
            ...prev,
            spese_periodo: sv.spese_periodo ?? sv.spese_nov_2026 ?? "",
            deposito_fine_piano: sv.deposito_fine_piano ?? sv.deposito_lug_2027 ?? "",
            etf_fine_piano: sv.etf_fine_piano ?? sv.etf_lug_2027 ?? "",
            budget_libero: sv.budget_libero ?? "",
            rinnovi_riserva: sv.rinnovi_riserva ?? sv.rinnovi_nov_2026 ?? "",
          }));
        }
        if (Array.isArray(data.checksHistory)) {
          setChecksHistory(data.checksHistory);
        }
      }
    });

    return () => {
      unsubPiano();
      unsubAccounts();
      unsubSubs();
      unsubParams();
      unsubParita();
    };
  }, [user]);

  const revolutDepositAccount = useMemo(() => {
    if (accounts.length === 0) return null;
    const byName = accounts.find((a) => {
      const n = (a.nome || "").toLowerCase();
      return n.includes("revolut") && (n.includes("deposito") || a.tipo === "Conto Deposito");
    });
    if (byName) return byName;
    return accounts.find((a) => a.tipo === "Conto Deposito") || null;
  }, [accounts]);

  const latestDepositSnapshot = useMemo(
    () => getLatestSnapshot(revolutDepositAccount),
    [revolutDepositAccount]
  );

  const projection = useMemo(
    () => computePianoProjection(piano, latestDepositSnapshot, effectiveAppParams),
    [piano, latestDepositSnapshot, effectiveAppParams]
  );

  const activePeriod = useMemo(
    () => getBudgetMonthForDate(new Date(), transactions, effectiveAppParams),
    [transactions, effectiveAppParams]
  );

  const endMonthInfo = useMemo(() => {
    const endKey = effectiveAppParams?.risparmio?.meseFinaleProiezione?.valore || "";
    return parseMonthKey(endKey) || {
      year: activePeriod.year,
      monthIdx: activePeriod.monthIdx,
      label: projection.endMonthLabel || "da definire",
    };
  }, [effectiveAppParams, activePeriod, projection.endMonthLabel]);

  const computedMetrics = useMemo(() => {
    const periodStatus = computeMonthlyBudgetStatus(
      transactions,
      settings,
      effectiveAppParams,
      activePeriod.year,
      activePeriod.monthIdx
    );

    const budgetInfo = getBudgetLiberoForMonth(
      effectiveAppParams,
      activePeriod.monthKey || getCurrentMonthKey()
    );
    const budgetLibero =
      budgetInfo.effettivo !== null
        ? budgetInfo.effettivo
        : getMonthlyBudget(settings, effectiveAppParams, activePeriod.monthKey);

    const reserveCurrent = computePendingRenewalsReserve(
      subscriptions,
      transactions,
      activePeriod.year,
      activePeriod.monthIdx
    );

    return {
      spese_periodo: periodStatus.spent,
      deposito_fine_piano: projection.finalDeposit,
      etf_fine_piano: projection.finalEtf,
      budget_libero: budgetLibero,
      rinnovi_riserva: reserveCurrent,
      periodLabel: formatPeriodMonthLabel(activePeriod.endDate),
      periodRange: activePeriod.shortRange,
    };
  }, [transactions, settings, effectiveAppParams, activePeriod, subscriptions, refundsMap, projection]);

  const rows = useMemo(() => {
    const defs = [
      {
        key: "spese_periodo",
        label: `Spese di vita (${computedMetrics.periodLabel} • ${computedMetrics.periodRange})`,
        hint: "Uscite con conta_nel_budget = Sì, nette dei rimborsi",
      },
      {
        key: "deposito_fine_piano",
        label: `Deposito a fine ${endMonthInfo.label}`,
        hint: "Proiezione conto deposito (#/piano)",
      },
      {
        key: "etf_fine_piano",
        label: `ETF versati a ${endMonthInfo.label}`,
        hint: "Capitale versato fino a novembre 2026 + PAC mensili",
      },
      {
        key: "budget_libero",
        label: "Budget libero mensile",
        hint: "Stipendio − PAC − Versamento deposito (stessa funzione di Piano/Budget)",
      },
      {
        key: "rinnovi_riserva",
        label: `Rinnovi da riservare (${computedMetrics.periodLabel})`,
        hint: "Stesso calcolo della pagina Fissi per il periodo in corso",
      },
    ];

    return defs.map((def) => {
      const appVal = computedMetrics[def.key];
      const numericAppVal = appVal !== null && appVal !== undefined ? Number(appVal) : 0;
      const rawSheet = sheetValues[def.key] ?? "";
      const sheetVal = parseSheetNumber(rawSheet);
      const diff =
        sheetVal !== null && appVal !== null && appVal !== undefined
          ? Math.round((numericAppVal - sheetVal + Number.EPSILON) * 100) / 100
          : null;
      const isOk = diff !== null && Math.abs(diff) < 1;

      return {
        ...def,
        appVal,
        numericAppVal,
        rawSheet,
        sheetVal,
        diff,
        status: diff === null ? "pending" : isOk ? "ok" : "mismatch",
      };
    });
  }, [computedMetrics, endMonthInfo.label, sheetValues]);

  const allOkNow = rows.every((r) => r.status === "ok");
  const okCount = rows.filter((r) => r.status === "ok").length;

  const consecutiveOkChecks = useMemo(() => {
    let count = 0;
    for (const item of checksHistory) {
      if (item.allOk) count++;
      else break;
    }
    return count;
  }, [checksHistory]);

  const handleSaveSnapshot = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const newCheck = {
        id: `check_${Date.now()}`,
        timestamp: new Date().toISOString(),
        author,
        allOk: allOkNow,
        okCount,
        totalRows: rows.length,
      };
      const nextHistory = [newCheck, ...checksHistory].slice(0, 20);

      await setDoc(
        userConfigDoc(db, "settings", user.uid, "parita_foglio"),
        {
          sheetValues,
          checksHistory: nextHistory,
          creato_da: user.uid,
          autore_nome: author,
          updatedAt: now,
        },
        { merge: true }
      );

      if (allOkNow) {
        toast.success("Controllo salvato: tutte le 5 righe sono OK!");
      } else {
        toast.info(`Controllo salvato (${okCount}/5 righe OK).`);
      }
    } catch (err) {
      console.error("Errore salvataggio Parità:", err);
      toast.error("Errore nel salvataggio del controllo.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <Scale className="text-blue-600" size={26} />
              Parità col Foglio
            </h2>
            <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-none text-[9px] font-black uppercase">
              Temporanea
            </Badge>
          </div>
          <p className="text-slate-500 text-xs font-medium mt-1">
            Incolla i valori del foglio di calcolo per verificare che coincidano con l'app (tolleranza &lt; 1 EUR).
          </p>
          <LastUpdatedBar items={paritaMeta} />
        </div>
        <Button
          onClick={handleSaveSnapshot}
          disabled={saving}
          className="rounded-2xl bg-slate-900 hover:bg-slate-800 px-5 font-bold h-11"
        >
          <Save className="mr-1.5" size={16} />
          {saving ? "Salvataggio..." : "Salva controllo settimanale"}
        </Button>
      </header>

      <Card
        className={`border-none shadow-xl rounded-[2rem] ${
          consecutiveOkChecks >= 2
            ? "bg-emerald-600 text-white"
            : allOkNow
            ? "bg-slate-900 text-white"
            : "bg-white border border-slate-100"
        }`}
      >
        <CardContent className="p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-start gap-3.5">
            {consecutiveOkChecks >= 2 ? (
              <Sparkles size={26} className="text-emerald-200 shrink-0 mt-0.5" />
            ) : allOkNow ? (
              <CheckCircle2 size={26} className="text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle size={24} className="text-amber-500 shrink-0 mt-0.5" />
            )}
            <div>
              <p
                className={`text-base font-black ${
                  consecutiveOkChecks >= 2 || allOkNow ? "text-white" : "text-slate-900"
                }`}
              >
                {consecutiveOkChecks >= 2
                  ? "Parità raggiunta per 2 controlli di fila: il foglio può andare in pensione!"
                  : allOkNow
                  ? "Tutte le 5 righe sono OK! Salva il controllo settimanale."
                  : `${okCount} su 5 righe in parità (sotto 1 EUR di differenza)`}
              </p>
              <p
                className={`text-xs mt-0.5 ${
                  consecutiveOkChecks >= 2
                    ? "text-emerald-100"
                    : allOkNow
                    ? "text-slate-400"
                    : "text-slate-500"
                }`}
              >
                Regola: quando tutte le righe sono OK per due settimane di fila, il foglio può andare in pensione.
              </p>
            </div>
          </div>
          <Badge
            className={`border-none px-3 py-1.5 rounded-xl font-black text-[10px] uppercase shrink-0 ${
              consecutiveOkChecks >= 2
                ? "bg-white text-emerald-700"
                : "bg-slate-100 text-slate-800"
            }`}
          >
            Controlli OK di fila: {consecutiveOkChecks} / 2
          </Badge>
        </CardContent>
      </Card>

      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-black text-slate-900">
            Confronto App vs Foglio
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow className="border-slate-100">
                <TableHead className="pl-6 text-[10px] font-black uppercase text-slate-400 min-w-[220px]">
                  Voce di controllo
                </TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 min-w-[130px]">
                  Valore App
                </TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 min-w-[150px]">
                  Valore Foglio (€)
                </TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 min-w-[120px]">
                  Differenza
                </TableHead>
                <TableHead className="text-center pr-6 text-[10px] font-black uppercase text-slate-400 min-w-[110px]">
                  Stato
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.key} className="hover:bg-slate-50/50">
                  <TableCell className="pl-6 py-4">
                    <p className="text-xs font-black text-slate-900">{row.label}</p>
                    <p className="text-[10px] text-slate-400 font-medium">{row.hint}</p>
                  </TableCell>
                  <TableCell className="text-right text-sm font-black text-slate-900">
                    {row.appVal === null || row.appVal === undefined
                      ? "da definire"
                      : formatEuro(row.numericAppVal)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Input
                      id={`parita-${row.key}`}
                      type="text"
                      inputMode="decimal"
                      placeholder="Incolla valore..."
                      value={row.rawSheet}
                      onChange={(e) =>
                        setSheetValues((prev) => ({
                          ...prev,
                          [row.key]: e.target.value,
                        }))
                      }
                      className="h-9 w-36 ml-auto text-right text-xs font-black bg-slate-50 border-slate-200 rounded-xl"
                    />
                  </TableCell>
                  <TableCell
                    className={`text-right text-xs font-black ${
                      row.status === "ok"
                        ? "text-emerald-600"
                        : row.status === "mismatch"
                        ? "text-rose-600"
                        : "text-slate-400"
                    }`}
                  >
                    {row.diff === null
                      ? "—"
                      : `${row.diff > 0 ? "+" : ""}${formatEuro(row.diff)}`}
                  </TableCell>
                  <TableCell className="text-center pr-6">
                    {row.status === "ok" && (
                      <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-none text-[10px] font-black uppercase px-3 py-1">
                        OK
                      </Badge>
                    )}
                    {row.status === "mismatch" && (
                      <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100 border-none text-[10px] font-black uppercase px-3 py-1">
                        Scarto ≥ 1 €
                      </Badge>
                    )}
                    {row.status === "pending" && (
                      <Badge className="bg-slate-100 text-slate-400 hover:bg-slate-100 border-none text-[10px] font-black uppercase px-3 py-1">
                        In attesa
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {checksHistory.length > 0 && (
        <Card className="border-none shadow-lg rounded-[2rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-black text-slate-900 flex items-center gap-2">
              <History size={16} className="text-blue-600" />
              Ultimi controlli salvati
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {checksHistory.slice(0, 6).map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-xl bg-slate-50 flex items-center justify-between text-xs"
              >
                <span className="font-bold text-slate-600 flex items-center gap-1.5">
                  <Clock size={12} className="text-slate-400" />
                  {new Date(c.timestamp).toLocaleDateString("it-IT", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  • da {c.author || "Gioele"}
                </span>
                <Badge
                  className={`border-none text-[9px] font-black uppercase ${
                    c.allOk
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {c.allOk ? "Tutte OK (5/5)" : `${c.okCount}/${c.totalRows} OK`}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
