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
    vociEseguiteAutoSeeded: false,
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

function monthKeyFromIso(iso) {
  const s = String(iso || "").trim();
  const m = s.match(/^(\d{4}-\d{2})/);
  return m ? m[1] : "";
}

function getPacInstrumentMonthlyAmount(account, appParams, monthKey) {
  const accName = String(account?.nome || "").trim().toLowerCase();
  const schedules = Array.isArray(appParams?.risparmio?.pacRipartizioni)
    ? appParams.risparmio.pacRipartizioni
    : [];

  if (schedules.length > 0 && accName) {
    const applicable = schedules
      .filter((r) => {
        const dec = monthKeyFromIso(r?.decorrenza || r?.dal);
        return !dec || !monthKey || dec <= monthKey;
      })
      .sort((a, b) =>
        monthKeyFromIso(b?.decorrenza || b?.dal).localeCompare(
          monthKeyFromIso(a?.decorrenza || a?.dal)
        )
      );

    for (const sched of applicable) {
      const tools = Array.isArray(sched?.strumenti) ? sched.strumenti : [];
      const matched = tools.find((st) => {
        const stName = String(st?.nome || "").trim().toLowerCase();
        return stName && (accName.includes(stName) || stName.includes(accName));
      });
      if (matched && hasParamValue(matched.importo)) {
        return Number(matched.importo);
      }
    }
  }

  return getNumericParamForMonth(appParams?.risparmio?.pacMensileTotale, monthKey);
}

export function getExtraOccurrenceKey(it, monthKey) {
  const [yStr] = String(monthKey).split("-");
  const baseId = it?.id || it?.nome || "extra";
  return it?.ricorrenzaAnnuale ? `extra_${baseId}_${yStr}` : `extra_${baseId}_${monthKey}`;
}

