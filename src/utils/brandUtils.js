import { doc, getDoc, setDoc, Timestamp } from "firebase/firestore";
import { userConfigDoc } from "./userScope";
import { getAuthorName, resolveAuthorDisplay } from "./authUser";
import { getLogoGeometry, DEFAULT_LOGO_STROKE_WIDTH } from "../components/Logo";

const BRAND_CACHE_KEY = "basecamp_brand_cache_v2";

export const LOGO_VARIANTS = [
  { id: "peak", label: "Solo picco (senza quadrato)" },
  { id: "square", label: "Picco nel quadrato arrotondato" },
];

export const SECTION_ICON_VARIANTS = {
  soldi: {
    label: "Soldi",
    variants: [
      { id: "wallet", label: "Portafoglio" },
      { id: "coins", label: "Monete" },
      { id: "card", label: "Carta" },
    ],
  },
  ferie: {
    label: "Ferie e banca ore",
    variants: [
      { id: "sun", label: "Sole" },
      { id: "calendar", label: "Calendario" },
      { id: "umbrella", label: "Ombrellone" },
    ],
  },
  idee: {
    label: "Idee condivise",
    variants: [
      { id: "bulb", label: "Lampadina" },
      { id: "spark", label: "Scintilla" },
      { id: "note", label: "Appunto" },
    ],
  },
  viaggi: {
    label: "Viaggi",
    variants: [
      { id: "plane", label: "Aereo" },
      { id: "pin", label: "Segnaposto" },
      { id: "bag", label: "Valigia" },
    ],
  },
  palestra: {
    label: "Palestra",
    variants: [
      { id: "barbell", label: "Bilanciere" },
      { id: "bolt", label: "Energia" },
      { id: "pulse", label: "Battito" },
    ],
  },
  impostazioni: {
    label: "Impostazioni",
    variants: [
      { id: "gear", label: "Ingranaggio" },
      { id: "sliders", label: "Cursori" },
      { id: "wrench", label: "Chiave" },
    ],
  },
};

export function normalizeLogoVariant(raw) {
  if (raw === "square" || raw === "mountain_square") return "square";
  return "peak";
}

export function createInitialBrand() {
  return {
    schemaVersion: 2,
    appName: "Basecamp",
    bgColor: "#0e1116",
    textColor: "#eef4f8",
    accentColor: "#2ee6a6",
    routeColor: "#d97742",
    animationsEnabled: true,
    logoVariant: "peak",
    mainIcon: "peak",
    logoStrokeWidth: DEFAULT_LOGO_STROKE_WIDTH,
    logoPeakGap: 0,
    logoBaseInset: 0,
    rasterLogoUrl: "",
    rasterLogoPath: "",
    sectionNames: {
      soldi: "Soldi",
      ferie: "Ferie",
      idee: "Idee",
      viaggi: "Viaggi",
      palestra: "Palestra",
      impostazioni: "Impostazioni",
    },
    sectionIcons: {
      soldi: "wallet",
      ferie: "sun",
      idee: "bulb",
      viaggi: "plane",
      palestra: "barbell",
      impostazioni: "gear",
    },
    storico: [],
  };
}

export function mergeBrandWithDefaults(saved) {
  const def = createInitialBrand();
  if (!saved || typeof saved !== "object") return def;
  const resolvedVariant = normalizeLogoVariant(saved.logoVariant || saved.mainIcon);
  return {
    ...def,
    ...saved,
    appName: String(saved.appName || def.appName).trim() || def.appName,
    bgColor: saved.bgColor || def.bgColor,
    textColor: saved.textColor || def.textColor,
    accentColor: saved.accentColor || def.accentColor,
    routeColor: saved.routeColor || def.routeColor,
    animationsEnabled: saved.animationsEnabled !== undefined ? Boolean(saved.animationsEnabled) : def.animationsEnabled,
    logoVariant: resolvedVariant,
    mainIcon: resolvedVariant,
    logoStrokeWidth:
      saved.logoStrokeWidth !== undefined && saved.logoStrokeWidth !== null
        ? Number(saved.logoStrokeWidth) || DEFAULT_LOGO_STROKE_WIDTH
        : DEFAULT_LOGO_STROKE_WIDTH,
    logoPeakGap:
      saved.logoPeakGap !== undefined && saved.logoPeakGap !== null
        ? Number(saved.logoPeakGap) || 0
        : 0,
    logoBaseInset:
      saved.logoBaseInset !== undefined && saved.logoBaseInset !== null
        ? Number(saved.logoBaseInset) || 0
        : 0,
    rasterLogoUrl: typeof saved.rasterLogoUrl === "string" ? saved.rasterLogoUrl : "",
    rasterLogoPath: typeof saved.rasterLogoPath === "string" ? saved.rasterLogoPath : "",
    sectionNames: {
      ...def.sectionNames,
      ...(saved.sectionNames || {}),
    },
    sectionIcons: {
      ...def.sectionIcons,
      ...(saved.sectionIcons || {}),
    },
    storico: Array.isArray(saved.storico) ? saved.storico : [],
  };
}

