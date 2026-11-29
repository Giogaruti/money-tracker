import {
  LayoutDashboard,
  List,
  PiggyBank,
  Compass,
  ClipboardCheck,
  Upload,
  PieChart,
  Repeat,
  Landmark,
  Scale,
  FileText,
  CalendarDays,
  Lightbulb,
  Palmtree,
  Dumbbell,
  Settings as SettingsIcon,
  Home as HomeIcon,
} from "lucide-react";

/**
 * Unico elenco centrale delle sezioni dell'hub (chiave, nome di default, icona, indirizzo,
 * scheda principale, presenza nella barra principale mobile e sotto-pagine).
 * Ogni componente (Home, barra in basso, sidebar desktop, menu Altro, intestazioni pagina,
 * routing hash e Impostazioni) legge esclusivamente da qui.
 * L'indirizzo (`hash` / `defaultTab`) rimane stabile anche se il nome visualizzato viene modificato.
 */
export const APP_SECTIONS = {
  soldi: {
    key: "soldi",
    defaultName: "Soldi",
    iconKey: "soldi",
    navIcon: LayoutDashboard,
    defaultTab: "dashboard",
    hash: "#/dashboard",
    group: "soldi",
    mobilePrimary: true,
    subItems: [
      { id: "dashboard", label: "Dashboard", hash: "#/dashboard", icon: LayoutDashboard },
      { id: "list", label: "Movimenti", hash: "#/movimenti", icon: List },
      { id: "budget", label: "Budget", hash: "#/budget", icon: PiggyBank },
      { id: "piano", label: "Piano", hash: "#/piano", icon: Compass },
      { id: "checkin", label: "Check-in", hash: "#/checkin", icon: ClipboardCheck },
      { id: "importa", label: "Importa", hash: "#/importa", icon: Upload },
      { id: "stats", label: "Analisi", hash: "#/analisi", icon: PieChart },
      { id: "abbonamenti", label: "Fissi", hash: "#/fissi", icon: Repeat },
      { id: "patrimonio", label: "Conti", hash: "#/conti", icon: Landmark },
      { id: "parita", label: "Parità", hash: "#/parita", icon: Scale },
      { id: "stato", label: "Stato", hash: "#/stato", icon: FileText },
    ],
  },
  ferie: {
    key: "ferie",
    defaultName: "Ferie",
    iconKey: "ferie",
    navIcon: CalendarDays,
    defaultTab: "ferie",
    hash: "#/ferie",
    group: "ferie",
    mobilePrimary: true,
    subItems: [
      { id: "ferie", label: "Registro", hash: "#/ferie", icon: CalendarDays },
      { id: "ferie_anno", label: "Vista Anno", hash: "#/ferie/anno", icon: CalendarDays },
      { id: "ferie_2027", label: "Piano 2027", hash: "#/ferie/2027", icon: Compass },
      { id: "ferie_revisione", label: "Revisione", hash: "#/ferie/revisione", icon: ClipboardCheck },
      { id: "ferie_importa", label: "Importa", hash: "#/ferie/importa", icon: Upload },
      { id: "ferie_stato", label: "Stato", hash: "#/ferie/stato", icon: FileText },
    ],
  },
  idee: {
    key: "idee",
    defaultName: "Idee",
    iconKey: "idee",
    navIcon: Lightbulb,
    defaultTab: "idee",
    hash: "#/idee",
    group: "idee",
    mobilePrimary: false,
    subItems: [
      { id: "idee", label: "Lista Idee", hash: "#/idee", icon: Lightbulb },
      { id: "idee_importa", label: "Importa", hash: "#/idee/importa", icon: Upload },
      { id: "idee_stato", label: "Stato", hash: "#/idee/stato", icon: FileText },
    ],
  },
  viaggi: {
    key: "viaggi",
    defaultName: "Viaggi",
    iconKey: "viaggi",
    navIcon: Palmtree,
    defaultTab: "viaggi",
    hash: "#/viaggi",
    legacyHashes: ["#/vacanze"],
    group: "viaggi",
    mobilePrimary: true,
    subItems: [
      { id: "viaggi", label: "Viaggi", hash: "#/viaggi", icon: Palmtree },
    ],
  },
  palestra: {
    key: "palestra",
    defaultName: "Palestra",
    iconKey: "palestra",
    navIcon: Dumbbell,
    defaultTab: "palestra",
    hash: "#/palestra",
    group: "palestra",
    mobilePrimary: true,
    subItems: [
      { id: "palestra", label: "Palestra", hash: "#/palestra", icon: Dumbbell },
      { id: "palestra_analisi", label: "Analisi", hash: "#/palestra/analisi", icon: PieChart },
    ],
  },
  impostazioni: {
    key: "impostazioni",
    defaultName: "Impostazioni",
    iconKey: "impostazioni",
    navIcon: SettingsIcon,
    defaultTab: "settings",
    hash: "#/impostazioni",
    group: "impostazioni",
    mobilePrimary: false,
    subItems: [
      { id: "settings", label: "Impostazioni", hash: "#/impostazioni", icon: SettingsIcon },
    ],
  },
};

