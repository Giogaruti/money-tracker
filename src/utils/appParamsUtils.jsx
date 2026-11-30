import { doc, getDoc, setDoc, Timestamp } from "firebase/firestore";
import { getAuthorName } from "./authUser";
import { createDefaultYearData, FERIE_CATEGORIES_META } from "./ferieUtils";

export function createInitialAppParams() {
  const y2026 = createDefaultYearData("2026");
  const y2027 = createDefaultYearData("2027");

  return {
    schemaVersion: 1,
    stipendio: {
      dateAccredito: {},
      stipendioNetto: {
        valore: 2000,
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
        unita: "EUR",
        decorrenza: "2026-10-01",
        nota: "Versamento mensile al conto deposito",
      },
      interesseDeposito: {
        valore: 2,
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

export function computeBudgetLibero(params) {
  const p = mergeAppParamsWithDefaults(params);
  const stip = Number(p.stipendio.stipendioNetto.valore) || 0;
  const pac = Number(p.risparmio.pacMensileTotale.valore) || 0;
  const dep = Number(p.risparmio.versamentoDeposito.valore) || 0;
  const calcolato = Math.round((stip - pac - dep + Number.EPSILON) * 100) / 100;
  const isForzato = Boolean(p.budget.budgetLiberoForzato.attivo);
  const effettivo = isForzato
    ? Number(p.budget.budgetLiberoForzato.valore) || 0
    : calcolato;
  return { calcolato, isForzato, effettivo };
}

/**
 * Carica `settings/app_params`. Se non esiste ancora, migra i valori esistenti
 * dai documenti correnti (`settings/piano`, `settings/budget_mensile`, `ferie_config/main`,
 * `ferie_banca_ore/main`) fusi con i valori iniziali e li salva su Firestore.
 */
export async function loadOrMigrateAppParams(db, user) {
  const ref = doc(db, "settings", "app_params");
  const snap = await getDoc(ref);
  if (snap.exists()) {
    return mergeAppParamsWithDefaults(snap.data());
  }

  const initial = createInitialAppParams();

  try {
    const [pianoSnap, budgetSnap, ferieSnap, boSnap] = await Promise.all([
      getDoc(doc(db, "settings", "piano")),
      getDoc(doc(db, "settings", "budget_mensile")),
      getDoc(doc(db, "ferie_config", "main")),
      getDoc(doc(db, "ferie_banca_ore", "main")),
    ]);

    if (pianoSnap.exists()) {
      const pd = pianoSnap.data();
      if (pd.stipendio?.value !== undefined) {
        initial.stipendio.stipendioNetto.valore = Number(pd.stipendio.value);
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
            Math.round((Number(it.importoTotale || 0) - Number(it.quotaDeposito || 0)) * 100) / 100
          ),
          nota: it.nota || "",
        }));
      }
      if (pd.pacMensile?.value !== undefined) {
        initial.risparmio.pacMensileTotale.valore = Number(pd.pacMensile.value);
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
      }
      if (pd.interesseDeposito?.value !== undefined) {
        initial.risparmio.interesseDeposito.valore = Number(pd.interesseDeposito.value);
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
    creato_da: author,
    updatedAt: now,
    storico: [
      {
        at: new Date().toISOString(),
        autore: author,
        nota: "Inizializzazione automatica parametri (Step 30)",
      },
    ],
  };

  await setDoc(ref, toSave, { merge: true });
  return toSave;
}

/**
 * Salva `settings/app_params` come unica fonte di verità e sincronizza i documenti
 * collegati (`settings/shared`, `settings/piano`, `settings/budget_mensile`,
 * `ferie_config/main`, `ferie_banca_ore/main`) così ogni modifica si riflette ovunque.
 */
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
    creato_da: author,
    updatedAt: now,
    storico: nextHistory,
  };

  await setDoc(doc(db, "settings", "app_params"), payload, { merge: true });

  // Sync 1: settings/shared (monthlyBudget)
  const { effettivo: monthlyBudget } = computeBudgetLibero(payload);
  await setDoc(
    doc(db, "settings", "shared"),
    { monthlyBudget, creato_da: author, updatedAt: now },
    { merge: true }
  );

  // Sync 2: settings/piano
  await setDoc(
    doc(db, "settings", "piano"),
    {
      stipendio: {
        value: Number(payload.stipendio.stipendioNetto.valore) || 0,
        decorrenza: payload.stipendio.stipendioNetto.decorrenza || "",
        nota: payload.stipendio.stipendioNetto.nota || "",
      },
      pacMensile: {
        value: Number(payload.risparmio.pacMensileTotale.valore) || 0,
        decorrenza: payload.risparmio.pacMensileTotale.decorrenza || "",
        nota: payload.risparmio.pacMensileTotale.nota || "",
        ripartizioni: (payload.risparmio.pacRipartizioni || []).map((r) => ({
          dal: String(r.decorrenza || "2026-10-01").slice(0, 7),
          label: r.nota || r.decorrenza || "",
          strumenti: r.strumenti || [],
        })),
      },
      versamentoDeposito: {
        value: Number(payload.risparmio.versamentoDeposito.valore) || 0,
        decorrenza: payload.risparmio.versamentoDeposito.decorrenza || "",
        nota: payload.risparmio.versamentoDeposito.nota || "",
      },
      interesseDeposito: {
        value: Number(payload.risparmio.interesseDeposito.valore) || 0,
        decorrenza: payload.risparmio.interesseDeposito.decorrenza || "",
        nota: payload.risparmio.interesseDeposito.nota || "",
      },
      etfVersatiIniziali: {
        value: Number(payload.risparmio.etfVersatiIniziali.valore) || 0,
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
      creato_da: author,
      updatedAt: now,
    },
    { merge: true }
  );

  // Sync 3: settings/budget_mensile (busteExtra)
  await setDoc(
    doc(db, "settings", "budget_mensile"),
    {
      busteExtra: payload.budget.busteExtra || [],
      creato_da: author,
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
    doc(db, "ferie_config", "main"),
    {
      anni: anniMerged,
      scadenze: payload.ferie.scadenzePerCategoria || {},
      orario: {
        lunGioOre: Number(payload.orario.lunGioOre.valore) || 8,
        venerdiOre: Number(payload.orario.venerdiOre.valore) || 5,
        arrotondaPerEccesso: Boolean(payload.orario.arrotondaPerEccesso.valore),
        blocchi: {
          mattina: Number(payload.orario.bloccoMattina.valore) || 4,
          pomeriggio: Number(payload.orario.bloccoPomeriggio.valore) || 4,
          venerdiIntero: Number(payload.orario.bloccoVenerdiIntero.valore) || 5,
          giornataIntera: Number(payload.orario.bloccoGiornataIntera.valore) || 8,
        },
      },
      creato_da: author,
      updatedAt: now,
    },
    { merge: true }
  );

  // Sync 5: ferie_banca_ore/main
  const anchorData = payload.bancaOre.ancoraOre.decorrenza || "2026-11-05";
  await setDoc(
    doc(db, "ferie_banca_ore", "main"),
    {
      ancora: {
        ore: Number(payload.bancaOre.ancoraOre.valore) || 0,
        data: anchorData,
        lottoAnno: Number(anchorData.slice(0, 4)) || 2026,
        nota: payload.bancaOre.ancoraOre.nota || "",
      },
      ordineScalo: payload.bancaOre.ordineScalo.valore || "scadenza_prima",
      creato_da: author,
      updatedAt: now,
    },
    { merge: true }
  );

  return payload;
}

export function formatHistoryLine(params) {
  if (!params) return null;
  const latest = Array.isArray(params.storico) && params.storico.length > 0 ? params.storico[0] : null;
  const rawDate = latest?.at || params.updatedAt;
  const author = latest?.autore || params.creato_da || "Gioele";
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
  const p = mergeAppParamsWithDefaults(rawParams);
  const { calcolato, isForzato, effettivo } = computeBudgetLibero(p);
  const totSett =
    Math.round(((Number(p.orario.lunGioOre.valore) || 0) * 4 + (Number(p.orario.venerdiOre.valore) || 0)) * 100) / 100;

  const lines = [
    "IMPOSTAZIONI E PARAMETRI (#/impostazioni)",
    ...(formatHistoryLine(p) ? [formatHistoryLine(p)] : []),
    "",
    "  [Stipendio e mensilità]",
    `  - Stipendio netto mensile: ${p.stipendio.stipendioNetto.valore} EUR (dal ${p.stipendio.stipendioNetto.decorrenza || "—"})`,
    ...(p.stipendio.mensilitaExtra || []).map(
      (m) =>
        `  - ${m.nome}: ${m.importo} EUR il ${m.data || "—"} (deposito: ${m.quotaDeposito} EUR, regali/sfizi: ${m.quotaRegaliSfizi} EUR)`
    ),
    "",
    "  [Risparmio]",
    `  - PAC mensile totale: ${p.risparmio.pacMensileTotale.valore} EUR (dal ${p.risparmio.pacMensileTotale.decorrenza || "—"})`,
    ...(p.risparmio.pacRipartizioni || []).map(
      (r) =>
        `    * Dal ${r.decorrenza || "—"}: ${(r.strumenti || [])
          .map((s) => `${s.nome} ${s.importo} EUR`)
          .join(" + ")}`
    ),
    `  - Versamento mensile deposito: ${p.risparmio.versamentoDeposito.valore} EUR (dal ${p.risparmio.versamentoDeposito.decorrenza || "—"})`,
    `  - Interesse annuo deposito: ${p.risparmio.interesseDeposito.valore}% lordo`,
    `  - ETF versati stimati iniziali: ${p.risparmio.etfVersatiIniziali.valore} EUR (al ${p.risparmio.etfVersatiIniziali.decorrenza || "—"})`,
    `  - Obiettivo estate: min ${p.risparmio.obiettivoEstateMin.valore} EUR / max ${p.risparmio.obiettivoEstateMax.valore} EUR`,
    `  - Mese finale proiezione: ${p.risparmio.meseFinaleProiezione.valore}`,
    "",
    "  [Budget]",
    `  - Budget mensile libero: ${effettivo} EUR (${isForzato ? `forzato a mano; calcolato=${calcolato} EUR` : "calcolato = stipendio - PAC - deposito"})`,
    `  - Soglia semaforo margine minimo: ${p.budget.sogliaSemaforoMargine.valore} EUR`,
    `  - Check-in: ${p.budget.checkinGiornoOra.valore}`,
    ...(p.budget.busteExtra || []).map(
      (b) => `  - Busta extra "${b.nome}": tetto ${b.tetto} EUR (${b.dataInizio || "…"} -> ${b.dataFine || "…"})`
    ),
    "",
    "  [Ferie e permessi]",
    ...Object.entries(p.ferie.dotazioniPerAnno || {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([yr, d]) =>
          `  - Anno ${yr}: Ferie ${d.ferie_giorni?.valore ?? "—"} gg + ${d.ferie_ore?.valore ?? "—"} h | Ex fest. ${d.ex_festivita?.valore ?? "—"} h | Art. 39 ${d.art_39?.valore ?? "—"} h`
      ),
    `  - Limite riporto ferie giorni: ${p.ferie.limiteRiportoGiorni.valore} giorni`,
    `  - Soglia avviso scadenza: ${p.ferie.sogliaAvvisoScadenzaMesi.valore} mesi`,
    "",
    "  [Orario di lavoro]",
    `  - Lun-Gio: ${p.orario.lunGioOre.valore} h | Ven: ${p.orario.venerdiOre.valore} h (totale ${totSett} h/settimana)`,
    `  - Blocchi permessi: Mattina ${p.orario.bloccoMattina.valore}h, Pomeriggio ${p.orario.bloccoPomeriggio.valore}h, Venerdì ${p.orario.bloccoVenerdiIntero.valore}h, Giornata intera ${p.orario.bloccoGiornataIntera.valore}h`,
    `  - Arrotondamento: ${p.orario.arrotondaPerEccesso.valore ? "per eccesso all'ora intera" : "al minuto/decimale"}`,
    ...Object.entries(p.orario.festivitaPerAnno || {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([yr, list]) => `  - Festività/chiusure ${yr}: ${(list || []).length} giornate configurate`),
    "",
    "  [Banca ore]",
    `  - Ancora di partenza: ${p.bancaOre.ancoraOre.valore} ore al ${p.bancaOre.ancoraOre.decorrenza || "—"}`,
    `  - Durata lotti: ${p.bancaOre.durataLotti.valore}`,
    `  - Ordine consumo lotti: ${p.bancaOre.ordineScalo.valore === "recente_prima" ? "più recente prima" : "chi scade prima (FIFO)"}`,
  ];

  return lines.join("\n");
}

