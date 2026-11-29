export function getAuthorName(user) {
  if (!user) return "Utente";
  if (user.displayName && user.displayName.trim()) return user.displayName.trim();
  if (user.email) return user.email.split("@")[0];
  return user.uid || "Utente";
}

function toMillis(val) {
  if (!val) return 0;
  if (typeof val?.seconds === "number") return val.seconds * 1000;
  if (val instanceof Date) return val.getTime();
  const parsed = new Date(val).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function getLastModification(items = []) {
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
        author: item.autore_nome || item.creato_da || "Utente",
      };
    }
  }
  return latest;
}
