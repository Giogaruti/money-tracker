import React, { useState, useEffect, useMemo, useRef } from "react";
import { userQuery, userConfigDoc } from "../utils/userScope";
import { db, storage } from "../firebase/config";
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  Timestamp,
} from "firebase/firestore";
import { ref as storageRef, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";
import AddTransaction from "./AddTransaction";
import LastUpdatedBar from "./LastUpdatedBar";
import { SectionIcon } from "./BrandIcons";
import { getAuthorName } from "../utils/authUser";
import { getSectionName } from "../utils/sectionsConfig";
import { formatCurrency, getTransactionTipo, getLinkedRefundsMap, getNetExpenseAmount, getTransactionDate } from "../utils/financeUtils";
import { PROJECTION_MONTHS } from "../utils/pianoUtils";
import {
  TRIP_STATES,
  PAYMENT_SOURCES,
  normalizePaymentSource,
  computeEffectiveTripState,
  canAddTripExpenses,
  getTripStateBadgeClass,
  usesDepositForTrip,
  getTripProjectionImpact,
} from "../utils/viaggiUtils";
import { computeTripLeaveProposal } from "../utils/viaggiFerieUtils";
import { createBackupSnapshot, runViaggiUnificationMigration } from "../utils/viaggiMigration";
import {
  Palmtree,
  Compass,
  Plus,
  Edit2,
  Trash2,
  Send,
  Paperclip,
  FileText,
  ExternalLink,
  Loader2,
  Download,
  Lock,
  CalendarCheck,
  AlertTriangle,
} from "lucide-react";

const EMPTY_TRIP_FORM = {
  nome: "",
  startDate: "",
  endDate: "",
  quando: "",
  costoStimato: "",
  costoTetto: "",
  siPagaDa: "BBVA",
  stato: "Idea",
  meseProiezione: "",
  note: "",
};

function formatEuro(val) {
  return formatCurrency(val);
}

function TripAttachmentsSection({ collectionName, itemId, itemName, allegati = [], user }) {
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const fileInputRef = useRef(null);
  const list = Array.isArray(allegati) ? allegati : [];

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploading(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `users/${user.uid}/${collectionName}/${itemId}/${Date.now()}_${safeName}`;
      const fileRef = storageRef(storage, storagePath);
      await uploadBytes(fileRef, file, { contentType: file.type || "application/octet-stream" });
      const downloadUrl = await getDownloadURL(fileRef);
      const nextList = [
        {
          id: `att_${Date.now()}`,
          name: file.name,
          url: downloadUrl,
          storagePath,
          uploadedAt: new Date().toISOString(),
          uploadedBy: getAuthorName(user),
        },
        ...list,
      ];
      await updateDoc(doc(db, collectionName, itemId), { allegati: nextList, updatedAt: Timestamp.now() });
      toast.success(`Documento "${file.name}" allegato`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteAttachment = async (att) => {
    if (!user || !window.confirm(`Eliminare l'allegato "${att.name}"?`)) return;
    setDeletingId(att.id);
    try {
      if (att.storagePath) {
        try { await deleteObject(storageRef(storage, att.storagePath)); } catch (_) {}
      }
      await updateDoc(doc(db, collectionName, itemId), {
        allegati: list.filter((a) => a.id !== att.id),
        updatedAt: Timestamp.now(),
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <Paperclip size={12} /> Allegati ({list.length})
        </p>
        <input ref={fileInputRef} type="file" onChange={handleFileSelected} disabled={uploading} aria-label={`Allega documento a ${itemName}`} className="hidden" />
        <Button type="button" size="sm" variant="outline" disabled={uploading} onClick={() => fileInputRef.current?.click()} className="h-8 rounded-xl text-[10px] font-black uppercase bg-white">
          {uploading ? <Loader2 size={12} className="mr-1 animate-spin" /> : <Paperclip size={12} className="mr-1" />}
          Allega documento
        </Button>
      </div>
      {list.map((att) => (
        <div key={att.id} className="p-2 rounded-xl bg-white border border-slate-100 flex items-center justify-between gap-2">
          <a href={att.url} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-slate-900 hover:underline truncate flex items-center gap-1.5">
            <FileText size={13} className="text-blue-600 shrink-0" /> {att.name}
          </a>
          <div className="flex items-center gap-1 shrink-0">
            <a href={att.url} target="_blank" rel="noopener noreferrer" className="p-1 text-slate-400 hover:text-blue-600"><ExternalLink size={13} /></a>
            <button type="button" disabled={deletingId === att.id} onClick={() => handleDeleteAttachment(att)} className="p-1 text-slate-400 hover:text-rose-600"><Trash2 size={13} /></button>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Vacanze({ transactions = [], settings = null, appParams = null, brand = null }) {
  const [activeSubTab, setActiveSubTab] = useState("attivi");
  const [trips, setTrips] = useState([]);
  const [legacyPlanned, setLegacyPlanned] = useState([]);
  const [legacyVacations, setLegacyVacations] = useState([]);
  const [loadedTrips, setLoadedTrips] = useState(false);

  const [ferieConfig, setFerieConfig] = useState(null);
  const [ferieRecords, setFerieRecords] = useState([]);

  const [isTripDialogOpen, setIsTripDialogOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState(null);
  const [tripForm, setTripForm] = useState(EMPTY_TRIP_FORM);

  const [selectedTripForExpense, setSelectedTripForExpense] = useState(null);
  const [isExpenseDialogOpen, setIsExpenseDialogOpen] = useState(false);
  const [syncingTripId, setSyncingTripId] = useState(null);
  const [migrating, setMigrating] = useState(false);

  // Proposta Ferie (crea / aggiorna / rimuovi) — richiede sempre conferma esplicita
  const [leaveProposal, setLeaveProposal] = useState(null); // { mode: 'create'|'update'|'remove', trip, calc, linkedRecords }
  const [applyingLeave, setApplyingLeave] = useState(false);

  const auth = getAuth();
  const user = auth.currentUser;
  const refundsMap = useMemo(() => getLinkedRefundsMap(transactions), [transactions]);

  useEffect(() => {
    if (!user) return;
    const unsubViaggi = onSnapshot(userQuery(db, "viaggi", user.uid), (snap) => {
      setTrips(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoadedTrips(true);
    });
    const unsubPlanned = onSnapshot(userQuery(db, "planned_trips", user.uid), (snap) => {
      setLegacyPlanned(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const unsubVac = onSnapshot(userQuery(db, "vacations", user.uid), (snap) => {
      setLegacyVacations(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const unsubFerieCfg = onSnapshot(userConfigDoc(db, "ferie_config", user.uid), (snap) => {
      setFerieConfig(snap.exists() ? snap.data() : null);
    });
    const unsubFerieRec = onSnapshot(userQuery(db, "ferie_registro", user.uid), (snap) => {
      setFerieRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => {
      unsubViaggi();
      unsubPlanned();
      unsubVac();
      unsubFerieCfg();
      unsubFerieRec();
    };
  }, [user]);

  const linkedFerieByTripId = useMemo(() => {
    const map = new Map();
    ferieRecords.forEach((r) => {
      if (!r.linkedTripId) return;
      if (!map.has(r.linkedTripId)) map.set(r.linkedTripId, []);
      map.get(r.linkedTripId).push(r);
    });
    return map;
  }, [ferieRecords]);

  const effectiveFerieConfig = useMemo(() => {
    const base = ferieConfig || {};
    const appHolidays = appParams?.orario?.festivitaPerAnno;
    if (!appHolidays) return base;
    const nextAnni = { ...(base.anni || {}) };
    Object.entries(appHolidays).forEach(([yr, list]) => {
      nextAnni[yr] = { ...(nextAnni[yr] || {}), festivita: list };
    });
    return { ...base, anni: nextAnni };
  }, [ferieConfig, appParams]);

  const maybeProposeFerieForTrip = (trip, { forceCreateOrUpdate = false, forceRemove = false } = {}) => {
    const linked = linkedFerieByTripId.get(trip.id) || [];
    if (forceRemove) {
      if (linked.length > 0) {
        setLeaveProposal({ mode: "remove", trip, linkedRecords: linked });
      }
      return;
    }
    const calc = computeTripLeaveProposal(trip, effectiveFerieConfig, ferieRecords);
    if (!calc.valid) return;
    if (linked.length > 0 && forceCreateOrUpdate) {
      setLeaveProposal({ mode: "update", trip, calc, linkedRecords: linked });
    } else if (linked.length === 0) {
      setLeaveProposal({ mode: "create", trip, calc, linkedRecords: [] });
    }
  };

  const handleConfirmLeaveProposal = async () => {
    if (!user || !leaveProposal) return;
    setApplyingLeave(true);
    try {
      const { mode, trip, calc, linkedRecords } = leaveProposal;
      const now = Timestamp.now();
      const author = getAuthorName(user);

      if (mode === "remove") {
        for (const rec of linkedRecords) {
          await deleteDoc(doc(db, "ferie_registro", rec.id));
        }
        await updateDoc(doc(db, "viaggi", trip.id), {
          linkedFerieIds: [],
          updatedAt: now,
        });
        toast.success(`Rimossa la voce ferie collegata a "${trip.nome}"`);
      } else {
        // Garantisce al massimo una voce ferie collegata per viaggio (nessun doppione)
        for (const rec of linkedRecords) {
          await deleteDoc(doc(db, "ferie_registro", rec.id));
        }
        const createdIds = [];
        for (const item of calc.dates) {
          const ref = await addDoc(collection(db, "ferie_registro"), {
            data: item.iso,
            anno: item.iso.slice(0, 4),
            categoria: item.categoria,
            quantita: item.quantita,
            unita: item.unita,
            momento: item.categoria === "ferie_ore" ? "Mattina" : "Intera giornata",
            stato: "Pianificato",
            voce: trip.nome,
            nota: `Collegato al viaggio ${trip.nome}`,
            linkedTripId: trip.id,
            userId: user.uid,
            creato_da: user.uid,
            autore_nome: author,
            createdAt: now,
            updatedAt: now,
          });
          createdIds.push(ref.id);
        }
        await updateDoc(doc(db, "viaggi", trip.id), {
          linkedFerieIds: createdIds,
          updatedAt: now,
        });
        toast.success(
          mode === "update"
            ? `Aggiornata la voce ferie collegata a "${trip.nome}"`
            : `Aggiunta voce ferie pianificata per "${trip.nome}"`
        );
      }
      setLeaveProposal(null);
    } finally {
      setApplyingLeave(false);
    }
  };

  const handleStateChange = async (trip, nextState) => {
    if (!user) return;
    const prevState = computeEffectiveTripState(trip);
    await updateDoc(doc(db, "viaggi", trip.id), {
      stato: nextState,
      updatedAt: Timestamp.now(),
    });
    toast.success(`Stato di "${trip.nome}" impostato su ${nextState}`);

    const linked = linkedFerieByTripId.get(trip.id) || [];
    if (nextState === "Conclusa" && linked.length > 0) {
      for (const rec of linked) {
        await updateDoc(doc(db, "ferie_registro", rec.id), {
          stato: "Fatto",
          updatedAt: Timestamp.now(),
        });
      }
      toast.success(`Voce ferie collegata a "${trip.nome}" segnata come goduta (Fatto)`);
    } else if (nextState === "Date fissate" && prevState !== "Date fissate") {
      maybeProposeFerieForTrip({ ...trip, stato: nextState }, { forceCreateOrUpdate: linked.length > 0 });
    } else if (nextState === "Idea" && linked.length > 0) {
      maybeProposeFerieForTrip(trip, { forceRemove: true });
    }
  };

  const handleSaveTrip = async (e) => {
    e.preventDefault();
    if (!tripForm.nome.trim() || !user) return;
    const now = Timestamp.now();
    const author = getAuthorName(user);
    const datesChanged =
      editingTrip &&
      (editingTrip.startDate !== (tripForm.startDate || "") ||
        editingTrip.endDate !== (tripForm.endDate || ""));

    const payload = {
      nome: tripForm.nome.trim(),
      startDate: tripForm.startDate || "",
      endDate: tripForm.endDate || "",
      quando:
        (tripForm.quando || "").trim() ||
        (tripForm.startDate ? `${tripForm.startDate}${tripForm.endDate ? ` - ${tripForm.endDate}` : ""}` : ""),
      costoStimato: parseFloat(tripForm.costoStimato) || 0,
      costoTetto: tripForm.costoTetto !== "" ? parseFloat(tripForm.costoTetto) || null : null,
      siPagaDa: normalizePaymentSource(tripForm.siPagaDa || "BBVA"),
      stato: tripForm.stato || "Idea",
      meseProiezione: (tripForm.meseProiezione || "").trim(),
      note: (tripForm.note || "").trim(),
      userId: editingTrip?.userId || user.uid,
      creato_da: editingTrip?.creato_da || user.uid,
      autore_nome: editingTrip?.autore_nome || author,
      updatedAt: now,
    };

    let savedTrip = null;
    if (editingTrip) {
      await updateDoc(doc(db, "viaggi", editingTrip.id), payload);
      savedTrip = { id: editingTrip.id, ...editingTrip, ...payload };
      toast.success("Viaggio aggiornato");
    } else {
      payload.createdAt = now;
      payload.allegati = [];
      const ref = await addDoc(collection(db, "viaggi"), payload);
      savedTrip = { id: ref.id, ...payload };
      toast.success("Viaggio creato");
    }

    setIsTripDialogOpen(false);
    setEditingTrip(null);

    const linked = linkedFerieByTripId.get(savedTrip.id) || [];
    if (payload.stato === "Conclusa" && linked.length > 0) {
      for (const rec of linked) {
        await updateDoc(doc(db, "ferie_registro", rec.id), { stato: "Fatto", updatedAt: now });
      }
    } else if (datesChanged && linked.length > 0) {
      maybeProposeFerieForTrip(savedTrip, { forceCreateOrUpdate: true });
    } else if (payload.stato === "Date fissate" && linked.length === 0) {
      maybeProposeFerieForTrip(savedTrip);
    }
  };

  const handleDownloadBackup = () => {
    const payload = createBackupSnapshot(legacyPlanned, legacyVacations, transactions);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `backup_viaggi_step56_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunMigration = async () => {
    if (!user) return;
    setMigrating(true);
    try {
      await runViaggiUnificationMigration({ db, user, plannedTrips: legacyPlanned, vacations: legacyVacations, transactions });
      toast.success("Migrazione viaggi completata");
    } finally {
      setMigrating(false);
    }
  };

  const tripStatsMap = useMemo(() => {
    const map = new Map();
    trips.forEach((trip) => {
      const ids = new Set([trip.id, trip.legacyVacationId].filter(Boolean));
      const movs = transactions.filter((t) => ids.has(t.vacationId));
      const uscite = movs
        .filter((t) => getTransactionTipo(t) === "uscita")
        .reduce((acc, curr) => acc + getNetExpenseAmount(curr, refundsMap), 0);
      const entrate = movs
        .filter((t) => {
          const tipo = getTransactionTipo(t);
          return tipo === "entrata" || (tipo === "rimborso" && !t.rimborsa_movimento);
        })
        .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);
      map.set(trip.id, {
        movimenti: movs,
        uscite,
        entrate,
        costoNetto: uscite - entrate,
        effectiveState: computeEffectiveTripState(trip),
      });
    });
    return map;
  }, [trips, transactions, refundsMap]);

  const activeTrips = useMemo(() => trips.filter((t) => computeEffectiveTripState(t) !== "Conclusa"), [trips]);
  const completedTrips = useMemo(() => trips.filter((t) => computeEffectiveTripState(t) === "Conclusa"), [trips]);
  const visibleTrips = activeSubTab === "concluse" ? completedTrips : activeTrips;

  const totalDepositProjection = useMemo(
    () =>
      activeTrips
        .filter((t) => usesDepositForTrip(t))
        .reduce((acc, t) => acc + getTripProjectionImpact(t, tripStatsMap.get(t.id)?.costoNetto || 0), 0),
    [activeTrips, tripStatsMap]
  );

  const openCreateTrip = () => {
    setEditingTrip(null);
    setTripForm(EMPTY_TRIP_FORM);
    setIsTripDialogOpen(true);
  };

  const openEditTrip = (trip) => {
    setEditingTrip(trip);
    setTripForm({
      nome: trip.nome || "",
      startDate: trip.startDate || "",
      endDate: trip.endDate || "",
      quando: trip.quando || "",
      costoStimato: trip.costoStimato ?? "",
      costoTetto: trip.costoTetto ?? "",
      siPagaDa: normalizePaymentSource(trip.siPagaDa || "BBVA"),
      stato: computeEffectiveTripState(trip),
      meseProiezione: trip.meseProiezione || "",
      note: trip.note || "",
    });
    setIsTripDialogOpen(true);
  };

  const handleDeleteTrip = async (trip) => {
    if (!window.confirm(`Eliminare il viaggio "${trip.nome}"?`)) return;
    await deleteDoc(doc(db, "viaggi", trip.id));
    toast.success("Viaggio eliminato");
  };

  const handlePushToPiano = async (trip) => {
    if (!user || !trip.meseProiezione) return;
    const stats = tripStatsMap.get(trip.id);
    const impact = getTripProjectionImpact(trip, stats?.costoNetto || 0);
    setSyncingTripId(trip.id);
    try {
      const pianoRef = userConfigDoc(db, "settings", user.uid, "piano");
      const snap = await getDoc(pianoRef);
      const prevOverrides = snap.exists() ? snap.data().proiezioneOverrides || {} : {};
      await setDoc(
        pianoRef,
        {
          proiezioneOverrides: {
            ...prevOverrides,
            [trip.meseProiezione]: {
              ...(prevOverrides[trip.meseProiezione] || {}),
              viaggi: impact,
              nota: `${trip.nome} (stato: ${stats?.effectiveState || trip.stato})`,
            },
          },
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      );
      toast.success(`Proiezione Piano aggiornata (${trip.meseProiezione}: ${formatEuro(impact)})`);
    } finally {
      setSyncingTripId(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2">
            <SectionIcon section="viaggi" variant={brand?.sectionIcons?.viaggi} size={24} color="var(--bc-accent)" />
            {getSectionName(brand, "viaggi")}
          </h2>
          <p className="text-slate-500 text-xs font-medium mt-1">
            Stati viaggio collegati a Ferie (conferma esplicita per creare, aggiornare o rimuovere voci).
          </p>
          <LastUpdatedBar items={[...trips, ...transactions.filter((t) => t.vacationId)]} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={handleDownloadBackup} className="rounded-xl text-xs font-bold h-10">
            <Download size={14} className="mr-1.5" /> Backup JSON
          </Button>
          {(legacyPlanned.length > 0 || legacyVacations.length > 0) && loadedTrips && (
            <Button type="button" variant="outline" disabled={migrating} onClick={handleRunMigration} className="rounded-xl text-xs font-bold h-10">
              {migrating ? "Migrazione..." : "Migra in Viaggi unificati"}
            </Button>
          )}
          <Button id="btn-nuovo-viaggio" onClick={openCreateTrip} className="rounded-xl bg-slate-900 h-10">
            <Plus size={16} className="mr-1.5" /> Nuovo Viaggio
          </Button>
        </div>
      </header>

      {/* PROPOSTA FERIE (RICHIEDE SEMPRE CONFERMA ESPLICITA) */}
      {leaveProposal && (
        <Card id="viaggi-ferie-proposal" className="border-2 border-blue-300 bg-blue-50/80 rounded-[2rem] shadow-lg">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-start gap-2.5">
              <CalendarCheck size={20} className="text-blue-700 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs text-slate-900">
                {leaveProposal.mode === "remove" ? (
                  <p className="font-black">
                    Rimuovere la voce ferie collegata a "{leaveProposal.trip.nome}" ({leaveProposal.linkedRecords.length} voci)?
                  </p>
                ) : (
                  <>
                    <p className="font-black">
                      Questo viaggio richiede {leaveProposal.calc.daysCount} giorni e {leaveProposal.calc.hoursCount} ore di ferie. Aggiungerli alle ferie?
                    </p>
                    <p className="text-slate-700 font-semibold">
                      Saldo che resterebbe dopo ({leaveProposal.calc.yearStr}):{" "}
                      <strong>
                        {leaveProposal.calc.remainingDaysAfter !== null ? `${leaveProposal.calc.remainingDaysAfter} gg` : "da definire"}
                      </strong>{" "}
                      •{" "}
                      <strong>
                        {leaveProposal.calc.remainingHoursAfter !== null ? `${leaveProposal.calc.remainingHoursAfter} ore` : "da definire"}
                      </strong>
                    </p>
                    {(leaveProposal.calc.insufficientDays || leaveProposal.calc.insufficientHours) && (
                      <p className="text-amber-800 font-bold flex items-center gap-1">
                        <AlertTriangle size={14} /> Attenzione: il saldo non basta, ma puoi comunque confermare.
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={applyingLeave} onClick={handleConfirmLeaveProposal} className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black">
                {applyingLeave ? "Salvataggio..." : "Conferma"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setLeaveProposal(null)} className="rounded-xl bg-white text-xs font-bold">
                Non ora
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex gap-2 bg-white p-1.5 rounded-2xl border border-slate-100 shadow-sm">
        <button type="button" onClick={() => setActiveSubTab("attivi")} className={`flex-1 min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 ${activeSubTab === "attivi" ? "bc-tab-active shadow-sm" : "bc-tab-inactive"}`}>
          <Compass size={15} /> Viaggi attivi ({activeTrips.length})
        </button>
        <button type="button" onClick={() => setActiveSubTab("concluse")} className={`flex-1 min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 ${activeSubTab === "concluse" ? "bc-tab-active shadow-sm" : "bc-tab-inactive"}`}>
          <Palmtree size={15} /> Viaggi fatti ({completedTrips.length})
        </button>
      </div>

      {activeSubTab === "attivi" && (
        <Card className="border-none shadow-lg rounded-[2rem] bg-slate-900 text-white">
          <CardContent className="p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Impatto residuo sul Deposito (viaggi non Conclusa)</p>
              <p className="text-2xl font-black text-emerald-400 mt-0.5">{formatEuro(totalDepositProjection)}</p>
            </div>
            <p className="text-xs text-slate-400">Spese abilitate da <strong>Prenotata</strong> e <strong>In corso</strong> (conto predefinito BBVA).</p>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {visibleTrips.map((trip) => {
          const stats = tripStatsMap.get(trip.id) || { movimenti: [], uscite: 0, entrate: 0, costoNetto: 0, effectiveState: trip.stato };
          const state = stats.effectiveState;
          const canAddExp = canAddTripExpenses(state);
          const delta = Number(trip.costoStimato || 0) - stats.costoNetto;
          const linkedFerie = linkedFerieByTripId.get(trip.id) || [];

          return (
            <Card key={trip.id} className="border-none shadow-xl rounded-[2rem] bg-white flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <CardTitle className="text-base font-black text-slate-900">{trip.nome}</CardTitle>
                    <p className="text-xs font-bold text-slate-400 mt-0.5">
                      {trip.startDate || trip.endDate ? `${trip.startDate || "?"} → ${trip.endDate || "?"}` : trip.quando || "Senza date"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => openEditTrip(trip)} title="Modifica" className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg"><Edit2 size={14} /></button>
                    <button type="button" onClick={() => handleDeleteTrip(trip)} title="Elimina" className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"><Trash2 size={14} /></button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge className={`${getTripStateBadgeClass(state)} border-none text-[10px] font-black uppercase`}>{state}</Badge>
                    {linkedFerie.length > 0 && (
                      <Badge className="bg-blue-100 text-blue-800 border-none text-[10px] font-black">
                        Ferie collegate ({linkedFerie.length})
                      </Badge>
                    )}
                  </div>
                  <select value={state} onChange={(e) => handleStateChange(trip, e.target.value)} aria-label={`Stato ${trip.nome}`} className="h-8 px-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-bold outline-none">
                    {TRIP_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-100 text-center">
                  <div><p className="text-[9px] font-black uppercase text-slate-400">Stima</p><p className="text-xs font-black text-slate-900">{formatEuro(trip.costoStimato)}</p></div>
                  <div><p className="text-[9px] font-black uppercase text-slate-400">Consuntivo</p><p className="text-xs font-black text-slate-900">{formatEuro(stats.costoNetto)}</p></div>
                  <div><p className="text-[9px] font-black uppercase text-slate-400">Delta</p><p className={`text-xs font-black ${delta >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{delta >= 0 ? "+" : ""}{formatEuro(delta)}</p></div>
                </div>

                {canAddExp ? (
                  <Button type="button" size="sm" className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold" onClick={() => { setSelectedTripForExpense(trip); setIsExpenseDialogOpen(true); }}>
                    <Plus size={14} className="mr-1" /> Aggiungi spesa al viaggio
                  </Button>
                ) : (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
                    <Lock size={13} className="shrink-0" />
                    {state === "Conclusa" ? "Viaggio concluso: spese in sola lettura." : "Spese abilitate dallo stato Prenotata in poi."}
                  </div>
                )}

                {usesDepositForTrip(trip) && state !== "Conclusa" && trip.meseProiezione && (
                  <Button type="button" size="sm" variant="outline" disabled={syncingTripId === trip.id} onClick={() => handlePushToPiano(trip)} className="w-full rounded-xl text-xs font-bold">
                    <Send size={12} className="mr-1.5" />
                    {syncingTripId === trip.id ? "Aggiornamento..." : `Aggiorna Piano (${trip.meseProiezione})`}
                  </Button>
                )}

                <TripAttachmentsSection collectionName="viaggi" itemId={trip.id} itemName={trip.nome} allegati={trip.allegati} user={user} />

                {stats.movimenti.length > 0 && (
                  <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                    {stats.movimenti.map((mov) => {
                      const tipo = getTransactionTipo(mov);
                      const isPos = tipo === "entrata" || tipo === "rimborso";
                      return (
                        <div key={mov.id} className="flex justify-between items-center text-xs p-2 bg-slate-50 rounded-xl">
                          <div>
                            <p className="font-bold text-slate-800">{mov.label}</p>
                            <p className="text-[10px] text-slate-400">{getTransactionDate(mov).toLocaleDateString("it-IT")} • {mov.conto || "BBVA"}</p>
                          </div>
                          <span className={`font-black ${isPos ? "text-emerald-600" : "text-slate-900"}`}>{isPos ? "+ " : "- "}{formatEuro(mov.amount)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={isTripDialogOpen} onOpenChange={setIsTripDialogOpen}>
        <DialogContent className="sm:max-w-[480px] max-h-[90vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-black">{editingTrip ? "Modifica Viaggio" : "Nuovo Viaggio"}</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">Stato, date, stima e fonte di pagamento.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveTrip} className="space-y-3.5 py-2">
            <div>
              <Label className="text-xs font-black uppercase text-slate-400">Nome viaggio</Label>
              <Input required value={tripForm.nome} onChange={(e) => setTripForm({ ...tripForm, nome: e.target.value })} className="bg-slate-50 border-none rounded-xl font-bold mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label className="text-xs font-black uppercase text-slate-400">Data inizio</Label><Input type="date" value={tripForm.startDate} onChange={(e) => setTripForm({ ...tripForm, startDate: e.target.value })} className="bg-slate-50 border-none rounded-xl font-bold mt-1" /></div>
              <div><Label className="text-xs font-black uppercase text-slate-400">Data fine</Label><Input type="date" value={tripForm.endDate} onChange={(e) => setTripForm({ ...tripForm, endDate: e.target.value })} className="bg-slate-50 border-none rounded-xl font-bold mt-1" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label className="text-xs font-black uppercase text-slate-400">Stato</Label><select value={tripForm.stato} onChange={(e) => setTripForm({ ...tripForm, stato: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-slate-50 text-xs font-bold mt-1">{TRIP_STATES.map((st) => <option key={st} value={st}>{st}</option>)}</select></div>
              <div><Label className="text-xs font-black uppercase text-slate-400">Si paga da</Label><select value={tripForm.siPagaDa} onChange={(e) => setTripForm({ ...tripForm, siPagaDa: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-slate-50 text-xs font-bold mt-1">{PAYMENT_SOURCES.map((src) => <option key={src} value={src}>{src}</option>)}</select></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label className="text-xs font-black uppercase text-slate-400">Costo stimato (€)</Label><Input type="number" step="0.01" required value={tripForm.costoStimato} onChange={(e) => setTripForm({ ...tripForm, costoStimato: e.target.value })} className="bg-slate-50 border-none rounded-xl font-black mt-1" /></div>
              <div><Label className="text-xs font-black uppercase text-slate-400">Mese proiezione Piano</Label><select value={tripForm.meseProiezione} onChange={(e) => setTripForm({ ...tripForm, meseProiezione: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-slate-50 text-xs font-bold mt-1"><option value="">Nessuno</option>{PROJECTION_MONTHS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select></div>
            </div>
            <div><Label className="text-xs font-black uppercase text-slate-400">Note</Label><textarea rows={2} value={tripForm.note} onChange={(e) => setTripForm({ ...tripForm, note: e.target.value })} className="w-full p-3 rounded-xl bg-slate-50 text-xs font-medium mt-1" /></div>
            <Button type="submit" className="bc-btn-primary w-full rounded-xl h-11 font-black">{editingTrip ? "Salva Modifiche" : "Salva Viaggio"}</Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isExpenseDialogOpen} onOpenChange={setIsExpenseDialogOpen}>
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">Spesa per {selectedTripForExpense?.nome}</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">Conto predefinito BBVA (modificabile). Resta fuori dal budget mensile.</DialogDescription>
          </DialogHeader>
          <AddTransaction
            onComplete={() => setIsExpenseDialogOpen(false)}
            vacationId={selectedTripForExpense?.id}
            vacationName={selectedTripForExpense?.nome}
            transactions={transactions}
            settings={{ ...(settings || {}), accounts: ["BBVA", ...((settings?.accounts || []).filter((a) => a !== "BBVA"))] }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
