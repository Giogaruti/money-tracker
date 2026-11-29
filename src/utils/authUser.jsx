function formatDisplayName(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function looksLikeRawUid(val) {
  return typeof val === "string" && val.length >= 20 && !val.includes(" ") && !val.includes("@");
}

/**
 * Restituisce sempre lo stesso nome visualizzato per l'utente loggato:
 * 1) `user.displayName` se impostato sul profilo
 * 2) altrimenti la parte prima della `@` dell'email con la prima lettera maiuscola.
 */
export function getAuthorName(user) {
  if (!user) return "Utente";
  if (user.displayName && user.displayName.trim()) {
    return formatDisplayName(user.displayName.trim());
  }
  if (user.email) {
    const localPart = user.email.split("@")[0].trim();
    return formatDisplayName(localPart) || "Utente";
  }
  return "Utente";
}

/**
 * Risolve in modo uniforme il nome dell'autore di qualsiasi documento Firestore
 * o oggetto utente, evitando differenze di maiuscole o UID grezzi.
 */
export function resolveAuthorDisplay(item, currentUser = null) {
  if (!item) return currentUser ? getAuthorName(currentUser) : "Utente";

  // Se è un oggetto Firebase User
  if (typeof item.email === "string" || typeof item.displayName === "string") {
    return getAuthorName(item);
  }

  // Se il documento appartiene all'utente corrente, usa sempre il suo nome profilo uniforme
  if (
    currentUser &&
    (item.creato_da === currentUser.uid || item.userId === currentUser.uid)
  ) {
    return getAuthorName(currentUser);
  }

  if (item.autore_nome && !looksLikeRawUid(item.autore_nome)) {
    return formatDisplayName(item.autore_nome);
  }

  if (item.autore && !looksLikeRawUid(item.autore)) {
    return formatDisplayName(item.autore);
  }

  if (item.creato_da && !looksLikeRawUid(item.creato_da)) {
    return formatDisplayName(item.creato_da);
  }

  return currentUser ? getAuthorName(currentUser) : "Utente";
}

function toMillis(val) {
  if (!val) return 0;
  if (typeof val?.seconds === "number") return val.seconds * 1000;
  if (val instanceof Date) return val.getTime();
  const parsed = new Date(val).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function getLastModification(items = [], currentUser = null) {
  const list = Array.isArray(items)
    ? items.filter(Boolean)
    : [items].filter(Boolean);
  if (list.length === 0) return null;

  let latest = null;
  let latestMs = 0;

  for (const item of list) {
    const ms = Math.max(
      toMillis(item.updatedAt),
      toMillis(item.createdAt),
      toMillis(item.date)
    );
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
