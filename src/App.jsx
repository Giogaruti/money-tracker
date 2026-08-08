import React, { useState, useEffect } from 'react';
import { auth, db } from './firebase/config';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, query, onSnapshot, orderBy, doc, where } from 'firebase/firestore';
import { registerSW } from 'virtual:pwa-register'



// Componenti shadcn
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner"

// Tuoi componenti
import AddTransaction from './components/AddTransaction';
import Dashboard from './components/Dashboard';
import TransactionList from './components/TransactionList';
import AdvancedAnalytics from './components/AdvancedAnalytics';
import Patrimonio from './components/Patrimonio';
import TransactionHistory from './components/TransactionHistory';
import Settings from './components/Settings'; // Nuovo import
import Vacanze from './components/Vacanze';
import Abbonamenti from './components/Abbonamenti';
import Obiettivi from './components/Obiettivi';
import Trofei from './components/Trofei';
import { Wallet, LogOut, LayoutDashboard, Plus, PieChart, Landmark, List, Settings as SettingsIcon, Palmtree, Repeat, Target, Award } from 'lucide-react';

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState([]);
  const [settings, setSettings] = useState(null); // Stato per le impostazioni
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const updateSW = registerSW({
  onNeedRefresh() {
    if (confirm('Nuovo contenuto disponibile. Vuoi aggiornare?')) {
      updateSW(true)
    }
  },
  onOfflineReady() {
    console.log('App pronta per l\'uso offline!')
  },
})

  // 1. Gestione Autenticazione
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // 2. Fetch Transazioni e Impostazioni
  useEffect(() => {
    if (user) {
      // Fetch Transazioni
      const q = query(collection(db, "transactions"), where("userId", "==", user.uid), orderBy("date", "desc"));
      const unsubTrans = onSnapshot(q, (snapshot) => {
        setTransactions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      });

      // Fetch Impostazioni Utente
      const unsubSettings = onSnapshot(doc(db, "settings", user.uid), (docSnap) => {
        if (docSnap.exists()) {
          setSettings(docSnap.data());
        }
      });

      return () => {
        unsubTrans();
        unsubSettings();
      };
    }
  }, [user]);

  if (loading) return <div className="h-screen flex items-center justify-center font-medium">Caricamento in corso...</div>;
  if (!user) return <LoginScreen />;

  return (
    <div className="min-h-screen bg-gray-50 pb-24 md:pb-0 md:pl-64 transition-colors duration-300">
      
      {/* --- SIDEBAR (Desktop) / BOTTOMBAR (Mobile) --- */}
      <nav className="fixed bottom-0 left-0 w-full bg-white border-t flex justify-around p-3 md:top-0 md:left-0 md:w-64 md:h-full md:flex-col md:justify-start md:border-t-0 md:border-r z-50">
        <div className="hidden md:flex p-8 text-2xl font-black text-slate-900 items-center gap-2">
          <Wallet className="text-blue-600" size={32} /> MyWealth
        </div>
        
        <div className="flex md:flex-col gap-4 w-full px-4 overflow-y-auto">
          <NavItem 
            icon={LayoutDashboard} 
            label="Dashboard" 
            active={activeTab === 'dashboard'} 
            onClick={() => setActiveTab('dashboard')} 
          />
          <NavItem 
            icon={List} 
            label="Movimenti" 
            active={activeTab === 'list'} 
            onClick={() => setActiveTab('list')} 
          /> 
          <NavItem
  icon={Palmtree}
  label="Vacanze"
  active={activeTab === 'vacanze'}
  onClick={() => setActiveTab('vacanze')}
/>
          <NavItem 
            icon={PieChart} 
            label="Analisi" 
            active={activeTab === 'stats'} 
            onClick={() => setActiveTab('stats')} 
          />
          <NavItem
  icon={Repeat}
  label="Fissi"
  active={activeTab === 'abbonamenti'}
  onClick={() => setActiveTab('abbonamenti')}
/>
<NavItem
  icon={Target}
  label="Obiettivi"
  active={activeTab === 'obiettivi'}
  onClick={() => setActiveTab('obiettivi')}
/>
<NavItem
  icon={Award}
  label="Trofei"
  active={activeTab === 'trofei'}
  onClick={() => setActiveTab('trofei')}
/>
          <NavItem 
            icon={Landmark} 
            label="Patrimonio" 
            active={activeTab === 'patrimonio'} 
            onClick={() => setActiveTab('patrimonio')} 
          />
          <NavItem 
            icon={SettingsIcon} 
            label="Impostazioni" 
            active={activeTab === 'settings'} 
            onClick={() => setActiveTab('settings')} 
          />
        </div>

        <button 
          onClick={() => signOut(auth)} 
          className="hidden md:flex items-center gap-2 p-4 mt-auto text-red-500 hover:bg-red-50 rounded-xl transition font-bold"
        >
          <LogOut size={20} /> Logout
        </button>
      </nav>

      {/* --- FLOATING ACTION BUTTON (FAB) --- */}
      {activeTab === 'dashboard' && (
        <div 
          className={`fixed bottom-24 right-6 md:bottom-10 md:right-10 animate-in fade-in zoom-in duration-300 transition-all ${
            isAddOpen 
            ? 'z-40 scale-90 opacity-0 pointer-events-none' 
            : 'z-[60] scale-100 opacity-100'
          }`}
        >
          <Button 
            onClick={() => setIsAddOpen(true)}
            className="h-14 px-6 rounded-full bg-blue-600 hover:bg-blue-700 shadow-2xl shadow-blue-400/50 flex items-center gap-2 transition-all active:scale-95 group"
          >
            <Plus size={24} className="text-white group-hover:rotate-90 transition-transform duration-300" strokeWidth={3} />
            <span className="text-white font-bold tracking-tight">Aggiungi</span>
          </Button>
        </div>
      )}

      {/* --- POPUP AGGIUNGI (Dialog) --- */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-[425px] rounded-[2rem] border-none shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight">Nuovo Movimento</DialogTitle>
            <DialogDescription className="font-medium text-slate-500">
              Registra una nuova entrata, uscita o un risparmio.
            </DialogDescription>
          </DialogHeader>
          <AddTransaction onComplete={() => setIsAddOpen(false)} />
        </DialogContent>
      </Dialog>

      {/* --- CONTENUTO PRINCIPALE --- */}
      <main className="max-w-4xl mx-auto p-6 md:p-10 space-y-8">
        
        {activeTab === 'dashboard' && (
          <div className="space-y-8 animate-in fade-in duration-500">
            {/* Passiamo settings alla Dashboard */}
            <Dashboard transactions={transactions} settings={settings} />
            <TransactionList transactions={transactions.slice(0, 5)} />
          </div>
        )}

        {activeTab === 'list' && <TransactionHistory transactions={transactions} />}

        {activeTab === 'vacanze' && (
  <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
    <Vacanze transactions={transactions} />
  </div>
)}

        {activeTab === 'patrimonio' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <Patrimonio transactions={transactions} />
          </div>
        )}

        {activeTab === 'stats' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <AdvancedAnalytics transactions={transactions} />
          </div>
        )}
{activeTab === 'abbonamenti' && (
  <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
    <Abbonamenti />
  </div>
)}
{activeTab === 'obiettivi' && (
  <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
    <Obiettivi transactions={transactions} />
  </div>
)}
{activeTab === 'trofei' && (
  <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
    <Trofei transactions={transactions} settings={settings} />
  </div>
)}
        {activeTab === 'settings' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <Settings userId={user.uid} />
          </div>
        )}

      </main>
      <Toaster position="top-center" richColors />
    </div>
  );
}

