import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc } from "../utils/userScope";
import { db } from "../firebase/config";
import {
  doc,
  setDoc,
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
  PiggyBank,
  Save,
  Plus,
  Trash2,
  Edit2,
  Tag,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Calendar,
  Eye,
  RotateCcw,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import {
  formatCurrency,
  getMonthlyBudget,
  computeMonthlyBudgetStatus,
  getBudgetMonthForDate,
  getTransactionDate,
  getTransactionTipo,
  isInternalTransfer,
  getLinkedRefundsMap,
  getNetExpenseAmount,
} from "../utils/financeUtils";
import { getSogliaSemaforo } from "../utils/appParamsUtils";
import { areDescriptionsSimilar } from "../utils/duplicateUtils";
import LastUpdatedBar from "./LastUpdatedBar";

const BUDGET_MONTHS = [
  { key: "2026-08", year: 2026, monthIdx: 7, label: "Agosto 2026", historical: true },
  { key: "2026-09", year: 2026, monthIdx: 8, label: "Settembre 2026", historical: true },
  { key: "2026-10", year: 2026, monthIdx: 9, label: "Ottobre 2026", historical: false },
  { key: "2026-11", year: 2026, monthIdx: 10, label: "Novembre 2026", historical: false },
  { key: "2026-12", year: 2026, monthIdx: 11, label: "Dicembre 2026", historical: false },
  { key: "2027-01", year: 2027, monthIdx: 0, label: "Gennaio 2027", historical: false },
  { key: "2027-02", year: 2027, monthIdx: 1, label: "Febbraio 2027", historical: false },
  { key: "2027-03", year: 2027, monthIdx: 2, label: "Marzo 2027", historical: false },
  { key: "2027-04", year: 2027, monthIdx: 3, label: "Aprile 2027", historical: false },
  { key: "2027-05", year: 2027, monthIdx: 4, label: "Maggio 2027", historical: false },
  { key: "2027-06", year: 2027, monthIdx: 5, label: "Giugno 2027", historical: false },
  { key: "2027-07", year: 2027, monthIdx: 6, label: "Luglio 2027", historical: false },
  { key: "2027-08", year: 2027, monthIdx: 7, label: "Agosto 2027", historical: false },
  { key: "2027-09", year: 2027, monthIdx: 8, label: "Settembre 2027", historical: false },
  { key: "2027-10", year: 2027, monthIdx: 9, label: "Ottobre 2027", historical: false },
  { key: "2027-11", year: 2027, monthIdx: 10, label: "Novembre 2027", historical: false },
  { key: "2027-12", year: 2027, monthIdx: 11, label: "Dicembre 2027", historical: false },
];

function formatMonthLabelFromEndDate(endDate, fallbackLabel = "") {
  if (endDate instanceof Date && !Number.isNaN(endDate.getTime())) {
    const monthName = endDate.toLocaleDateString("it-IT", { month: "long" });
    const capitalized = monthName ? `${monthName.charAt(0).toUpperCase()}${monthName.slice(1)}` : "";
    return `${capitalized} ${endDate.getFullYear()}`.trim();
  }
  return fallbackLabel;
}

function createInitialBudgetDoc() {
  return {
    overrides: {
      "2026-08": { manualSpent: 698, nota: "Mese storico (prima della regola)" },
      "2026-09": { manualSpent: 515, nota: "Mese storico (prima della regola)" },
    },
    busteExtra: [],
  };
}

function formatEuro(val) {
  return formatCurrency(val);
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

function toIsoDateOnly(d) {
  if (!d || Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function BudgetMensile({ transactions = [], settings = null, appParams = null }) {
  const [budgetDoc, setBudgetDoc] = useState(null);
  const [subscriptions, setSubscriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [selectedMonthRow, setSelectedMonthRow] = useState(null);
  const [selectedBustaDetail, setSelectedBustaDetail] = useState(null);
  const [isBustaDialogOpen, setIsBustaDialogOpen] = useState(false);
  const [editingBusta, setEditingBusta] = useState(null);
  const [bustaForm, setBustaForm] = useState({
    nome: "",
    tetto: "",
    dataInizio: "",
    dataFine: "",
    nota: "",
  });

  const auth = getAuth();
  const user = auth.currentUser;

  const oggi = new Date();
  const activeBudgetPeriod = useMemo(
    () => getBudgetMonthForDate(oggi, transactions, appParams),
    [transactions, appParams]
  );
  const currentYear = activeBudgetPeriod.year;
  const currentMonthIdx = activeBudgetPeriod.monthIdx;
  const currentMonthKey = activeBudgetPeriod.monthKey;
  const currentMonthLabel = useMemo(
    () =>
      formatMonthLabelFromEndDate(
        activeBudgetPeriod?.endDate,
        new Date(currentYear, currentMonthIdx, 1).toLocaleDateString("it-IT", {
          month: "long",
          year: "numeric",
        })
      ),
    [activeBudgetPeriod, currentYear, currentMonthIdx]
  );

  const monthlyBudget = getMonthlyBudget(settings, appParams, currentMonthKey);
  const sogliaSemaforo = getSogliaSemaforo(appParams);

  useEffect(() => {
    if (!user) return;
    const unsubBudget = onSnapshot(userConfigDoc(db, "settings", user.uid, "budget_mensile"), (snap) => {
      const defaults = createInitialBudgetDoc();
      if (snap.exists()) {
        const data = snap.data();
        setBudgetDoc({
          ...defaults,
          ...data,
          overrides: {
            ...defaults.overrides,
            ...(data.overrides || {}),
          },
          busteExtra: Array.isArray(data.busteExtra)
            ? data.busteExtra
            : defaults.busteExtra,
        });
      } else {
        setBudgetDoc(defaults);
      }
      setLoading(false);
    });

    const unsubSubs = onSnapshot(userQuery(db, "subscriptions", user.uid), (snap) => {
      setSubscriptions(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubBudget();
      unsubSubs();
    };
  }, [user]);

  const refundsMap = useMemo(
    () => getLinkedRefundsMap(transactions),
    [transactions]
  );

  // Righe da agosto 2026 a dicembre 2027: fonte unica di verità `computeMonthlyBudgetStatus`
  const monthRows = useMemo(() => {
    const overrides = budgetDoc?.overrides || {};

    return BUDGET_MONTHS.map((m) => {
      const status = computeMonthlyBudgetStatus(
        transactions,
        settings,
        appParams,
        m.year,
        m.monthIdx
      );
      const monthBudgetVal = status.budget;
      const autoSpent = status.spent;

      const ov = overrides[m.key] || {};
      const hasManual =
        ov.manualSpent !== undefined &&
        ov.manualSpent !== null &&
        ov.manualSpent !== "";
      const spent = hasManual ? Number(ov.manualSpent) : autoSpent;
      const avanzo =
        monthBudgetVal !== null
          ? Math.round((monthBudgetVal - spent + Number.EPSILON) * 100) / 100
          : null;

      const displayLabel = formatMonthLabelFromEndDate(status.period?.endDate, m.label);

      return {
        ...m,
        label: displayLabel,
        budget: monthBudgetVal,
        period: status.period,
        autoSpent,
        grossBudgetSpent: status.grossBudgetSpent,
        totalBudgetRefunds: status.totalBudgetRefunds,
        manualSpent: hasManual ? Number(ov.manualSpent) : "",
        hasManual,
        spent,
        avanzo,
        nota: ov.nota || "",
        transactions: status.transactions,
        unlinkedRefundTransactions: status.unlinkedRefundTransactions,
        isCurrent: m.key === currentMonthKey,
      };
    });
  }, [transactions, budgetDoc, settings, appParams, currentMonthKey]);

  // Blocco PROSPETTIVA per il mese in corso (fonte unica `computeMonthlyBudgetStatus`)
  const prospettiva = useMemo(() => {
    const currentStatus = computeMonthlyBudgetStatus(
      transactions,
      settings,
      appParams,
      currentYear,
      currentMonthIdx
    );

    const currentMonthAllExpenses = transactions.filter((t) => {
      if (isInternalTransfer(t)) return false;
      if (getTransactionTipo(t) !== "uscita") return false;
      const ms = getTransactionDate(t).getTime();
      return (
        ms >= currentStatus.period.startDate.getTime() &&
        ms <= currentStatus.period.endDate.getTime()
      );
    });

    const speseRegistrate = currentStatus.spent;

    const pendingRenewals = subscriptions.filter((sub) => {
      if (!isSubscriptionActiveInMonth(sub, currentYear, currentMonthIdx)) {
        return false;
      }
      return !isSubscriptionChargedInMonth(sub, currentMonthAllExpenses);
    });

    const rinnoviDaRiservare =
      Math.round(
        (pendingRenewals.reduce((sum, sub) => {
          const monthly =
            sub.cycle === "annuale"
              ? Number(sub.amount || 0) / 12
              : Number(sub.amount || 0);
          return sum + monthly;
        }, 0) +
          Number.EPSILON) *
          100
      ) / 100;

    const budgetResiduo =
      monthlyBudget !== null
        ? Math.round((monthlyBudget - speseRegistrate + Number.EPSILON) * 100) / 100
        : null;
    const dopoRiserva =
      budgetResiduo !== null
        ? Math.round((budgetResiduo - rinnoviDaRiservare + Number.EPSILON) * 100) / 100
        : null;
    const chiusuraPrevista =
      Math.round((speseRegistrate + rinnoviDaRiservare + Number.EPSILON) * 100) / 100;

    let giudizio = {
      label: "Parametri da definire",
      tone: "amber",
      badgeClass: "bg-slate-600 text-white",
      textClass: "text-slate-300",
    };
    if (dopoRiserva !== null) {
      if (sogliaSemaforo !== null && dopoRiserva >= sogliaSemaforo) {
        giudizio = {
          label: "Dentro il budget con margine",
          tone: "green",
          badgeClass: "bg-emerald-500 text-white",
          textClass: "text-emerald-400",
        };
      } else if (dopoRiserva >= 0) {
        giudizio = {
          label: "Dentro di misura",
          tone: "amber",
          badgeClass: "bg-amber-500 text-slate-950",
          textClass: "text-amber-400",
        };
      } else {
        giudizio = {
          label: "Fuori budget",
          tone: "red",
          badgeClass: "bg-rose-500 text-white",
          textClass: "text-rose-400",
        };
      }
    }

    const prospettivaLabel = formatMonthLabelFromEndDate(
      currentStatus.period?.endDate,
      currentMonthLabel
    );
    const periodDisplayLabel = currentStatus.period?.shortRange
      ? `${prospettivaLabel}, ${currentStatus.period.shortRange}`
      : currentStatus.period?.label || currentMonthLabel;

    return {
      period: { ...currentStatus.period, label: periodDisplayLabel },
      speseRegistrate,
      budgetResiduo,
      rinnoviDaRiservare,
      pendingRenewalsCount: pendingRenewals.length,
      dopoRiserva,
      chiusuraPrevista,
      giudizio,
    };
  }, [transactions, subscriptions, refundsMap, monthlyBudget, sogliaSemaforo, currentYear, currentMonthIdx, currentMonthLabel]);

  // BUSTE EXTRA (da appParams se presente, altrimenti budgetDoc)
  const effectiveBusteList = useMemo(() => {
    if (Array.isArray(appParams?.budget?.busteExtra)) {
      return appParams.budget.busteExtra;
    }
    return budgetDoc?.busteExtra || [];
  }, [appParams, budgetDoc]);

  const busteCalcolate = useMemo(() => {
    return effectiveBusteList.map((b) => {
      const targetName = (b.nome || "").trim().toLowerCase();
      const matchedTxs = transactions.filter((t) => {
        if (isInternalTransfer(t)) return false;
        if (getTransactionTipo(t) !== "uscita") return false;
        const txBusta = (t.busta || "").trim().toLowerCase();
        if (!targetName || txBusta !== targetName) return false;

        const iso = toIsoDateOnly(getTransactionDate(t));
        if (b.dataInizio && iso && iso < b.dataInizio) return false;
        if (b.dataFine && iso && iso > b.dataFine) return false;
        return true;
      });

      const speso =
        Math.round(
          (matchedTxs.reduce(
            (sum, t) => sum + getNetExpenseAmount(t, refundsMap),
            0
          ) +
            Number.EPSILON) *
            100
        ) / 100;
      const tetto = Number(b.tetto || 0);
      const restante = Math.round((tetto - speso + Number.EPSILON) * 100) / 100;
      const percent = tetto > 0 ? Math.min(100, (speso / tetto) * 100) : 0;

      return {
        ...b,
        speso,
        restante,
        percent,
        transactions: matchedTxs,
      };
    });
  }, [effectiveBusteList, transactions, refundsMap]);

  const updateMonthOverride = (monthKey, field, val) => {
    setBudgetDoc((prev) => ({
      ...prev,
      overrides: {
        ...(prev?.overrides || {}),
        [monthKey]: {
          ...(prev?.overrides?.[monthKey] || {}),
          [field]: val,
        },
      },
    }));
  };

  const handleSavePaydayDate = async (monthKey, isoDate) => {
    if (!user) return;
    const nextDates = { ...(appParams?.stipendio?.dateAccredito || {}) };
    if (isoDate) nextDates[monthKey] = isoDate;
    else delete nextDates[monthKey];
    try {
      await setDoc(
        userConfigDoc(db, "settings", user.uid, "app_params"),
        {
          stipendio: {
            ...(appParams?.stipendio || {}),
            dateAccredito: nextDates,
          },
          creato_da: user.uid,
          autore_nome: getAuthorName(user),
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      );
      toast.success(
        isoDate
          ? `Data accredito stipendio per ${monthKey} impostata al ${isoDate}`
          : `Data accredito stipendio per ${monthKey} ripristinata ad automatica`
      );
    } catch (err) {
      console.error("Errore salvataggio data accredito:", err);
      toast.error("Errore nel salvataggio della data accredito.");
    }
  };

  const clearManualSpent = (monthKey) => {
    setBudgetDoc((prev) => {
      const nextOv = { ...(prev?.overrides?.[monthKey] || {}) };
      delete nextOv.manualSpent;
      return {
        ...prev,
        overrides: {
          ...(prev?.overrides || {}),
          [monthKey]: nextOv,
        },
      };
    });
  };

  const openCreateBusta = () => {
    setEditingBusta(null);
    setBustaForm({ nome: "", tetto: "", dataInizio: "", dataFine: "", nota: "" });
    setIsBustaDialogOpen(true);
  };

  const openEditBusta = (b) => {
    setEditingBusta(b);
    setBustaForm({
      nome: b.nome || "",
      tetto: b.tetto ?? "",
      dataInizio: b.dataInizio || "",
      dataFine: b.dataFine || "",
      nota: b.nota || "",
    });
    setIsBustaDialogOpen(true);
  };

  const handleSaveBusta = async (e) => {
    e.preventDefault();
    if (!bustaForm.nome.trim() || !bustaForm.tetto) return;

    const entry = {
      id: editingBusta?.id || `busta_${Date.now()}`,
      nome: bustaForm.nome.trim(),
      tetto: parseFloat(bustaForm.tetto) || 0,
      dataInizio: bustaForm.dataInizio || "",
      dataFine: bustaForm.dataFine || "",
      nota: (bustaForm.nota || "").trim(),
    };

    const nextList = editingBusta
      ? effectiveBusteList.map((b) => (b.id === editingBusta.id ? entry : b))
      : [...effectiveBusteList, entry];

    const now = Timestamp.now();
    const author = getAuthorName(user);
    await setDoc(
      userConfigDoc(db, "settings", user.uid, "budget_mensile"),
      { ...budgetDoc, busteExtra: nextList, creato_da: user.uid, autore_nome: author, updatedAt: now },
      { merge: true }
    );
    if (appParams) {
      await setDoc(
        userConfigDoc(db, "settings", user.uid, "app_params"),
        { budget: { ...(appParams.budget || {}), busteExtra: nextList }, creato_da: user.uid, autore_nome: author, updatedAt: now },
        { merge: true }
      );
    }
    setIsBustaDialogOpen(false);
    toast.success(editingBusta ? "Busta aggiornata" : "Busta extra creata");
  };

  const handleDeleteBusta = async (b) => {
    if (!window.confirm(`Eliminare la busta "${b.nome}"?`)) return;
    const nextList = effectiveBusteList.filter((item) => item.id !== b.id);
    const now = Timestamp.now();
    const author = getAuthorName(user);
    await setDoc(
      userConfigDoc(db, "settings", user.uid, "budget_mensile"),
      { ...budgetDoc, busteExtra: nextList, creato_da: user.uid, autore_nome: author, updatedAt: now },
      { merge: true }
    );
    if (appParams) {
      await setDoc(
        userConfigDoc(db, "settings", user.uid, "app_params"),
        { budget: { ...(appParams.budget || {}), busteExtra: nextList }, creato_da: user.uid, autore_nome: author, updatedAt: now },
        { merge: true }
      );
    }
    toast.success("Busta eliminata");
  };

  const handleSaveBudgetDoc = async () => {
    if (!user || !budgetDoc) return;
    setSaving(true);
    try {
      await setDoc(
        userConfigDoc(db, "settings", user.uid, "budget_mensile"),
        { ...budgetDoc, creato_da: user.uid, autore_nome: getAuthorName(user), updatedAt: Timestamp.now() },
        { merge: true }
      );
      toast.success("Budget mensile e note salvati!");
    } catch (err) {
      console.error("Errore salvataggio Budget:", err);
      toast.error("Errore nel salvataggio.");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !budgetDoc) {
    return <div className="p-10 text-center font-bold">Caricamento Budget...</div>;
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <PiggyBank className="text-blue-600" size={26} />
            Budget Mensile
          </h2>
          <p className="text-slate-500 text-xs font-medium mt-1">
            Prospettiva del mese in corso, storico agosto 2026 – dicembre 2027 e buste extra (collegato alle Impostazioni).
          </p>
          <LastUpdatedBar items={[...transactions, budgetDoc, appParams]} />
        </div>
        <Button
          onClick={handleSaveBudgetDoc}
          disabled={saving}
          className="rounded-2xl bg-slate-900 hover:bg-slate-800 px-5 font-bold h-11"
        >
          <Save className="mr-1.5" size={16} />
          {saving ? "Salvataggio..." : "Salva Note / Storico"}
        </Button>
      </header>

      {/* BLOCCO PROSPETTIVA — MESE IN CORSO */}
      <Card className="border-none shadow-2xl rounded-[2.5rem] bg-slate-900 text-white">
        <CardContent className="p-6 md:p-8 space-y-5">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Prospettiva — {prospettiva.period?.label || currentMonthLabel} (Budget: {formatEuro(monthlyBudget)})
              </p>
              <div className="flex items-center gap-2.5 mt-1.5">
                {prospettiva.giudizio.tone === "green" && (
                  <CheckCircle2 size={22} className="text-emerald-400 shrink-0" />
                )}
                {prospettiva.giudizio.tone === "amber" && (
                  <AlertTriangle size={22} className="text-amber-400 shrink-0" />
                )}
                {prospettiva.giudizio.tone === "red" && (
                  <XCircle size={22} className="text-rose-400 shrink-0" />
                )}
                <p className={`text-xl md:text-2xl font-black ${prospettiva.giudizio.textClass}`}>
                  {prospettiva.giudizio.label}
                </p>
              </div>
            </div>
            <Badge className={`${prospettiva.giudizio.badgeClass} border-none px-3 py-1 rounded-xl font-black text-[10px] uppercase`}>
              Dopo riserva: {formatEuro(prospettiva.dopoRiserva)}
            </Badge>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-2">
            <MetricBox label="Spese di vita registrate" value={formatEuro(prospettiva.speseRegistrate)} sub="nette dei rimborsi" />
            <MetricBox label="Budget residuo" value={formatEuro(prospettiva.budgetResiduo)} sub="budget − spese" />
            <MetricBox label="Rinnovi da riservare" value={formatEuro(prospettiva.rinnoviDaRiservare)} sub={`${prospettiva.pendingRenewalsCount} fissi non addebitati`} accent="text-amber-400" />
            <MetricBox label="Dopo riserva rinnovi" value={formatEuro(prospettiva.dopoRiserva)} sub="residuo − rinnovi" accent={prospettiva.giudizio.textClass} />
            <MetricBox label="Chiusura prevista" value={formatEuro(prospettiva.chiusuraPrevista)} sub="spese + rinnovi" accent="text-blue-400" />
          </div>
        </CardContent>
      </Card>

      {/* BUSTE EXTRA */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
        <CardHeader className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3">
          <div>
            <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
              <Tag size={20} className="text-amber-500" />
              Buste Extra (fuori budget)
            </CardTitle>
            <p className="text-xs text-slate-500">
              Buste con tetto e periodo sincronizzate con le Impostazioni.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={openCreateBusta} className="rounded-xl text-xs font-bold">
            <Plus size={14} className="mr-1" /> Nuova busta
          </Button>
        </CardHeader>
        <CardContent>
          {busteCalcolate.length === 0 ? (
            <p className="text-center text-slate-400 py-6 text-xs font-bold">Nessuna busta extra configurata.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {busteCalcolate.map((b) => (
                <div key={b.id} className="p-5 rounded-3xl bg-slate-50 border border-slate-100 space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-black text-slate-900 text-base">{b.nome}</p>
                        <Badge className="bg-slate-100 text-slate-600 border-none text-[9px] font-black uppercase">busta a calendario</Badge>
                      </div>
                      {(b.dataInizio || b.dataFine) && (
                        <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1 mt-0.5">
                          <Calendar size={10} />
                          {b.dataInizio ? new Date(b.dataInizio).toLocaleDateString("it-IT") : "…"} →{" "}
                          {b.dataFine ? new Date(b.dataFine).toLocaleDateString("it-IT") : "…"}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => setSelectedBustaDetail(b)} title="Vedi movimenti busta" className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-white rounded-lg"><Eye size={14} /></button>
                      <button type="button" onClick={() => openEditBusta(b)} title="Modifica busta" className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-white rounded-lg"><Edit2 size={14} /></button>
                      <button type="button" onClick={() => handleDeleteBusta(b)} title="Elimina busta" className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-white rounded-lg"><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center bg-white p-3 rounded-2xl border border-slate-100">
                    <div><p className="text-[9px] font-black uppercase text-slate-400">Tetto</p><p className="text-xs font-black text-slate-800">{formatEuro(b.tetto)}</p></div>
                    <div><p className="text-[9px] font-black uppercase text-slate-400">Speso</p><p className="text-xs font-black text-slate-900">{formatEuro(b.speso)}</p></div>
                    <div><p className="text-[9px] font-black uppercase text-slate-400">Restante</p><p className={`text-xs font-black ${b.restante >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{formatEuro(b.restante)}</p></div>
                  </div>
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div className={`h-full transition-all duration-500 ${b.restante < 0 ? "bg-rose-500" : "bg-amber-500"}`} style={{ width: `${b.percent}%` }} />
                  </div>
                  {b.nota && <p className="text-[11px] text-slate-500 italic">{b.nota}</p>}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* TABELLA MENSILE */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-black text-slate-900">
            Andamento Budget (agosto 2026 – dicembre 2027)
          </CardTitle>
          <p className="text-xs text-slate-500 font-medium">
            Il budget di ciascun mese rispetta le decorrenze impostate in Impostazioni.
          </p>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow className="border-slate-100">
                <TableHead className="pl-6 text-[10px] font-black uppercase text-slate-400 min-w-[155px]">Mese</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Budget</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 min-w-[140px]">Speso (netto)</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 min-w-[115px]">Avanzo</TableHead>
                <TableHead className="pr-6 text-[10px] font-black uppercase text-slate-400 min-w-[220px]">Nota</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {monthRows.map((row) => (
                <TableRow key={row.key} className={row.isCurrent ? "bg-blue-50/50 hover:bg-blue-50/80" : "hover:bg-slate-50/50"}>
                  <TableCell className="pl-6">
                    <button type="button" onClick={() => setSelectedMonthRow(row)} className="text-left group flex items-center gap-2">
                      <span className="text-xs font-black text-slate-900 group-hover:text-blue-600 transition-colors">{row.label}</span>
                      {row.isCurrent && <Badge className="bg-blue-600 text-white text-[8px] font-black uppercase border-none">In corso</Badge>}
                      {row.transactions.length > 0 && <span className="text-[10px] font-bold text-slate-400">({row.transactions.length})</span>}
                    </button>
                    {row.period?.labelWithStatus && (
                      <p className="text-[10px] font-semibold text-slate-400 mt-0.5">{row.period.labelWithStatus}</p>
                    )}
                  </TableCell>
                  <TableCell className="text-right text-xs font-bold text-slate-600">{formatEuro(row.budget)}</TableCell>
                  <TableCell className="text-right">
                    {row.historical || row.hasManual ? (
                      <div className="inline-flex items-center gap-1 justify-end">
                        <Input
                          type="number"
                          step="0.01"
                          value={row.hasManual ? row.manualSpent : row.autoSpent}
                          onChange={(e) => updateMonthOverride(row.key, "manualSpent", e.target.value === "" ? "" : parseFloat(e.target.value))}
                          className="h-8 w-24 text-right text-xs font-black bg-amber-50 border-amber-200 rounded-lg"
                        />
                        {row.hasManual && !row.historical && (
                          <button type="button" onClick={() => clearManualSpent(row.key)} title="Torna al calcolo automatico" className="p-1 text-slate-400 hover:text-slate-800">
                            <RotateCcw size={12} />
                          </button>
                        )}
                      </div>
                    ) : (
                      <button type="button" onClick={() => setSelectedMonthRow(row)} className="text-xs font-black text-slate-900 hover:text-blue-600 transition-colors">
                        {formatEuro(row.spent)}
                      </button>
                    )}
                  </TableCell>
                  <TableCell
                    className={`text-right text-xs font-black ${
                      row.avanzo === null
                        ? "text-slate-400"
                        : sogliaSemaforo !== null && row.avanzo >= sogliaSemaforo
                        ? "text-emerald-600"
                        : row.avanzo >= 0
                        ? "text-amber-600"
                        : "text-rose-600"
                    }`}
                  >
                    {row.avanzo === null ? "da definire" : `${row.avanzo >= 0 ? "+" : ""}${formatEuro(row.avanzo)}`}
                  </TableCell>
                  <TableCell className="pr-6">
                    <Input placeholder="Nota..." value={row.nota} onChange={(e) => updateMonthOverride(row.key, "nota", e.target.value)} className="h-8 text-[11px] font-medium bg-slate-50 border-slate-200 rounded-lg" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* DIALOG DETTAGLIO MOVIMENTI DEL MESE */}
      <Dialog open={!!selectedMonthRow} onOpenChange={(open) => !open && setSelectedMonthRow(null)}>
        <DialogContent className="sm:max-w-[540px] max-h-[85vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">
              Movimenti nel budget — {selectedMonthRow?.label}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {selectedMonthRow?.period?.labelWithStatus || selectedMonthRow?.period?.label} • Uscite con conta_nel_budget = Sì, al netto di tutti i rimborsi (collegati e generici del periodo).
            </DialogDescription>
          </DialogHeader>
          {selectedMonthRow && (
            <div className="space-y-3 py-2">
              <div className="p-3.5 bg-slate-50 rounded-2xl space-y-1 text-xs font-black">
                <div className="flex justify-between items-center">
                  <span>Totale speso netto: {formatEuro(selectedMonthRow.spent)}</span>
                  <span className={selectedMonthRow.avanzo !== null && selectedMonthRow.avanzo >= 0 ? "text-emerald-600" : "text-rose-600"}>
                    Avanzo: {formatEuro(selectedMonthRow.avanzo)}
                  </span>
                </div>
                {!selectedMonthRow.hasManual && selectedMonthRow.totalBudgetRefunds > 0 && (
                  <p className="text-[10px] font-semibold text-blue-600">
                    Lordo {formatEuro(selectedMonthRow.grossBudgetSpent)} − Rimborsi {formatEuro(selectedMonthRow.totalBudgetRefunds)}
                  </p>
                )}
              </div>
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-black text-slate-800">Data accredito stipendio ({selectedMonthRow.label})</p>
                  <p className="text-[10px] text-slate-500">
                    Fine {selectedMonthRow.period?.endStatusText || "attesa"}: {selectedMonthRow.period?.endIso} (prossima scadenza attesa: {selectedMonthRow.period?.expectedPaydayIso})
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="date"
                    value={appParams?.stipendio?.dateAccredito?.[selectedMonthRow.key] || selectedMonthRow.period?.expectedPaydayIso || ""}
                    onChange={(e) => handleSavePaydayDate(selectedMonthRow.key, e.target.value)}
                    className="h-8 w-36 text-xs font-bold bg-white border-slate-200 rounded-lg"
                  />
                  {appParams?.stipendio?.dateAccredito?.[selectedMonthRow.key] && (
                    <button
                      type="button"
                      onClick={() => handleSavePaydayDate(selectedMonthRow.key, "")}
                      title="Ripristina rilevazione automatica"
                      className="p-1.5 text-slate-400 hover:text-slate-900"
                    >
                      <RotateCcw size={13} />
                    </button>
                  )}
                </div>
              </div>
              {selectedMonthRow.transactions.length === 0 ? (
                <p className="text-center text-slate-400 py-6 text-xs font-bold">Nessun movimento nel budget registrato in questo mese.</p>
              ) : (
                <div className="space-y-2">
                  {selectedMonthRow.transactions.map((t) => {
                    const net = getNetExpenseAmount(t, refundsMap);
                    const refunded = refundsMap.get(t.id) || 0;
                    return (
                      <div key={t.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex justify-between items-center gap-3">
                        <div>
                          <p className="text-xs font-bold text-slate-900">{t.label}</p>
                          <p className="text-[10px] font-semibold text-slate-400">{getTransactionDate(t).toLocaleDateString("it-IT")} • {t.conto || "Altro"} • {t.category}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-black text-slate-900">- {formatEuro(net)}</p>
                          {refunded > 0 && <p className="text-[9px] font-bold text-blue-600">Lordo {formatEuro(t.amount)} • Rimb. {formatEuro(refunded)}</p>}
                        </div>
                      </div>
                    );
                  })}
                  {(selectedMonthRow.unlinkedRefundTransactions || []).map((r) => (
                    <div key={r.id} className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 flex justify-between items-center gap-3">
                      <div>
                        <p className="text-xs font-bold text-slate-900">{r.label}</p>
                        <p className="text-[10px] font-semibold text-blue-600">
                          {getTransactionDate(r).toLocaleDateString("it-IT")} • {r.conto || "Altro"} • Rimborso generico
                        </p>
                      </div>
                      <p className="text-xs font-black text-emerald-600">+ {formatEuro(r.amount)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* DIALOG DETTAGLIO MOVIMENTI BUSTA EXTRA */}
      <Dialog open={!!selectedBustaDetail} onOpenChange={(open) => !open && setSelectedBustaDetail(null)}>
        <DialogContent className="sm:max-w-[500px] max-h-[85vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">Movimenti busta — {selectedBustaDetail?.nome}</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">Uscite con campo busta = "{selectedBustaDetail?.nome}" nel periodo indicato.</DialogDescription>
          </DialogHeader>
          {selectedBustaDetail && (
            <div className="space-y-2 py-2">
              {selectedBustaDetail.transactions.length === 0 ? (
                <p className="text-center text-slate-400 py-6 text-xs font-bold">Nessun movimento associato a questa busta.</p>
              ) : (
                selectedBustaDetail.transactions.map((t) => (
                  <div key={t.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex justify-between items-center">
                    <div>
                      <p className="text-xs font-bold text-slate-900">{t.label}</p>
                      <p className="text-[10px] font-semibold text-slate-400">{getTransactionDate(t).toLocaleDateString("it-IT")} • {t.conto || "Altro"}</p>
                    </div>
                    <p className="text-xs font-black text-slate-900">- {formatEuro(getNetExpenseAmount(t, refundsMap))}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* DIALOG CREA / MODIFICA BUSTA EXTRA */}
      <Dialog open={isBustaDialogOpen} onOpenChange={setIsBustaDialogOpen}>
        <DialogContent className="sm:max-w-[440px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-black">{editingBusta ? "Modifica Busta Extra" : "Nuova Busta Extra"}</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">Il nome deve corrispondere al campo "busta" usato nei movimenti fuori budget.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveBusta} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-slate-400">Nome busta</Label>
              <Input required value={bustaForm.nome} onChange={(e) => setBustaForm({ ...bustaForm, nome: e.target.value })} className="bg-slate-50 border-none rounded-xl font-bold" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-slate-400">Tetto massimo (€)</Label>
              <Input required type="number" step="0.01" value={bustaForm.tetto} onChange={(e) => setBustaForm({ ...bustaForm, tetto: e.target.value })} className="bg-slate-50 border-none rounded-xl font-black" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">Dal (facoltativo)</Label>
                <Input type="date" value={bustaForm.dataInizio} onChange={(e) => setBustaForm({ ...bustaForm, dataInizio: e.target.value })} className="bg-slate-50 border-none rounded-xl text-xs font-bold" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">Al (facoltativo)</Label>
                <Input type="date" value={bustaForm.dataFine} onChange={(e) => setBustaForm({ ...bustaForm, dataFine: e.target.value })} className="bg-slate-50 border-none rounded-xl text-xs font-bold" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-slate-400">Nota (opzionale)</Label>
              <Input value={bustaForm.nota} onChange={(e) => setBustaForm({ ...bustaForm, nota: e.target.value })} className="bg-slate-50 border-none rounded-xl text-xs font-medium" />
            </div>
            <Button type="submit" className="w-full bg-slate-900 hover:bg-slate-800 rounded-xl h-11 font-bold">
              {editingBusta ? "Salva Modifiche" : "Crea Busta"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MetricBox({ label, value, sub, accent = "text-white" }) {
  return (
    <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
      <p className="text-[9px] font-black uppercase tracking-wider text-slate-400 leading-tight">{label}</p>
      <p className={`text-lg font-black mt-1 ${accent}`}>{value}</p>
      <p className="text-[9px] text-slate-400 font-medium mt-0.5">{sub}</p>
    </div>
  );
}