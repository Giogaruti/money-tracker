import React, { useState, useEffect, useMemo, useRef } from 'react';
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from '../firebase/config';
import {
  collection,
  addDoc,
  updateDoc,
  onSnapshot,
  query,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  Repeat,
  Plus,
  CreditCard,
  Trash2,
  Edit2,
  CheckCircle2,
  Clock,
  Calendar as CalendarIcon,
  AlertCircle,
} from "lucide-react";
import { getAuthorName } from '../utils/authUser';
import { formatCurrency,
  getTransactionDate,
  getTransactionTipo,
  isInternalTransfer,
  getCurrentSalaryPeriod,
  getSalaryPeriodByEndMonth,
} from '../utils/financeUtils';
import {
  areDescriptionsSimilar,
  normalizeDescription,
} from '../utils/duplicateUtils';
import LastUpdatedBar from './LastUpdatedBar';

const CATEGORIES = [
  { id: 'casa', label: 'Casa' },
  { id: 'cibo', label: 'Cibo/Bar' },
  { id: 'trasporti', label: 'Trasporti' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'svago', label: 'Svago' },
  { id: 'salute', label: 'Salute' },
  { id: 'altro', label: 'Altro' },
];

const INITIAL_RECURRING_ITEMS = [
  {
    name: 'Wellhub',
    amount: 36.99,
    dayOfMonth: 27,
    endDate: '',
    category: 'salute',
    isVariable: false,
    matchText: '',
    cycle: 'mensile',
  },
  {
    name: 'Spotify',
    amount: 20.99,
    dayOfMonth: null,
    endDate: '',
    category: 'svago',
    isVariable: false,
    matchText: '',
    cycle: 'mensile',
  },
  {
    name: 'Rata orologio Klarna',
    amount: 22.84,
    dayOfMonth: null,
    endDate: '2027-03-31',
    category: 'shopping',
    isVariable: false,
    matchText: 'Google Store',
    cycle: 'mensile',
  },
  {
    name: 'CCBill',
    amount: 10.86,
    dayOfMonth: null,
    endDate: '',
    category: 'svago',
    isVariable: true,
    matchText: 'CCBill',
    cycle: 'mensile',
  },
  {
    name: 'Cronache',
    amount: 1.99,
    dayOfMonth: null,
    endDate: '',
    category: 'svago',
    isVariable: false,
    matchText: '',
    cycle: 'mensile',
  },
  {
    name: 'TTH',
    amount: 0.99,
    dayOfMonth: null,
    endDate: '',
    category: 'svago',
    isVariable: false,
    matchText: '',
    cycle: 'mensile',
  },
];

const EMPTY_FORM = {
  name: '',
  amount: '',
  dayOfMonth: '',
  endDate: '',
  category: 'svago',
  isVariable: false,
  matchText: '',
  cycle: 'mensile',
};

function isActiveInMonth(sub, year, monthIdx) {
  if (!sub.endDate) return true;
  const parts = String(sub.endDate).split('-').map(Number);
  if (parts.length < 2 || !parts[0] || !parts[1]) return true;
  const endYear = parts[0];
  const endMonthIdx = parts[1] - 1;
  if (year > endYear) return false;
  if (year === endYear && monthIdx > endMonthIdx) return false;
  return true;
}

function findMatchingTransaction(sub, monthExpenses) {
  const candidates = [sub.name, sub.matchText]
    .map((s) => (s || '').trim())
    .filter(Boolean);

  if (candidates.length === 0) return null;

  for (const tx of monthExpenses) {
    const label = tx.label || '';
    for (const term of candidates) {
      if (areDescriptionsSimilar(term, label)) {
        return tx;
      }
    }
  }
  return null;
}

