import React, { useState, useEffect, useRef, useMemo } from 'react';
import { userQuery, userConfigDoc } from "./utils/userScope";
import { auth, db } from './firebase/config';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { registerSW } from 'virtual:pwa-register';
import { getAuthorName } from './utils/authUser';
import { needsStep4Migration, runStep4MigrationAndVerify } from './utils/migrationStep4';
import { loadOrMigrateAppParams, mergeAppParamsWithDefaults } from './utils/appParamsUtils';
import { getCachedBrand, loadOrInitBrand, mergeBrandWithDefaults, applyBrandToDocument, cacheBrand } from './utils/brandUtils';
import {
  APP_SECTIONS,
  getAppGroup,
  getMobilePrimaryNavItems,
  getAllSectionsList,
} from './utils/sectionsConfig';
import { BrandLogo, SectionIcon } from './components/BrandIcons';

// Componenti shadcn
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";

// Tuoi componenti
import Home from './components/Home';
import AddTransaction from './components/AddTransaction';
import Dashboard from './components/Dashboard';
import TransactionList from './components/TransactionList';
import AdvancedAnalytics from './components/AdvancedAnalytics';
import Patrimonio from './components/Patrimonio';
import TransactionHistory from './components/TransactionHistory';
import Settings from './components/Settings';
import Vacanze from './components/Vacanze';
import Abbonamenti from './components/Abbonamenti';
import Obiettivi from './components/Obiettivi';
import Trofei from './components/Trofei';
import BulkImport from './components/BulkImport';
import Piano from './components/Piano';
import BudgetMensile from './components/BudgetMensile';
import CheckIn from './components/CheckIn';
import Parita from './components/Parita';
import Stato from './components/Stato';
import Ferie from './components/Ferie';
import Idee from './components/Idee';
import Palestra from './components/Palestra';
import {
  LogOut, Plus, ArrowLeft, Home as HomeIcon, MoreHorizontal, ChevronRight,
} from 'lucide-react';

const HASH_TO_TAB = {
  '': 'home',
  '#': 'home',
  '#/': 'home',
  '#/home': 'home',
  '#/dashboard': 'dashboard',
  '#/movimenti': 'list',
  '#/importa': 'importa',
  '#/budget': 'budget',
  '#/piano': 'piano',
  '#/checkin': 'checkin',
  '#/stato': 'stato',
  '#/parita': 'parita',
  '#/vacanze': 'vacanze',
  '#/ferie': 'ferie',
  '#/ferie/anno': 'ferie_anno',
  '#/ferie/2027': 'ferie_2027',
  '#/ferie/revisione': 'ferie_revisione',
  '#/ferie/importa': 'ferie_importa',
  '#/ferie/stato': 'ferie_stato',
  '#/idee': 'idee',
  '#/idee/importa': 'idee_importa',
  '#/idee/stato': 'idee_stato',
  '#/palestra': 'palestra',
  '#/palestra/analisi': 'palestra_analisi',
  '#/analisi': 'stats',
  '#/fissi': 'abbonamenti',
  '#/conti': 'patrimonio',
  '#/patrimonio': 'patrimonio',
  '#/impostazioni': 'settings',
  '#/obiettivi': 'obiettivi',
  '#/trofei': 'trofei',
};

const TAB_TO_HASH = {
  home: '#/',
  dashboard: '#/dashboard',
  list: '#/movimenti',
  importa: '#/importa',
  budget: '#/budget',
  piano: '#/piano',
  checkin: '#/checkin',
  stato: '#/stato',
  parita: '#/parita',
  vacanze: '#/vacanze',
  ferie: '#/ferie',
  ferie_anno: '#/ferie/anno',
  ferie_2027: '#/ferie/2027',
  ferie_revisione: '#/ferie/revisione',
  ferie_importa: '#/ferie/importa',
  ferie_stato: '#/ferie/stato',
  idee: '#/idee',
  idee_importa: '#/idee/importa',
  idee_stato: '#/idee/stato',
  palestra: '#/palestra',
  palestra_analisi: '#/palestra/analisi',
  stats: '#/analisi',
  abbonamenti: '#/fissi',
  patrimonio: '#/conti',
  settings: '#/impostazioni',
  obiettivi: '#/obiettivi',
  trofei: '#/trofei',
};

