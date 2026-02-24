import React, { useState, useEffect } from 'react';
import { db } from '../firebase/config';
import { collection, addDoc, onSnapshot, query } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Landmark, TrendingUp, Plus, Building2, PieChart } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export default function Patrimonio({ transactions }) {
  const [pacs, setPacs] = useState([]);
  const [newPac, setNewPac] = useState({ nome: '', tassoAnnuo: '', tipo: 'PAC' });

  // 1. Carica i Piani dal DB
  useEffect(() => {
    const q = query(collection(db, "pacs"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setPacs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return unsubscribe;
  }, []);

  // 2. Salva nuovo Piano
  const handleCreatePac = async () => {
    if (!newPac.nome || !newPac.tassoAnnuo) return;
    await addDoc(collection(db, "pacs"), {
      ...newPac,
      tassoAnnuo: parseFloat(newPac.tassoAnnuo) / 100,
      createdAt: new Date()
    });
    setNewPac({ nome: '', tassoAnnuo: '', tipo: 'PAC' });
  };

  // 3. LOGICA DI CALCOLO REALE
  const calcolaValoreAttuale = (pacNome, tassoAnnuo) => {
    // Filtra le transazioni di "risparmio" che hanno come descrizione il nome del PAC
    const versamenti = transactions
      .filter(t => t.type === 'saving' && t.label.toLowerCase().includes(pacNome.toLowerCase()))
      .map(t => ({
        amount: t.amount,
        date: t.date?.seconds ? new Date(t.date.seconds * 1000) : new Date()
      }));

    const capitaleVersato = versamenti.reduce((acc, curr) => acc + curr.amount, 0);
    
    // Calcolo interessi maturati per ogni singolo versamento (interesse composto semplice)
    const oggi = new Date();
    const valoreConInteressi = versamenti.reduce((acc, v) => {
      const mesiPassati = (oggi.getFullYear() - v.date.getFullYear()) * 12 + oggi.getMonth() - v.date.getMonth();
      const tassoMensile = tassoAnnuo / 12;
      return acc + (v.amount * Math.pow(1 + tassoMensile, mesiPassati));
    }, 0);

    return {
      versato: capitaleVersato,
      attuale: valoreConInteressi.toFixed(2),
      guadagno: (valoreConInteressi - capitaleVersato).toFixed(2)
    };
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-700">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-black tracking-tight text-slate-900">Gestione Patrimonio</h2>
        
        <Dialog>
          <DialogTrigger asChild>
            <Button className="rounded-xl bg-slate-900"><Plus size={18} className="mr-2"/> Nuovo Piano</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Configura Investimento</DialogTitle></DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Nome (deve coincidere con la descrizione della transazione)</Label>
                <Input placeholder="Es: Conto Arancio o PAC ETF" value={newPac.nome} onChange={e => setNewPac({...newPac, nome: e.target.value})} />
              </div>
              <div className="space-y-2">
                <Label>Tasso Annuo Lordo (%)</Label>
                <Input type="number" placeholder="Es: 4" value={newPac.tassoAnnuo} onChange={e => setNewPac({...newPac, tassoAnnuo: e.target.value})} />
              </div>
              <Button onClick={handleCreatePac} className="w-full bg-blue-600">Salva Piano</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* LISTA PAC DINAMICI */}
        <Card className="border-none shadow-xl rounded-[2rem]">
          <CardHeader className="flex flex-row items-center gap-2">
            <Landmark className="text-blue-600" />
            <CardTitle>Conti & PAC</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {pacs.length === 0 && <p className="text-center text-slate-400 py-4 text-sm">Nessun piano attivo.</p>}
            {pacs.map(pac => {
              const dati = calcolaValoreAttuale(pac.nome, pac.tassoAnnuo);
              return (
                <div key={pac.id} className="p-5 bg-slate-50 rounded-3xl border border-slate-100">
                  <div className="flex justify-between items-start mb-4">
                    <p className="font-black text-slate-900 uppercase text-xs tracking-widest">{pac.nome}</p>
                    <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-1 rounded-full font-bold">TA: {pac.tassoAnnuo * 100}%</span>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[10px] text-slate-500 font-bold uppercase">Versato</p>
                      <p className="text-lg font-bold">€{dati.versato}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-emerald-600 font-bold uppercase">Valore Attuale</p>
                      <p className="text-xl font-black text-emerald-600">€{dati.attuale}</p>
                    </div>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-200 flex justify-between text-[10px] font-bold">
                    <span className="text-slate-400 uppercase tracking-tighter">Interessi Maturati:</span>
                    <span className="text-emerald-500">+€{dati.guadagno}</span>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* MONITORAGGIO AZIONI (Placeholder per API) */}
        <Card className="border-none shadow-xl bg-slate-950 text-white rounded-[2rem]">
          <CardHeader className="flex flex-row items-center gap-2">
            <Building2 className="text-orange-400" />
            <CardTitle>Investimenti Diretti</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
             {/* Qui aggiungeremo la lista delle aziende e il fetch dei prezzi */}
             <div className="p-6 bg-slate-900 rounded-3xl border border-slate-800 flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-slate-500">APPLE INC.</p>
                  <p className="text-2xl font-black">AAPL</p>
                </div>
                <div className="text-right">
                  <p className="text-emerald-400 font-bold">+14.2%</p>
                  <p className="text-xs text-slate-400">P/C: $185.00</p>
                </div>
             </div>
             <p className="text-[11px] text-slate-500 text-center italic">
               Stiamo integrando i dati di borsa in tempo reale...
             </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}