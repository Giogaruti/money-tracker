import React, { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  BarChart, Bar, AreaChart, Area, RadarChart,
  PolarGrid, PolarAngleAxis, Radar, ScatterChart, Scatter, ZAxis
} from "recharts";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ArrowRightLeft, Heart, Zap, Target, LayoutDashboard } from "lucide-react";
import { getAuth } from 'firebase/auth';

const COLORS = ["#3b82f6", "#f97316", "#10b981", "#ef4444", "#8b5cf6", "#ec4899", "#6366f1", "#94a3b8"];

export default function AdvancedAnalytics({ transactions, settings }) {

  const auth = getAuth();
  const user = auth.currentUser;

  const [timeRange, setTimeRange] = useState("year");
  const [isComparing, setIsComparing] = useState(false);
  const [compareMonthA, setCompareMonthA] = useState(`${new Date().getMonth()}-${new Date().getFullYear()}`);
  const [compareMonthB, setCompareMonthB] = useState(`${new Date().getMonth() - 1}-${new Date().getFullYear()}`);

  const happinessCats = (settings?.happinessCategories || []).map((c) => c.toLowerCase().trim());

  const availableMonths = useMemo(() => {
    const months = transactions
    .filter(t => t.userId === user?.uid)
    .map((t) => {
      const d = t.date?.seconds ? new Date(t.date.seconds * 1000) : new Date(t.date);
      return {
        id: `${d.getMonth()}-${d.getFullYear()}`,
        label: d.toLocaleDateString("it-IT", { month: "long", year: "numeric" }),
      };
    });
    return Array.from(new Set(months.map((m) => m.id))).sort().map((id) => months.find((m) => m.id === id));
  }, [transactions]);

  const getStats = (monthFilter) => {
    const filtered = transactions.filter((t) => {
      if (t.userId !== user?.uid) return false;
      const d = t.date?.seconds ? new Date(t.date.seconds * 1000) : new Date(t.date);
      const mId = `${d.getMonth()}-${d.getFullYear()}`;
      if (isComparing) return mId === monthFilter;
      if (timeRange === "year") return d.getFullYear() === 2026;
      return mId === `${new Date().getMonth()}-${new Date().getFullYear()}`;
    });

    const expenses = filtered.filter((t) => t.type === "expense");

    const categories = expenses.reduce((acc, t) => {
      const found = acc.find((i) => i.name === t.category);
      if (found) {
        found.value += t.amount;
        found.count += 1;
      } else acc.push({ name: t.category, value: t.amount, count: 1 });
      return acc;
    }, []).sort((a, b) => b.value - a.value);

    const radarData = categories.map((c) => ({ subject: c.name, A: c.value }));

    const daysData = [
      { name: "Lun", valore: 0 }, { name: "Mar", valore: 0 }, { name: "Mer", valore: 0 },
      { name: "Gio", valore: 0 }, { name: "Ven", valore: 0 }, { name: "Sab", valore: 0 }, { name: "Dom", valore: 0 },
    ];
    
    // Calcolo weekend vs settimana per RenderBars
    const weekData = [{ name: 'Lunedì-Venerdì', valore: 0 }, { name: 'Weekend', valore: 0 }];

    expenses.forEach((t) => {
      const day = new Date(t.date?.seconds * 1000 || t.date).getDay();
      const idx = day === 0 ? 6 : day - 1;
      daysData[idx].valore += t.amount;
      
      if (day === 0 || day === 6) weekData[1].valore += t.amount;
      else weekData[0].valore += t.amount;
    });

    const burnRate = [];
    let runningTotal = 0;
    for (let i = 1; i <= 31; i++) {
      const daySum = expenses
        .filter((t) => new Date(t.date?.seconds * 1000 || t.date).getDate() === i)
        .reduce((s, t) => s + t.amount, 0);
      runningTotal += daySum;
      burnRate.push({ day: i, spesa: runningTotal });
    }

    // Top Labels
    const labelMap = expenses.reduce((acc, t) => {
      acc[t.label] = (acc[t.label] || 0) + t.amount;
      return acc;
    }, {});
    const topLabels = Object.entries(labelMap)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value).slice(0, 5);

    // Happiness Data
    const happySum = expenses.filter((t) => happinessCats.includes(t.category?.toLowerCase())).reduce((acc, t) => acc + t.amount, 0);
    const totalOut = expenses.reduce((acc, t) => acc + t.amount, 0);
    const happinessData = [
      { name: 'Benessere', value: happySum },
      { name: 'Necessità', value: Math.max(0, totalOut - happySum) }
    ];

    // Scatter Data
    const scatterData = categories.map(c => ({
      category: c.name,
      importo: c.value,
      frequenza: c.count
    }));

    const heatmapData = [];
const now = new Date();
const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

for (let i = 1; i <= daysInMonth; i++) {
  const daySum = expenses
    .filter(t => new Date(t.date?.seconds * 1000 || t.date).getDate() === i)
    .reduce((s, t) => s + t.amount, 0);
  heatmapData.push({ day: i, amount: daySum });
}

const currentDay = now.getDate();
// Calcolo media attuale (solo sui giorni passati)
const totalSpentSoFar = expenses.reduce((acc, t) => acc + t.amount, 0);
const avgDaily = totalSpentSoFar / currentDay;
const projectionFinal = avgDaily * daysInMonth;

const projectionData = [];
let runningTotal2 = 0;

for (let i = 1; i <= daysInMonth; i++) {
  const daySum = expenses
    .filter(t => new Date(t.date?.seconds * 1000 || t.date).getDate() === i)
    .reduce((s, t) => s + t.amount, 0);
  
  runningTotal += daySum;

  if (i <= currentDay) {
    // Dati reali fino ad oggi
    projectionData.push({ 
      day: i, 
      reale: runningTotal2, 
      proiezione: runningTotal2
    });
  } else {
    // Dati proiettati per il futuro
    projectionData.push({ 
      day: i, 
      proiezione: runningTotal2 + (avgDaily * (i - currentDay)) 
    });
  }
}

    return { categories, daysData, weekData, burnRate, topLabels, happinessData, scatterData, radarData, heatmapData, projectionData, projectionFinal, avgDaily };
  };

  const dataA = getStats(compareMonthA);
  const dataB = getStats(compareMonthB);

  return (
    <div className="w-full space-y-10 pb-20 px-2">
      <header className="flex flex-col md:flex-row justify-between items-center gap-6 bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-100">
        <div className="flex flex-col items-center md:items-start text-center md:text-left">
          <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tighter">Analisi Avanzata</h2>
          <Badge variant="outline" className="mt-1 font-bold text-blue-600 border-blue-100 italic">Deep Intelligence</Badge>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsComparing(!isComparing)}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-2xl text-[10px] font-black transition-all ${isComparing ? "bg-blue-600 text-white shadow-lg" : "bg-slate-100 text-slate-500"}`}
          >
            <ArrowRightLeft size={14} /> CONFRONTA MESI
          </button>
          {!isComparing && (
            <div className="flex bg-slate-100 p-1 rounded-xl">
              <button onClick={() => setTimeRange("month")} className={`px-4 py-1.5 rounded-lg text-[10px] font-black ${timeRange === "month" ? "bg-white shadow-sm" : ""}`}>MESE</button>
              <button onClick={() => setTimeRange("year")} className={`px-4 py-1.5 rounded-lg text-[10px] font-black ${timeRange === "year" ? "bg-white shadow-sm" : ""}`}>ANNO</button>
            </div>
          )}
        </div>
      </header>

      {isComparing && (
        <div className="flex justify-center gap-4 bg-blue-50/50 p-4 rounded-3xl border border-blue-100">
          <Select value={compareMonthA} onValueChange={setCompareMonthA}>
            <SelectTrigger className="w-48 bg-white border-none rounded-xl font-bold text-xs h-10 shadow-sm"><SelectValue /></SelectTrigger>
            <SelectContent>{availableMonths.map((m) => (<SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>))}</SelectContent>
          </Select>
          <div className="flex items-center text-blue-300 font-black">VS</div>
          <Select value={compareMonthB} onValueChange={setCompareMonthB}>
            <SelectTrigger className="w-48 bg-white border-none rounded-xl font-bold text-xs h-10 shadow-sm"><SelectValue /></SelectTrigger>
            <SelectContent>{availableMonths.map((m) => (<SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>))}</SelectContent>
          </Select>
        </div>
      )}

      {/* --- GRIGLIA GRAFICI --- */}
      <ChartRow title="Cumulative Burn Rate" desc="Traiettoria della spesa nel corso del mese" isComparing={isComparing}>
        <RenderArea data={dataA.burnRate} color="#3b82f6" label="Periodo A" />
        {isComparing && <RenderArea data={dataB.burnRate} color="#ef4444" label="Periodo B" />}
      </ChartRow>

      <ChartRow title="Top 5 Money Eaters" desc="Le label più costose del periodo" isComparing={isComparing}>
        <RenderHorizontal data={dataA.topLabels} color="#f97316" />
        {isComparing && <RenderHorizontal data={dataB.topLabels} color="#3b82f6" />}
      </ChartRow>

      <ChartRow title="Indice Benessere" desc="Passioni vs Necessità" isComparing={isComparing}>
        <RenderPie data={dataA.happinessData} />
        {isComparing && <RenderPie data={dataB.happinessData} />}
      </ChartRow>

      <ChartRow title="Weekend vs Settimana" desc="Confronto abitudini lavorative vs tempo libero" isComparing={isComparing}>
        <RenderBars data={dataA.weekData} color="#8b5cf6" />
        {isComparing && <RenderBars data={dataB.weekData} color="#3b82f6" />}
      </ChartRow>

      <ChartRow title="Stile di Vita" desc="Bilanciamento tra le aree di spesa" isComparing={isComparing}>
        <RenderRadar data={dataA.radarData} color="#10b981" />
        {isComparing && <RenderRadar data={dataB.radarData} color="#3b82f6" />}
      </ChartRow>

      <ChartRow title="Frequenza vs Peso" desc="X: Numero acquisti | Y: Totale speso" isComparing={isComparing}>
        <RenderScatter data={dataA.scatterData} color="#3b82f6" />
        {isComparing && <RenderScatter data={dataB.scatterData} color="#ef4444" />}
      </ChartRow>

      <ChartRow 
  title="Heatmap del Mese" 
  desc="Visualizzazione 'GitHub Style' delle tue abitudini quotidiane" 
  isComparing={isComparing}
>
  <RenderHeatmap data={dataA.heatmapData} />
  {isComparing && <RenderHeatmap data={dataB.heatmapData} />}
</ChartRow>

<ChartRow 
  title="Proiezione Fine Mese" 
  desc="Previsione basata sulle tue abitudini attuali" 
  isComparing={isComparing}
>
  <RenderProjection 
    data={dataA.projectionData} 
    finalValue={dataA.projectionFinal} 
  />
  {isComparing && (
    <RenderProjection 
      data={dataB.projectionData} 
      finalValue={dataB.projectionFinal} 
    />
  )}
</ChartRow>
    </div>

  );
}

// --- HELPERS E COMPONENTI DI RENDERING (FUORI DAL COMPONENTE PRINCIPALE) ---

function ChartRow({ title, desc, children, isComparing }) {
  return (
    <Card className="w-full border-none shadow-xl rounded-[3rem] overflow-hidden bg-white border border-slate-50">
      <CardHeader className="bg-slate-50/30 pb-4">
        <CardTitle className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">{title}</CardTitle>
        <p className="text-[10px] text-slate-500 font-bold uppercase mt-1 italic">{desc}</p>
      </CardHeader>
      <CardContent className={`min-h-[350px] p-6 grid ${isComparing ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'} gap-12`}>
        {children}
      </CardContent>
    </Card>
  );
}

