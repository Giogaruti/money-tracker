function formatDisplayName(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function looksLikeRawUid(val) {
  return typeof val === "string" && val.length >= 20 && !val.includes(" ") && !val.includes("@");
}

function getEmailLocalPart(user) {
  if (!user?.email) return "";
  return String(user.email).split("@")[0].trim();
}

export function getAuthorName(user) {
  if (!user) return "Utente";
  if (user.displayName && user.displayName.trim()) {
    return formatDisplayName(user.displayName.trim());
  }
  const localPart = getEmailLocalPart(user);
  if (localPart) {
    return formatDisplayName(localPart);
  }
  return "Utente";
}

function matchesCurrentUserAlias(rawStr, currentUser) {
  if (!rawStr || !currentUser) return false;
  const s = String(rawStr).trim();
  if (!s) return false;
  if (s === currentUser.uid) return true;
  if (currentUser.email && s.toLowerCase() === String(currentUser.email).trim().toLowerCase()) {
    return true;
  }
  const localPart = getEmailLocalPart(currentUser);
  if (localPart && s.toLowerCase() === localPart.toLowerCase()) {
    return true;
  }
  return false;
}

export function resolveAuthorDisplay(item, currentUser = null) {
  if (!item) return currentUser ? getAuthorName(currentUser) : "Utente";

  if (typeof item.email === "string" || typeof item.displayName === "string") {
    return getAuthorName(item);
  }

  if (typeof item === "string") {
    if (matchesCurrentUserAlias(item, currentUser)) {
      return getAuthorName(currentUser);
    }
    return looksLikeRawUid(item)
      ? currentUser
        ? getAuthorName(currentUser)
        : "Utente"
      : formatDisplayName(item);
  }

  if (
    currentUser &&
    (item.creato_da === currentUser.uid || item.userId === currentUser.uid)
  ) {
    return getAuthorName(currentUser);
  }

  const candidates = [item.autore_nome, item.autore, item.creato_da];
  for (const cand of candidates) {
    if (!cand) continue;
    if (matchesCurrentUserAlias(cand, currentUser)) {
      return getAuthorName(currentUser);
    }
    if (!looksLikeRawUid(cand)) {
      return formatDisplayName(cand);
    }
  }

  return currentUser ? getAuthorName(currentUser) : "Utente";
}

function toMillis(val) {
  if (!val) return 0;
  if (typeof val?.toDate === "function") return val.toDate().getTime();
  if (typeof val?.seconds === "number") return val.seconds * 1000;
  if (val instanceof Date) return val.getTime();
  const parsed = new Date(val).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function getLastModification(items = [], currentUser = null, options = {}) {
  const { allowFuture = false } = options;
  const maxAllowedMs = allowFuture ? Number.POSITIVE_INFINITY : Date.now() + 60_000;

  const list = Array.isArray(items)
    ? items.filter(Boolean)
    : [items].filter(Boolean);
  if (list.length === 0) return null;

  let latest = null;
  let latestMs = 0;

  for (const item of list) {
    const candidates = [
      toMillis(item.updatedAt),
      toMillis(item.createdAt),
      toMillis(item.date),
    ].filter((ms) => ms > 0 && ms <= maxAllowedMs);

    const ms = candidates.length > 0 ? Math.max(...candidates) : 0;
    if (ms >= latestMs && ms > 0) {
      latestMs = ms;
      latest = {
        date: new Date(ms),
        author: resolveAuthorDisplay(item, currentUser),
      };
    }
  }
  return latest;
}
