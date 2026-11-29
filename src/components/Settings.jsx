import React, { useState, useEffect, useRef } from 'react';
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from '../firebase/config';
import { doc, getDoc, setDoc, Timestamp } from 'firebase/firestore';
import { getAuth, updateProfile } from 'firebase/auth';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  Save, Heart, Target, Star, Trash2, ChevronDown, ChevronRight, UserCheck,
  Award, Sparkles, Wallet, Plus, Database, CheckCircle2, RefreshCw,
  Download, Upload, AlertTriangle
} from "lucide-react";
import { getAuthorName } from '../utils/authUser';
import { getSectionName } from '../utils/sectionsConfig';
import { DEFAULT_ACCOUNTS } from '../utils/financeUtils';
import { needsStep4Migration, runStep4MigrationAndVerify } from '../utils/migrationStep4';
import {
  exportAllDataAndDownload,
  parseBackupJson,
  restoreBackupJson,
} from '../utils/backupUtils';
import LastUpdatedBar from './LastUpdatedBar';
import ImpostazioniParametri from './ImpostazioniParametri';
import ImpostazioniBrand from './ImpostazioniBrand';
import { SectionIcon } from './BrandIcons';

const AVAILABLE_CATEGORIES = [
  { id: 'casa', label: 'Casa' },
  { id: 'cibo', label: 'Alimentazione' },
  { id: 'trasporti', label: 'Trasporti' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'svago', label: 'Svago' },
  { id: 'salute', label: 'Salute' },
  { id: 'altro', label: 'Altro' },
];

