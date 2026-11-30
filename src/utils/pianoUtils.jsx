import { formatCurrency, getSalaryBudgetPeriod } from "./financeUtils";
import {
  hasParamValue,
  round2,
  getNumericParamForMonth,
  getBudgetLiberoForMonth,
  generateMonthRange,
} from "./appParamsUtils";

export const PIANO_START_MONTH = "2026-12";
export const PROJECTION_MONTHS = generateMonthRange(PIANO_START_MONTH, "2027-12");

export const DEFAULT_PIANO_RULES = [
  "Il budget libero mensile copre vita quotidiana, abbonamenti, sfizi, regali, weekend e viaggetti: se il mese va stretto il viaggetto aspetta.",
  "Le spese di vacanza (es. montagna, estate) escono dal conto deposito o dalle buste dedicate, mai dal budget mensile.",
  "Il PAC e il versamento al deposito partono a inizio mese come trasferimenti: non contano come spese.",
];

export function createInitialPiano() {
  return {
    regole: DEFAULT_PIANO_RULES,
    proiezioneOverrides: {
      "2027-01": {
        viaggi: 885,
        nota: "montagna: tetto prudente meno acconto gia pagato",
      },
    },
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

/**
 * Calcola la proiezione mensile (deposito + ETF + budget libero) leggendo TUTTI i parametri
 * dalle Impostazioni (`appParams`), inclusa la data di decorrenza di ciascun parametro
 * e il mese finale della proiezione.
 */
export function computePianoProjection(pianoData, latestDepositSnapshot, appParams) {
  const endMonth = appParams?.risparmio?.meseFinaleProiezione?.valore || "";
  if (!appParams || !endMonth) {
    return {
      rows: [],
      finalDeposit: null,
      finalEtf: null,
      goalMin: null,
      goalMax: null,
      goalReached: null,
      endMonthLabel: "da definire",
      missingParams: true,
    };
  }

  const months = generateMonthRange(PIANO_START_MONTH, endMonth);
  const overrides = pianoData?.proiezioneOverrides || {};
  const extraItems = Array.isArray(appParams.stipendio?.mensilitaExtra)
    ? appParams.stipendio.mensilitaExtra
    : [];

  const initialDeposit = latestDepositSnapshot?.amount !== undefined && latestDepositSnapshot?.amount !== null
    ? Number(latestDepositSnapshot.amount)
    : 0;

  const rawEtfInit = appParams.risparmio?.etfVersatiIniziali?.valore;
  let prevEtf = hasParamValue(rawEtfInit) ? Number(rawEtfInit) : null;
  let prevSaldo = initialDeposit;

  const rows = months.map((m) => {
    const stipendioMese = getNumericParamForMonth(appParams.stipendio?.stipendioNetto, m.key);
    const pacMese = getNumericParamForMonth(appParams.risparmio?.pacMensileTotale, m.key);
    const versamento = getNumericParamForMonth(appParams.risparmio?.versamentoDeposito, m.key);
    const ratePct = getNumericParamForMonth(appParams.risparmio?.interesseDeposito, m.key);
    const budgetInfo = getBudgetLiberoForMonth(appParams, m.key);
    const [pYear, pMonth] = m.key.split("-").map(Number);
    const salaryPeriod = getSalaryBudgetPeriod(pYear, pMonth - 1, [], appParams);

    const monthExtras = extraItems.filter(
      (it) => it.data && String(it.data).slice(0, 7) === m.key
    );
    const extra = round2(
      monthExtras.reduce((sum, it) => sum + (Number(it.quotaDeposito) || 0), 0)
    );
    const extraDetails = monthExtras.map((it) => ({
      nome: it.nome,
      data: it.data,
      dataLabel: formatDateIt(it.data),
      importo: Number(it.importo || 0),
      quotaDeposito: Number(it.quotaDeposito || 0),
    }));

    const ov = overrides[m.key] || {};
    const viaggi = Number(ov.viaggi || 0);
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
      stipendioMese,
      pacMese,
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
    goalMin,
    goalMax,
    goalReached,
    endMonthLabel: lastRow ? lastRow.label : "da definire",
    missingParams: false,
  };
}

