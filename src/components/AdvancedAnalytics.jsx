import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { 
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip, 
  LineChart, Line, XAxis, YAxis, CartesianGrid, 
  BarChart, Bar, AreaChart, Area, RadarChart, PolarGrid, PolarAngleAxis, Radar
} from 'recharts';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ArrowRightLeft, Heart, Zap, Target, LayoutDashboard } from "lucide-react";

const COLORS = ['#3b82f6', '#f97316', '#10b981', '#ef4444', '#8b5cf6', '#ec4899', '#6366f1', '#94a3b8'];

export default function AdvancedAnalytics({ transactions, settings }) {
  const [timeRange, setTimeRange] = useState('year');
  const [isComparing, setIsComparing] = useState(false);
  const [compareMonthA, setCompareMonthA] = useState(`${new Date().getMonth()}-${new Date().getFullYear()}`);
  const [compareMonthB, setCompareMonthB] = useState(`${new Date().getMonth() - 1}-${new Date().getFullYear()}`);

  const happinessCats = (settings?.happinessCategories || []).map(c => c.toLowerCase().trim());

  // --- 📅 LOGICA MESI DISPONIBILI ---
  const availableMonths = useMemo(() => {
    const months = transactions.map(t => {
      const d = t.date?.seconds ? new Date(t.date.seconds * 1000) : new Date(t.date);
      return { id: `${d.getMonth()}-${d.getFullYear()}`, label: d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }) };
    });
    return Array.from(new Set(months.map(m => m.id))).sort().map(id => months.find(m => m.id === id));
  }, [transactions]);

  // --- 🧮 GENERAZIONE DATI ---
  const getStats = (monthFilter) => {
    const filtered = transactions.filter(t => {
      const d = t.date?.seconds ? new Date(t.date.seconds * 1000) : new Date(t.date);
      const mId = `${d.getMonth()}-${d.getFullYear()}`;
      if (isComparing) return mId === monthFilter;
      if (timeRange === 'year') return d.getFullYear() === 2026;
      return mId === `${new Date().getMonth()}-${new Date().getFullYear()}`;
    });

    const expenses = filtered.filter(t => t.type === 'expense');
    const incomes = filtered.filter(t => t.type === 'income');

    // 1. Categorie & Frequenza
    const categories = expenses.reduce((acc, t) => {
      const found = acc.find(i => i.name === t.category);
      if (found) { found.value += t.amount; found.count += 1; }
      else acc.push({ name: t.category, value: t.amount, count: 1 });
      return acc;
    }, []).sort((a, b) => b.value - a.value);

    // 2. Radar Data (Lifestyle)
    const radarData = categories.map(c => ({ subject: c.name, A: c.value }));

    // 3. Intensità Settimanale
    const daysData = [
      { name: 'Lun', value: 0 }, { name: 'Mar', value: 0 }, { name: 'Mer', value: 0 },
      { name: 'Gio', value: 0 }, { name: 'Ven', value: 0 }, { name: 'Sab', value: 0 }, { name: 'Dom', value: 0 }
    ];
    expenses.forEach(t => {
      const day = new Date(t.date?.seconds * 1000 || t.date).getDay();
      const idx = day === 0 ? 6 : day - 1;
      daysData[idx].value += t.amount;
    });

    // 4. Burn Rate & Media
    const cumulative = [];
    let runningTotal = 0;
    const daysCount = 31; 
    for (let i = 1; i <= daysCount; i++) {
      const daySum = expenses.filter(t => new Date(t.date?.seconds * 1000 || t.date).getDate() === i).reduce((s, t) => s + t.amount, 0);
      runningTotal += daySum;
      cumulative.push({ day: i, total: runningTotal });
    }

    const totalOut = expenses.reduce((acc, t) => acc + t.amount, 0);
    const totalIn = incomes.reduce((acc, t) => acc + t.amount, 0);
    const dailyAvg = (totalOut / new Date().getDate()).toFixed(2);
    const happinessSum = expenses.filter(t => happinessCats.includes(t.category?.toLowerCase())).reduce((acc, t) => acc + t.amount, 0);

    return { categories, daysData, cumulative, totalOut, totalIn, happinessSum, dailyAvg, radarData };
  };

  const dataA = getStats(compareMonthA);
  const dataB = getStats(compareMonthB);

  return (
    <div className="w-full space-y-10 pb-20 px-2">
      
      {/* 🛠️ HEADER ORIGINALE RIPRISTINATO */}
      <header className="flex flex-col md:flex-row justify-between items-center gap-6 bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-100">
        <div className="flex flex-col items-center md:items-start">
          <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tighter">Analisi Avanzata</h2>
          <Badge variant="outline" className="mt-1 font-bold text-blue-600 border-blue-100 italic">Deep Intelligence</Badge>
        </div>

        <div className="flex items-center gap-3">
          <button 
            onClick={() => setIsComparing(!isComparing)}
            className={`flex items-center gap-2 px-6 py-2 rounded-xl text-xs font-black transition-all ${isComparing ? 'bg-blue-600 text-white shadow-lg' : 'bg-slate-100 text-slate-500'}`}
          >
            <ArrowRightLeft size={14} /> CONFRONTA MESI
          </button>
          
          {!isComparing && (
            <div className="flex bg-slate-100 p-1 rounded-xl">
              <button onClick={() => setTimeRange('month')} className={`px-4 py-1.5 rounded-lg text-[10px] font-black ${timeRange === 'month' ? 'bg-white shadow-sm' : ''}`}>MESE</button>
              <button onClick={() => setTimeRange('year')} className={`px-4 py-1.5 rounded-lg text-[10px] font-black ${timeRange === 'year' ? 'bg-white shadow-sm' : ''}`}>ANNO</button>
            </div>
          )}
        </div>
      </header>

      {isComparing && (
        <div className="flex justify-center gap-4 bg-blue-50/50 p-4 rounded-3xl border border-blue-100">
          <Select value={compareMonthA} onValueChange={setCompareMonthA}>
            <SelectTrigger className="w-48 bg-white border-none rounded-xl font-bold text-xs h-10 shadow-sm"><SelectValue /></SelectTrigger>
            <SelectContent>{availableMonths.map(m => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}</SelectContent>
          </Select>
          <div className="flex items-center text-blue-300 font-black">VS</div>
          <Select value={compareMonthB} onValueChange={setCompareMonthB}>
            <SelectTrigger className="w-48 bg-white border-none rounded-xl font-bold text-xs h-10 shadow-sm"><SelectValue /></SelectTrigger>
            <SelectContent>{availableMonths.map(m => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}

      {/* --- RIGA 1: RADAR LIFESTYLE (NEW) --- */}
      <ChartRow title="Profilo di Spesa" desc="Bilanciamento tra categorie principali" isComparing={isComparing}>
        <RenderRadar data={dataA.radarData} color="#8b5cf6" />
        {isComparing && <RenderRadar data={dataB.radarData} color="#3b82f6" />}
      </ChartRow>

      {/* --- RIGA 2: MEDIA GIORNALIERA (NEW) --- */}
      <div className={`grid ${isComparing ? 'grid-cols-2' : 'grid-cols-1 md:grid-cols-3'} gap-6`}>
          <SummaryCard title="Media Giornaliera" value={`€${dataA.dailyAvg}`} sub="Periodo A" icon={Zap} color="text-yellow-500" />
          {isComparing && <SummaryCard title="Media Giornaliera" value={`€${dataB.dailyAvg}`} sub="Periodo B" icon={Zap} color="text-blue-500" />}
          {!isComparing && <SummaryCard title="Miglior Categoria" value={dataA.categories[0]?.name || '-'} sub="Peso Maggiore" icon={Target} color="text-rose-500" />}
          {!isComparing && <SummaryCard title="Stabilità" value={dataA.totalIn > 0 ? "Alta" : "Bassa"} sub="Rimborsi Ricevuti" icon={LayoutDashboard} color="text-emerald-500" />}
      </div>

      {/* --- RIGA 3: BILANCIO NETTO --- */}
      <ChartRow title="Bilancio Netto" desc="Uscite vs Rimborsi" isComparing={isComparing}>
        <RenderNetBalance out={dataA.totalOut} inc={dataA.totalIn} color="#3b82f6" />
        {isComparing && <RenderNetBalance out={dataB.totalOut} inc={dataB.totalIn} color="#ef4444" />}
      </ChartRow>

      {/* --- RIGA 4: BURN RATE --- */}
      <ChartRow title="Burn Rate" desc="Traiettoria della spesa nel mese" isComparing={isComparing}>
        <RenderArea data={dataA.cumulative} color="#3b82f6" />
        {isComparing && <RenderArea data={dataB.cumulative} color="#ef4444" />}
      </ChartRow>

      {/* --- RIGA 5: CATEGORIE --- */}
      <ChartRow title="Categorie" desc="Ripartizione costi" isComparing={isComparing}>
        <RenderPie data={dataA.categories} />
        {isComparing && <RenderPie data={dataB.categories} />}
      </ChartRow>

      {/* --- RIGA 6: INTENSITÀ SETTIMANALE --- */}
      <ChartRow title="Intensità Settimanale" desc="In quale giorno spendi di più?" isComparing={isComparing}>
        <RenderBars data={dataA.daysData} color="#3b82f6" />
        {isComparing && <RenderBars data={dataB.daysData} color="#ef4444" />}
      </ChartRow>

    </div>
  );
}

// --- COMPONENTI INTERNI ---
function SummaryCard({ title, value, sub, icon: Icon, color }) {
    return (
        <Card className="border-none shadow-lg rounded-[2rem] bg-white p-6 flex items-center gap-4">
            <div className={`p-3 rounded-2xl bg-slate-50 ${color}`}><Icon size={24} /></div>
            <div>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">{title}</p>
                <p className="text-xl font-black text-slate-900 leading-none">{value}</p>
                <p className="text-[10px] text-slate-400 font-bold mt-1 uppercase">{sub}</p>
            </div>
        </Card>
    );
}

function ChartRow({ title, desc, children, isComparing }) {
  return (
    <Card className="w-full border-none shadow-xl rounded-[3rem] overflow-hidden bg-white">
      <CardHeader className="p-8 pb-4">
        <CardTitle className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">{title}</CardTitle>
        <p className="text-[10px] text-slate-500 font-bold uppercase mt-1 italic">{desc}</p>
      </CardHeader>
      <CardContent className={`min-h-[350px] p-6 grid ${isComparing ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'} gap-12`}>
        {children}
      </CardContent>
    </Card>
  );
}

function RenderRadar({ data, color }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <RadarChart cx="50%" cy="50%" outerRadius="80%" data={data}>
        <PolarGrid stroke="#f1f5f9" />
        <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fontWeight: 'bold', fill: '#94a3b8' }} />
        <Radar name="Spesa" dataKey="A" stroke={color} fill={color} fillOpacity={0.5} />
        <Tooltip contentStyle={{borderRadius: '15px', border: 'none'}} />
      </RadarChart>
    </ResponsiveContainer>
  );
}

