import React, { useState, useEffect, useMemo, useRef } from 'react';
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db, storage } from '../firebase/config';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  query,
  Timestamp,
} from 'firebase/firestore';
import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import { getAuth } from 'firebase/auth';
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
import AddTransaction from './AddTransaction';
import {
  Palmtree,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  Compass,
  Edit2,
  Trash2,
  Link2,
  CheckCircle2,
  Calendar,
  Wallet,
  Send,
  Scale,
  Paperclip,
  FileText,
  ExternalLink,
  Loader2,
} from "lucide-react";
import { getAuthorName, resolveAuthorDisplay } from '../utils/authUser';
import { getSectionName } from '../utils/sectionsConfig';
import {
  formatCurrency,
  getTransactionTipo,
  getLinkedRefundsMap,
  getNetExpenseAmount,
} from '../utils/financeUtils';
import { normalizeDescription } from '../utils/duplicateUtils';
import { PROJECTION_MONTHS } from '../utils/pianoUtils';
import LastUpdatedBar from './LastUpdatedBar';
import { SectionIcon } from './BrandIcons';

const PAYMENT_SOURCES = [
  'Deposito',
  'Deposito o BBVA',
  'BBVA',
  'Budget mensile',
];

function normalizePaymentSource(rawSource) {
  const s = String(rawSource || '').trim();
  if (!s) return 'Budget mensile';
  const lower = s.toLowerCase();
  if (
    lower.includes('13esima') ||
    lower.includes('14esima') ||
    lower.includes('tredicesima') ||
    lower.includes('quattordicesima')
  ) {
    return 'Deposito';
  }
  return s;
}

const TRIP_STATUSES = [
  'Idea',
  'Forse',
  'Obiettivo',
  'Pianificato',
  'Prenotato',
  'Fatto',
];

// Dati iniziali: caricati su Firestore SOLO la prima volta (seed una tantum).
// Dopo il primo caricamento tutto vive su Firebase e si modifica/elimina liberamente da interfaccia.
const INITIAL_SEED_TRIPS = [
  {
    nome: 'Montagna Val di Fassa',
    quando: '12-15/12/2026',
    costoStimato: 1000,
    costoTetto: null,
    accontoPagato: 115,
    siPagaDa: 'Deposito o BBVA',
    stato: 'Pianificato',
    meseProiezione: '2026-12',
    note: '115 EUR di acconto già pagati (restano 885 EUR sul tetto prudente di 1.000 EUR).',
    linkedVacationId: '',
    allegati: [],
  },
  {
    nome: 'Capodanno fuori casa',
    quando: '31/12/2026 - 02/01/2027',
    costoStimato: 400,
    costoTetto: null,
    accontoPagato: 0,
    siPagaDa: 'Deposito',
    stato: 'Forse',
    meseProiezione: '',
    note: 'Coperto dal conto deposito.',
    linkedVacationId: '',
    allegati: [],
  },
  {
    nome: 'Weekend in montagna gennaio 2027',
    quando: 'Gennaio 2027',
    costoStimato: 200,
    costoTetto: null,
    accontoPagato: 0,
    siPagaDa: 'Budget mensile',
    stato: 'Idea',
    meseProiezione: '',
    note: 'Se il mese va stretto il viaggetto aspetta.',
    linkedVacationId: '',
    allegati: [],
  },
  {
    nome: 'Weekend in montagna febbraio 2027',
    quando: 'Febbraio 2027',
    costoStimato: 400,
    costoTetto: null,
    accontoPagato: 0,
    siPagaDa: 'Budget mensile',
    stato: 'Idea',
    meseProiezione: '',
    note: 'Coperto dal budget mensile libero.',
    linkedVacationId: '',
    allegati: [],
  },
  {
    nome: 'Viaggetto di primavera',
    quando: 'Aprile - Maggio 2027',
    costoStimato: 300,
    costoTetto: 500,
    accontoPagato: 0,
    siPagaDa: 'Budget mensile',
    stato: 'Idea',
    meseProiezione: '',
    note: 'Target 300 EUR, tetto massimo 500 EUR.',
    linkedVacationId: '',
    allegati: [],
  },
  {
    nome: 'Estate 2027',
    quando: 'Luglio 2027',
    costoStimato: 3000,
    costoTetto: 4000,
    accontoPagato: 0,
    siPagaDa: 'Deposito',
    stato: 'Obiettivo',
    meseProiezione: '2027-07',
    note: 'Obiettivo 3.000–4.000 EUR dal conto deposito.',
    linkedVacationId: '',
    allegati: [],
  },
];

const EMPTY_PLANNED_FORM = {
  nome: '',
  quando: '',
  costoStimato: '',
  costoTetto: '',
  accontoPagato: '',
  siPagaDa: 'Budget mensile',
  stato: 'Idea',
  meseProiezione: '',
  note: '',
  linkedVacationId: '',
};

function formatEuro(val) {
  return formatCurrency(val);
}