export function getCachedBrand() {
  try {
    const raw = localStorage.getItem(BRAND_CACHE_KEY);
    if (raw) return mergeBrandWithDefaults(JSON.parse(raw));
  } catch {
    // ignore storage errors
  }
  return createInitialBrand();
}

export function cacheBrand(brand) {
  try {
    localStorage.setItem(BRAND_CACHE_KEY, JSON.stringify(mergeBrandWithDefaults(brand)));
  } catch {
    // ignore storage errors
  }
}

export async function loadOrInitBrand(db, user) {
  const ref = userConfigDoc(db, "settings", user.uid, "brand");
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const merged = mergeBrandWithDefaults(snap.data());
    cacheBrand(merged);
    return merged;
  }
  const now = Timestamp.now();
  const author = getAuthorName(user);
  const initial = {
    ...createInitialBrand(),
    creato_da: user.uid,
    autore_nome: author,
    updatedAt: now,
    storico: [
      {
        at: new Date().toISOString(),
        autore: author,
        nota: "Inizializzazione brand Basecamp",
      },
    ],
  };
  await setDoc(ref, initial, { merge: true });
  cacheBrand(initial);
  return initial;
}

export async function saveBrand(db, brand, user, nota = "Aggiornamento brand") {
  const now = Timestamp.now();
  const author = getAuthorName(user);
  const merged = mergeBrandWithDefaults(brand);
  const nextHistory = [
    { at: new Date().toISOString(), autore: author, nota },
    ...(Array.isArray(merged.storico) ? merged.storico : []),
  ].slice(0, 20);

  const payload = {
    ...merged,
    creato_da: user.uid,
    autore_nome: author,
    updatedAt: now,
    storico: nextHistory,
  };

  await setDoc(userConfigDoc(db, "settings", user.uid, "brand"), payload, { merge: true });
  cacheBrand(payload);
  return payload;
}

