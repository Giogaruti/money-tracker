import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import { collection, query, doc, onSnapshot } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Wallet,
  CalendarDays,
  Lightbulb,
  Palmtree,
  Settings as SettingsIcon,
  ArrowRight,
  Home as HomeIcon,
  Dumbbell,
} from "lucide-react";
import {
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
  getCurrentMonthKey,
  buildFerieConfigFromAppParams,
  buildBancaOreDocFromAppParams,
} from "../utils/appParamsUtils";
import { FERIE_CATEGORIES_META, createInitialFerieConfig } from "../utils/ferieUtils";
import { computeBancaOreState, formatOre } from "../utils/bancaOreUtils";
import { toMillis } from "../utils/ideeUtils";
import { formatIsoDateIt } from "../utils/palestraUtils";
import { SectionIcon } from "./BrandIcons";

const ITALIAN_MONTHS = {
  gennaio: 0, febbraio: 1, marzo: 2, aprile: 3, maggio: 4, giugno: 5,
  luglio: 6, agosto: 7, settembre: 8, ottobre: 9, novembre: 10, dicembre: 11,
};

function formatEuro(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) {
    return "da definire";
  }
  return `€ ${Number(val).toLocaleString("it-IT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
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

function resolveExpiryDate(scadenzaText, yearNum) {
  const s = String(scadenzaText || "").toLowerCase().trim();
  if (!s || s.includes("nessuna")) return null;
  const fullMatch = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (fullMatch) {
    return new Date(Number(fullMatch[3]), Number(fullMatch[2]) - 1, Number(fullMatch[1]), 23, 59, 59);
  }
  const shortMatch = s.match(/(\d{1,2})\/(\d{1,2})/);
  if (shortMatch) {
    return new Date(Number(yearNum), Number(shortMatch[2]) - 1, Number(shortMatch[1]), 23, 59, 59);
  }
  for (const [mName, mIdx] of Object.entries(ITALIAN_MONTHS)) {
    const m = s.match(new RegExp(`${mName}\\s+(\\d{4})`, "i"));
    if (m) return new Date(Number(m[1]), mIdx + 1, 0, 23, 59, 59);
  }
  return null;
}

export default function Home({
  transactions = [],
  settings = null,
  appParams = null,
  brand = null,
  onOpenTab,
}) {
  const secIcons = brand?.sectionIcons || {};
  const auth = getAuth();
  const user = auth.currentUser;

  const [subscriptions, setSubscriptions] = useState([]);
  const [rawFerieConfig, setRawFerieConfig] = useState(null);
  const [ferieRecords, setFerieRecords] = useState([]);
  const [rawBancaOreDoc, setRawBancaOreDoc] = useState(null);
  const [ideas, setIdeas] = useState([]);
  const [plannedTrips, setPlannedTrips] = useState([]);
  const [workouts, setWorkouts] = useState([]);

  useEffect(() => {
    if (!user) return;

    const onErr = (label) => (err) => {
      console.error(`[Home listener ${label}] uid=${user.uid}:`, err.code, err.message);
    };

    const unsubSubs = onSnapshot(
      userQuery(db, "subscriptions", user.uid),
      (snap) => setSubscriptions(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      onErr("subscriptions")
    );

    const unsubFerieCfg = onSnapshot(
      userConfigDoc(db, "ferie_config", user.uid),
      (snap) => {
        if (snap.exists()) setRawFerieConfig(snap.data());
        else setRawFerieConfig(createInitialFerieConfig());
      },
      onErr("ferie_config")
    );

    const unsubFerieRec = onSnapshot(
      userQuery(db, "ferie_registro", user.uid),
      (snap) => setFerieRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      onErr("ferie_registro")
    );

    const unsubBancaOre = onSnapshot(
      userConfigDoc(db, "ferie_banca_ore", user.uid),
      (snap) => {
        if (snap.exists()) setRawBancaOreDoc(snap.data());
        else setRawBancaOreDoc(null);
      },
      onErr("ferie_banca_ore")
    );

    const unsubIdeas = onSnapshot(
      userQuery(db, "idee", user.uid),
      (snap) => setIdeas(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      onErr("idee")
    );

    const unsubTrips = onSnapshot(
      userQuery(db, "planned_trips", user.uid),
      (snap) => setPlannedTrips(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      onErr("planned_trips")
    );

    const unsubWorkouts = onSnapshot(
      userQuery(db, "palestra_allenamenti", user.uid),
      (snap) => setWorkouts(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      onErr("palestra_allenamenti")
    );

    return () => {
      unsubSubs();
      unsubFerieCfg();
      unsubFerieRec();
      unsubBancaOre();
      unsubIdeas();
      unsubTrips();
      unsubWorkouts();
    };
  }, [user]);

  const oggi = new Date();
  const currentYear = oggi.getFullYear();
  const currentMonthIdx = oggi.getMonth();
  const currentMonthKey = getCurrentMonthKey();
  const currentMonthLabel = oggi.toLocaleDateString("it-IT", {
    month: "long",
    year: "numeric",
  });

  // =========================================================================
  // 1. SOLDI (MONEY TRACKER)
  // =========================================================================
  const refundsMap = useMemo(() => getLinkedRefundsMap(transactions), [transactions]);
  const monthlyBudget = getMonthlyBudget(settings, appParams, currentMonthKey);

  const soldiSummary = useMemo(() => {
    const monthTxs = transactions.filter((t) => {
      if (isInternalTransfer(t)) return false;
      const d = getTransactionDate(t);
      return d.getFullYear() === currentYear && d.getMonth() === currentMonthIdx;
    });

    const monthExpenses = monthTxs.filter((t) => getTransactionTipo(t) === "uscita");
    const monthIncomes = monthTxs.filter((t) => {
      const tipo = getTransactionTipo(t);
      return tipo === "entrata" || (tipo === "rimborso" && !t.rimborsa_movimento);
    });
    const budgetTxs = monthTxs.filter((t) => !t.vacationId && countsInBudget(t));

    const totalOut = monthExpenses.reduce(
      (sum, t) => sum + getNetExpenseAmount(t, refundsMap),
      0
    );
    const totalIn = monthIncomes.reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const saldoMese = Math.round((totalIn - totalOut + Number.EPSILON) * 100) / 100;

    const budgetUsato =
      Math.round(
        (budgetTxs.reduce((sum, t) => sum + getNetExpenseAmount(t, refundsMap), 0) +
          Number.EPSILON) *
          100
      ) / 100;

    const budgetPct =
      monthlyBudget && monthlyBudget > 0
        ? Math.min(999, Math.round((budgetUsato / monthlyBudget) * 100))
        : null;

    // Prossimo rinnovo fisso non ancora addebitato nel mese
    const pendingSubs = subscriptions
      .filter((s) => isSubscriptionActiveInMonth(s, currentYear, currentMonthIdx))
      .filter((s) => !isSubscriptionChargedInMonth(s, monthExpenses))
      .sort((a, b) => (Number(a.dayOfMonth) || 99) - (Number(b.dayOfMonth) || 99));

    const nextRenewal = pendingSubs[0] || null;

    return {
      hasData: monthTxs.length > 0 || subscriptions.length > 0,
      monthTxCount: monthTxs.length,
      saldoMese,
      budgetUsato,
      budgetPct,
      nextRenewal,
    };
  }, [transactions, subscriptions, refundsMap, monthlyBudget, currentYear, currentMonthIdx]);

  // =========================================================================
  // 2. FERIE E BANCA ORE
  // =========================================================================
  const ferieConfig = useMemo(
    () => buildFerieConfigFromAppParams(rawFerieConfig, appParams),
    [rawFerieConfig, appParams]
  );
  const bancaOreDoc = useMemo(
    () => buildBancaOreDocFromAppParams(rawBancaOreDoc, appParams),
    [rawBancaOreDoc, appParams]
  );

  const ferieSummary = useMemo(() => {
    const yearStr = String(currentYear);
    const yearDot = ferieConfig?.anni?.[yearStr]?.dotazioni || {};
    const yearRecs = ferieRecords.filter((r) => String(r.data || "").startsWith(yearStr));

    const calcResiduo = (catId) => {
      const rawDot = yearDot[catId]?.valore;
      if (rawDot === "" || rawDot === null || rawDot === undefined || !Number.isFinite(Number(rawDot))) {
        return null;
      }
      const dot = Number(rawDot);
      const usedAndPlanned = yearRecs
        .filter((r) => r.categoria === catId && (r.stato === "Fatto" || r.stato === "Pianificato"))
        .reduce((s, r) => s + (Number(r.quantita) || 0), 0);
      return Math.round((dot - usedAndPlanned + Number.EPSILON) * 100) / 100;
    };

    const ferieGiorniResidue = calcResiduo("ferie_giorni");
    const ferieOreResidue = calcResiduo("ferie_ore");

    const boState = computeBancaOreState(bancaOreDoc, ferieRecords);

    // Prossima scadenza in arrivo (categorie con residuo > 0 + lotti banca ore con residuo > 0)
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const candidates = [];

    const scadenzeMap = ferieConfig?.scadenze || {};
    FERIE_CATEGORIES_META.forEach((cat) => {
      if (!cat.consuma || cat.isBancaOre) return;
      const res = calcResiduo(cat.id);
      if (res === null || res <= 0) return;
      const scadText = scadenzeMap[cat.id]?.scadenza || cat.defaultScadenza;
      const dt = resolveExpiryDate(scadText, currentYear);
      if (dt && dt >= today) {
        candidates.push({ label: cat.nome, date: dt });
      }
    });

    (boState.lotti || []).forEach((lot) => {
      if (lot.residuoDopoPianificati > 0) {
        const dt = new Date(lot.anno + 1, 11, 31, 23, 59, 59);
        if (dt >= today) {
          candidates.push({ label: `Banca ore lotto ${lot.anno}`, date: dt });
        }
      }
    });

    candidates.sort((a, b) => a.date.getTime() - b.date.getTime());
    const nextExpiry = candidates[0] || null;

    const hasData =
      ferieGiorniResidue !== null ||
      ferieOreResidue !== null ||
      boState.saldoAttuale !== null;

    return {
      hasData,
      ferieGiorniResidue,
      ferieOreResidue,
      bancaOreSaldo: boState.saldoAttuale,
      nextExpiry,
    };
  }, [ferieConfig, bancaOreDoc, ferieRecords, currentYear]);

  // =========================================================================
  // 3. IDEE CONDIVISE
  // =========================================================================
  const ideeSummary = useMemo(() => {
    const activeIdeas = ideas.filter(
      (i) => !["Fatta", "Scartata"].includes(i.stato)
    );
    const latest3 = [...ideas]
      .sort((a, b) => toMillis(b.createdAt || b.updatedAt) - toMillis(a.createdAt || a.updatedAt))
      .slice(0, 3);

    return {
      total: ideas.length,
      activeCount: activeIdeas.length,
      latest3,
    };
  }, [ideas]);

  // =========================================================================
  // 4. VIAGGI PIANIFICATI
  // =========================================================================
  const viaggiSummary = useMemo(() => {
    const upcoming = plannedTrips.filter(
      (t) => !["Fatto", "Annullato"].includes(t.stato)
    );
    const sorted = [...upcoming].sort((a, b) =>
      String(a.meseTarget || "9999-99").localeCompare(String(b.meseTarget || "9999-99"))
    );
    return {
      count: upcoming.length,
      nextTrip: sorted[0] || null,
    };
  }, [plannedTrips]);

  // =========================================================================
  // 5. PALESTRA
  // =========================================================================
  const palestraSummary = useMemo(() => {
    const sorted = [...workouts].sort((a, b) =>
      String(b.data || "").localeCompare(String(a.data || ""))
    );
    const monthPrefix = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, "0")}`;
    const monthCount = workouts.filter((w) =>
      String(w.data || "").startsWith(monthPrefix)
    ).length;
    return {
      latest: sorted[0] || null,
      monthCount,
    };
  }, [workouts, currentYear, currentMonthIdx]);

  return (
    <div
      id="hub-home-page"
      data-testid="hub-home-page"
      className="space-y-6 animate-in fade-in duration-500 pb-20"
    >
      {/* HEADER */}
      <header className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
          <HomeIcon className="text-blue-600" size={28} />
          Home
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 font-medium">
          Panoramica rapida di tutte le sezioni dell'hub in sola lettura ({currentMonthLabel}).
        </p>
      </header>

      {/* GRIGLIA CARD: 1 COLONNA SU TELEFONO, 2 SU DESKTOP */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* CARD 1: SOLDI (MONEY TRACKER) */}
        <Card
          id="home-card-soldi"
          data-testid="home-card-soldi"
          className="border border-slate-100 shadow-lg rounded-[2rem] bg-white flex flex-col justify-between"
        >
          <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                <SectionIcon section="soldi" variant={secIcons.soldi} size={18} />
              </div>
              Soldi (Money Tracker)
            </CardTitle>
            <Button
              id="home-open-soldi"
              data-testid="home-open-soldi"
              type="button"
              variant="outline"
              onClick={() => onOpenTab("dashboard")}
              className="min-h-[44px] px-4 rounded-xl text-xs font-black"
            >
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5 pt-2 text-xs">
            {!soldiSummary.hasData ? (
              <p className="text-slate-500 font-semibold py-2">
                Nessun movimento registrato in questo mese. Apri per iniziare.
              </p>
            ) : (
              <>
                <div className="flex justify-between items-baseline gap-2 p-2.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 font-bold">Saldo {currentMonthLabel}</span>
                  <span
                    data-testid="home-soldi-saldo"
                    className={`font-black text-sm ${
                      soldiSummary.saldoMese >= 0 ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {soldiSummary.saldoMese >= 0 ? "+" : ""}
                    {formatEuro(soldiSummary.saldoMese)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline gap-2 p-2.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 font-bold">Budget mensile usato</span>
                  <span data-testid="home-soldi-budget" className="font-black text-slate-900">
                    {formatEuro(soldiSummary.budgetUsato)} / {formatEuro(monthlyBudget)}
                    {soldiSummary.budgetPct !== null ? ` (${soldiSummary.budgetPct}%)` : ""}
                  </span>
                </div>
                <div className="flex justify-between items-baseline gap-2 p-2.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 font-bold">Prossimo rinnovo fisso</span>
                  <span data-testid="home-soldi-rinnovo" className="font-bold text-slate-800 text-right">
                    {soldiSummary.nextRenewal
                      ? `${soldiSummary.nextRenewal.name}${
                          soldiSummary.nextRenewal.dayOfMonth
                            ? ` (giorno ${soldiSummary.nextRenewal.dayOfMonth})`
                            : ""
                        } — ${formatEuro(soldiSummary.nextRenewal.amount)}`
                      : "Tutti già addebitati"}
                  </span>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* CARD 2: FERIE E BANCA ORE */}
        <Card
          id="home-card-ferie"
          data-testid="home-card-ferie"
          className="border border-slate-100 shadow-lg rounded-[2rem] bg-white flex flex-col justify-between"
        >
          <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                <SectionIcon section="ferie" variant={secIcons.ferie} size={18} />
              </div>
              Ferie e banca ore
            </CardTitle>
            <Button
              id="home-open-ferie"
              data-testid="home-open-ferie"
              type="button"
              variant="outline"
              onClick={() => onOpenTab("ferie")}
              className="min-h-[44px] px-4 rounded-xl text-xs font-black"
            >
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5 pt-2 text-xs">
            {!ferieSummary.hasData ? (
              <p className="text-slate-500 font-semibold py-2">
                Nessun dato ferie configurato. Apri per iniziare.
              </p>
            ) : (
              <>
                <div className="flex justify-between items-baseline gap-2 p-2.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 font-bold">Ferie residue ({currentYear})</span>
                  <span data-testid="home-ferie-residue" className="font-black text-slate-900">
                    {ferieSummary.ferieGiorniResidue !== null
                      ? `${ferieSummary.ferieGiorniResidue} gg`
                      : "da definire"}{" "}
                    •{" "}
                    {ferieSummary.ferieOreResidue !== null
                      ? `${ferieSummary.ferieOreResidue} ore`
                      : "da definire"}
                  </span>
                </div>
                <div className="flex justify-between items-baseline gap-2 p-2.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 font-bold">Saldo banca ore</span>
                  <span data-testid="home-banca-ore" className="font-black text-emerald-700">
                    {formatOre(ferieSummary.bancaOreSaldo)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline gap-2 p-2.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 font-bold">Prossima scadenza</span>
                  <span data-testid="home-ferie-scadenza" className="font-bold text-slate-800 text-right">
                    {ferieSummary.nextExpiry
                      ? `${ferieSummary.nextExpiry.label} (${ferieSummary.nextExpiry.date.toLocaleDateString("it-IT")})`
                      : "Nessuna in arrivo"}
                  </span>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* CARD 3: IDEE CONDIVISE */}
        <Card
          id="home-card-idee"
          data-testid="home-card-idee"
          className="border border-slate-100 shadow-lg rounded-[2rem] bg-white flex flex-col justify-between"
        >
          <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                <SectionIcon section="idee" variant={secIcons.idee} size={18} />
              </div>
              Idee condivise
            </CardTitle>
            <Button
              id="home-open-idee"
              data-testid="home-open-idee"
              type="button"
              variant="outline"
              onClick={() => onOpenTab("idee")}
              className="min-h-[44px] px-4 rounded-xl text-xs font-black"
            >
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5 pt-2 text-xs">
            {ideeSummary.total === 0 ? (
              <p className="text-slate-500 font-semibold py-2">
                Nessuna idea ancora. Apri per aggiungere la prima.
              </p>
            ) : (
              <>
                <div className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 font-bold">Idee attive</span>
                  <Badge
                    data-testid="home-idee-attive"
                    className="bg-slate-900 text-white border-none text-xs font-black"
                  >
                    {ideeSummary.activeCount}
                  </Badge>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 space-y-1">
                  <p className="text-[10px] font-black uppercase text-slate-400">
                    Ultime 3 aggiunte
                  </p>
                  <ul data-testid="home-idee-ultime" className="space-y-1">
                    {ideeSummary.latest3.map((idea) => (
                      <li key={idea.id} className="font-bold text-slate-800 truncate">
                        • {idea.titolo}
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* CARD 4: VIAGGI PIANIFICATI */}
        <Card
          id="home-card-viaggi"
          data-testid="home-card-viaggi"
          className="border border-slate-100 shadow-lg rounded-[2rem] bg-white flex flex-col justify-between"
        >
          <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <div className="p-2 rounded-xl bg-teal-50 text-teal-600">
                <SectionIcon section="viaggi" variant={secIcons.viaggi} size={18} />
              </div>
              Viaggi pianificati
            </CardTitle>
            <Button
              id="home-open-viaggi"
              data-testid="home-open-viaggi"
              type="button"
              variant="outline"
              onClick={() => onOpenTab("vacanze")}
              className="min-h-[44px] px-4 rounded-xl text-xs font-black"
            >
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5 pt-2 text-xs">
            {!viaggiSummary.nextTrip ? (
              <p className="text-slate-500 font-semibold py-2">
                Nessun viaggio pianificato al momento. Apri per aggiungerne uno.
              </p>
            ) : (
              <>
                <div className="p-2.5 rounded-xl bg-slate-50 space-y-1">
                  <p className="text-[10px] font-black uppercase text-slate-400">
                    Prossimo viaggio in programma
                  </p>
                  <p data-testid="home-viaggi-prossimo" className="text-sm font-black text-slate-900">
                    {viaggiSummary.nextTrip.nome}
                  </p>
                  <p data-testid="home-viaggi-periodo" className="text-xs font-bold text-teal-700">
                    Periodo: {viaggiSummary.nextTrip.periodo || viaggiSummary.nextTrip.meseTarget || "da definire"}
                  </p>
                </div>
                <p className="text-[11px] text-slate-500 font-semibold px-1">
                  {viaggiSummary.count}{" "}
                  {viaggiSummary.count === 1 ? "viaggio attivo" : "viaggi attivi"} in programma
                </p>
              </>
            )}
          </CardContent>
        </Card>

        {/* CARD 5: PALESTRA */}
        <Card
          id="home-card-palestra"
          data-testid="home-card-palestra"
          className="border border-slate-100 shadow-lg rounded-[2rem] bg-white flex flex-col justify-between"
        >
          <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                <SectionIcon section="palestra" variant={secIcons.palestra} size={18} />
              </div>
              Palestra
            </CardTitle>
            <Button
              id="home-open-palestra"
              data-testid="home-open-palestra"
              type="button"
              variant="outline"
              onClick={() => onOpenTab("palestra")}
              className="min-h-[44px] px-4 rounded-xl text-xs font-black"
            >
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5 pt-2 text-xs">
            {!palestraSummary.latest ? (
              <p className="text-slate-500 font-semibold py-2">
                Nessun allenamento ancora registrato. Apri per iniziare.
              </p>
            ) : (
              <>
                <div className="flex justify-between items-baseline gap-2 p-2.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 font-bold">Ultimo allenamento</span>
                  <span data-testid="home-palestra-ultimo" className="font-black text-slate-900 text-right">
                    {palestraSummary.latest.tipoNome} ({formatIsoDateIt(palestraSummary.latest.data)})
                  </span>
                </div>
                <div className="flex justify-between items-baseline gap-2 p-2.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 font-bold">Allenamenti in {currentMonthLabel}</span>
                  <span data-testid="home-palestra-mese" className="font-black text-indigo-700">
                    {palestraSummary.monthCount}
                  </span>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* CARD 6: IMPOSTAZIONI (SOLO LINK, NESSUN NUMERO) */}
        <Card
          id="home-card-impostazioni"
          data-testid="home-card-impostazioni"
          className="border border-slate-100 shadow-lg rounded-[2rem] bg-white md:col-span-2"
        >
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-slate-100 text-slate-700">
                <SectionIcon section="impostazioni" variant={secIcons.impostazioni} size={20} />
              </div>
              <div>
                <p className="text-base font-black text-slate-900">Impostazioni</p>
                <p className="text-xs text-slate-500 font-medium">
                  Parametri dell'app, conti, backup JSON/CSV e preferenze.
                </p>
              </div>
            </div>
            <Button
              id="home-open-impostazioni"
              data-testid="home-open-impostazioni"
              type="button"
              variant="outline"
              onClick={() => onOpenTab("settings")}
              className="min-h-[44px] px-5 rounded-xl text-xs font-black shrink-0"
            >
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}