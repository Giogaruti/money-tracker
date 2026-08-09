import React, { useState, useEffect } from 'react';
import { db } from '../firebase/config';
import { collection, addDoc, Timestamp, updateDoc, doc } from 'firebase/firestore';
import { 
  Utensils, Home, Car, ShoppingBag, Heart, 
  Gift, RefreshCcw, Coffee, Ticket, HelpCircle, Banknote
} from 'lucide-react';
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAuth } from 'firebase/auth';

const categoriesData = {
  expense: [
    { id: 'casa', label: 'Casa', icon: Home, color: 'text-blue-500' },
    { id: 'cibo', label: 'Cibo/Bar', icon: Coffee, color: 'text-orange-500' },
    { id: 'trasporti', label: 'Trasporti', icon: Car, color: 'text-gray-400' },
    { id: 'shopping', label: 'Shopping', icon: ShoppingBag, color: 'text-pink-500' },
    { id: 'svago', label: 'Svago', icon: Ticket, color: 'text-purple-500' },
    { id: 'salute', label: 'Salute', icon: Heart, color: 'text-red-500' },
    { id: 'altro', label: 'Altro', icon: HelpCircle, color: 'text-amber-500' },
  ],
  income: [
    { id: 'stipendio', label: 'Stipendio', icon: Banknote, color: 'text-orange-500' },
    { id: 'rimborso', label: 'Rimborso', icon: RefreshCcw, color: 'text-blue-500' },
    { id: 'regalo', label: 'Regalo', icon: Gift, color: 'text-emerald-500' },
    { id: 'altro', label: 'Altro', icon: HelpCircle, color: 'text-amber-500' },
  ]
};

export default function AddTransaction({ onComplete, vacationId, editData })  {
  const [type, setType] = useState('expense');
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('');
  const [cat, setCat] = useState('cibo');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [loading, setLoading] = useState(false);
  const auth = getAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    const user = auth.currentUser; // <--- RECUPERA UTENTE LOGGATO

    if (!amount || !label || !user) {
      if (!user) console.error("Devi essere loggato per aggiungere dati.");
      return;
    }

    setLoading(true);
    try {
      const selectedDate = new Date(date);
      const oraCorrente = new Date();
      selectedDate.setHours(oraCorrente.getHours(), oraCorrente.getMinutes());

      const transactionData = {
        amount: parseFloat(amount),
        label: label,
        category: cat,
        date: Timestamp.fromDate(selectedDate),
        type: type,
        userId: user.uid
      };

      // Se il componente riceve l'ID di una vacanza, lo aggiunge al salvataggio
      if (vacationId) {
        transactionData.vacationId = vacationId;
      }

      if (editData) {
      // Se c'è editData, aggiorna il documento esistente
      await updateDoc(doc(db, "transactions", editData.id), transactionData);
    } else {
      // Altrimenti crea un nuovo documento
      if (vacationId) transactionData.vacationId = vacationId;
      await addDoc(collection(db, "transactions"), transactionData);
    }

      if (onComplete) onComplete();
      
      // Reset campi dopo successo
      setAmount('');
      setLabel('');
    } catch (error) {
      console.error("Errore durante il salvataggio:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (editData) {
      setType(editData.type || 'expense');
      setAmount(editData.amount || '');
      setLabel(editData.label || '');
      setCat(editData.category || 'cibo');

      if (editData.date) {
        const d = editData.date.seconds ? new Date(editData.date.seconds * 1000) : new Date(editData.date);
        setDate(d.toISOString().split('T')[0]);
      }
    }
  }, [editData]);

  return (
    <Card className="border-none shadow-none bg-transparent w-full">
      <CardContent className="p-0 space-y-4 w-full">
        
        {/* 🔄 SWITCH TIPO */}
        <div className="flex bg-slate-100 p-1 rounded-xl w-full">
          {['expense', 'income'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => { setType(t); setCat(t === 'expense' ? 'cibo' : 'rimborso'); }}
              className={`flex-1 py-2 text-[10px] font-black rounded-lg transition-all ${
                type === t ? 'bg-white shadow-sm text-slate-900' : 'text-slate-400'
              }`}
            >
              {t === 'expense' ? 'USCITA' : 'ENTRATA'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 w-full">
          {/* GRID DATA E IMPORTO */}
          <div className="flex gap-3 w-full">
            <div className="w-1/2">
              <Label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Data</Label>
              <Input 
                type="date" 
                className="bg-slate-50 border-none h-10 text-xs font-bold rounded-xl w-full"
                value={date} 
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="w-1/2">
              <Label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Importo</Label>
              <div className="relative w-full">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 font-black text-slate-300 text-xs">€</span>
                <Input 
                  type="number" step="0.01" placeholder="0.00" 
                  className="pl-7 text-sm font-black bg-slate-50 border-none h-10 rounded-xl w-full"
                  value={amount} onChange={(e) => setAmount(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* DESCRIZIONE */}
          <div className="w-full">
            <Label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Descrizione</Label>
            <Input 
              placeholder="Causale" 
              className="bg-slate-50 border-none h-10 font-bold rounded-xl text-xs w-full"
              value={label} onChange={(e) => setLabel(e.target.value)}
            />
          </div>

          {/* CATEGORIE: GRID A 4 COLONNE (DUE RIGHE) */}
          <div className="w-full">
            <Label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Categoria</Label>
            <div className="grid grid-cols-4 gap-2">
              {categoriesData[type].map((item) => (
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

          {/* BOTTONE CONFERMA */}
          <button 
            type="submit" 
            disabled={loading} 
            className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-[10px] tracking-widest shadow-lg mt-1 transition-all active:scale-95 disabled:opacity-50"
          >
            {loading ? "ELABORAZIONE..." : "CONFERMA MOVIMENTO"}
          </button>
        </form>
      </CardContent>
    </Card>
  );
}