function getTabFromHash() {
  const hash = (window.location.hash || '').toLowerCase().trim();
  return HASH_TO_TAB[hash] || 'home';
}

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState([]);
  const [settings, setSettings] = useState(null);
  const [appParams, setAppParams] = useState(null);
  const [brand, setBrand] = useState(() => getCachedBrand());
  const [activeTab, setActiveTabState] = useState(() => getTabFromHash());
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);
  const migrationAttemptedRef = useRef(false);

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    setIsMobileMoreOpen(false);
    const targetHash = TAB_TO_HASH[tab];
    if (targetHash && window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  useEffect(() => {
    const onHashChange = () => {
      setActiveTabState(getTabFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const updateSW = registerSW({
    onNeedRefresh() {
      if (confirm('Nuovo contenuto disponibile. Vuoi aggiornare?')) {
        updateSW(true);
      }
    },
    onOfflineReady() {
      console.log("App pronta per l'uso offline!");
    },
  });

  useEffect(() => {
    applyBrandToDocument(brand);
  }, [brand]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) {
      setTransactions([]);
      setSettings(null);
      setAppParams(null);
      setBrand(getCachedBrand());
      return;
    }

    const q = userQuery(db, "transactions", user.uid);
    const unsubTrans = onSnapshot(q, (snapshot) => {
      const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.date?.seconds || 0) - (a.date?.seconds || 0));
      setTransactions(list);
    });

    let unsubLegacySettings = null;
    const unsubSharedSettings = onSnapshot(userConfigDoc(db, "settings", user.uid, "shared"), (sharedSnap) => {
      if (sharedSnap.exists()) {
        setSettings(sharedSnap.data());
        if (unsubLegacySettings) {
          unsubLegacySettings();
          unsubLegacySettings = null;
        }
      } else if (!unsubLegacySettings) {
        unsubLegacySettings = onSnapshot(doc(db, "settings", user.uid), (legacySnap) => {
          if (legacySnap.exists()) {
            setSettings(legacySnap.data());
          }
        });
      }
    });

    const unsubAppParams = onSnapshot(userConfigDoc(db, "settings", user.uid, "app_params"), (snap) => {
      if (snap.exists()) {
        setAppParams(mergeAppParamsWithDefaults(snap.data()));
      } else {
        loadOrMigrateAppParams(db, user)
          .then((migrated) => setAppParams(migrated))
          .catch((err) => console.error("Errore init app_params:", err));
      }
    });

    const unsubBrand = onSnapshot(userConfigDoc(db, "settings", user.uid, "brand"), (snap) => {
      if (snap.exists()) {
        const merged = mergeBrandWithDefaults(snap.data());
        setBrand(merged);
        cacheBrand(merged);
      } else {
        loadOrInitBrand(db, user)
          .then((initBrand) => setBrand(initBrand))
          .catch((err) => console.error("Errore init brand:", err));
      }
    });

    return () => {
      unsubTrans();
      unsubSharedSettings();
      unsubAppParams();
      unsubBrand();
      if (unsubLegacySettings) unsubLegacySettings();
    };
  }, [user]);

  useEffect(() => {
    if (!user || transactions.length === 0 || migrationAttemptedRef.current) return;
    const hasLegacy = transactions.some((t) => needsStep4Migration(t));
    if (!hasLegacy) {
      migrationAttemptedRef.current = true;
      return;
    }

    migrationAttemptedRef.current = true;
    runStep4MigrationAndVerify()
      .then((report) => {
        if (report.integrityOk) {
          toast.success(`Migrazione Step 4 completata (${report.migratedCount} movimenti)`);
        }
      })
      .catch((err) => {
        console.error("Errore migrazione Step 4:", err);
      });
  }, [user, transactions]);

  const currentAuthor = getAuthorName(user);
  const appGroup = getAppGroup(activeTab);
  const isHome = appGroup === 'home';

  const allSections = useMemo(() => getAllSectionsList(brand), [brand]);
  const mobilePrimaryItems = useMemo(() => getMobilePrimaryNavItems(brand), [brand]);

  const currentDesktopNavItems = useMemo(() => {
    const sec = allSections.find((s) => s.group === appGroup);
    return sec ? sec.subItems : [];
  }, [allSections, appGroup]);

  const isMobileMoreActive = useMemo(() => {
    return !mobilePrimaryItems.some((item) => item.group === appGroup);
  }, [mobilePrimaryItems, appGroup]);

  if (loading) return <div className="h-screen flex items-center justify-center font-medium">Caricamento in corso...</div>;
  if (!user) return <LoginScreen brand={brand} />;

  const showAddFab = activeTab === 'dashboard' || activeTab === 'list' || activeTab === 'budget';

  return (
    <div
      className={`basecamp-theme min-h-screen transition-colors duration-300 ${
        isHome ? 'pb-28 md:pb-10' : 'pb-36 md:pb-10 md:pl-64'
      }`}
    >
      {/* --- TOP BAR SU HOME (Desktop e Mobile) --- */}
      {isHome && (
        <header
          id="app-brand-header"
          data-testid="app-brand-header"
          className="sticky top-0 z-40 px-4 md:px-10 py-3 bg-white border-b flex items-center justify-between"
        >
          <div className="flex items-center gap-2.5 text-xl font-black text-slate-900">
            <BrandLogo
              variant={brand.mainIcon}
              size={30}
              accentColor={brand.accentColor}
              bgColor={brand.bgColor}
            />
            <span className="tracking-tight">{brand.appName}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-slate-500">
              {currentAuthor}
            </span>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="hidden md:flex items-center gap-1.5 px-3 py-2 text-xs text-red-500 hover:bg-red-50 rounded-xl transition font-bold"
            >
              <LogOut size={16} /> Logout
            </button>
          </div>
        </header>
      )}

      {/* --- SIDEBAR CONTESTUALE SOLO DESKTOP (md:flex) --- */}
      {!isHome && (
        <aside className="hidden md:flex fixed top-0 left-0 w-64 h-screen bg-white border-r flex-col justify-between z-50">
          <div
            id="app-brand-header"
            data-testid="app-brand-header"
            className="flex p-6 pb-4 text-xl font-black text-slate-900 items-center gap-2.5 shrink-0"
          >
            <BrandLogo
              variant={brand.mainIcon}
              size={32}
              accentColor={brand.accentColor}
              bgColor={brand.bgColor}
            />
            <span className="tracking-tight truncate">{brand.appName}</span>
          </div>

          <div className="flex-1 overflow-y-auto bc-sidebar-scroll px-4 space-y-1 pb-4">
            <DesktopNavItem
              icon={HomeIcon}
              label="Home"
              active={false}
              onClick={() => setActiveTab('home')}
            />
            <div className="my-2 border-b border-slate-200" />
            {currentDesktopNavItems.map((item) => (
              <DesktopNavItem
                key={item.id}
                icon={item.icon}
                label={item.label}
                active={activeTab === item.id}
                onClick={() => setActiveTab(item.id)}
              />
            ))}
          </div>

          <div className="mt-auto pt-3 border-t border-slate-200 px-4 pb-4 space-y-2 shrink-0 bg-white">
            <div
              id="sidebar-account-info"
              data-testid="sidebar-account-info"
              className="px-2 py-1 text-xs font-bold text-slate-500 truncate"
            >
              Account:{' '}
              <span className="text-slate-900 font-black">
                {currentAuthor}
              </span>
            </div>

            <button
              type="button"
              onClick={() => signOut(auth)}
              className="flex items-center gap-2 w-full px-3 py-2.5 text-xs text-red-500 hover:bg-red-50 rounded-xl transition font-bold"
            >
              <LogOut size={18} /> Logout
            </button>
          </div>
        </aside>
      )}

      {/* --- HEADER MOBILE CON LOGO E NOME APP (dentro le singole app) --- */}
      {!isHome && (
        <div className="md:hidden sticky top-0 z-40 px-4 py-3 bg-white border-b flex items-center justify-between">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 text-lg font-black tracking-tight min-h-[44px]"
          >
            <BrandLogo
              variant={brand.mainIcon}
              size={28}
              accentColor={brand.accentColor}
              bgColor={brand.bgColor}
            />
            <span>{brand.appName}</span>
          </button>
          <span className="text-xs font-bold text-slate-500">{currentAuthor}</span>
        </div>
      )}

      {/* --- BARRA IN BASSO SU MOBILE (IDENTICA OVUNQUE, ANCHE IN HOME: 5 VOCI + ALTRO) --- */}
      <nav
        id="mobile-bottom-nav"
        data-testid="mobile-bottom-nav"
        aria-label="Navigazione principale mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t grid grid-cols-6 gap-0.5 px-1 py-1.5 z-50"
      >
        {mobilePrimaryItems.map((item) => {
          const Icon = item.icon;
          const isActive = appGroup === item.group;
          return (
            <button
              key={item.key}
              id={`mobile-nav-${item.key}`}
              data-testid={`mobile-nav-${item.key}`}
              type="button"
              onClick={() => setActiveTab(item.tabId)}
              className={`min-h-[48px] min-w-[44px] px-0.5 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all ${
                isActive
                  ? 'bc-nav-active shadow-sm font-black'
                  : 'text-slate-600 hover:bg-slate-100 font-bold'
              }`}
            >
              <Icon size={18} strokeWidth={isActive ? 2.5 : 2} />
              <span className="text-xs leading-tight tracking-tight truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}

        <button
          id="mobile-nav-altro"
          data-testid="mobile-nav-altro"
          type="button"
          onClick={() => setIsMobileMoreOpen(true)}
          className={`min-h-[48px] min-w-[44px] px-0.5 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all ${
            isMobileMoreActive || isMobileMoreOpen
              ? 'bc-nav-active shadow-sm font-black'
              : 'text-slate-600 hover:bg-slate-100 font-bold'
          }`}
        >
          <MoreHorizontal size={18} strokeWidth={2.5} />
          <span className="text-xs leading-tight tracking-tight truncate max-w-full">
            Altro
          </span>
        </button>
      </nav>

      {/* --- PANNELLO "ALTRO" SU MOBILE (tutte le sezioni, sotto-sezioni e account) --- */}
      <Dialog open={isMobileMoreOpen} onOpenChange={setIsMobileMoreOpen}>
        <DialogContent
          id="mobile-altro-drawer"
          data-testid="mobile-altro-drawer"
          className="sm:max-w-[440px] max-h-[85vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white p-5"
        >
          <DialogHeader>
            <DialogTitle className="text-lg font-black">Tutte le sezioni</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Scegli una sezione o una sotto-pagina dell'hub.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* Home */}
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between text-xs font-black ${
                isHome ? 'bc-nav-active' : 'bg-slate-50 text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <HomeIcon size={17} /> Home
              </span>
              <ChevronRight size={15} />
            </button>

            {/* Tutte le 6 sezioni dall'elenco unico */}
            {allSections.map((sec) => {
              const isGroupActive = appGroup === sec.group;
              return (
                <div
                  key={sec.key}
                  className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2"
                >
                  <button
                    type="button"
                    data-testid={`altro-sec-${sec.key}`}
                    onClick={() => setActiveTab(sec.defaultTab)}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between text-xs font-black ${
                      isGroupActive ? 'bc-nav-active' : 'bg-white text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <SectionIcon
                        section={sec.iconKey}
                        variant={brand?.sectionIcons?.[sec.iconKey]}
                        size={17}
                        color={isGroupActive ? 'currentColor' : 'var(--bc-accent)'}
                      />
                      {sec.label}
                    </span>
                    <ChevronRight size={15} />
                  </button>

                  {sec.subItems.length > 1 && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      {sec.subItems.map((sub) => {
                        const SubIcon = sub.icon;
                        const subActive = activeTab === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            data-testid={`altro-sub-${sub.id}`}
                            onClick={() => setActiveTab(sub.id)}
                            className={`min-h-[44px] px-2.5 py-2 rounded-xl flex items-center gap-2 text-xs font-bold text-left ${
                              subActive ? 'bc-tab-active' : 'bc-tab-inactive'
                            }`}
                          >
                            <SubIcon size={14} className="shrink-0" />
                            <span className="truncate">{sub.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Account e Logout */}
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-500">
                Account: <strong className="text-slate-900">{currentAuthor}</strong>
              </span>
              <Button
                type="button"
                variant="outline"
                onClick={() => signOut(auth)}
                className="min-h-[44px] rounded-xl text-xs font-bold text-red-500"
              >
                <LogOut size={15} className="mr-1.5" /> Logout
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* --- FLOATING ACTION BUTTON (FAB) --- */}
      {showAddFab && (
        <div
          className={`fixed bottom-[76px] right-4 md:bottom-10 md:right-10 animate-in fade-in zoom-in duration-300 transition-all ${
            isAddOpen
              ? 'z-40 scale-90 opacity-0 pointer-events-none'
              : 'z-[45] scale-100 opacity-100'
          }`}
        >
          <Button
            id="btn-fab-aggiungi"
            data-testid="btn-fab-aggiungi"
            onClick={() => setIsAddOpen(true)}
            className="h-12 md:h-14 px-5 md:px-6 rounded-full bg-blue-600 hover:bg-blue-700 shadow-2xl flex items-center gap-2 transition-all active:scale-95 group"
          >
            <Plus size={22} className="group-hover:rotate-90 transition-transform duration-300" strokeWidth={3} />
            <span className="font-bold tracking-tight text-sm">Aggiungi</span>
          </Button>
        </div>
      )}

      {/* --- POPUP AGGIUNGI (Dialog) --- */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight">Nuovo Movimento</DialogTitle>
            <DialogDescription className="font-medium text-slate-500">
              Registra una nuova uscita, entrata, rimborso o trasferimento.
            </DialogDescription>
          </DialogHeader>
          <AddTransaction
            onComplete={() => setIsAddOpen(false)}
            transactions={transactions}
            settings={settings}
          />
        </DialogContent>
      </Dialog>

      {/* --- CONTENUTO PRINCIPALE --- */}
      <main className="max-w-5xl mx-auto p-4 md:p-10 space-y-6 md:space-y-8">
        {activeTab === 'home' && (
          <Home
            transactions={transactions}
            settings={settings}
            appParams={appParams}
            brand={brand}
            onOpenTab={setActiveTab}
          />
        )}

        {activeTab === 'dashboard' && (
          <div className="space-y-8 animate-in fade-in duration-500">
            <Dashboard transactions={transactions} settings={settings} appParams={appParams} brand={brand} />
            <TransactionList transactions={transactions.slice(0, 5)} allTransactions={transactions} />
          </div>
        )}

        {activeTab === 'stato' && (
          <Stato transactions={transactions} settings={settings} appParams={appParams} brand={brand} />
        )}

        {activeTab === 'list' && (
          <TransactionHistory transactions={transactions} settings={settings} />
        )}

        {activeTab === 'budget' && (
          <BudgetMensile transactions={transactions} settings={settings} appParams={appParams} />
        )}

        {activeTab === 'checkin' && (
          <CheckIn transactions={transactions} settings={settings} appParams={appParams} />
        )}

        {activeTab === 'parita' && (
          <Parita transactions={transactions} settings={settings} />
        )}

        {activeTab === 'importa' && (
          <BulkImport transactions={transactions} settings={settings} />
        )}

        {activeTab === 'piano' && (
          <Piano settings={settings} appParams={appParams} onOpenConti={() => setActiveTab('patrimonio')} onOpenSettings={() => setActiveTab('settings')} />
        )}

        {activeTab === 'vacanze' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <Vacanze transactions={transactions} settings={settings} brand={brand} />
          </div>
        )}

        {(activeTab === 'ferie' || activeTab === 'ferie_anno' || activeTab === 'ferie_2027' || activeTab === 'ferie_revisione' || activeTab === 'ferie_importa' || activeTab === 'ferie_stato') && (
          <Ferie
            appParams={appParams}
            brand={brand}
            initialSubTab={
              activeTab === 'ferie_anno'
                ? 'anno'
                : activeTab === 'ferie_2027'
                ? 'piano2027'
                : activeTab === 'ferie_revisione'
                ? 'revisione'
                : activeTab === 'ferie_importa'
                ? 'importa'
                : activeTab === 'ferie_stato'
                ? 'stato'
                : null
            }
          />
        )}

        {(activeTab === 'idee' || activeTab === 'idee_importa' || activeTab === 'idee_stato') && (
          <Idee
            brand={brand}
            initialSubTab={
              activeTab === 'idee_importa'
                ? 'importa'
                : activeTab === 'idee_stato'
                ? 'stato'
                : 'lista'
            }
          />
        )}

        {(activeTab === 'palestra' || activeTab === 'palestra_analisi') && (
          <Palestra
            brand={brand}
            initialSubTab={activeTab === 'palestra_analisi' ? 'analisi' : 'allenamento'}
          />
        )}

        {activeTab === 'patrimonio' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <Patrimonio transactions={transactions} />
          </div>
        )}

        {activeTab === 'stats' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <AdvancedAnalytics transactions={transactions} settings={settings} appParams={appParams} />
          </div>
        )}

        {activeTab === 'abbonamenti' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <Abbonamenti transactions={transactions} />
          </div>
        )}

        {activeTab === 'obiettivi' && (
          <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <button
              onClick={() => setActiveTab('settings')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 transition"
            >
              <ArrowLeft size={14} /> Torna a Impostazioni (Extra)
            </button>
            <Obiettivi transactions={transactions} />
          </div>
        )}

        {activeTab === 'trofei' && (
          <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <button
              onClick={() => setActiveTab('settings')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 transition"
            >
              <ArrowLeft size={14} /> Torna a Impostazioni (Extra)
            </button>
            <Trofei transactions={transactions} settings={settings} />
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <Settings
              userId={user.uid}
              user={user}
              onOpenTab={setActiveTab}
              transactions={transactions}
              brand={brand}
            />
          </div>
        )}
      </main>
      <Toaster position="top-center" richColors />
    </div>
  );
}

function DesktopNavItem({ icon: Icon, label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-3 p-2.5 rounded-2xl transition-all w-full ${
        active
          ? 'bc-nav-active shadow-lg'
          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      <Icon size={19} strokeWidth={active ? 2.5 : 2} />
      <span className="text-sm font-bold uppercase tracking-tight">{label}</span>
    </button>
  );
}

function LoginScreen({ brand }) {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const appName = brand?.appName || 'Basecamp';

  const handleLogin = (e) => {
    e.preventDefault();
    signInWithEmailAndPassword(auth, email, pass).catch(() =>
      alert("Credenziali errate o errore di connessione.")
    );
  };

  return (
    <div className="basecamp-theme min-h-screen flex items-center justify-center p-6 bg-slate-950">
      <form
        id="login-form"
        data-testid="login-form"
        onSubmit={handleLogin}
        className="bg-white p-8 sm:p-10 rounded-[2.5rem] shadow-2xl w-full max-w-md border border-slate-200"
      >
        <div className="flex flex-col items-center gap-3 mb-7">
          <BrandLogo
            variant={brand?.mainIcon || 'mountain'}
            size={52}
            accentColor={brand?.accentColor}
            bgColor={brand?.bgColor}
          />
          <h1
            id="login-app-name"
            data-testid="login-app-name"
            className="text-3xl font-black text-slate-900 tracking-tight text-center"
          >
            {appName}
          </h1>
          <p className="text-slate-500 text-xs text-center font-medium">
            Accedi al tuo hub personale
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="login-email" className="text-xs font-black uppercase text-slate-400">
              Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              placeholder="Email"
              className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl outline-none transition text-sm font-bold"
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="login-password" className="text-xs font-black uppercase text-slate-400">
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              placeholder="Password"
              className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl outline-none transition text-sm font-bold"
              onChange={(e) => setPass(e.target.value)}
            />
          </div>
          <button
            id="btn-login-submit"
            data-testid="btn-login-submit"
            className="bc-btn-primary w-full p-4 rounded-2xl font-black text-base transition-all active:scale-[0.98] mt-2 shadow-xl"
          >
            Entra in {appName}
          </button>
        </div>
      </form>
    </div>
  );
}
