import React, { useState, useEffect, useMemo } from 'react';
import { userQuery } from "../utils/userScope";
import { db } from '../firebase/config';
import {
  collection,
  addDoc,
  updateDoc,
  doc,
  onSnapshot,
  Timestamp,
} from 'firebase/firestore';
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Landmark,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  Camera,
  History,
  Trash2,
  Calendar,
  TrendingUp,
} from "lucide-react";
import { getAuthorName, resolveAuthorDisplay } from '../utils/authUser';
import { STEP4_SCHEMA_VERSION } from '../utils/migrationStep4';
import { computePacAccountContributions } from '../utils/pianoUtils';
import LastUpdatedBar from './LastUpdatedBar';

function getTodayIso() {
  return new Date().toISOString().split('T')[0];
}

function getSortedSnapshots(piano) {
  const list = Array.isArray(piano?.saldi_reali) ? piano.saldi_reali : [];
  return [...list].sort((a, b) => {
    const dateCompare = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateCompare !== 0) return dateCompare;
    const msA = a.createdAt?.seconds ? a.createdAt.seconds * 1000 : 0;
    const msB = b.createdAt?.seconds ? b.createdAt.seconds * 1000 : 0;
    return msB - msA;
  });
}

export default function Patrimonio({ transactions = [], appParams = null }) {
  const [accounts, setAccounts] = useState([]);
  const [newAcc, setNewAcc] = useState({
    nome: '',
    tipo: 'Conto Deposito',
    saldoIniziale: '',
    dataSaldo: getTodayIso(),
    dataInizioPac: '',
    tassoAnnuo: '',
  });
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [snapshotTarget, setSnapshotTarget] = useState(null);
  const [snapshotAmount, setSnapshotAmount] = useState('');
  const [snapshotDate, setSnapshotDate] = useState(getTodayIso());
  const [snapshotNote, setSnapshotNote] = useState('');
  const [isSnapshotOpen, setIsSnapshotOpen] = useState(false);

  const [historyTargetId, setHistoryTargetId] = useState(null);

  const [activePlan, setActivePlan] = useState(null);
  const [actionType, setActionType] = useState('saving');
  const [actionAmount, setActionAmount] = useState('');
  const [isActionOpen, setIsActionOpen] = useState(false);

  const auth = getAuth();
  const user = auth.currentUser;

  useEffect(() => {
    if (!user) return;
    const q = userQuery(db, "pacs", user.uid);
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setAccounts(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return unsubscribe;
  }, [user]);

  const historyTarget = useMemo(
    () => accounts.find((a) => a.id === historyTargetId) || null,
    [accounts, historyTargetId]
  );

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    if (!newAcc.nome.trim() || !user) return;

    const now = Timestamp.now();
    const author = getAuthorName(user);
    const parsedVal = parseFloat(newAcc.saldoIniziale);
    const hasInitialVal = Number.isFinite(parsedVal);

    const initialSnapshots = hasInitialVal
      ? [
          {
            id: `snap_${Date.now()}`,
            amount: parsedVal,
            date: newAcc.dataSaldo || getTodayIso(),
            nota: newAcc.tipo === 'PAC' ? 'Valore di mercato iniziale dichiarato' : 'Saldo iniziale dichiarato',
            creato_da: user.uid,
            autore_nome: author,
            createdAt: now,
          },
        ]
      : [];

    await addDoc(collection(db, "pacs"), {
      nome: newAcc.nome.trim(),
      tipo: newAcc.tipo,
      capitaleIniziale: newAcc.tipo === 'PAC' && hasInitialVal ? parsedVal : 0,
      dataInizioPac: newAcc.tipo === 'PAC' ? (newAcc.dataInizioPac || '') : '',
      tassoAnnuo:
        newAcc.tipo === 'Conto Deposito'
          ? parseFloat(newAcc.tassoAnnuo) / 100 || 0
          : 0,
      saldi_reali: initialSnapshots,
      userId: user.uid,
      creato_da: user.uid,
      autore_nome: author,
      createdAt: now,
      updatedAt: now,
    });

    toast.success(`Conto "${newAcc.nome.trim()}" creato`);
    setNewAcc({
      nome: '',
      tipo: 'Conto Deposito',
      saldoIniziale: '',
      dataSaldo: getTodayIso(),
      dataInizioPac: '',
      tassoAnnuo: '',
    });
    setIsCreateOpen(false);
  };

  const openSnapshotDialog = (acc) => {
    const latest = getSortedSnapshots(acc)[0];
    setSnapshotTarget(acc);
    setSnapshotAmount(latest ? String(latest.amount) : '');
    setSnapshotDate(getTodayIso());
    setSnapshotNote('');
    setIsSnapshotOpen(true);
  };

  const handleSaveSnapshot = async (e) => {
    e.preventDefault();
    if (!snapshotTarget || snapshotAmount === '' || !user) return;

    const parsed = parseFloat(snapshotAmount);
    if (!Number.isFinite(parsed)) {
      toast.error("Importo non valido");
      return;
    }

    const now = Timestamp.now();
    const author = getAuthorName(user);
    const existing = Array.isArray(snapshotTarget.saldi_reali)
      ? snapshotTarget.saldi_reali
      : [];

    const newSnap = {
      id: `snap_${Date.now()}`,
      amount: parsed,
      date: snapshotDate || getTodayIso(),
      nota: snapshotNote.trim(),
      creato_da: user.uid,
      autore_nome: author,
      createdAt: now,
    };

    await updateDoc(doc(db, "pacs", snapshotTarget.id), {
      saldi_reali: [newSnap, ...existing],
      creato_da: user.uid,
      autore_nome: author,
      updatedAt: now,
    });

    toast.success("Istantanea salvata", {
      description: `${snapshotTarget.nome}: € ${parsed.toLocaleString('it-IT', { minimumFractionDigits: 2 })}`,
    });
    setIsSnapshotOpen(false);
    setSnapshotTarget(null);
  };

  const handleDeleteSnapshot = async (acc, snapId) => {
    if (!window.confirm("Eliminare questa istantanea dalla cronologia?")) return;
    const now = Timestamp.now();
    const author = getAuthorName(user);
    const filtered = (acc.saldi_reali || []).filter((s) => s.id !== snapId);

    await updateDoc(doc(db, "pacs", acc.id), {
      saldi_reali: filtered,
      creato_da: user.uid,
      autore_nome: author,
      updatedAt: now,
    });
    toast.success("Istantanea eliminata");
  };

  const handleExecuteTransfer = async (e) => {
    e.preventDefault();
    if (!actionAmount || !user || !activePlan) return;
    const isWithdrawal = actionType === 'withdrawal';
    const now = Timestamp.now();

    await addDoc(collection(db, "transactions"), {
      amount: parseFloat(actionAmount),
      label: `${isWithdrawal ? 'Prelievo' : 'Versamento'}: ${activePlan.nome}`,
      category: 'risparmio',
      date: now,
      type: actionType,
      tipo: 'trasferimento',
      conto: activePlan.nome,
      conta_nel_budget: false,
      busta: '',
      rimborsa_movimento: null,
      nota: 'Trasferimento registrato dalla sezione Conti',
      userId: user.uid,
      creato_da: user.uid,
      autore_nome: getAuthorName(user),
      createdAt: now,
      updatedAt: now,
      schemaVersion: STEP4_SCHEMA_VERSION,
    });

    toast.success(
      `${isWithdrawal ? 'Prelievo' : 'Versamento'} registrato come trasferimento`,
      {
        description:
          "Il saldo reale dichiarato resta invariato finché non aggiorni l'istantanea.",
      }
    );
    setActionAmount('');
    setIsActionOpen(false);
    setActivePlan(null);
  };

  const getAccountMetrics = (acc) => {
    const snapshots = getSortedSnapshots(acc);
    const latestSnap = snapshots[0] || null;
    const isPac = acc.tipo === 'PAC';

    const pacContrib = isPac
      ? computePacAccountContributions(acc, transactions, accounts, appParams)
      : { amount: 0, source: 'none', transfersCount: 0 };

    const totaleVersatoPac = isPac ? pacContrib.amount : null;

    const declaredValue = latestSnap ? Number(latestSnap.amount) : null;
    const marketDelta =
      isPac && declaredValue !== null && totaleVersatoPac !== null
        ? declaredValue - totaleVersatoPac
        : null;

    return {
      isPac,
      snapshots,
      latestSnap,
      declaredValue,
      totaleVersatoPac,
      marketDelta,
      transfersCount: pacContrib.transfersCount,
      pacSource: pacContrib.source,
    };
  };

  const totalDeclared = useMemo(() => {
    return accounts.reduce((sum, acc) => {
      const latest = getSortedSnapshots(acc)[0];
      return sum + (latest ? Number(latest.amount || 0) : 0);
    }, 0);
  }, [accounts]);

  const declaredCount = useMemo(
    () => accounts.filter((a) => getSortedSnapshots(a).length > 0).length,
    [accounts]
  );

  const pacSummary = useMemo(() => {
    const pacs = accounts.filter((a) => a.tipo === 'PAC');
    if (pacs.length === 0) return null;
    const totalContributions = pacs.reduce((sum, acc) => {
      const c = computePacAccountContributions(acc, transactions, pacs, appParams);
      return sum + Number(c.amount || 0);
    }, 0);
    const totalMarket = pacs.reduce((sum, acc) => {
      const latest = getSortedSnapshots(acc)[0];
      return sum + (latest ? Number(latest.amount || 0) : 0);
    }, 0);
    const hasAnyMarket = pacs.some((acc) => getSortedSnapshots(acc).length > 0);
    return { count: pacs.length, totalContributions, totalMarket, hasAnyMarket };
  }, [accounts, transactions, appParams]);

  const getPacSourceLabel = (source) => {
    if (source === 'storico_trasferimenti') return 'storico trasferimenti';
    if (source === 'parametri_decorrenza') return 'calcolato da decorrenza';
    if (source === 'base_dichiarata') return 'base dichiarata';
    return 'da parametri';
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-700 pb-20 px-2">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-100">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-slate-900">Conti</h2>
          <p className="text-slate-500 text-[10px] font-bold uppercase tracking-widest mt-1">
            Saldi reali dichiarati, depositi e PAC / ETF
          </p>
          <LastUpdatedBar items={accounts} />
        </div>
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button className="rounded-2xl bg-slate-900 h-11 px-5 font-bold">
              <Plus size={18} className="mr-2" /> Nuovo Conto / Strumento
            </Button>
          </DialogTrigger>
          <DialogContent className="bg-white rounded-[2rem] border-none shadow-2xl">
            <DialogHeader>
              <DialogTitle className="text-xl font-black">Nuovo Conto / Strumento</DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Aggiungi un conto corrente, conto deposito o PAC/ETF.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateAccount} className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">
                  Nome (es. Deposito Revolut, BBVA, ETF VWCE)
                </Label>
                <Input
                  required
                  placeholder="Nome identificativo"
                  value={newAcc.nome}
                  onChange={(e) => setNewAcc({ ...newAcc, nome: e.target.value })}
                  className="bg-slate-50 border-none rounded-xl h-11 font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">
                  Tipo di strumento
                </Label>
                <select
                  className="w-full p-3 border-none rounded-xl bg-slate-50 font-bold text-xs h-11 outline-none"
                  value={newAcc.tipo}
                  onChange={(e) => setNewAcc({ ...newAcc, tipo: e.target.value })}
                >
                  <option value="Conto Deposito">Conto Deposito</option>
                  <option value="Conto Corrente">Conto Corrente / Liquidità</option>
                  <option value="PAC">PAC / ETF (Valore di mercato separato dai versamenti)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-[10px] font-black uppercase text-slate-400">
                    {newAcc.tipo === 'PAC' ? 'Valore mercato attuale (€)' : 'Saldo reale attuale (€)'}
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="Es. 1500,00"
                    value={newAcc.saldoIniziale}
                    onChange={(e) => setNewAcc({ ...newAcc, saldoIniziale: e.target.value })}
                    className="bg-slate-50 border-none rounded-xl h-11 font-bold"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[10px] font-black uppercase text-slate-400">
                    Data istantanea
                  </Label>
                  <Input
                    type="date"
                    value={newAcc.dataSaldo}
                    onChange={(e) => setNewAcc({ ...newAcc, dataSaldo: e.target.value })}
                    className="bg-slate-50 border-none rounded-xl h-11 font-bold text-xs"
                  />
                </div>
              </div>
              {newAcc.tipo === 'PAC' && (
                <div className="space-y-1.5">
                  <Label className="text-[10px] font-black uppercase text-slate-400">
                    Data partenza PAC (opzionale, per calcolo da Impostazioni)
                  </Label>
                  <Input
                    type="date"
                    value={newAcc.dataInizioPac}
                    onChange={(e) => setNewAcc({ ...newAcc, dataInizioPac: e.target.value })}
                    className="bg-slate-50 border-none rounded-xl h-11 font-bold text-xs"
                  />
                </div>
              )}
              {newAcc.tipo === 'Conto Deposito' && (
                <div className="space-y-1.5">
                  <Label className="text-[10px] font-black uppercase text-slate-400">
                    Tasso Annuo Lordo (%) — solo informativo
                  </Label>
                  <Input
                    type="number"
                    step="0.1"
                    placeholder="Es. 2"
                    value={newAcc.tassoAnnuo}
                    onChange={(e) => setNewAcc({ ...newAcc, tassoAnnuo: e.target.value })}
                    className="bg-slate-50 border-none rounded-xl h-11 font-bold"
                  />
                </div>
              )}
              <Button
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-700 rounded-xl h-11 font-black text-xs uppercase tracking-widest mt-2"
              >
                Salva Conto
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Card className="border-none shadow-xl rounded-[2rem] bg-slate-900 text-white">
        <CardContent className="p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-center gap-4">
            <div className="p-4 bg-blue-600/30 rounded-2xl">
              <Landmark size={28} className="text-blue-400" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Totale Saldi Reali Dichiarati
              </p>
              <p className="text-4xl font-black mt-1 text-emerald-400">
                € {totalDeclared.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-slate-400 font-medium mt-1">
                Basato sull'ultima istantanea manuale di {declaredCount} su {accounts.length} conti/strumenti
              </p>
            </div>
          </div>

          {pacSummary && (
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-xs space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-blue-300">
                Riepilogo PAC ({pacSummary.count})
              </p>
              <p className="text-slate-200 font-bold">
                Versamenti storici:{" "}
                <strong className="text-white">
                  € {pacSummary.totalContributions.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
              </p>
              <p className="text-slate-200 font-bold">
                Valore mercato dichiarato:{" "}
                <strong className="text-emerald-400">
                  {pacSummary.hasAnyMarket
                    ? `€ ${pacSummary.totalMarket.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : "Non dichiarato"}
                </strong>
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isSnapshotOpen} onOpenChange={setIsSnapshotOpen}>
        <DialogContent className="bg-white rounded-[2rem] border-none shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black">
              {snapshotTarget?.tipo === 'PAC'
                ? `Aggiorna valore di mercato — ${snapshotTarget?.nome}`
                : `Aggiorna saldo reale — ${snapshotTarget?.nome}`}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Registra un'istantanea manuale. I trasferimenti Versa/Preleva non sporcano questo valore.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSnapshot} className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">
                  {snapshotTarget?.tipo === 'PAC' ? 'Valore di mercato (€)' : 'Saldo reale (€)'}
                </Label>
                <Input
                  required
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={snapshotAmount}
                  onChange={(e) => setSnapshotAmount(e.target.value)}
                  className="bg-slate-50 border-none rounded-xl h-12 font-black text-base"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-slate-400">Data</Label>
                <Input
                  required
                  type="date"
                  value={snapshotDate}
                  onChange={(e) => setSnapshotDate(e.target.value)}
                  className="bg-slate-50 border-none rounded-xl h-12 font-bold text-xs"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-slate-400">Nota (opzionale)</Label>
              <Input
                placeholder="Es. Controllo mensile app banca"
                value={snapshotNote}
                onChange={(e) => setSnapshotNote(e.target.value)}
                className="bg-slate-50 border-none rounded-xl h-11 text-xs font-medium"
              />
            </div>
            <Button
              type="submit"
              className="w-full bg-slate-900 hover:bg-slate-800 text-white rounded-xl h-11 font-black text-xs uppercase tracking-widest"
            >
              Salva Istantanea
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyTarget} onOpenChange={(open) => !open && setHistoryTargetId(null)}>
        <DialogContent className="bg-white rounded-[2rem] border-none shadow-2xl max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-black">
              Cronologia istantanee — {historyTarget?.nome}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Storico dei saldi reali / valori di mercato dichiarati nel tempo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            {historyTarget && getSortedSnapshots(historyTarget).length === 0 && (
              <p className="text-xs text-slate-400 text-center py-6 font-bold">
                Nessuna istantanea registrata per questo conto.
              </p>
            )}
            {historyTarget &&
              getSortedSnapshots(historyTarget).map((snap, idx) => (
                <div
                  key={snap.id || idx}
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                    idx === 0
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-slate-50 border-slate-100'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-black text-slate-900 text-sm">
                        € {Number(snap.amount || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                      {idx === 0 && (
                        <Badge className="bg-emerald-600 text-white text-[8px] font-black uppercase border-none">
                          Più recente
                        </Badge>
                      )}
                    </div>
                    <p className="text-[10px] font-bold text-slate-500 mt-0.5 flex items-center gap-1.5">
                      <Calendar size={10} />
                      {snap.date ? new Date(snap.date).toLocaleDateString('it-IT') : '—'}
                      {(snap.autore_nome || snap.creato_da) ? ` • da ${resolveAuthorDisplay(snap, user)}` : ''}
                    </p>
                    {snap.nota && (
                      <p className="text-[10px] text-slate-400 italic mt-0.5">{snap.nota}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteSnapshot(historyTarget, snap.id)}
                    title="Elimina istantanea"
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isActionOpen} onOpenChange={setIsActionOpen}>
        <DialogContent className="bg-white rounded-[2rem] border-none shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black">
              {actionType === 'saving' ? 'Versa su' : 'Preleva da'} {activePlan?.nome}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Registra un movimento di tipo trasferimento (non conta come spesa e non modifica il saldo reale dichiarato).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleExecuteTransfer} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase text-slate-400">Importo (€)</Label>
              <Input
                required
                type="number"
                step="0.01"
                placeholder="0.00"
                value={actionAmount}
                onChange={(e) => setActionAmount(e.target.value)}
                className="bg-slate-50 border-none rounded-xl h-12 font-bold"
              />
            </div>
            <Button
              type="submit"
              className={`w-full rounded-xl h-12 font-black text-xs uppercase tracking-widest mt-2 ${
                actionType === 'saving'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              Conferma {actionType === 'saving' ? 'Versamento (Trasferimento)' : 'Prelievo (Trasferimento)'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {accounts.length === 0 && (
          <Card className="border-none shadow-sm rounded-[2rem] bg-white md:col-span-2">
            <CardContent className="py-12 text-center text-slate-400 text-xs font-bold uppercase">
              Nessun conto o strumento configurato.
            </CardContent>
          </Card>
        )}

        {accounts.map((acc) => {
          const m = getAccountMetrics(acc);

          return (
            <Card
              key={acc.id}
              className="border-none shadow-xl rounded-[2rem] bg-white flex flex-col justify-between"
            >
              <CardHeader className="pb-3">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <CardTitle className="font-black text-slate-900 uppercase text-base tracking-tight">
                      {acc.nome}
                    </CardTitle>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">
                      {acc.tipo || 'PAC'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {acc.tipo === 'Conto Deposito' && Number(acc.tassoAnnuo) > 0 && (
                      <Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-50 border-none text-[9px] font-black">
                        {(Number(acc.tassoAnnuo) * 100).toFixed(1)}%
                      </Badge>
                    )}
                    <button
                      type="button"
                      onClick={() => setHistoryTargetId(acc.id)}
                      title="Cronologia istantanee"
                      className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors flex items-center gap-1 text-[10px] font-bold"
                    >
                      <History size={15} />
                      <span>{m.snapshots.length}</span>
                    </button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                        {m.isPac ? 'Valore di mercato dichiarato' : 'Saldo reale dichiarato'}
                      </p>
                      {m.declaredValue !== null ? (
                        <p className="text-2xl font-black text-slate-900 mt-0.5">
                          € {m.declaredValue.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </p>
                      ) : (
                        <p className="text-sm font-bold text-amber-600 mt-1">
                          Non ancora dichiarato
                        </p>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openSnapshotDialog(acc)}
                      className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-black uppercase h-9 px-3"
                    >
                      <Camera size={13} className="mr-1.5" /> Aggiorna
                    </Button>
                  </div>

                  {m.latestSnap && (
                    <p className="text-[10px] font-semibold text-slate-400 mt-2 flex items-center gap-1">
                      <Calendar size={10} />
                      Istantanea del {new Date(m.latestSnap.date).toLocaleDateString('it-IT')}
                      {(m.latestSnap.autore_nome || m.latestSnap.creato_da) ? ` • da ${resolveAuthorDisplay(m.latestSnap, user)}` : ''}
                    </p>
                  )}
                </div>

                {m.isPac && (
                  <div className="p-3.5 rounded-2xl bg-blue-50/60 border border-blue-100 space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-[10px] font-black uppercase text-blue-800">
                        Versamenti PAC ({getPacSourceLabel(m.pacSource)})
                      </span>
                      <span className="font-black text-slate-900">
                        € {Number(m.totaleVersatoPac || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    {m.marketDelta !== null && (
                      <div className="flex justify-between items-center text-[11px] pt-1.5 border-t border-blue-100">
                        <span className="font-bold text-slate-500 flex items-center gap-1">
                          <TrendingUp size={12} /> Differenza vs versato
                        </span>
                        <span
                          className={`font-black ${
                            m.marketDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {m.marketDelta >= 0 ? '+' : '-'} €{' '}
                          {Math.abs(m.marketDelta).toLocaleString('it-IT', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-2.5 pt-1">
                  <Button
                    type="button"
                    onClick={() => {
                      setActivePlan(acc);
                      setActionType('saving');
                      setIsActionOpen(true);
                    }}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[10px] font-black uppercase tracking-tight h-10 shadow-sm"
                  >
                    <ArrowUpRight size={14} className="mr-1" /> Versa
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      setActivePlan(acc);
                      setActionType('withdrawal');
                      setIsActionOpen(true);
                    }}
                    className="flex-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-[10px] font-black uppercase tracking-tight h-10 shadow-sm"
                  >
                    <ArrowDownRight size={14} className="mr-1 text-rose-500" /> Preleva
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

