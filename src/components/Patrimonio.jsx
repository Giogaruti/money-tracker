import React, { useState, useEffect } from 'react';
import { db } from '../firebase/config';
import { collection, addDoc, onSnapshot, query, where, Timestamp } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Landmark, Plus, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export default function Patrimonio({ transactions }) {
  const [pacs, setPacs] = useState([]);
  const [newPac, setNewPac] = useState({ nome: '', capitaleIniziale: '', tassoAnnuo: '', tipo: 'PAC' });
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // Stati per il dialog rapido di Versamento / Prelievo
  const [activePlan, setActivePlan] = useState(null);
  const [actionType, setActionType] = useState('saving'); // 'saving' o 'withdrawal'
  const [actionAmount, setActionAmount] = useState('');
  const [isActionOpen, setIsActionOpen] = useState(false);

  const auth = getAuth();
  const user = auth.currentUser;

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, "pacs"), where("userId", "==", user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setPacs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return unsubscribe;
  }, [user]);

  const handleCreatePac = async () => {
    if (!newPac.nome || !user) return;
    await addDoc(collection(db, "pacs"), {
      nome: newPac.nome,
      tipo: newPac.tipo,
      capitaleIniziale: parseFloat(newPac.capitaleIniziale) || 0,
      tassoAnnuo: newPac.tipo === 'PAC' ? 0 : (parseFloat(newPac.tassoAnnuo) / 100 || 0),
      userId: user.uid,
      createdAt: new Date()
    });
    setNewPac({ nome: '', capitaleIniziale: '', tassoAnnuo: '', tipo: 'PAC' });
    setIsCreateOpen(false);
  };

  const handleExecuteAction = async () => {
    if (!actionAmount || !user || !activePlan) return;
    const isWithdrawal = actionType === 'withdrawal';
    
    await addDoc(collection(db, "transactions"), {
      amount: parseFloat(actionAmount),
      label: `${isWithdrawal ? 'Prelievo' : 'Versamento'}: ${activePlan.nome}`,
      category: 'risparmio',
      date: Timestamp.now(),
      type: actionType, // 'saving' per accredito/versamento, 'withdrawal' per prelievo
      userId: user.uid
    });

    setActionAmount('');
    setIsActionOpen(false);
    setActivePlan(null);
  };

  const calcolaValorePatrimonio = (piano) => {
    const isContoDeposito = piano.tipo === 'Conto Deposito';
    const capitaleIniziale = parseFloat(piano.capitaleIniziale || 0);
    
    // Filtra transazioni collegate a questo specifico strumento tramite il nome nel label
    const movimenti = transactions
      .filter(t => t.userId === user?.uid && (t.type === 'saving' || t.type === 'withdrawal') && t.label.toLowerCase().includes(piano.nome.toLowerCase()))
      .map(t => ({
        amount: t.type === 'withdrawal' ? -t.amount : t.amount,
        date: t.date?.seconds ? new Date(t.date.seconds * 1000) : new Date()
      }));

    const movimentiTotali = movimenti.reduce((acc, curr) => acc + curr.amount, 0);
    const capitaleVersato = capitaleIniziale + movimentiTotali;
    const oggi = new Date();

    if (isContoDeposito) {
      // Conto Deposito: Calcolo interessi giornalieri sul capitale variabile nel tempo
      // Per precisione, consideriamo l'impatto del capitale iniziale dalla creazione dello strumento e i movimenti dalle loro date
      const dataCreazione = piano.createdAt?.seconds ? new Date(piano.createdAt.seconds * 1000) : oggi;
      
      let interesseTotale = 0;
      const interesseGiornaliero = (piano.tassoAnnuo || 0) / 365;

      // Interesse maturato sul capitale iniziale dalla creazione ad oggi
      const giorniIniziali = Math.max(0, (oggi - dataCreazione) / (1000 * 60 * 60 * 24));
      interesseTotale += capitaleIniziale * interesseGiornaliero * giorniIniziali;

      // Interesse maturato sui singoli movimenti in base alla loro data
      movimenti.forEach(m => {
        const giorniPassati = Math.max(0, (oggi - m.date) / (1000 * 60 * 60 * 24));
        interesseTotale += m.amount * interesseGiornaliero * giorniPassati;
      });

      const valoreFinale = Math.max(0, capitaleVersato + interesseTotale);
      return {
        versato: capitaleVersato,
        attuale: valoreFinale.toFixed(2),
        guadagno: interesseTotale.toFixed(2)
      };
    } else {
      // PAC: Mostra unicamente il capitale netto versato (Iniziale + Accrediti ricorrenti)
      return {
        versato: capitaleVersato,
        attuale: capitaleVersato.toFixed(2),
        guadagno: "0.00"
      };
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-700 pb-20 px-2">
      <div className="flex justify-between items-center bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-100">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-slate-900">Gestione Patrimonio</h2>
          <p className="text-slate-500 text-[10px] font-bold uppercase tracking-widest mt-1">Monitoraggio PAC e Conti Deposito</p>
        </div>
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button className="rounded-2xl bg-slate-900 h-12 px-6 font-bold"><Plus size={18} className="mr-2"/> Nuovo Strumento</Button>
          </DialogTrigger>
          <DialogContent className="bg-white rounded-[2rem] border-none shadow-2xl">
            <DialogHeader><DialogTitle className="text-xl font-black">Configura Strumento</DialogTitle></DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-slate-400">Nome (es. PAC ETF o Conto Deposito)</Label>
                <Input placeholder="Nome identificativo" value={newPac.nome} onChange={e => setNewPac({...newPac, nome: e.target.value})} className="bg-slate-50 border-none rounded-xl h-12 font-bold" />
              </div>
              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-slate-400">Tipo di Strumento</Label>
                <select className="w-full p-3 border-none rounded-xl bg-slate-50 font-bold text-xs h-12 outline-none" value={newPac.tipo} onChange={e => setNewPac({...newPac, tipo: e.target.value})}>
                  <option value="PAC">PAC (Capitale Versato Puro)</option>
                  <option value="Conto Deposito">Conto Deposito (Con Tasso e Prelievi)</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-slate-400">Capitale Iniziale Attuale (€)</Label>
                <Input type="number" step="0.01" placeholder="Es: 5000" value={newPac.capitaleIniziale} onChange={e => setNewPac({...newPac, capitaleIniziale: e.target.value})} className="bg-slate-50 border-none rounded-xl h-12 font-bold" />
              </div>
              {newPac.tipo === 'Conto Deposito' && (
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase text-slate-400">Tasso Annuo Lordo (%)</Label>
                  <Input type="number" step="0.1" placeholder="Es: 2" value={newPac.tassoAnnuo} onChange={e => setNewPac({...newPac, tassoAnnuo: e.target.value})} className="bg-slate-50 border-none rounded-xl h-12 font-bold" />
                </div>
              )}
              <Button onClick={handleCreatePac} className="w-full bg-blue-600 rounded-xl h-12 font-black text-xs uppercase tracking-widest mt-2">Salva Strumento</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* MODALE PER VERSAMENTI O PRELIEVI RAPIDI */}
      <Dialog open={isActionOpen} onOpenChange={setIsActionOpen}>
        <DialogContent className="bg-white rounded-[2rem] border-none shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black">
              {actionType === 'saving' ? 'Versa su' : 'Preleva da'} {activePlan?.nome}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase text-slate-400">Importo (€)</Label>
              <Input type="number" step="0.01" placeholder="0.00" value={actionAmount} onChange={e => setActionAmount(e.target.value)} className="bg-slate-50 border-none rounded-xl h-12 font-bold" />
            </div>
            <Button onClick={handleExecuteAction} className={`w-full rounded-xl h-12 font-black text-xs uppercase tracking-widest mt-2 ${actionType === 'saving' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}>
              Conferma {actionType === 'saving' ? 'Versamento' : 'Prelievo'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="border-none shadow-xl rounded-[2rem] bg-white md:col-span-2">
          <CardHeader className="flex flex-row items-center gap-2 pb-2">
            <Landmark className="text-blue-600" />
            <CardTitle className="text-xs font-black uppercase tracking-widest text-slate-400">I tuoi PAC & Conti</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            {pacs.length === 0 && <p className="text-center text-slate-400 py-8 text-xs font-bold uppercase md:col-span-2">Nessun piano configurato.</p>}
            {pacs.map(pac => {
              const dati = calcolaValorePatrimonio(pac);
              return (
                <div key={pac.id} className="p-6 bg-slate-50 rounded-3xl border border-slate-100 flex flex-col justify-between space-y-6">
                  <div>
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <p className="font-black text-slate-900 uppercase text-sm tracking-tight">{pac.nome}</p>
                        <span className="text-[9px] text-slate-400 font-bold uppercase">{pac.tipo || 'PAC'}</span>
                      </div>
                      {pac.tipo === 'Conto Deposito' ? (
                        <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-full font-black">Tasso: {(pac.tassoAnnuo * 100)}%</span>
                      ) : (
                        <span className="text-[10px] bg-blue-100 text-blue-700 px-2.5 py-1 rounded-full font-black">Capitale Puro</span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-[10px] text-slate-500 font-bold uppercase">Capitale Accantonato</p>
                        <p className="text-lg font-black text-slate-900">€ {parseFloat(dati.versato).toLocaleString('it-IT', { minimumFractionDigits: 2 })}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-emerald-600 font-bold uppercase">Valore Attuale</p>
                        <p className="text-xl font-black text-emerald-600">€ {parseFloat(dati.attuale).toLocaleString('it-IT', { minimumFractionDigits: 2 })}</p>
                      </div>
                    </div>
                    {pac.tipo === 'Conto Deposito' && (
                      <div className="mt-3 pt-3 border-t border-slate-200 flex justify-between text-[10px] font-bold">
                        <span className="text-slate-400 uppercase tracking-tighter">Interessi Maturati:</span>
                        <span className="text-emerald-500">+ € {parseFloat(dati.guadagno).toLocaleString('it-IT', { minimumFractionDigits: 2 })}</span>
                      </div>
                    )}
                  </div>

                  {/* Pulsanti Rapidi Versamento / Prelievo */}
                  <div className="flex gap-3 pt-2">
                    <Button 
                      onClick={() => { setActivePlan(pac); setActionType('saving'); setIsActionOpen(true); }}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-tight h-10 shadow-sm"
                    >
                      <ArrowUpRight size={14} className="mr-1" /> Versa
                    </Button>
                    <Button 
                      onClick={() => { setActivePlan(pac); setActionType('withdrawal'); setIsActionOpen(true); }}
                      className="flex-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-black uppercase tracking-tight h-10 shadow-sm"
                    >
                      <ArrowDownRight size={14} className="mr-1 text-rose-500" /> Preleva
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}