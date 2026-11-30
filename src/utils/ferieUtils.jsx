export const FERIE_CATEGORIES_META = [
  {
    id: "ferie_giorni",
    nome: "Ferie in giorni",
    unita: "giorni",
    consuma: true,
    defaultScadenza: "Giugno 2028 (giorno esatto da definire)",
    defaultRiporto: "Al 31/12 si riportano al massimo 5 giorni",
  },
  {
    id: "ferie_ore",
    nome: "Ferie in ore",
    unita: "ore",
    consuma: true,
    defaultScadenza: "Nessuna scadenza",
    defaultRiporto: 'Riporto con vincolo "massimo 2 venerdì all\'anno" ancora da chiarire',
  },
  {
    id: "ex_festivita",
    nome: "Ex festività",
    unita: "ore",
    consuma: true,
    defaultScadenza: "31/12 dell'anno",
    defaultRiporto: "Non si riportano",
  },
  {
    id: "art_39",
    nome: "Art. 39",
    unita: "ore",
    consuma: true,
    defaultScadenza: "31/12 dell'anno",
    defaultRiporto: "Non si riportano",
  },
  {
    id: "banca_ore",
    nome: "Supplementare / Banca ore",
    unita: "ore",
    consuma: true,
    isBancaOre: true,
    defaultScadenza: "31/12 dell'anno successivo alla maturazione (lotto 2026 scade il 31/12/2027)",
    defaultRiporto: "Ogni lotto annuo si riporta fino al 31/12 dell'anno successivo",
  },
  {
    id: "assenze_giustificate",
    nome: "Donazione sangue e altre assenze giustificate",
    unita: "eventi",
    consuma: false,
    defaultScadenza: "Nessuna",
    defaultRiporto: "Non consumano nulla, vanno solo contate",
  },
];

export const HOLIDAY_TYPES = [
  { id: "festivita_nazionale", label: "Festività nazionale" },
  { id: "festivo_locale", label: "Festivo locale" },
  { id: "chiusura_aziendale", label: "Chiusura aziendale" },
  { id: "semi_festivo", label: "Semi-festivo" },
];

export function calcOreScalate(oreEffettive, roundUp = true) {
  const n = Number(oreEffettive);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return roundUp ? Math.ceil(n) : Math.round(n * 100) / 100;
}

