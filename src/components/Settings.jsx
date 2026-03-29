import React, { useState, useEffect } from 'react';
import { db } from '../firebase/config';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Save, Heart, Target, Star, Trash2 } from "lucide-react";

// Lista categorie coerente con AddTransaction
const AVAILABLE_CATEGORIES = [
  { id: 'casa', label: 'Casa' },
  { id: 'cibo', label: 'Alimentazione' },
  { id: 'trasporti', label: 'Trasporti' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'svago', label: 'Svago' },
  { id: 'salute', label: 'Salute' },
  { id: 'altro', label: 'Altro' },
];

export default function Settings({ userId }) {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);



  useEffect(() => {
    if (!userId) return;
    const fetchSettings = async () => {
      const docRef = doc(db, "settings", userId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        setSettings(docSnap.data());
      } else {
        // Default se il documento non esiste
        setSettings({
          monthlyBudget: 400,
          happinessCategories: ['shopping', 'svago'],
          votoSoglie: { S: 0, A: 0.8, B: 1.2 }
        });
      }
      setLoading(false);
    };
    fetchSettings();
  }, [userId]);

  const saveSettings = async () => {
    try {
      await setDoc(doc(db, "settings", userId), settings);
      toast.success("Impostazioni salvate!", {
        description: "La Dashboard riflette ora le tue nuove soglie.",
      });
    } catch (e) {
      toast.error("Errore nel salvataggio");
    }
  };

  const toggleCategory = (catId) => {
    const current = settings.happinessCategories;
    if (current.includes(catId)) {
      setSettings({ ...settings, happinessCategories: current.filter(c => c !== catId) });
    } else {
      setSettings({ ...settings, happinessCategories: [...current, catId] });
    }
  };

  if (loading) return <div className="p-10 text-center font-bold">Caricamento...</div>;

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      <header className="flex justify-between items-end">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Impostazioni</h2>
          <p className="text-slate-500 text-sm font-medium">Configura il motore della tua Dashboard</p>
        </div>
        <Button onClick={saveSettings} className="rounded-2xl bg-slate-900 px-6 font-bold h-12">
          <Save className="mr-2" size={18} /> Salva
        </Button>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* BUDGET */}
        <Card className="border-none shadow-xl rounded-[2.5rem]">
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl"><Target size={20} /></div>
            <CardTitle className="text-lg">Budget Mensile</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase text-slate-400">Limite di spesa (€)</Label>
              <Input 
                type="number" 
                value={settings.monthlyBudget} 
                onChange={(e) => setSettings({...settings, monthlyBudget: parseFloat(e.target.value)})}
                className="rounded-2xl border-slate-100 h-14 text-xl font-black"
              />
            </div>
          </CardContent>
        </Card>

        {/* CATEGORIE FELICITÀ */}
        <Card className="border-none shadow-xl rounded-[2.5rem]">
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <div className="p-2 bg-pink-50 text-pink-600 rounded-xl"><Heart size={20} /></div>
            <CardTitle className="text-lg">Widget Felicità</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Label className="text-[10px] font-black uppercase text-slate-400">Categorie considerate "Svago"</Label>
            <div className="flex flex-wrap gap-2 mb-4">
              {settings.happinessCategories.map(cat => (
                <Badge key={cat} className="bg-pink-100 text-pink-700 hover:bg-pink-200 border-none px-3 py-1 rounded-lg">
                  {cat} <Trash2 size={12} className="ml-2 cursor-pointer" onClick={() => toggleCategory(cat)} />
                </Badge>
              ))}
            </div>
            <Select onValueChange={(val) => toggleCategory(val)}>
              <SelectTrigger className="rounded-2xl h-12 border-slate-100">
                <SelectValue placeholder="Aggiungi categoria..." />
              </SelectTrigger>
              <SelectContent>
                {AVAILABLE_CATEGORIES.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        {/* SOGLIE VOTI */}
        <Card className="border-none shadow-xl rounded-[2.5rem] md:col-span-2">
          <CardHeader className="flex flex-row items-center gap-3">
            <div className="p-2 bg-yellow-50 text-yellow-600 rounded-xl"><Star size={20} /></div>
            <CardTitle className="text-lg font-bold">Configurazione Voti Giornalieri</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-slate-500 mb-6 font-medium italic">
              Definisci quanto devi spendere rispetto alla media giornaliera per ottenere ogni voto.
              (Media ideale = Budget / 30 giorni)
            </p>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              <SogliaInput 
                label="Voto S (In attivo)" 
                desc="Prendi S se spendi meno di:" 
                val={settings.votoSoglie.S}
                unit="€"
                onChange={(v) => setSettings({...settings, votoSoglie: {...settings.votoSoglie, S: v}})}
              />
              <SogliaInput 
                label="Voto A (Ottimo)" 
                desc="Moltiplicatore media (es 0.8):" 
                val={settings.votoSoglie.A}
                unit="x"
                onChange={(v) => setSettings({...settings, votoSoglie: {...settings.votoSoglie, A: v}})}
              />
              <SogliaInput 
                label="Voto B (Buono)" 
                desc="Moltiplicatore media (es 1.2):" 
                val={settings.votoSoglie.B}
                unit="x"
                onChange={(v) => setSettings({...settings, votoSoglie: {...settings.votoSoglie, B: v}})}
              />
              <SogliaInput 
                label="Voto C (Allarme)" 
                desc="Limite critico (es. 1.5):" 
                val={settings.votoSoglie.C || 1.5}
                unit="x"
                onChange={(v) => setSettings({...settings, votoSoglie: {...settings.votoSoglie, C: v}})}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function SogliaInput({ label, desc, val, unit, onChange }) {
  return (
    <div className="space-y-3 p-4 bg-slate-50 rounded-3xl border border-slate-100">
      <Label className="text-xs font-black uppercase text-slate-900">{label}</Label>
      <p className="text-[10px] text-slate-500 font-bold leading-tight">{desc}</p>
      <div className="relative">
        <Input 
          type="number" step="0.1"
          value={val} 
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="rounded-xl border-none font-bold pr-8"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">{unit}</span>
      </div>
    </div>
  );
}