function formatUploadDate(iso) {
  if (!iso) return '—';
  const d = typeof iso?.seconds === 'number' ? new Date(iso.seconds * 1000) : new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusBadgeClass(stato) {
  switch (stato) {
    case 'Fatto':
      return 'bc-trip-fatto';
    case 'Prenotato':
      return 'bc-trip-prenotato';
    case 'Pianificato':
      return 'bc-trip-pianificato';
    case 'Obiettivo':
      return 'bc-trip-obiettivo';
    case 'Forse':
      return 'bc-trip-forse';
    case 'Idea':
    default:
      return 'bc-trip-idea';
  }
}

function usesDeposit(trip) {
  return String(trip?.siPagaDa || '').toLowerCase().includes('deposito');
}

function getNetDepositImpact(trip) {
  const est = Number(trip?.costoStimato || 0);
  const acconto = Number(trip?.accontoPagato || 0);
  return Math.max(0, Math.round((est - acconto + Number.EPSILON) * 100) / 100);
}

/**
 * Sezione Allegati riutilizzabile (Firebase Storage + riferimenti salvati in Firestore per backup JSON).
 * Comoda anche per Instinct: input file con ID stabile, pulsante "Allega documento" e riga di conferma visibile.
 */
function TripAttachmentsSection({
  collectionName,
  itemId,
  itemName,
  allegati = [],
  user,
}) {
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmationMsg, setConfirmationMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef(null);

  const list = Array.isArray(allegati) ? allegati : [];

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setUploading(true);
    setConfirmationMsg('');
    setErrorMsg('');

    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `users/${user.uid}/${collectionName}/${itemId}/${Date.now()}_${safeName}`;
      const fileRef = storageRef(storage, storagePath);

      await uploadBytes(fileRef, file, {
        contentType: file.type || 'application/octet-stream',
      });
      const downloadUrl = await getDownloadURL(fileRef);

      const now = Timestamp.now();
      const author = getAuthorName(user);
      const newAttachment = {
        id: `att_${Date.now()}`,
        name: file.name,
        url: downloadUrl,
        storagePath,
        contentType: file.type || 'application/octet-stream',
        size: file.size || 0,
        uploadedAt: new Date().toISOString(),
        uploadedBy: author,
      };

      const nextList = [newAttachment, ...list];
      await updateDoc(doc(db, collectionName, itemId), {
        allegati: nextList,
        creato_da: user.uid, autore_nome: author,
        updatedAt: now,
      });

      const msg = `Documento "${file.name}" allegato con successo da ${author}.`;
      setConfirmationMsg(msg);
      toast.success(msg);
    } catch (err) {
      console.error('Errore upload allegato:', err);
      const friendly =
        err?.code === 'storage/unauthorized'
          ? 'Permesso negato su Firebase Storage: verifica le regole Storage in Firebase Console.'
          : 'Errore durante il caricamento su Firebase Storage. Verifica che Storage sia attivo.';
      setErrorMsg(friendly);
      toast.error(friendly);
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDeleteAttachment = async (att) => {
    if (!user) return;
    if (!window.confirm(`Eliminare l'allegato "${att.name}"?`)) return;

    setDeletingId(att.id);
    setConfirmationMsg('');
    setErrorMsg('');
    try {
      if (att.storagePath) {
        try {
          await deleteObject(storageRef(storage, att.storagePath));
        } catch (storageErr) {
          // Se il file non esiste più su Storage procediamo comunque a pulire il riferimento in Firestore
          console.warn('File non trovato su Storage durante eliminazione:', storageErr);
        }
      }

      const nextList = list.filter((a) => a.id !== att.id);
      await updateDoc(doc(db, collectionName, itemId), {
        allegati: nextList,
        creato_da: user.uid, autore_nome: getAuthorName(user),
        updatedAt: Timestamp.now(),
      });

      const msg = `Allegato "${att.name}" eliminato.`;
      setConfirmationMsg(msg);
      toast.success(msg);
    } catch (err) {
      console.error('Errore eliminazione allegato:', err);
      toast.error("Errore durante l'eliminazione dell'allegato.");
    } finally {
      setDeletingId(null);
    }
  };

  const inputId = `upload-doc-${collectionName}-${itemId}`;

  return (
    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <Paperclip size={12} className="text-slate-400" />
          Documenti allegati ({list.length})
        </p>

        <div className="flex items-center">
          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept=".pdf,image/*,.doc,.docx,.txt,.csv,.xlsx"
            onChange={handleFileSelected}
            disabled={uploading}
            aria-label={`Allega documento a ${itemName}`}
            className="hidden"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            data-testid={`btn-allega-${itemId}`}
            className="h-8 rounded-xl text-[10px] font-black uppercase bg-white border-slate-200 hover:bg-slate-100 px-3"
          >
            {uploading ? (
              <>
                <Loader2 size={12} className="mr-1.5 animate-spin" />
                Caricamento...
              </>
            ) : (
              <>
                <Paperclip size={12} className="mr-1.5" />
                Allega documento
              </>
            )}
          </Button>
        </div>
      </div>

      {/* RIGA DI CONFERMA VISIBILE */}
      {confirmationMsg && (
        <div
          role="status"
          id={`upload-confirm-${itemId}`}
          className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 flex items-center gap-1.5"
        >
          <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
          <span>{confirmationMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700"
        >
          {errorMsg}
        </div>
      )}

      {/* ELENCO ALLEGATI */}
      {list.length > 0 && (
        <div className="space-y-1.5">
          {list.map((att) => (
            <div
              key={att.id}
              className="p-2.5 rounded-xl bg-white border border-slate-100 flex items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2 min-w-0">
                <FileText size={14} className="text-blue-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <a
                    href={att.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-bold text-slate-900 hover:text-blue-600 hover:underline truncate block"
                    title={att.name}
                  >
                    {att.name}
                  </a>
                  <p className="text-[10px] font-medium text-slate-400">
                    {formatUploadDate(att.uploadedAt)} • da{' '}
                    <strong
                      className={
                        att.uploadedBy === 'Instinct' ? 'text-blue-600' : 'text-slate-600'
                      }
                    >
                      {resolveAuthorDisplay({ autore_nome: att.uploadedBy }, user)}
                    </strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <a
                  href={att.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Apri / Scarica documento"
                  className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                >
                  <ExternalLink size={13} />
                </a>
                <button
                  type="button"
                  disabled={deletingId === att.id}
                  onClick={() => handleDeleteAttachment(att)}
                  title="Elimina allegato"
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-40"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Vacanze({ transactions = [], settings = null, brand = null }) {
  const [activeSubTab, setActiveSubTab] = useState('pianificati'); // 'pianificati' | 'fatte'
  const [vacations, setVacations] = useState([]);
  const [plannedTrips, setPlannedTrips] = useState([]);
  const [loadedPlanned, setLoadedPlanned] = useState(false);

  // Dialog vacanze fatte (spese reali)
  const [newVacation, setNewVacation] = useState({ name: '', startDate: '', endDate: '' });
  const [isVacationDialogOpen, setIsVacationDialogOpen] = useState(false);
  const [selectedVacation, setSelectedVacation] = useState(null);
  const [isExpenseDialogOpen, setIsExpenseDialogOpen] = useState(false);

  // Dialog viaggio pianificato (crea / modifica)
  const [isPlannedDialogOpen, setIsPlannedDialogOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState(null);
  const [plannedForm, setPlannedForm] = useState(EMPTY_PLANNED_FORM);

  // Dialog collegamento viaggio "Fatto" -> vacanza con spese reali
  const [linkModalTrip, setLinkModalTrip] = useState(null);
  const [selectedLinkVacId, setSelectedLinkVacId] = useState('');

  // Stato conferma invio a "Viaggi dal deposito" nel Piano (Step 10)
  const [syncingTripId, setSyncingTripId] = useState(null);

  const seedCheckedRef = useRef(false);
  const auth = getAuth();
  const user = auth.currentUser;
  const refundsMap = useMemo(() => getLinkedRefundsMap(transactions), [transactions]);

  // 1. Listener vacanze reali e viaggi pianificati (tutto dinamico su Firestore)
  useEffect(() => {
    if (!user) return;
    const unsubVac = onSnapshot(userQuery(db, "vacations", user.uid), (snapshot) => {
      setVacations(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const unsubPlanned = onSnapshot(userQuery(db, "planned_trips", user.uid), (snapshot) => {
      setPlannedTrips(
        snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ...data,
            siPagaDa: normalizePaymentSource(data.siPagaDa),
          };
        })
      );
      setLoadedPlanned(true);
    });
    return () => {
      unsubVac();
      unsubPlanned();
    };
  }, [user]);

  // 2. Seed automatico una tantum dei dati iniziali su Firestore (poi tutto vive nei dati, mai nel codice)
  useEffect(() => {
    if (!user || !loadedPlanned || seedCheckedRef.current) return;
    seedCheckedRef.current = true;

    const runSeedIfNeeded = async () => {
      const seedRef = userConfigDoc(db, "settings", user.uid, "planned_trips_seed_step14");
      const seedSnap = await getDoc(seedRef);
      if (seedSnap.exists()) return;

      const existingNames = new Set(
        plannedTrips.map((t) => normalizeDescription(t.nome))
      );
      const now = Timestamp.now();
      const author = getAuthorName(user);
      let addedCount = 0;

      for (const item of INITIAL_SEED_TRIPS) {
        if (!existingNames.has(normalizeDescription(item.nome))) {
          await addDoc(collection(db, "planned_trips"), {
            ...item,
            userId: user.uid,
            creato_da: user.uid, autore_nome: author,
            createdAt: now,
            updatedAt: now,
          });
          addedCount++;
        }
      }

      await setDoc(seedRef, { seededAt: now, addedCount, creato_da: user.uid, autore_nome: author });
      if (addedCount > 0) {
        toast.success(`Aggiunti ${addedCount} viaggi iniziali nella scheda Pianificati`);
      }
    };

    runSeedIfNeeded().catch((err) => console.error("Errore seed planned_trips:", err));
  }, [user, loadedPlanned, plannedTrips]);

  // Mappa costo netto effettivo per ogni vacanza reale
  const vacationStatsMap = useMemo(() => {
    const map = new Map();
    vacations.forEach((vac) => {
      const movs = transactions.filter((t) => t.vacationId === vac.id);
      const uscite = movs
        .filter((t) => getTransactionTipo(t) === 'uscita')
        .reduce((acc, curr) => acc + getNetExpenseAmount(curr, refundsMap), 0);
      const entrate = movs
        .filter((t) => {
          const tipo = getTransactionTipo(t);
          return tipo === 'entrata' || (tipo === 'rimborso' && !t.rimborsa_movimento);
        })
        .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);
      map.set(vac.id, {
        vac,
        movimenti: movs,
        uscite,
        entrate,
        costoNetto: uscite - entrate,
      });
    });
    return map;
  }, [vacations, transactions, refundsMap]);

  // Crea nuova vacanza reale
  const handleCreateVacation = async () => {
    if (!newVacation.name || !newVacation.startDate || !user) return;
    const now = Timestamp.now();
    await addDoc(collection(db, "vacations"), {
      ...newVacation,
      allegati: [],
      userId: user.uid,
      creato_da: user.uid, autore_nome: getAuthorName(user),
      createdAt: now,
      updatedAt: now,
    });
    setNewVacation({ name: '', startDate: '', endDate: '' });
    setIsVacationDialogOpen(false);
    toast.success("Vacanza reale creata");
  };

  // Apri dialog crea / modifica viaggio pianificato
  const openCreatePlanned = () => {
    setEditingTrip(null);
    setPlannedForm(EMPTY_PLANNED_FORM);
    setIsPlannedDialogOpen(true);
  };

  const openEditPlanned = (trip) => {
    setEditingTrip(trip);
    setPlannedForm({
      nome: trip.nome || '',
      quando: trip.quando || '',
      costoStimato: trip.costoStimato ?? '',
      costoTetto: trip.costoTetto ?? '',
      accontoPagato: trip.accontoPagato ?? '',
      siPagaDa: normalizePaymentSource(trip.siPagaDa),
      stato: trip.stato || 'Idea',
      meseProiezione: trip.meseProiezione || '',
      note: trip.note || '',
      linkedVacationId: trip.linkedVacationId || '',
    });
    setIsPlannedDialogOpen(true);
  };

  const handleSavePlanned = async (e) => {
    e.preventDefault();
    if (!plannedForm.nome.trim() || !user) return;

    const now = Timestamp.now();
    const author = getAuthorName(user);
    const prevStatus = editingTrip?.stato;

    const payload = {
      nome: plannedForm.nome.trim(),
      quando: (plannedForm.quando || '').trim(),
      costoStimato: parseFloat(plannedForm.costoStimato) || 0,
      costoTetto: plannedForm.costoTetto !== '' ? parseFloat(plannedForm.costoTetto) || null : null,
      accontoPagato: parseFloat(plannedForm.accontoPagato) || 0,
      siPagaDa: normalizePaymentSource(plannedForm.siPagaDa),
      stato: plannedForm.stato || 'Idea',
      meseProiezione: (plannedForm.meseProiezione || '').trim(),
      note: (plannedForm.note || '').trim(),
      linkedVacationId: plannedForm.linkedVacationId || '',
      allegati: Array.isArray(editingTrip?.allegati) ? editingTrip.allegati : [],
      userId: editingTrip?.userId || user.uid,
      creato_da: editingTrip?.creato_da || user.uid, autore_nome: editingTrip?.autore_nome || author,
      updatedAt: now,
    };

    try {
      let savedId = editingTrip?.id;
      if (editingTrip) {
        await updateDoc(doc(db, "planned_trips", editingTrip.id), payload);
        toast.success("Viaggio pianificato aggiornato");
      } else {
        payload.createdAt = now;
        const ref = await addDoc(collection(db, "planned_trips"), payload);
        savedId = ref.id;
        toast.success("Viaggio pianificato aggiunto");
      }

      setIsPlannedDialogOpen(false);
      setEditingTrip(null);

      // Se è passato a "Fatto" e non è ancora collegato a una vacanza reale, proponi subito il collegamento
      if (payload.stato === 'Fatto' && !payload.linkedVacationId && prevStatus !== 'Fatto') {
        setLinkModalTrip({ id: savedId, ...payload });
        setSelectedLinkVacId(vacations[0]?.id || '__create_new__');
      }
    } catch (err) {
      console.error("Errore salvataggio viaggio pianificato:", err);
      toast.error("Errore nel salvataggio.");
    }
  };

  const handleDeletePlanned = async (trip) => {
    if (!window.confirm(`Eliminare il viaggio pianificato "${trip.nome}"?`)) return;
    // Pulisci eventuali file allegati su Storage
    if (Array.isArray(trip.allegati)) {
      for (const att of trip.allegati) {
        if (att.storagePath) {
          try {
            await deleteObject(storageRef(storage, att.storagePath));
          } catch (_) {
            // ignora se già rimosso
          }
        }
      }
    }
    await deleteDoc(doc(db, "planned_trips", trip.id));
    toast.success("Viaggio pianificato eliminato");
  };

  // Cambio rapido stato da card
  const handleQuickStatusChange = async (trip, newStatus) => {
    if (!user) return;
    const now = Timestamp.now();
    await updateDoc(doc(db, "planned_trips", trip.id), {
      stato: newStatus,
      creato_da: user.uid, autore_nome: getAuthorName(user),
      updatedAt: now,
    });

    if (newStatus === 'Fatto' && !trip.linkedVacationId) {
      setLinkModalTrip({ ...trip, stato: newStatus });
      setSelectedLinkVacId(vacations[0]?.id || '__create_new__');
    } else {
      toast.success(`Stato di "${trip.nome}" aggiornato a ${newStatus}`);
    }
  };

  // Collega un viaggio "Fatto" a una vacanza reale esistente o ne crea una nuova
  const handleConfirmLinkVacation = async () => {
    if (!linkModalTrip || !user) return;
    const now = Timestamp.now();
    const author = getAuthorName(user);
    let targetVacId = selectedLinkVacId;

    try {
      if (targetVacId === '__create_new__' || !targetVacId) {
        const newVacRef = await addDoc(collection(db, "vacations"), {
          name: linkModalTrip.nome,
          startDate: new Date().toISOString().split('T')[0],
          endDate: '',
          allegati: [],
          userId: user.uid,
          creato_da: user.uid, autore_nome: author,
          createdAt: now,
          updatedAt: now,
        });
        targetVacId = newVacRef.id;
      }

      await updateDoc(doc(db, "planned_trips", linkModalTrip.id), {
        linkedVacationId: targetVacId,
        stato: 'Fatto',
        creato_da: user.uid, autore_nome: author,
        updatedAt: now,
      });

      toast.success("Viaggio collegato alla vacanza reale! Preventivo vs consuntivo attivo.");
      setLinkModalTrip(null);
    } catch (err) {
      console.error("Errore collegamento vacanza:", err);
      toast.error("Errore durante il collegamento.");
    }
  };

  // Conferma manuale per inviare il costo di un viaggio "Deposito" nella proiezione del Piano (Step 10)
  const handlePushTripToPianoProjection = async (trip) => {
    if (!user) return;
    if (!trip.meseProiezione) {
      toast.error("Seleziona prima un mese di proiezione (Modifica viaggio) per inviarlo al Piano.");
      return;
    }

    const netImpact = getNetDepositImpact(trip);
    const monthLabel =
      PROJECTION_MONTHS.find((m) => m.key === trip.meseProiezione)?.label ||
      trip.meseProiezione;

    if (
      !window.confirm(
        `Confermi di aggiornare "Viaggi dal deposito" di ${monthLabel} nel Piano con ${formatEuro(netImpact)} (da "${trip.nome}")?`
      )
    ) {
      return;
    }

    setSyncingTripId(trip.id);
    try {
      const pianoRef = userConfigDoc(db, "settings", user.uid, "piano");
      const pianoSnap = await getDoc(pianoRef);
      const existingData = pianoSnap.exists() ? pianoSnap.data() : {};
      const existingOverrides = existingData.proiezioneOverrides || {};
      const prevMonthOv = existingOverrides[trip.meseProiezione] || { viaggi: 0, nota: "" };

      const nextNota =
        trip.accontoPagato > 0
          ? `${trip.nome}: ${formatEuro(trip.costoStimato)} meno ${formatEuro(trip.accontoPagato)} acconto già pagati`
          : `${trip.nome} (confermato da Vacanze Pianificate)`;

      const nextOverrides = {
        ...existingOverrides,
        [trip.meseProiezione]: {
          ...prevMonthOv,
          viaggi: netImpact,
          nota: nextNota,
        },
      };

      const now = Timestamp.now();
      const author = getAuthorName(user);

      await setDoc(
        pianoRef,
        {
          proiezioneOverrides: nextOverrides,
          creato_da: user.uid, autore_nome: author,
          updatedAt: now,
        },
        { merge: true }
      );

      await updateDoc(doc(db, "planned_trips", trip.id), {
        confermatoInProiezioneAt: now,
        importoConfermatoInProiezione: netImpact,
        updatedAt: now,
      });

      toast.success(`Proiezione aggiornata (${monthLabel}: ${formatEuro(netImpact)})`, {
        description: `Controlla il nuovo saldo finale nella pagina Piano (#/piano).`,
      });
    } catch (err) {
      console.error("Errore invio a Piano:", err);
      toast.error("Errore durante l'aggiornamento della proiezione.");
    } finally {
      setSyncingTripId(null);
    }
  };

  const sortedPlannedTrips = useMemo(() => {
    const order = { Pianificato: 0, Prenotato: 1, Obiettivo: 2, Forse: 3, Idea: 4, Fatto: 5 };
    return [...plannedTrips].sort((a, b) => {
      const oa = order[a.stato] ?? 9;
      const ob = order[b.stato] ?? 9;
      if (oa !== ob) return oa - ob;
      return (a.nome || '').localeCompare(b.nome || '', 'it');
    });
  }, [plannedTrips]);

  const totalPlannedDeposit = useMemo(() => {
    return plannedTrips
      .filter((t) => usesDeposit(t) && t.stato !== 'Fatto')
      .reduce((sum, t) => sum + getNetDepositImpact(t), 0);
  }, [plannedTrips]);

  return (
    <div className="space-y-6 animate-in fade-in duration-700 pb-20">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2"><SectionIcon section="viaggi" variant={brand?.sectionIcons?.viaggi} size={24} color="var(--bc-accent)" /> {getSectionName(brand, "viaggi")}</h2>
          <p className="text-slate-500 text-[10px] font-bold uppercase tracking-widest mt-1">
            Viaggi pianificati, documenti allegati, spese reali e consuntivo
          </p>
          <LastUpdatedBar
            items={[
              ...vacations,
              ...plannedTrips,
              ...transactions.filter((t) => t.vacationId),
            ]}
          />
        </div>
        {activeSubTab === 'pianificati' ? (
          <Button
            id="btn-nuovo-viaggio-pianificato"
            onClick={openCreatePlanned}
            className="rounded-xl bg-slate-900"
          >
            <Plus size={18} className="mr-2" /> Nuovo Viaggio Pianificato
          </Button>
        ) : (
          <Button
            id="btn-nuova-vacanza-reale"
            onClick={() => setIsVacationDialogOpen(true)}
            className="rounded-xl bg-slate-900"
          >
            <Plus size={18} className="mr-2" /> Nuova Vacanza Reale
          </Button>
        )}
      </div>

      {/* SCHEDE: PIANIFICATI | VACANZE FATTE (SPESE REALI) */}
      <div className="flex gap-2 bg-white p-1.5 rounded-2xl border border-slate-100 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveSubTab('pianificati')}
          className={`flex-1 min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all ${
            activeSubTab === 'pianificati' ? 'bc-tab-active shadow-sm' : 'bc-tab-inactive'
          }`}
        >
          <Compass size={15} />
          Pianificati ({plannedTrips.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('fatte')}
          className={`flex-1 min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all ${
            activeSubTab === 'fatte' ? 'bc-tab-active shadow-sm' : 'bc-tab-inactive'
          }`}
        >
          <Palmtree size={15} />
          Vacanze fatte / Spese reali ({vacations.length})
        </button>
      </div>

      {/* ================================================================= */}
      {/* SCHEDA 1: VIAGGI PIANIFICATI (LISTA APERTA E DINAMICA + ALLEGATI) */}
      {/* ================================================================= */}
      {activeSubTab === 'pianificati' && (
        <div className="space-y-5">
          {/* RIEPILOGO DEPOSITO */}
          <Card className="border-none shadow-lg rounded-[2rem] bg-slate-900 text-white">
            <CardContent className="p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Viaggi futuri previsti dal Deposito (al netto acconti)
                </p>
                <p className="text-2xl font-black text-emerald-400 mt-0.5">
                  {formatEuro(totalPlannedDeposit)}
                </p>
              </div>
              <p className="text-[11px] text-slate-400 max-w-md">
                Lista aperta e dinamica su Firebase: aggiungi, modifica, elimina e allega biglietti/prenotazioni direttamente da qui.
              </p>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {sortedPlannedTrips.map((trip) => {
              const isDep = usesDeposit(trip);
              const netDeposit = getNetDepositImpact(trip);
              const linkedStats = trip.linkedVacationId
                ? vacationStatsMap.get(trip.linkedVacationId)
                : null;
              const deltaConsuntivo = linkedStats
                ? Number(trip.costoStimato || 0) - linkedStats.costoNetto
                : null;

              return (
                <Card
                  key={trip.id}
                  className="border-none shadow-xl rounded-[2rem] bg-white flex flex-col justify-between"
                >
                  <CardHeader className="pb-2">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <CardTitle className="text-base font-black text-slate-900">
                          {trip.nome}
                        </CardTitle>
                        <p className="text-[11px] font-bold text-slate-400 flex items-center gap-1 mt-0.5">
                          <Calendar size={11} /> {trip.quando || 'Periodo da definire'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditPlanned(trip)}
                          title="Modifica viaggio"
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePlanned(trip)}
                          title="Elimina viaggio"
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3.5">
                    {/* BADGE STATO & FONTE PAGAMENTO */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          className={`${getStatusBadgeClass(trip.stato)} hover:opacity-90 border-none text-[9px] font-black uppercase`}
                        >
                          {trip.stato}
                        </Badge>
                        <Badge
                          variant="outline"
                          className="text-[9px] font-black uppercase text-slate-600 border-slate-200 flex items-center gap-1"
                        >
                          <Wallet size={9} /> {trip.siPagaDa}
                        </Badge>
                      </div>

                      <select
                        value={trip.stato}
                        onChange={(e) => handleQuickStatusChange(trip, e.target.value)}
                        aria-label={`Stato ${trip.nome}`}
                        className="h-7 px-2 rounded-lg bg-slate-50 border border-slate-200 text-[10px] font-bold text-slate-700 outline-none"
                      >
                        {TRIP_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* COSTO STIMATO / TETTO / ACCONTO */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex justify-between items-center">
                      <div>
                        <p className="text-[9px] font-black uppercase text-slate-400">
                          {trip.costoTetto ? 'Target / Tetto stimato' : 'Costo stimato'}
                        </p>
                        <p className="text-xl font-black text-slate-900">
                          {formatEuro(trip.costoStimato)}
                          {trip.costoTetto ? (
                            <span className="text-sm font-bold text-slate-500">
                              {' '}– {formatEuro(trip.costoTetto)}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      {Number(trip.accontoPagato) > 0 && (
                        <div className="text-right">
                          <p className="text-[9px] font-black uppercase text-emerald-600">
                            Acconto pagato
                          </p>
                          <p className="text-xs font-black text-emerald-700">
                            {formatEuro(trip.accontoPagato)}
                          </p>
                          <p className="text-[9px] font-bold text-slate-400">
                            Restano {formatEuro(netDeposit)}
                          </p>
                        </div>
                      )}
                    </div>

                    {trip.note && (
                      <p className="text-xs text-slate-600 font-medium leading-relaxed">
                        {trip.note}
                      </p>
                    )}

                    {/* ALLEGATI SU FIREBASE STORAGE */}
                    <TripAttachmentsSection
                      collectionName="planned_trips"
                      itemId={trip.id}
                      itemName={trip.nome}
                      allegati={trip.allegati}
                      user={user}
                    />

                    {/* PULSANTE CONFERMA PER VIAGGI DAL DEPOSITO -> PROIEZIONE PIANO */}
                    {isDep && trip.stato !== 'Fatto' && (
                      <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-100 space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-bold text-blue-800">
                          <span>
                            Impatto deposito:{' '}
                            <strong>{formatEuro(netDeposit)}</strong>
                            {trip.meseProiezione ? ` (${trip.meseProiezione})` : ' (mese non impostato)'}
                          </span>
                          {trip.confermatoInProiezioneAt && (
                            <Badge className="bg-emerald-100 text-emerald-800 border-none text-[8px] font-black">
                              Confermato
                            </Badge>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          disabled={syncingTripId === trip.id}
                          onClick={() => handlePushTripToPianoProjection(trip)}
                          className="w-full h-9 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-black uppercase tracking-wider"
                        >
                          <Send size={12} className="mr-1.5" />
                          {syncingTripId === trip.id
                            ? 'Aggiornamento...'
                            : 'Conferma in "Viaggi dal deposito" (Piano)'}
                        </Button>
                      </div>
                    )}

                    {/* SE STATO = "FATTO": PROPOSTA COLLEGAMENTO O PREVENTIVO VS CONSUNTIVO */}
                    {trip.stato === 'Fatto' && !linkedStats && (
                      <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                        <p className="text-xs font-bold text-emerald-900">
                          Viaggio completato! Collegalo a una vacanza reale per vedere Preventivo vs Consuntivo.
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setLinkModalTrip(trip);
                            setSelectedLinkVacId(vacations[0]?.id || '__create_new__');
                          }}
                          className="w-full h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase"
                        >
                          <Link2 size={13} className="mr-1.5" />
                          Collega a vacanza reale
                        </Button>
                      </div>
                    )}

                    {linkedStats && (
                      <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="text-[10px] font-black uppercase text-emerald-800 flex items-center gap-1">
                            <Scale size={12} /> Preventivo vs Consuntivo ({linkedStats.vac.name})
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setLinkModalTrip(trip);
                              setSelectedLinkVacId(trip.linkedVacationId);
                            }}
                            className="text-[10px] font-bold text-emerald-700 hover:underline"
                          >
                            Cambia
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center bg-white p-2.5 rounded-xl border border-emerald-100">
                          <div>
                            <p className="text-[9px] font-black uppercase text-slate-400">
                              Preventivo
                            </p>
                            <p className="text-xs font-black text-slate-800">
                              {formatEuro(trip.costoStimato)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] font-black uppercase text-slate-400">
                              Consuntivo
                            </p>
                            <p className="text-xs font-black text-slate-900">
                              {formatEuro(linkedStats.costoNetto)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] font-black uppercase text-slate-400">
                              Differenza
                            </p>
                            <p
                              className={`text-xs font-black ${
                                deltaConsuntivo >= 0 ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              {deltaConsuntivo >= 0 ? '+' : ''}
                              {formatEuro(deltaConsuntivo)}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}

            {sortedPlannedTrips.length === 0 && (
              <p className="text-slate-500 md:col-span-2 text-center py-10 font-medium">
                Nessun viaggio pianificato. Clicca "Nuovo Viaggio Pianificato" per iniziare.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SCHEDA 2: VACANZE FATTE (SPESE REALI RAGGRUPPATE + ALLEGATI)      */}
      {/* ================================================================= */}
      {activeSubTab === 'fatte' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {vacations.map((vac) => {
            const stats = vacationStatsMap.get(vac.id) || {
              movimenti: [],
              uscite: 0,
              entrate: 0,
              costoNetto: 0,
            };

            return (
              <Card key={vac.id} className="border-none shadow-xl rounded-[2rem] bg-white">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <div className="flex items-center gap-2">
                    <Palmtree className="text-emerald-500" />
                    <CardTitle className="text-lg font-black text-slate-900">{vac.name}</CardTitle>
                  </div>
                  <span className="text-xs font-bold text-slate-400 bg-slate-100 px-2.5 py-1 rounded-full">
                    {vac.startDate} {vac.endDate && `- ${vac.endDate}`}
                  </span>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="p-5 bg-emerald-50/70 rounded-2xl border border-emerald-100 flex justify-between items-center">
                    <div>
                      <p className="text-[10px] text-emerald-600 font-black uppercase tracking-widest">
                        Spesa Netta Effettiva
                      </p>
                      <p className="text-2xl font-black text-emerald-800 mt-0.5">
                        {formatEuro(stats.costoNetto)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md"
                      onClick={() => {
                        setSelectedVacation(vac);
                        setIsExpenseDialogOpen(true);
                      }}
                    >
                      <Plus size={14} className="mr-1" /> Movimento
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <div>
                      <span className="text-[9px] font-black uppercase text-rose-500 tracking-wider flex items-center gap-1">
                        <ArrowDownRight size={12} /> Uscite Totali
                      </span>
                      <p className="text-sm font-black text-slate-900 mt-0.5">
                        {formatEuro(stats.uscite)}
                      </p>
                    </div>
                    <div className="border-l border-slate-200 pl-3">
                      <span className="text-[9px] font-black uppercase text-emerald-600 tracking-wider flex items-center gap-1">
                        <ArrowUpRight size={12} /> Entrate / Rimborsi
                      </span>
                      <p className="text-sm font-black text-slate-900 mt-0.5">
                        {formatEuro(stats.entrate)}
                      </p>
                    </div>
                  </div>

                  <TripAttachmentsSection
                    collectionName="vacations"
                    itemId={vac.id}
                    itemName={vac.name}
                    allegati={vac.allegati}
                    user={user}
                  />

                  <div className="space-y-2 mt-2 max-h-[160px] overflow-y-auto pr-1">
                    {stats.movimenti.map((movimento) => {
                      const tipo = getTransactionTipo(movimento);
                      const isPositive = tipo === 'entrata' || tipo === 'rimborso';
                      return (
                        <div
                          key={movimento.id}
                          className="flex justify-between items-center text-xs p-2.5 bg-slate-50 rounded-xl border border-slate-100/60"
                        >
                          <div className="flex flex-col">
                            <span className="font-bold text-slate-800">{movimento.label}</span>
                            <span className="text-[9px] text-slate-400 uppercase font-semibold">
                              {movimento.category}
                            </span>
                          </div>
                          <span
                            className={`font-black flex items-center gap-0.5 ${
                              isPositive ? 'text-emerald-600' : 'text-slate-900'
                            }`}
                          >
                            {isPositive ? '+ ' : '- '}
                            {formatEuro(movimento.amount)}
                          </span>
                        </div>
                      );
                    })}
                    {stats.movimenti.length === 0 && (
                      <p className="text-xs text-slate-400 text-center py-4 italic">
                        Nessun movimento registrato.
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {vacations.length === 0 && (
            <p className="text-slate-500 md:col-span-2 text-center py-10 font-medium">
              Non hai ancora registrato nessuna vacanza con spese reali.
            </p>
          )}
        </div>
      )}

      {/* MODALE CREA / MODIFICA VIAGGIO PIANIFICATO */}
      <Dialog open={isPlannedDialogOpen} onOpenChange={setIsPlannedDialogOpen}>
        <DialogContent className="sm:max-w-[480px] max-h-[90vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-black">
              {editingTrip ? 'Modifica Viaggio Pianificato' : 'Nuovo Viaggio Pianificato'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Imposta nome, periodo (testo libero o date precise), costo stimato, fonte di pagamento e stato.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSavePlanned} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="trip-nome" className="text-[10px] font-black uppercase text-slate-400">
                Nome viaggio
              </Label>
              <Input
                id="trip-nome"
                required
                placeholder="Es. Montagna Val di Fassa"
                value={plannedForm.nome}
                onChange={(e) => setPlannedForm({ ...plannedForm, nome: e.target.value })}
                className="bg-slate-50 border-none rounded-xl font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="trip-quando" className="text-[10px] font-black uppercase text-slate-400">
                Quando (testo libero o date precise)
              </Label>
              <Input
                id="trip-quando"
                placeholder='Es. 12-15/12/2026, "primavera 2027", "un weekend di giugno"'
                value={plannedForm.quando}
                onChange={(e) => setPlannedForm({ ...plannedForm, quando: e.target.value })}
                className="bg-slate-50 border-none rounded-xl font-bold"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="trip-costo" className="text-[9px] font-black uppercase text-slate-400">
                  Costo stimato (€)
                </Label>
                <Input
                  id="trip-costo"
                  type="number"
                  step="1"
                  required
                  value={plannedForm.costoStimato}
                  onChange={(e) =>
                    setPlannedForm({ ...plannedForm, costoStimato: e.target.value })
                  }
                  className="bg-slate-50 border-none rounded-xl font-black"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="trip-tetto" className="text-[9px] font-black uppercase text-slate-400">
                  Tetto max (€ opz.)
                </Label>
                <Input
                  id="trip-tetto"
                  type="number"
                  step="1"
                  placeholder="Opz."
                  value={plannedForm.costoTetto}
                  onChange={(e) =>
                    setPlannedForm({ ...plannedForm, costoTetto: e.target.value })
                  }
                  className="bg-slate-50 border-none rounded-xl font-bold"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="trip-acconto" className="text-[9px] font-black uppercase text-slate-400">
                  Acconto pagato (€)
                </Label>
                <Input
                  id="trip-acconto"
                  type="number"
                  step="1"
                  placeholder="0"
                  value={plannedForm.accontoPagato}
                  onChange={(e) =>
                    setPlannedForm({ ...plannedForm, accontoPagato: e.target.value })
                  }
                  className="bg-slate-50 border-none rounded-xl font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="trip-fonte" className="text-[10px] font-black uppercase text-slate-400">
                  Si paga da
                </Label>
                <select
                  id="trip-fonte"
                  value={plannedForm.siPagaDa}
                  onChange={(e) => setPlannedForm({ ...plannedForm, siPagaDa: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border-none text-xs font-bold outline-none"
                >
                  {PAYMENT_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="trip-stato" className="text-[10px] font-black uppercase text-slate-400">
                  Stato
                </Label>
                <select
                  id="trip-stato"
                  value={plannedForm.stato}
                  onChange={(e) => setPlannedForm({ ...plannedForm, stato: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border-none text-xs font-bold outline-none"
                >
                  {TRIP_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {String(plannedForm.siPagaDa).toLowerCase().includes('deposito') && (
              <div className="space-y-1.5">
                <Label htmlFor="trip-mese-proiezione" className="text-[10px] font-black uppercase text-blue-600">
                  Mese proiezione Piano (per "Viaggi dal deposito")
                </Label>
                <select
                  id="trip-mese-proiezione"
                  value={plannedForm.meseProiezione}
                  onChange={(e) =>
                    setPlannedForm({ ...plannedForm, meseProiezione: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-blue-50 border border-blue-100 text-xs font-bold outline-none"
                >
                  <option value="">Nessun mese selezionato</option>
                  {PROJECTION_MONTHS.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="trip-note" className="text-[10px] font-black uppercase text-slate-400">
                Note
              </Label>
              <textarea
                id="trip-note"
                rows={2}
                placeholder="Dettagli, acconti, link..."
                value={plannedForm.note}
                onChange={(e) => setPlannedForm({ ...plannedForm, note: e.target.value })}
                className="w-full p-3 rounded-xl bg-slate-50 border-none text-xs font-medium outline-none resize-y"
              />
            </div>

            <Button
              id="btn-salva-viaggio"
              type="submit"
              className="bc-btn-primary w-full bg-slate-900 hover:bg-slate-800 rounded-xl h-11 font-black"
            >
              {editingTrip ? 'Salva Modifiche' : 'Salva Viaggio Pianificato'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODALE COLLEGAMENTO VIAGGIO "FATTO" -> VACANZA REALE */}
      <Dialog open={!!linkModalTrip} onOpenChange={(open) => !open && setLinkModalTrip(null)}>
        <DialogContent className="sm:max-w-[440px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black flex items-center gap-2">
              <CheckCircle2 className="text-emerald-600" size={20} />
              Collega a una vacanza reale
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Collega "{linkModalTrip?.nome}" a una vacanza con spese reali per confrontare preventivo ({formatEuro(linkModalTrip?.costoStimato)}) e consuntivo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <select
              value={selectedLinkVacId}
              onChange={(e) => setSelectedLinkVacId(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold outline-none"
            >
              {vacations.map((v) => {
                const st = vacationStatsMap.get(v.id);
                return (
                  <option key={v.id} value={v.id}>
                    {v.name} (consuntivo: {formatEuro(st?.costoNetto || 0)})
                  </option>
                );
              })}
              <option value="__create_new__">
                + Crea nuova vacanza reale "{linkModalTrip?.nome}"
              </option>
            </select>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setLinkModalTrip(null)}
                className="flex-1 rounded-xl font-bold"
              >
                Più tardi
              </Button>
              <Button
                type="button"
                onClick={handleConfirmLinkVacation}
                className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                Collega
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODALE NUOVA VACANZA REALE */}
      <Dialog open={isVacationDialogOpen} onOpenChange={setIsVacationDialogOpen}>
        <DialogContent className="sm:max-w-[425px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">Nuova Vacanza Reale</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Nome (Es. Val di Fassa 2026)</Label>
              <Input
                value={newVacation.name}
                onChange={(e) => setNewVacation({ ...newVacation, name: e.target.value })}
                className="bg-slate-50 border-none rounded-xl"
              />
            </div>
            <div className="flex gap-4">
              <div className="space-y-2 w-1/2">
                <Label>Data Inizio</Label>
                <Input
                  type="date"
                  value={newVacation.startDate}
                  onChange={(e) => setNewVacation({ ...newVacation, startDate: e.target.value })}
                  className="bg-slate-50 border-none rounded-xl"
                />
              </div>
              <div className="space-y-2 w-1/2">
                <Label>Data Fine</Label>
                <Input
                  type="date"
                  value={newVacation.endDate}
                  onChange={(e) => setNewVacation({ ...newVacation, endDate: e.target.value })}
                  className="bg-slate-50 border-none rounded-xl"
                />
              </div>
            </div>
            <Button onClick={handleCreateVacation} className="w-full bg-blue-600 rounded-xl mt-2">
              Salva Vacanza
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODALE AGGIUNGI MOVIMENTO VACANZA */}
      <Dialog open={isExpenseDialogOpen} onOpenChange={setIsExpenseDialogOpen}>
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              Movimento per {selectedVacation?.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Registra una spesa o un rimborso relativo a questa vacanza (default: fuori budget).
            </DialogDescription>
          </DialogHeader>
          <AddTransaction
            onComplete={() => setIsExpenseDialogOpen(false)}
            vacationId={selectedVacation?.id}
            vacationName={selectedVacation?.name}
            transactions={transactions}
            settings={settings}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
