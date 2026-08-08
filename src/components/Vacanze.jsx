import React, { useState, useEffect } from 'react';
import { db } from '../firebase/config';
import { collection, addDoc, onSnapshot, query, where, Timestamp } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import AddTransaction from './AddTransaction';
import { Palmtree, Plus } from "lucide-react";

export default function Vacanze({ transactions }) {
  const [vacations, setVacations] = useState([]);
  const [newVacation, setNewVacation] = useState({ name: '', startDate: '', endDate: '' });
  const [isVacationDialogOpen, setIsVacationDialogOpen] = useState(false);

  const [selectedVacation, setSelectedVacation] = useState(null);
  const [expenseData, setExpenseData] = useState({ amount: '', label: '' });
  const [isExpenseDialogOpen, setIsExpenseDialogOpen] = useState(false);

  const auth = getAuth();
  const user = auth.currentUser;

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, "vacations"), where("userId", "==", user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setVacations(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return unsubscribe;
  }, [user]);

  const handleCreateVacation = async () => {
    if (!newVacation.name || !newVacation.startDate || !user) return;
    await addDoc(collection(db, "vacations"), {
      ...newVacation,
      userId: user.uid,
      createdAt: new Date()
    });
    setNewVacation({ name: '', startDate: '', endDate: '' });
    setIsVacationDialogOpen(false);
  };

  const handleAddExpense = async () => {
    if (!expenseData.amount || !expenseData.label || !user || !selectedVacation) return;
    await addDoc(collection(db, "transactions"), {
      amount: parseFloat(expenseData.amount),
      label: expenseData.label,
      category: 'svago', // Assegno la categoria svago di base per le vacanze
      date: Timestamp.now(),
      type: 'expense',
      userId: user.uid,
      vacationId: selectedVacation.id
    });
    setExpenseData({ amount: '', label: '' });
    setIsExpenseDialogOpen(false);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-700">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-black tracking-tight text-slate-900">Le mie Vacanze</h2>
        <Button onClick={() => setIsVacationDialogOpen(true)} className="rounded-xl bg-slate-900">
          <Plus size={18} className="mr-2"/> Nuova Vacanza
        </Button>
      </div>

      <Dialog open={isVacationDialogOpen} onOpenChange={setIsVacationDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Pianifica Vacanza</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Nome (Es. Viaggio a Tokyo)</Label>
              <Input value={newVacation.name} onChange={e => setNewVacation({...newVacation, name: e.target.value})} />
            </div>
            <div className="flex gap-4">
              <div className="space-y-2 w-1/2">
                <Label>Data Inizio</Label>
                <Input type="date" value={newVacation.startDate} onChange={e => setNewVacation({...newVacation, startDate: e.target.value})} />
              </div>
              <div className="space-y-2 w-1/2">
                <Label>Data Fine</Label>
                <Input type="date" value={newVacation.endDate} onChange={e => setNewVacation({...newVacation, endDate: e.target.value})} />
              </div>
            </div>
            <Button onClick={handleCreateVacation} className="w-full bg-blue-600">Salva Vacanza</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isExpenseDialogOpen} onOpenChange={setIsExpenseDialogOpen}>
        <DialogContent className="sm:max-w-[425px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle>Spesa in {selectedVacation?.name}</DialogTitle>
            <DialogDescription className="hidden">Modulo per aggiungere una spesa alla vacanza</DialogDescription>
          </DialogHeader>
          
          {/* Richiamiamo il componente originale passandogli l'ID della vacanza */}
          <AddTransaction 
            onComplete={() => setIsExpenseDialogOpen(false)} 
            vacationId={selectedVacation?.id} 
          />
          
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {vacations.map(vac => {
          const speseVacanza = transactions.filter(t => t.vacationId === vac.id);
          const totale = speseVacanza.reduce((acc, curr) => acc + curr.amount, 0);

          return (
            <Card key={vac.id} className="border-none shadow-xl rounded-[2rem]">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div className="flex items-center gap-2">
                  <Palmtree className="text-emerald-500" />
                  <CardTitle className="text-lg">{vac.name}</CardTitle>
                </div>
                <span className="text-xs font-bold text-slate-400 bg-slate-100 px-2 py-1 rounded-full">
                  {vac.startDate} {vac.endDate && `- ${vac.endDate}`}
                </span>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100 flex justify-between items-center">
                  <div>
                    <p className="text-[10px] text-emerald-600 font-bold uppercase">Spesa Totale</p>
                    <p className="text-2xl font-black text-emerald-700">€ {totale.toLocaleString('it-IT', { minimumFractionDigits: 2 })}</p>
                  </div>
                  <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 rounded-xl" onClick={() => {
                    setSelectedVacation(vac);
                    setIsExpenseDialogOpen(true);
                  }}>
                    <Plus size={14} className="mr-1"/> Spesa
                  </Button>
                </div>

                <div className="space-y-2 mt-4 max-h-[150px] overflow-y-auto pr-2">
                  {speseVacanza.map(spesa => (
                    <div key={spesa.id} className="flex justify-between items-center text-sm p-2 bg-slate-50 rounded-xl">
                      <span className="font-bold text-slate-700">{spesa.label}</span>
                      <span className="font-black text-slate-900">€ {spesa.amount.toLocaleString('it-IT', { minimumFractionDigits: 2 })}</span>
                    </div>
                  ))}
                  {speseVacanza.length === 0 && <p className="text-xs text-slate-400 text-center italic">Nessuna spesa registrata.</p>}
                </div>
              </CardContent>
            </Card>
          );
        })}
        {vacations.length === 0 && <p className="text-slate-500 md:col-span-2 text-center py-10 font-medium">Non hai ancora pianificato nessuna vacanza.</p>}
      </div>
    </div>
  );
}