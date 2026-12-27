import { areDescriptionsSimilar } from "./duplicateUtils";
import {
  formatPeriodMonthLabel,
  getTransactionDate,
  getTransactionTipo,
  isInternalTransfer,
} from "./financeUtils";

export function isSubscriptionActiveInMonth(sub, year, monthIdx) {
  if (!sub?.endDate) return true;
  const parts = String(sub.endDate).split("-").map(Number);
  if (parts.length < 2 || !parts[0] || !parts[1]) return true;
  const endYear = parts[0];
  const endMonthIdx = parts[1] - 1;
  if (year > endYear) return false;
  if (year === endYear && monthIdx > endMonthIdx) return false;
  return true;
}

export function findMatchingSubscriptionTransaction(sub, monthExpenses) {
  const candidates = [sub?.name, sub?.matchText]
    .map((s) => (s || "").trim())
    .filter(Boolean);

  if (candidates.length === 0) return null;

  for (const tx of monthExpenses || []) {
    const label = tx?.label || "";
    for (const term of candidates) {
      if (areDescriptionsSimilar(term, label)) {
        return tx;
      }
    }
  }
  return null;
}

/**
 * Unica fonte di verità per il calcolo dei rinnovi di un mese/periodo (usata da Fissi e Parità).
 */
export function computeSubscriptionsMonthSummary(subscriptions = [], transactions = [], year, monthIdx) {
  const monthExpenses = (transactions || []).filter((t) => {
    if (isInternalTransfer(t)) return false;
    if (getTransactionTipo(t) !== "uscita") return false;
    const d = getTransactionDate(t);
    return d.getMonth() === monthIdx && d.getFullYear() === year;
  });

  const enriched = (subscriptions || [])
    .map((sub) => {
      const active = isSubscriptionActiveInMonth(sub, year, monthIdx);
      const matchedTx = active ? findMatchingSubscriptionTransaction(sub, monthExpenses) : null;
      const monthlyCost =
        sub.cycle === "annuale"
          ? Number(sub.amount || 0) / 12
          : Number(sub.amount || 0);

      return {
        ...sub,
        active,
        matchedTx,
        monthlyCost,
        status: !active ? "ended" : matchedTx ? "charged" : "pending",
      };
    })
    .sort((a, b) => {
      const order = { pending: 0, charged: 1, ended: 2 };
      if (order[a.status] !== order[b.status]) {
        return order[a.status] - order[b.status];
      }
      const dayA = Number(a.dayOfMonth) || 99;
      const dayB = Number(b.dayOfMonth) || 99;
      if (dayA !== dayB) return dayA - dayB;
      return (a.name || "").localeCompare(b.name || "", "it");
    });

  const activeSubs = enriched.filter((s) => s.active);
  const pendingSubs = activeSubs.filter((s) => s.status === "pending");
  const chargedSubs = activeSubs.filter((s) => s.status === "charged");

  const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

  const totalMonthly = round2(activeSubs.reduce((acc, s) => acc + s.monthlyCost, 0));
  const toReserve = round2(pendingSubs.reduce((acc, s) => acc + s.monthlyCost, 0));
  const alreadyCharged = round2(
    chargedSubs.reduce((acc, s) => acc + Number(s.matchedTx?.amount ?? s.monthlyCost), 0)
  );

  return {
    enriched,
    activeCount: activeSubs.length,
    pendingSubs,
    chargedSubs,
    pendingCount: pendingSubs.length,
    chargedCount: chargedSubs.length,
    totalMonthly,
    toReserve,
    alreadyCharged,
    monthLabel: formatPeriodMonthLabel(new Date(year, monthIdx, 1)),
  };
}