export function createDefaultHolidays2026() {
  return [
    { id: "h_2026_01_01", data: "2026-01-01", nome: "Capodanno", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_01_06", data: "2026-01-06", nome: "Epifania", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_04_05", data: "2026-04-05", nome: "Pasqua", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_04_06", data: "2026-04-06", nome: "Lunedì dell'Angelo (Pasquetta)", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_04_25", data: "2026-04-25", nome: "Festa della Liberazione", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_05_01", data: "2026-05-01", nome: "Festa dei Lavoratori", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_06_02", data: "2026-06-02", nome: "Festa della Repubblica", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_08_15", data: "2026-08-15", nome: "Ferragosto", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_10_04", data: "2026-10-04", nome: "San Francesco d'Assisi (L. 151/2025)", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_11_01", data: "2026-11-01", nome: "Tutti i Santi", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_11_02", data: "2026-11-02", nome: "Giornata semi-festiva (02/11)", tipo: "semi_festivo", orario: "08:30-12:00", oreEffettive: 3.5, oreScalate: 4 },
    { id: "h_2026_12_08", data: "2026-12-08", nome: "Immacolata Concezione", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_12_24", data: "2026-12-24", nome: "Chiusura aziendale (Vigilia di Natale)", tipo: "chiusura_aziendale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_12_25", data: "2026-12-25", nome: "Natale", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_12_26", data: "2026-12-26", nome: "Santo Stefano", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2026_12_31", data: "2026-12-31", nome: "Giornata semi-festiva (San Silvestro)", tipo: "semi_festivo", orario: "08:30-12:00", oreEffettive: 3.5, oreScalate: 4 },
  ];
}

export function createDefaultHolidays2027() {
  return [
    { id: "h_2027_01_01", data: "2027-01-01", nome: "Capodanno", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_01_06", data: "2027-01-06", nome: "Epifania", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_03_28", data: "2027-03-28", nome: "Pasqua", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_03_29", data: "2027-03-29", nome: "Lunedì dell'Angelo (Pasquetta)", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_04_25", data: "2027-04-25", nome: "Festa della Liberazione", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_05_01", data: "2027-05-01", nome: "Festa dei Lavoratori", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_06_02", data: "2027-06-02", nome: "Festa della Repubblica", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_08_15", data: "2027-08-15", nome: "Ferragosto", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_10_04", data: "2027-10-04", nome: "San Francesco", tipo: "festivo_locale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_11_01", data: "2027-11-01", nome: "Tutti i Santi", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_12_08", data: "2027-12-08", nome: "Immacolata Concezione", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_12_25", data: "2027-12-25", nome: "Natale", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
    { id: "h_2027_12_26", data: "2027-12-26", nome: "Santo Stefano", tipo: "festivita_nazionale", orario: "", oreEffettive: null, oreScalate: null },
  ];
}


export function getDefaultHolidaysForYear(yearStr) {
  const y = String(yearStr || "");
  if (y === "2026") return createDefaultHolidays2026();
  if (y === "2027") return createDefaultHolidays2027();
  return [];
}

/**
 * Unisce le festività salvate per un anno con eventuali festività nazionali di default
 * mancanti (es. 04/10 San Francesco d'Assisi, L. 151/2025), senza duplicare date già presenti.
 */
export function mergeHolidaysWithDefaults(savedList, yearStr) {
  const base = Array.isArray(savedList) ? savedList : [];
  const defaults = getDefaultHolidaysForYear(yearStr);
  if (defaults.length === 0) return base;
  const existingDates = new Set(base.map((h) => h?.data).filter(Boolean));
  const missing = defaults.filter((d) => d.data && !existingDates.has(d.data));
  if (missing.length === 0) return base;
  return [...base, ...missing].sort((a, b) =>
    String(a.data || "").localeCompare(String(b.data || ""))
  );
}

export function createDefaultYearData(yearStr) {
  const y = String(yearStr);
  if (y === "2026") {
    return {
      dotazioni: {
        ferie_giorni: { valore: 15, fonte: "Foglio Ferie e Permessi 2026" },
        ferie_ore: { valore: 13, fonte: "Foglio Ferie e Permessi 2026" },
        ex_festivita: { valore: 33, fonte: "Foglio Ferie e Permessi 2026" },
        art_39: { valore: 10, fonte: "Foglio Ferie e Permessi 2026" },
        banca_ore: { valore: "", fonte: "Saldo gestito nello Step 20" },
        assenze_giustificate: { valore: "", fonte: "Non consumano nulla, vanno solo contate" },
      },
      festivita: createDefaultHolidays2026(),
    };
  }
  if (y === "2027") {
    return {
      dotazioni: {
        ferie_giorni: { valore: 18, fonte: "Dotazione dichiarata (da riconfermare a inizio 2027)" },
        ferie_ore: { valore: 16, fonte: "Dotazione dichiarata (da riconfermare a inizio 2027)" },
        ex_festivita: { valore: "", fonte: "" },
        art_39: { valore: "", fonte: "" },
        banca_ore: { valore: "", fonte: "" },
        assenze_giustificate: { valore: "", fonte: "Non consumano nulla, vanno solo contate" },
      },
      festivita: createDefaultHolidays2027(),
    };
  }
  return {
    dotazioni: {
      ferie_giorni: { valore: "", fonte: "" },
      ferie_ore: { valore: "", fonte: "" },
      ex_festivita: { valore: "", fonte: "" },
      art_39: { valore: "", fonte: "" },
      banca_ore: { valore: "", fonte: "" },
      assenze_giustificate: { valore: "", fonte: "Non consumano nulla, vanno solo contate" },
    },
    festivita: [],
  };
}

export function createInitialFerieConfig() {
  const scadenze = {};
  FERIE_CATEGORIES_META.forEach((c) => {
    scadenze[c.id] = {
      scadenza: c.defaultScadenza,
      riporto: c.defaultRiporto,
    };
  });

  return {
    anni: {
      "2026": createDefaultYearData("2026"),
      "2027": createDefaultYearData("2027"),
    },
    scadenze,
    orario: {
      lunGioOre: 8,
      lunGioMattina: "08:30-12:30",
      pausaOre: 1,
      lunGioPomeriggio: "13:30-17:30",
      venerdiOre: 5,
      venerdiOrario: "08:30-13:30",
      blocchi: {
        mattina: 4,
        pomeriggio: 4,
        venerdiIntero: 5,
        giornataIntera: 8,
      },
      arrotondaPerEccesso: true,
      notaArrotondamento:
        "Per i permessi a ore le ore SCALATE si arrotondano per eccesso all'ora intera (es. 08:30-12:00 = 3,5 ore effettive = 4 ore scalate).",
    },
  };
}

