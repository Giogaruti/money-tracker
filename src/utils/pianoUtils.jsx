import { formatCurrency, getSalaryBudgetPeriod } from "./financeUtils";
import {
  hasParamValue,
  round2,
  getNumericParamForMonth,
  getBudgetLiberoForMonth,
  getCurrentMonthKey,
  generateMonthRange,
} from "./appParamsUtils";
import { getTripDepositImpactByMonth } from "./tripsUnifiedUtils";
import { DEFAULT_TRIP_STATUSES } from "./tripStatusesUtils";

export const DEFAULT_PIANO_RULES = [
  "Il budget libero mensile copre vita quotidiana, abbonamenti, sfizi, regali, weekend e viaggetti: se il mese va stretto il viaggetto aspetta.",
  "Le spese di vacanza (es. montagna, estate) escono dal conto deposito o dalle buste dedicate, mai dal budget mensile.",
  "Il PAC e il versamento al deposito partono a inizio mese come trasferimenti: non contano come spese.",
];

export function createInitialPiano() {
  return {
    regole: DEFAULT_PIANO_RULES,
    proiezioneOverrides: {},
    vociEseguite: {},
  };
}

export function formatEuro(val) {
  return formatCurrency(val);
}

function formatDateIt(iso) {
  if (!iso) return "";
  const parts = String(iso).split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function normalizeExtraName(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function getExtraDayMonth(it) {
  if (it?.giorno && it?.mese) {
    return {
      day: Number(it.giorno),
      month: Number(it.mese),
    };
  }
  if (it?.data && /^\d{4}-\d{2}-\d{2}$/.test(String(it.data))) {
    const [, mm, dd] = String(it.data).split("-").map(Number);
    return { day: dd, month: mm };
  }
  return { day: null, month: null };
}

function toIsoDateSafe(val) {
  if (!val) return "";
  if (typeof val?.seconds === "number") {
    return new Date(val.seconds * 1000).toISOString().slice(0, 10);
  }
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? "" : val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  const match = s.match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : "";
}

export function getPacTransferTotals(transactions = [], accounts = [], options = {}) {
  const { account = null, fromDateIso = null } = options;
  const pacAccounts = account
    ? [account]
    : (accounts || []).filter((a) => a?.tipo === "PAC");

  const matchAccount = (tx) => {
    if (pacAccounts.length === 0) return false;
    const txConto = String(tx?.conto || "").toLowerCase().trim();
    const txLabel = String(tx?.label || "").toLowerCase().trim();
    const txCat = String(tx?.category || "").toLowerCase().trim();

    return pacAccounts.some((acc) => {
      const name = String(acc?.nome || "").toLowerCase().trim();
      if (!name) return false;
      if (txConto && txConto === name) return true;
      if (txLabel.includes(name)) return true;
      if (txCat === "pac" && txLabel.includes("pac")) return true;
      return false;
    });
  };

  let netTransfers = 0;
  let count = 0;

  (transactions || []).forEach((t) => {
    const isTransfer =
      t?.tipo === "trasferimento" ||
      t?.type === "saving" ||
      t?.type === "withdrawal";
    if (!isTransfer || !matchAccount(t)) return;

    const rawDate = toIsoDateSafe(t?.date);
    if (fromDateIso && rawDate && rawDate < fromDateIso) return;

    const amt = Math.abs(Number(t?.amount || 0));
    const isOut =
      t?.type === "withdrawal" ||
      String(t?.label || "").toLowerCase().startsWith("prelievo");

    netTransfers = round2(netTransfers + (isOut ? -amt : amt));
    count++;
  });

  return { netTransfers, count, pacAccountsCount: pacAccounts.length };
}

export function resolveMonthExtras(extraItems, monthKey, executedMap = {}, isCurrentMonth = false) {
  const [yStr, mStr] = String(monthKey).split("-");
  const yearNum = Number(yStr);
  const monthNum = Number(mStr);
  const list = Array.isArray(extraItems) ? extraItems : [];

  const singleInMonth = list.filter(
    (it) => !it.ricorrenzaAnnuale && it.data && String(it.data).slice(0, 7) === monthKey
  );

  const singleNamesInYear = new Set(
    list
      .filter((it) => !it.ricorrenzaAnnuale && it.data && String(it.data).slice(0, 4) === yStr)
      .map((it) => normalizeExtraName(it.nome))
      .filter(Boolean)
  );

  const recurringInMonth = list.filter((it) => {
    if (!it.ricorrenzaAnnuale) return false;
    const { month } = getExtraDayMonth(it);
    if (month !== monthNum) return false;
    const normName = normalizeExtraName(it.nome);
    if (normName && singleNamesInYear.has(normName)) {
      return false;
    }
    return true;
  });

  const combined = [...singleInMonth, ...recurringInMonth];

  return combined.map((it) => {
    const { day, month } = getExtraDayMonth(it);
    const effectiveDate =
      it.ricorrenzaAnnuale && day && month
        ? `${yearNum}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
        : it.data || "";

    const execKey = `extra_${it.id || it.nome}_${monthKey}`;
    const eseguito = Boolean(executedMap[execKey] || (!it.ricorrenzaAnnuale && it.eseguito));
    const quotaDeposito = Number(it.quotaDeposito || 0);

    return {
      id: it.id,
      execKey,
      nome: it.nome,
      data: effectiveDate,
      dataLabel: formatDateIt(effectiveDate),
      importo: Number(it.importo || 0),
      quotaDeposito,
      ricorrenzaAnnuale: Boolean(it.ricorrenzaAnnuale),
      eseguito,
      applicato: !(isCurrentMonth && eseguito),
    };
  });
}

export function getProjectionMonthsList(appParams) {
  const startMonth = getCurrentMonthKey();
  const endMonth = appParams?.risparmio?.meseFinaleProiezione?.valore || "";
  if (!endMonth) {
    const [y] = startMonth.split("-").map(Number);
    return generateMonthRange(startMonth, `${(y || 2026) + 1}-12`);
  }
  return generateMonthRange(startMonth, endMonth);
}

export const PROJECTION_MONTHS = getProjectionMonthsList(null);

export function computePianoProjection(pianoData, latestDepositSnapshot, appParams, options = {}) {
  const {
    pacBaseAmount = null,
    unifiedTrips = [],
    tripStatuses = DEFAULT_TRIP_STATUSES,
  } = options;
  const endMonth = appParams?.risparmio?.meseFinaleProiezione?.valore || "";
  if (!appParams || !endMonth) {
    return {
      rows: [],
      finalDeposit: null,
      finalEtf: null,
      initialEtf: null,
      etfSource: "none",
      goalMin: null,
      goalMax: null,
      goalReached: null,
      endMonthLabel: "da definire",
      startMonthKey: getCurrentMonthKey(),
      missingParams: true,
    };
  }

  const currentMonthKey = getCurrentMonthKey();
  const startMonth = currentMonthKey;
  const months = generateMonthRange(startMonth, endMonth);
  const overrides = pianoData?.proiezioneOverrides || {};
  const executedMap = pianoData?.vociEseguite || {};
  const extraItems = Array.isArray(appParams.stipendio?.mensilitaExtra)
    ? appParams.stipendio.mensilitaExtra
    : [];

  const tripImpactByMonth = getTripDepositImpactByMonth(unifiedTrips, tripStatuses);
  const hasUnifiedTrips = Array.isArray(unifiedTrips) && unifiedTrips.length > 0;

  const initialDeposit =
    latestDepositSnapshot?.amount !== undefined && latestDepositSnapshot?.amount !== null
      ? Number(latestDepositSnapshot.amount)
      : 0;

  const rawEtfInit = appParams.risparmio?.etfVersatiIniziali?.valore;
  const hasParamEtf = hasParamValue(rawEtfInit);
  const hasHistoricalPac = pacBaseAmount !== null && pacBaseAmount !== undefined && Number.isFinite(Number(pacBaseAmount));

  let prevEtf = hasHistoricalPac
    ? round2(Number(pacBaseAmount))
    : hasParamEtf
    ? round2(Number(rawEtfInit))
    : null;
  const etfSource = hasHistoricalPac ? "storico_pac" : hasParamEtf ? "parametro" : "none";

  let prevSaldo = initialDeposit;

  const rows = months.map((m) => {
    const isCurrentMonth = m.key === currentMonthKey;
    const stipendioMese = getNumericParamForMonth(appParams.stipendio?.stipendioNetto, m.key);
    const pacMese = getNumericParamForMonth(appParams.risparmio?.pacMensileTotale, m.key);
    const versamentoPrevisto = getNumericParamForMonth(
      appParams.risparmio?.versamentoDeposito,
      m.key
    );
    const ratePct = getNumericParamForMonth(appParams.risparmio?.interesseDeposito, m.key);
    const budgetInfo = getBudgetLiberoForMonth(appParams, m.key);
    const [pYear, pMonth] = m.key.split("-").map(Number);
    getSalaryBudgetPeriod(pYear, pMonth - 1, [], appParams);

    const versamentoKey = `versamento_${m.key}`;
    const versamentoEseguito = Boolean(executedMap[versamentoKey]);
    const versamento =
      versamentoPrevisto !== null
        ? isCurrentMonth && versamentoEseguito
          ? 0
          : versamentoPrevisto
        : null;

    const extraDetails = resolveMonthExtras(extraItems, m.key, executedMap, isCurrentMonth);

    const extra = round2(
      extraDetails.reduce(
        (sum, ex) => sum + (ex.applicato ? ex.quotaDeposito : 0),
        0
      )
    );

    const ov = overrides[m.key] || {};
    const autoTripCost = tripImpactByMonth[m.key] || 0;
    const viaggi = hasUnifiedTrips ? autoTripCost : Number(ov.viaggi || 0);
    const nota = ov.nota || "";

    const annualRate = ratePct !== null ? ratePct / 100 : 0;
    const interessi = round2(prevSaldo * (annualRate / 12));
    const saldoDeposito =
      versamento !== null
        ? round2(prevSaldo + versamento + extra + interessi - viaggi)
        : null;

    const etfCumulato =
      prevEtf !== null && pacMese !== null ? round2(prevEtf + pacMese) : null;

    if (saldoDeposito !== null) prevSaldo = saldoDeposito;
    if (etfCumulato !== null) prevEtf = etfCumulato;

    return {
      key: m.key,
      label: m.label,
      isCurrentMonth,
      stipendioMese,
      pacMese,
      versamentoPrevisto,
      versamentoKey,
      versamentoEseguito,
      versamento,
      budgetLibero: budgetInfo.effettivo,
      extra,
      extraDetails,
      interessi,
      viaggi,
      nota,
      saldoDeposito,
      etfCumulato,
    };
  });

  const lastRow = rows.length > 0 ? rows[rows.length - 1] : null;
  const finalDeposit = lastRow ? lastRow.saldoDeposito : null;
  const finalEtf = lastRow ? lastRow.etfCumulato : null;

  const rawMin = appParams.risparmio?.obiettivoEstateMin?.valore;
  const rawMax = appParams.risparmio?.obiettivoEstateMax?.valore;
  const goalMin = hasParamValue(rawMin) ? Number(rawMin) : null;
  const goalMax = hasParamValue(rawMax) ? Number(rawMax) : null;
  const goalReached =
    finalDeposit !== null && goalMin !== null ? finalDeposit >= goalMin : null;

  return {
    rows,
    finalDeposit,
    finalEtf,
    initialEtf: hasHistoricalPac
      ? round2(Number(pacBaseAmount))
      : hasParamEtf
      ? round2(Number(rawEtfInit))
      : null,
    etfSource,
    goalMin,
    goalMax,
    goalReached,
    startMonthKey: startMonth,
    endMonthLabel: lastRow ? lastRow.label : "da definire",
    missingParams: false,
  };
}
