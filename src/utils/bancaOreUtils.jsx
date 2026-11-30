export function createInitialBancaOreDoc() {
  return {
    ancora: {
      ore: 23,
      data: "2026-11-05",
      lottoAnno: 2026,
      nota: "Saldo di partenza ancorato",
    },
    ordineScalo: "scadenza_prima", // 'scadenza_prima' (FIFO) | 'recente_prima' (LIFO)
    accrediti: [
      {
        id: "acc_2026_11_06",
        data: "2026-11-06",
        ore: 0.75,
        lottoAnno: 2026,
        nota: "",
      },
      {
        id: "acc_2026_11_13",
        data: "2026-11-13",
        ore: 1.75,
        lottoAnno: 2026,
        nota: "",
      },
      {
        id: "acc_2026_11_25",
        data: "2026-11-25",
        ore: 2.5,
        lottoAnno: 2026,
        nota: "Allineamento al cartellino",
      },
      {
        id: "acc_2026_11_27",
        data: "2026-11-27",
        ore: 0.25,
        lottoAnno: 2026,
        nota: "",
      },
    ],
  };
}


/**
 * Unica funzione centrale per normalizzare il documento `ferie_banca_ore`
 * (garantisce che `ancora` e `accrediti` siano sempre coerenti tra Home e Ferie).
 */
export function mergeBancaOreDocWithDefaults(rawDoc) {
  const defaults = createInitialBancaOreDoc();
  if (!rawDoc || typeof rawDoc !== "object") return defaults;
  return {
    ...defaults,
    ...rawDoc,
    ancora: {
      ...defaults.ancora,
      ...(rawDoc.ancora || {}),
    },
    accrediti: Array.isArray(rawDoc.accrediti)
      ? rawDoc.accrediti
      : defaults.accrediti,
  };
}

function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export function formatOre(val) {
  const num = round2(val);
  return `${num.toLocaleString("it-IT", { maximumFractionDigits: 2 })} ore`;
}

/**
 * Calcola saldo banca ore (ancora + accrediti dopo ancora - usi Fatto dopo ancora),
 * saldo dopo pianificati, e ripartizione per lotti annui con scadenza al 31/12 dell'anno successivo.
 */
