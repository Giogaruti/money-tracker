import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase/config';
import { collection, addDoc, Timestamp, updateDoc, doc } from 'firebase/firestore';
import { 
  Home, Car, ShoppingBag, Heart, 
  Gift, RefreshCcw, Coffee, Ticket, HelpCircle, Banknote,
  ArrowLeftRight, ShieldCheck, Tag, Link2, UserCheck, AlertTriangle
} from 'lucide-react';
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAuth } from 'firebase/auth';
import { getAuthorName, resolveAuthorDisplay } from '../utils/authUser';
import {
  isExtraBudget,
  getAccountsList,
  getTransactionTipo,
  getContaNelBudget,
  tipoToLegacyType,
  getUsedBuste,
  getTransactionDate,
} from '../utils/financeUtils';
import { findPossibleDuplicate } from '../utils/duplicateUtils';
import { STEP4_SCHEMA_VERSION } from '../utils/migrationStep4';

const TIPO_OPTIONS = [
  { id: 'uscita', label: 'Uscita', activeClass: 'bg-slate-900 text-white shadow-sm' },
  { id: 'entrata', label: 'Entrata', activeClass: 'bg-emerald-600 text-white shadow-sm' },
  { id: 'rimborso', label: 'Rimborso', activeClass: 'bg-blue-600 text-white shadow-sm' },
  { id: 'trasferimento', label: 'Trasferimento', activeClass: 'bg-violet-600 text-white shadow-sm' },
];

const categoriesData = {
  uscita: [
    { id: 'casa', label: 'Casa', icon: Home, color: 'text-blue-500' },
    { id: 'cibo', label: 'Cibo/Bar', icon: Coffee, color: 'text-orange-500' },
    { id: 'trasporti', label: 'Trasporti', icon: Car, color: 'text-gray-400' },
    { id: 'shopping', label: 'Shopping', icon: ShoppingBag, color: 'text-pink-500' },
    { id: 'svago', label: 'Svago', icon: Ticket, color: 'text-purple-500' },
    { id: 'salute', label: 'Salute', icon: Heart, color: 'text-red-500' },
    { id: 'altro', label: 'Altro', icon: HelpCircle, color: 'text-amber-500' },
  ],
  entrata: [
    { id: 'stipendio', label: 'Stipendio', icon: Banknote, color: 'text-emerald-600' },
    { id: 'regalo', label: 'Regalo', icon: Gift, color: 'text-emerald-500' },
    { id: 'altro', label: 'Altro', icon: HelpCircle, color: 'text-amber-500' },
  ],
  rimborso: [
    { id: 'rimborso', label: 'Rimborso', icon: RefreshCcw, color: 'text-blue-500' },
    { id: 'cibo', label: 'Cibo/Bar', icon: Coffee, color: 'text-orange-500' },
    { id: 'trasporti', label: 'Trasporti', icon: Car, color: 'text-gray-400' },
    { id: 'altro', label: 'Altro', icon: HelpCircle, color: 'text-amber-500' },
  ],
  trasferimento: [
    { id: 'risparmio', label: 'PAC/Deposito', icon: ArrowLeftRight, color: 'text-violet-500' },
    { id: 'altro', label: 'Altro', icon: HelpCircle, color: 'text-amber-500' },
  ],
};