function RenderArea({ data, color, label }) {
  return (
    <div className="h-full w-full relative">
      {label && <p className="text-[9px] font-black text-slate-300 uppercase mb-2">{label}</p>}
      <ResponsiveContainer width="100%" height={250}>
        <AreaChart data={data}>
          <defs>
            <linearGradient id={`color-${color}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.2} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
          <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
          <YAxis hide />
          <Tooltip contentStyle={{ borderRadius: "15px", border: "none" }} />
          <Area type="monotone" dataKey="spesa" stroke={color} strokeWidth={3} fill={`url(#color-${color})`} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function RenderHorizontal({ data, color }) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <BarChart data={data} layout="vertical" margin={{ left: 30 }}>
        <XAxis type="number" hide />
        <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: "bold" }} width={90} />
        <Tooltip contentStyle={{ borderRadius: "15px", border: "none" }} />
        <Bar dataKey="value" fill={color} radius={[0, 10, 10, 0]} barSize={20} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function RenderPie({ data }) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <PieChart>
        <Pie data={data} innerRadius={60} outerRadius={90} paddingAngle={5} dataKey="value" stroke="none">
          <Cell fill="#ec4899" cornerRadius={10} />
          <Cell fill="#f1f5f9" cornerRadius={10} />
        </Pie>
        <Tooltip contentStyle={{ borderRadius: "20px", border: "none" }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

function RenderBars({ data, color }) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <BarChart data={data}>
        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: "bold" }} />
        <Tooltip cursor={{ fill: "#f8fafc" }} contentStyle={{ borderRadius: "15px", border: "none" }} />
        <Bar dataKey="valore" fill={color} radius={[10, 10, 10, 10]} barSize={50} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function RenderRadar({ data, color }) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <RadarChart cx="50%" cy="50%" outerRadius="80%" data={data}>
        <PolarGrid stroke="#f1f5f9" />
        <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fontWeight: "bold", fill: "#94a3b8" }} />
        <Radar name="Spesa" dataKey="A" stroke={color} fill={color} fillOpacity={0.5} />
        <Tooltip contentStyle={{ borderRadius: "15px", border: "none" }} />
      </RadarChart>
    </ResponsiveContainer>
  );
}

