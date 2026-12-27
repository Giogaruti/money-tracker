import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  setDoc,
  onSnapshot,
  query,
  writeBatch,
  Timestamp,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Lightbulb,
  Plus,
  Pin,
  PinOff,
  Edit2,
  Trash2,
  MessageSquare,
  Send,
  Calendar,
  Tag,
  Link2,
  ExternalLink,
  UserCheck,
  Settings2,
  X,
  CheckCircle2,
  Sparkles,
  BookOpen,
  Search,
  Archive,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Upload,
  AlertTriangle,
  FileText,
} from "lucide-react";
import { getAuthorName, resolveAuthorDisplay } from "../utils/authUser";
import { getSectionName } from "../utils/sectionsConfig";
import LastUpdatedBar from "./LastUpdatedBar";
import { SectionIcon } from "./BrandIcons";
import IdeeImporta from "./IdeeImporta";
import IdeeStato from "./IdeeStato";
import { Plane } from "lucide-react";
import { areDescriptionsSimilar } from "../utils/duplicateUtils";
import { convertIdeaToUnifiedTrip } from "../utils/tripsUnifiedUtils";
import { DEFAULT_TRIP_STATUSES, normalizeTripStatuses } from "../utils/tripStatusesUtils";
import {
  DEFAULT_IDEE_AREE,
  IDEE_STATI,
  IDEE_PRIORITA,
  getStatoBadgeClass,
  getStatoActiveButtonClass,
  getPrioritaBadgeClass,
  toMillis,
  formatIdeaDateTime,
  parseTagsInput,
  normalizeUrl,
  DEMO_IDEAS,
} from "../utils/ideeUtils";

const ARCHIVE_STATES = ["Fatta", "Scartata"];
const ACTIVE_STATES = ["Nuova", "Da valutare", "In corso"];

const EMPTY_FORM = {
  titolo: "",
  testo: "",
  area: "Altro",
  periodo: "",
  tagsText: "",
  stato: "Nuova",
  priorita: "Normale",
  fissata: false,
  fonte: "",
  links: [],
};

function isIdeaReadBy(idea, authorName) {
  if (!authorName) return true;
  if (Array.isArray(idea.letta_da)) {
    return idea.letta_da.includes(authorName);
  }
  // Retrocompatibilità con idee create prima dello Step 27:
  // considerate già lette da chi le ha create, non lette dall'altro account.
  const creator = idea.autore || idea.creato_da || "";
  return creator === authorName;
}

function renderInlineTokens(text, keyPrefix) {
  const tokenRegex =
    /(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<]+)/g;
  const parts = String(text || "").split(tokenRegex);

  return parts.map((part, i) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${i}`} className="font-black text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    const mdLink = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdLink) {
      return (
        <a
          key={`${keyPrefix}-ml-${i}`}
          href={mdLink[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 underline hover:text-blue-800 break-all"
        >
          {mdLink[1]}
        </a>
      );
    }
    if (/^https?:\/\/[^\s<]+$/.test(part)) {
      return (
        <a
          key={`${keyPrefix}-u-${i}`}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 underline hover:text-blue-800 break-all"
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${i}`}>{part}</React.Fragment>;
  });
}

function SimpleRichText({ text }) {
  if (!text || !String(text).trim()) return null;
  const lines = String(text).split(/\r?\n/);
  const blocks = [];
  let currentList = [];

  const flushList = (idx) => {
    if (currentList.length > 0) {
      blocks.push(
        <ul
          key={`ul-${idx}`}
          className="list-disc pl-5 space-y-1 text-xs text-slate-700 leading-relaxed"
        >
          {currentList.map((item, liIdx) => (
            <li key={`li-${idx}-${liIdx}`}>
              {renderInlineTokens(item, `li-${idx}-${liIdx}`)}
            </li>
          ))}
        </ul>
      );
      currentList = [];
    }
  };

  lines.forEach((line, idx) => {
    const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bulletMatch) {
      currentList.push(bulletMatch[1]);
    } else {
      flushList(idx);
      if (line.trim() === "") {
        blocks.push(<div key={`sp-${idx}`} className="h-1.5" />);
      } else {
        blocks.push(
          <p
            key={`p-${idx}`}
            className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap"
          >
            {renderInlineTokens(line, `p-${idx}`)}
          </p>
        );
      }
    }
  });
  flushList("end");

  return <div className="space-y-1.5">{blocks}</div>;
}