export function computeBancaOreState(bancaOreDoc, registroRecords = []) {
  const doc = bancaOreDoc || {};
  const ancora = doc.ancora || { ore: null, data: "", lottoAnno: null };
  const hasAncora =
    ancora.ore !== null &&
    ancora.ore !== undefined &&
    ancora.ore !== "" &&
    Number.isFinite(Number(ancora.ore)) &&
    Boolean(ancora.data);

  if (!hasAncora) {
    return {
      ancoraMissing: true,
      ancora: { ore: null, data: "", lottoAnno: null },
      ordineScalo: doc.ordineScalo || "scadenza_prima",
      sommaAccrediti: 0,
      sommaUsiFatti: 0,
      sommaUsiPianificati: 0,
      usiStoriciPreAncoraCount: 0,
      saldoAttuale: null,
      saldoDopoPianificati: null,
      lotti: [],
      lotWarnings: ["Ancora Banca Ore da definire in Impostazioni."],
    };
  }

  const anchorDate = String(ancora.data);
  const anchorOre = Number(ancora.ore);
  const anchorYear = Number(ancora.lottoAnno || anchorDate.slice(0, 4));
  const ordineScalo = doc.ordineScalo || "scadenza_prima";

  const accrediti = Array.isArray(doc.accrediti) ? doc.accrediti : [];

  // Accrediti validi dopo l'ancora (strettamente > anchorDate; se data == anchorDate lo consideriamo post-ancora solo se esplicitamente inserito)
  const accreditiDopoAncora = accrediti.filter(
    (a) => String(a.data || "") > anchorDate
  );

  // Usi della banca ore dal Registro (categoria === 'banca_ore')
  const allBancaOreUses = registroRecords.filter(
    (r) => r.categoria === "banca_ore"
  );

  const usiStoriciPreAncora = allBancaOreUses.filter(
    (r) => String(r.data || "") <= anchorDate
  );

  const usiFattiDopoAncora = allBancaOreUses.filter(
    (r) => String(r.data || "") > anchorDate && r.stato === "Fatto"
  );

  const usiPianificatiDopoAncora = allBancaOreUses.filter(
    (r) => String(r.data || "") > anchorDate && r.stato === "Pianificato"
  );

  const sommaAccrediti = round2(
    accreditiDopoAncora.reduce((sum, a) => sum + (Number(a.ore) || 0), 0)
  );
  const sommaUsiFatti = round2(
    usiFattiDopoAncora.reduce((sum, r) => sum + (Number(r.quantita) || 0), 0)
  );
  const sommaUsiPianificati = round2(
    usiPianificatiDopoAncora.reduce((sum, r) => sum + (Number(r.quantita) || 0), 0)
  );

  const saldoAttuale = round2(anchorOre + sommaAccrediti - sommaUsiFatti);
  const saldoDopoPianificati = round2(saldoAttuale - sommaUsiPianificati);

  // --- COSTRUZIONE LOTTI ANNUI ---
  const lotMap = new Map();
  const addToLot = (yearNum, hours) => {
    const yr = Number(yearNum);
    if (!Number.isFinite(yr)) return;
    if (!lotMap.has(yr)) {
      lotMap.set(yr, {
        anno: yr,
        scadenzaIso: `${yr + 1}-12-31`,
        scadenzaLabel: `31/12/${yr + 1}`,
        maturato: 0,
        usatoFatto: 0,
        usatoPianificato: 0,
        residuoAttuale: 0,
        residuoDopoPianificati: 0,
        warning: null,
      });
    }
    const lot = lotMap.get(yr);
    lot.maturato = round2(lot.maturato + Number(hours || 0));
  };

  // L'ancora alimenta il suo lotto di maturazione
  addToLot(anchorYear, anchorOre);

  // Ogni accredito dopo l'ancora alimenta il lotto del proprio anno di maturazione
  accreditiDopoAncora.forEach((a) => {
    const yr = Number(a.lottoAnno || String(a.data || "").slice(0, 4) || anchorYear);
    addToLot(yr, a.ore);
  });

  // Ordina i lotti secondo la regola di scalo (default: scadenza_prima = FIFO)
  const sortedLots = Array.from(lotMap.values()).sort((a, b) =>
    ordineScalo === "recente_prima" ? b.anno - a.anno : a.anno - b.anno
  );

  // 1. Scala gli usi FATTI dai lotti
  let remFatti = sommaUsiFatti;
  for (const lot of sortedLots) {
    const take = Math.min(lot.maturato, remFatti);
    lot.usatoFatto = round2(take);
    lot.residuoAttuale = round2(lot.maturato - lot.usatoFatto);
    remFatti = round2(remFatti - take);
  }
  // Se gli usi superano tutti i lotti, sottrai l'eccesso dall'ultimo lotto
  if (remFatti > 0 && sortedLots.length > 0) {
    const lastLot = sortedLots[sortedLots.length - 1];
    lastLot.usatoFatto = round2(lastLot.usatoFatto + remFatti);
    lastLot.residuoAttuale = round2(lastLot.residuoAttuale - remFatti);
  }

  // 2. Scala gli usi PIANIFICATI dal residuo attuale dei lotti
  let remPian = sommaUsiPianificati;
  for (const lot of sortedLots) {
    const avail = Math.max(0, lot.residuoAttuale);
    const take = Math.min(avail, remPian);
    lot.usatoPianificato = round2(take);
    lot.residuoDopoPianificati = round2(lot.residuoAttuale - lot.usatoPianificato);
    remPian = round2(remPian - take);
  }
  if (remPian > 0 && sortedLots.length > 0) {
    const lastLot = sortedLots[sortedLots.length - 1];
    lastLot.usatoPianificato = round2(lastLot.usatoPianificato + remPian);
    lastLot.residuoDopoPianificati = round2(lastLot.residuoDopoPianificati - remPian);
  }

  // 3. Controllo avvisi scadenza entro 2 mesi per ogni lotto
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const twoMonths = new Date(today);
  twoMonths.setMonth(twoMonths.getMonth() + 2);

  const lotWarnings = [];
  // Riordina i lotti in ordine cronologico (dal più vecchio al più recente) per la visualizzazione
  const displayLots = [...sortedLots].sort((a, b) => a.anno - b.anno);
  for (const lot of displayLots) {
    const expDate = new Date(lot.anno + 1, 11, 31, 23, 59, 59);
    if (lot.residuoDopoPianificati > 0) {
      if (expDate >= today && expDate <= twoMonths) {
        lot.warning = `Lotto ${lot.anno} in scadenza il ${lot.scadenzaLabel} (entro 2 mesi): restano ${formatOre(
          lot.residuoDopoPianificati
        )} non pianificate.`;
        lotWarnings.push(lot.warning);
      } else if (expDate < today) {
        lot.warning = `Lotto ${lot.anno} scaduto il ${lot.scadenzaLabel} con residuo ${formatOre(
          lot.residuoDopoPianificati
        )}.`;
        lotWarnings.push(lot.warning);
      }
    }
  }

  return {
    ancora: {
      ore: anchorOre,
      data: anchorDate,
      lottoAnno: anchorYear,
      nota: ancora.nota || "",
    },
    ordineScalo,
    accreditiDopoAncora,
    usiStoriciPreAncoraCount: usiStoriciPreAncora.length,
    sommaAccrediti,
    sommaUsiFatti,
    sommaUsiPianificati,
    saldoAttuale,
    saldoDopoPianificati,
    lotti: displayLots,
    lotWarnings,
  };
}


