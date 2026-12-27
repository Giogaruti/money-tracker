import React, { useState, useEffect, useMemo, useRef } from "react";
import { userQuery, userConfigDoc } from "../utils/userScope";
import { db } from "../firebase/config";
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  Timestamp,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import AddTransaction from "./AddTransaction";
import {
  Palmtree,
  Plus,
  Compass,
  Edit2,
  Trash2,
  Calendar,
  Wallet,
  Archive,
  RotateCcw,
  Ban,
  Settings2,
  ArrowUp,
  ArrowDown,
  Database,
  GitMerge,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import { getSectionName } from "../utils/sectionsConfig";
import {
  formatCurrency,
  getTransactionTipo,
  getLinkedRefundsMap,
  getNetExpenseAmount,
} from "../utils/financeUtils";
import { getProjectionMonthsList } from "../utils/pianoUtils";
import {
  findTripMergeProposals,
  mergeTwoTripsWithBackup,
  rollbackTripMergeFromBackup,
} from "../utils/tripsUnifiedUtils";
import {
  DEFAULT_TRIP_STATUSES,
  loadOrInitTripStatuses,
  saveTripStatuses,
  findTripStatusMeta,
  isTripShownInActiveList,
  cancelTripWithMeta,
  restoreCancelledTrip,
  backupAndMigrateTripStatuses,
  rollbackTripStatusesFromBackup,
  backupAndRepairClosingStatuses,
  sumFutureTripsDeposit,
} from "../utils/tripStatusesUtils";
import LastUpdatedBar from "./LastUpdatedBar";
import { SectionIcon } from "./BrandIcons";

const PAYMENT_SOURCES = [
  "Deposito",
  "Deposito o BBVA",
  "BBVA",
  "Budget mensile",
];

const EMPTY_FORM = {
  nome: "",
  quando: "",
  dataInizio: "",
  dataFine: "",
  costoStimato: "",
  costoTetto: "",
  accontoPagato: "",
  siPagaDa: "Budget mensile",
  stato: "Idea",
  meseProiezione: "",
  note: "",
};

function formatEuro(val) {
  return formatCurrency(val);
}

export default function Vacanze({ transactions = [], settings = null, appParams = null, brand = null }) {
  const [activeSubTab, setActiveSubTab] = useState("attivi"); // 'attivi' | 'archivio' | 'fatte'
  const [trips, setTrips] = useState([]);
  const [statuses, setStatuses] = useState(DEFAULT_TRIP_STATUSES);
  const [leaveRecords, setLeaveRecords] = useState([]);

  // Dialog crea / modifica viaggio
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  // Modale annullamento (niente window.confirm nativo)
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelDate, setCancelDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [pendingLeaveRemoval, setPendingLeaveRemoval] = useState([]);
  const [cancelling, setCancelling] = useState(false);

  // Dialog cancellazione fisica (modale React)
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Dialog gestione stati dinamici & backup
  const [isStatusesOpen, setIsStatusesOpen] = useState(false);
  const [draftStatuses, setDraftStatuses] = useState(DEFAULT_TRIP_STATUSES);
  const [newStatusLabel, setNewStatusLabel] = useState("");
  const [savingStatuses, setSavingStatuses] = useState(false);

  // Dialog fusione viaggi (Passo 26)
  const [isMergeOpen, setIsMergeOpen] = useState(false);
  const [mergePrimaryId, setMergePrimaryId] = useState("");
  const [mergeSecondaryId, setMergeSecondaryId] = useState("");
  const [merging, setMerging] = useState(false);

  // Dialog movimento vacanza
  const [selectedTripForExpense, setSelectedTripForExpense] = useState(null);
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);

  const auth = getAuth();
  const user = auth.currentUser;
  const refundsMap = useMemo(() => getLinkedRefundsMap(transactions), [transactions]);
  const projectionMonths = useMemo(
    () => getProjectionMonthsList(appParams || settings?.appParams || null),
    [appParams, settings]
  );

  useEffect(() => {
    if (!user) return;
    loadOrInitTripStatuses(db, user)
      .then((loaded) => backupAndRepairClosingStatuses(db, user, loaded))
      .then(({ items, fixedCount }) => {
        setStatuses(items);
        setDraftStatuses(items);
        if (fixedCount > 0) {
          toast.info(`Backup salvato: disattivato "Attivi" su ${fixedCount} stati di chiusura.`);
        }
      })
      .catch((err) => console.error("Errore init trip_statuses:", err));

    const unsubStatuses = onSnapshot(userConfigDoc(db, "settings", user.uid, "trip_statuses"), (snap) => {
      if (snap.exists() && Array.isArray(snap.data()?.items)) {
        setStatuses(snap.data().items);
      }
    });

    const unsubUnified = onSnapshot(userQuery(db, "trips_unified", user.uid), (snap) => {
      setTrips(snap.docs.map((d) => ({ id: d.id, _col: "trips_unified", ...d.data() })));
    });

    const unsubLeaves = onSnapshot(userQuery(db, "ferie_registro", user.uid), (snap) => {
      setLeaveRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubStatuses();
      unsubUnified();
      unsubLeaves();
    };
  }, [user]);

  const activeTrips = useMemo(
    () => trips.filter((t) => isTripShownInActiveList(t, statuses)),
    [trips, statuses]
  );

  const archivedTrips = useMemo(
    () => trips.filter((t) => findTripStatusMeta(t, statuses)?.isCancelled),
    [trips, statuses]
  );

  const completedTrips = useMemo(
    () => trips.filter((t) => findTripStatusMeta(t, statuses)?.isClosingState && !findTripStatusMeta(t, statuses)?.isCancelled),
    [trips, statuses]
  );

  const totalFutureDeposit = useMemo(
    () => sumFutureTripsDeposit(trips, statuses),
    [trips, statuses]
  );

  const mergeProposals = useMemo(
    () => findTripMergeProposals(trips),
    [trips]
  );

  const handleConfirmMerge = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!user) return;
    const primary = trips.find((t) => t.id === mergePrimaryId);
    const secondary = trips.find((t) => t.id === mergeSecondaryId);
    if (!primary || !secondary || primary.id === secondary.id) {
      toast.error("Seleziona due viaggi diversi da unire.");
      return;
    }
    setMerging(true);
    try {
      const res = await mergeTwoTripsWithBackup(db, user, primary, secondary);
      toast.success(
        `Unito "${secondary.nome}" in "${primary.nome}" (${res.relinkedCount} spese ricollegate, backup salvato).`
      );
      setIsMergeOpen(false);
      setMergePrimaryId("");
      setMergeSecondaryId("");
    } catch (err) {
      console.error("Errore fusione viaggi:", err);
      toast.error(err.message || "Errore durante la fusione.");
    } finally {
      setMerging(false);
    }
  };

  const handleRollbackMerge26 = async () => {
    if (!user) return;
    try {
      await rollbackTripMergeFromBackup(db, user);
      toast.success("Ripristinata la situazione precedente alla fusione (Passo 26).");
    } catch (err) {
      toast.error(err.message || "Nessun backup Passo 26 trovato.");
    }
  };

  const openCreateDialog = () => {
    setEditingTrip(null);
    setForm(EMPTY_FORM);
    setIsFormOpen(true);
  };

  const openEditDialog = (trip) => {
    setEditingTrip(trip);
    setForm({
      nome: trip.nome || "",
      quando: trip.quandoTesto || trip.quando || "",
      dataInizio: trip.dataInizio || "",
      dataFine: trip.dataFine || "",
      costoStimato: trip.costoStimato ?? "",
      costoTetto: trip.tetto ?? trip.costoTetto ?? "",
      accontoPagato: trip.acconto ?? trip.accontoPagato ?? "",
      siPagaDa: trip.fontePagamento || trip.siPagaDa || "Budget mensile",
      stato: trip.stato || "Idea",
      meseProiezione: trip.meseProiezione || "",
      note: trip.note || "",
    });
    setIsFormOpen(true);
  };

  const handleSaveTrip = async (e) => {
    e.preventDefault();
    if (!form.nome.trim() || !user) return;
    const now = Timestamp.now();
    const author = getAuthorName(user);
    const meta = findTripStatusMeta({ stato: form.stato }, statuses);

    const payload = {
      nome: form.nome.trim(),
      quandoTesto: (form.quando || "").trim(),
      dataInizio: form.dataInizio || "",
      dataFine: form.dataFine || "",
      costoStimato: parseFloat(form.costoStimato) || 0,
      tetto: form.costoTetto !== "" ? parseFloat(form.costoTetto) || null : null,
      acconto: parseFloat(form.accontoPagato) || 0,
      fontePagamento: form.siPagaDa,
      stato: meta.label,
      statoId: meta.id,
      annullato: Boolean(meta.isCancelled),
      meseProiezione: (form.meseProiezione || "").trim(),
      note: (form.note || "").trim(),
      userId: editingTrip?.userId || user.uid,
      creato_da: editingTrip?.creato_da || user.uid,
      autore_nome: editingTrip?.autore_nome || author,
      updatedAt: now,
    };

    if (editingTrip) {
      await updateDoc(doc(db, "trips_unified", editingTrip.id), payload);
      toast.success("Viaggio aggiornato");
    } else {
      await addDoc(collection(db, "trips_unified"), {
        ...payload,
        ferieCollegate: [],
        speseCollegateIds: [],
        allegati: [],
        createdAt: now,
      });
      toast.success("Viaggio aggiunto");
    }
    setIsFormOpen(false);
  };

  const openCancelModal = (trip) => {
    setCancelTarget(trip);
    setCancelReason(trip.motivoAnnullamento || "");
    setCancelDate(new Date().toISOString().slice(0, 10));
    const linked = leaveRecords.filter(
      (r) => r.tripId === trip.id || (Array.isArray(trip.ferieCollegate) && trip.ferieCollegate.includes(r.id))
    );
    setPendingLeaveRemoval(linked);
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelTarget || !user) return;
    setCancelling(true);
    try {
      await cancelTripWithMeta(
        db,
        user,
        cancelTarget._col || "trips_unified",
        cancelTarget,
        cancelReason,
        cancelDate,
        statuses
      );
      toast.success(`"${cancelTarget.nome}" spostato in Archivio annullati`);
      setCancelTarget(null);
    } catch (err) {
      console.error("Errore annullamento viaggio:", err);
      toast.error("Errore durante l'annullamento.");
    } finally {
      setCancelling(false);
    }
  };

  const handleRemoveSingleLinkedLeave = async (rec) => {
    try {
      await deleteDoc(doc(db, "ferie_registro", rec.id));
      setPendingLeaveRemoval((prev) => prev.filter((item) => item.id !== rec.id));
      toast.success(`Rimossa ferie del ${rec.data}`);
    } catch (err) {
      console.error("Errore rimozione ferie collegata:", err);
      toast.error("Errore nella rimozione.");
    }
  };

  const handleRestoreTrip = async (trip) => {
    if (!user) return;
    try {
      await restoreCancelledTrip(db, user, trip._col || "trips_unified", trip, statuses);
      toast.success(`"${trip.nome}" ripristinato allo stato precedente`);
    } catch (err) {
      console.error("Errore ripristino viaggio:", err);
      toast.error("Errore durante il ripristino.");
    }
  };

  const handleConfirmPhysicalDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteDoc(doc(db, deleteTarget._col || "trips_unified", deleteTarget.id));
      toast.success(`"${deleteTarget.nome}" eliminato definitivamente`);
      setDeleteTarget(null);
    } catch (err) {
      console.error("Errore cancellazione fisica:", err);
      toast.error("Errore durante la cancellazione.");
    }
  };

  const handleSaveDraftStatuses = async () => {
    if (!user) return;
    setSavingStatuses(true);
    try {
      const saved = await saveTripStatuses(db, user, draftStatuses);
      setStatuses(saved);
      setDraftStatuses(saved);
      toast.success("Stati del viaggio salvati su Firestore");
      setIsStatusesOpen(false);
    } catch (err) {
      console.error("Errore salvataggio stati:", err);
      toast.error("Errore nel salvataggio degli stati.");
    } finally {
      setSavingStatuses(false);
    }
  };

  const handleMigrateStatusesWithBackup = async () => {
    if (!user) return;
    try {
      const res = await backupAndMigrateTripStatuses(db, user, statuses);
      toast.success(`Backup salvato (${res.backedUp} doc), migrati ${res.migrated}`);
    } catch (err) {
      console.error("Errore migrazione stati:", err);
      toast.error("Errore durante il backup/migrazione.");
    }
  };

  const handleRollbackFromBackup = async () => {
    if (!user) return;
    try {
      const res = await rollbackTripStatusesFromBackup(db, user);
      toast.success(`Ripristinati ${res.restored} documenti dal backup Passo 15`);
    } catch (err) {
      toast.error(err.message || "Impossibile ripristinare il backup.");
    }
  };

  const renderTripCard = (trip, isArchive = false) => {
    const meta = findTripStatusMeta(trip, statuses);
    const movs = transactions.filter((t) => t.vacationId === trip.id);
    const spent = movs
      .filter((t) => getTransactionTipo(t) === "uscita")
      .reduce((acc, curr) => acc + getNetExpenseAmount(curr, refundsMap), 0);

    return (
      <Card key={trip.id} className="border-none shadow-xl rounded-[2rem] bg-white flex flex-col justify-between">
        <CardHeader className="pb-2">
          <div className="flex justify-between items-start gap-2">
            <div>
              <CardTitle className="text-base font-black text-slate-900">{trip.nome}</CardTitle>
              <p className="text-xs font-bold text-slate-400 flex items-center gap-1 mt-0.5">
                <Calendar size={12} />
                {trip.dataInizio
                  ? `${trip.dataInizio}${trip.dataFine ? ` → ${trip.dataFine}` : ""}`
                  : trip.quandoTesto || trip.quando || "Periodo da definire"}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {!isArchive && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditDialog(trip)}
                    title="Modifica"
                    className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => openCancelModal(trip)}
                    title="Segna Annullato"
                    className="p-1.5 text-slate-400 hover:text-amber-600 rounded-lg"
                  >
                    <Ban size={14} />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setDeleteTarget(trip)}
                title="Cancella definitivamente"
                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                style={{ backgroundColor: meta.color, color: "#fff" }}
                className="border-none text-xs font-black uppercase"
              >
                {meta.label}
              </Badge>
              <Badge variant="outline" className="text-xs font-bold flex items-center gap-1">
                <Wallet size={11} /> {trip.fontePagamento || trip.siPagaDa || "Budget mensile"}
              </Badge>
            </div>

            {!isArchive && (
              <select
                value={trip.stato || "Idea"}
                onChange={async (e) => {
                  const chosen = e.target.value;
                  const chosenMeta = findTripStatusMeta({ stato: chosen }, statuses);
                  if (chosenMeta.isCancelled) {
                    openCancelModal(trip);
                    return;
                  }
                  await updateDoc(doc(db, trip._col || "trips_unified", trip.id), {
                    stato: chosenMeta.label,
                    statoId: chosenMeta.id,
                    annullato: false,
                    updatedAt: Timestamp.now(),
                  });
                  toast.success(`Stato aggiornato a ${chosenMeta.label}`);
                }}
                className="h-8 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-bold outline-none"
              >
                {statuses.map((st) => (
                  <option key={st.id} value={st.label}>
                    {st.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex justify-between items-center">
            <div>
              <p className="text-xs font-black uppercase text-slate-400">Costo stimato</p>
              <p className="text-xl font-black text-slate-900">{formatEuro(trip.costoStimato)}</p>
            </div>
            {spent > 0 && (
              <div className="text-right">
                <p className="text-xs font-black uppercase text-emerald-600">Spese registrate</p>
                <p className="text-sm font-black text-emerald-700">{formatEuro(spent)}</p>
              </div>
            )}
          </div>

          {isArchive && (
            <div className="p-3 rounded-2xl bg-rose-50/70 border border-rose-200 text-xs space-y-1">
              <p className="font-black text-rose-800">
                Annullato il {trip.dataAnnullamento || "—"} • Stato precedente: {trip.previousStato || "Idea"}
              </p>
              <p className="text-slate-700">
                Motivo: {trip.motivoAnnullamento || "Nessun motivo indicato"}
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => handleRestoreTrip(trip)}
                className="mt-2 rounded-xl bg-slate-900 text-white text-xs font-black"
              >
                <RotateCcw size={13} className="mr-1.5" /> Ripristina stato precedente
              </Button>
            </div>
          )}

          {!isArchive && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSelectedTripForExpense(trip);
                setIsExpenseOpen(true);
              }}
              className="w-full rounded-xl text-xs font-bold"
            >
              <Plus size={13} className="mr-1" /> Registra spesa sul viaggio
            </Button>
          )}
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 flex items-center gap-2">
            <SectionIcon section="viaggi" variant={brand?.sectionIcons?.viaggi} size={24} color="var(--bc-accent)" />
            {getSectionName(brand, "viaggi")}
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Stati dinamici, archivio annullati con ripristino e collegamento a Ferie e Piano.
          </p>
          <LastUpdatedBar items={trips} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsMergeOpen(true)}
            className="rounded-xl text-xs font-bold"
          >
            <GitMerge size={14} className="mr-1.5" /> Unisci viaggi
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setDraftStatuses(statuses);
              setIsStatusesOpen(true);
            }}
            className="rounded-xl text-xs font-bold"
          >
            <Settings2 size={14} className="mr-1.5" /> Stati & Backup
          </Button>
          <Button onClick={openCreateDialog} className="rounded-xl bg-slate-900 text-xs font-bold">
            <Plus size={15} className="mr-1.5" /> Nuovo Viaggio
          </Button>
        </div>
      </header>

      {mergeProposals.length > 0 && (
        <Card className="border-2 border-amber-300 bg-amber-50 rounded-[2rem] shadow-sm">
          <CardContent className="p-4 space-y-2.5">
            <p className="text-xs font-black text-amber-950 flex items-center gap-1.5">
              <GitMerge size={15} className="text-amber-700" />
              Possibili viaggi duplicati rilevati ({mergeProposals.length}) — conferma prima di unire
            </p>
            {mergeProposals.map((prop) => (
              <div
                key={prop.id}
                className="p-3 rounded-xl bg-white border border-amber-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-xs"
              >
                <div>
                  <span className="font-black text-slate-900">"{prop.primary.nome}"</span>
                  <span className="text-slate-500"> + </span>
                  <span className="font-black text-slate-900">"{prop.secondary.nome}"</span>
                  <span className="ml-2 text-amber-700 font-bold">({prop.reason})</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setMergePrimaryId(prop.primary.id);
                    setMergeSecondaryId(prop.secondary.id);
                    setIsMergeOpen(true);
                  }}
                  className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black h-8"
                >
                  Rivedi e unisci
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap gap-2 bg-white p-1.5 rounded-2xl border border-slate-100 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveSubTab("attivi")}
          className={`flex-1 min-h-[44px] px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 ${
            activeSubTab === "attivi" ? "bc-tab-active" : "bc-tab-inactive"
          }`}
        >
          <Compass size={15} /> Attivi ({activeTrips.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab("archivio")}
          className={`flex-1 min-h-[44px] px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 ${
            activeSubTab === "archivio" ? "bc-tab-active" : "bc-tab-inactive"
          }`}
        >
          <Archive size={15} /> Archivio annullati ({archivedTrips.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab("fatte")}
          className={`flex-1 min-h-[44px] px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 ${
            activeSubTab === "fatte" ? "bc-tab-active" : "bc-tab-inactive"
          }`}
        >
          <Palmtree size={15} /> Concluse ({completedTrips.length})
        </button>
      </div>

      <Card className="border-none shadow-lg rounded-[2rem] bg-slate-900 text-white">
        <CardContent className="p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-slate-400">
              Totale viaggi futuri previsti dal Deposito (esclusi Annullati/Chiusi)
            </p>
            <p className="text-2xl font-black text-emerald-400 mt-0.5">
              {formatEuro(totalFutureDeposit)}
            </p>
          </div>
        </CardContent>
      </Card>

      {activeSubTab === "attivi" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {activeTrips.map((t) => renderTripCard(t, false))}
        </div>
      )}

      {activeSubTab === "archivio" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {archivedTrips.map((t) => renderTripCard(t, true))}
          {archivedTrips.length === 0 && (
            <p className="text-xs font-bold text-slate-400 md:col-span-2 text-center py-8">
              Nessun viaggio annullato in archivio.
            </p>
          )}
        </div>
      )}

      {activeSubTab === "fatte" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {completedTrips.map((t) => renderTripCard(t, false))}
        </div>
      )}

      {/* MODALE ANNULLAMENTO CON MOTIVO, DATA E CONFERMA FERIE COLLEGATE UNA PER UNA */}
      <Dialog open={!!cancelTarget} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <DialogContent className="sm:max-w-[460px] rounded-[2rem] bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">Annulla viaggio: {cancelTarget?.nome}</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Il viaggio sparirà dalla lista attiva e dai totali/proiezioni. Le spese registrate restano intatte.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmCancel} className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-black uppercase text-slate-400">Data annullamento</Label>
              <Input
                type="date"
                required
                value={cancelDate}
                onChange={(e) => setCancelDate(e.target.value)}
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-black uppercase text-slate-400">Motivo (opzionale)</Label>
              <Input
                placeholder="Es. Cambiati piani per Capodanno"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="rounded-xl"
              />
            </div>

            {pendingLeaveRemoval.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                <p className="text-xs font-black text-amber-900">
                  Ferie pianificate collegate ({pendingLeaveRemoval.length}): rimuovi una per una con conferma
                </p>
                {pendingLeaveRemoval.map((rec) => (
                  <div key={rec.id} className="flex items-center justify-between bg-white p-2 rounded-xl border">
                    <span className="text-xs font-bold">
                      {rec.data} • {rec.quantita} {rec.unita} ({rec.stato})
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleRemoveSingleLinkedLeave(rec)}
                      className="h-7 text-xs text-rose-600"
                    >
                      Rimuovi ferie
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setCancelTarget(null)} className="flex-1 rounded-xl">
                Indietro
              </Button>
              <Button type="submit" disabled={cancelling} className="flex-1 rounded-xl bg-rose-600 text-white font-black">
                {cancelling ? "Salvataggio..." : "Conferma Annullamento"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODALE CANCELLAZIONE FISICA */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-[400px] rounded-[2rem] bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">Elimina definitivamente</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Vuoi cancellare fisicamente "{deleteTarget?.nome}"? Questa azione non può essere annullata.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)} className="flex-1 rounded-xl">
              Annulla
            </Button>
            <Button type="button" onClick={handleConfirmPhysicalDelete} className="flex-1 rounded-xl bg-rose-600 text-white font-black">
              Elimina
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODALE CREA / MODIFICA */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="sm:max-w-[480px] max-h-[90vh] overflow-y-auto rounded-[2rem] bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">
              {editingTrip ? "Modifica Viaggio" : "Nuovo Viaggio"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveTrip} className="space-y-3">
            <div>
              <Label className="text-xs font-black uppercase text-slate-400">Nome</Label>
              <Input required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} className="rounded-xl" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-black uppercase text-slate-400">Data inizio</Label>
                <Input type="date" value={form.dataInizio} onChange={(e) => setForm({ ...form, dataInizio: e.target.value })} className="rounded-xl" />
              </div>
              <div>
                <Label className="text-xs font-black uppercase text-slate-400">Data fine</Label>
                <Input type="date" value={form.dataFine} onChange={(e) => setForm({ ...form, dataFine: e.target.value })} className="rounded-xl" />
              </div>
            </div>
            <div>
              <Label className="text-xs font-black uppercase text-slate-400">Periodo testo libero</Label>
              <Input value={form.quando} onChange={(e) => setForm({ ...form, quando: e.target.value })} className="rounded-xl" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs font-black uppercase text-slate-400">Costo (€)</Label>
                <Input type="number" step="0.01" required value={form.costoStimato} onChange={(e) => setForm({ ...form, costoStimato: e.target.value })} className="rounded-xl" />
              </div>
              <div>
                <Label className="text-xs font-black uppercase text-slate-400">Tetto (€)</Label>
                <Input type="number" step="0.01" value={form.costoTetto} onChange={(e) => setForm({ ...form, costoTetto: e.target.value })} className="rounded-xl" />
              </div>
              <div>
                <Label className="text-xs font-black uppercase text-slate-400">Acconto (€)</Label>
                <Input type="number" step="0.01" value={form.accontoPagato} onChange={(e) => setForm({ ...form, accontoPagato: e.target.value })} className="rounded-xl" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-black uppercase text-slate-400">Fonte pagamento</Label>
                <select value={form.siPagaDa} onChange={(e) => setForm({ ...form, siPagaDa: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-slate-50 border text-xs font-bold">
                  {PAYMENT_SOURCES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs font-black uppercase text-slate-400">Stato</Label>
                <select value={form.stato} onChange={(e) => setForm({ ...form, stato: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-slate-50 border text-xs font-bold">
                  {statuses.map((s) => (
                    <option key={s.id} value={s.label}>{s.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <Label className="text-xs font-black uppercase text-slate-400">Mese proiezione</Label>
              <select value={form.meseProiezione} onChange={(e) => setForm({ ...form, meseProiezione: e.target.value })} className="w-full h-10 px-3 rounded-xl bg-slate-50 border text-xs font-bold">
                <option value="">Nessuno</option>
                {projectionMonths.map((m) => (
                  <option key={m.key} value={m.key}>{m.label}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs font-black uppercase text-slate-400">Note</Label>
              <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="rounded-xl" />
            </div>
            <Button type="submit" className="w-full rounded-xl bg-slate-900 text-white font-black h-11">
              Salva
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG STATI DINAMICI + BACKUP / ROLLBACK */}
      <Dialog open={isStatusesOpen} onOpenChange={setIsStatusesOpen}>
        <DialogContent className="sm:max-w-[600px] max-h-[85vh] overflow-y-auto rounded-[2rem] bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">Stati del viaggio (Firestore) & Backup</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Aggiungi, rinomina, riordina o imposta le proprietà di ciascuno stato senza toccare il codice.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex gap-2">
              <Input
                placeholder="Nuovo stato..."
                value={newStatusLabel}
                onChange={(e) => setNewStatusLabel(e.target.value)}
                className="rounded-xl"
              />
              <Button
                type="button"
                onClick={() => {
                  const clean = newStatusLabel.trim();
                  if (!clean) return;
                  setDraftStatuses((prev) => [
                    ...prev,
                    {
                      id: `st_${Date.now()}`,
                      label: clean,
                      color: "#334155",
                      countInFutureTotals: true,
                      showInActiveList: true,
                      isClosingState: false,
                      isCancelled: false,
                      order: prev.length,
                    },
                  ]);
                  setNewStatusLabel("");
                }}
                className="rounded-xl bg-slate-900 text-xs font-bold"
              >
                Aggiungi
              </Button>
            </div>

            {draftStatuses.map((st, idx) => (
              <div key={st.id} className="p-3 rounded-xl bg-slate-50 border flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="color"
                  value={st.color || "#475569"}
                  onChange={(e) => {
                    const next = [...draftStatuses];
                    next[idx] = { ...next[idx], color: e.target.value };
                    setDraftStatuses(next);
                  }}
                  className="h-8 w-10 rounded"
                />
                <Input
                  value={st.label}
                  onChange={(e) => {
                    const next = [...draftStatuses];
                    next[idx] = { ...next[idx], label: e.target.value };
                    setDraftStatuses(next);
                  }}
                  className="h-8 flex-1 min-w-[120px] font-bold"
                />
                <label className="flex items-center gap-1 font-semibold">
                  <input
                    type="checkbox"
                    disabled={Boolean(st.isClosingState) || Boolean(st.isCancelled)}
                    checked={Boolean(st.isClosingState) || Boolean(st.isCancelled) ? false : Boolean(st.countInFutureTotals)}
                    onChange={(e) => {
                      const next = [...draftStatuses];
                      next[idx] = { ...next[idx], countInFutureTotals: e.target.checked };
                      setDraftStatuses(next);
                    }}
                  />
                  Totali futuri
                </label>
                <label className={`flex items-center gap-1 font-semibold ${Boolean(st.isClosingState) || Boolean(st.isCancelled) ? "opacity-50" : ""}`}>
                  <input
                    type="checkbox"
                    disabled={Boolean(st.isClosingState) || Boolean(st.isCancelled)}
                    checked={Boolean(st.isClosingState) || Boolean(st.isCancelled) ? false : st.showInActiveList !== false}
                    onChange={(e) => {
                      const next = [...draftStatuses];
                      next[idx] = { ...next[idx], showInActiveList: e.target.checked };
                      setDraftStatuses(next);
                    }}
                  />
                  Attivi
                </label>
                <label className="flex items-center gap-1 font-semibold">
                  <input
                    type="checkbox"
                    checked={Boolean(st.isClosingState)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      const next = [...draftStatuses];
                      next[idx] = {
                        ...next[idx],
                        isClosingState: checked,
                        ...(checked ? { showInActiveList: false, countInFutureTotals: false } : {}),
                      };
                      setDraftStatuses(next);
                    }}
                  />
                  Chiusura
                </label>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => {
                    const next = [...draftStatuses];
                    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                    setDraftStatuses(next);
                  }}
                  className="p-1"
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  disabled={idx === draftStatuses.length - 1}
                  onClick={() => {
                    const next = [...draftStatuses];
                    [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                    setDraftStatuses(next);
                  }}
                  className="p-1"
                >
                  <ArrowDown size={14} />
                </button>
              </div>
            ))}

            <div className="flex flex-wrap gap-2 pt-2 border-t">
              <Button type="button" variant="outline" onClick={handleMigrateStatusesWithBackup} className="rounded-xl text-xs font-bold">
                <Database size={13} className="mr-1.5" /> Backup & Migra stati
              </Button>
              <Button type="button" variant="outline" onClick={handleRollbackFromBackup} className="rounded-xl text-xs font-bold text-amber-700">
                <RotateCcw size={13} className="mr-1.5" /> Ripristina backup
              </Button>
              <Button
                type="button"
                disabled={savingStatuses}
                onClick={handleSaveDraftStatuses}
                className="ml-auto rounded-xl bg-blue-600 text-white text-xs font-black"
              >
                {savingStatuses ? "Salvataggio..." : "Salva stati"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* DIALOG FUSIONE VIAGGI (PASSO 26) */}
      <Dialog open={isMergeOpen} onOpenChange={setIsMergeOpen}>
        <DialogContent className="sm:max-w-[500px] rounded-[2rem] bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black flex items-center gap-2">
              <GitMerge size={18} className="text-blue-600" /> Unisci due viaggi
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Mantiene costo stimato, tetto, date, fonte di pagamento e mese di proiezione del primo viaggio. Spese collegate e allegati vengono uniti da entrambi, le note concatenate e il secondo viaggio eliminato. Viene salvato un backup automatico su Firestore prima di scrivere.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmMerge} className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-black uppercase text-slate-400">
                1. Viaggio principale (da mantenere)
              </Label>
              <select
                required
                value={mergePrimaryId}
                onChange={(e) => setMergePrimaryId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold"
              >
                <option value="">Seleziona viaggio principale...</option>
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome} ({t.dataInizio || "s.d."}) — €{Number(t.costoStimato || 0).toFixed(2)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-black uppercase text-slate-400">
                2. Viaggio da assorbire ed eliminare
              </Label>
              <select
                required
                value={mergeSecondaryId}
                onChange={(e) => setMergeSecondaryId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold"
              >
                <option value="">Seleziona viaggio da assorbire...</option>
                {trips
                  .filter((t) => t.id !== mergePrimaryId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome} ({t.dataInizio || "s.d."}) — €{Number(t.costoStimato || 0).toFixed(2)}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleRollbackMerge26}
                className="rounded-xl text-xs font-bold text-amber-700"
              >
                <RotateCcw size={13} className="mr-1.5" /> Ripristina backup Passo 26
              </Button>
              <Button
                type="submit"
                disabled={merging || !mergePrimaryId || !mergeSecondaryId}
                className="ml-auto rounded-xl bg-blue-600 text-white text-xs font-black"
              >
                {merging ? "Fusione..." : "Conferma fusione"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG MOVIMENTO VACANZA */}
      <Dialog open={isExpenseOpen} onOpenChange={setIsExpenseOpen}>
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto rounded-[2rem] bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">Movimento per {selectedTripForExpense?.nome}</DialogTitle>
          </DialogHeader>
          <AddTransaction
            onComplete={() => setIsExpenseOpen(false)}
            vacationId={selectedTripForExpense?.id}
            vacationName={selectedTripForExpense?.nome}
            transactions={transactions}
            settings={settings}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}


