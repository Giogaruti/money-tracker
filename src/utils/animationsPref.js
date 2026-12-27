const ANIM_PREF_KEY = "basecamp_animations_pref_v1";

export const ANIMATION_LEVELS = [
  { id: "full", label: "Normale" },
  { id: "subtle", label: "Ridotta" },
  { id: "off", label: "Spento" },
];

export function getAnimationsPref() {
  try {
    const raw = localStorage.getItem(ANIM_PREF_KEY);
    if (raw === "full" || raw === "subtle" || raw === "off") return raw;
  } catch {
    // ignore storage errors
  }
  return "full";
}

export function applyAnimationsPref(level) {
  const normalized = level === "subtle" || level === "off" ? level : "full";
  try {
    localStorage.setItem(ANIM_PREF_KEY, normalized);
  } catch {
    // ignore
  }
  if (typeof document !== "undefined") {
    document.documentElement.dataset.animations = normalized;
    if (normalized === "off") {
      document.documentElement.dataset.motionDensity = "reduced";
    }
  }
  return normalized;
}