function RenderScatter({ data }) {
  // Calcoliamo il valore massimo per gestire la dimensione delle bolle
  const maxAmount = Math.max(...data.map(d => d.importo), 1);

  return (
    <div className="h-full w-full">
      <div className="flex justify-between mb-4">
        <Badge variant="secondary" className="text-[9px] font-bold uppercase bg-slate-100">Asse X: Quante volte compri</Badge>
        <Badge variant="secondary" className="text-[9px] font-bold uppercase bg-slate-100">Asse Y: Quanto spendi (€)</Badge>
      </div>
      
      <ResponsiveContainer width="100%" height={300}>
        <ScatterChart margin={{ top: 20, right: 30, bottom: 20, left: 10 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
          
          {/* Asse X: Frequenza (quante volte) */}
          <XAxis 
            type="number" 
            dataKey="frequenza" 
            name="Frequenza" 
            axisLine={false} 
            tickLine={false}
            tick={{fontSize: 12, fontWeight: 'bold'}}
            label={{ value: 'N. Acquisti', position: 'insideBottom', offset: -10, fontSize: 10, fontWeight: 'black', fill: '#94a3b8' }}
          />
          
          {/* Asse Y: Importo Totale */}
          <YAxis 
            type="number" 
            dataKey="importo" 
            name="Totale" 
            unit="€" 
            axisLine={false} 
            tickLine={false}
            tick={{fontSize: 10, fontWeight: 'bold'}}
          />

          {/* ZAxis controlla la dimensione della bolla in base all'importo */}
          <ZAxis type="number" dataKey="importo" range={[100, 1000]} />
          
          <Tooltip 
            cursor={{ strokeDasharray: '3 3' }}
            content={({ active, payload }) => {
              if (active && payload && payload.length) {
                const item = payload[0].payload;
                return (
                  <div className="bg-white p-4 rounded-2xl shadow-2xl border-none">
                    <p className="text-[10px] font-black uppercase text-slate-400 mb-1">{item.category}</p>
                    <p className="text-sm font-black text-slate-900">Totale: €{item.importo.toLocaleString()}</p>
                    <p className="text-[10px] font-bold text-blue-500 uppercase">{item.frequenza} operazioni</p>
                  </div>
                );
              }
              return null;
            }}
          />

          {/* Renderizziamo ogni categoria con un colore diverso per distinguerle */}
          {data.map((entry, index) => (
            <Scatter 
              key={`scatter-${index}`} 
              name={entry.category} 
              data={[entry]} 
              fill={COLORS[index % COLORS.length]} 
            />
          ))}
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

function RenderHeatmap({ data }) {
  // Funzione per determinare il colore di sfondo e del testo in base alla spesa
  const getIntensity = (amount) => {
    if (amount === 0) return { bg: "bg-slate-50", text: "text-slate-300", shadow: "shadow-none" }; // 0 Spese
    if (amount < 25) return { bg: "bg-rose-100", text: "text-rose-600", shadow: "shadow-rose-100" }; // Minima
    if (amount < 60) return { bg: "bg-rose-300", text: "text-rose-800", shadow: "shadow-rose-200" }; // Media
    if (amount < 150) return { bg: "bg-rose-500", text: "text-white", shadow: "shadow-rose-300" };   // Alta
    return { bg: "bg-rose-900", text: "text-white", shadow: "shadow-rose-500" };                   // Giorno Nero
  };

  return (
    <div className="w-full space-y-6">
      
      {/* ☀️ LEGENDA PULITA */}
      <div className="flex justify-between items-center mb-4 bg-slate-50 p-4 rounded-2xl border border-slate-100">
         <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-[9px] font-black uppercase bg-white border-slate-100 text-slate-400 p-2 rounded-lg">CALENDARIO INTENSITÀ</Badge>
         </div>
         <div className="flex gap-1 items-center">
            {['0€', '25€', '60€', '150€', '150€+'].map((label, i) => (
                <div key={i} className="flex flex-col items-center gap-1">
                    <div className={`w-3 h-3 rounded-full ${getIntensity([0, 20, 50, 100, 200][i]).bg} ${getIntensity([0, 20, 50, 100, 200][i]).shadow}`} />
                    <span className="text-[7px] font-bold text-slate-400 uppercase">{label}</span>
                </div>
            ))}
         </div>
      </div>

      {/* ☀️ GRIGLIA CALENDARIO CIRCULAR */}
      <div className="grid grid-cols-7 gap-3">
        {/* Intestazione giorni (L M M G V S D) */}
        {['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((d, i) => (
          <div key={i} className="text-[10px] font-black text-slate-300 text-center uppercase tracking-widest">{d}</div>
        ))}
        
        {/* Cerchi dei giorni con numero */}
        {data.map((day) => {
          const { bg, text, shadow } = getIntensity(day.amount);
          return (
            <div key={day.day} className="group relative flex justify-center">
              <div 
                className={`w-10 h-10 flex items-center justify-center rounded-full transition-all duration-300 hover:scale-110 cursor-help shadow-md ${bg} ${text} ${shadow}`}
              >
                <span className="text-sm font-black tracking-tight">{day.day}</span>
              </div>
              
              {/* Tooltip elegante al passaggio del mouse */}
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 hidden group-hover:block z-10 animate-in fade-in slide-in-from-bottom-2">
                <div className="bg-slate-900 text-white text-[9px] font-black px-3 py-1.5 rounded-xl whitespace-nowrap shadow-xl">
                  {new Date(new Date().getFullYear(), new Date().getMonth(), day.day).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}
                  <span className="block text-xl">€{day.amount.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      
      <p className="text-[10px] text-slate-400 italic text-center mt-6 uppercase font-bold tracking-tighter bg-slate-50 p-3 rounded-xl border border-slate-100">
        I cerchi più scuri rappresentano i tuoi "Giorni Neri" (picchi di spesa)
      </p>
    </div>
  );
}

function RenderProjection({ data, finalValue }) {
  return (
    <div className="w-full space-y-6">
      <div className="flex justify-between items-end mb-2">
        <div>
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Stima Fine Mese</p>
          <p className="text-3xl font-black text-slate-900 leading-none">
            €{finalValue.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
          </p>
        </div>
        <Badge className="bg-blue-600 text-white border-none font-black text-[10px] px-3 py-1 rounded-lg">
          {finalValue > 1500 ? "⚠️ ATTENZIONE" : "✅ IN TARGET"}
        </Badge>
      </div>

      <ResponsiveContainer width="100%" height={250}>
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="colorReale" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.1}/>
              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
          <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{fontSize: 10, fontWeight: 'bold'}} />
          <YAxis axisLine={false} tickLine={false} tick={{fontSize: 10}} />
          <Tooltip 
            contentStyle={{ borderRadius: '20px', border: 'none', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)' }}
            formatter={(value) => [`€${value.toFixed(0)}`, '']}
          />
          
          {/* Area Spesa Reale */}
          <Area 
            type="monotone" 
            dataKey="reale" 
            stroke="#3b82f6" 
            strokeWidth={4} 
            fillOpacity={1} 
            fill="url(#colorReale)" 
            connectNulls
          />
          
          {/* Linea Proiezione Tratteggiata */}
          <Line 
            type="monotone" 
            dataKey="proiezione" 
            stroke="#3b82f6" 
            strokeWidth={2} 
            strokeDasharray="8 5" 
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>

      <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
        <p className="text-[9px] text-slate-500 font-bold uppercase leading-tight">
          💡 Se mantieni la tua media attuale di <span className="text-blue-600">€{ (finalValue / 30).toFixed(2) }/giorno</span>, 
          chiuderai il mese con una variazione del <span className="text-slate-900 font-black">+12%</span> rispetto al mese scorso.
        </p>
      </div>
    </div>
  );
}