import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc } from "../utils/userScope";
import { db } from "../firebase/config";
import { onSnapshot } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowUpRight } from "lucide-react";
import AtlasTopographicPlate from "./AtlasTopographicPlate";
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
import { createInitialFerieConfig } from "../utils/ferieUtils";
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
  const [loadingHome, setLoadingHome] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoadingHome(false);
      return;
    }
    let settled = 0;
    const markSettled = () => {
      settled++;
      if (settled >= 2) setLoadingHome(false);
    };
    const unsubSubs = onSnapshot(userQuery(db, "subscriptions", user.uid), (snap) => {
      setSubscriptions(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      markSettled();
    });
    const unsubFerieCfg = onSnapshot(userConfigDoc(db, "ferie_config", user.uid), (snap) =>
      setRawFerieConfig(snap.exists() ? snap.data() : createInitialFerieConfig())
    );
    const unsubFerieRec = onSnapshot(userQuery(db, "ferie_registro", user.uid), (snap) =>
      setFerieRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const unsubBancaOre = onSnapshot(userConfigDoc(db, "ferie_banca_ore", user.uid), (snap) =>
      setRawBancaOreDoc(mergeBancaOreDocWithDefaults(snap.exists() ? snap.data() : null))
    );
    const unsubIdeas = onSnapshot(userQuery(db, "idee", user.uid), (snap) => {
      setIdeas(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      markSettled();
    });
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

  const indexEntries = [
    {
      num: "01",
      key: "soldi",
      tabId: APP_SECTIONS.soldi.defaultTab,
      title: getSectionName(brand, "soldi"),
      metric: formatCurrency(soldiSummary.saldoMese, { showPlus: true }),
      context: soldiSummary.nextRenewal ? `Rinnovo: ${soldiSummary.nextRenewal.name}` : "Tutti addebitati",
    },
    {
      num: "02",
      key: "ferie",
      tabId: APP_SECTIONS.ferie.defaultTab,
      title: getSectionName(brand, "ferie"),
      metric: `${ferieSummary.ferieGiorniResidue ?? "—"} gg · ${formatOre(ferieSummary.bancaOreSaldo)}`,
      context: "Residui & banca ore",
    },
    {
      num: "03",
      key: "idee",
      tabId: APP_SECTIONS.idee.defaultTab,
      title: getSectionName(brand, "idee"),
      metric: `${ideeSummary.activeCount} attive`,
      context: ideeSummary.latestActive[0]?.titolo || "Nessuna idea attiva",
    },
    {
      num: "04",
      key: "viaggi",
      tabId: APP_SECTIONS.viaggi.defaultTab,
      title: getSectionName(brand, "viaggi"),
      metric: viaggiSummary.nextTrip ? viaggiSummary.nextTrip.nome : "Nessun viaggio attivo",
      context: `${viaggiSummary.count} attivi`,
    },
    {
      num: "05",
      key: "palestra",
      tabId: APP_SECTIONS.palestra.defaultTab,
      title: getSectionName(brand, "palestra"),
      metric: `${palestraSummary.monthCount} nel mese`,
      context: palestraSummary.latest ? formatIsoDateIt(palestraSummary.latest.data) : "Nessuna sessione",
    },
    {
      num: "06",
      key: "impostazioni",
      tabId: APP_SECTIONS.impostazioni.defaultTab,
      title: getSectionName(brand, "impostazioni"),
      metric: brand?.appName || "Basecamp",
      context: "Brand & parametri",
    },
  ];

  return (
    <div id="hub-home-page" className="space-y-6 bc-section-enter">
      <header className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--bc-rule)]">
        <div className="space-y-0.5 min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--bc-terracotta)]">
            Atlante personale
          </p>
          <h1 className="bc-font-serif text-2xl sm:text-3xl font-semibold text-[var(--bc-cream-text)]">
            {brand?.appName || "Basecamp"}
          </h1>
        </div>
        <span className="bc-tabular text-xs sm:text-sm text-[var(--bc-sepia-muted)] capitalize">
          {oggi.toLocaleDateString("it-IT", { day: "2-digit", month: "long", year: "numeric" })} · {currentMonthLabel}
        </span>
      </header>

      {loadingHome ? (
        <div className="bc-atlas-plate p-8 text-center text-sm text-[var(--bc-sepia-muted)]">
          Caricamento atlante...
        </div>
      ) : (
        <>
          {/* Mobile: indice prima, poi tavola. Desktop (1024px+): tavola e indice affiancati */}
          <div className="bc-atlas-grid bc-atlas-grid-desktop">
            <AtlasTopographicPlate
              nextTrip={viaggiSummary.nextTrip}
              saldoLabel={currentMonthLabel}
              saldoValue={soldiSummary.saldoMese}
              onOpenTrips={() => onOpenTab(APP_SECTIONS.viaggi.defaultTab)}
            />

            <nav aria-label="Indice delle sezioni" className="order-1 lg:order-2">
              {indexEntries.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => onOpenTab(row.tabId)}
                  className="bc-atlas-index-row bc-focus-ring w-full text-left"
                >
                  <span className="flex items-baseline gap-3 min-w-0">
                    <span className="bc-tabular text-xs text-[var(--bc-terracotta)] shrink-0">
                      {row.num}
                    </span>
                    <span className="bc-font-serif text-lg font-semibold text-[var(--bc-cream-text)] truncate">
                      {row.title}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0 text-right">
                    <span className="bc-tabular text-xs sm:text-sm font-bold text-[var(--bc-cream-text)] break-words">
                      {row.metric}
                    </span>
                    <ArrowUpRight size={14} className="text-[var(--bc-sepia-muted)]" />
                  </span>
                </button>
              ))}
            </nav>
          </div>

          {/* Card di riepilogo sotto */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Card id="home-card-idee" data-testid="home-card-idee" onClick={() => onOpenTab(APP_SECTIONS.soldi.defaultTab)} className="cursor-pointer border border-[var(--bc-rule)] rounded-2xl">
              <CardContent className="p-5 space-y-1">
                <div className="flex items-center justify-between text-xs text-[var(--bc-sepia-muted)]">
                  <span className="flex items-center gap-1.5"><SectionIcon section="soldi" variant={secIcons.soldi} size={15} /> {getSectionName(brand, "soldi")}</span>
                  <span>Apri</span>
                </div>
                <p className="bc-tabular text-2xl sm:text-3xl font-black text-[var(--bc-cream-text)]">
                  {formatCurrency(soldiSummary.saldoMese, { showPlus: true })}
                </p>
                <p className="text-xs text-[var(--bc-sepia-muted)]">
                  {soldiSummary.nextRenewal ? `Prossimo rinnovo: ${soldiSummary.nextRenewal.name}` : "Tutti addebitati"}
                </p>
              </CardContent>
            </Card>

            <Card onClick={() => onOpenTab(APP_SECTIONS.ferie.defaultTab)} className="cursor-pointer border border-[var(--bc-rule)] rounded-2xl">
              <CardContent className="p-5 space-y-1">
                <div className="flex items-center justify-between text-xs text-[var(--bc-sepia-muted)]">
                  <span className="flex items-center gap-1.5"><SectionIcon section="ferie" variant={secIcons.ferie} size={15} /> {getSectionName(brand, "ferie")}</span>
                  <span>Apri</span>
                </div>
                <p className="bc-tabular text-2xl sm:text-3xl font-black text-[var(--bc-cream-text)]">
                  {ferieSummary.ferieGiorniResidue ?? "—"} gg
                </p>
                <p className="bc-tabular text-xs text-[var(--bc-sepia-muted)]">
                  Banca ore {formatOre(ferieSummary.bancaOreSaldo)}
                </p>
              </CardContent>
            </Card>

            <Card onClick={() => onOpenTab(APP_SECTIONS.idee.defaultTab)} className="cursor-pointer border border-[var(--bc-rule)] rounded-2xl">
              <CardContent className="p-5 space-y-1">
                <div className="flex items-center justify-between text-xs text-[var(--bc-sepia-muted)]">
                  <span className="flex items-center gap-1.5"><SectionIcon section="idee" variant={secIcons.idee} size={15} /> {getSectionName(brand, "idee")}</span>
                  <Badge data-testid="home-idee-attive">{ideeSummary.activeCount}</Badge>
                </div>
                <p className="bc-tabular text-2xl sm:text-3xl font-black text-[var(--bc-cream-text)]">
                  {ideeSummary.activeCount} attive
                </p>
                <p className="text-xs text-[var(--bc-sepia-muted)] truncate">
                  {ideeSummary.latestActive[0]?.titolo || "Nessuna idea attiva"}
                </p>
              </CardContent>
            </Card>

            <Card onClick={() => onOpenTab(APP_SECTIONS.viaggi.defaultTab)} className="cursor-pointer border border-[var(--bc-rule)] rounded-2xl">
              <CardContent className="p-5 space-y-1">
                <div className="flex items-center justify-between text-xs text-[var(--bc-sepia-muted)]">
                  <span className="flex items-center gap-1.5"><SectionIcon section="viaggi" variant={secIcons.viaggi} size={15} /> {getSectionName(brand, "viaggi")}</span>
                  <span>Apri</span>
                </div>
                <p className="bc-font-serif text-xl sm:text-2xl font-semibold text-[var(--bc-cream-text)]">
                  {viaggiSummary.nextTrip ? viaggiSummary.nextTrip.nome : "Nessun viaggio attivo"}
                </p>
                <p className="text-xs text-[var(--bc-sepia-muted)]">{viaggiSummary.count} viaggi attivi</p>
              </CardContent>
            </Card>

            <Card onClick={() => onOpenTab(APP_SECTIONS.palestra.defaultTab)} className="cursor-pointer border border-[var(--bc-rule)] rounded-2xl sm:col-span-2">
              <CardContent className="p-5 space-y-1">
                <div className="flex items-center justify-between text-xs text-[var(--bc-sepia-muted)]">
                  <span className="flex items-center gap-1.5"><SectionIcon section="palestra" variant={secIcons.palestra} size={15} /> {getSectionName(brand, "palestra")}</span>
                  <span>Apri</span>
                </div>
                <p className="bc-tabular text-2xl sm:text-3xl font-black text-[var(--bc-cream-text)]">
                  {palestraSummary.monthCount} nel mese
                </p>
                <p className="text-xs text-[var(--bc-sepia-muted)]">
                  {palestraSummary.latest
                    ? `${palestraSummary.latest.tipoNome} (${formatIsoDateIt(palestraSummary.latest.data)})`
                    : "Nessun allenamento registrato"}
                </p>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

