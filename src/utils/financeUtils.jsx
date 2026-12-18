import { getBudgetLiberoForMonth, getCurrentMonthKey } from "./appParamsUtils";

export const DEFAULT_ACCOUNTS = ["BBVA", "Revolut", "Contanti", "Altro"];

/**
 * Unica funzione di formattazione valuta in tutta l'app:
 * stile italiano, simbolo euro, punto migliaia, virgola decimale,
 * segno meno davanti al simbolo (es. "-€62,63", mai "€-62.63").
 */
export function formatCurrency(val, { showPlus = false, fallback = "da definire" } = {}) {
  if (val === null || val === undefined || val === "" || Number.isNaN(Number(val))) {
    return fallback;
  }
  const num = Math.round((Number(val) + Number.EPSILON) * 100) / 100;
  const absFormatted = Math.abs(num).toLocaleString("it-IT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (num < 0) return `-€${absFormatted}`;
  if (num > 0 && showPlus) return `+€${absFormatted}`;
  return `€${absFormatted}`;
}

/**
 * Legge il budget mensile dalle Impostazioni (`appParams`, rispettando la decorrenza
 * del mese richiesto) oppure da `settings.monthlyBudget`.
 * Se non definito, restituisce `null` (le viste mostrano "da definire" senza inventare cifre).
 */
export function getMonthlyBudget(settings, appParams = null, monthKey = getCurrentMonthKey()) {
  if (appParams) {
    const { effettivo } = getBudgetLiberoForMonth(appParams, monthKey);
    if (effettivo !== null && Number.isFinite(effettivo)) return effettivo;
    return null;
  }
  const val = Number(settings?.monthlyBudget);
  return Number.isFinite(val) && val > 0 ? val : null;
}

export function getAccountsList(settings) {
  if (Array.isArray(settings?.accounts) && settings.accounts.length > 0) {
    return settings.accounts;
  }
  return DEFAULT_ACCOUNTS;
}

export function getTransactionDate(t) {
  if (!t?.date) return new Date(0);
  if (typeof t.date.seconds === "number") {
    return new Date(t.date.seconds * 1000);
  }
  if (t.date instanceof Date) return t.date;
  return new Date(t.date);
}

export function getTransactionTipo(t) {
  if (t?.tipo) return t.tipo;
  const cat = (t?.category || "").toLowerCase();
  if (cat === "risparmio" || cat === "trasferimento") return "trasferimento";
  if (t?.type === "income") {
    if (cat === "rimborso") return "rimborso";
    return "entrata";
  }
  return "uscita";
}

/**
 * Flag opzionale "Extra budget":
 * spesa non ricorrente e decisa prima (viaggi, regali, acquisti grossi come scarponi o elettronica).
 * Non conta nella metrica del budget mensile di spese di vita, ma conta nel totale speso del mese.
 */
export function isExtraBudget(t) {
  return Boolean(t?.extra_budget);
}

export function getContaNelBudget(t) {
  const tipo = getTransactionTipo(t);
  if (tipo !== "uscita") return false;
  if (isExtraBudget(t)) return false;
  if (typeof t?.conta_nel_budget === "boolean") return t.conta_nel_budget;
  if (t?.vacationId) return false;
  return true;
}

export function isInternalTransfer(t) {
  return getTransactionTipo(t) === "trasferimento";
}

export function countsInBudget(t) {
  return getTransactionTipo(t) === "uscita" && !isExtraBudget(t) && getContaNelBudget(t);
}

export function countsAsExtraBudget(t) {
  return getTransactionTipo(t) === "uscita" && isExtraBudget(t);
}

export function tipoToLegacyType(tipo) {
  return tipo === "entrata" || tipo === "rimborso" ? "income" : "expense";
}

export function getLinkedRefundsMap(transactions = []) {
  const map = new Map();
  transactions.forEach((t) => {
    if (getTransactionTipo(t) === "rimborso" && t.rimborsa_movimento) {
      const prev = map.get(t.rimborsa_movimento) || 0;
      map.set(t.rimborsa_movimento, prev + Number(t.amount || 0));
    }
  });
  return map;
}

export function getNetExpenseAmount(t, refundsMap) {
  const gross = Number(t?.amount || 0);
  const refunded = refundsMap?.get(t?.id) || 0;
  return Math.max(0, gross - refunded);
}

function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

/**
 * Unica fonte di verità condivisa (Dashboard, Budget, Check-in, Home, Stato, Parità, Analisi)
 * per calcolare le spese di vita mensili al NETTO di tutti i rimborsi (sia collegati a una
 * specifica spesa sia rimborsi generici del mese non collegati), il totale extra budget,
 * il totale uscite nette del mese, le entrate reali e il bilancio netto del mese.
 */

function toIsoLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseIsoLocal(iso, endOfDay = false) {
  const [y, m, d] = String(iso).split("-").map(Number);
  if (endOfDay) return new Date(y, m - 1, d, 23, 59, 59, 999);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function formatDayMonth(d) {
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function addDaysDate(d, deltaDays, endOfDay = false) {
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + deltaDays,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 999 : 0
  );
}

/**
 * Data attesa di accredito stipendio per un mese calendario (year, monthIdx):
 * ultimo giorno del mese, oppure giovedì precedente se cade di sabato o domenica.
 * Se configurata manualmente in appParams.stipendio.dateAccredito["YYYY-MM"], usa quella.
 */
export function getExpectedPaydayIso(year, monthIdx, appParams = null) {
  const monthKey = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
  const configured = appParams?.stipendio?.dateAccredito?.[monthKey];
  if (configured && /^\d{4}-\d{2}-\d{2}$/.test(String(configured).trim())) {
    return String(configured).trim();
  }
  const lastDay = new Date(year, monthIdx + 1, 0, 12, 0, 0);
  const dow = lastDay.getDay(); // 0 = Dom, 6 = Sab
  if (dow === 6) {
    lastDay.setDate(lastDay.getDate() - 2); // Sabato -> Giovedì
  } else if (dow === 0) {
    lastDay.setDate(lastDay.getDate() - 3); // Domenica -> Giovedì
  }
  return toIsoLocal(lastDay);
}

/**
 * Restituisce tutti gli accrediti effettivi di stipendio ordinati per data crescente.
 * Legge i movimenti di entrata con categoria/causale "stipendio" (escluse 13esima/14esima).
 */
export function getActualSalaryCredits(transactions = []) {
  const credits = [];
  (transactions || []).forEach((t) => {
    if (getTransactionTipo(t) !== "entrata") return;
    const d = getTransactionDate(t);
    if (Number.isNaN(d.getTime()) || d.getTime() === 0) return;
    const cat = String(t.category || "").toLowerCase().trim();
    const lbl = String(t.label || "").toLowerCase().trim();
    if (
      lbl.includes("13esima") ||
      lbl.includes("14esima") ||
      lbl.includes("tredicesima") ||
      lbl.includes("quattordicesima")
    ) {
      return;
    }
    if (cat === "stipendio" || lbl.includes("stipendio")) {
      const cleanDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
      credits.push({
        id: t.id,
        date: cleanDate,
        iso: toIsoLocal(cleanDate),
        amount: Number(t.amount || 0),
        label: t.label || "Stipendio",
      });
    }
  });
  credits.sort((a, b) => a.date.getTime() - b.date.getTime());
  return credits;
}

function findSalaryCreditForMonth(year, monthIdx, credits = [], appParams = null) {
  const expectedIso = getExpectedPaydayIso(year, monthIdx, appParams);
  const expectedDate = parseIsoLocal(expectedIso, false);

  const windowStart = addDaysDate(expectedDate, -10, false).getTime();
  const windowEnd = addDaysDate(expectedDate, 15, true).getTime();

  const candidates = credits.filter((c) => {
    const ms = c.date.getTime();
    return ms >= windowStart && ms <= windowEnd;
  });

  if (candidates.length > 0) {
    candidates.sort(
      (a, b) =>
        Math.abs(a.date.getTime() - expectedDate.getTime()) -
        Math.abs(b.date.getTime() - expectedDate.getTime())
    );
    return candidates[0];
  }

  const sameMonth = credits.filter(
    (c) => c.date.getFullYear() === year && c.date.getMonth() === monthIdx
  );
  return sameMonth.length > 0 ? sameMonth[sameMonth.length - 1] : null;
}

function capitalizeFirst(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

/**
 * Unica funzione condivisa dei periodi Basecamp:
 * - Parte dal giorno di accredito dello stipendio del mese precedente (effettivo se registrato, altrimenti attesa).
 * - Finisce il giorno prima del successivo accredito (effettivo se registrato, altrimenti attesa).
 * - Il periodo si chiama COL MESE IN CUI FINISCE (es. 29/10-29/11 = "Novembre 2026", 30/11-30/12 = "Dicembre 2026").
 */
export function getSalaryPeriodByEndMonth(year, monthIdx, transactions = [], appParams = null) {
  const credits = getActualSalaryCredits(transactions);
  const prevMonth = new Date(year, monthIdx - 1, 1);

  const prevExpectedIso = getExpectedPaydayIso(
    prevMonth.getFullYear(),
    prevMonth.getMonth(),
    appParams
  );
  const currExpectedIso = getExpectedPaydayIso(year, monthIdx, appParams);

  const prevCredit = findSalaryCreditForMonth(
    prevMonth.getFullYear(),
    prevMonth.getMonth(),
    credits,
    appParams
  );
  const currCredit = findSalaryCreditForMonth(year, monthIdx, credits, appParams);

  const startDate = prevCredit
    ? new Date(
        prevCredit.date.getFullYear(),
        prevCredit.date.getMonth(),
        prevCredit.date.getDate(),
        0,
        0,
        0,
        0
      )
    : parseIsoLocal(prevExpectedIso, false);
  const startIsActual = Boolean(prevCredit);

  const endPaydayDate = currCredit
    ? new Date(
        currCredit.date.getFullYear(),
        currCredit.date.getMonth(),
        currCredit.date.getDate(),
        12,
        0,
        0
      )
    : parseIsoLocal(currExpectedIso, false);

  const endDate = addDaysDate(endPaydayDate, -1, true);
  const endIsExpected = !currCredit;
  const endStatusText = endIsExpected ? "attesa" : "effettiva";

  const startIso = toIsoLocal(startDate);
  const endIso = toIsoLocal(endDate);
  const totalDays = Math.max(
    1,
    Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
  );
  const shortRange = `${formatDayMonth(startDate)} - ${formatDayMonth(endDate)}`;

  const monthName = capitalizeFirst(
    new Date(year, monthIdx, 1).toLocaleDateString("it-IT", { month: "long" })
  );
  const name = `${monthName} ${year}`;

  return {
    monthKey: `${year}-${String(monthIdx + 1).padStart(2, "0")}`,
    year,
    monthIdx,
    name,
    startDate,
    endDate,
    startIso,
    endIso,
    startIsActual,
    endIsExpected,
    endStatusText,
    expectedPaydayIso: currExpectedIso,
    totalDays,
    shortRange,
    label: `${name}, ${shortRange}`,
    labelWithStatus: `${name}, ${shortRange} (fine ${endStatusText})`,
  };
}

export function getSalaryBudgetPeriod(year, monthIdx, transactions = [], appParams = null) {
  return getSalaryPeriodByEndMonth(year, monthIdx, transactions, appParams);
}

export function getSalaryPeriodForDate(targetDate = new Date(), transactions = [], appParams = null) {
  const d = targetDate instanceof Date ? targetDate : parseIsoLocal(String(targetDate), false);
  const t = d.getTime();
  const baseYear = d.getFullYear();
  const baseMonth = d.getMonth();

  for (const offset of [0, 1, -1]) {
    const cand = new Date(baseYear, baseMonth + offset, 1);
    const period = getSalaryPeriodByEndMonth(
      cand.getFullYear(),
      cand.getMonth(),
      transactions,
      appParams
    );
    if (t >= period.startDate.getTime() && t <= period.endDate.getTime()) {
      return period;
    }
  }

  return getSalaryPeriodByEndMonth(baseYear, baseMonth, transactions, appParams);
}

export function getBudgetMonthForDate(targetDate = new Date(), transactions = [], appParams = null) {
  return getSalaryPeriodForDate(targetDate, transactions, appParams);
}

export function getCurrentSalaryPeriod(transactions = [], appParams = null, nowDate = new Date()) {
  return getSalaryPeriodForDate(nowDate, transactions, appParams);
}

export function computeMonthlyBudgetStatus(
  transactions = [],
  settings = null,
  appParams = null,
  year = new Date().getFullYear(),
  monthIdx = new Date().getMonth(),
  { useSalaryPeriod = true } = {}
) {
  const monthKey = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
  const budget = getMonthlyBudget(settings, appParams, monthKey);
  const refundsMap = getLinkedRefundsMap(transactions);
  const period = getSalaryBudgetPeriod(year, monthIdx, transactions, appParams);

  const monthRealTxs = transactions.filter((t) => {
    if (isInternalTransfer(t)) return false;
    const d = getTransactionDate(t);
    if (useSalaryPeriod) {
      const ms = d.getTime();
      return ms >= period.startDate.getTime() && ms <= period.endDate.getTime();
    }
    return d.getFullYear() === year && d.getMonth() === monthIdx;
  });

  const monthExps = monthRealTxs.filter((t) => getTransactionTipo(t) === "uscita");
  const monthIncsPure = monthRealTxs.filter((t) => getTransactionTipo(t) === "entrata");

  // Rimborsi del mese NON collegati a una specifica uscita (quelli collegati sono già in refundsMap)
  const monthUnlinkedRefunds = monthRealTxs.filter(
    (t) => getTransactionTipo(t) === "rimborso" && !t.rimborsa_movimento
  );

  // Rimborsi generici che abbattono le spese di vita nel budget (esclusi viaggi ed extra_budget)
  const unlinkedBudgetRefundTxs = monthUnlinkedRefunds.filter(
    (t) => !t.vacationId && !isExtraBudget(t)
  );
  const unlinkedExtraRefundTxs = monthUnlinkedRefunds.filter((t) => isExtraBudget(t));

  const budgetTxs = monthExps.filter((t) => !t.vacationId && countsInBudget(t));
  const extraTxs = monthExps.filter((t) => countsAsExtraBudget(t));

  const grossBudgetSpent = round2(
    budgetTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0)
  );
  const budgetAfterLinked = round2(
    budgetTxs.reduce((sum, t) => sum + getNetExpenseAmount(t, refundsMap), 0)
  );
  const linkedBudgetRefunds = round2(Math.max(0, grossBudgetSpent - budgetAfterLinked));
  const unlinkedBudgetRefunds = round2(
    unlinkedBudgetRefundTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0)
  );
  const totalBudgetRefunds = round2(linkedBudgetRefunds + unlinkedBudgetRefunds);

  const spent = round2(Math.max(0, budgetAfterLinked - unlinkedBudgetRefunds));

  const extraAfterLinked = round2(
    extraTxs.reduce((sum, t) => sum + getNetExpenseAmount(t, refundsMap), 0)
  );
  const unlinkedExtraRefunds = round2(
    unlinkedExtraRefundTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0)
  );
  const extraBudgetSpent = round2(Math.max(0, extraAfterLinked - unlinkedExtraRefunds));

  const allExpsAfterLinked = round2(
    monthExps.reduce((sum, t) => sum + getNetExpenseAmount(t, refundsMap), 0)
  );
  const allUnlinkedRefundsTotal = round2(
    monthUnlinkedRefunds.reduce((sum, t) => sum + Number(t.amount || 0), 0)
  );
  const totalMonthExpenses = round2(Math.max(0, allExpsAfterLinked - allUnlinkedRefundsTotal));

  const monthIncomes = round2(
    monthIncsPure.reduce((sum, t) => sum + Number(t.amount || 0), 0)
  );
  // Bilancio netto esatto: entrate reali + rimborsi non collegati − uscite (già nette dei rimborsi collegati)
  const monthNetBalance = round2(monthIncomes + allUnlinkedRefundsTotal - allExpsAfterLinked);

  const remaining =
    budget !== null ? round2(budget - spent) : null;

  const percent =
    budget !== null && budget > 0
      ? Math.round((spent / budget) * 100)
      : null;

  const isOverBudget = budget !== null && spent > budget;
  const isWarning = percent !== null && percent > 90;
  const barPercent = percent !== null ? Math.min(percent, 100) : 0;

  return {
    monthKey,
    period,
    useSalaryPeriod,
    spent,
    grossBudgetSpent,
    linkedBudgetRefunds,
    unlinkedBudgetRefunds,
    totalBudgetRefunds,
    extraBudgetSpent,
    totalMonthExpenses,
    monthIncomes,
    monthNetBalance,
    budget,
    remaining,
    percent,
    isOverBudget,
    isWarning,
    barPercent,
    transactions: budgetTxs,
    unlinkedRefundTransactions: unlinkedBudgetRefundTxs,
    extraTransactions: extraTxs,
  };
}

export function getUsedBuste(transactions = []) {
  const set = new Set();
  transactions.forEach((t) => {
    if (t?.busta && String(t.busta).trim()) {
      set.add(String(t.busta).trim());
    }
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, "it"));
}