export default function Abbonamenti({ transactions = [] }) {
  const [subscriptions, setSubscriptions] = useState([]);
  const [loadedSubs, setLoadedSubs] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingSub, setEditingSub] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const seedCheckedRef = useRef(false);

  const auth = getAuth();
  const user = auth.currentUser;

  const oggi = new Date();
  const currentPeriod = useMemo(
    () => getCurrentSalaryPeriod(transactions, null, oggi),
    [transactions]
  );
  const currentMonthKey = `${currentPeriod.monthIdx}-${currentPeriod.year}`;
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const [selectedMonthIdx, selectedYear] = selectedMonth.split('-').map(Number);

  const selectedPeriod = useMemo(
    () => getSalaryPeriodByEndMonth(selectedYear, selectedMonthIdx, transactions, null),
    [selectedYear, selectedMonthIdx, transactions]
  );
  const selectedMonthLabel = selectedPeriod.label;

  // 1. Carica rinnovi ricorrenti da Firestore
  useEffect(() => {
    if (!user) return;
    const q = userQuery(db, "subscriptions", user.uid);
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setSubscriptions(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoadedSubs(true);
    });
    return unsubscribe;
  }, [user]);

  // 2. Seed automatico non distruttivo dei dati iniziali (1 sola volta)
  useEffect(() => {
    if (!user || !loadedSubs || seedCheckedRef.current) return;
    seedCheckedRef.current = true;

    const runSeedIfNeeded = async () => {
      const seedRef = userConfigDoc(db, "settings", user.uid, "fissi_seed_step7");
      const seedSnap = await getDoc(seedRef);
      if (seedSnap.exists()) return;

      const existingNames = new Set(
        subscriptions.map((s) => normalizeDescription(s.name))
      );

      const now = Timestamp.now();
      const author = getAuthorName(user);
      let addedCount = 0;

      for (const item of INITIAL_RECURRING_ITEMS) {
        const norm = normalizeDescription(item.name);
        if (!existingNames.has(norm)) {
          await addDoc(collection(db, "subscriptions"), {
            ...item,
            userId: user.uid,
            creato_da: user.uid, autore_nome: author,
            createdAt: now,
            updatedAt: now,
          });
          addedCount++;
        }
      }

      await setDoc(seedRef, {
        seededAt: now,
        addedCount,
        creato_da: user.uid, autore_nome: author,
      });

      if (addedCount > 0) {
        toast.success(`Aggiunti ${addedCount} rinnovi iniziali in Fissi`);
      }
    };

    runSeedIfNeeded().catch((err) => console.error("Errore seed Fissi:", err));
  }, [user, loadedSubs, subscriptions]);

  // Mesi selezionabili (mese corrente + mesi presenti nei movimenti)
  const availableMonths = useMemo(() => {
    const map = new Map();
    map.set(currentMonthKey, {
      id: currentMonthKey,
      label: oggi.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }),
      timestamp: new Date(oggi.getFullYear(), oggi.getMonth(), 1).getTime(),
    });

    transactions.forEach((t) => {
      const d = getTransactionDate(t);
      if (Number.isNaN(d.getTime()) || d.getTime() === 0) return;
      const id = `${d.getMonth()}-${d.getFullYear()}`;
      if (!map.has(id)) {
        map.set(id, {
          id,
          label: d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }),
          timestamp: new Date(d.getFullYear(), d.getMonth(), 1).getTime(),
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp);
  }, [transactions, currentMonthKey]);

  // Uscite reali del mese selezionato (per verificare "già addebitato" vs "da addebitare")
  const monthExpenses = useMemo(() => {
    return transactions.filter((t) => {
      if (isInternalTransfer(t)) return false;
      if (getTransactionTipo(t) !== 'uscita') return false;
      const d = getTransactionDate(t);
      return d.getMonth() === selectedMonthIdx && d.getFullYear() === selectedYear;
    });
  }, [transactions, selectedMonthIdx, selectedYear]);

  // Arricchisci ogni rinnovo con stato per il mese selezionato
  const enrichedSubs = useMemo(() => {
    return subscriptions
      .map((sub) => {
        const active = isActiveInMonth(sub, selectedYear, selectedMonthIdx);
        const matchedTx = active ? findMatchingTransaction(sub, monthExpenses) : null;
        const monthlyCost =
          sub.cycle === 'annuale'
            ? Number(sub.amount || 0) / 12
            : Number(sub.amount || 0);

        return {
          ...sub,
          active,
          matchedTx,
          monthlyCost,
          status: !active ? 'ended' : matchedTx ? 'charged' : 'pending',
        };
      })
      .sort((a, b) => {
        // Ordina: Da addebitare -> Già addebitato -> Terminato; poi per giorno del mese
        const order = { pending: 0, charged: 1, ended: 2 };
        if (order[a.status] !== order[b.status]) {
          return order[a.status] - order[b.status];
        }
        const dayA = Number(a.dayOfMonth) || 99;
        const dayB = Number(b.dayOfMonth) || 99;
        if (dayA !== dayB) return dayA - dayB;
        return (a.name || '').localeCompare(b.name || '', 'it');
      });
  }, [subscriptions, selectedYear, selectedMonthIdx, monthExpenses]);

  const totals = useMemo(() => {
    const activeSubs = enrichedSubs.filter((s) => s.active);
    const totalMonthly = activeSubs.reduce((acc, s) => acc + s.monthlyCost, 0);
    const toReserve = activeSubs
      .filter((s) => s.status === 'pending')
      .reduce((acc, s) => acc + s.monthlyCost, 0);
    const alreadyCharged = activeSubs
      .filter((s) => s.status === 'charged')
      .reduce((acc, s) => acc + Number(s.matchedTx?.amount ?? s.monthlyCost), 0);
    const pendingCount = activeSubs.filter((s) => s.status === 'pending').length;
    const chargedCount = activeSubs.filter((s) => s.status === 'charged').length;

    return { totalMonthly, toReserve, alreadyCharged, pendingCount, chargedCount };
  }, [enrichedSubs]);

  const openCreateDialog = () => {
    setEditingSub(null);
    setForm(EMPTY_FORM);
    setIsDialogOpen(true);
  };

  const openEditDialog = (sub) => {
    setEditingSub(sub);
    setForm({
      name: sub.name || '',
      amount: sub.amount ?? '',
      dayOfMonth: sub.dayOfMonth ?? '',
      endDate: sub.endDate || '',
      category: sub.category || 'svago',
      isVariable: Boolean(sub.isVariable),
      matchText: sub.matchText || '',
      cycle: sub.cycle || 'mensile',
    });
    setIsDialogOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.amount || !user) return;

    const now = Timestamp.now();
    const parsedDay = form.dayOfMonth ? Math.min(31, Math.max(1, parseInt(form.dayOfMonth, 10))) : null;

    const payload = {
      name: form.name.trim(),
      amount: parseFloat(form.amount),
      dayOfMonth: Number.isFinite(parsedDay) ? parsedDay : null,
      endDate: (form.endDate || '').trim(),
      category: form.category || 'altro',
      isVariable: Boolean(form.isVariable),
      matchText: (form.matchText || '').trim(),
      cycle: form.cycle || 'mensile',
      userId: editingSub?.userId || user.uid,
      creato_da: editingSub?.creato_da || user.uid, autore_nome: editingSub?.autore_nome || getAuthorName(user),
      updatedAt: now,
    };

    try {
      if (editingSub) {
        await updateDoc(doc(db, "subscriptions", editingSub.id), payload);
        toast.success("Rinnovo aggiornato");
      } else {
        payload.createdAt = now;
        await addDoc(collection(db, "subscriptions"), payload);
        toast.success("Rinnovo aggiunto");
      }
      setIsDialogOpen(false);
      setEditingSub(null);
      setForm(EMPTY_FORM);
    } catch (err) {
      console.error("Errore salvataggio rinnovo:", err);
      toast.error("Errore nel salvataggio");
    }
  };

  const handleDelete = async (sub) => {
    if (!window.confirm(`Vuoi eliminare il rinnovo "${sub.name}"?`)) return;
    await deleteDoc(doc(db, "subscriptions", sub.id));
    toast.success("Rinnovo eliminato");
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-700 pb-20">
      {/* HEADER + SELETTORE MESE */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-slate-900">Fissi & Rinnovi</h2>
          <p className="text-slate-500 text-[10px] font-bold uppercase tracking-widest mt-0.5">
            Elenco rinnovi ricorrenti e stato addebiti
          </p>
          <LastUpdatedBar items={subscriptions} />
        </div>
        <div className="flex items-center gap-2">
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="w-44 bg-white border border-slate-200 rounded-xl font-bold h-10 shadow-sm capitalize">
              <SelectValue placeholder="Mese" />
            </SelectTrigger>
            <SelectContent className="rounded-xl border-none shadow-2xl">
              {availableMonths.map((m) => (
                <SelectItem key={m.id} value={m.id} className="font-bold capitalize">
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={openCreateDialog} className="rounded-xl bg-slate-900 h-10">
            <Plus size={16} className="mr-1.5" /> Nuovo
          </Button>
        </div>
      </div>

      {/* CARD PRINCIPALE: DA RISERVARE + RIEPILOGO */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="md:col-span-2 border-none shadow-xl rounded-[2rem] bg-slate-900 text-white">
          <CardContent className="p-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-5">
              <div className="p-4 bg-blue-600/30 rounded-2xl">
                <Repeat size={30} className="text-blue-400" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Da riservare per i rinnovi di {selectedMonthLabel}
                </p>
                <p className="text-4xl font-black mt-1 text-amber-400">
                  € {totals.toReserve.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <p className="text-[11px] text-slate-400 font-medium mt-1">
                  {totals.pendingCount} da addebitare • {totals.chargedCount} già addebitati (€{' '}
                  {totals.alreadyCharged.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-none shadow-xl rounded-[2rem] bg-blue-600 text-white">
          <CardContent className="p-6 flex flex-col justify-center h-full">
            <p className="text-[10px] font-black uppercase tracking-widest text-blue-200">
              Totale Fissi Attivi / Mese
            </p>
            <p className="text-3xl font-black mt-1">
              € {totals.totalMonthly.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="text-[10px] text-blue-100/80 font-medium mt-1">
              {enrichedSubs.filter((s) => s.active).length} rinnovi attivi in questo mese
            </p>
          </CardContent>
        </Card>
      </div>

      {/* DIALOG CREA / MODIFICA */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-[460px] max-h-[90vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              {editingSub ? 'Modifica Rinnovo' : 'Nuovo Rinnovo Ricorrente'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Imposta importo, giorno di addebito, eventuale scadenza e descrizione negli estratti conto.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-slate-400">Nome servizio</Label>
              <Input
                required
                placeholder="Es. Wellhub, Spotify, Rata Klarna"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="bg-slate-50 border-none rounded-xl font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">Importo (€)</Label>
                <Input
                  required
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="bg-slate-50 border-none rounded-xl font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">Giorno del mese (1-31)</Label>
                <Input
                  type="number"
                  min="1"
                  max="31"
                  placeholder="Es. 27"
                  value={form.dayOfMonth}
                  onChange={(e) => setForm({ ...form, dayOfMonth: e.target.value })}
                  className="bg-slate-50 border-none rounded-xl font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">Categoria</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm({ ...form, category: v })}
                >
                  <SelectTrigger className="bg-slate-50 border-none rounded-xl font-bold">
                    <SelectValue placeholder="Categoria" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-none shadow-xl">
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="font-bold">
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">Data di fine (facoltativa)</Label>
                <Input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="bg-slate-50 border-none rounded-xl font-bold text-xs"
                />
              </div>
            </div>

            {/* IMPORTO VARIABILE SI/NO */}
            <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
              <div>
                <p className="text-xs font-black text-slate-800 uppercase">Importo variabile?</p>
                <p className="text-[10px] text-slate-500">
                  Es. addebiti in dollari (CCBill) o bollette non fisse
                </p>
              </div>
              <div className="flex bg-white p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, isVariable: false })}
                  className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase ${
                    !form.isVariable ? 'bg-slate-900 text-white' : 'text-slate-400'
                  }`}
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, isVariable: true })}
                  className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase ${
                    form.isVariable ? 'bg-amber-500 text-white' : 'text-slate-400'
                  }`}
                >
                  Sì
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-slate-400">
                Nome negli estratti conto (opzionale)
              </Label>
              <Input
                placeholder='Es. "Google Store" per rata orologio Klarna'
                value={form.matchText}
                onChange={(e) => setForm({ ...form, matchText: e.target.value })}
                className="bg-slate-50 border-none rounded-xl text-xs font-semibold"
              />
              <p className="text-[10px] text-slate-400">
                Usato per riconoscere automaticamente se il rinnovo è già stato addebitato nel mese.
              </p>
            </div>

            <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 rounded-xl h-11 font-bold mt-2">
              {editingSub ? 'Salva Modifiche' : 'Salva Rinnovo'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* ELENCO RINNOVI */}
      <div className="grid grid-cols-1 gap-3">
        {enrichedSubs.map((sub) => (
          <Card
            key={sub.id}
            className={`border shadow-sm rounded-2xl transition-shadow hover:shadow-md ${
              sub.status === 'ended'
                ? 'bg-slate-50 border-slate-100 opacity-60'
                : sub.status === 'charged'
                ? 'bg-white border-emerald-100'
                : 'bg-white border-amber-100'
            }`}
          >
            <CardContent className="p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`p-2.5 rounded-xl mt-0.5 ${
                    sub.status === 'charged'
                      ? 'bg-emerald-50 text-emerald-600'
                      : sub.status === 'pending'
                      ? 'bg-amber-50 text-amber-600'
                      : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  {sub.status === 'charged' ? (
                    <CheckCircle2 size={20} />
                  ) : sub.status === 'pending' ? (
                    <Clock size={20} />
                  ) : (
                    <CreditCard size={20} />
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-black text-slate-900 text-sm">{sub.name}</p>
                    {sub.status === 'charged' && (
                      <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-none text-[9px] font-black uppercase">
                        Già addebitato
                      </Badge>
                    )}
                    {sub.status === 'pending' && (
                      <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-none text-[9px] font-black uppercase">
                        Da addebitare
                      </Badge>
                    )}
                    {sub.status === 'ended' && (
                      <Badge className="bg-slate-200 text-slate-600 hover:bg-slate-200 border-none text-[9px] font-black uppercase">
                        Terminato
                      </Badge>
                    )}
                    {sub.isVariable && (
                      <Badge className="bg-blue-50 text-blue-700 hover:bg-blue-50 border-none text-[9px] font-black uppercase">
                        Importo variabile
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                    <span>{sub.category || 'altro'}</span>
                    {sub.dayOfMonth && (
                      <span className="flex items-center gap-1 text-slate-500">
                        <CalendarIcon size={10} /> Giorno {sub.dayOfMonth}
                      </span>
                    )}
                    {sub.endDate && (
                      <span className="flex items-center gap-1 text-rose-500">
                        <AlertCircle size={10} /> Fino al {new Date(sub.endDate).toLocaleDateString('it-IT', { month: 'short', year: 'numeric' })}
                      </span>
                    )}
                    {sub.matchText && (
                      <span className="normal-case text-slate-400">
                        Estratti: "{sub.matchText}"
                      </span>
                    )}
                  </div>

                  {sub.matchedTx && (
                    <p className="text-[11px] font-semibold text-emerald-700">
                      Trovato movimento "{sub.matchedTx.label}" del{' '}
                      {getTransactionDate(sub.matchedTx).toLocaleDateString('it-IT')} (€{' '}
                      {Number(sub.matchedTx.amount || 0).toLocaleString('it-IT', {
                        minimumFractionDigits: 2,
                      })})
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 self-end sm:self-center">
                <div className="text-right">
                  <p className="font-black text-slate-900 text-base">
                    {sub.isVariable ? '~ ' : ''}€{' '}
                    {Number(sub.amount || 0).toLocaleString('it-IT', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  {sub.cycle === 'annuale' && (
                    <p className="text-[10px] text-slate-400 font-bold">
                      € {(Number(sub.amount || 0) / 12).toFixed(2)} / mese
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditDialog(sub)}
                    title="Modifica rinnovo"
                    className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                  >
                    <Edit2 size={15} />
                  </button>
                  <button
                    onClick={() => handleDelete(sub)}
                    title="Elimina rinnovo"
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}

        {enrichedSubs.length === 0 && (
          <p className="text-center text-slate-400 py-8 text-sm font-bold">
            Nessun rinnovo ricorrente registrato.
          </p>
        )}
      </div>
    </div>
  );
}