function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean.split("").map((c) => c + c).join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return { r: 14, g: 17, b: 22 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex({ r, g, b }) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixRgb(c1, c2, ratio) {
  return {
    r: c1.r + (c2.r - c1.r) * ratio,
    g: c1.g + (c2.g - c1.g) * ratio,
    b: c1.b + (c2.b - c1.b) * ratio,
  };
}

function relativeLuminance({ r, g, b }) {
  const toLin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function getContrastingFg(hexBg) {
  const lum = relativeLuminance(hexToRgb(hexBg));
  return lum > 0.35 ? "#0a1114" : "#f4f8fb";
}

export function buildFaviconSvgString(brand) {
  const b = mergeBrandWithDefaults(brand);
  const bg = b.bgColor;
  const accent = b.accentColor;
  const isSquared = b.logoVariant === "square";
  const geom = getLogoGeometry({
    strokeWidth: b.logoStrokeWidth,
    peakGap: b.logoPeakGap,
    baseInset: b.logoBaseInset,
  });

  const squareRect = isSquared
    ? `<rect x="1.5" y="1.5" width="29" height="29" rx="7.5" fill="${bg}" stroke="${accent}" stroke-width="2"/>`
    : "";

  const groupTransform = isSquared ? ` transform="translate(3.2, 3.2) scale(0.8)"` : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">${squareRect}<g${groupTransform} stroke="${accent}" stroke-width="${geom.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"><path d="${geom.mainPeakPath}"/><path d="${geom.secondaryPeakPath}"/><path d="${geom.baseLinePath}"/></g></svg>`;
}

export function applyBrandToDocument(rawBrand) {
  if (typeof document === "undefined") return;
  const b = mergeBrandWithDefaults(rawBrand);

  const bgRgb = hexToRgb(b.bgColor);
  const textRgb = hexToRgb(b.textColor);
  const accentRgb = hexToRgb(b.accentColor);
  const isLightBg = relativeLuminance(bgRgb) > 0.45;

  const surfaceRgb = isLightBg
    ? mixRgb(bgRgb, { r: 255, g: 255, b: 255 }, 0.65)
    : mixRgb(bgRgb, textRgb, 0.055);
  const surface2Rgb = isLightBg
    ? mixRgb(bgRgb, { r: 0, g: 0, b: 0 }, 0.05)
    : mixRgb(bgRgb, textRgb, 0.11);
  const borderRgb = isLightBg
    ? mixRgb(bgRgb, textRgb, 0.15)
    : mixRgb(bgRgb, textRgb, 0.16);
  const mutedRgb = mixRgb(textRgb, bgRgb, 0.36);

  const root = document.documentElement;
  root.style.setProperty("--bc-bg", b.bgColor);
  root.style.setProperty("--bc-surface", rgbToHex(surfaceRgb));
  root.style.setProperty("--bc-surface-2", rgbToHex(surface2Rgb));
  root.style.setProperty("--bc-border", rgbToHex(borderRgb));
  root.style.setProperty("--bc-text", b.textColor);
  root.style.setProperty("--bc-muted", rgbToHex(mutedRgb));
  root.style.setProperty("--bc-accent", b.accentColor);
  root.style.setProperty("--bc-route", b.routeColor || "#d97742");
  root.dataset.bcAnimations = b.animationsEnabled === false ? "off" : "on";
  root.style.setProperty("--bc-accent-fg", getContrastingFg(b.accentColor));
  root.style.setProperty(
    "--bc-accent-soft",
    `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, 0.16)`
  );
  root.style.setProperty(
    "--bc-accent-border",
    `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, 0.42)`
  );

  root.dataset.basecampTheme = isLightBg ? "light" : "dark";
  document.title = b.appName;

  let metaTheme = document.querySelector("meta[name='theme-color']");
  if (!metaTheme) {
    metaTheme = document.createElement("meta");
    metaTheme.setAttribute("name", "theme-color");
    document.head.appendChild(metaTheme);
  }
  metaTheme.setAttribute("content", b.bgColor);

  let appleTitle = document.querySelector("meta[name='apple-mobile-web-app-title']");
  if (appleTitle) {
    appleTitle.setAttribute("content", b.appName);
  }

  let link = document.querySelector("link[rel='icon']");
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  if (b.rasterLogoUrl && b.rasterLogoUrl.trim()) {
    link.removeAttribute("type");
    link.href = b.rasterLogoUrl.trim();
  } else {
    const svgStr = buildFaviconSvgString(b);
    link.type = "image/svg+xml";
    link.href = `data:image/svg+xml,${encodeURIComponent(svgStr)}`;
  }

  let appleLink = document.querySelector("link[rel='apple-touch-icon']");
  if (b.rasterLogoUrl && b.rasterLogoUrl.trim()) {
    if (!appleLink) {
      appleLink = document.createElement("link");
      appleLink.rel = "apple-touch-icon";
      document.head.appendChild(appleLink);
    }
    appleLink.href = b.rasterLogoUrl.trim();
  } else if (appleLink) {
    appleLink.remove();
  }
}

export function formatBrandHistoryLine(brand, currentUser = null) {
  if (!brand) return null;
  const latest = Array.isArray(brand.storico) && brand.storico.length > 0 ? brand.storico[0] : null;
  const rawDate = latest?.at || brand.updatedAt;
  const author = resolveAuthorDisplay(
    latest?.autore ? { autore: latest.autore, creato_da: brand.creato_da } : brand,
    currentUser
  );
  if (!rawDate) return null;

  let d = null;
  if (typeof rawDate?.toDate === "function") d = rawDate.toDate();
  else if (typeof rawDate?.seconds === "number") d = new Date(rawDate.seconds * 1000);
  else d = new Date(rawDate);

  if (!d || Number.isNaN(d.getTime())) return null;
  const datePart = d.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
  const timePart = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  return `Aggiornato il ${datePart} ${timePart}, da ${author}`;
}

export function formatBrandPlainText(rawBrand, currentUser = null) {
  const b = mergeBrandWithDefaults(rawBrand);
  const hist = formatBrandHistoryLine(b, currentUser);
  const s = b.sectionIcons || {};
  return [
    "BRAND E INTERFACCIA (#/impostazioni)",
    ...(hist ? [hist] : []),
    `- Nome app: ${b.appName}`,
    `- Colori: sfondo ${b.bgColor} | testo ${b.textColor} | accento ${b.accentColor}`,
    `- Variante logo: ${b.logoVariant === "square" ? "Picco nel quadrato arrotondato" : "Solo picco (senza quadrato)"}`,
    `- Icone sezioni: Soldi=${s.soldi}, Ferie=${s.ferie}, Idee=${s.idee}, Viaggi=${s.viaggi}, Palestra=${s.palestra}, Impostazioni=${s.impostazioni}`,
  ].join("\n");
}


