import { doc, getDoc, setDoc, Timestamp } from "firebase/firestore";
import { userConfigDoc } from "./userScope";
import { getAuthorName } from "./authUser";

export const DEFAULT_IDEE_STATUSES = [
  {
    id: "nuova",
    label: "Nuova",
    color: "#2ee6a6",
    badgeClass: "bc-idea-stato-nuova",
    showInActiveList: true,
    isArchive: false,
    order: 0,
  },
  {
    id: "da_valutare",
    label: "Da valutare",
    color: "#d97706",
    badgeClass: "bc-idea-stato-valutare",
    showInActiveList: true,
    isArchive: false,
    order: 1,
  },
  {
    id: "in_corso",
    label: "In corso",
    color: "#6d28d9",
    badgeClass: "bc-idea-stato-corso",
    showInActiveList: true,
    isArchive: false,
    order: 2,
  },
  {
    id: "fatta",
    label: "Fatta",
    color: "#065f46",
    badgeClass: "bc-idea-stato-fatta",
    showInActiveList: false,
    isArchive: true,
    order: 3,
  },
  {
    id: "scartata",
    label: "Scartata",
    color: "#475569",
    badgeClass: "bc-idea-stato-scartata",
    showInActiveList: false,
    isArchive: true,
    order: 4,
  },
];

export function normalizeIdeaStatuses(rawStatuses) {
  const list =
    Array.isArray(rawStatuses) && rawStatuses.length > 0
      ? rawStatuses
      : DEFAULT_IDEE_STATUSES;

  return [...list]
    .map((s, idx) => {
      const isArchive = Boolean(s?.isArchive);
      return {
        id: s?.id || `st_idea_${idx}`,
        label: String(s?.label || "").trim() || `Stato ${idx + 1}`,
        color: s?.color || "#475569",
        badgeClass: s?.badgeClass || "",
        showInActiveList:
          s?.showInActiveList !== undefined ? Boolean(s.showInActiveList) : !isArchive,
        isArchive,
        order: typeof s?.order === "number" ? s.order : idx,
      };
    })
    .sort((a, b) => a.order - b.order);
}

export function findIdeaStatusMeta(idea, statuses = DEFAULT_IDEE_STATUSES) {
  const list = normalizeIdeaStatuses(statuses);
  const statusId = String(idea?.statoId || "").trim().toLowerCase();
  const statusLabel = String(idea?.stato || "").trim().toLowerCase();

  const found = list.find(
    (s) =>
      (statusId && s.id.toLowerCase() === statusId) ||
      (statusLabel && s.label.toLowerCase() === statusLabel)
  );

  if (found) return found;
  return list[0] || DEFAULT_IDEE_STATUSES[0];
}

export function isIdeaArchivedByMeta(idea, statuses = DEFAULT_IDEE_STATUSES) {
  const meta = findIdeaStatusMeta(idea, statuses);
  return Boolean(meta?.isArchive) || meta?.showInActiveList === false;
}

export function isIdeaActiveByMeta(idea, statuses = DEFAULT_IDEE_STATUSES) {
  return !isIdeaArchivedByMeta(idea, statuses);
}

export function filterActiveIdeas(ideas = [], statuses = DEFAULT_IDEE_STATUSES) {
  return (Array.isArray(ideas) ? ideas : []).filter((idea) =>
    isIdeaActiveByMeta(idea, statuses)
  );
}

export async function loadOrInitIdeaStatuses(db, user) {
  const ref = userConfigDoc(db, "settings", user.uid, "idee_statuses");
  const snap = await getDoc(ref);
  if (snap.exists() && Array.isArray(snap.data()?.items)) {
    return normalizeIdeaStatuses(snap.data().items);
  }
  const now = Timestamp.now();
  const author = getAuthorName(user);
  const items = normalizeIdeaStatuses(DEFAULT_IDEE_STATUSES);
  await setDoc(
    ref,
    {
      items,
      schemaVersion: 16,
      creato_da: user.uid,
      autore_nome: author,
      updatedAt: now,
    },
    { merge: true }
  );
  return items;
}

export async function saveIdeaStatuses(db, user, items) {
  const normalized = normalizeIdeaStatuses(
    items.map((it, idx) => ({ ...it, order: idx }))
  );
  const now = Timestamp.now();
  const author = getAuthorName(user);
  await setDoc(
    userConfigDoc(db, "settings", user.uid, "idee_statuses"),
    {
      items: normalized,
      schemaVersion: 16,
      creato_da: user.uid,
      autore_nome: author,
      updatedAt: now,
    },
    { merge: true }
  );
  return normalized;
}