function RenderNetBalance({ out, inc, color }) {
  const data = [{ name: 'Lordo', valore: out }, { name: 'Rimborsi', valore: inc }, { name: 'Netto', valore: out - inc }];
  return (
    <ResponsiveContainer width="100%" height={250}>
      <BarChart data={data}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize: 10, fontWeight: 'bold'}} />
        <Tooltip cursor={{fill: '#f8fafc'}} contentStyle={{borderRadius: '15px', border: 'none'}} />
        <Bar dataKey="valore" fill={color} radius={[10, 10, 10, 10]} barSize={40} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function RenderArea({ data, color }) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <AreaChart data={data}>
        <defs><linearGradient id={`grad-${color}`} x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={color} stopOpacity={0.2}/><stop offset="95%" stopColor={color} stopOpacity={0}/></linearGradient></defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
        <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{fontSize: 10}} />
        <Tooltip contentStyle={{borderRadius: '20px', border: 'none'}} />
        <Area type="monotone" dataKey="total" stroke={color} strokeWidth={4} fill={`url(#grad-${color})`} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function RenderPie({ data }) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <PieChart>
        <Pie data={data} innerRadius={60} outerRadius={90} paddingAngle={5} dataKey="value" stroke="none">
          {data.map((_, index) => <Cell key={index} fill={COLORS[index % COLORS.length]} cornerRadius={10} />)}
        </Pie>
        <Tooltip contentStyle={{ borderRadius: '20px', border: 'none' }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

function RenderBars({ data, color }) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <BarChart data={data}>
        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize: 10, fontWeight: 'bold'}} />
        <Tooltip cursor={{fill: '#f8fafc'}} contentStyle={{borderRadius: '15px', border: 'none'}} />
        <Bar dataKey="value" fill={color} radius={[10, 10, 10, 10]} barSize={30} />
      </BarChart>
    </ResponsiveContainer>
  );
}