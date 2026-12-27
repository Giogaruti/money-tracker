import { doc, getDoc, setDoc, deleteField, Timestamp } from "firebase/firestore";
import { userQuery, userConfigDoc, userCheckinDocId } from "./userScope";
import { getAuthorName, resolveAuthorDisplay } from "./authUser";
import { createDefaultYearData, mergeHolidaysWithDefaults, FERIE_CATEGORIES_META } from "./ferieUtils";
import { mergeBancaOreDocWithDefaults } from "./bancaOreUtils";

export function hasParamValue(val) {
  if (val === "" || val === null || val === undefined) return false;
  if (typeof val === "number" && Number.isNaN(val)) return false;
  return true;
}

export function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export function createInitialAppParams() {
  const y2026 = createDefaultYearData("2026");
  const y2027 = createDefaultYearData("2027");

  return {
    schemaVersion: 2,
    stipendio: {
      stipendioNetto: {
        valore: 2000,
        valorePrecedente: 2000,
        unita: "EUR",
        decorrenza: "2026-10-01",
        nota: "Stipendio netto mensile",
      },
      mensilitaExtra: [
        {
          id: "extra_13esima_2026",
          nome: "13esima",
          importo: 1400,
          data: "2026-12-15",
          quotaDeposito: 1000,
          quotaRegaliSfizi: 400,
          nota: "1.000 EUR al deposito, 400 EUR regali e sfizi",
        },
        {
          id: "extra_14esima_2027",
          nome: "14esima",
          importo: 2000,
          data: "2027-06-15",
          quotaDeposito: 2000,
          quotaRegaliSfizi: 0,
          nota: "Tutta al deposito",
        },
      ],
    },
    risparmio: {
      pacMensileTotale: {
        valore: 800,
        valorePrecedente: 800,
        unita: "EUR",
        decorrenza: "2026-10-01",
        nota: "PAC mensile totale",
      },
      pacRipartizioni: [
        {
          id: "pac_sched_2026_10",
          decorrenza: "2026-10-01",
          nota: "Ripartizione attuale",
          strumenti: [
            { nome: "Core Stoxx Europe 600", importo: 500 },
            { nome: "MSCI Emerging Markets", importo: 300 },
          ],
        },
        {
          id: "pac_sched_2026_12",
          decorrenza: "2026-12-01",
          nota: "Da dicembre 2026 (da aggiornare quando confermati)",
          strumenti: [
            { nome: "Vanguard FTSE All-World", importo: 500 },
            { nome: "Core Stoxx Europe 600", importo: 300 },
          ],
        },
      ],
      versamentoDeposito: {
        valore: 500,
        valorePrecedente: 500,
        unita: "EUR",
        decorrenza: "2026-10-01",
        nota: "Versamento mensile al conto deposito",
      },
      interesseDeposito: {
        valore: 2,
        valorePrecedente: 2,
        unita: "%",
        decorrenza: "2026-10-01",
        nota: "Interesse annuo lordo del deposito",
      },
      etfVersatiIniziali: {
        valore: 5600,
        unita: "EUR",
        decorrenza: "2026-11-30",
        nota: "ETF versati stimati fino a novembre 2026",
      },
      obiettivoEstateMin: {
        valore: 3000,
        unita: "EUR",
        decorrenza: "",
        nota: "Obiettivo estate minimo sul deposito",
      },
      obiettivoEstateMax: {
        valore: 4000,
        unita: "EUR",
        decorrenza: "",
        nota: "Obiettivo estate massimo sul deposito",
      },
      meseFinaleProiezione: {
        valore: "2027-07",
        unita: "data",
        decorrenza: "",
        nota: "Mese finale della proiezione (YYYY-MM, es. luglio 2027)",
      },
    },
    budget: {
      budgetLiberoForzato: {
        attivo: false,
        valore: 700,
        valorePrecedente: 700,
        unita: "EUR",
        decorrenza: "2026-10-01",
        nota: "Se non forzato, calcolato = stipendio - PAC - deposito",
      },
      sogliaSemaforoMargine: {
        valore: 50,
        unita: "EUR",
        decorrenza: "",
        nota: "Margine minimo per semaforo verde (dentro con margine)",
      },
      busteExtra: [
        {
          id: "busta_regali_dic_2026",
          nome: "Regali dicembre",
          tetto: 400,
          dataInizio: "2026-11-30",
          dataFine: "2026-12-31",
          nota: "Quota 13esima separata dal budget mensile",
        },
      ],
      checkinGiornoOra: {
        valore: "Venerdì dopo pranzo",
        unita: "testo",
        decorrenza: "",
        nota: "Giorno e ora abituale del check-in settimanale",
      },
    },
    ferie: {
      dotazioniPerAnno: {
        "2026": {
          ferie_giorni: { valore: 15, unita: "giorni", decorrenza: "2026-01-01", nota: "Foglio Ferie e Permessi 2026" },
          ferie_ore: { valore: 13, unita: "ore", decorrenza: "2026-01-01", nota: "Foglio Ferie e Permessi 2026" },
          ex_festivita: { valore: 33, unita: "ore", decorrenza: "2026-01-01", nota: "Foglio Ferie e Permessi 2026" },
          art_39: { valore: 10, unita: "ore", decorrenza: "2026-01-01", nota: "Foglio Ferie e Permessi 2026" },
        },
        "2027": {
          ferie_giorni: { valore: 18, unita: "giorni", decorrenza: "2027-01-01", nota: "Da riconfermare a inizio 2027" },
          ferie_ore: { valore: 16, unita: "ore", decorrenza: "2027-01-01", nota: "Da riconfermare a inizio 2027" },
          ex_festivita: { valore: "", unita: "ore", decorrenza: "2027-01-01", nota: "Da definire" },
          art_39: { valore: "", unita: "ore", decorrenza: "2027-01-01", nota: "Da definire" },
        },
      },
      limiteRiportoGiorni: {
        valore: 5,
        unita: "giorni",
        decorrenza: "",
        nota: "Massimo riporto al 31/12 per ferie in giorni",
      },
      sogliaAvvisoScadenzaMesi: {
        valore: 2,
        unita: "mesi",
        decorrenza: "",
        nota: "Anticipo avviso scadenza nel cruscotto ferie",
      },
      scadenzePerCategoria: FERIE_CATEGORIES_META.reduce((acc, c) => {
        acc[c.id] = {
          scadenza: c.defaultScadenza,
          riporto: c.defaultRiporto,
        };
        return acc;
      }, {}),
    },
    orario: {
      lunGioOre: {
        valore: 8,
        unita: "ore",
        decorrenza: "",
        nota: "Ore giornaliere lunedì-giovedì (08:30-12:30 / 13:30-17:30)",
      },
      venerdiOre: {
        valore: 5,
        unita: "ore",
        decorrenza: "",
        nota: "Ore venerdì (08:30-13:30)",
      },
      bloccoMattina: {
        valore: 4,
        unita: "ore",
        decorrenza: "",
        nota: "Blocco permesso mattina",
      },
      bloccoPomeriggio: {
        valore: 4,
        unita: "ore",
        decorrenza: "",
        nota: "Blocco permesso pomeriggio",
      },
      bloccoVenerdiIntero: {
        valore: 5,
        unita: "ore",
        decorrenza: "",
        nota: "Blocco permesso venerdì intero",
      },
      bloccoGiornataIntera: {
        valore: 8,
        unita: "ore",
        decorrenza: "",
        nota: "Blocco permesso giornata intera lun-gio",
      },
      arrotondaPerEccesso: {
        valore: true,
        unita: "regola",
        decorrenza: "",
        nota: "Arrotonda per eccesso all'ora intera (es. 3,5h effettive -> 4h scalate)",
      },
      festivitaPerAnno: {
        "2026": y2026.festivita,
        "2027": y2027.festivita,
      },
    },
    bancaOre: {
      ancoraOre: {
        valore: 23,
        unita: "ore",
        decorrenza: "2026-11-05",
        nota: "Saldo di partenza ancorato al cartellino",
      },
      durataLotti: {
        valore: "31/12 dell'anno successivo",
        unita: "regola",
        decorrenza: "",
        nota: "Ogni lotto annuo scade il 31/12 dell'anno dopo",
      },
      ordineScalo: {
        valore: "scadenza_prima",
        unita: "regola",
        decorrenza: "",
        nota: "Ordine di consumo lotti: chi scade prima (FIFO) o più recente prima",
      },
    },
    storico: [],
  };
}

