
import { getSectionName } from "../utils/sectionsConfig";
import { resolveAuthorDisplay } from "../utils/authUser";
import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import { doc, collection, query, onSnapshot } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { FileText, Copy, Check } from "lucide-react";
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
import { computeMonthlyBudgetStatus, getBudgetMonthForDate } from "../utils/financeUtils";
import {
  createInitialPiano,
  computePianoProjection,
  formatEuro,
} from "../utils/pianoUtils";
import { formatAppParamsPlainText, getSogliaSemaforo, getCurrentMonthKey } from "../utils/appParamsUtils";
import { formatPalestraPlainText } from "../utils/palestraUtils";
import { formatBrandPlainText } from "../utils/brandUtils";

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

export default function Stato({ transactions = [], settings = null, appParams: propAppParams = null, brand = null }) {
  const [piano, setPiano] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [checkins, setCheckins] = useState([]);
  const [localAppParams, setLocalAppParams] = useState(null);
  const appParams = propAppParams || localAppParams;
  const [palestraScheda, setPalestraScheda] = useState(null);
  const [palestraWorkouts, setPalestraWorkouts] = useState([]);
  const [copied, setCopied] = useState(false);

  const auth = getAuth();
  const user = auth.currentUser;
  const monthlyBudget = getMonthlyBudget(settings, appParams, getCurrentMonthKey());
  const sogliaSemaforo = getSogliaSemaforo(appParams);
  const refundsMap = useMemo(() => getLinkedRefundsMap(transactions), [transactions]);

  const oggi = new Date();
  const currentYear = oggi.getFullYear();
  const currentMonthIdx = oggi.getMonth();
  const currentMonthLabel = oggi.toLocaleDateString("it-IT", {
    month: "long",
    year: "numeric",
  });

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

    const unsubCheckins = onSnapshot(userQuery(db, "checkins", user.uid), (snap) => {
      setCheckins(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const unsubParams = onSnapshot(userConfigDoc(db, "settings", user.uid, "app_params"), (snap) => {
      if (snap.exists()) {
        setLocalAppParams(snap.data());
      } else {
        setLocalAppParams(null);
      }
    });

    const unsubPalScheda = onSnapshot(userConfigDoc(db, "settings", user.uid, "palestra_scheda"), (snap) => {
      setPalestraScheda(snap.exists() ? snap.data() : null);
    });

    const unsubPalWorkouts = onSnapshot(userQuery(db, "palestra_allenamenti", user.uid), (snap) => {
      setPalestraWorkouts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubPiano();
      unsubAccounts();
      unsubSubs();
      unsubCheckins();
      unsubParams();
      unsubPalScheda();
      unsubPalWorkouts();
    };
  }, [user]);

  const revolutDepositAccount = useMemo(() => {
    const byName = accounts.find((a) => {
      const n = (a.nome || "").toLowerCase();
      return n.includes("revolut") && (n.includes("deposito") || a.tipo === "Conto Deposito");
    });
    return byName || accounts.find((a) => a.tipo === "Conto Deposito") || null;
  }, [accounts]);

  const latestDepositSnapshot = useMemo(
    () => getLatestSnapshot(revolutDepositAccount),
    [revolutDepositAccount]
  );

  const projection = useMemo(
    () => computePianoProjection(piano, latestDepositSnapshot, appParams),
    [piano, latestDepositSnapshot, appParams]
  );

  // Speso mese corrente + Prospettiva + Prossimi rinnovi (fonte unica `computeMonthlyBudgetStatus`)
  const monthSummary = useMemo(() => {
    const activePeriod = getBudgetMonthForDate(oggi, transactions, appParams);
    const currentStatus = computeMonthlyBudgetStatus(
      transactions,
      settings,
      appParams,
      activePeriod.year,
      activePeriod.monthIdx
    );

    const extraStatus = computeMonthlyBudgetStatus(
      transactions,
      settings,
      appParams,
      currentYear,
      currentMonthIdx,
      { useSalaryPeriod: false }
    );

    const allMonthExpenses = transactions.filter((t) => {
      if (isInternalTransfer(t)) return false;
      if (getTransactionTipo(t) !== "uscita") return false;
      const d = getTransactionDate(t);
      return d.getFullYear() === currentYear && d.getMonth() === currentMonthIdx;
    });

    const speseRegistrate = currentStatus.spent;

    const pendingRenewals = subscriptions
      .filter((sub) => {
        if (!isSubscriptionActiveInMonth(sub, currentYear, currentMonthIdx)) return false;
        return !isSubscriptionChargedInMonth(sub, allMonthExpenses);
      })
      .sort((a, b) => (Number(a.dayOfMonth) || 99) - (Number(b.dayOfMonth) || 99));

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

    const residuo = monthlyBudget !== null ? Math.round((monthlyBudget - speseRegistrate + Number.EPSILON) * 100) / 100 : null;
    const dopoRiserva = residuo !== null ? Math.round((residuo - rinnoviDaRiservare + Number.EPSILON) * 100) / 100 : null;
    const chiusuraPrevista =
      Math.round((speseRegistrate + rinnoviDaRiservare + Number.EPSILON) * 100) / 100;

    let giudizio = "da definire";
    if (dopoRiserva !== null) {
      if (sogliaSemaforo !== null && dopoRiserva >= sogliaSemaforo) giudizio = "Dentro il budget con margine";
      else if (dopoRiserva >= 0) giudizio = "Dentro di misura";
      else giudizio = "Fuori budget";
    }

    return {
      periodLabel: currentStatus.period?.labelWithStatus || currentStatus.period?.label || "",
      speseRegistrate,
      extraBudgetSpent: extraStatus.extraBudgetSpent,
      extraBudgetInBusta: extraStatus.extraBudgetInBusta,
      residuo,
      rinnoviDaRiservare,
      dopoRiserva,
      chiusuraPrevista,
      giudizio,
      pendingRenewals,
    };
  }, [transactions, subscriptions, refundsMap, monthlyBudget, currentYear, currentMonthIdx, settings, appParams]);

  // Ultimo check-in compilato
  const latestCheckin = useMemo(() => {
    if (checkins.length === 0) return null;
    return [...checkins].sort((a, b) =>
      String(b.data || b.id || "").localeCompare(String(a.data || a.id || ""))
    )[0];
  }, [checkins]);

  // Saldi più recenti per conto
  const accountBalances = useMemo(() => {
    return accounts.map((acc) => {
      const snap = getLatestSnapshot(acc);
      return {
        nome: acc.nome,
        tipo: acc.tipo || "",
        amount: snap ? Number(snap.amount || 0) : null,
        date: snap?.date
          ? new Date(snap.date).toLocaleDateString("it-IT")
          : "nessuna istantanea",
      };
    });
  }, [accounts]);

  // Costruzione testo semplice (per lettura rapida e copia)
  const plainTextReport = useMemo(() => {
    const lines = [
      `STATO ${String(brand?.appName || "Basecamp").toUpperCase()} — ${oggi.toLocaleDateString("it-IT")} (${currentMonthLabel})`,
      `============================================================`,
      ``,
      `1. BUDGET MESE CORRENTE (${currentMonthLabel} — ${monthSummary.periodLabel})`,
      `- Speso di vita contro budget (senza extra): ${formatEuro(monthSummary.speseRegistrate)} / ${formatEuro(monthlyBudget)}`,
      `- Totale extra budget del mese: ${formatEuro(monthSummary.extraBudgetSpent)}${
        monthSummary.extraBudgetInBusta > 0
          ? ` (di cui in busta: ${formatEuro(monthSummary.extraBudgetInBusta)})`
          : ""
      }`,
      `- Budget residuo: ${formatEuro(monthSummary.residuo)}`,
      `- Rinnovi da riservare: ${formatEuro(monthSummary.rinnoviDaRiservare)} (${monthSummary.pendingRenewals.length} voci)`,
      `- Dopo riserva rinnovi: ${formatEuro(monthSummary.dopoRiserva)}`,
      `- Chiusura prevista: ${formatEuro(monthSummary.chiusuraPrevista)}`,
      `- Giudizio prospettiva: ${monthSummary.giudizio}`,
      ``,
      `2. SALDI PIU RECENTI (CONTI)`,
      ...(accountBalances.length > 0
        ? accountBalances.map(
            (a) =>
              `- ${a.nome}${a.tipo ? ` (${a.tipo})` : ""}: ${
                a.amount !== null ? formatEuro(a.amount) : "non dichiarato"
              } [al ${a.date}]`
          )
        : ["- Nessun conto configurato."]),
      ``,
      `3. PROIEZIONE A ${String(projection.endMonthLabel || "da definire").toUpperCase()} (#/piano)`,
      `- Deposito stimato a fine ${projection.endMonthLabel}: ${formatEuro(projection.finalDeposit)}`,
      `- Obiettivo estate (${projection.goalMin !== null && projection.goalMax !== null ? `${projection.goalMin}-${projection.goalMax} EUR` : "da definire"}): ${projection.goalReached === null ? "da definire" : projection.goalReached ? "Superato" : "Da rivedere"}`,
      `- ETF versati a ${projection.endMonthLabel} (senza rendimenti): ${formatEuro(projection.finalEtf)}`,
      ``,
      `4. ULTIMO CHECK-IN DEL VENERDI`,
      ...(latestCheckin
        ? [
            `- Data: ${latestCheckin.data || latestCheckin.id} (da ${resolveAuthorDisplay(latestCheckin, user)})`,
            `- Movimenti caricati: ${latestCheckin.movimentiNumero ?? 0} (${formatEuro(latestCheckin.movimentiTotale ?? 0)})`,
            `- Spese settimana: ${latestCheckin.speseSettimana || "—"}`,
            `- Novita piani: ${latestCheckin.novitaPiani || "—"}`,
            `- Note: ${latestCheckin.note || "—"}`,
          ]
        : ["- Nessun check-in ancora registrato."]),
      ``,
      `5. PROSSIMI RINNOVI DA ADDEBITARE (${currentMonthLabel})`,
      ...(monthSummary.pendingRenewals.length > 0
        ? monthSummary.pendingRenewals.map(
            (r) =>
              `- ${r.name}: ${r.isVariable ? "~" : ""}${formatEuro(r.amount)}${
                r.dayOfMonth ? ` (giorno ${r.dayOfMonth})` : ""
              }`
          )
        : ["- Tutti i rinnovi del mese risultano gia addebitati."]),
      ``,
      `------------------------------------------------------------`,
      formatPalestraPlainText(palestraScheda, palestraWorkouts),
      ``,
      `------------------------------------------------------------`,
      formatAppParamsPlainText(appParams),
      ``,
      `------------------------------------------------------------`,
      formatBrandPlainText(brand),
    ];
    return lines.join("\n");
  }, [oggi, currentMonthLabel, monthSummary, monthlyBudget, accountBalances, projection, latestCheckin, appParams, palestraScheda, palestraWorkouts, brand]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainTextReport);
      setCopied(true);
      toast.success("Stato copiato negli appunti");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Impossibile copiare automaticamente.");
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-300 pb-20">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <FileText className="text-blue-600" size={24} />
            Stato (Sola Lettura)
          </h2>
          <p className="text-slate-500 text-xs font-medium mt-0.5">
            Riepilogo in testo semplice su una sola schermata per lettura rapida (Gioele & Instinct).
          </p>
        </div>
        <Button
          id="btn-copia-stato"
          type="button"
          variant="outline"
          onClick={handleCopy}
          className="rounded-xl text-xs font-bold h-10"
        >
          {copied ? <Check size={14} className="mr-1.5 text-emerald-600" /> : <Copy size={14} className="mr-1.5" />}
          {copied ? "Copiato" : "Copia testo"}
        </Button>
      </header>

      <Card className="border border-slate-200 shadow-sm rounded-3xl bg-white">
        <CardContent className="p-6">
          <pre
            id="stato-plain-text"
            className="font-mono text-xs sm:text-[13px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words"
          >
            {plainTextReport}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}