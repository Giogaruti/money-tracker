export const TRIP_STATES = [
  "Idea",
  "Date fissate",
  "Prenotata",
  "In corso",
  "Conclusa",
];

export const PAYMENT_SOURCES = [
  "Deposito",
  "Deposito o BBVA",
  "BBVA",
  "Budget mensile",
];

export function normalizePaymentSource(rawSource) {
  const s = String(rawSource || "").trim();
  if (!s) return "Budget mensile";
  const lower = s.toLowerCase();
  if (
    lower.includes("13esima") ||
    lower.includes("14esima") ||
    lower.includes("tredicesima") ||
    lower.includes("quattordicesima")
  ) {
    return "Deposito";
  }
  return s;
}

export function normalizeTripState(rawState, { startDate = "", endDate = "" } = {}) {
  const s = String(rawState || "").trim();
  if (TRIP_STATES.includes(s)) return s;
  const lower = s.toLowerCase();
  if (lower === "fatto" || lower === "conclusa" || lower === "completato") return "Conclusa";
  if (lower === "in corso") return "In corso";
  if (lower === "prenotato" || lower === "prenotata") return "Prenotata";
  if (lower === "pianificato" || lower === "date fissate") {
    return startDate && endDate ? "Date fissate" : "Idea";
  }
  if (lower === "obiettivo" || lower === "forse" || lower === "idea") {
    return startDate && endDate ? "Date fissate" : "Idea";
  }
  return startDate && endDate ? "Date fissate" : "Idea";
}

export function canAddTripExpenses(state) {
  return state === "Prenotata" || state === "In corso";
}

export function getTripStateBadgeClass(state) {
  switch (state) {
    case "Conclusa":
      return "bc-trip-fatto";
    case "In corso":
      return "bc-trip-prenotato";
    case "Prenotata":
      return "bc-trip-pianificato";
    case "Date fissate":
      return "bc-trip-obiettivo";
    case "Idea":
    default:
      return "bc-trip-idea";
  }
}

export function computeEffectiveTripState(trip, todayIso = new Date().toISOString().split("T")[0]) {
  const baseState = normalizeTripState(trip?.stato, {
    startDate: trip?.startDate,
    endDate: trip?.endDate,
  });
  if (baseState === "Conclusa") return "Conclusa";
  const start = String(trip?.startDate || "").trim();
  const end = String(trip?.endDate || "").trim();
  if (end && todayIso > end && (baseState === "In corso" || baseState === "Prenotata")) {
    return "Conclusa";
  }
  if (start && todayIso >= start && baseState === "Prenotata") {
    return "In corso";
  }
  return baseState;
}

export function usesDepositForTrip(trip) {
  return String(trip?.siPagaDa || "").toLowerCase().includes("deposito");
}

export function getTripProjectionImpact(trip, realNetSpent = 0) {
  const state = computeEffectiveTripState(trip);
  if (state === "Conclusa") return 0;
  const est = Number(trip?.costoStimato || 0);
  return Math.max(0, Math.round((est - Number(realNetSpent || 0) + Number.EPSILON) * 100) / 100);
}