export function mergeAppParamsWithDefaults(saved) {
  const defaults = createInitialAppParams();
  if (!saved || typeof saved !== "object") return defaults;

  return {
    ...defaults,
    ...saved,
    stipendio: {
      ...defaults.stipendio,
      ...(saved.stipendio || {}),
      stipendioNetto: {
        ...defaults.stipendio.stipendioNetto,
        ...(saved.stipendio?.stipendioNetto || {}),
      },
      mensilitaExtra: Array.isArray(saved.stipendio?.mensilitaExtra)
        ? saved.stipendio.mensilitaExtra
        : defaults.stipendio.mensilitaExtra,
    },
    risparmio: {
      ...defaults.risparmio,
      ...(saved.risparmio || {}),
      pacMensileTotale: {
        ...defaults.risparmio.pacMensileTotale,
        ...(saved.risparmio?.pacMensileTotale || {}),
      },
      pacRipartizioni: Array.isArray(saved.risparmio?.pacRipartizioni)
        ? saved.risparmio.pacRipartizioni
        : defaults.risparmio.pacRipartizioni,
      versamentoDeposito: {
        ...defaults.risparmio.versamentoDeposito,
        ...(saved.risparmio?.versamentoDeposito || {}),
      },
      interesseDeposito: {
        ...defaults.risparmio.interesseDeposito,
        ...(saved.risparmio?.interesseDeposito || {}),
      },
      etfVersatiIniziali: {
        ...defaults.risparmio.etfVersatiIniziali,
        ...(saved.risparmio?.etfVersatiIniziali || {}),
      },
      obiettivoEstateMin: {
        ...defaults.risparmio.obiettivoEstateMin,
        ...(saved.risparmio?.obiettivoEstateMin || {}),
      },
      obiettivoEstateMax: {
        ...defaults.risparmio.obiettivoEstateMax,
        ...(saved.risparmio?.obiettivoEstateMax || {}),
      },
      meseFinaleProiezione: {
        ...defaults.risparmio.meseFinaleProiezione,
        ...(saved.risparmio?.meseFinaleProiezione || {}),
      },
    },
    budget: {
      ...defaults.budget,
      ...(saved.budget || {}),
      budgetLiberoForzato: {
        ...defaults.budget.budgetLiberoForzato,
        ...(saved.budget?.budgetLiberoForzato || {}),
      },
      sogliaSemaforoMargine: {
        ...defaults.budget.sogliaSemaforoMargine,
        ...(saved.budget?.sogliaSemaforoMargine || {}),
      },
      busteExtra: Array.isArray(saved.budget?.busteExtra)
        ? saved.budget.busteExtra
        : defaults.budget.busteExtra,
      checkinGiornoOra: {
        ...defaults.budget.checkinGiornoOra,
        ...(saved.budget?.checkinGiornoOra || {}),
      },
    },
    ferie: {
      ...defaults.ferie,
      ...(saved.ferie || {}),
      dotazioniPerAnno: {
        ...defaults.ferie.dotazioniPerAnno,
        ...(saved.ferie?.dotazioniPerAnno || {}),
      },
      limiteRiportoGiorni: {
        ...defaults.ferie.limiteRiportoGiorni,
        ...(saved.ferie?.limiteRiportoGiorni || {}),
      },
      sogliaAvvisoScadenzaMesi: {
        ...defaults.ferie.sogliaAvvisoScadenzaMesi,
        ...(saved.ferie?.sogliaAvvisoScadenzaMesi || {}),
      },
      scadenzePerCategoria: {
        ...defaults.ferie.scadenzePerCategoria,
        ...(saved.ferie?.scadenzePerCategoria || {}),
      },
    },
    orario: {
      ...defaults.orario,
      ...(saved.orario || {}),
      lunGioOre: { ...defaults.orario.lunGioOre, ...(saved.orario?.lunGioOre || {}) },
      venerdiOre: { ...defaults.orario.venerdiOre, ...(saved.orario?.venerdiOre || {}) },
      bloccoMattina: { ...defaults.orario.bloccoMattina, ...(saved.orario?.bloccoMattina || {}) },
      bloccoPomeriggio: { ...defaults.orario.bloccoPomeriggio, ...(saved.orario?.bloccoPomeriggio || {}) },
      bloccoVenerdiIntero: { ...defaults.orario.bloccoVenerdiIntero, ...(saved.orario?.bloccoVenerdiIntero || {}) },
      bloccoGiornataIntera: { ...defaults.orario.bloccoGiornataIntera, ...(saved.orario?.bloccoGiornataIntera || {}) },
      arrotondaPerEccesso: { ...defaults.orario.arrotondaPerEccesso, ...(saved.orario?.arrotondaPerEccesso || {}) },
      festivitaPerAnno: {
        ...defaults.orario.festivitaPerAnno,
        ...(saved.orario?.festivitaPerAnno || {}),
      },
    },
    bancaOre: {
      ...defaults.bancaOre,
      ...(saved.bancaOre || {}),
      ancoraOre: { ...defaults.bancaOre.ancoraOre, ...(saved.bancaOre?.ancoraOre || {}) },
      durataLotti: { ...defaults.bancaOre.durataLotti, ...(saved.bancaOre?.durataLotti || {}) },
      ordineScalo: { ...defaults.bancaOre.ordineScalo, ...(saved.bancaOre?.ordineScalo || {}) },
    },
    storico: Array.isArray(saved.storico) ? saved.storico : [],
  };
}

