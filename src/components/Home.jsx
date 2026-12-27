import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc } from "../utils/userScope";
import { db } from "../firebase/config";
import { onSnapshot } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowRight, Home as HomeIcon } from "lucide-react";
import {
  formatCurrency,
  computeMonthlyBudgetStatus,
  getBudgetMonthForDate,
  getTransactionDate,
  getTransactionTipo,
  isInternalTransfer,
} from "../utils/financeUtils";
import { areDescriptionsSimilar } from "../utils/duplicateUtils";
import {
  buildFerieConfigFromAppParams,
  buildBancaOreDocFromAppParams,
} from "../utils/appParamsUtils";
import { FERIE_CATEGORIES_META, createInitialFerieConfig } from "../utils/ferieUtils";
import { computeBancaOreState, formatOre, mergeBancaOreDocWithDefaults } from "../utils/bancaOreUtils";
import { toMillis } from "../utils/ideeUtils";
import {
  DEFAULT_IDEE_STATUSES,
  normalizeIdeaStatuses,
  filterActiveIdeas,
} from "../utils/ideeStatusesUtils";
import { formatIsoDateIt } from "../utils/palestraUtils";
import { APP_SECTIONS, getSectionName } from "../utils/sectionsConfig";
import { SectionIcon } from "./BrandIcons";
import {
  DEFAULT_TRIP_STATUSES,
  normalizeTripStatuses,
  isTripShownInActiveList,
} from "../utils/tripStatusesUtils";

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
  const candidates = [sub.name, sub.matchText].map((s) => (s || "").trim()).filter(Boolean);
  if (candidates.length === 0) return false;
  for (const tx of monthExpenses) {
    const label = tx.label || "";
    for (const term of candidates) {
      if (areDescriptionsSimilar(term, label)) return true;
    }
  }
  return false;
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
  const [ideaStatuses, setIdeaStatuses] = useState(DEFAULT_IDEE_STATUSES);
  const [unifiedTrips, setUnifiedTrips] = useState([]);
  const [tripStatuses, setTripStatuses] = useState(DEFAULT_TRIP_STATUSES);
  const [workouts, setWorkouts] = useState([]);

  useEffect(() => {
    if (!user) return;
    const unsubSubs = onSnapshot(userQuery(db, "subscriptions", user.uid), (snap) =>
      setSubscriptions(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const unsubFerieCfg = onSnapshot(userConfigDoc(db, "ferie_config", user.uid), (snap) =>
      setRawFerieConfig(snap.exists() ? snap.data() : createInitialFerieConfig())
    );
    const unsubFerieRec = onSnapshot(userQuery(db, "ferie_registro", user.uid), (snap) =>
      setFerieRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const unsubBancaOre = onSnapshot(userConfigDoc(db, "ferie_banca_ore", user.uid), (snap) =>
      setRawBancaOreDoc(mergeBancaOreDocWithDefaults(snap.exists() ? snap.data() : null))
    );
    const unsubIdeas = onSnapshot(userQuery(db, "idee", user.uid), (snap) =>
      setIdeas(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const unsubIdeaStatuses = onSnapshot(
      userConfigDoc(db, "settings", user.uid, "idee_statuses"),
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data()?.items)) {
          setIdeaStatuses(normalizeIdeaStatuses(snap.data().items));
        }
      }
    );
    const unsubTrips = onSnapshot(userQuery(db, "trips_unified", user.uid), (snap) =>
      setUnifiedTrips(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const unsubStatuses = onSnapshot(userConfigDoc(db, "settings", user.uid, "trip_statuses"), (snap) => {
      if (snap.exists() && Array.isArray(snap.data()?.items)) {
        setTripStatuses(normalizeTripStatuses(snap.data().items));
      }
    });
    const unsubWorkouts = onSnapshot(userQuery(db, "palestra_allenamenti", user.uid), (snap) =>
      setWorkouts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => {
      unsubSubs();
      unsubFerieCfg();
      unsubFerieRec();
      unsubBancaOre();
      unsubIdeas();
      unsubIdeaStatuses();
      unsubTrips();
      unsubStatuses();
      unsubWorkouts();
    };
  }, [user]);

  const oggi = new Date();
  const currentYear = oggi.getFullYear();
  const currentMonthIdx = oggi.getMonth();
  const currentMonthLabel = oggi.toLocaleDateString("it-IT", { month: "long", year: "numeric" });

  const activeBudgetPeriod = useMemo(
    () => getBudgetMonthForDate(oggi, transactions, appParams),
    [transactions, appParams]
  );
  const budgetStatus = useMemo(
    () =>
      computeMonthlyBudgetStatus(
        transactions,
        settings,
        appParams,
        activeBudgetPeriod.year,
        activeBudgetPeriod.monthIdx
      ),
    [transactions, settings, appParams, activeBudgetPeriod]
  );

  const soldiSummary = useMemo(() => {
    const monthTxs = transactions.filter((t) => {
      if (isInternalTransfer(t)) return false;
      const d = getTransactionDate(t);
      return d.getFullYear() === currentYear && d.getMonth() === currentMonthIdx;
    });
    const monthExpenses = monthTxs.filter((t) => getTransactionTipo(t) === "uscita");
    const pendingSubs = subscriptions
      .filter((s) => isSubscriptionActiveInMonth(s, currentYear, currentMonthIdx))
      .filter((s) => !isSubscriptionChargedInMonth(s, monthExpenses))
      .sort((a, b) => (Number(a.dayOfMonth) || 99) - (Number(b.dayOfMonth) || 99));
    return {
      hasData: monthTxs.length > 0 || subscriptions.length > 0,
      saldoMese: budgetStatus.monthNetBalance,
      nextRenewal: pendingSubs[0] || null,
    };
  }, [transactions, subscriptions, budgetStatus, currentYear, currentMonthIdx]);

  const ferieConfig = useMemo(() => buildFerieConfigFromAppParams(rawFerieConfig, appParams), [rawFerieConfig, appParams]);
  const bancaOreDoc = useMemo(() => buildBancaOreDocFromAppParams(rawBancaOreDoc, appParams), [rawBancaOreDoc, appParams]);

  const ferieSummary = useMemo(() => {
    const yearStr = String(currentYear);
    const yearDot = ferieConfig?.anni?.[yearStr]?.dotazioni || {};
    const yearRecs = ferieRecords.filter((r) => String(r.data || "").startsWith(yearStr));
    const calcResiduo = (catId) => {
      const rawDot = yearDot[catId]?.valore;
      if (rawDot === "" || rawDot === null || rawDot === undefined || !Number.isFinite(Number(rawDot))) return null;
      const usedAndPlanned = yearRecs
        .filter((r) => r.categoria === catId && (r.stato === "Fatto" || r.stato === "Pianificato"))
        .reduce((s, r) => s + (Number(r.quantita) || 0), 0);
      return Math.round((Number(rawDot) - usedAndPlanned + Number.EPSILON) * 100) / 100;
    };
    const boState = computeBancaOreState(bancaOreDoc, ferieRecords);
    return {
      hasData: calcResiduo("ferie_giorni") !== null || boState.saldoAttuale !== null,
      ferieGiorniResidue: calcResiduo("ferie_giorni"),
      ferieOreResidue: calcResiduo("ferie_ore"),
      bancaOreSaldo: boState.saldoAttuale,
    };
  }, [ferieConfig, bancaOreDoc, ferieRecords, currentYear]);

  // Passo 16: filtra e ordina esclusivamente tra le idee NON archiviate (in base alla proprietà isArchive dello stato)
  const ideeSummary = useMemo(() => {
    const activeIdeas = filterActiveIdeas(ideas, ideaStatuses);
    const latestActive = [...activeIdeas]
      .sort((a, b) => toMillis(b.createdAt || b.updatedAt) - toMillis(a.createdAt || a.updatedAt))
      .slice(0, 3);
    return {
      total: ideas.length,
      activeCount: activeIdeas.length,
      latestActive,
    };
  }, [ideas, ideaStatuses]);

  const viaggiSummary = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const activeTrips = unifiedTrips.filter((t) => isTripShownInActiveList(t, tripStatuses));
    const getTripDateKey = (t) => {
      const start = String(t?.dataInizio || "").trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(start)) return start;
      const month = String(t?.meseProiezione || "").trim();
      if (/^\d{4}-\d{2}$/.test(month)) return `${month}-01`;
      return "";
    };
    const futureActive = activeTrips
      .map((t) => ({ trip: t, dateKey: getTripDateKey(t) }))
      .filter(({ dateKey }) => dateKey && dateKey >= todayIso)
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    return {
      count: activeTrips.length,
      nextTrip: futureActive[0]?.trip || null,
    };
  }, [unifiedTrips, tripStatuses]);

  const palestraSummary = useMemo(() => {
    const sorted = [...workouts].sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
    const monthPrefix = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, "0")}`;
    return {
      latest: sorted[0] || null,
      monthCount: workouts.filter((w) => String(w.data || "").startsWith(monthPrefix)).length,
    };
  }, [workouts, currentYear, currentMonthIdx]);

  return (
    <div id="hub-home-page" className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 flex items-center gap-2.5">
          <HomeIcon className="text-blue-600" size={26} /> Home
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 font-medium">
          Panoramica rapida dell'hub ({currentMonthLabel}).
        </p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border border-slate-100 shadow-lg rounded-[2rem] bg-white">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <SectionIcon section="soldi" variant={secIcons.soldi} size={18} />
              {getSectionName(brand, "soldi")}
            </CardTitle>
            <Button variant="outline" onClick={() => onOpenTab(APP_SECTIONS.soldi.defaultTab)} className="rounded-xl text-xs font-black">
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between p-2.5 rounded-xl bg-slate-50">
              <span className="text-slate-500 font-bold">Saldo {currentMonthLabel}</span>
              <span className="font-black">{formatCurrency(soldiSummary.saldoMese, { showPlus: true })}</span>
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-slate-50">
              <span className="text-slate-500 font-bold">Prossimo rinnovo</span>
              <span className="font-bold">{soldiSummary.nextRenewal ? soldiSummary.nextRenewal.name : "Tutti addebitati"}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-slate-100 shadow-lg rounded-[2rem] bg-white">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <SectionIcon section="ferie" variant={secIcons.ferie} size={18} />
              {getSectionName(brand, "ferie")}
            </CardTitle>
            <Button variant="outline" onClick={() => onOpenTab(APP_SECTIONS.ferie.defaultTab)} className="rounded-xl text-xs font-black">
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between p-2.5 rounded-xl bg-slate-50">
              <span className="text-slate-500 font-bold">Ferie residue</span>
              <span className="font-black">{ferieSummary.ferieGiorniResidue ?? "—"} gg</span>
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-slate-50">
              <span className="text-slate-500 font-bold">Banca ore</span>
              <span className="font-black">{formatOre(ferieSummary.bancaOreSaldo)}</span>
            </div>
          </CardContent>
        </Card>

        <Card id="home-card-idee" data-testid="home-card-idee" className="border border-slate-100 shadow-lg rounded-[2rem] bg-white">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <SectionIcon section="idee" variant={secIcons.idee} size={18} />
              {getSectionName(brand, "idee")}
            </CardTitle>
            <Button variant="outline" onClick={() => onOpenTab(APP_SECTIONS.idee.defaultTab)} className="rounded-xl text-xs font-black">
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50">
              <span className="text-slate-500 font-bold">Idee attive</span>
              <Badge data-testid="home-idee-attive" className="bg-slate-900 text-white">
                {ideeSummary.activeCount}
              </Badge>
            </div>
            {ideeSummary.activeCount > 0 && ideeSummary.latestActive.length > 0 && (
              <div className="p-2.5 rounded-xl bg-slate-50 space-y-1">
                <p className="text-xs font-black uppercase text-slate-400">
                  Ultime aggiunte
                </p>
                <ul data-testid="home-idee-ultime" className="space-y-1">
                  {ideeSummary.latestActive.map((idea) => (
                    <li key={idea.id} className="font-bold text-slate-800 truncate">
                      • {idea.titolo}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border border-slate-100 shadow-lg rounded-[2rem] bg-white">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <SectionIcon section="viaggi" variant={secIcons.viaggi} size={18} />
              {getSectionName(brand, "viaggi")}
            </CardTitle>
            <Button variant="outline" onClick={() => onOpenTab(APP_SECTIONS.viaggi.defaultTab)} className="rounded-xl text-xs font-black">
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50">
              <p className="font-black text-slate-900">
                {viaggiSummary.nextTrip ? viaggiSummary.nextTrip.nome : "Nessun viaggio attivo"}
              </p>
              <p className="text-slate-500">{viaggiSummary.count} viaggi attivi</p>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-slate-100 shadow-lg rounded-[2rem] bg-white md:col-span-2">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <SectionIcon section="palestra" variant={secIcons.palestra} size={18} />
              {getSectionName(brand, "palestra")}
            </CardTitle>
            <Button variant="outline" onClick={() => onOpenTab(APP_SECTIONS.palestra.defaultTab)} className="rounded-xl text-xs font-black">
              Apri <ArrowRight size={14} className="ml-1.5" />
            </Button>
          </CardHeader>
          <CardContent className="text-xs">
            <p className="font-bold text-slate-700">
              {palestraSummary.latest
                ? `${palestraSummary.latest.tipoNome} (${formatIsoDateIt(palestraSummary.latest.data)}) • ${palestraSummary.monthCount} nel mese`
                : "Nessun allenamento registrato"}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