// Componente helper per la navigazione
function NavItem({ icon: Icon, label, active, onClick }) {
  return (
    <button 
      onClick={onClick} 
      className={`flex flex-col md:flex-row items-center gap-3 p-4 rounded-2xl transition-all w-full ${
        active 
        ? 'bg-slate-900 text-white shadow-lg' 
        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      <Icon size={22} strokeWidth={active ? 2.5 : 2} />
      <span className="text-[10px] md:text-sm font-bold uppercase tracking-tight">{label}</span>
    </button>
  );
}

// Schermata di Login
function LoginScreen() {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  
  const handleLogin = (e) => {
    e.preventDefault();
    signInWithEmailAndPassword(auth, email, pass).catch(err => alert("Credenziali errate o errore di connessione."));
  };

  return (
    <div className="h-screen flex items-center justify-center p-6 bg-slate-950">
      <form onSubmit={handleLogin} className="bg-white p-10 rounded-[2.5rem] shadow-2xl w-full max-w-md border border-slate-800/10">
        <h2 className="text-3xl font-black mb-2 text-slate-900 tracking-tight text-center font-sans">Privato</h2>
        <p className="text-slate-500 text-center mb-8 font-medium italic">Accedi per gestire le tue finanze</p>
        
        <div className="space-y-4">
          <input 
            type="email" 
            placeholder="Email" 
            className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-slate-900 transition" 
            onChange={e => setEmail(e.target.value)} 
          />
          <input 
            type="password" 
            placeholder="Password" 
            className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-slate-900 transition" 
            onChange={e => setPass(e.target.value)} 
          />
          <button className="w-full bg-slate-900 text-white p-4 rounded-2xl font-bold text-lg hover:bg-slate-800 transition-all active:scale-[0.98] mt-4 shadow-xl shadow-slate-900/20">
            Entra nell'App
          </button>
        </div>
      </form>
    </div>
  );
}