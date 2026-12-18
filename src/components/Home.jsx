import React, { useState, useEffect, useMemo, useRef } from "react";
import { userQuery, userConfigDoc } from "../utils/userScope";
import { db } from "../firebase/config";
import { onSnapshot } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowRight, Compass } from "lucide-react";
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
import { formatIsoDateIt } from "../utils/palestraUtils";
import { APP_SECTIONS, getSectionName } from "../utils/sectionsConfig";
import { SectionIcon } from "./BrandIcons";

const ITALIAN_MONTHS = {
  gennaio: 0, febbraio: 1, marzo: 2, aprile: 3, maggio: 4, giugno: 5,
  luglio: 6, agosto: 7, settembre: 8, ottobre: 9, novembre: 10, dicembre: 11,
};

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
    const m = s.match(new RegExp(`${mName}\s+(\d{4})`, "i"));
    if (m) return new Date(Number(m[1]), mIdx + 1, 0, 23, 59, 59);
  }
  return null;
}

function useCountUp(targetValue, enabled) {
  const [displayValue, setDisplayValue] = useState(targetValue);
  const prevRef = useRef(targetValue);

  useEffect(() => {
    const target = Number(targetValue || 0);
    if (!enabled || !Number.isFinite(target)) {
      setDisplayValue(target);
      prevRef.current = target;
      return;
    }

    const from = 0;
    const duration = 650;
    let rafId = null;
    const startTime = performance.now();

    const tick = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayValue(from + (target - from) * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplayValue(target);
        prevRef.current = target;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [targetValue, enabled]);

  return displayValue;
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

  const mapRef = useRef(null);
  const [parallaxOffset, setParallaxOffset] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(Boolean(mq.matches));
    update();
    if (mq.addEventListener) {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    return undefined;
  }, []);

  const animationsActive = brand?.animationsEnabled !== false && !prefersReducedMotion;

  useEffect(() => {
    if (!animationsActive) {
      setParallaxOffset(0);
      return;
    }
    let raf = null;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        const y = window.scrollY || 0;
        setParallaxOffset(Math.min(24, Math.max(-12, y * 0.14)));
        raf = null;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [animationsActive]);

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
        setRawBancaOreDoc(mergeBancaOreDocWithDefaults(snap.exists() ? snap.data() : null));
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
  const currentMonthLabel = oggi.toLocaleDateString("it-IT", {
    month: "long",
    year: "numeric",
  });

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

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const candidates = [];
    const scadenzeMap = ferieConfig?.scadenze || {};
    FERIE_CATEGORIES_META.forEach((cat) => {
      if (!cat.consuma || cat.isBancaOre) return;
      const res = calcResiduo(cat.id);
      if (res === null || res <= 0) return;
      const dt = resolveExpiryDate(scadenzeMap[cat.id]?.scadenza || cat.defaultScadenza, currentYear);
      if (dt && dt >= today) candidates.push({ label: cat.nome, date: dt });
    });

    (boState.lotti || []).forEach((lot) => {
      if (lot.residuoDopoPianificati > 0) {
        const dt = new Date(lot.anno + 1, 11, 31, 23, 59, 59);
        if (dt >= today) candidates.push({ label: `Banca ore lotto ${lot.anno}`, date: dt });
      }
    });

    candidates.sort((a, b) => a.date.getTime() - b.date.getTime());
    return {
      hasData: ferieGiorniResidue !== null || ferieOreResidue !== null || boState.saldoAttuale !== null,
      ferieGiorniResidue,
      ferieOreResidue,
      bancaOreSaldo: boState.saldoAttuale,
      nextExpiry: candidates[0] || null,
    };
  }, [ferieConfig, bancaOreDoc, ferieRecords, currentYear]);

  const ideeSummary = useMemo(() => {
    const activeIdeas = ideas.filter((i) => !["Fatta", "Scartata"].includes(i.stato));
    const latest3 = [...ideas]
      .sort((a, b) => toMillis(b.createdAt || b.updatedAt) - toMillis(a.createdAt || a.updatedAt))
      .slice(0, 3);
    return { total: ideas.length, activeCount: activeIdeas.length, latest3 };
  }, [ideas]);

  const viaggiSummary = useMemo(() => {
    const upcoming = plannedTrips.filter((t) => !["Fatto", "Annullato"].includes(t.stato));
    const sorted = [...upcoming].sort((a, b) =>
      String(a.meseTarget || "9999-99").localeCompare(String(b.meseTarget || "9999-99"))
    );
    return { count: upcoming.length, nextTrip: sorted[0] || null };
  }, [plannedTrips]);

  const palestraSummary = useMemo(() => {
    const sorted = [...workouts].sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
    const monthPrefix = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, "0")}`;
    const monthCount = workouts.filter((w) => String(w.data || "").startsWith(monthPrefix)).length;
    return { latest: sorted[0] || null, monthCount };
  }, [workouts, currentYear, currentMonthIdx]);

  const animatedSaldo = useCountUp(soldiSummary.saldoMese, animationsActive);
  const animatedFerieDays = useCountUp(ferieSummary.ferieGiorniResidue ?? 0, animationsActive);
  const animatedIdeeActive = useCountUp(ideeSummary.activeCount, animationsActive);
  const animatedPalestraMonth = useCountUp(palestraSummary.monthCount, animationsActive);

  const indexRows = [
    {
      num: "01",
      key: "viaggi",
      testId: "home-card-viaggi",
      btnId: "home-open-viaggi",
      tab: APP_SECTIONS.viaggi.defaultTab,
      title: getSectionName(brand, "viaggi"),
      metric: viaggiSummary.nextTrip ? viaggiSummary.nextTrip.nome : "Nessun viaggio",
      metricTestId: "home-viaggi-prossimo",
      sub: viaggiSummary.nextTrip
        ? `Periodo: ${viaggiSummary.nextTrip.quando || viaggiSummary.nextTrip.periodo || viaggiSummary.nextTrip.meseProiezione || "da definire"} • ${viaggiSummary.count} attivi`
        : "Apri per aggiungere il prossimo itinerario",
    },
    {
      num: "02",
      key: "ferie",
      testId: "home-card-ferie",
      btnId: "home-open-ferie",
      tab: APP_SECTIONS.ferie.defaultTab,
      title: getSectionName(brand, "ferie"),
      metric: ferieSummary.hasData
        ? `${ferieSummary.ferieGiorniResidue !== null ? `${Math.round(animatedFerieDays)} gg` : "da definire"} • ${formatOre(ferieSummary.bancaOreSaldo)}`
        : "Da configurare",
      metricTestId: "home-ferie-residue",
      sub: ferieSummary.nextExpiry
        ? `Scadenza: ${ferieSummary.nextExpiry.label} (${ferieSummary.nextExpiry.date.toLocaleDateString("it-IT")})`
        : "Registro assenze, dotazioni e lotti banca ore",
    },
    {
      num: "03",
      key: "soldi",
      testId: "home-card-soldi",
      btnId: "home-open-soldi",
      tab: APP_SECTIONS.soldi.defaultTab,
      title: getSectionName(brand, "soldi"),
      metric: soldiSummary.hasData
        ? formatCurrency(animatedSaldo, { showPlus: true })
        : "Nessun dato",
      metricTestId: "home-soldi-saldo",
      sub: `Budget ${budgetStatus.period?.label || currentMonthLabel}: ${formatCurrency(budgetStatus.spent)} / ${formatCurrency(budgetStatus.budget)}`,
    },
    {
      num: "04",
      key: "palestra",
      testId: "home-card-palestra",
      btnId: "home-open-palestra",
      tab: APP_SECTIONS.palestra.defaultTab,
      title: getSectionName(brand, "palestra"),
      metric: palestraSummary.latest
        ? `${Math.round(animatedPalestraMonth)} nel mese`
        : "Nessun dato",
      metricTestId: "home-palestra-mese",
      sub: palestraSummary.latest
        ? `Ultimo: ${palestraSummary.latest.tipoNome} (${formatIsoDateIt(palestraSummary.latest.data)})`
        : "Apri per registrare il primo allenamento",
    },
    {
      num: "05",
      key: "idee",
      testId: "home-card-idee",
      btnId: "home-open-idee",
      tab: APP_SECTIONS.idee.defaultTab,
      title: getSectionName(brand, "idee"),
      metric: ideeSummary.total > 0 ? `${Math.round(animatedIdeeActive)} attive` : "Vuota",
      metricTestId: "home-idee-attive",
      sub:
        ideeSummary.latest3.length > 0
          ? ideeSummary.latest3.map((i) => i.titolo).join(" • ")
          : "Appunti e proposte condivise",
    },
  ];

  const routeDestinationLabel = viaggiSummary.nextTrip
    ? `Rotta verso: ${viaggiSummary.nextTrip.nome}`
    : "Rotta verso il prossimo viaggio";

  return (
    <div
      id="hub-home-page"
      data-testid="hub-home-page"
      className="space-y-6 bc-paper-bg"
    >
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-1 border-b border-slate-200/70">
        <div>
          <p className="bc-font-mono text-xs uppercase tracking-widest" style={{ color: "var(--bc-route)" }}>
            Atlante personale notturno
          </p>
          <h1 className="bc-font-serif text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 mt-0.5">
            {brand?.appName || "Basecamp"}
          </h1>
        </div>
        <p className="bc-font-mono text-xs text-slate-500 capitalize">
          {currentMonthLabel}
        </p>
      </header>

      <section
        ref={mapRef}
        aria-label="Mappa topografica del prossimo viaggio"
        className="relative overflow-hidden rounded-[2rem] border border-slate-200 bg-slate-900 shadow-xl"
      >
        <div
          style={{ transform: `translate3d(0, ${parallaxOffset}px, 0)` }}
          className="transition-transform duration-150 ease-out"
        >
          <svg
            viewBox="0 0 800 220"
            className="w-full h-44 sm:h-52 block"
            role="img"
            aria-label="Curve di livello, freccia del nord e linea tratteggiata del percorso"
          >
            <path
              d="M-30 165 Q 140 80 310 135 T 640 95 T 840 130"
              fill="none"
              stroke="var(--bc-accent)"
              strokeOpacity="0.38"
              strokeWidth="1.4"
              className="bc-contour-path"
            />
            <path
              d="M-20 192 Q 190 118 360 162 T 700 124 T 850 155"
              fill="none"
              stroke="var(--bc-accent)"
              strokeOpacity="0.28"
              strokeWidth="1.2"
              className="bc-contour-path"
            />
            <path
              d="M40 70 Q 220 25 410 75 T 760 55"
              fill="none"
              stroke="var(--bc-accent)"
              strokeOpacity="0.24"
              strokeWidth="1.1"
              className="bc-contour-path"
            />
            <path
              d="M72 178 C 195 142, 265 88, 405 110 C 530 130, 600 72, 728 62"
              fill="none"
              stroke="var(--bc-route)"
              strokeWidth="2.6"
              strokeLinecap="round"
              className="bc-route-dash"
            />
            <circle cx="72" cy="178" r="5" fill="var(--bc-accent)" />
            <circle cx="728" cy="62" r="6" fill="var(--bc-route)" />
            <g transform="translate(744, 152)">
              <circle cx="0" cy="0" r="22" fill="var(--bc-surface)" stroke="var(--bc-border)" strokeWidth="1.2" />
              <g className="bc-compass-needle">
                <polygon points="0,-15 5,2 0,-2 -5,2" fill="var(--bc-route)" />
                <polygon points="0,15 5,-2 0,2 -5,-2" fill="var(--bc-text)" fillOpacity="0.65" />
              </g>
              <text
                x="0"
                y="-26"
                textAnchor="middle"
                fill="var(--bc-text)"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                N
              </text>
            </g>
          </svg>
        </div>

        <div className="px-5 py-3 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 bg-white/90">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
            <Compass size={15} style={{ color: "var(--bc-route)" }} />
            <span data-testid="home-route-label">{routeDestinationLabel}</span>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab(APP_SECTIONS.viaggi.defaultTab)}
            className="min-h-[44px] px-3 py-1 rounded-xl text-xs font-black inline-flex items-center gap-1.5 bc-tab-active"
          >
            Apri rotta <ArrowRight size={14} />
          </button>
        </div>
      </section>

      <section aria-label="Indice delle sezioni" className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="bc-font-mono text-xs uppercase tracking-widest text-slate-500">
            Indice dell&apos;atlante
          </h2>
          <Badge className="bc-font-mono border-none bg-slate-100 text-slate-800">
            5 sezioni
          </Badge>
        </div>

        <div className="flex flex-col gap-2.5">
          {indexRows.map((row) => (
            <Card
              key={row.key}
              id={row.testId}
              data-testid={row.testId}
              className="bc-atlas-row border border-slate-200 rounded-2xl bg-white shadow-sm overflow-hidden"
            >
              <CardContent className="p-0">
                <button
                  id={row.btnId}
                  data-testid={row.btnId}
                  type="button"
                  onClick={() => onOpenTab(row.tab)}
                  className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="bc-font-mono text-sm font-bold shrink-0"
                      style={{ color: "var(--bc-route)" }}
                    >
                      {row.num}
                    </span>
                    <span className="p-2 rounded-xl bg-slate-50 text-slate-900 shrink-0">
                      <SectionIcon
                        section={row.key}
                        variant={secIcons[row.key]}
                        size={17}
                        color="var(--bc-accent)"
                      />
                    </span>
                    <div className="min-w-0">
                      <p className="bc-font-serif text-lg sm:text-xl font-bold text-slate-900 leading-tight truncate">
                        {row.title}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {row.sub}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      data-testid={row.metricTestId}
                      className="bc-font-mono text-xs sm:text-sm font-bold text-slate-900 text-right"
                    >
                      {row.metric}
                    </span>
                    <ArrowRight size={16} className="text-slate-500 shrink-0" />
                  </div>
                </button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <Card
        id="home-card-impostazioni"
        data-testid="home-card-impostazioni"
        className="bc-atlas-row border border-slate-200 rounded-2xl bg-white shadow-sm"
      >
        <CardContent className="p-0">
          <button
            id="home-open-impostazioni"
            data-testid="home-open-impostazioni"
            type="button"
            onClick={() => onOpenTab(APP_SECTIONS.impostazioni.defaultTab)}
            className="w-full min-h-[56px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="p-2 rounded-xl bg-slate-50 text-slate-900 shrink-0">
                <SectionIcon
                  section="impostazioni"
                  variant={secIcons.impostazioni}
                  size={17}
                  color="var(--bc-accent)"
                />
              </span>
              <div className="min-w-0">
                <p className="bc-font-serif text-base sm:text-lg font-bold text-slate-900 truncate">
                  {getSectionName(brand, "impostazioni")}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  Colori, animazioni, parametri, conti e backup.
                </p>
              </div>
            </div>
            <ArrowRight size={16} className="text-slate-500 shrink-0" />
          </button>
        </CardContent>
      </Card>
    </div>
  );
}