export function computeAutoExecutedMap(appParams, latestDepositSnapshot, currentMonthKey = getCurrentMonthKey()) {
  const snapDateIso = toIsoDateSafe(latestDepositSnapshot?.date);
  if (!snapDateIso || !appParams) return {};

  const autoMap = {};
  const [curY, curM] = String(currentMonthKey).split("-").map(Number);
  const snapMonthKey = snapDateIso.slice(0, 7);

  const depositDec = String(appParams?.risparmio?.versamentoDeposito?.decorrenza || "");
  const depositDay = depositDec && /^\d{4}-\d{2}-\d{2}$/.test(depositDec)
    ? Number(depositDec.slice(8, 10))
    : 1;

  if (curY && curM) {
    const candidateIso = `${curY}-${String(curM).padStart(2, "0")}-${String(
      Math.min(28, Math.max(1, depositDay))
    ).padStart(2, "0")}`;
    if (snapMonthKey > currentMonthKey || candidateIso <= snapDateIso) {
      autoMap[`versamento_${currentMonthKey}`] = true;
    }
  }

  const extraItems = Array.isArray(appParams?.stipendio?.mensilitaExtra)
    ? appParams.stipendio.mensilitaExtra
    : [];

  extraItems.forEach((it) => {
    const { day, month } = getExtraDayMonth(it);
    if (!month) return;
    const occKey = getExtraOccurrenceKey(it, currentMonthKey);

    if (it.ricorrenzaAnnuale && curY) {
      const effIso = `${curY}-${String(month).padStart(2, "0")}-${String(
        Math.min(28, Math.max(1, day || 15))
      ).padStart(2, "0")}`;
      if (month === curM && effIso <= snapDateIso) {
        autoMap[occKey] = true;
      }
    } else if (it.data) {
      const rawIso = toIsoDateSafe(it.data);
      if (rawIso && rawIso <= snapDateIso && rawIso.slice(0, 7) === currentMonthKey) {
        autoMap[occKey] = true;
      }
    }
  });

  return autoMap;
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

export function computePacAccountContributions(
  account,
  transactions = [],
  accounts = [],
  appParams = null,
  asOfMonthKey = null
) {
  if (!account) {
    return { amount: 0, source: "none", transfersCount: 0 };
  }

  const transferInfo = getPacTransferTotals(transactions, accounts, { account });
  if (transferInfo.count > 0) {
    return {
      amount: transferInfo.netTransfers,
      source: "storico_trasferimenti",
      transfersCount: transferInfo.count,
    };
  }

  const declaredBase =
    account.capitaleBase !== undefined &&
    account.capitaleBase !== null &&
    account.capitaleBase !== ""
      ? Number(account.capitaleBase)
      : null;

  const startMonth =
    monthKeyFromIso(account.dataInizioPac) ||
    monthKeyFromIso(account.decorrenza) ||
    monthKeyFromIso(appParams?.risparmio?.pacMensileTotale?.decorrenza);

  const targetMonth = asOfMonthKey || getCurrentMonthKey();

  if (startMonth && targetMonth && startMonth <= targetMonth && appParams) {
    const months = generateMonthRange(startMonth, targetMonth);
    if (months.length > 0) {
      let sum = 0;
      let hasAny = false;
      for (const m of months) {
        const amt = getPacInstrumentMonthlyAmount(account, appParams, m.key);
        if (amt !== null && Number.isFinite(amt)) {
          sum = round2(sum + amt);
          hasAny = true;
        }
      }
      if (hasAny) {
        return {
          amount: sum,
          source: "parametri_decorrenza",
          transfersCount: 0,
        };
      }
    }
  }

  if (declaredBase !== null && Number.isFinite(declaredBase)) {
    return {
      amount: round2(declaredBase),
      source: "base_dichiarata",
      transfersCount: 0,
    };
  }

  return {
    amount: round2(Number(account.capitaleIniziale || 0)),
    source: "iniziale",
    transfersCount: 0,
  };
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

    const execKey = getExtraOccurrenceKey(it, monthKey);
    const legacyKey = `extra_${it.id || it.nome}_${monthKey}`;
    const eseguito = Boolean(
      executedMap[execKey] ??
        executedMap[legacyKey] ??
        (!it.ricorrenzaAnnuale && it.eseguito)
    );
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
    pacSource = null,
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
      consistencyCheck: null,
      missingParams: true,
    };
  }

  const currentMonthKey = getCurrentMonthKey();
  const startMonth = currentMonthKey;
  const months = generateMonthRange(startMonth, endMonth);
  const overrides = pianoData?.proiezioneOverrides || {};
  const rawExecuted = pianoData?.vociEseguite || {};
  const autoExecuted = !pianoData?.vociEseguiteAutoSeeded
    ? computeAutoExecutedMap(appParams, latestDepositSnapshot, currentMonthKey)
    : {};
  const executedMap = { ...autoExecuted, ...rawExecuted };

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
  const hasHistoricalPac =
    pacBaseAmount !== null && pacBaseAmount !== undefined && Number.isFinite(Number(pacBaseAmount));

  let prevEtf = hasHistoricalPac
    ? round2(Number(pacBaseAmount))
    : hasParamEtf
    ? round2(Number(rawEtfInit))
    : null;
  const etfSource = hasHistoricalPac ? pacSource || "storico_pac" : hasParamEtf ? "parametro" : "none";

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

  const currentRow = rows.find((r) => r.isCurrentMonth) || rows[0] || null;
  let consistencyCheck = null;
  if (currentRow && currentRow.saldoDeposito !== null) {
    const futureDepositInflows = round2(
      (currentRow.versamento || 0) + (currentRow.extra || 0)
    );
    const maxExpectedCurrent = round2(
      initialDeposit + futureDepositInflows + (currentRow.interessi || 0)
    );
    if (currentRow.saldoDeposito > maxExpectedCurrent + 0.01) {
      const suspicious = [];
      if (currentRow.versamentoPrevisto && !currentRow.versamentoEseguito) {
        suspicious.push(`Versamento deposito (${formatEuro(currentRow.versamentoPrevisto)}) non spuntato`);
      }
      currentRow.extraDetails
        .filter((ex) => ex.applicato && ex.quotaDeposito > 0)
        .forEach((ex) => {
          suspicious.push(`${ex.nome} (${formatEuro(ex.quotaDeposito)}) non spuntata`);
        });
      consistencyCheck = {
        monthLabel: currentRow.label,
        projectedDeposit: currentRow.saldoDeposito,
        realBalance: initialDeposit,
        futureInflows: futureDepositInflows,
        suspicious,
      };
    }
  }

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
    consistencyCheck,
    missingParams: false,
  };
}