export default function Settings({ userId, user, onOpenTab, onProfileUpdated, transactions = [], brand = null }) {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isExtraOpen, setIsExtraOpen] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [migrationReport, setMigrationReport] = useState(null);
  const [migrating, setMigrating] = useState(false);

  // Stato Esporta / Importa JSON (Step 16)
  const [exporting, setExporting] = useState(false);
  const [importPreview, setImportPreview] = useState(null);
  const [importingJson, setImportingJson] = useState(false);
  const fileInputRef = useRef(null);

  const activeUser = user || getAuth().currentUser;
  const [displayNameInput, setDisplayNameInput] = useState(() => getAuthorName(activeUser));
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileConfirm, setProfileConfirm] = useState('');

  useEffect(() => {
    setDisplayNameInput(getAuthorName(activeUser));
  }, [activeUser]);

  const handleSaveDisplayName = async (e) => {
    e.preventDefault();
    const current = getAuth().currentUser || activeUser;
    if (!current) return;
    const cleanName = displayNameInput.trim();
    setSavingProfile(true);
    setProfileConfirm('');
    try {
      await updateProfile(current, { displayName: cleanName });
      if (typeof current.reload === 'function') {
        await current.reload();
      }
      const resolved = getAuthorName(getAuth().currentUser || current);
      setDisplayNameInput(resolved);
      if (onProfileUpdated) onProfileUpdated();
      const msg = `Nome visualizzato aggiornato a "${resolved}".`;
      setProfileConfirm(msg);
      toast.success(msg);
    } catch (err) {
      console.error('Errore aggiornamento nome visualizzato:', err);
      toast.error('Errore nel salvataggio del nome visualizzato.');
    } finally {
      setSavingProfile(false);
    }
  };

  useEffect(() => {
    if (!userId) return;
    const fetchSettings = async () => {
      const sharedSnap = await getDoc(userConfigDoc(db, "settings", activeUser?.uid || userId, "shared"));
      if (sharedSnap.exists()) {
        setSettings({
          monthlyBudget: '',
          accounts: DEFAULT_ACCOUNTS,
          showExtraWidgets: false,
          ...sharedSnap.data(),
        });
      } else {
        const legacySnap = await getDoc(doc(db, "settings", userId));
        if (legacySnap.exists()) {
          setSettings({
            monthlyBudget: '',
            accounts: DEFAULT_ACCOUNTS,
            showExtraWidgets: false,
            ...legacySnap.data(),
          });
        } else {
          setSettings({
            monthlyBudget: '',
            accounts: DEFAULT_ACCOUNTS,
            happinessCategories: ['shopping', 'svago'],
            votoSoglie: { S: 0, A: 0.8, B: 1.2 },
            showExtraWidgets: false,
          });
        }
      }

      const migSnap = await getDoc(userConfigDoc(db, "settings", activeUser?.uid || userId, "migration_step4"));
      if (migSnap.exists()) {
        setMigrationReport(migSnap.data());
      }

      setLoading(false);
    };
    fetchSettings();
  }, [userId]);

  const saveSettings = async () => {
    try {
      const payload = {
        ...settings,
        monthlyBudget: settings.monthlyBudget === '' || settings.monthlyBudget === null || settings.monthlyBudget === undefined ? null : Number(settings.monthlyBudget),
        accounts:
          Array.isArray(settings.accounts) && settings.accounts.length > 0
            ? settings.accounts
            : DEFAULT_ACCOUNTS,
        creato_da: activeUser?.uid || userId, autore_nome: getAuthorName(activeUser),
        updatedAt: Timestamp.now(),
      };
      await setDoc(userConfigDoc(db, "settings", activeUser?.uid || userId, "shared"), payload);
      setSettings(payload);
      toast.success("Impostazioni salvate!", {
        description: "Budget e conti sono aggiornati in tutta l'app.",
      });
    } catch (e) {
      toast.error("Errore nel salvataggio");
    }
  };

  const handleAddAccount = () => {
    const clean = newAccountName.trim();
    if (!clean) return;
    const current = settings.accounts || DEFAULT_ACCOUNTS;
    if (current.some((a) => a.toLowerCase() === clean.toLowerCase())) {
      toast.error("Questo conto esiste già.");
      return;
    }
    setSettings({ ...settings, accounts: [...current, clean] });
    setNewAccountName('');
  };

  const handleRemoveAccount = (accName) => {
    const current = settings.accounts || DEFAULT_ACCOUNTS;
    if (current.length <= 1) {
      toast.error("Devi mantenere almeno un conto.");
      return;
    }
    setSettings({ ...settings, accounts: current.filter((a) => a !== accName) });
  };

  const handleRunMigrationCheck = async () => {
    setMigrating(true);
    try {
      const report = await runStep4MigrationAndVerify();
      setMigrationReport(report);
      if (report.integrityOk) {
        toast.success("Verifica integrità superata!", {
          description: `${report.afterCount} movimenti verificati, somma € ${report.afterSum.toLocaleString('it-IT', { minimumFractionDigits: 2 })}.`,
        });
      } else {
        toast.error("Discrepanza rilevata nella verifica.");
      }
    } catch (e) {
      toast.error("Errore durante la migrazione/verifica.");
    } finally {
      setMigrating(false);
    }
  };

  // --- ESPORTA TUTTO (JSON completo + CSV movimenti) ---
  const handleExportAll = async () => {
    setExporting(true);
    try {
      const res = await exportAllDataAndDownload(getAuthorName(activeUser), activeUser?.uid || userId);
      toast.success("Esportazione completata!", {
        description: `Scaricati JSON completo (${res.counts.transactions} mov., ${res.counts.checkins} check-in, ${res.counts.planned_trips} viaggi) e CSV movimenti.`,
      });
    } catch (err) {
      console.error("Errore esportazione:", err);
      toast.error("Errore durante l'esportazione.");
    } finally {
      setExporting(false);
    }
  };

  // --- IMPORTA JSON (anteprima + conferma) ---
  const handleSelectBackupFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const preview = parseBackupJson(text);
      setImportPreview({ ...preview, filename: file.name });
    } catch (err) {
      toast.error(err.message || "File backup non valido.");
      setImportPreview(null);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!importPreview?.raw) return;
    setImportingJson(true);
    try {
      const totalOps = await restoreBackupJson(importPreview.raw, activeUser?.uid || userId);
      toast.success(`Ripristino completato (${totalOps} documenti aggiornati)!`);
      setImportPreview(null);
    } catch (err) {
      console.error("Errore ripristino JSON:", err);
      toast.error("Errore durante il ripristino del backup.");
    } finally {
      setImportingJson(false);
    }
  };

  const toggleCategory = (catId) => {
    const current = settings.happinessCategories;
    if (current.includes(catId)) {
      setSettings({ ...settings, happinessCategories: current.filter((c) => c !== catId) });
    } else {
      setSettings({ ...settings, happinessCategories: [...current, catId] });
    }
  };

  if (loading) return <div className="p-10 text-center font-bold">Caricamento...</div>;

  const pendingMigrationCount = transactions.filter((t) => needsStep4Migration(t)).length;

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      <header className="flex justify-between items-end">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2"><SectionIcon section="impostazioni" variant={brand?.sectionIcons?.impostazioni} size={24} color="var(--bc-accent)" /> {getSectionName(brand, "impostazioni")}</h2>
          <p className="text-slate-500 text-xs font-medium">Account: <strong className="text-slate-900">{getAuthorName(activeUser)}</strong></p>
          <LastUpdatedBar items={settings} />
        </div>
        <Button onClick={saveSettings} className="rounded-2xl bg-slate-900 px-6 font-bold h-12">
          <Save className="mr-2" size={18} /> Salva
        </Button>
      </header>

      {/* PROFILO UTENTE: NOME VISUALIZZATO */}
      <Card
        id="settings-profile-card"
        data-testid="settings-profile-card"
        className="border border-slate-200 shadow-xl rounded-[2.5rem] bg-white"
      >
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
            <UserCheck size={20} style={{ color: "var(--bc-accent)" }} />
            Profilo & Nome visualizzato
          </CardTitle>
          <p className="text-xs text-slate-500">
            Questo nome compare ovunque nell'app ("da ...", nella sidebar e nei riepiloghi). Se lasciato vuoto, viene usata la parte prima della @ dell'email con l'iniziale maiuscola.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={handleSaveDisplayName} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5 space-y-1">
              <Label htmlFor="settings-display-name" className="text-xs font-black uppercase text-slate-400">
                Nome visualizzato
              </Label>
              <Input
                id="settings-display-name"
                data-testid="settings-display-name"
                name="displayName"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                placeholder="Es. Gioele"
                className="h-11 rounded-xl font-black text-sm"
              />
            </div>
            <div className="sm:col-span-4 space-y-1">
              <Label className="text-xs font-black uppercase text-slate-400">
                Email account
              </Label>
              <Input
                readOnly
                value={activeUser?.email || ""}
                className="h-11 rounded-xl text-xs font-semibold opacity-75"
              />
            </div>
            <div className="sm:col-span-3">
              <Button
                id="btn-save-display-name"
                data-testid="btn-save-display-name"
                type="submit"
                disabled={savingProfile}
                className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-black"
              >
                <Save size={14} className="mr-1.5" />
                {savingProfile ? "Salvataggio..." : "Salva nome"}
              </Button>
            </div>
          </form>
          {profileConfirm && (
            <p
              id="profile-save-confirmation"
              data-testid="profile-save-confirmation"
              role="status"
              className="text-xs font-black text-emerald-600 flex items-center gap-1.5"
            >
              <CheckCircle2 size={14} /> {profileConfirm}
            </p>
          )}
        </CardContent>
      </Card>

      <ImpostazioniBrand user={activeUser} brand={brand} />

      <ImpostazioniParametri user={activeUser} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* BUDGET MENSILE UNICO */}
        <Card className="border-none shadow-xl rounded-[2.5rem]">
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl"><Target size={20} /></div>
            <CardTitle className="text-lg">Budget Mensile</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase text-slate-400">
                Limite unico di spesa mensile (€) — mese di calendario
              </Label>
              <Input 
                type="number" 
                value={settings.monthlyBudget ?? ''} 
                onChange={(e) => setSettings({ ...settings, monthlyBudget: e.target.value === '' ? '' : parseFloat(e.target.value) })}
                className="rounded-2xl border-slate-100 h-14 text-xl font-black"
              />
            </div>
          </CardContent>
        </Card>

        {/* ELENCO CONTI MODIFICABILE */}
        <Card className="border-none shadow-xl rounded-[2.5rem]">
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl"><Wallet size={20} /></div>
            <CardTitle className="text-lg">Conti</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {(settings.accounts || DEFAULT_ACCOUNTS).map((acc) => (
                <Badge
                  key={acc}
                  className="bg-slate-100 text-slate-800 hover:bg-slate-200 border-none px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-2"
                >
                  {acc}
                  <Trash2
                    size={12}
                    className="cursor-pointer text-slate-400 hover:text-rose-500"
                    onClick={() => handleRemoveAccount(acc)}
                  />
                </Badge>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Nuovo conto (es. Intesa, Satispay)"
                value={newAccountName}
                onChange={(e) => setNewAccountName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddAccount())}
                className="rounded-xl bg-slate-50 border-none h-11 text-xs font-bold"
              />
              <Button
                type="button"
                onClick={handleAddAccount}
                className="rounded-xl bg-slate-900 h-11 px-4 font-bold"
              >
                <Plus size={16} />
              </Button>
            </div>
            <p className="text-[10px] text-slate-400 font-medium">
              Dopo aver aggiunto o rimosso un conto, clicca "Salva" in alto.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* BACKUP: ESPORTA TUTTO & IMPORTA JSON (STEP 16) */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Database size={20} className="text-blue-600" />
            Backup, Esporta e Importa
          </CardTitle>
          <p className="text-xs text-slate-500">
            Scarica un backup completo (JSON con movimenti, fissi, conti, parametri, check-in, viaggi, allegati come link e buste + CSV movimenti) oppure ripristina un JSON salvato.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Button
              id="btn-esporta-tutto"
              type="button"
              onClick={handleExportAll}
              disabled={exporting}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold h-11 px-5"
            >
              <Download size={16} className="mr-2" />
              {exporting ? "Esportazione..." : "Esporta tutto (JSON + CSV)"}
            </Button>

            <input
              ref={fileInputRef}
              id="input-importa-json"
              type="file"
              accept=".json,application/json"
              onChange={handleSelectBackupFile}
              className="hidden"
            />
            <Button
              id="btn-importa-json"
              type="button"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={importingJson}
              className="rounded-xl font-bold h-11 px-5 border-slate-200"
            >
              <Upload size={16} className="mr-2 text-blue-600" />
              Importa JSON
            </Button>
          </div>

          {/* ANTEPRIMA E CONFERMA RIPRISTINO JSON */}
          {importPreview && (
            <div className="p-5 rounded-2xl bg-amber-50 border-2 border-amber-200 space-y-3 animate-in fade-in duration-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-black text-amber-950">
                    Anteprima ripristino: {importPreview.filename}
                  </p>
                  <p className="text-[11px] font-semibold text-amber-800 mt-0.5">
                    Esportato il{' '}
                    {importPreview.exportedAt
                      ? new Date(importPreview.exportedAt).toLocaleString('it-IT')
                      : '—'}{' '}
                    da {importPreview.exportedBy}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 bg-white rounded-xl border border-amber-100">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">Movimenti</span>
                  <span className="font-black text-slate-900">{importPreview.counts.transactions}</span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-amber-100">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">Fissi / Conti</span>
                  <span className="font-black text-slate-900">
                    {importPreview.counts.subscriptions} / {importPreview.counts.pacs}
                  </span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-amber-100">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">Check-in / Viaggi</span>
                  <span className="font-black text-slate-900">
                    {importPreview.counts.checkins} / {importPreview.counts.planned_trips + importPreview.counts.vacations}
                  </span>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-amber-100">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">Parametri / Buste</span>
                  <span className="font-black text-slate-900">{importPreview.counts.settingsDocs} doc</span>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <Button
                  type="button"
                  onClick={handleConfirmRestore}
                  disabled={importingJson}
                  className="flex-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs uppercase"
                >
                  {importingJson ? "Ripristino in corso..." : "Conferma ripristino"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setImportPreview(null)}
                  disabled={importingJson}
                  className="rounded-xl font-bold text-xs bg-white"
                >
                  Annulla
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* VERIFICA MIGRAZIONE STEP 4 */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
        <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-slate-100 text-slate-700 rounded-xl"><Database size={20} /></div>
            <div>
              <CardTitle className="text-base font-black">Migrazione & Integrità Movimenti (Step 4)</CardTitle>
              <p className="text-xs text-slate-500">
                Verifica non distruttiva su conteggio e somma importi di tutti i movimenti.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={handleRunMigrationCheck}
            disabled={migrating}
            className="rounded-xl font-bold text-xs"
          >
            <RefreshCw size={14} className={`mr-2 ${migrating ? 'animate-spin' : ''}`} />
            {migrating ? "Verifica..." : pendingMigrationCount > 0 ? `Migra (${pendingMigrationCount})` : "Ri-verifica"}
          </Button>
        </CardHeader>
        <CardContent>
          {migrationReport ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="p-3 bg-slate-50 rounded-2xl">
                <p className="text-[9px] font-black uppercase text-slate-400">Conteggio Prima / Dopo</p>
                <p className="text-sm font-black text-slate-900 mt-1">
                  {migrationReport.beforeCount} → {migrationReport.afterCount}
                </p>
              </div>
              <div className="p-3 bg-slate-50 rounded-2xl">
                <p className="text-[9px] font-black uppercase text-slate-400">Somma Prima / Dopo</p>
                <p className="text-sm font-black text-slate-900 mt-1">
                  € {Number(migrationReport.beforeSum || 0).toLocaleString('it-IT', { minimumFractionDigits: 2 })} → € {Number(migrationReport.afterSum || 0).toLocaleString('it-IT', { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="p-3 bg-slate-50 rounded-2xl">
                <p className="text-[9px] font-black uppercase text-slate-400">Migrati nell'ultimo run</p>
                <p className="text-sm font-black text-slate-900 mt-1">{migrationReport.migratedCount}</p>
              </div>
              <div className={`p-3 rounded-2xl ${migrationReport.integrityOk ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                <p className="text-[9px] font-black uppercase opacity-70">Stato Integrità</p>
                <p className="text-sm font-black mt-1 flex items-center gap-1">
                  <CheckCircle2 size={14} /> {migrationReport.integrityOk ? "OK (0 persi)" : "Controllare"}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {pendingMigrationCount > 0
                ? `${pendingMigrationCount} movimenti in attesa di migrazione automatica. Clicca "Migra" per eseguire subito e vedere il report.`
                : `Tutti i ${transactions.length} movimenti sono già aggiornati. Clicca "Ri-verifica" per salvare il report di integrità.`}
            </p>
          )}
        </CardContent>
      </Card>

      {/* VOCE CHIUSA "EXTRA" */}
      <div className="bg-white rounded-[2.5rem] shadow-xl border border-slate-100 overflow-hidden">
        <button
          type="button"
          onClick={() => setIsExtraOpen((prev) => !prev)}
          className="w-full p-6 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="p-2 bg-slate-100 text-slate-600 rounded-xl">
              <Sparkles size={20} />
            </div>
            <div>
              <p className="text-lg font-black text-slate-900">Extra</p>
              <p className="text-xs text-slate-500 font-medium">
                Trofei, Obiettivi/Wishlist, Voti S/A/B/C, Widget Felicità, No Spend Days e Costellazione Acquisti
              </p>
            </div>
          </div>
          {isExtraOpen ? (
            <ChevronDown size={20} className="text-slate-400" />
          ) : (
            <ChevronRight size={20} className="text-slate-400" />
          )}
        </button>

        {isExtraOpen && (
          <div className="px-6 pb-6 pt-2 space-y-6 border-t border-slate-100">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenTab && onOpenTab('obiettivi')}
                className="h-14 rounded-2xl justify-start px-5 font-bold border-slate-200 hover:bg-slate-50"
              >
                <Target size={18} className="mr-3 text-blue-600" />
                Apri Obiettivi / Wishlist
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenTab && onOpenTab('trofei')}
                className="h-14 rounded-2xl justify-start px-5 font-bold border-slate-200 hover:bg-slate-50"
              >
                <Award size={18} className="mr-3 text-amber-500" />
                Apri Sala Trofei
              </Button>
            </div>

            <label className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100 cursor-pointer">
              <div>
                <p className="text-sm font-bold text-slate-900">Mostra widget e grafici extra</p>
                <p className="text-xs text-slate-500">
                  Riattiva Voto Giornata, No Spend Days, Qualità Spesa (Dashboard) e Costellazione Acquisti (Analisi). Ricordati di cliccare "Salva".
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(settings.showExtraWidgets)}
                onChange={(e) => setSettings({ ...settings, showExtraWidgets: e.target.checked })}
                className="h-5 w-5 accent-slate-900 rounded cursor-pointer ml-4"
              />
            </label>

            <Card className="border border-slate-100 shadow-sm rounded-[2rem]">
              <CardHeader className="flex flex-row items-center gap-3 pb-2">
                <div className="p-2 bg-pink-50 text-pink-600 rounded-xl"><Heart size={20} /></div>
                <CardTitle className="text-lg">Widget Felicità</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Label className="text-[10px] font-black uppercase text-slate-400">Categorie considerate "Svago"</Label>
                <div className="flex flex-wrap gap-2 mb-4">
                  {settings.happinessCategories.map((cat) => (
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
                    {AVAILABLE_CATEGORIES.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CardContent>
            </Card>

            <Card className="border border-slate-100 shadow-sm rounded-[2rem]">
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
                    onChange={(v) => setSettings({ ...settings, votoSoglie: { ...settings.votoSoglie, S: v } })}
                  />
                  <SogliaInput 
                    label="Voto A (Ottimo)" 
                    desc="Moltiplicatore media (es 0.8):" 
                    val={settings.votoSoglie.A}
                    unit="x"
                    onChange={(v) => setSettings({ ...settings, votoSoglie: { ...settings.votoSoglie, A: v } })}
                  />
                  <SogliaInput 
                    label="Voto B (Buono)" 
                    desc="Moltiplicatore media (es 1.2):" 
                    val={settings.votoSoglie.B}
                    unit="x"
                    onChange={(v) => setSettings({ ...settings, votoSoglie: { ...settings.votoSoglie, B: v } })}
                  />
                  <SogliaInput 
                    label="Voto C (Allarme)" 
                    desc="Limite critico (es. 1.5):" 
                    val={settings.votoSoglie.C || 1.5}
                    unit="x"
                    onChange={(v) => setSettings({ ...settings, votoSoglie: { ...settings.votoSoglie, C: v } })}
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        )}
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
