import { FERIE_CATEGORIES_META } from "./ferieUtils";

/**
 * Calcola i giorni lavorativi tra startDate e endDate (inclusi) usando la stessa logica
 * della sezione Ferie:
 * - Lun–Gio: giornate intere (categoria "ferie_giorni", unità "giorni", qty 1)
 * - Ven: mezza giornata / blocco venerdì (categoria "ferie_ore", unità "ore", qty fridayHours)
 * - Esclude weekend (Sab/Dom), festività nazionali, festivi locali (incluso 4/10 San Francesco)
 *   e chiusure aziendali registrate in config.anni[anno].festivita.
 */
export function computeTripLeaveProposal(trip, config = null, records = []) {
  const startIso = String(trip?.startDate || "").trim();
  const endIso = String(trip?.endDate || "").trim();
  if (!startIso || !endIso) {
    return {
      valid: false,
      daysCount: 0,
      fridayCount: 0,
      hoursCount: 0,
      fridayHours: 4,
      dates: [],
      insufficientDays: false,
      insufficientHours: false,
      remainingDaysAfter: null,
      remainingHoursAfter: null,
    };
  }

  const start = new Date(startIso + "T12:00:00");
  const end = new Date(endIso + "T12:00:00");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return {
      valid: false,
      daysCount: 0,
      fridayCount: 0,
      hoursCount: 0,
      fridayHours: 4,
      dates: [],
      insufficientDays: false,
      insufficientHours: false,
      remainingDaysAfter: null,
      remainingHoursAfter: null,
    };
  }

  const rawFriday = config?.orario?.blocchi?.venerdiIntero;
  const fridayHours =
    rawFriday !== undefined && rawFriday !== null && rawFriday !== "" && Number.isFinite(Number(rawFriday))
      ? Number(rawFriday)
      : 4;

  const holidaysByYear = new Map();
  const getNonWorkingSet = (yr) => {
    const key = String(yr);
    if (holidaysByYear.has(key)) return holidaysByYear.get(key);
    const set = new Set();
    const list = Array.isArray(config?.anni?.[key]?.festivita) ? config.anni[key].festivita : [];
    list.forEach((h) => {
      const iso = String(h?.data || "").trim().slice(0, 10);
      if (iso && h?.tipo !== "semi_festivo") set.add(iso);
    });
    // Garantisce 4/10 San Francesco come festivo locale se non già presente
    set.add(`${key}-10-04`);
    holidaysByYear.set(key, set);
    return set;
  };

  let daysCount = 0;
  let fridayCount = 0;
  const dates = [];
  const curr = new Date(start);
  let guard = 0;

  while (curr <= end && guard < 180) {
    guard++;
    const y = curr.getFullYear();
    const m = String(curr.getMonth() + 1).padStart(2, "0");
    const d = String(curr.getDate()).padStart(2, "0");
    const iso = `${y}-${m}-${d}`;
    const dow = curr.getDay(); // 0=Dom, 1..4=Lun..Gio, 5=Ven, 6=Sab
    const nonWorking = getNonWorkingSet(y);

    if (dow !== 0 && dow !== 6 && !nonWorking.has(iso)) {
      if (dow === 5) {
        fridayCount++;
        dates.push({ iso, categoria: "ferie_ore", unita: "ore", quantita: fridayHours });
      } else {
        daysCount++;
        dates.push({ iso, categoria: "ferie_giorni", unita: "giorni", quantita: 1 });
      }
    }
    curr.setDate(curr.getDate() + 1);
  }

  const hoursCount = Math.round(fridayCount * fridayHours * 100) / 100;
  const yearStr = startIso.slice(0, 4);
  const yearDot = config?.anni?.[yearStr]?.dotazioni || {};

  const calcRemaining = (catId, addQty) => {
    const rawDot = yearDot?.[catId]?.valore;
    if (rawDot === "" || rawDot === null || rawDot === undefined || !Number.isFinite(Number(rawDot))) {
      return null;
    }
    const dot = Number(rawDot);
    const existingUsed = (records || [])
      .filter(
        (r) =>
          String(r.data || "").startsWith(yearStr) &&
          r.categoria === catId &&
          r.linkedTripId !== trip?.id &&
          (r.stato === "Fatto" || r.stato === "Pianificato")
      )
      .reduce((s, r) => s + (Number(r.quantita) || 0), 0);
    return Math.round((dot - existingUsed - addQty + Number.EPSILON) * 100) / 100;
  };

  const remainingDaysAfter = calcRemaining("ferie_giorni", daysCount);
  const remainingHoursAfter = calcRemaining("ferie_ore", hoursCount);

  return {
    valid: true,
    yearStr,
    daysCount,
    fridayCount,
    hoursCount,
    fridayHours,
    dates,
    remainingDaysAfter,
    remainingHoursAfter,
    insufficientDays: remainingDaysAfter !== null && remainingDaysAfter < 0,
    insufficientHours: remainingHoursAfter !== null && remainingHoursAfter < 0,
  };
}

export function getCategoryLabel(catId) {
  return FERIE_CATEGORIES_META.find((c) => c.id === catId)?.nome || catId;
}
