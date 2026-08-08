import React, { useMemo } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  Trophy, Flame, Star, Palmtree, Target, PiggyBank, ShieldCheck, 
  Zap, Ghost, Coffee, Sparkles, Crown, Gem, Award, Skull, Dices, Moon, ShoppingBag
} from "lucide-react";

export default function Trofei({ transactions, settings }) {
  const budget = settings?.monthlyBudget || 400;

  const achievements = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const monthTransactions = transactions.filter(t => {
      const d = t.date?.seconds ? new Date(t.date.seconds * 1000) : new Date(t.date);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    });

    const expenses = monthTransactions.filter(t => t.type === 'expense');
    const savings = transactions.filter(t => t.type === 'saving');
    const vacations = transactions.filter(t => t.vacationId);
    const goals = transactions.filter(t => t.goalId);

    const totalSpent = expenses.reduce((acc, curr) => acc + curr.amount, 0);
    const totalTransactionsCount = transactions.length;

    // Controlli per Easter Egg e cifre particolari
    const hasLuckyNumber = transactions.some(t => t.amount.toString().includes('69') || t.amount === 777 || t.amount === 42);
    const hasMidnightShopping = transactions.some(t => {
      const d = t.date?.seconds ? new Date(t.date.seconds * 1000) : new Date(t.date);
      return d.getHours() >= 1 && d.getHours() <= 4 && t.category === 'shopping';
    });
    const hasCaffeineAddiction = expenses.filter(t => t.label.toLowerCase().includes('caffè') || t.label.toLowerCase().includes('bar')).length >= 10;
    const hasBigSpenderSingle = expenses.some(t => t.amount >= 200);
    const hasRepeatingDigits = transactions.some(t => {
      const str = t.amount.toString().replace('.', '');
      return /^([0-9])\1+$/.test(str) && str.length >= 2;
    });

    const daysInMonthSoFar = now.getDate();
    const daysWithExpenses = new Set(expenses.map(t => {
      const d = t.date?.seconds ? new Date(t.date.seconds * 1000) : new Date(t.date);
      return d.getDate();
    })).size;
    const noSpendDays = Math.max(0, daysInMonthSoFar - daysWithExpenses);

    return [
      // --- BRONZO (Base & Inizi) ---
      {
        id: 'b_first',
        tier: 'bronze',
        title: 'Primo Movimento',
        desc: 'Registra la tua prima transazione in assoluto.',
        icon: Zap,
        unlocked: totalTransactionsCount >= 1
      },
      {
        id: 'b_saver',
        tier: 'bronze',
        title: 'Prime Monetine',
        desc: 'Effettua il tuo primo versamento di risparmio.',
        icon: PiggyBank,
        unlocked: savings.length >= 1
      },
      {
        id: 'b_travel',
        tier: 'bronze',
        title: 'Turista per Caso',
        desc: 'Registra la prima spesa collegata a una vacanza.',
        icon: Palmtree,
        unlocked: vacations.length >= 1
      },
      {
        id: 'b_10_trans',
        tier: 'bronze',
        title: 'Primi Passi',
        desc: 'Colleziona almeno 10 transazioni storiche.',
        icon: Award,
        unlocked: totalTransactionsCount >= 10
      },

      // --- ARGENTO (Abitudini & Costanza) ---
      {
        id: 's_50_trans',
        tier: 'silver',
        title: 'Cronista Finanziario',
        desc: 'Raggiungi quota 50 transazioni registrate.',
        icon: Star,
        unlocked: totalTransactionsCount >= 50
      },
      {
        id: 's_zen',
        tier: 'silver',
        title: 'Monaco Zen',
        desc: 'Ottieni almeno 3 "No Spend Days" nel mese corrente.',
        icon: ShieldCheck,
        unlocked: noSpendDays >= 3
      },
      {
        id: 's_goal',
        tier: 'silver',
        title: 'Sognatore',
        desc: 'Crea e finanzia attivamente un tuo obiettivo di spesa.',
        icon: Target,
        unlocked: goals.length >= 1
      },
      {
        id: 's_coffee',
        tier: 'silver',
        title: 'Dipendente da Caffeina',
        desc: 'Registra almeno 10 voci tra caffè, bar o colazioni.',
        icon: Coffee,
        unlocked: hasCaffeineAddiction
      },

      // --- ORO (Traguardi Importanti) ---
      {
        id: 'g_100_trans',
        tier: 'gold',
        title: 'Veterano dei Conti',
        desc: 'Colleziona ben 100 transazioni nel tuo database.',
        icon: Trophy,
        unlocked: totalTransactionsCount >= 100
      },
      {
        id: 'g_budget',
        tier: 'gold',
        title: 'Sotto Controllo',
        desc: 'Chiudi il mese rimanendo rigorosamente sotto il budget.',
        icon: Flame,
        unlocked: totalSpent < budget && totalSpent > 0
      },
      {
        id: 'g_big_spender',
        tier: 'gold',
        title: 'Colpo Grosso',
        desc: 'Registra una singola spesa superiore o uguale a 200€.',
        icon: ShoppingBag,
        unlocked: hasBigSpenderSingle
      },
      {
        id: 'g_serial_saver',
        tier: 'gold',
        title: 'Risparmiatore Seriale',
        desc: 'Effettua almeno 5 versamenti nei tuoi obiettivi.',
        icon: Sparkles,
        unlocked: savings.length >= 5
      },

      // --- DIAMANTE (Elite & Impossibili) ---
      {
        id: 'd_master',
        tier: 'diamond',
        title: 'Magnate di Wall Street',
        desc: 'Supera quota 250 transazioni totali registrate.',
        icon: Crown,
        unlocked: totalTransactionsCount >= 250
      },
      {
        id: 'd_rich',
        tier: 'diamond',
        title: 'Tesoriere Supremo',
        desc: 'Accumula 20 versamenti di risparmio o nei tuoi obiettivi.',
        icon: Gem,
        unlocked: savings.length >= 20
      },

      // --- EASTER EGG & SEGRETI ---
      {
        id: 'ee_matrix',
        tier: 'secret',
        title: 'Glitch nel Matrix',
        desc: 'Inserisci un importo composto da cifre tutte uguali (es. 55, 333€).',
        icon: Dices,
        unlocked: hasRepeatingDigits
      },
      {
        id: 'ee_night',
        tier: 'secret',
        title: 'Shopping Notturno',
        desc: 'Registra una spesa di categoria "shopping" in piena notte (tra l\'1:00 e le 4:00).',
        icon: Moon,
        unlocked: hasMidnightShopping
      },
      {
        id: 'ee_lucky',
        tier: 'secret',
        title: 'Numero della Fortuna',
        desc: 'Inserisci un importo magico (es. 42, 777€ o cifre con la combinazione 69).',
        icon: Ghost,
        unlocked: hasLuckyNumber
      },
      {
        id: 'ee_broke',
        tier: 'secret',
        title: 'Bancarotta Virtuale',
        desc: 'Registra una transazione di spesa superiore a 1.000€ in un sol colpo.',
        icon: Skull,
        unlocked: expenses.some(t => t.amount >= 1000)
      }
    ];
  }, [transactions, settings, budget]);

  const unlockedCount = achievements.filter(a => a.unlocked).length;

  const getTierBadge = (tier) => {
    switch(tier) {
      case 'bronze': return <Badge className="bg-amber-700 text-white font-black text-[9px]">BRONZO</Badge>;
      case 'silver': return <Badge className="bg-slate-400 text-slate-900 font-black text-[9px]">ARGENTO</Badge>;
      case 'gold': return <Badge className="bg-yellow-500 text-slate-900 font-black text-[9px]">ORO</Badge>;
      case 'diamond': return <Badge className="bg-cyan-500 text-slate-900 font-black text-[9px]">DIAMANTE</Badge>;
      case 'secret': return <Badge className="bg-purple-600 text-white font-black text-[9px]">EASTER EGG</Badge>;
      default: return null;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-700 pb-20 px-2">
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-100">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-slate-900">Sala Trofei & Segreti</h2>
          <p className="text-slate-500 text-[10px] font-bold uppercase tracking-widest mt-1">Sblocca gradi e scopri gli Easter Egg nascosti</p>
        </div>
        <div className="bg-slate-900 text-white px-5 py-3 rounded-2xl flex items-center gap-3 shadow-lg shadow-slate-200">
          <Trophy size={20} className="text-yellow-400" />
          <span className="font-black text-lg">{unlockedCount} / {achievements.length} Sbloccati</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {achievements.map(ach => {
          const Icon = ach.icon;
          return (
            <Card key={ach.id} className={`border-none shadow-xl rounded-[2rem] transition-all duration-300 flex flex-col justify-between ${ach.unlocked ? 'bg-white hover:scale-[1.02] shadow-slate-100' : 'bg-slate-50 opacity-60 grayscale'}`}>
              <CardContent className="p-6 space-y-4">
                <div className="flex justify-between items-start">
                  <div className={`p-4 rounded-2xl ${ach.unlocked ? 'bg-slate-900 text-white shadow-md' : 'bg-slate-200 text-slate-400'}`}>
                    <Icon size={28} strokeWidth={2.5} />
                  </div>
                  {getTierBadge(ach.tier)}
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">{ach.title}</h3>
                  <p className="text-xs font-medium text-slate-500 mt-1 leading-relaxed">{ach.desc}</p>
                </div>
              </CardContent>
              <div className="px-6 pb-6 pt-0">
                {ach.unlocked ? (
                  <span className="text-[9px] font-black uppercase text-emerald-500 tracking-widest flex items-center gap-1">
                    ✨ Traguardo Sbloccato
                  </span>
                ) : (
                  <span className="text-[9px] font-black uppercase text-slate-400 tracking-widest">
                    🔒 Bloccato
                  </span>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}   