export function getNumericParamForMonth(paramObj, monthKey = null) {
  if (!paramObj || typeof paramObj !== "object") return null;
  const decMonth = paramObj.decorrenza ? String(paramObj.decorrenza).slice(0, 7) : "";
  const usePrevious = Boolean(monthKey && decMonth && String(monthKey) < decMonth);
  const raw = usePrevious ? paramObj.valorePrecedente : paramObj.valore;
  if (!hasParamValue(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function getCurrentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function getBudgetLiberoForMonth(params, monthKey = getCurrentMonthKey()) {
  if (!params) return { calcolato: null, isForzato: false, effettivo: null };
  const p = params;
  const isForzato = Boolean(p.budget?.budgetLiberoForzato?.attivo);

  const stip = getNumericParamForMonth(p.stipendio?.stipendioNetto, monthKey);
  const pac = getNumericParamForMonth(p.risparmio?.pacMensileTotale, monthKey);
  const dep = getNumericParamForMonth(p.risparmio?.versamentoDeposito, monthKey);

  const calcolato =
    stip !== null && pac !== null && dep !== null ? round2(stip - pac - dep) : null;

  if (isForzato) {
    const forzato = getNumericParamForMonth(p.budget?.budgetLiberoForzato, monthKey);
    return { calcolato, isForzato: true, effettivo: forzato };
  }
  return { calcolato, isForzato: false, effettivo: calcolato };
}

export function computeBudgetLibero(params, monthKey = getCurrentMonthKey()) {
  const p = mergeAppParamsWithDefaults(params);
  return getBudgetLiberoForMonth(p, monthKey);
}

export function getSogliaSemaforo(params) {
  const raw = params?.budget?.sogliaSemaforoMargine?.valore;
  if (!hasParamValue(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function getFerieLimiteRiporto(params) {
  const raw = params?.ferie?.limiteRiportoGiorni?.valore;
  if (!hasParamValue(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function getFerieSogliaScadenzaMesi(params) {
  const raw = params?.ferie?.sogliaAvvisoScadenzaMesi?.valore;
  if (!hasParamValue(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function generateMonthRange(startMonthKey, endMonthKey) {
  if (!startMonthKey || !endMonthKey) return [];
  const [sy, sm] = String(startMonthKey).split("-").map(Number);
  const [ey, em] = String(endMonthKey).split("-").map(Number);
  if (!sy || !sm || !ey || !em) return [];

  const list = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 60) {
    guard++;
    const key = `${y}-${String(m).padStart(2, "0")}`;
    const d = new Date(y, m - 1, 1);
    const label = d.toLocaleDateString("it-IT", { month: "long", year: "numeric" });
    list.push({
      key,
      year: y,
      monthIdx: m - 1,
      label: label.charAt(0).toUpperCase() + label.slice(1),
    });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return list;
}

export function buildFerieConfigFromAppParams(baseFerieConfig, appParams) {
  if (!appParams) return baseFerieConfig;
  const base = baseFerieConfig || {};
  const years = new Set([
    ...Object.keys(base.anni || {}),
    ...Object.keys(appParams.ferie?.dotazioniPerAnno || {}),
    ...Object.keys(appParams.orario?.festivitaPerAnno || {}),
  ]);

  const anni = {};
  years.forEach((yr) => {
    const baseYear = base.anni?.[yr] || {};
    const paramDot = appParams.ferie?.dotazioniPerAnno?.[yr];
    const dotazioni = paramDot
      ? {
          ferie_giorni: {
            valore: paramDot.ferie_giorni?.valore ?? "",
            fonte: paramDot.ferie_giorni?.nota || "",
          },
          ferie_ore: {
            valore: paramDot.ferie_ore?.valore ?? "",
            fonte: paramDot.ferie_ore?.nota || "",
          },
          ex_festivita: {
            valore: paramDot.ex_festivita?.valore ?? "",
            fonte: paramDot.ex_festivita?.nota || "",
          },
          art_39: {
            valore: paramDot.art_39?.valore ?? "",
            fonte: paramDot.art_39?.nota || "",
          },
          banca_ore: { valore: "", fonte: "Gestita a differenza e lotti" },
          assenze_giustificate: { valore: "", fonte: "Solo conteggio eventi" },
        }
      : baseYear.dotazioni || {};

    const rawFestivita = Array.isArray(appParams.orario?.festivitaPerAnno?.[yr])
      ? appParams.orario.festivitaPerAnno[yr]
      : baseYear.festivita || [];
    const festivita = mergeHolidaysWithDefaults(rawFestivita, yr);

    anni[yr] = { dotazioni, festivita };
  });

  const o = appParams.orario || {};
  return {
    ...base,
    anni,
    scadenze: {
      ...(base.scadenze || {}),
      ...(appParams.ferie?.scadenzePerCategoria || {}),
    },
    limiteRiportoGiorni: getFerieLimiteRiporto(appParams),
    sogliaAvvisoScadenzaMesi: getFerieSogliaScadenzaMesi(appParams),
    orario: {
      ...(base.orario || {}),
      lunGioOre: hasParamValue(o.lunGioOre?.valore) ? Number(o.lunGioOre.valore) : null,
      venerdiOre: hasParamValue(o.venerdiOre?.valore) ? Number(o.venerdiOre.valore) : null,
      arrotondaPerEccesso: Boolean(o.arrotondaPerEccesso?.valore ?? true),
      blocchi: {
        mattina: hasParamValue(o.bloccoMattina?.valore) ? Number(o.bloccoMattina.valore) : null,
        pomeriggio: hasParamValue(o.bloccoPomeriggio?.valore) ? Number(o.bloccoPomeriggio.valore) : null,
        venerdiIntero: hasParamValue(o.bloccoVenerdiIntero?.valore) ? Number(o.bloccoVenerdiIntero.valore) : null,
        giornataIntera: hasParamValue(o.bloccoGiornataIntera?.valore) ? Number(o.bloccoGiornataIntera.valore) : null,
      },
    },
  };
}

export function buildBancaOreDocFromAppParams(baseBancaOreDoc, appParams) {
  const normalizedBase = mergeBancaOreDocWithDefaults(baseBancaOreDoc);
  if (!appParams?.bancaOre) return normalizedBase;
  const bo = appParams.bancaOre;
  const rawOre = bo.ancoraOre?.valore;
  const rawData = bo.ancoraOre?.decorrenza || "";
  return {
    ...normalizedBase,
    ancora: {
      ore: hasParamValue(rawOre) ? Number(rawOre) : null,
      data: rawData,
      lottoAnno: rawData ? Number(String(rawData).slice(0, 4)) : null,
      nota: bo.ancoraOre?.nota || "",
    },
    durataLotti: bo.durataLotti?.valore || "",
    ordineScalo: bo.ordineScalo?.valore || "scadenza_prima",
  };
}

export async function loadOrMigrateAppParams(db, user) {
  const ref = userConfigDoc(db, "settings", user.uid, "app_params");
  const snap = await getDoc(ref);
  if (snap.exists()) {
    return mergeAppParamsWithDefaults(snap.data());
  }

  const initial = createInitialAppParams();

  try {
    const [sharedSnap, pianoSnap, budgetSnap, ferieSnap, boSnap] = await Promise.all([
      getDoc(userConfigDoc(db, "settings", user.uid, "shared")),
      getDoc(userConfigDoc(db, "settings", user.uid, "piano")),
      getDoc(userConfigDoc(db, "settings", user.uid, "budget_mensile")),
      getDoc(userConfigDoc(db, "ferie_config", user.uid)),
      getDoc(userConfigDoc(db, "ferie_banca_ore", user.uid)),
    ]);

    if (sharedSnap.exists()) {
      const sd = sharedSnap.data();
      if (hasParamValue(sd?.monthlyBudget) && Number.isFinite(Number(sd.monthlyBudget))) {
        initial.budget.budgetLiberoForzato = {
          attivo: true,
          valore: Number(sd.monthlyBudget),
          valorePrecedente: Number(sd.monthlyBudget),
          unita: "EUR",
          decorrenza: "2026-10-01",
          nota: "Migrato una volta da settings.monthlyBudget",
        };
        const migNow = Timestamp.now();
        const migAuthor = getAuthorName(user);
        await setDoc(
          userConfigDoc(db, "settings", user.uid, "shared_backup_monthlyBudget"),
          {
            backedUpAt: migNow,
            monthlyBudget: Number(sd.monthlyBudget),
            creato_da: user.uid,
            autore_nome: migAuthor,
          },
          { merge: true }
        );
        await setDoc(
          userConfigDoc(db, "settings", user.uid, "shared"),
          { monthlyBudget: deleteField(), creato_da: user.uid, autore_nome: migAuthor, updatedAt: migNow },
          { merge: true }
        );
      }
    }

    if (pianoSnap.exists()) {
      const pd = pianoSnap.data();
      if (pd.stipendio?.value !== undefined) {
        initial.stipendio.stipendioNetto.valore = Number(pd.stipendio.value);
        initial.stipendio.stipendioNetto.valorePrecedente = Number(pd.stipendio.value);
        if (pd.stipendio.decorrenza) initial.stipendio.stipendioNetto.decorrenza = pd.stipendio.decorrenza;
        if (pd.stipendio.nota) initial.stipendio.stipendioNetto.nota = pd.stipendio.nota;
      }
      if (Array.isArray(pd.entrateExtra?.items) && pd.entrateExtra.items.length > 0) {
        initial.stipendio.mensilitaExtra = pd.entrateExtra.items.map((it) => ({
          id: it.id || `extra_${Date.now()}`,
          nome: it.nome || "Extra",
          importo: Number(it.importoTotale || 0),
          data: it.data || "",
          quotaDeposito: Number(it.quotaDeposito || 0),
          quotaRegaliSfizi: Math.max(
            0,
            round2(Number(it.importoTotale || 0) - Number(it.quotaDeposito || 0))
          ),
          nota: it.nota || "",
        }));
      }
      if (pd.pacMensile?.value !== undefined) {
        initial.risparmio.pacMensileTotale.valore = Number(pd.pacMensile.value);
        initial.risparmio.pacMensileTotale.valorePrecedente = Number(pd.pacMensile.value);
      }
      if (Array.isArray(pd.pacMensile?.ripartizioni) && pd.pacMensile.ripartizioni.length > 0) {
        initial.risparmio.pacRipartizioni = pd.pacMensile.ripartizioni.map((r, idx) => ({
          id: `pac_mig_${idx}`,
          decorrenza: r.dal ? `${r.dal}-01` : "2026-10-01",
          nota: r.label || "",
          strumenti: Array.isArray(r.strumenti) ? r.strumenti : [],
        }));
      }
      if (pd.versamentoDeposito?.value !== undefined) {
        initial.risparmio.versamentoDeposito.valore = Number(pd.versamentoDeposito.value);
        initial.risparmio.versamentoDeposito.valorePrecedente = Number(pd.versamentoDeposito.value);
      }
      if (pd.interesseDeposito?.value !== undefined) {
        initial.risparmio.interesseDeposito.valore = Number(pd.interesseDeposito.value);
        initial.risparmio.interesseDeposito.valorePrecedente = Number(pd.interesseDeposito.value);
      }
      if (pd.etfVersatiIniziali?.value !== undefined) {
        initial.risparmio.etfVersatiIniziali.valore = Number(pd.etfVersatiIniziali.value);
      }
    }

    if (budgetSnap.exists()) {
      const bd = budgetSnap.data();
      if (Array.isArray(bd.busteExtra) && bd.busteExtra.length > 0) {
        initial.budget.busteExtra = bd.busteExtra;
      }
    }

    if (ferieSnap.exists()) {
      const fd = ferieSnap.data();
      if (fd.anni) {
        Object.entries(fd.anni).forEach(([yr, yObj]) => {
          if (yObj?.dotazioni) {
            initial.ferie.dotazioniPerAnno[yr] = {
              ferie_giorni: {
                valore: yObj.dotazioni.ferie_giorni?.valore ?? "",
                unita: "giorni",
                decorrenza: `${yr}-01-01`,
                nota: yObj.dotazioni.ferie_giorni?.fonte || "",
              },
              ferie_ore: {
                valore: yObj.dotazioni.ferie_ore?.valore ?? "",
                unita: "ore",
                decorrenza: `${yr}-01-01`,
                nota: yObj.dotazioni.ferie_ore?.fonte || "",
              },
              ex_festivita: {
                valore: yObj.dotazioni.ex_festivita?.valore ?? "",
                unita: "ore",
                decorrenza: `${yr}-01-01`,
                nota: yObj.dotazioni.ex_festivita?.fonte || "",
              },
              art_39: {
                valore: yObj.dotazioni.art_39?.valore ?? "",
                unita: "ore",
                decorrenza: `${yr}-01-01`,
                nota: yObj.dotazioni.art_39?.fonte || "",
              },
            };
          }
          if (Array.isArray(yObj?.festivita)) {
            initial.orario.festivitaPerAnno[yr] = yObj.festivita;
          }
        });
      }
      if (fd.scadenze) {
        initial.ferie.scadenzePerCategoria = {
          ...initial.ferie.scadenzePerCategoria,
          ...fd.scadenze,
        };
      }
      if (fd.orario) {
        if (fd.orario.lunGioOre !== undefined) initial.orario.lunGioOre.valore = Number(fd.orario.lunGioOre);
        if (fd.orario.venerdiOre !== undefined) initial.orario.venerdiOre.valore = Number(fd.orario.venerdiOre);
        if (fd.orario.blocchi?.mattina !== undefined) initial.orario.bloccoMattina.valore = Number(fd.orario.blocchi.mattina);
        if (fd.orario.blocchi?.pomeriggio !== undefined) initial.orario.bloccoPomeriggio.valore = Number(fd.orario.blocchi.pomeriggio);
        if (fd.orario.blocchi?.venerdiIntero !== undefined) initial.orario.bloccoVenerdiIntero.valore = Number(fd.orario.blocchi.venerdiIntero);
        if (fd.orario.blocchi?.giornataIntera !== undefined) initial.orario.bloccoGiornataIntera.valore = Number(fd.orario.blocchi.giornataIntera);
        if (fd.orario.arrotondaPerEccesso !== undefined) initial.orario.arrotondaPerEccesso.valore = Boolean(fd.orario.arrotondaPerEccesso);
      }
    }

    if (boSnap.exists()) {
      const bo = boSnap.data();
      if (bo.ancora?.ore !== undefined) initial.bancaOre.ancoraOre.valore = Number(bo.ancora.ore);
      if (bo.ancora?.data) initial.bancaOre.ancoraOre.decorrenza = bo.ancora.data;
      if (bo.ordineScalo) initial.bancaOre.ordineScalo.valore = bo.ordineScalo;
    }
  } catch (err) {
    console.error("Avviso migrazione iniziale app_params:", err);
  }

  const now = Timestamp.now();
  const author = getAuthorName(user);
  const toSave = {
    ...initial,
    creato_da: user.uid, autore_nome: author,
    updatedAt: now,
    storico: [
      {
        at: new Date().toISOString(),
        autore: author,
        nota: "Inizializzazione automatica parametri",
      },
    ],
  };

  await setDoc(ref, toSave, { merge: true });
  return toSave;
}

export async function saveAppParamsAndSync(db, params, user, changeNote = "Aggiornamento parametri") {
  const now = Timestamp.now();
  const author = getAuthorName(user);
  const nowIso = new Date().toISOString();

  const existingHistory = Array.isArray(params.storico) ? params.storico : [];
  const nextHistory = [
    { at: nowIso, autore: author, nota: changeNote },
    ...existingHistory,
  ].slice(0, 20);

  const payload = {
    ...params,
    creato_da: user.uid, autore_nome: author,
    updatedAt: now,
    storico: nextHistory,
  };

  await setDoc(userConfigDoc(db, "settings", user.uid, "app_params"), payload, { merge: true });

  // Rimuove il campo legacy monthlyBudget dal documento shared (unica fonte: app_params)
  await setDoc(
    userConfigDoc(db, "settings", user.uid, "shared"),
    { monthlyBudget: deleteField(), creato_da: user.uid, autore_nome: author, updatedAt: now },
    { merge: true }
  );

  // Sync 2: settings/piano
  await setDoc(
    userConfigDoc(db, "settings", user.uid, "piano"),
    {
      stipendio: {
        value: payload.stipendio.stipendioNetto.valore,
        decorrenza: payload.stipendio.stipendioNetto.decorrenza || "",
        nota: payload.stipendio.stipendioNetto.nota || "",
      },
      pacMensile: {
        value: payload.risparmio.pacMensileTotale.valore,
        decorrenza: payload.risparmio.pacMensileTotale.decorrenza || "",
        nota: payload.risparmio.pacMensileTotale.nota || "",
        ripartizioni: (payload.risparmio.pacRipartizioni || []).map((r) => ({
          dal: String(r.decorrenza || "").slice(0, 7),
          label: r.nota || r.decorrenza || "",
          strumenti: r.strumenti || [],
        })),
      },
      versamentoDeposito: {
        value: payload.risparmio.versamentoDeposito.valore,
        decorrenza: payload.risparmio.versamentoDeposito.decorrenza || "",
        nota: payload.risparmio.versamentoDeposito.nota || "",
      },
      interesseDeposito: {
        value: payload.risparmio.interesseDeposito.valore,
        decorrenza: payload.risparmio.interesseDeposito.decorrenza || "",
        nota: payload.risparmio.interesseDeposito.nota || "",
      },
      etfVersatiIniziali: {
        value: payload.risparmio.etfVersatiIniziali.valore,
        decorrenza: payload.risparmio.etfVersatiIniziali.decorrenza || "",
        nota: payload.risparmio.etfVersatiIniziali.nota || "",
      },
      entrateExtra: {
        items: (payload.stipendio.mensilitaExtra || []).map((it) => ({
          id: it.id,
          nome: it.nome,
          data: it.data,
          importoTotale: Number(it.importo || 0),
          quotaDeposito: Number(it.quotaDeposito || 0),
          nota: it.nota || "",
        })),
      },
      creato_da: user.uid, autore_nome: author,
      updatedAt: now,
    },
    { merge: true }
  );

  // Sync 3: settings/budget_mensile (busteExtra)
  await setDoc(
    userConfigDoc(db, "settings", user.uid, "budget_mensile"),
    {
      busteExtra: payload.budget.busteExtra || [],
      creato_da: user.uid, autore_nome: author,
      updatedAt: now,
    },
    { merge: true }
  );

  // Sync 4: ferie_config/main
  const anniMerged = {};
  const allYears = new Set([
    ...Object.keys(payload.ferie.dotazioniPerAnno || {}),
    ...Object.keys(payload.orario.festivitaPerAnno || {}),
  ]);
  allYears.forEach((yr) => {
    const dot = payload.ferie.dotazioniPerAnno?.[yr] || {};
    anniMerged[yr] = {
      dotazioni: {
        ferie_giorni: { valore: dot.ferie_giorni?.valore ?? "", fonte: dot.ferie_giorni?.nota || "" },
        ferie_ore: { valore: dot.ferie_ore?.valore ?? "", fonte: dot.ferie_ore?.nota || "" },
        ex_festivita: { valore: dot.ex_festivita?.valore ?? "", fonte: dot.ex_festivita?.nota || "" },
        art_39: { valore: dot.art_39?.valore ?? "", fonte: dot.art_39?.nota || "" },
        banca_ore: { valore: "", fonte: "Gestita a differenza e lotti" },
        assenze_giustificate: { valore: "", fonte: "Solo conteggio eventi" },
      },
      festivita: payload.orario.festivitaPerAnno?.[yr] || [],
    };
  });

  await setDoc(
    userConfigDoc(db, "ferie_config", user.uid),
    {
      anni: anniMerged,
      scadenze: payload.ferie.scadenzePerCategoria || {},
      orario: {
        lunGioOre: payload.orario.lunGioOre.valore,
        venerdiOre: payload.orario.venerdiOre.valore,
        arrotondaPerEccesso: Boolean(payload.orario.arrotondaPerEccesso.valore),
        blocchi: {
          mattina: payload.orario.bloccoMattina.valore,
          pomeriggio: payload.orario.bloccoPomeriggio.valore,
          venerdiIntero: payload.orario.bloccoVenerdiIntero.valore,
          giornataIntera: payload.orario.bloccoGiornataIntera.valore,
        },
      },
      creato_da: user.uid, autore_nome: author,
      updatedAt: now,
    },
    { merge: true }
  );

  // Sync 5: ferie_banca_ore/main
  const anchorData = payload.bancaOre.ancoraOre.decorrenza || "";
  await setDoc(
    userConfigDoc(db, "ferie_banca_ore", user.uid),
    {
      ancora: {
        ore: payload.bancaOre.ancoraOre.valore,
        data: anchorData,
        lottoAnno: anchorData ? Number(anchorData.slice(0, 4)) : null,
        nota: payload.bancaOre.ancoraOre.nota || "",
      },
      ordineScalo: payload.bancaOre.ordineScalo.valore || "scadenza_prima",
      creato_da: user.uid, autore_nome: author,
      updatedAt: now,
    },
    { merge: true }
  );

  return payload;
}

export function formatHistoryLine(params, currentUser = null) {
  if (!params) return null;
  const latest = Array.isArray(params.storico) && params.storico.length > 0 ? params.storico[0] : null;
  const rawDate = latest?.at || params.updatedAt;
  const author = resolveAuthorDisplay(latest?.autore ? { autore: latest.autore, creato_da: params.creato_da } : params, currentUser);
  if (!rawDate) return null;

  let d = null;
  if (typeof rawDate?.toDate === "function") d = rawDate.toDate();
  else if (typeof rawDate?.seconds === "number") d = new Date(rawDate.seconds * 1000);
  else d = new Date(rawDate);

  if (!d || Number.isNaN(d.getTime())) return null;

  const datePart = d.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `Aggiornato il ${datePart} ${timePart}, da ${author}`;
}

export function formatAppParamsPlainText(rawParams) {
  const p = rawParams ? mergeAppParamsWithDefaults(rawParams) : createInitialAppParams();
  const { calcolato, isForzato, effettivo } = getBudgetLiberoForMonth(p, getCurrentMonthKey());
  const lg = hasParamValue(p.orario.lunGioOre.valore) ? Number(p.orario.lunGioOre.valore) : null;
  const ven = hasParamValue(p.orario.venerdiOre.valore) ? Number(p.orario.venerdiOre.valore) : null;
  const totSett = lg !== null && ven !== null ? round2(lg * 4 + ven) : "da definire";

  const showVal = (v, u = "") => (hasParamValue(v) ? `${v}${u ? ` ${u}` : ""}` : "da definire");

  const lines = [
    "IMPOSTAZIONI E PARAMETRI (#/impostazioni)",
    ...(formatHistoryLine(p) ? [formatHistoryLine(p)] : []),
    "",
    "  [Stipendio e mensilità]",
    `  - Stipendio netto mensile: ${showVal(p.stipendio.stipendioNetto.valore, "EUR")} (dal ${p.stipendio.stipendioNetto.decorrenza || "—"}; prec.: ${showVal(p.stipendio.stipendioNetto.valorePrecedente, "EUR")})`,
    ...(p.stipendio.mensilitaExtra || []).map(
      (m) =>
        `  - ${m.nome}: ${showVal(m.importo, "EUR")} il ${m.data || "da definire"} (deposito: ${showVal(m.quotaDeposito, "EUR")}, regali/sfizi: ${showVal(m.quotaRegaliSfizi, "EUR")})`
    ),
    "",
    "  [Risparmio]",
    `  - PAC mensile totale: ${showVal(p.risparmio.pacMensileTotale.valore, "EUR")} (dal ${p.risparmio.pacMensileTotale.decorrenza || "—"}; prec.: ${showVal(p.risparmio.pacMensileTotale.valorePrecedente, "EUR")})`,
    ...(p.risparmio.pacRipartizioni || []).map(
      (r) =>
        `    * Dal ${r.decorrenza || "—"}: ${(r.strumenti || [])
          .map((s) => `${s.nome} ${s.importo} EUR`)
          .join(" + ")}`
    ),
    `  - Versamento mensile deposito: ${showVal(p.risparmio.versamentoDeposito.valore, "EUR")} (dal ${p.risparmio.versamentoDeposito.decorrenza || "—"})`,
    `  - Interesse annuo deposito: ${showVal(p.risparmio.interesseDeposito.valore, "% lordo")}`,
    `  - ETF versati stimati iniziali: ${showVal(p.risparmio.etfVersatiIniziali.valore, "EUR")} (al ${p.risparmio.etfVersatiIniziali.decorrenza || "—"})`,
    `  - Obiettivo estate: min ${showVal(p.risparmio.obiettivoEstateMin.valore, "EUR")} / max ${showVal(p.risparmio.obiettivoEstateMax.valore, "EUR")}`,
    `  - Mese finale proiezione: ${showVal(p.risparmio.meseFinaleProiezione.valore)}`,
    "",
    "  [Budget]",
    `  - Budget mensile libero (mese corrente): ${effettivo !== null ? `${effettivo} EUR` : "da definire"} (${isForzato ? `forzato a mano; calcolato=${calcolato ?? "da definire"} EUR` : "calcolato = stipendio - PAC - deposito"})`,
    `  - Soglia semaforo margine minimo: ${showVal(p.budget.sogliaSemaforoMargine.valore, "EUR")}`,
    `  - Check-in: ${showVal(p.budget.checkinGiornoOra.valore)}`,
    ...(p.budget.busteExtra || []).map(
      (b) => `  - Busta extra "${b.nome}": tetto ${showVal(b.tetto, "EUR")} (${b.dataInizio || "…"} -> ${b.dataFine || "…"})`
    ),
    "",
    "  [Ferie e permessi]",
    ...Object.entries(p.ferie.dotazioniPerAnno || {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([yr, d]) =>
          `  - Anno ${yr}: Ferie ${showVal(d.ferie_giorni?.valore, "gg")} + ${showVal(d.ferie_ore?.valore, "h")} | Ex fest. ${showVal(d.ex_festivita?.valore, "h")} | Art. 39 ${showVal(d.art_39?.valore, "h")}`
      ),
    `  - Limite riporto ferie giorni: ${showVal(p.ferie.limiteRiportoGiorni.valore, "giorni")}`,
    `  - Soglia avviso scadenza: ${showVal(p.ferie.sogliaAvvisoScadenzaMesi.valore, "mesi")}`,
    "",
    "  [Orario di lavoro]",
    `  - Lun-Gio: ${showVal(p.orario.lunGioOre.valore, "h")} | Ven: ${showVal(p.orario.venerdiOre.valore, "h")} (totale ${totSett} h/settimana)`,
    `  - Blocchi permessi: Mattina ${showVal(p.orario.bloccoMattina.valore, "h")}, Pomeriggio ${showVal(p.orario.bloccoPomeriggio.valore, "h")}, Venerdì ${showVal(p.orario.bloccoVenerdiIntero.valore, "h")}, Giornata intera ${showVal(p.orario.bloccoGiornataIntera.valore, "h")}`,
    `  - Arrotondamento: ${p.orario.arrotondaPerEccesso.valore ? "per eccesso all'ora intera" : "al minuto/decimale"}`,
    ...Object.entries(p.orario.festivitaPerAnno || {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([yr, list]) => `  - Festività/chiusure ${yr}: ${(list || []).length} giornate configurate`),
    "",
    "  [Banca ore]",
    `  - Ancora di partenza: ${showVal(p.bancaOre.ancoraOre.valore, "ore")} al ${p.bancaOre.ancoraOre.decorrenza || "da definire"}`,
    `  - Durata lotti: ${showVal(p.bancaOre.durataLotti.valore)}`,
    `  - Ordine consumo lotti: ${p.bancaOre.ordineScalo.valore === "recente_prima" ? "più recente prima" : "chi scade prima (FIFO)"}`,
  ];

  return lines.join("\n");
}


