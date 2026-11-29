import { getBudgetLiberoForMonth, getCurrentMonthKey } from "./appParamsUtils";

export const DEFAULT_ACCOUNTS = ["BBVA", "Revolut", "Contanti", "Altro"];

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

export function getContaNelBudget(t) {
  const tipo = getTransactionTipo(t);
  if (tipo !== "uscita") return false;
  if (typeof t?.conta_nel_budget === "boolean") return t.conta_nel_budget;
  if (t?.vacationId) return false;
  return true;
}

export function isInternalTransfer(t) {
  return getTransactionTipo(t) === "trasferimento";
}

export function countsInBudget(t) {
  return getTransactionTipo(t) === "uscita" && getContaNelBudget(t);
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

export function getUsedBuste(transactions = []) {
  const set = new Set();
  transactions.forEach((t) => {
    if (t?.busta && String(t.busta).trim()) {
      set.add(String(t.busta).trim());
    }
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, "it"));
}