export const SECTION_ORDER = [
  "soldi",
  "ferie",
  "idee",
  "viaggi",
  "palestra",
  "impostazioni",
];

/**
 * Mappa tab -> hash canonico generata dall'elenco unico APP_SECTIONS.
 */
export function buildTabToHashMap() {
  const map = {
    home: "#/",
    obiettivi: "#/obiettivi",
    trofei: "#/trofei",
  };
  for (const sec of Object.values(APP_SECTIONS)) {
    map[sec.defaultTab] = sec.hash;
    for (const sub of sec.subItems) {
      map[sub.id] = sub.hash;
    }
  }
  return map;
}

/**
 * Mappa hash -> tab generata dall'elenco unico APP_SECTIONS.
 */
export function buildHashToTabMap() {
  const map = {
    "": "home",
    "#": "home",
    "#/": "home",
    "#/home": "home",
    "#/patrimonio": "patrimonio",
    "#/obiettivi": "obiettivi",
    "#/trofei": "trofei",
  };
  for (const sec of Object.values(APP_SECTIONS)) {
    map[sec.hash.toLowerCase()] = sec.defaultTab;
    for (const sub of sec.subItems) {
      map[sub.hash.toLowerCase()] = sub.id;
    }
  }
  return map;
}

/**
 * Normalizza eventuali vecchi indirizzi (#/vacanze e sotto-indirizzi #/vacanze/...)
 * nel nuovo indirizzo canonico (#/viaggi e #/viaggi/...).
 */
export function normalizeLegacyHash(rawHash) {
  const h = String(rawHash || "").trim();
  const lower = h.toLowerCase();
  if (lower === "#/vacanze") {
    return "#/viaggi";
  }
  if (lower.startsWith("#/vacanze/")) {
    return "#/viaggi/" + h.slice("#/vacanze/".length);
  }
  return h;
}

/**
 * Restituisce il nome della sezione (personalizzabile dalle Impostazioni Brand,
 * con fallback al nome canonico unico).
 */
export function getSectionName(brand, sectionKey) {
  const sec = APP_SECTIONS[sectionKey];
  if (!sec) return sectionKey;
  const custom = brand?.sectionNames?.[sectionKey];
  if (typeof custom === "string" && custom.trim()) {
    return custom.trim();
  }
  return sec.defaultName;
}

/**
 * Mappa tab attivo -> gruppo sezione
 */
export function getAppGroup(tab) {
  if (!tab || tab === "home") return "home";
  if (tab === "settings" || tab === "obiettivi" || tab === "trofei") return "impostazioni";
  for (const sec of Object.values(APP_SECTIONS)) {
    if (sec.defaultTab === tab || sec.subItems.some((s) => s.id === tab)) {
      return sec.group;
    }
  }
  return "home";
}

/**
 * Restituisce le 5 voci principali della barra in basso su mobile:
 * Home + le 4 sezioni marcate `mobilePrimary: true` (Soldi, Ferie, Viaggi, Palestra).
 * La 6a voce nella barra è "Altro", che apre il pannello con tutte le altre sezioni e sotto-pagine.
 */
export function getMobilePrimaryNavItems(brand) {
  const primarySections = SECTION_ORDER.map((k) => APP_SECTIONS[k]).filter(
    (s) => s.mobilePrimary
  );
  return [
    {
      key: "home",
      tabId: "home",
      hash: "#/",
      group: "home",
      label: "Home",
      icon: HomeIcon,
    },
    ...primarySections.map((sec) => ({
      key: sec.key,
      tabId: sec.defaultTab,
      hash: sec.hash,
      group: sec.group,
      label: getSectionName(brand, sec.key),
      icon: sec.navIcon,
    })),
  ];
}

/**
 * Restituisce l'elenco completo delle 6 sezioni con nome dinamico e sotto-pagine.
 */
export function getAllSectionsList(brand) {
  return SECTION_ORDER.map((key) => {
    const sec = APP_SECTIONS[key];
    const label = getSectionName(brand, key);
    return {
      ...sec,
      label,
      subItems: sec.subItems.map((sub) =>
        sub.id === sec.defaultTab && (key === "viaggi" || key === "palestra" || key === "impostazioni")
          ? { ...sub, label }
          : sub
      ),
    };
  });
}
