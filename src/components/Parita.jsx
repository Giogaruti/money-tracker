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
import { formatCurrency,
  getMonthlyBudget,
  getTransactionDate,
  getTransactionTipo,
  isInternalTransfer,
  countsInBudget,
  getLinkedRefundsMap,
  getNetExpenseAmount,
} from "../utils/financeUtils";
import { areDescriptionsSimilar } from "../utils/duplicateUtils";
import {
  createInitialPiano,
  computePianoProjection,
  formatEuro,
} from "../utils/pianoUtils";
import LastUpdatedBar from "./LastUpdatedBar";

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

export default function Parita({ transactions = [], settings = null }) {
  const [piano, setPiano] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [sheetValues, setSheetValues] = useState({
    spese_nov_2026: "",
    deposito_lug_2027: "",
    etf_lug_2027: "",
    budget_libero: "",
    rinnovi_nov_2026: "",
  });
  const [checksHistory, setChecksHistory] = useState([]);
  const [paritaMeta, setParitaMeta] = useState(null);
  const [saving, setSaving] = useState(false);

  const auth = getAuth();
  const user = auth.currentUser;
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

    const unsubParita = onSnapshot(userConfigDoc(db, "settings", user.uid, "parita_foglio"), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setParitaMeta(data);
        if (data.sheetValues) {
          setSheetValues((prev) => ({ ...prev, ...data.sheetValues }));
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
    () => computePianoProjection(piano, latestDepositSnapshot),
    [piano, latestDepositSnapshot]
  );

  // Calcolo dei 5 valori dell'app
  const computedMetrics = useMemo(() => {
    // 1. Spese di vita di novembre 2026 (year = 2026, monthIdx = 10)
    const nov2026BudgetTxs = transactions.filter((t) => {
      if (isInternalTransfer(t)) return false;
      if (t.vacationId) return false;
      if (!countsInBudget(t)) return false;
      const d = getTransactionDate(t);
      return d.getFullYear() === 2026 && d.getMonth() === 10;
    });
    const speseNov2026 =
      Math.round(
        (nov2026BudgetTxs.reduce(
          (sum, t) => sum + getNetExpenseAmount(t, refundsMap),
          0
        ) +
          Number.EPSILON) *
          100
      ) / 100;

    // 5. Rinnovi da riservare di novembre 2026
    const nov2026AllExpenses = transactions.filter((t) => {
      if (isInternalTransfer(t)) return false;
      if (getTransactionTipo(t) !== "uscita") return false;
      const d = getTransactionDate(t);
      return d.getFullYear() === 2026 && d.getMonth() === 10;
    });
    const pendingNovRenewals = subscriptions.filter((sub) => {
      if (!isSubscriptionActiveInMonth(sub, 2026, 10)) return false;
      return !isSubscriptionChargedInMonth(sub, nov2026AllExpenses);
    });
    const rinnoviNov2026 =
      Math.round(
        (pendingNovRenewals.reduce((sum, sub) => {
          const monthly =
            sub.cycle === "annuale"
              ? Number(sub.amount || 0) / 12
              : Number(sub.amount || 0);
          return sum + monthly;
        }, 0) +
          Number.EPSILON) *
          100
      ) / 100;

    return {
      spese_nov_2026: speseNov2026,
      deposito_lug_2027: projection.finalDeposit,
      etf_lug_2027: projection.finalEtf,
      budget_libero: piano ? projection.budgetLibero : getMonthlyBudget(settings),
      rinnovi_nov_2026: rinnoviNov2026,
    };
  }, [transactions, subscriptions, refundsMap, projection, piano, settings]);

  const rows = useMemo(() => {
    const defs = [
      {
        key: "spese_nov_2026",
        label: "Spese di vita di novembre 2026",
        hint: "Uscite con conta_nel_budget = Sì, nette dei rimborsi",
      },
      {
        key: "deposito_lug_2027",
        label: "Deposito a fine luglio 2027",
        hint: "Proiezione conto deposito (#/piano)",
      },
      {
        key: "etf_lug_2027",
        label: "ETF versati a luglio 2027",
        hint: "Capitale versato fino a nov 2026 + 8 mesi di PAC",
      },
      {
        key: "budget_libero",
        label: "Budget libero mensile",
        hint: "Stipendio − PAC − Versamento deposito",
      },
      {
        key: "rinnovi_nov_2026",
        label: "Rinnovi da riservare di novembre",
        hint: "Voci in Fissi attive a novembre 2026 non ancora addebitate",
      },
    ];

    return defs.map((def) => {
      const appVal = Number(computedMetrics[def.key] || 0);
      const rawSheet = sheetValues[def.key] ?? "";
      const sheetVal = parseSheetNumber(rawSheet);
      const diff =
        sheetVal !== null
          ? Math.round((appVal - sheetVal + Number.EPSILON) * 100) / 100
          : null;
      const isOk = diff !== null && Math.abs(diff) < 1;

      return {
        ...def,
        appVal,
        rawSheet,
        sheetVal,
        diff,
        status: diff === null ? "pending" : isOk ? "ok" : "mismatch",
      };
    });
  }, [computedMetrics, sheetValues]);

  const allOkNow = rows.every((r) => r.status === "ok");
  const okCount = rows.filter((r) => r.status === "ok").length;

  // Conta quanti controlli consecutivi sono stati tutti OK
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
          creato_da: user.uid, autore_nome: author,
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
      {/* HEADER */}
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

      {/* BANNER STATO PENSIONAMENTO FOGLIO */}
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

      {/* TABELLA DI CONFRONTO */}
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
                    {formatEuro(row.appVal)}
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

      {/* STORICO CONTROLLI SETTIMANALI */}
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