export default function AddTransaction({
  onComplete,
  vacationId,
  vacationName,
  editData,
  transactions = [],
  settings = null,
}) {
  const auth = getAuth();
  const currentUser = auth.currentUser;
  const currentAuthor = getAuthorName(currentUser);
  const accounts = useMemo(() => getAccountsList(settings), [settings]);
  const usedBuste = useMemo(() => getUsedBuste(transactions), [transactions]);

  const [tipo, setTipo] = useState('uscita');
  const [conto, setConto] = useState(accounts[0] || 'BBVA');
  const [contaNelBudget, setContaNelBudget] = useState(!vacationId);
  const [extraBudget, setExtraBudget] = useState(false);
  const [busta, setBusta] = useState(vacationName || '');
  const [rimborsaMovimento, setRimborsaMovimento] = useState('');
  const [refundSearch, setRefundSearch] = useState('');
  const [nota, setNota] = useState('');

  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('');
  const [cat, setCat] = useState('cibo');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [loading, setLoading] = useState(false);

  // Stato anti-duplicati (Step 5)
  const [duplicateMatch, setDuplicateMatch] = useState(null);
  const [pendingPayload, setPendingPayload] = useState(null);

  const clearDuplicateWarning = () => {
    if (duplicateMatch) {
      setDuplicateMatch(null);
      setPendingPayload(null);
    }
  };

  // Popola i campi se siamo in modalità modifica
  useEffect(() => {
    if (editData) {
      const normalizedTipo = getTransactionTipo(editData);
      setTipo(normalizedTipo);
      setConto(editData.conto || accounts[0] || 'BBVA');
      const isExtra = isExtraBudget(editData);
      setExtraBudget(isExtra);
      setContaNelBudget(isExtra ? false : getContaNelBudget(editData));
      setBusta(editData.busta || '');
      setRimborsaMovimento(editData.rimborsa_movimento || '');
      setNota(editData.nota || '');
      setAmount(editData.amount ?? '');
      setLabel(editData.label || '');
      setCat(editData.category || (normalizedTipo === 'uscita' ? 'cibo' : 'altro'));

      if (editData.date) {
        const d = getTransactionDate(editData);
        if (!Number.isNaN(d.getTime())) {
          setDate(d.toISOString().split('T')[0]);
        }
      }
    } else {
      setExtraBudget(false);
      setContaNelBudget(!vacationId);
      if (vacationName) setBusta(vacationName);
    }
    setDuplicateMatch(null);
    setPendingPayload(null);
  }, [editData, vacationId, vacationName]);

  // Cambio tipo a pulsanti
  const handleSelectTipo = (newTipo) => {
    clearDuplicateWarning();
    setTipo(newTipo);
    if (newTipo === 'uscita') {
      setCat('cibo');
      setContaNelBudget(!extraBudget && !vacationId && !(editData?.vacationId));
      setRimborsaMovimento('');
    } else if (newTipo === 'entrata') {
      setCat('stipendio');
      setContaNelBudget(false);
      setRimborsaMovimento('');
    } else if (newTipo === 'rimborso') {
      setCat('rimborso');
      setContaNelBudget(false);
    } else if (newTipo === 'trasferimento') {
      setCat('risparmio');
      setContaNelBudget(false);
      setRimborsaMovimento('');
    }
  };

  const refundableExpenses = useMemo(() => {
    const q = refundSearch.trim().toLowerCase();
    return transactions
      .filter((t) => {
        if (editData && t.id === editData.id) return false;
        if (getTransactionTipo(t) !== 'uscita') return false;
        if (!q) return true;
        return (
          (t.label || '').toLowerCase().includes(q) ||
          String(t.amount || '').includes(q)
        );
      })
      .slice(0, 40);
  }, [transactions, refundSearch, editData]);

  const executeSave = async (transactionData) => {
    setLoading(true);
    try {
      if (editData) {
        await updateDoc(doc(db, "transactions", editData.id), transactionData);
      } else {
        transactionData.createdAt = transactionData.updatedAt;
        await addDoc(collection(db, "transactions"), transactionData);
      }

      setDuplicateMatch(null);
      setPendingPayload(null);

      if (onComplete) onComplete();

      if (!editData) {
        setAmount('');
        setLabel('');
        setNota('');
        setExtraBudget(false);
        setRimborsaMovimento('');
        if (!vacationName) setBusta('');
      }
    } catch (error) {
      console.error("Errore durante il salvataggio:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const user = auth.currentUser;

    if (!amount || !label || !user) {
      if (!user) console.error("Devi essere loggato per aggiungere dati.");
      return;
    }

    const [y, m, d] = date.split('-').map(Number);
    const selectedDate = new Date(y, m - 1, d);
    const oraCorrente = new Date();
    selectedDate.setHours(oraCorrente.getHours(), oraCorrente.getMinutes());
    const now = Timestamp.now();

    const finalExtraBudget = tipo === 'uscita' ? Boolean(extraBudget) : false;
    const finalContaNelBudget = tipo === 'uscita' && !finalExtraBudget ? Boolean(contaNelBudget) : false;
    const effectiveVacationId = vacationId || editData?.vacationId || null;

    const transactionData = {
      amount: parseFloat(amount),
      label: label.trim(),
      category: cat,
      date: Timestamp.fromDate(selectedDate),
      type: tipoToLegacyType(tipo),
      tipo,
      conto: conto || 'Altro',
      extra_budget: finalExtraBudget,
      conta_nel_budget: finalContaNelBudget,
      busta: finalContaNelBudget ? '' : (busta || '').trim(),
      rimborsa_movimento: tipo === 'rimborso' && rimborsaMovimento ? rimborsaMovimento : null,
      nota: (nota || '').trim(),
      userId: editData?.userId || user.uid,
      creato_da: editData?.creato_da || user.uid, autore_nome: editData?.autore_nome || getAuthorName(user),
      updatedAt: now,
      schemaVersion: STEP4_SCHEMA_VERSION,
    };

    if (effectiveVacationId) {
      transactionData.vacationId = effectiveVacationId;
    }

    // Controllo anti-duplicati (stessa data, stesso importo, descrizione simile)
    const match = findPossibleDuplicate(
      { date: selectedDate, amount: transactionData.amount, label: transactionData.label },
      transactions,
      { excludeId: editData?.id || null }
    );

    if (match) {
      setDuplicateMatch(match);
      setPendingPayload(transactionData);
      return;
    }

    await executeSave(transactionData);
  };

  const displayAuthor = editData ? resolveAuthorDisplay(editData, currentUser) : currentAuthor;
  const activeCategories = categoriesData[tipo] || categoriesData.uscita;

  return (
    <Card className="border-none shadow-none bg-transparent w-full">
      <CardContent className="p-0 space-y-4 w-full">
        
        {/* 1. TIPO (Pulsanti) */}
        <div className="space-y-1">
          <Label className="text-[9px] font-black uppercase text-slate-400 block">Tipo movimento</Label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-xl w-full">
            {TIPO_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectTipo(opt.id)}
                className={`py-2 px-2 text-[10px] font-black uppercase rounded-lg transition-all ${
                  tipo === opt.id ? opt.activeClass : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {tipo === 'trasferimento' && (
            <p className="text-[10px] text-violet-600 font-semibold">
              PAC o versamento al conto deposito: non conta come spesa né nel budget.
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 w-full">
          {/* 2. CONTA NEL BUDGET IN EVIDENZA */}
          {tipo === 'uscita' && (
            <div
              className={`p-3.5 rounded-2xl border-2 transition-all flex items-center justify-between gap-3 ${
                contaNelBudget
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-amber-50 border-amber-300'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`p-2 rounded-xl ${
                    contaNelBudget ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-200 text-amber-800'
                  }`}
                >
                  <ShieldCheck size={18} />
                </div>
                <div>
                  <p className="text-xs font-black text-slate-900 uppercase tracking-tight">
                    Conta nel budget mensile?
                  </p>
                  <p className="text-[10px] text-slate-600 font-medium leading-tight">
                    {contaNelBudget
                      ? 'Sì — spesa normale inclusa nel budget.'
                      : 'No — spesa fuori budget / extra o vacanza.'}
                  </p>
                </div>
              </div>
              <div className="flex bg-white p-1 rounded-xl border border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setContaNelBudget(true)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all ${
                    contaNelBudget ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-400'
                  }`}
                >
                  Sì
                </button>
                <button
                  type="button"
                  onClick={() => setContaNelBudget(false)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all ${
                    !contaNelBudget ? 'bg-amber-500 text-white shadow-sm' : 'text-slate-400'
                  }`}
                >
                  No
                </button>
              </div>
            </div>
          )}

          {/* 2B. FLAG OPZIONALE "EXTRA BUDGET" (spesa non ricorrente e decisa prima) */}
          {tipo === 'uscita' && (
            <div className="p-3.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/40 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <label
                  htmlFor="add-tx-extra-budget"
                  className="text-xs font-black text-slate-900 uppercase tracking-tight cursor-pointer block"
                >
                  Extra budget
                </label>
                <p className="text-xs text-slate-500 font-medium leading-tight">
                  Spesa non ricorrente e decisa prima (viaggi, regali, acquisti grossi): fuori dal budget mensile ma inclusa nel totale speso del mese.
                </p>
              </div>
              <input
                id="add-tx-extra-budget"
                data-testid="add-tx-extra-budget"
                name="extraBudget"
                type="checkbox"
                checked={extraBudget}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setExtraBudget(checked);
                  if (checked) {
                    setContaNelBudget(false);
                  } else if (!vacationId && !(editData?.vacationId)) {
                    setContaNelBudget(true);
                  }
                }}
                className="h-5 w-5 accent-indigo-600 rounded cursor-pointer shrink-0"
              />
            </div>
          )}

          {/* 3. BUSTA (per spese fuori budget) */}
          {tipo === 'uscita' && !contaNelBudget && (
            <div className="space-y-2 p-3 bg-amber-50/60 rounded-2xl border border-amber-200/70">
              <Label className="text-[9px] font-black uppercase text-amber-800 flex items-center gap-1">
                <Tag size={11} /> Busta fuori budget (opzionale)
              </Label>
              <Input
                placeholder="Es. Montagna, Regali dicembre, Estate 2027"
                className="bg-white border-amber-200 h-10 text-xs font-bold rounded-xl w-full"
                value={busta}
                onChange={(e) => setBusta(e.target.value)}
              />
              {usedBuste.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {usedBuste.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBusta(b)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${
                        busta === b
                          ? 'bg-amber-600 text-white'
                          : 'bg-white text-amber-800 border border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. RIMBORSA MOVIMENTO */}
          {tipo === 'rimborso' && (
            <div className="space-y-2 p-3 bg-blue-50/70 rounded-2xl border border-blue-200/80">
              <Label className="text-[9px] font-black uppercase text-blue-800 flex items-center gap-1">
                <Link2 size={11} /> Collega alla spesa rimborsata (opzionale)
              </Label>
              <Input
                placeholder="Filtra spesa per causale o importo..."
                className="bg-white border-blue-200 h-9 text-xs font-medium rounded-xl w-full"
                value={refundSearch}
                onChange={(e) => setRefundSearch(e.target.value)}
              />
              <select
                value={rimborsaMovimento}
                onChange={(e) => setRimborsaMovimento(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-white border border-blue-200 text-xs font-bold text-slate-800 outline-none"
              >
                <option value="">Nessun collegamento (rimborso generico)</option>
                {refundableExpenses.map((exp) => {
                  const dStr = getTransactionDate(exp).toLocaleDateString('it-IT', {
                    day: '2-digit',
                    month: '2-digit',
                    year: '2-digit',
                  });
                  return (
                    <option key={exp.id} value={exp.id}>
                      {dStr} — {exp.label} (€ {Number(exp.amount || 0).toFixed(2)})
                    </option>
                  );
                })}
              </select>
              <p className="text-[10px] text-blue-700 font-medium">
                La spesa collegata verrà calcolata al netto del rimborso.
              </p>
            </div>
          )}

          {/* 5. CONTO (Pulsanti) */}
          <div className="space-y-1">
            <Label className="text-[9px] font-black uppercase text-slate-400 block">Conto</Label>
            <div className="flex flex-wrap gap-1.5">
              {accounts.map((acc) => (
                <button
                  key={acc}
                  type="button"
                  onClick={() => setConto(acc)}
                  className={`flex-1 min-w-[72px] py-2 px-3 rounded-xl text-[10px] font-black uppercase border-2 transition-all ${
                    conto === acc
                      ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                      : 'bg-white border-slate-100 text-slate-500 hover:border-slate-300'
                  }`}
                >
                  {acc}
                </button>
              ))}
            </div>
          </div>

          {/* 6. DATA E IMPORTO */}
          <div className="flex gap-3 w-full">
            <div className="w-1/2">
              <Label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Data</Label>
              <Input 
                type="date" 
                className="bg-slate-50 border-none h-10 text-xs font-bold rounded-xl w-full"
                value={date} 
                onChange={(e) => { setDate(e.target.value); clearDuplicateWarning(); }}
              />
            </div>
            <div className="w-1/2">
              <Label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Importo</Label>
              <div className="relative w-full">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 font-black text-slate-300 text-xs">€</span>
                <Input 
                  type="number" step="0.01" placeholder="0.00" 
                  className="pl-7 text-sm font-black bg-slate-50 border-none h-10 rounded-xl w-full"
                  value={amount}
                  onChange={(e) => { setAmount(e.target.value); clearDuplicateWarning(); }}
                  required
                />
              </div>
            </div>
          </div>

          {/* 7. DESCRIZIONE */}
          <div className="w-full">
            <Label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Descrizione</Label>
            <Input 
              placeholder="Causale" 
              className="bg-slate-50 border-none h-10 font-bold rounded-xl text-xs w-full"
              value={label}
              onChange={(e) => { setLabel(e.target.value); clearDuplicateWarning(); }}
              required
            />
          </div>

          {/* 8. CATEGORIE */}
          <div className="w-full">
            <Label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Categoria</Label>
            <div className="grid grid-cols-4 gap-2">
              {activeCategories.map((item) => (
                <button
                  key={item.id} 
                  type="button" 
                  onClick={() => setCat(item.id)}
                  className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl border-2 transition-all h-[55px] ${
                    cat === item.id 
                    ? 'bg-slate-900 border-slate-900 text-white shadow-md' 
                    : 'bg-white border-slate-100 text-slate-400'
                  }`}
                >
                  <item.icon size={16} className={cat === item.id ? 'text-white' : item.color} />
                  <span className="text-[8px] font-black uppercase mt-0.5 leading-none text-center">{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 9. NOTA LIBERA */}
          <div className="w-full">
            <Label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Nota libera (opzionale)</Label>
            <textarea
              rows={2}
              placeholder="Dettagli aggiuntivi..."
              className="w-full bg-slate-50 border-none rounded-xl p-3 text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-slate-900/10 resize-none"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
          </div>

          {/* 10. CREATO DA (automatico, non editabile) */}
          <div className="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-xl border border-slate-100 text-[11px] font-semibold text-slate-500">
            <span className="flex items-center gap-1.5">
              <UserCheck size={13} className="text-slate-400" />
              Creato da (automatico)
            </span>
            <span className={displayAuthor === 'Instinct' ? 'font-black text-blue-600' : 'font-black text-slate-800'}>
              {displayAuthor}
            </span>
          </div>

          {/* AVVISO ANTI-DUPLICATI (Step 5) */}
          {duplicateMatch && (
            <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-200 space-y-3 animate-in fade-in duration-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-black text-rose-900">
                    Possibile duplicato di "{duplicateMatch.label}"
                  </p>
                  <p className="text-[11px] font-semibold text-rose-700">
                    {getTransactionDate(duplicateMatch).toLocaleDateString('it-IT')} • €{' '}
                    {Number(duplicateMatch.amount || 0).toLocaleString('it-IT', {
                      minimumFractionDigits: 2,
                    })}{' '}
                    • {duplicateMatch.conto || 'Altro'} ({duplicateMatch.category})
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => pendingPayload && executeSave(pendingPayload)}
                  className="flex-1 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-[10px] uppercase tracking-wider transition-all disabled:opacity-50"
                >
                  {loading ? "Salvataggio..." : "Salva comunque"}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={clearDuplicateWarning}
                  className="flex-1 h-10 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-black text-[10px] uppercase tracking-wider transition-all"
                >
                  Annulla
                </button>
              </div>
            </div>
          )}
          

          {/* BOTTONE CONFERMA */}
          {!duplicateMatch && (
            <button 
              type="submit" 
              disabled={loading} 
              className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-[10px] tracking-widest shadow-lg mt-1 transition-all active:scale-95 disabled:opacity-50"
            >
              {loading ? "ELABORAZIONE..." : editData ? "SALVA MODIFICHE" : "CONFERMA MOVIMENTO"}
            </button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