export default function Idee({ initialSubTab = "lista", brand = null, onOpenTab = null }) {
  const auth = getAuth();
  const user = auth.currentUser;
  const currentAuthor = getAuthorName(user);

  const [ideas, setIdeas] = useState([]);
  const [aree, setAree] = useState(DEFAULT_IDEE_AREE);
  const [loading, setLoading] = useState(true);

  // Sub-tab: lista (#/idee) | importa (#/idee/importa) | stato (#/idee/stato)
  const [subTab, setSubTabState] = useState(initialSubTab || "lista");

  const setSubTab = (tab) => {
    setSubTabState(tab);
    if (tab === "importa" && window.location.hash !== "#/idee/importa") {
      window.location.hash = "#/idee/importa";
    } else if (tab === "stato" && window.location.hash !== "#/idee/stato") {
      window.location.hash = "#/idee/stato";
    } else if (
      tab === "lista" &&
      (window.location.hash === "#/idee/importa" ||
        window.location.hash === "#/idee/stato")
    ) {
      window.location.hash = "#/idee";
    }
  };

  useEffect(() => {
    if (
      initialSubTab === "importa" ||
      initialSubTab === "stato" ||
      initialSubTab === "lista"
    ) {
      setSubTabState(initialSubTab);
    }
  }, [initialSubTab]);

  // Casella Appunto rapido a una riga in cima alla lista
  const [quickNote, setQuickNote] = useState("");
  const [savingQuick, setSavingQuick] = useState(false);

  // Anti-doppione: { similarIdea, pendingPayload, source: 'form' | 'quick' }
  const [duplicatePrompt, setDuplicatePrompt] = useState(null);

  // Vista principale: Attive vs Archivio (Fatte e Scartate)
  const [viewMode, setViewMode] = useState("attive"); // 'attive' | 'archivio'

  // Ricerca e filtri
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStato, setFilterStato] = useState("all");
  const [filterArea, setFilterArea] = useState("all");
  const [filterAutore, setFilterAutore] = useState("all");
  const [filterTag, setFilterTag] = useState("all");

  // Schede aperte (espandendo una scheda non letta, la segna subito come letta)
  const [expandedIds, setExpandedIds] = useState({});
  const [markingAllRead, setMarkingAllRead] = useState(false);

  // Dialog crea / modifica idea
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingIdea, setEditingIdea] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [saving, setSaving] = useState(false);

  // Dialog gestione elenco aree modificabile
  const [isAreeOpen, setIsAreeOpen] = useState(false);
  const [newAreaName, setNewAreaName] = useState("");

  // Bozze commento per idea
  const [commentDrafts, setCommentDrafts] = useState({});
  const [sendingCommentId, setSendingCommentId] = useState(null);

  // Banner conferma visibile
  const [statusBanner, setStatusBanner] = useState("");
  const [tripStatuses, setTripStatuses] = useState(DEFAULT_TRIP_STATUSES);
  const [unifiedTripsById, setUnifiedTripsById] = useState({});
  const [convertingIdeaId, setConvertingIdeaId] = useState(null);

  useEffect(() => {
    if (!user) return;

    const unsubIdeas = onSnapshot(userQuery(db, "idee", user.uid), (snap) => {
      setIdeas(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });

    const unsubConfig = onSnapshot(userConfigDoc(db, "idee_config", user.uid), (snap) => {
      if (snap.exists() && Array.isArray(snap.data().aree) && snap.data().aree.length > 0) {
        setAree(snap.data().aree);
      } else {
        setAree(DEFAULT_IDEE_AREE);
      }
    });

    const unsubTripStatuses = onSnapshot(
      userConfigDoc(db, "settings", user.uid, "trip_statuses"),
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data()?.items)) {
          setTripStatuses(normalizeTripStatuses(snap.data().items));
        }
      }
    );

    const unsubTrips = onSnapshot(
      userQuery(db, "trips_unified", user.uid),
      (snap) => {
        const map = {};
        snap.docs.forEach((d) => {
          map[d.id] = { id: d.id, ...d.data() };
        });
        setUnifiedTripsById(map);
      }
    );

    return () => {
      unsubIdeas();
      unsubConfig();
      unsubTripStatuses();
      unsubTrips();
    };
  }, [user]);

  // Tag disponibili per il filtro
  const allTags = useMemo(() => {
    const set = new Set();
    ideas.forEach((idea) => {
      if (Array.isArray(idea.tags)) {
        idea.tags.forEach((t) => {
          if (t && String(t).trim()) set.add(String(t).trim());
        });
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "it"));
  }, [ideas]);

  // Conteggi vista Attive / Archivio / Non lette
  const counts = useMemo(() => {
    let activeCount = 0;
    let archiveCount = 0;
    let unreadCount = 0;

    ideas.forEach((idea) => {
      const isArch = ARCHIVE_STATES.includes(idea.stato);
      if (isArch) archiveCount++;
      else activeCount++;

      if (!isIdeaReadBy(idea, currentAuthor)) {
        unreadCount++;
      }
    });

    return { activeCount, archiveCount, unreadCount };
  }, [ideas, currentAuthor]);

  // Filtra e ordina: fissate prima, poi per ultima modifica
  const filteredIdeas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return ideas
      .filter((idea) => {
        const isArch = ARCHIVE_STATES.includes(idea.stato);
        if (viewMode === "attive" && isArch) return false;
        if (viewMode === "archivio" && !isArch) return false;

        if (filterStato !== "all" && (idea.stato || "Nuova") !== filterStato) {
          return false;
        }
        if (filterArea !== "all" && (idea.area || "Altro") !== filterArea) {
          return false;
        }
        if (filterAutore !== "all") {
          const author = idea.autore || idea.creato_da || "Gioele";
          if (author !== filterAutore) return false;
        }
        if (filterTag !== "all") {
          const tags = Array.isArray(idea.tags) ? idea.tags : [];
          if (!tags.some((t) => t.toLowerCase() === filterTag.toLowerCase())) {
            return false;
          }
        }

        if (q) {
          const haystack = [
            idea.titolo,
            idea.testo,
            idea.periodo,
            idea.area,
            idea.fonte,
            idea.autore || idea.creato_da,
            ...(Array.isArray(idea.tags) ? idea.tags : []),
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const pinA = a.fissata ? 1 : 0;
        const pinB = b.fissata ? 1 : 0;
        if (pinA !== pinB) return pinB - pinA;
        return toMillis(b.updatedAt || b.createdAt) - toMillis(a.updatedAt || a.createdAt);
      });
  }, [
    ideas,
    viewMode,
    searchQuery,
    filterStato,
    filterArea,
    filterAutore,
    filterTag,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    filterStato !== "all" ||
    filterArea !== "all" ||
    filterAutore !== "all" ||
    filterTag !== "all";

  const resetFilters = () => {
    setSearchQuery("");
    setFilterStato("all");
    setFilterArea("all");
    setFilterAutore("all");
    setFilterTag("all");
  };

  // Segna una singola idea come letta dall'utente corrente (senza cambiare updatedAt così non salta in cima)
  const markIdeaAsRead = async (idea) => {
    if (!user || isIdeaReadBy(idea, currentAuthor)) return;
    try {
      const existing = Array.isArray(idea.letta_da)
        ? idea.letta_da
        : [idea.autore || idea.creato_da].filter(Boolean);
      const nextRead = Array.from(new Set([...existing, currentAuthor]));
      await updateDoc(doc(db, "idee", idea.id), {
        letta_da: nextRead,
      });
    } catch (err) {
      console.error("Errore segna come letta:", err);
    }
  };

  // Apri / chiudi scheda (se la apro e non era letta, la segna subito come letta)
  const handleToggleExpand = (idea) => {
    const willOpen = !expandedIds[idea.id];
    setExpandedIds((prev) => ({ ...prev, [idea.id]: willOpen }));
    if (willOpen && !isIdeaReadBy(idea, currentAuthor)) {
      markIdeaAsRead(idea);
    }
  };

  // Pulsante "Segna tutto come letto"
  const handleMarkAllAsRead = async () => {
    if (!user) return;
    const unreadIdeas = ideas.filter((i) => !isIdeaReadBy(i, currentAuthor));
    if (unreadIdeas.length === 0) return;

    setMarkingAllRead(true);
    try {
      const batch = writeBatch(db);
      unreadIdeas.forEach((idea) => {
        const existing = Array.isArray(idea.letta_da)
          ? idea.letta_da
          : [idea.autore || idea.creato_da].filter(Boolean);
        const nextRead = Array.from(new Set([...existing, currentAuthor]));
        batch.update(doc(db, "idee", idea.id), { letta_da: nextRead });
      });
      await batch.commit();
      setStatusBanner(`Segnate ${unreadIdeas.length} idee come lette.`);
      toast.success("Tutte le idee segnate come lette");
    } catch (err) {
      console.error("Errore segna tutto come letto:", err);
      toast.error("Errore nell'aggiornamento.");
    } finally {
      setMarkingAllRead(false);
    }
  };

  // --- GESTIONE FORM IDEA ---
  const openCreateDialog = () => {
    setEditingIdea(null);
    setForm({
      ...EMPTY_FORM,
      area: aree[0] || "Altro",
    });
    setNewLinkLabel("");
    setNewLinkUrl("");
    setIsFormOpen(true);
  };

  const openEditDialog = (idea) => {
    setEditingIdea(idea);
    setForm({
      titolo: idea.titolo || "",
      testo: idea.testo || "",
      area: idea.area || aree[0] || "Altro",
      periodo: idea.periodo || "",
      tagsText: Array.isArray(idea.tags) ? idea.tags.join(", ") : "",
      stato: idea.stato || "Nuova",
      priorita: idea.priorita || "Normale",
      fissata: Boolean(idea.fissata),
      fonte: idea.fonte || "",
      links: Array.isArray(idea.links) ? idea.links : [],
    });
    setNewLinkLabel("");
    setNewLinkUrl("");
    setIsFormOpen(true);
  };

  const handleAddLinkToForm = () => {
    const cleanUrl = normalizeUrl(newLinkUrl);
    if (!cleanUrl) return;
    setForm((prev) => ({
      ...prev,
      links: [
        ...(prev.links || []),
        {
          label: newLinkLabel.trim() || cleanUrl.replace(/^https?:\/\//i, "").slice(0, 40),
          url: cleanUrl,
        },
      ],
    }));
    setNewLinkLabel("");
    setNewLinkUrl("");
  };

  const handleRemoveLinkFromForm = (idx) => {
    setForm((prev) => ({
      ...prev,
      links: (prev.links || []).filter((_, i) => i !== idx),
    }));
  };

  const findSimilarIdea = (title, excludeId = null) => {
    const clean = String(title || "").trim();
    if (clean.length < 3) return null;
    return (
      ideas.find(
        (existing) =>
          existing.id !== excludeId &&
          existing.titolo &&
          areDescriptionsSimilar(clean, existing.titolo)
      ) || null
    );
  };

  const executeCreateIdea = async (payload) => {
    if (!user) return;
    const now = Timestamp.now();
    const author = getAuthorName(user);
    await addDoc(collection(db, "idee"), {
      ...payload,
      autore: author,
      creato_da: user.uid, autore_nome: author,
      modificato_da: author,
      letta_da: [author],
      commenti: [],
      userId: user.uid,
      createdAt: now,
      updatedAt: now,
    });
    setStatusBanner(`Nuova idea "${payload.titolo}" salvata da ${author}.`);
    toast.success("Idea creata!");
  };

  const handleAddDuplicateAsComment = async () => {
    if (!user || !duplicatePrompt) return;
    const { similarIdea, pendingPayload } = duplicatePrompt;
    setSaving(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const commentParts = [pendingPayload.titolo];
      if (pendingPayload.periodo) commentParts.push(`Periodo: ${pendingPayload.periodo}`);
      if (pendingPayload.testo) commentParts.push(pendingPayload.testo);
      if (pendingPayload.fonte) commentParts.push(`Fonte: ${pendingPayload.fonte}`);

      const newComment = {
        id: `c_${Date.now()}`,
        autore: author,
        testo: commentParts.join("\n"),
        createdAt: new Date().toISOString(),
      };
      const existingComments = Array.isArray(similarIdea.commenti)
        ? similarIdea.commenti
        : [];

      await updateDoc(doc(db, "idee", similarIdea.id), {
        commenti: [...existingComments, newComment],
        letta_da: [author],
        modificato_da: author,
        updatedAt: now,
      });

      setExpandedIds((prev) => ({ ...prev, [similarIdea.id]: true }));
      setStatusBanner(`Aggiunto come commento all'idea "${similarIdea.titolo}".`);
      toast.success("Aggiunto come commento!");
      setDuplicatePrompt(null);
      setIsFormOpen(false);
      setEditingIdea(null);
      setForm(EMPTY_FORM);
      setQuickNote("");
    } catch (err) {
      console.error("Errore aggiunta commento da doppione:", err);
      toast.error("Errore nel salvataggio del commento.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAnywayFromDuplicate = async () => {
    if (!user || !duplicatePrompt) return;
    setSaving(true);
    try {
      await executeCreateIdea(duplicatePrompt.pendingPayload);
      setDuplicatePrompt(null);
      setIsFormOpen(false);
      setEditingIdea(null);
      setForm(EMPTY_FORM);
      setQuickNote("");
    } catch (err) {
      console.error("Errore creazione forzata idea:", err);
      toast.error("Errore durante il salvataggio.");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickNoteSubmit = async (e) => {
    e.preventDefault();
    const titolo = quickNote.trim();
    if (!user || !titolo) return;

    const payload = {
      titolo,
      testo: "",
      area: "Altro",
      periodo: "",
      tags: [],
      stato: "Nuova",
      priorita: "Normale",
      fissata: false,
      fonte: "",
      links: [],
    };

    const similar = findSimilarIdea(titolo);
    if (similar) {
      setDuplicatePrompt({ similarIdea: similar, pendingPayload: payload, source: "quick" });
      return;
    }

    setSavingQuick(true);
    try {
      await executeCreateIdea(payload);
      setQuickNote("");
    } catch (err) {
      console.error("Errore appunto rapido:", err);
      toast.error("Errore nel salvataggio dell'appunto.");
    } finally {
      setSavingQuick(false);
    }
  };

  const handleSaveIdea = async (e) => {
    e.preventDefault();
    if (!user || !form.titolo.trim()) {
      toast.error("Il titolo è obbligatorio.");
      return;
    }

    const tags = parseTagsInput(form.tagsText);
    let finalLinks = Array.isArray(form.links) ? [...form.links] : [];
    if (newLinkUrl.trim()) {
      const cleanUrl = normalizeUrl(newLinkUrl);
      finalLinks.push({
        label: newLinkLabel.trim() || cleanUrl.replace(/^https?:\/\//i, "").slice(0, 40),
        url: cleanUrl,
      });
    }

    const payload = {
      titolo: form.titolo.trim(),
      testo: form.testo || "",
      area: form.area || "Altro",
      periodo: (form.periodo || "").trim(),
      tags,
      stato: form.stato || "Nuova",
      priorita: form.priorita || "Normale",
      fissata: Boolean(form.fissata),
      fonte: (form.fonte || "").trim(),
      links: finalLinks,
    };

    // Controllo anti-doppione per nuove idee
    if (!editingIdea) {
      const similar = findSimilarIdea(payload.titolo);
      if (similar) {
        setDuplicatePrompt({ similarIdea: similar, pendingPayload: payload, source: "form" });
        return;
      }
    }

    setSaving(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);

      if (editingIdea) {
        await updateDoc(doc(db, "idee", editingIdea.id), {
          ...payload,
          letta_da: [author],
          modificato_da: author,
          updatedAt: now,
        });
        setStatusBanner(`Idea "${payload.titolo}" aggiornata da ${author}.`);
        toast.success("Idea aggiornata!");
      } else {
        await executeCreateIdea(payload);
      }

      setIsFormOpen(false);
      setEditingIdea(null);
      setForm(EMPTY_FORM);
    } catch (err) {
      console.error("Errore salvataggio idea:", err);
      toast.error("Errore durante il salvataggio dell'idea.");
    } finally {
      setSaving(false);
    }
  };

  // Cambio stato con un tocco
  const handleQuickStato = async (idea, newStato) => {
    if (!user || idea.stato === newStato) return;
    try {
      const author = getAuthorName(user);
      await updateDoc(doc(db, "idee", idea.id), {
        stato: newStato,
        modificato_da: author,
        updatedAt: Timestamp.now(),
      });
      setStatusBanner(`Stato di "${idea.titolo}" cambiato in "${newStato}".`);
      toast.success(`Stato → ${newStato}`);
    } catch (err) {
      console.error("Errore cambio stato:", err);
      toast.error("Errore nel cambio stato.");
    }
  };

  const handleTogglePin = async (idea) => {
    if (!user) return;
    try {
      const nextPin = !idea.fissata;
      await updateDoc(doc(db, "idee", idea.id), {
        fissata: nextPin,
        modificato_da: getAuthorName(user),
        updatedAt: Timestamp.now(),
      });
      toast.success(nextPin ? "Idea fissata in alto" : "Idea rimossa da in alto");
    } catch (err) {
      console.error("Errore toggle pin:", err);
    }
  };

  const handleConvertOrOpenTrip = async (idea) => {
    if (!user || !idea) return;
    const existingTripId =
      idea.viaggioCollegatoId && unifiedTripsById[idea.viaggioCollegatoId]
        ? idea.viaggioCollegatoId
        : Object.values(unifiedTripsById).find((t) => t.convertedFromIdeaId === idea.id)?.id ||
          null;

    if (existingTripId) {
      if (onOpenTab) onOpenTab("viaggi");
      else window.location.hash = "#/viaggi";
      return;
    }

    setConvertingIdeaId(idea.id);
    try {
      const res = await convertIdeaToUnifiedTrip(db, user, idea, tripStatuses);
      setStatusBanner(
        res.created
          ? `Idea "${idea.titolo}" convertita in viaggio (collegata senza duplicati).`
          : `Collegato al viaggio esistente per "${idea.titolo}".`
      );
      toast.success(res.created ? "Vacanza creata in Viaggi!" : "Viaggio già collegato!");
    } catch (err) {
      console.error("Errore conversione idea in viaggio:", err);
      toast.error("Errore durante la conversione in viaggio.");
    } finally {
      setConvertingIdeaId(null);
    }
  };

  const handleDeleteIdea = async (idea) => {
    if (!idea.isDemo && !window.confirm(`Eliminare l'idea "${idea.titolo}"?`)) {
      return;
    }
    try {
      await deleteDoc(doc(db, "idee", idea.id));
      setStatusBanner(`Idea "${idea.titolo}" eliminata.`);
      toast.success("Idea eliminata");
    } catch (err) {
      console.error("Errore eliminazione idea:", err);
      toast.error("Errore durante l'eliminazione.");
    }
  };

  // --- COMMENTI IN ORDINE CRONOLOGICO ---
  const handleAddComment = async (e, idea) => {
    e.preventDefault();
    const text = (commentDrafts[idea.id] || "").trim();
    if (!user || !text) return;

    setSendingCommentId(idea.id);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const newComment = {
        id: `c_${Date.now()}`,
        autore: author,
        testo: text,
        createdAt: new Date().toISOString(),
      };
      const existingComments = Array.isArray(idea.commenti) ? idea.commenti : [];

      await updateDoc(doc(db, "idee", idea.id), {
        commenti: [...existingComments, newComment],
        letta_da: [author],
        modificato_da: author,
        updatedAt: now,
      });

      setCommentDrafts((prev) => ({ ...prev, [idea.id]: "" }));
      setStatusBanner(`Commento aggiunto a "${idea.titolo}" da ${author}.`);
      toast.success("Commento aggiunto");
    } catch (err) {
      console.error("Errore aggiunta commento:", err);
      toast.error("Errore nel salvataggio del commento.");
    } finally {
      setSendingCommentId(null);
    }
  };

  const handleDeleteComment = async (idea, commentId) => {
    if (!user) return;
    if (!window.confirm("Eliminare questo commento?")) return;
    try {
      const nextComments = (idea.commenti || []).filter((c) => c.id !== commentId);
      await updateDoc(doc(db, "idee", idea.id), {
        commenti: nextComments,
        modificato_da: getAuthorName(user),
        updatedAt: Timestamp.now(),
      });
      toast.success("Commento eliminato");
    } catch (err) {
      console.error("Errore eliminazione commento:", err);
    }
  };

  // --- GESTIONE AREE PERSONALIZZABILI ---
  const handleAddArea = async (e) => {
    e.preventDefault();
    const name = newAreaName.trim();
    if (!name || !user) return;
    if (aree.some((a) => a.toLowerCase() === name.toLowerCase())) {
      toast.error("Questa area esiste già.");
      return;
    }
    const nextAree = [...aree, name];
    await setDoc(
      userConfigDoc(db, "idee_config", user.uid),
      {
        aree: nextAree,
        creato_da: user.uid, autore_nome: getAuthorName(user),
        updatedAt: Timestamp.now(),
      },
      { merge: true }
    );
    setNewAreaName("");
    toast.success(`Area "${name}" aggiunta`);
  };

  const handleRemoveArea = async (areaToRemove) => {
    if (!user || aree.length <= 1) return;
    const nextAree = aree.filter((a) => a !== areaToRemove);
    await setDoc(
      userConfigDoc(db, "idee_config", user.uid),
      {
        aree: nextAree,
        creato_da: user.uid, autore_nome: getAuthorName(user),
        updatedAt: Timestamp.now(),
      },
      { merge: true }
    );
    toast.success(`Area "${areaToRemove}" rimossa`);
  };

  const handleLoadDemoIdeas = async () => {
    if (!user) return;
    const now = Timestamp.now();
    const author = getAuthorName(user);
    for (const demo of DEMO_IDEAS) {
      await addDoc(collection(db, "idee"), {
        ...demo,
        autore: author,
        creato_da: user.uid, autore_nome: author,
        modificato_da: author,
        letta_da: [],
        userId: user.uid,
        createdAt: now,
        updatedAt: now,
      });
    }
    setStatusBanner("Caricate 2 idee dimostrative (eliminabili con un tocco).");
    toast.success("2 esempi dimostrativi aggiunti");
  };

  if (loading) {
    return <div className="p-10 text-center font-bold">Caricamento Idee...</div>;
  }

  const availableStatesForView = viewMode === "archivio" ? ARCHIVE_STATES : ACTIVE_STATES;

  return (
    <div className="space-y-5 animate-in fade-in duration-500 pb-20">
      {/* HEADER */}
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <SectionIcon section="idee" variant={brand?.sectionIcons?.idee} size={26} color="var(--bc-accent)" />
            {getSectionName(brand, "idee")}
          </h2>
          <p className="text-slate-500 text-xs font-medium mt-1">
            Lista aperta condivisa tra Gioele e Instinct. Tocca una scheda per aprirla e leggerla.
          </p>
          <LastUpdatedBar items={ideas} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            id="btn-stato-idee"
            data-testid="btn-stato-idee"
            type="button"
            variant={subTab === "stato" ? "default" : "outline"}
            onClick={() => setSubTab(subTab === "stato" ? "lista" : "stato")}
            className="rounded-2xl text-xs font-bold h-10"
          >
            <FileText size={14} className="mr-1.5" /> Stato
          </Button>
          <Button
            id="btn-importa-idee"
            data-testid="btn-importa-idee"
            type="button"
            variant={subTab === "importa" ? "default" : "outline"}
            onClick={() => setSubTab(subTab === "importa" ? "lista" : "importa")}
            className="rounded-2xl text-xs font-bold h-10"
          >
            <Upload size={14} className="mr-1.5" /> Importa
          </Button>
          <Button
            id="btn-gestisci-aree-idee"
            type="button"
            variant="outline"
            onClick={() => setIsAreeOpen(true)}
            className="rounded-2xl text-xs font-bold h-10"
          >
            <Settings2 size={14} className="mr-1.5" /> Aree
          </Button>
          <Button
            id="btn-nuova-idea"
            type="button"
            onClick={openCreateDialog}
            className="rounded-2xl bg-slate-900 hover:bg-slate-800 px-5 font-bold h-10"
          >
            <Plus size={15} className="mr-1.5" /> Nuova idea
          </Button>
        </div>
      </header>

      {/* SUB-TAB IMPORTA IN BLOCCO (#/idee/importa) O STATO (#/idee/stato) */}
      {subTab === "importa" ? (
        <IdeeImporta
          ideas={ideas}
          aree={aree}
          onBackToList={() => setSubTab("lista")}
        />
      ) : subTab === "stato" ? (
        <IdeeStato
          ideas={ideas}
          aree={aree}
          onBackToList={() => setSubTab("lista")}
        />
      ) : (
        <>
          {/* CASELLA APPUNTO RAPIDO A UNA RIGA IN CIMA ALLA LISTA */}
          <form
            onSubmit={handleQuickNoteSubmit}
            className="flex gap-2 bg-white p-2.5 rounded-2xl border-2 border-slate-200 focus-within:border-slate-900 shadow-sm transition-colors"
          >
            <Input
              id="idee-appunto-rapido"
              name="appuntoRapido"
              placeholder="Appunto rapido: scrivi una frase e premi Aggiungi..."
              value={quickNote}
              onChange={(e) => setQuickNote(e.target.value)}
              className="border-none bg-transparent shadow-none focus-visible:ring-0 text-xs font-bold h-9"
            />
            <Button
              id="btn-appunto-rapido"
              type="submit"
              disabled={savingQuick || !quickNote.trim()}
              className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black px-4 h-9 shrink-0"
            >
              <Plus size={14} className="mr-1" />
              {savingQuick ? "..." : "Aggiungi"}
            </Button>
          </form>

          {/* AVVISO ANTI-DOPPIONE (APPUNTO RAPIDO O FORM) */}
          {duplicatePrompt && duplicatePrompt.source === "quick" && (
            <div
              id="idee-duplicate-warning"
              role="alert"
              className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-xs font-black text-amber-950">
                    Esiste già un'idea simile: "{duplicatePrompt.similarIdea.titolo}" — aggiungi come commento?
                  </p>
                  <p className="text-[11px] text-amber-800">
                    Puoi accodare la frase come commento all'idea esistente oppure crearne comunque una nuova.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  id="btn-dup-add-comment"
                  type="button"
                  disabled={saving}
                  onClick={handleAddDuplicateAsComment}
                  className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black h-9"
                >
                  Aggiungi come commento
                </Button>
                <Button
                  id="btn-dup-create-anyway"
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={handleCreateAnywayFromDuplicate}
                  className="rounded-xl bg-white text-xs font-bold h-9"
                >
                  Crea comunque nuova idea
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setDuplicatePrompt(null)}
                  className="rounded-xl text-xs font-bold text-slate-500 h-9"
                >
                  Annulla
                </Button>
              </div>
            </div>
          )}

      {/* BARRA CONTATORE NON LETTE + ATTIVE / ARCHIVIO */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white p-3.5 rounded-2xl border border-slate-100 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            id="idee-unread-counter"
            className={`border-none px-3 py-1.5 rounded-xl font-black text-xs ${
              counts.unreadCount > 0
                ? "bg-blue-600 text-white"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {counts.unreadCount === 0
              ? "0 idee nuove da leggere"
              : counts.unreadCount === 1
              ? "1 idea nuova da leggere"
              : `${counts.unreadCount} idee nuove da leggere`}
          </Badge>

          {counts.unreadCount > 0 && (
            <Button
              id="btn-segna-tutto-letto"
              type="button"
              variant="outline"
              size="sm"
              disabled={markingAllRead}
              onClick={handleMarkAllAsRead}
              className="rounded-xl text-xs font-bold h-8"
            >
              <CheckCheck size={14} className="mr-1 text-blue-600" />
              {markingAllRead ? "Aggiornamento..." : "Segna tutto come letto"}
            </Button>
          )}
        </div>

        {/* TOGGLE ATTIVE / ARCHIVIO (FATTE E SCARTATE) */}
        <div className="flex bg-slate-100 p-1 rounded-xl shrink-0">
          <button
            id="btn-vista-attive"
            type="button"
            onClick={() => {
              setViewMode("attive");
              setFilterStato("all");
            }}
            className={`min-h-[44px] px-3.5 py-1.5 rounded-lg text-xs font-black transition-all ${
              viewMode === "attive" ? "bc-tab-active shadow-sm" : "bc-tab-inactive"
            }`}
          >
            Attive ({counts.activeCount})
          </button>
          <button
            id="btn-vista-archivio"
            type="button"
            onClick={() => {
              setViewMode("archivio");
              setFilterStato("all");
            }}
            className={`min-h-[44px] px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
              viewMode === "archivio" ? "bc-tab-active shadow-sm" : "bc-tab-inactive"
            }`}
          >
            <Archive size={12} /> Archivio ({counts.archiveCount})
          </button>
        </div>
      </div>

      {/* RICERCA TESTUALE (ANCHE NEL PERIODO) + FILTRI STATO, AREA, AUTORE, TAG */}
      <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm space-y-3">
        <div className="relative">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <Input
            id="idee-search"
            placeholder='Cerca nel titolo, testo, periodo (es. "primavera 2027"), fonte o tag...'
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 bg-slate-50 border-none rounded-xl h-10 text-xs font-semibold"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <select
            id="idee-filter-stato"
            value={filterStato}
            onChange={(e) => setFilterStato(e.target.value)}
            className="h-9 px-3 rounded-xl bg-slate-50 border-none text-xs font-bold text-slate-700 outline-none"
          >
            <option value="all">Stato: Tutti</option>
            {availableStatesForView.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            id="idee-filter-area"
            value={filterArea}
            onChange={(e) => setFilterArea(e.target.value)}
            className="h-9 px-3 rounded-xl bg-slate-50 border-none text-xs font-bold text-slate-700 outline-none"
          >
            <option value="all">Area: Tutte</option>
            {aree.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <select
            id="idee-filter-autore"
            value={filterAutore}
            onChange={(e) => setFilterAutore(e.target.value)}
            className="h-9 px-3 rounded-xl bg-slate-50 border-none text-xs font-bold text-slate-700 outline-none"
          >
            <option value="all">Autore: Tutti</option>
            <option value="Gioele">Gioele</option>
            <option value="Instinct">Instinct</option>
          </select>

          <select
            id="idee-filter-tag"
            value={filterTag}
            onChange={(e) => setFilterTag(e.target.value)}
            className="h-9 px-3 rounded-xl bg-slate-50 border-none text-xs font-bold text-slate-700 outline-none"
          >
            <option value="all">Tag: Tutti</option>
            {allTags.map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
          </select>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
            <span>
              Trovate <strong>{filteredIdeas.length}</strong> idee
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline"
            >
              <RotateCcw size={11} /> Azzera filtri
            </button>
          </div>
        )}
      </div>

      {/* CONFERMA VISIBILE */}
      {statusBanner && (
        <div
          id="idee-status-banner"
          role="status"
          className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-900 flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            {statusBanner}
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner("")}
            className="text-emerald-700 hover:text-emerald-950 p-1"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* LISTA A SCHEDE IN UNA COLONNA */}
      {ideas.length === 0 ? (
        <Card id="idee-empty-state" className="border border-slate-200 shadow-sm rounded-2xl bg-white">
          <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <p className="text-xs font-bold text-slate-600 flex items-center gap-2">
              <Lightbulb size={16} className="text-amber-500 shrink-0" />
              Nessuna idea salvata. Scrivi qui sopra oppure carica 2 esempi.
            </p>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Button
                type="button"
                onClick={openCreateDialog}
                className="rounded-xl bg-slate-900 text-xs font-bold min-h-[44px]"
              >
                <Plus size={14} className="mr-1" /> Nuova idea
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleLoadDemoIdeas}
                className="rounded-xl text-xs font-bold min-h-[44px]"
              >
                <Sparkles size={14} className="mr-1 text-amber-500" /> Carica 2 esempi
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : filteredIdeas.length === 0 ? (
        <Card className="border-none shadow-sm rounded-[2rem] bg-white">
          <CardContent className="p-8 text-center space-y-2">
            <p className="text-sm font-black text-slate-700">
              {viewMode === "archivio"
                ? "Nessuna idea in archivio (Fatte o Scartate)."
                : "Nessuna idea corrisponde ai filtri selezionati."}
            </p>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resetFilters}
                className="rounded-xl text-xs font-bold"
              >
                Azzera filtri
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredIdeas.map((idea) => {
            const isExpanded = Boolean(expandedIds[idea.id]);
            const isUnread = !isIdeaReadBy(idea, currentAuthor);
            const ideaAuthor = resolveAuthorDisplay(idea, user);
            const comments = [...(Array.isArray(idea.commenti) ? idea.commenti : [])].sort(
              (a, b) => toMillis(a.createdAt) - toMillis(b.createdAt)
            );

            return (
              <Card
                key={idea.id}
                id={`idea-card-${idea.id}`}
                className={`border shadow-sm rounded-[1.75rem] bg-white overflow-hidden transition-all ${
                  isUnread
                    ? "border-blue-300 ring-1 ring-blue-100"
                    : idea.fissata
                    ? "border-amber-300"
                    : "border-slate-100"
                }`}
              >
                {/* INTESTAZIONE SCHEDA (SEMPRE VISIBILE: titolo, area, stato, autore, periodo/date, etichetta Nuova se non letta) */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handleToggleExpand(idea)}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter" || ev.key === " ") {
                      ev.preventDefault();
                      handleToggleExpand(idea);
                    }
                  }}
                  className="p-4 md:p-5 flex items-start justify-between gap-3 cursor-pointer hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start gap-2.5 flex-1 min-w-0">
                    <div className="mt-1 text-slate-400 shrink-0">
                      {isExpanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                    </div>
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isUnread && (
                          <Badge className="bg-blue-600 text-white hover:bg-blue-600 border-none text-[9px] font-black uppercase">
                            Nuova
                          </Badge>
                        )}
                        {idea.fissata && (
                          <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100 border-none text-[9px] font-black uppercase flex items-center gap-0.5">
                            <Pin size={9} /> Fissata
                          </Badge>
                        )}
                        <Badge className="bg-slate-900 text-white hover:bg-slate-900 border-none text-[9px] font-black uppercase">
                          {idea.area || "Altro"}
                        </Badge>
                        <Badge
                          className={`${getStatoBadgeClass(idea.stato)} hover:opacity-90 border-none text-[9px] font-black uppercase`}
                        >
                          {idea.stato || "Nuova"}
                        </Badge>
                        {idea.periodo && (
                          <Badge className="bg-emerald-50 text-emerald-800 hover:bg-emerald-50 border border-emerald-200 text-[9px] font-black flex items-center gap-1">
                            <Calendar size={9} /> {idea.periodo}
                          </Badge>
                        )}
                        {idea.area === "Viaggi" && (idea.convertita || idea.viaggioCollegatoId) && (
                          <Badge className="bg-emerald-600 text-white hover:bg-emerald-600 border-none text-[9px] font-black uppercase">
                            Convertita in viaggio
                          </Badge>
                        )}
                      </div>

                      <h3 className="text-base font-black text-slate-900 tracking-tight leading-snug">
                        {idea.titolo}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold text-slate-400">
                        <span>
                          Autore:{" "}
                          <strong
                            className={
                              ideaAuthor === "Instinct" ? "text-blue-600" : "text-slate-700"
                            }
                          >
                            {ideaAuthor}
                          </strong>
                        </span>
                        <span>Modificata: {formatIdeaDateTime(idea.updatedAt || idea.createdAt)}</span>
                        {comments.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <MessageSquare size={10} /> {comments.length}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* AZIONI RAPIDE */}
                  <div
                    className="flex flex-wrap items-center justify-end gap-1 shrink-0"
                    onClick={(ev) => ev.stopPropagation()}
                  >
                    {idea.area === "Viaggi" && (() => {
                      const isConverted = Boolean(
                        (idea.viaggioCollegatoId && unifiedTripsById[idea.viaggioCollegatoId]) ||
                          idea.convertita ||
                          Object.values(unifiedTripsById).some(
                            (t) => t.convertedFromIdeaId === idea.id
                          )
                      );
                      return (
                        <Button
                          id={`btn-convert-idea-${idea.id}`}
                          data-testid={`btn-convert-idea-${idea.id}`}
                          type="button"
                          size="sm"
                          variant={isConverted ? "outline" : "default"}
                          disabled={convertingIdeaId === idea.id}
                          onClick={() => handleConvertOrOpenTrip(idea)}
                          className={`h-8 px-2.5 rounded-xl text-[10px] font-black uppercase ${
                            isConverted
                              ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                              : "bg-emerald-600 hover:bg-emerald-700 text-white"
                          }`}
                        >
                          <Plane size={12} className="mr-1" />
                          {convertingIdeaId === idea.id
                            ? "..."
                            : isConverted
                            ? "Apri viaggio"
                            : "Diventa vacanza"}
                        </Button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => handleTogglePin(idea)}
                      title={idea.fissata ? "Rimuovi da in alto" : "Fissa in alto"}
                      className={`p-1.5 rounded-xl transition-colors ${
                        idea.fissata
                          ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
                          : "text-slate-400 hover:text-amber-600 hover:bg-amber-50"
                      }`}
                    >
                      {idea.fissata ? <PinOff size={14} /> : <Pin size={14} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditDialog(idea)}
                      title="Modifica idea"
                      className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteIdea(idea)}
                      title={idea.isDemo ? "Elimina esempio con un tocco" : "Elimina idea"}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* CONTENUTO ESPANSO DELLA SCHEDA */}
                {isExpanded && (
                  <CardContent className="px-5 pb-5 pt-0 space-y-4 border-t border-slate-100">
                    {/* CAMBIO STATO CON UN TOCCO */}
                    <div className="pt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1 bg-slate-50 p-1 rounded-2xl border border-slate-100">
                        {IDEE_STATI.map((st) => {
                          const active = (idea.stato || "Nuova") === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleQuickStato(idea, st)}
                              className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase transition-all ${
                                active
                                  ? getStatoActiveButtonClass(st)
                                  : "text-slate-500 hover:bg-white hover:text-slate-900"
                              }`}
                            >
                              {st}
                            </button>
                          );
                        })}
                      </div>

                      <Badge
                        className={`${getPrioritaBadgeClass(idea.priorita)} border-none text-[9px] font-black uppercase`}
                      >
                        Priorità {idea.priorita || "Normale"}
                      </Badge>
                    </div>

                    {/* TESTO FORMATTATO */}
                    {idea.testo && (
                      <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-100">
                        <SimpleRichText text={idea.testo} />
                      </div>
                    )}

                    {/* FONTE, TAG E LINK */}
                    {(idea.fonte ||
                      (Array.isArray(idea.tags) && idea.tags.length > 0) ||
                      (Array.isArray(idea.links) && idea.links.length > 0)) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {idea.fonte && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-[10px] font-bold text-slate-600">
                            <BookOpen size={11} className="text-slate-400" />
                            Fonte: {idea.fonte}
                          </span>
                        )}
                        {Array.isArray(idea.tags) &&
                          idea.tags.map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setFilterTag(t)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[10px] font-bold text-blue-700"
                            >
                              <Tag size={10} /> #{t}
                            </button>
                          ))}
                        {Array.isArray(idea.links) &&
                          idea.links.map((lk, idx) => (
                            <a
                              key={idx}
                              href={normalizeUrl(lk.url)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-[10px] font-black text-indigo-700 transition-colors"
                            >
                              <Link2 size={10} />
                              {lk.label || lk.url}
                              <ExternalLink size={9} />
                            </a>
                          ))}
                      </div>
                    )}

                    {/* COMMENTI IN ORDINE CRONOLOGICO */}
                    <div className="pt-3 border-t border-slate-100 space-y-2.5">
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                        <MessageSquare size={12} className="text-blue-600" />
                        Commenti ({comments.length})
                      </p>

                      {comments.length > 0 && (
                        <div className="space-y-2">
                          {comments.map((c) => (
                            <div
                              key={c.id}
                              className={`p-3 rounded-2xl border text-xs flex justify-between items-start gap-2 ${
                                c.autore === "Instinct"
                                  ? "bg-blue-50/60 border-blue-100"
                                  : "bg-slate-50 border-slate-100"
                              }`}
                            >
                              <div className="space-y-0.5 flex-1">
                                <div className="flex items-center gap-2 text-[10px] font-bold">
                                  <span
                                    className={
                                      c.autore === "Instinct"
                                        ? "text-blue-700 font-black"
                                        : "text-slate-800 font-black"
                                    }
                                  >
                                    {resolveAuthorDisplay({ autore: c.autore }, user)}
                                  </span>
                                  <span className="text-slate-400">
                                    {formatIdeaDateTime(c.createdAt)}
                                  </span>
                                </div>
                                <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                                  {renderInlineTokens(c.testo, `c-${c.id}`)}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteComment(idea, c.id)}
                                title="Elimina commento"
                                className="p-1 text-slate-300 hover:text-rose-600 rounded-lg shrink-0"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => handleAddComment(e, idea)}
                        className="flex gap-2"
                      >
                        <Input
                          id={`commento-input-${idea.id}`}
                          placeholder={`Aggiungi un commento come ${currentAuthor}...`}
                          value={commentDrafts[idea.id] || ""}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({
                              ...prev,
                              [idea.id]: e.target.value,
                            }))
                          }
                          className="bg-slate-50 border-slate-200 rounded-xl h-9 text-xs font-medium"
                        />
                        <Button
                          id={`btn-invia-commento-${idea.id}`}
                          type="submit"
                          disabled={
                            sendingCommentId === idea.id ||
                            !(commentDrafts[idea.id] || "").trim()
                          }
                          className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold shrink-0"
                        >
                          <Send size={13} className="mr-1" /> Invia
                        </Button>
                      </form>
                    </div>
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}

        </>
      )}

      {/* ================================================================= */}
      {/* DIALOG CREA / MODIFICA SCHEDA IDEA                                */}
      {/* ================================================================= */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-black">
              {editingIdea ? "Modifica Idea" : "Nuova Idea"}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Appunta un'idea condivisa. Il campo testo supporta **grassetto**, elenchi puntati (- voce) e link (https://...).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveIdea} className="space-y-4 py-2">
            <div className="space-y-1">
              <Label
                htmlFor="idea-titolo"
                className="text-[10px] font-black uppercase text-slate-400"
              >
                Titolo *
              </Label>
              <Input
                id="idea-titolo"
                name="titolo"
                required
                placeholder="Es. Weekend a Lisbona, Nuovo ETF, Miglioria casa..."
                value={form.titolo}
                onChange={(e) => setForm({ ...form, titolo: e.target.value })}
                className="bg-slate-50 border-none rounded-xl h-11 font-bold"
              />
            </div>

            <div className="space-y-1">
              <Label
                htmlFor="idea-testo"
                className="text-[10px] font-black uppercase text-slate-400"
              >
                Testo (supporta **grassetto**, - elenchi, link https://...)
              </Label>
              <textarea
                id="idea-testo"
                name="testo"
                rows={5}
                placeholder={"Scrivi i dettagli dell'idea...\n- Punto 1\n- **Punto 2 importante**"}
                value={form.testo}
                onChange={(e) => setForm({ ...form, testo: e.target.value })}
                className="w-full p-3 rounded-xl bg-slate-50 border-none text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-slate-900/15 resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label
                  htmlFor="idea-area"
                  className="text-[10px] font-black uppercase text-slate-400"
                >
                  Area
                </Label>
                <select
                  id="idea-area"
                  name="area"
                  value={form.area}
                  onChange={(e) => setForm({ ...form, area: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border-none text-xs font-bold text-slate-800 outline-none"
                >
                  {aree.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                  {!aree.includes(form.area) && form.area && (
                    <option value={form.area}>{form.area}</option>
                  )}
                </select>
              </div>

              <div className="space-y-1">
                <Label
                  htmlFor="idea-periodo"
                  className="text-[10px] font-black uppercase text-slate-400"
                >
                  Periodo / date (libero, facoltativo)
                </Label>
                <Input
                  id="idea-periodo"
                  name="periodo"
                  placeholder='Es. "primavera 2027", "12-15 dic 2026"'
                  value={form.periodo}
                  onChange={(e) => setForm({ ...form, periodo: e.target.value })}
                  className="bg-slate-50 border-none rounded-xl h-10 text-xs font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label
                  htmlFor="idea-stato"
                  className="text-[10px] font-black uppercase text-slate-400"
                >
                  Stato
                </Label>
                <select
                  id="idea-stato"
                  name="stato"
                  value={form.stato}
                  onChange={(e) => setForm({ ...form, stato: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border-none text-xs font-bold outline-none"
                >
                  {IDEE_STATI.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label
                  htmlFor="idea-priorita"
                  className="text-[10px] font-black uppercase text-slate-400"
                >
                  Priorità
                </Label>
                <select
                  id="idea-priorita"
                  name="priorita"
                  value={form.priorita}
                  onChange={(e) => setForm({ ...form, priorita: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border-none text-xs font-bold outline-none"
                >
                  {IDEE_PRIORITA.map((pr) => (
                    <option key={pr} value={pr}>
                      {pr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-400">
                  Fissata in alto
                </Label>
                <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl h-10">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, fissata: false })}
                    className={`rounded-lg text-[10px] font-black uppercase ${
                      !form.fissata ? "bg-slate-900 text-white" : "text-slate-500"
                    }`}
                  >
                    No
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, fissata: true })}
                    className={`rounded-lg text-[10px] font-black uppercase ${
                      form.fissata ? "bg-amber-500 text-white" : "text-slate-500"
                    }`}
                  >
                    Sì
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label
                  htmlFor="idea-tag"
                  className="text-[10px] font-black uppercase text-slate-400"
                >
                  Tag liberi (separati da virgola)
                </Label>
                <Input
                  id="idea-tag"
                  name="tags"
                  placeholder="Es. weekend, budget, urgente"
                  value={form.tagsText}
                  onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
                  className="bg-slate-50 border-none rounded-xl h-10 text-xs font-semibold"
                />
              </div>

              <div className="space-y-1">
                <Label
                  htmlFor="idea-fonte"
                  className="text-[10px] font-black uppercase text-slate-400"
                >
                  Fonte (facoltativa)
                </Label>
                <Input
                  id="idea-fonte"
                  name="fonte"
                  placeholder='Es. "chat WhatsApp del 28/11/2026"'
                  value={form.fonte}
                  onChange={(e) => setForm({ ...form, fonte: e.target.value })}
                  className="bg-slate-50 border-none rounded-xl h-10 text-xs font-semibold"
                />
              </div>
            </div>

            <div className="space-y-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
              <Label className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1">
                <Link2 size={11} /> Link facoltativi
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                <Input
                  id="idea-link-label"
                  placeholder="Etichetta (opz.)"
                  value={newLinkLabel}
                  onChange={(e) => setNewLinkLabel(e.target.value)}
                  className="sm:col-span-2 bg-white border-slate-200 rounded-xl h-9 text-xs"
                />
                <Input
                  id="idea-link-url"
                  placeholder="https://..."
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  className="sm:col-span-2 bg-white border-slate-200 rounded-xl h-9 text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddLinkToForm}
                  className="h-9 rounded-xl text-xs font-bold"
                >
                  <Plus size={13} className="mr-1" /> Aggiungi
                </Button>
              </div>
              {form.links.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {form.links.map((lk, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-700"
                    >
                      {lk.label}
                      <button
                        type="button"
                        onClick={() => handleRemoveLinkFromForm(idx)}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50 rounded-xl border border-slate-100 text-[11px] font-semibold text-slate-500">
              <span className="flex items-center gap-1.5">
                <UserCheck size={13} className="text-slate-400" />
                Autore (automatico dall'account)
              </span>
              <span
                className={
                  (editingIdea?.autore || currentAuthor) === "Instinct"
                    ? "font-black text-blue-600"
                    : "font-black text-slate-800"
                }
              >
                {editingIdea ? resolveAuthorDisplay(editingIdea, user) : currentAuthor}
              </span>
            </div>

            {duplicatePrompt && duplicatePrompt.source === "form" ? (
              <div
                id="idee-form-duplicate-warning"
                role="alert"
                className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 space-y-3"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle size={17} className="text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-xs font-black text-amber-950">
                    Esiste già un'idea simile ("{duplicatePrompt.similarIdea.titolo}"): aggiungi come commento?
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    id="btn-form-dup-add-comment"
                    type="button"
                    disabled={saving}
                    onClick={handleAddDuplicateAsComment}
                    className="flex-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black h-10"
                  >
                    Aggiungi come commento
                  </Button>
                  <Button
                    id="btn-form-dup-create-anyway"
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={handleCreateAnywayFromDuplicate}
                    className="flex-1 rounded-xl bg-white text-xs font-bold h-10"
                  >
                    Crea comunque
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                id="btn-salva-idea"
                type="submit"
                disabled={saving}
                className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs uppercase tracking-widest"
              >
                {saving
                  ? "Salvataggio..."
                  : editingIdea
                  ? "Salva modifiche"
                  : "Salva idea"}
              </Button>
            )}
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG GESTIONE AREE */}
      <Dialog open={isAreeOpen} onOpenChange={setIsAreeOpen}>
        <DialogContent className="sm:max-w-[420px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">Gestisci Aree</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Aggiungi o rimuovi aree per organizzare liberamente le tue idee.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <form onSubmit={handleAddArea} className="flex gap-2">
              <Input
                placeholder="Nuova area (es. Tech, Regali, Auto)"
                value={newAreaName}
                onChange={(e) => setNewAreaName(e.target.value)}
                className="bg-slate-50 border-none rounded-xl h-10 text-xs font-bold"
              />
              <Button type="submit" className="rounded-xl bg-slate-900 h-10 text-xs font-bold">
                <Plus size={14} className="mr-1" /> Aggiungi
              </Button>
            </form>

            <div className="flex flex-wrap gap-2">
              {aree.map((a) => (
                <span
                  key={a}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-bold text-slate-800"
                >
                  {a}
                  {aree.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveArea(a)}
                      title={`Rimuovi ${a}`}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <X size={12} />
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

