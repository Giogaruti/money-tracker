import { formatCurrency } from "../utils/financeUtils";
import React, { useState, useEffect } from 'react';
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from '../firebase/config';
import { collection, addDoc, onSnapshot, query, Timestamp } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Target, Plus, Trophy, PiggyBank, Sparkles } from "lucide-react";
import { getAuthorName } from '../utils/authUser';
import LastUpdatedBar from './LastUpdatedBar';

export default function Obiettivi({ transactions }) {
  const [goals, setGoals] = useState([]);
  const [newGoal, setNewGoal] = useState({ name: '', targetAmount: '' });
  const [isGoalDialogOpen, setIsGoalDialogOpen] = useState(false);

  const [selectedGoal, setSelectedGoal] = useState(null);
  const [fundAmount, setFundAmount] = useState('');
  const [isFundDialogOpen, setIsFundDialogOpen] = useState(false);

  const auth = getAuth();
  const user = auth.currentUser;

  useEffect(() => {
    if (!user) return;
    const q = userQuery(db, "goals", user.uid);
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setGoals(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return unsubscribe;
  }, [user]);

  const handleCreateGoal = async () => {
    if (!newGoal.name || !newGoal.targetAmount || !user) return;
    const now = Timestamp.now();
    await addDoc(collection(db, "goals"), {
      name: newGoal.name,
      targetAmount: parseFloat(newGoal.targetAmount),
      userId: user.uid,
      creato_da: user.uid, autore_nome: getAuthorName(user),
      createdAt: now,
      updatedAt: now,
    });
    setNewGoal({ name: '', targetAmount: '' });
    setIsGoalDialogOpen(false);
  };

  const handleAddFunds = async () => {
    if (!fundAmount || !user || !selectedGoal) return;
    const now = Timestamp.now();
    await addDoc(collection(db, "transactions"), {
      amount: parseFloat(fundAmount),
      label: `Versamento: ${selectedGoal.name}`,
      category: 'risparmio',
      date: now,
      type: 'saving',
      userId: user.uid,
      goalId: selectedGoal.id,
      creato_da: user.uid, autore_nome: getAuthorName(user),
      createdAt: now,
      updatedAt: now,
    });
    setFundAmount('');
    setIsFundDialogOpen(false);
  };

  const obiettiviItems = [
    ...goals,
    ...transactions.filter((t) => t.goalId),
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-700 pb-20">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-slate-900">Wishlist</h2>
          <p className="text-slate-500 text-[10px] font-bold uppercase tracking-widest mt-1">I tuoi traguardi futuri</p>
          <LastUpdatedBar items={obiettiviItems} />
        </div>
        <Button onClick={() => setIsGoalDialogOpen(true)} className="rounded-xl bg-slate-900">
          <Plus size={18} className="mr-2"/> Nuovo
        </Button>
      </div>

      <Dialog open={isGoalDialogOpen} onOpenChange={setIsGoalDialogOpen}>
        <DialogContent className="sm:max-w-[425px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle>Nuovo Traguardo</DialogTitle>
            <DialogDescription className="hidden">Crea un nuovo obiettivo di risparmio</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Cosa vuoi raggiungere? (es. MacBook, Maldive)</Label>
              <Input value={newGoal.name} onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })} className="bg-slate-50 border-none rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label>Importo Obiettivo (€)</Label>
              <Input type="number" step="0.01" value={newGoal.targetAmount} onChange={(e) => setNewGoal({ ...newGoal, targetAmount: e.target.value })} className="bg-slate-50 border-none rounded-xl" />
            </div>
            <Button onClick={handleCreateGoal} className="w-full bg-blue-600 rounded-xl mt-2">Salva Obiettivo</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isFundDialogOpen} onOpenChange={setIsFundDialogOpen}>
        <DialogContent className="sm:max-w-[425px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle>Fondi per {selectedGoal?.name}</DialogTitle>
            <DialogDescription className="hidden">Versa dei risparmi nell'obiettivo</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Importo da mettere da parte (€)</Label>
              <Input type="number" step="0.01" value={fundAmount} onChange={(e) => setFundAmount(e.target.value)} className="bg-slate-50 border-none rounded-xl" />
            </div>
            <Button onClick={handleAddFunds} className="w-full bg-emerald-600 rounded-xl mt-2 hover:bg-emerald-700">Conferma Versamento</Button>
          </div>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {goals.map((goal) => {
          const goalTransactions = transactions.filter((t) => t.goalId === goal.id && t.type === 'saving');
          const currentAmount = goalTransactions.reduce((acc, curr) => acc + curr.amount, 0);
          
          const progress = Math.min((currentAmount / goal.targetAmount) * 100, 100);
          const isCompleted = currentAmount >= goal.targetAmount;

          return (
            <Card key={goal.id} className={`border-none shadow-xl rounded-[2rem] relative overflow-hidden transition-all duration-500 ${isCompleted ? 'bg-emerald-50 border border-emerald-100' : 'bg-white'}`}>
              {isCompleted && (
                <div className="absolute -top-4 -right-4 p-4 opacity-10 rotate-12 pointer-events-none">
                  <Trophy size={120} className="text-emerald-500" />
                </div>
              )}
              <CardHeader className="pb-2 relative z-10">
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-3">
                    <div className={`p-3 rounded-2xl ${isCompleted ? 'bg-emerald-200 text-emerald-700 shadow-inner' : 'bg-slate-50 text-slate-400 shadow-sm'}`}>
                      {isCompleted ? <Trophy size={20} /> : <Target size={20} />}
                    </div>
                    <CardTitle className="text-lg font-black text-slate-900">{goal.name}</CardTitle>
                  </div>
                  <Badge className={`${isCompleted ? 'bg-emerald-500' : 'bg-slate-900'} text-white font-black text-[10px]`}>
                    {progress.toFixed(0)}%
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-6 relative z-10 pt-2">
                <div>
                  <div className="flex justify-between text-[11px] font-black uppercase tracking-widest mb-2">
                    <span className={isCompleted ? 'text-emerald-600' : 'text-blue-600'}>€ {currentAmount.toLocaleString('it-IT')}</span>
                    <span className="text-slate-400">Su € {goal.targetAmount.toLocaleString('it-IT')}</span>
                  </div>
                  <div className={`w-full h-3 rounded-full overflow-hidden ${isCompleted ? 'bg-emerald-200/50' : 'bg-slate-100'}`}>
                    <div 
                      className={`h-full transition-all duration-1000 ease-out ${isCompleted ? 'bg-emerald-500' : 'bg-blue-500'}`} 
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
                
                {!isCompleted ? (
                  <Button 
                    onClick={() => { setSelectedGoal(goal); setIsFundDialogOpen(true); }} 
                    className="w-full bg-slate-50 hover:bg-slate-100 text-slate-600 font-bold tracking-tight rounded-xl border border-slate-100 shadow-sm"
                    variant="ghost"
                  >
                    <PiggyBank size={16} className="mr-2 text-slate-400" /> Metti da parte
                  </Button>
                ) : (
                  <div className="p-3 bg-emerald-500 text-white rounded-xl text-center font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 shadow-lg shadow-emerald-200">
                    <Sparkles size={16} /> Obiettivo Raggiunto!
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
        {goals.length === 0 && <p className="text-slate-500 md:col-span-2 text-center py-10 font-medium">Non hai ancora impostato nessun obiettivo.</p>}
      </div>
    </div>
  );
}

