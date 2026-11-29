export const DEFAULT_IDEE_AREE = [
  "Soldi",
  "Ferie",
  "Palestra",
  "Viaggi",
  "Lavoro",
  "Casa",
  "Altro",
];

export const IDEE_STATI = [
  "Nuova",
  "Da valutare",
  "In corso",
  "Fatta",
  "Scartata",
];

export const IDEE_PRIORITA = ["Bassa", "Normale", "Alta"];

export function getStatoBadgeClass(stato) {
  switch (stato) {
    case "Nuova":
      return "bg-blue-100 text-blue-800";
    case "Da valutare":
      return "bg-amber-100 text-amber-800";
    case "In corso":
      return "bg-violet-100 text-violet-800";
    case "Fatta":
      return "bg-emerald-100 text-emerald-800";
    case "Scartata":
      return "bg-slate-200 text-slate-600";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

export function getStatoActiveButtonClass(stato) {
  switch (stato) {
    case "Nuova":
      return "bg-blue-600 text-white shadow-sm";
    case "Da valutare":
      return "bg-amber-500 text-white shadow-sm";
    case "In corso":
      return "bg-violet-600 text-white shadow-sm";
    case "Fatta":
      return "bg-emerald-600 text-white shadow-sm";
    case "Scartata":
      return "bg-slate-600 text-white shadow-sm";
    default:
      return "bg-slate-900 text-white shadow-sm";
  }
}

export function getPrioritaBadgeClass(priorita) {
  switch (priorita) {
    case "Alta":
      return "bg-rose-100 text-rose-700";
    case "Bassa":
      return "bg-slate-100 text-slate-500";
    default:
      return "bg-sky-100 text-sky-800";
  }
}

export function toMillis(val) {
  if (!val) return 0;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val.seconds === "number") return val.seconds * 1000;
  if (val instanceof Date) return val.getTime();
  const parsed = new Date(val).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function formatIdeaDateTime(val) {
  const ms = toMillis(val);
  if (!ms) return "—";
  const d = new Date(ms);
  return `${d.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })} ${d.toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export function parseTagsInput(raw) {
  if (!raw) return [];
  const seen = new Set();
  const result = [];
  String(raw)
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .forEach((tag) => {
      const key = tag.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(tag);
      }
    });
  return result;
}

export function normalizeUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

export const DEMO_IDEAS = [
  {
    titolo: "Weekend lungo a Lisbona (esempio)",
    testo:
      "Idea venuta fuori in chat per staccare 3-4 giorni.\n- Volo diretto da Bologna\n- **Zona consigliata:** Baixa o Alfama\n- Controllare prezzi su https://www.skyscanner.it",
    area: "Viaggi",
    periodo: "primavera 2027",
    tags: ["europa", "weekend"],
    stato: "Da valutare",
    priorita: "Normale",
    fissata: false,
    fonte: "Esempio dimostrativo (eliminabile con un tocco)",
    links: [{ label: "Skyscanner", url: "https://www.skyscanner.it" }],
    isDemo: true,
    commenti: [
      {
        id: "demo_c1",
        autore: "Instinct",
        testo: "Se scegli un venerdì con permesso a ore risparmi un giorno di ferie.",
        createdAt: new Date().toISOString(),
      },
    ],
  },
  {
    titolo: "Scheda allenamento 3 giorni spinta/tirata/gambe (esempio)",
    testo:
      "Proposta per incastrare palestra e orario lavorativo:\n- **Lunedì:** Spinta (petto, spalle, tricipiti)\n- **Mercoledì:** Tirata (dorso, bicipiti)\n- **Venerdì pomeriggio:** Gambe + core",
    area: "Palestra",
    periodo: "da gennaio 2027",
    tags: ["scheda", "routine"],
    stato: "Nuova",
    priorita: "Bassa",
    fissata: false,
    fonte: "Esempio dimostrativo (eliminabile con un tocco)",
    links: [],
    isDemo: true,
    commenti: [],
  },
];