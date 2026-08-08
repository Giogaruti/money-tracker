import React, { useState, useEffect } from 'react';
import { db } from '../firebase/config';
import { collection, addDoc, onSnapshot, query, where, deleteDoc, doc } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Repeat, Plus, CreditCard, Trash2 } from "lucide-react";

export default function Abbonamenti() {
  const [subscriptions, setSubscriptions] = useState([]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [newSub, setNewSub] = useState({ name: '', amount: '', cycle: 'mensile' });

  const auth = getAuth();
  const user = auth.currentUser;

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, "subscriptions"), where("userId", "==", user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setSubscriptions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return unsubscribe;
  }, [user]);

  const handleCreate = async () => {
    if (!newSub.name || !newSub.amount || !user) return;
    await addDoc(collection(db, "subscriptions"), {
      name: newSub.name,
      amount: parseFloat(newSub.amount),
      cycle: newSub.cycle,
      userId: user.uid,
      createdAt: new Date()
    });
    setNewSub({ name: '', amount: '', cycle: 'mensile' });
    setIsDialogOpen(false);
  };

  const handleDelete = async (id) => {
    await deleteDoc(doc(db, "subscriptions", id));
  };

  // Calcolo dell'impatto mensile totale (gli annuali vengono divisi per 12)
  const totalMonthlyImpact = subscriptions.reduce((acc, sub) => {
    const monthlyCost = sub.cycle === 'annuale' ? sub.amount / 12 : sub.amount;
    return acc + monthlyCost;
  }, 0);

  return (
    <div className="space-y-6 animate-in fade-in duration-700 pb-20">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-black tracking-tight text-slate-900">Abbonamenti</h2>
        <Button onClick={() => setIsDialogOpen(true)} className="rounded-xl bg-slate-900">
          <Plus size={18} className="mr-2"/> Nuovo
        </Button>
      </div>

      <Card className="border-none shadow-xl rounded-[2rem] bg-blue-600 text-white">
        <CardContent className="p-6 flex items-center gap-6">
          <div className="p-4 bg-white/20 rounded-2xl">
            <Repeat size={32} className="text-white" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-blue-200">Impatto Mensile Fisso</p>
            <p className="text-4xl font-black mt-1">€ {totalMonthlyImpact.toFixed(2)}</p>
          </div>
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-[425px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle>Nuova Spesa Fissa</DialogTitle>
            <DialogDescription className="hidden">Aggiungi un nuovo abbonamento</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Nome Servizio (es. Netflix, Palestra)</Label>
              <Input value={newSub.name} onChange={e => setNewSub({...newSub, name: e.target.value})} className="bg-slate-50 border-none rounded-xl" />
            </div>
            <div className="flex gap-4">
              <div className="space-y-2 w-1/2">
                <Label>Importo (€)</Label>
                <Input type="number" step="0.01" value={newSub.amount} onChange={e => setNewSub({...newSub, amount: e.target.value})} className="bg-slate-50 border-none rounded-xl" />
              </div>
              <div className="space-y-2 w-1/2">
                <Label>Ciclo</Label>
                <Select value={newSub.cycle} onValueChange={(v) => setNewSub({...newSub, cycle: v})}>
                  <SelectTrigger className="bg-slate-50 border-none rounded-xl">
                    <SelectValue placeholder="Seleziona..." />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-none shadow-xl">
                    <SelectItem value="mensile">Mensile</SelectItem>
                    <SelectItem value="annuale">Annuale</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button onClick={handleCreate} className="w-full bg-blue-600 rounded-xl mt-2">Salva Abbonamento</Button>
          </div>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 gap-4">
        {subscriptions.map(sub => (
          <Card key={sub.id} className="border border-slate-100 shadow-sm rounded-2xl bg-white hover:shadow-md transition-shadow">
            <CardContent className="p-4 flex justify-between items-center">
              <div className="flex items-center gap-4">
                <div className="p-2 bg-slate-50 rounded-lg">
                  <CreditCard size={20} className="text-slate-400" />
                </div>
                <div>
                  <p className="font-bold text-slate-900">{sub.name}</p>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{sub.cycle}</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="font-black text-slate-900">€ {sub.amount.toFixed(2)}</p>
                  {sub.cycle === 'annuale' && <p className="text-[10px] text-slate-400 font-bold">€ {(sub.amount / 12).toFixed(2)} / mese</p>}
                </div>
                <button onClick={() => handleDelete(sub.id)} className="p-2 text-rose-400 hover:bg-rose-50 rounded-lg transition-colors">
                  <Trash2 size={16} />
                </button>
              </div>
            </CardContent>
          </Card>
        ))}
        {subscriptions.length === 0 && <p className="text-center text-slate-400 py-6 text-sm font-bold">Nessun abbonamento registrato.</p>}
      </div>
    </div>
  );
}