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
 * Unica funzione condivisa per l'etichetta di mese/anno di un periodo:
 * calcolata dinamicamente dalla data di fine periodo tramite Intl.DateTimeFormat.
 */
export function formatPeriodMonthLabel(endDate, { short = false } = {}) {
  const d = endDate instanceof Date ? endDate : new Date(endDate);
  if (!d || Number.isNaN(d.getTime())) return "";
  const formatted = new Intl.DateTimeFormat("it-IT", {
    month: short ? "short" : "long",
    year: short ? undefined : "numeric",
  }).format(d);
  return short ? formatted : formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

/**
 * Legge il budget mensile esclusivamente dalle Impostazioni (`appParams`, rispettando
 * la decorrenza del mese richiesto). Se non disponibile, restituisce `null` (mai fallback legacy).
 */
export function getMonthlyBudget(_settings, appParams = null, monthKey = getCurrentMonthKey()) {
  if (!appParams) return null;
  const { effettivo } = getBudgetLiberoForMonth(appParams, monthKey);
  if (effettivo !== null && Number.isFinite(effettivo)) return effettivo;
  return null;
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
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
  }).format(d);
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

/**
 * Trova l'accredito effettivo dello stipendio relativo al ciclo del mese (year, monthIdx),
 * includendo eventuali accrediti arrivati in anticipo o in ritardo attorno alla data attesa.
 */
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

/**
 * Calcola il periodo di budget "da stipendio a stipendio" per il mese di riferimento (year, monthIdx).
 */
export function getSalaryBudgetPeriod(year, monthIdx, transactions = [], appParams = null) {
  const credits = getActualSalaryCredits(transactions);
  const nextMonth = new Date(year, monthIdx + 1, 1);

  const currExpectedIso = getExpectedPaydayIso(year, monthIdx, appParams);
  const nextExpectedIso = getExpectedPaydayIso(
    nextMonth.getFullYear(),
    nextMonth.getMonth(),
    appParams
  );

  const currCredit = findSalaryCreditForMonth(year, monthIdx, credits, appParams);
  const nextCredit = findSalaryCreditForMonth(
    nextMonth.getFullYear(),
    nextMonth.getMonth(),
    credits,
    appParams
  );

  const startDate = currCredit
    ? new Date(
        currCredit.date.getFullYear(),
        currCredit.date.getMonth(),
        currCredit.date.getDate(),
        0,
        0,
        0,
        0
      )
    : parseIsoLocal(currExpectedIso, false);
  const startIsActual = Boolean(currCredit);

  const nextPaydayDate = nextCredit
    ? new Date(
        nextCredit.date.getFullYear(),
        nextCredit.date.getMonth(),
        nextCredit.date.getDate(),
        12,
        0,
        0
      )
    : parseIsoLocal(nextExpectedIso, false);

  const endDate = addDaysDate(nextPaydayDate, -1, true);
  const endIsExpected = !nextCredit;
  const endStatusText = endIsExpected ? "attesa" : "effettiva";

  const startIso = toIsoLocal(startDate);
  const endIso = toIsoLocal(endDate);
  const totalDays = Math.max(
    1,
    Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
  );
  const shortRange = `${formatDayMonth(startDate)} - ${formatDayMonth(endDate)}`;
  const endMonthDate = new Date(endDate.getFullYear(), endDate.getMonth(), 1);

  return {
    monthKey: `${year}-${String(monthIdx + 1).padStart(2, "0")}`,
    year,
    monthIdx,
    startDate,
    endDate,
    startIso,
    endIso,
    startIsActual,
    endIsExpected,
    endStatusText,
    expectedPaydayIso: nextExpectedIso,
    totalDays,
    shortRange,
    periodMonthLabel: formatPeriodMonthLabel(endMonthDate),
    periodMonthShort: formatPeriodMonthLabel(endMonthDate, { short: true }),
    label: `Periodo ${shortRange}`,
    labelWithStatus: `Periodo ${shortRange} (fine ${endStatusText})`,
  };
}

/**
 * Dato un oggetto Date (o ISO string), restituisce il periodo di budget (da stipendio a stipendio)
 * a cui appartiene quella data, gestendo anche il passaggio tra anni.
 */
export function getBudgetMonthForDate(targetDate = new Date(), transactions = [], appParams = null) {
  const d = targetDate instanceof Date ? targetDate : parseIsoLocal(String(targetDate), false);
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0).getTime();
  const baseYear = d.getFullYear();
  const baseMonth = d.getMonth();

  for (const offset of [0, -1, 1]) {
    const cand = new Date(baseYear, baseMonth + offset, 1);
    const period = getSalaryBudgetPeriod(
      cand.getFullYear(),
      cand.getMonth(),
      transactions,
      appParams
    );
    const pStart = new Date(
      period.startDate.getFullYear(),
      period.startDate.getMonth(),
      period.startDate.getDate(),
      0,
      0,
      0,
      0
    ).getTime();
    const pEnd = period.endDate.getTime();
    if (t >= pStart && t <= pEnd) {
      return period;
    }
  }

  return getSalaryBudgetPeriod(baseYear, baseMonth, transactions, appParams);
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

  const monthUnlinkedRefunds = monthRealTxs.filter(
    (t) => getTransactionTipo(t) === "rimborso" && !t.rimborsa_movimento
  );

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
  const unlinkedExtraRefunds = round2(
    unlinkedExtraRefundTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0)
  );
  const totalBudgetRefunds = round2(linkedBudgetRefunds + unlinkedBudgetRefunds);

  const spent = round2(Math.max(0, budgetAfterLinked - unlinkedBudgetRefunds));

  const extraAfterLinked = round2(
    extraTxs.reduce((sum, t) => sum + getNetExpenseAmount(t, refundsMap), 0)
  );
  const extraBudgetSpent = round2(Math.max(0, extraAfterLinked - unlinkedExtraRefunds));

  const extraInBustaTxs = extraTxs.filter((t) => Boolean(String(t?.busta || "").trim()));
  const extraBudgetInBusta = round2(
    extraInBustaTxs.reduce((sum, t) => sum + getNetExpenseAmount(t, refundsMap), 0)
  );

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
    extraBudgetInBusta,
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