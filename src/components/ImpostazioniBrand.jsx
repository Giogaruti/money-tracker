import React, { useState, useEffect, useMemo, useRef } from "react";
import { db, storage } from "../firebase/config";
import { ref as storageRef, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Palette, Save, RotateCcw, CheckCircle2, History, Eye, ChevronDown, ChevronRight, Upload, Trash2 } from "lucide-react";
import {
  LOGO_VARIANTS,
  SECTION_ICON_VARIANTS,
  createInitialBrand,
  mergeBrandWithDefaults,
  saveBrand,
  applyBrandToDocument,
  formatBrandHistoryLine,
} from "../utils/brandUtils";
import { SectionIcon } from "./BrandIcons";
import Logo from "./Logo";
import { ANIMATION_LEVELS, getAnimationsPref, applyAnimationsPref } from "../utils/animationsPref";

export default function ImpostazioniBrand({ user, brand: currentBrand }) {
  const [form, setForm] = useState(() => mergeBrandWithDefaults(currentBrand));
  const [saving, setSaving] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [uploadingRaster, setUploadingRaster] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const rasterInputRef = useRef(null);

  useEffect(() => {
    if (currentBrand) {
      setForm(mergeBrandWithDefaults(currentBrand));
    }
  }, [currentBrand]);

  const historyLine = useMemo(() => formatBrandHistoryLine(form, user), [form, user]);

  const updateForm = (updater) => {
    setForm((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      applyBrandToDocument(next);
      return next;
    });
  };

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    setConfirmation("");
    try {
      const saved = await saveBrand(db, form, user, "Salvataggio Brand da #/impostazioni");
      setForm(saved);
      applyBrandToDocument(saved);
      const line = formatBrandHistoryLine(saved, user);
      setConfirmation(`Brand salvato e applicato a tutta l'app. ${line || ""}`);
      toast.success("Brand salvato!");
    } catch (err) {
      console.error("Errore salvataggio brand:", err);
      toast.error("Errore nel salvataggio del Brand.");
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    const def = createInitialBrand();
    updateForm(def);
    if (!user) return;
    setSaving(true);
    setConfirmation("");
    try {
      const saved = await saveBrand(db, def, user, "Ripristino valori iniziali Brand (Basecamp)");
      setForm(saved);
      applyBrandToDocument(saved);
      const line = formatBrandHistoryLine(saved, user);
      setConfirmation(`Ripristinati i valori iniziali di Basecamp (solo picco verde). ${line || ""}`);
      toast.success("Brand ripristinato ai valori iniziali Basecamp!");
    } catch (err) {
      console.error("Errore ripristino brand:", err);
      toast.error("Errore durante il ripristino.");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadRasterLogo = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingRaster(true);
    setConfirmation("");
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `users/${user.uid}/brand/logo_raster_${Date.now()}_${safeName}`;
      const fRef = storageRef(storage, path);
      await uploadBytes(fRef, file, { contentType: file.type || "image/png" });
      const url = await getDownloadURL(fRef);

      if (form.rasterLogoPath) {
        try {
          await deleteObject(storageRef(storage, form.rasterLogoPath));
        } catch {
          // ignore missing previous file
        }
      }

      const nextBrand = mergeBrandWithDefaults({
        ...form,
        rasterLogoUrl: url,
        rasterLogoPath: path,
      });
      const saved = await saveBrand(db, nextBrand, user, "Caricato logo raster");
      setForm(saved);
      applyBrandToDocument(saved);
      setConfirmation("Logo raster caricato e collegato a favicon e schermata Home.");
      toast.success("Logo raster salvato!");
    } catch (err) {
      console.error("Errore upload logo raster:", err);
      toast.error("Errore durante il caricamento del logo raster.");
    } finally {
      setUploadingRaster(false);
      if (rasterInputRef.current) rasterInputRef.current.value = "";
    }
  };

  const handleRemoveRasterLogo = async () => {
    if (!user) return;
    setSaving(true);
    try {
      if (form.rasterLogoPath) {
        try {
          await deleteObject(storageRef(storage, form.rasterLogoPath));
        } catch {
          // ignore
        }
      }
      const nextBrand = mergeBrandWithDefaults({
        ...form,
        rasterLogoUrl: "",
        rasterLogoPath: "",
      });
      const saved = await saveBrand(db, nextBrand, user, "Rimozione logo raster (ritorno a SVG)");
      setForm(saved);
      applyBrandToDocument(saved);
      setConfirmation("Logo raster rimosso: favicon ripristinata al logo SVG.");
      toast.success("Ripristinato logo SVG!");
    } catch (err) {
      console.error("Errore rimozione logo raster:", err);
      toast.error("Errore nella rimozione del logo raster.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      id="impostazioni-brand-card"
      data-testid="impostazioni-brand-card"
      className="border border-slate-200 shadow-xl rounded-[2.5rem] bg-white overflow-hidden"
    >
      <CardHeader className="pb-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100">
        <div className="space-y-1">
          <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Palette size={20} style={{ color: "var(--bc-accent)" }} />
            Brand e Interfaccia
          </CardTitle>
          <p className="text-xs text-slate-500">
            Nome dell'app, colori del tema, variante del logo Basecamp e icone delle sezioni.
          </p>
          {historyLine && (
            <p
              id="brand-last-updated"
              data-testid="brand-last-updated"
              className="text-xs font-bold flex items-center gap-1.5 pt-0.5"
              style={{ color: "var(--bc-accent)" }}
            >
              <History size={12} /> {historyLine}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            id="btn-brand-ripristina"
            data-testid="btn-brand-ripristina"
            type="button"
            variant="outline"
            disabled={saving}
            onClick={handleResetDefaults}
            className="rounded-xl text-xs font-bold min-h-[44px]"
          >
            <RotateCcw size={13} className="mr-1.5" /> Ripristina valori iniziali
          </Button>
          <Button
            id="btn-brand-salva"
            data-testid="btn-brand-salva"
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-black min-h-[44px] px-5"
          >
            <Save size={14} className="mr-1.5" />
            {saving ? "Salvataggio..." : "Salva brand"}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-6">
        {confirmation && (
          <div
            id="brand-save-confirmation"
            data-testid="brand-save-confirmation"
            role="status"
            className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-900 flex items-center gap-2"
          >
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            {confirmation}
          </div>
        )}

        {/* NOME APP + ANTEPRIMA LIVE */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <div className="space-y-1.5">
            <Label htmlFor="brand-app-name" className="text-xs font-black uppercase text-slate-400">
              Nome dell'app
            </Label>
            <Input
              id="brand-app-name"
              data-testid="brand-app-name"
              name="appName"
              value={form.appName}
              onChange={(e) => updateForm({ appName: e.target.value })}
              placeholder="Basecamp"
              className="h-11 bg-slate-50 border-slate-200 rounded-xl text-sm font-black"
            />
          </div>

          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-3">
            <Logo
              variant={form.logoVariant}
              size={34}
              color={form.accentColor}
              bgColor={form.bgColor}
              strokeWidth={form.logoStrokeWidth}
              peakGap={form.logoPeakGap}
              baseInset={form.logoBaseInset}
              alt="Basecamp"
            />
            <div>
              <p className="text-base font-black tracking-tight" style={{ color: form.textColor }}>
                {form.appName || "Basecamp"}
              </p>
              <p className="text-xs font-bold text-slate-400">
                Header, Home, Login e favicon sincronizzati
              </p>
            </div>
          </div>
        </div>

        {/* CONTROLLI TEMA ATLANTE (PASSO 5): densità movimento, motivo grafico, tavola Home */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3" data-testid="brand-atlas-theme-controls">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Label className="text-xs font-black uppercase text-slate-400">
                Tema Atlante — Movimento, Motivo e Tavola Home
              </Label>
              <p className="text-xs text-slate-500">
                Salvati insieme al brand senza modificare stipendio, PAC, budget o altri parametri.
              </p>
            </div>
            <span className="text-xs font-bold text-emerald-400" data-testid="brand-atlas-live-preview">
              Anteprima: {form.motionDensity || "normale"} · {form.motif || "contours"} · {form.homePlate || "atlante"}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor="brand-motion-density" className="text-xs font-bold text-slate-500">
                Densità del movimento
              </Label>
              <select
                id="brand-motion-density"
                data-testid="brand-motion-density"
                value={form.motionDensity || "normale"}
                onChange={(e) => updateForm({ motionDensity: e.target.value })}
                className="w-full h-10 px-3 rounded-xl text-xs font-bold"
              >
                <option value="normale">Normale</option>
                <option value="ridotta">Ridotta</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="brand-motif" className="text-xs font-bold text-slate-500">
                Motivo grafico
              </Label>
              <select
                id="brand-motif"
                data-testid="brand-motif"
                value={form.motif || "contours"}
                onChange={(e) => updateForm({ motif: e.target.value })}
                className="w-full h-10 px-3 rounded-xl text-xs font-bold"
              >
                <option value="contours">Isoipse</option>
                <option value="grid">Griglia cartografica</option>
                <option value="plain">Pulito</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="brand-home-plate" className="text-xs font-bold text-slate-500">
                Tavola della Home
              </Label>
              <select
                id="brand-home-plate"
                data-testid="brand-home-plate"
                value={form.homePlate || "atlante"}
                onChange={(e) => updateForm({ homePlate: e.target.value })}
                className="w-full h-10 px-3 rounded-xl text-xs font-bold"
              >
                <option value="atlante">Tavola I — Atlante</option>
                <option value="rotta">Tavola II — Rotta</option>
              </select>
            </div>
          </div>
        </div>

        {/* ANIMAZIONI (PREFERENZA LOCALE — PASSO 14) */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="brand-animations-pref">
          <div className="space-y-0.5">
            <Label htmlFor="brand-animations-select" className="text-xs font-black uppercase text-slate-400">
              Animazioni (preferenza locale)
            </Label>
            <p className="text-xs text-slate-500">
              Salvata in locale sul dispositivo (non scrive su Firestore). Rispetta sempre la riduzione del sistema.
            </p>
          </div>
          <select
            id="brand-animations-select"
            data-testid="brand-animations-select"
            defaultValue={getAnimationsPref()}
            onChange={(e) => applyAnimationsPref(e.target.value)}
            className="h-10 px-3 rounded-xl text-xs font-bold shrink-0"
          >
            {ANIMATION_LEVELS.map((lvl) => (
              <option key={lvl.id} value={lvl.id}>{lvl.label}</option>
            ))}
          </select>
        </div>

        {/* 3 SELETTORI COLORE */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { id: "brand-bg-color", key: "bgColor", label: "Colore di sfondo" },
            { id: "brand-text-color", key: "textColor", label: "Colore del testo" },
            { id: "brand-accent-color", key: "accentColor", label: "Colore di accento" },
          ].map((c) => (
            <div key={c.key} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <Label htmlFor={c.id} className="text-xs font-black uppercase text-slate-400">
                {c.label}
              </Label>
              <div className="flex items-center gap-2">
                <input
                  id={c.id}
                  data-testid={c.id}
                  name={c.key}
                  type="color"
                  value={form[c.key]}
                  onChange={(e) => updateForm({ [c.key]: e.target.value })}
                  className="h-10 w-12 rounded-xl border border-slate-300 cursor-pointer bg-transparent p-0.5 shrink-0"
                />
                <Input
                  value={form[c.key]}
                  onChange={(e) => updateForm({ [c.key]: e.target.value })}
                  className="h-10 bg-white border-slate-200 rounded-xl text-xs font-mono font-bold"
                />
              </div>
            </div>
          ))}
        </div>

        {/* VARIANTE LOGO PRINCIPALE BASECAMP */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-black uppercase text-slate-400">
              Variante logo Basecamp
            </Label>
            <button
              id="btn-toggle-logo-preview"
              data-testid="btn-toggle-logo-preview"
              type="button"
              aria-expanded={isPreviewOpen}
              onClick={() => setIsPreviewOpen((prev) => !prev)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-black bc-tab-inactive flex items-center gap-1.5"
            >
              <Eye size={14} />
              Anteprima logo (16px, 32px, header, login)
              {isPreviewOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {LOGO_VARIANTS.map((v) => {
              const active = form.logoVariant === v.id;
              return (
                <button
                  key={v.id}
                  id={`brand-logo-variant-${v.id}`}
                  data-testid={`brand-logo-variant-${v.id}`}
                  type="button"
                  onClick={() => updateForm({ logoVariant: v.id, mainIcon: v.id })}
                  className={`p-3.5 rounded-2xl border-2 flex items-center gap-3 text-left min-h-[54px] transition-all ${
                    active ? "bc-selected-ring" : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <Logo
                    variant={v.id}
                    size={30}
                    color={form.accentColor}
                    bgColor={form.bgColor}
                    strokeWidth={form.logoStrokeWidth}
                    peakGap={form.logoPeakGap}
                    baseInset={form.logoBaseInset}
                    alt="Basecamp"
                  />
                  <span className="text-xs font-black">{v.label}</span>
                </button>
              );
            })}
          </div>

          {isPreviewOpen && (
            <div
              id="brand-logo-preview-box"
              data-testid="brand-logo-preview-box"
              className="p-4 rounded-3xl bg-slate-50 border border-slate-200 space-y-4 mt-2"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-2xl bg-white border border-slate-200 text-xs">
                <label className="space-y-1">
                  <span className="font-bold text-slate-500 block">
                    Distanza cime ({form.logoPeakGap >= 0 ? `+${form.logoPeakGap}` : form.logoPeakGap})
                  </span>
                  <input
                    type="range"
                    min="-2"
                    max="2"
                    step="0.5"
                    value={form.logoPeakGap}
                    onChange={(e) => updateForm({ logoPeakGap: Number(e.target.value) })}
                    className="w-full accent-emerald-400"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-slate-500 block">
                    Accorcia base ({form.logoBaseInset})
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="5"
                    step="0.5"
                    value={form.logoBaseInset}
                    onChange={(e) => updateForm({ logoBaseInset: Number(e.target.value) })}
                    className="w-full accent-emerald-400"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-slate-500 block">
                    Spessore linea ({form.logoStrokeWidth}px)
                  </span>
                  <input
                    type="range"
                    min="1.8"
                    max="3.4"
                    step="0.2"
                    value={form.logoStrokeWidth}
                    onChange={(e) => updateForm({ logoStrokeWidth: Number(e.target.value) })}
                    className="w-full accent-emerald-400"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {LOGO_VARIANTS.map((v) => (
                  <div
                    key={v.id}
                    data-testid={`logo-preview-variant-${v.id}`}
                    className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3"
                  >
                    <p className="text-xs font-black uppercase text-slate-800">{v.label}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div
                        style={{ backgroundColor: form.bgColor || "#0e1116", color: form.textColor || "#eef4f8" }}
                        className="p-3 rounded-2xl border border-slate-700 space-y-2.5"
                      >
                        <p className="text-xs font-bold opacity-70">Sfondo scuro</p>
                        <div className="flex items-center gap-4">
                          <div className="flex flex-col items-center gap-1">
                            <Logo
                              variant={v.id}
                              size={16}
                              color={form.accentColor}
                              bgColor={form.bgColor}
                              strokeWidth={form.logoStrokeWidth}
                              peakGap={form.logoPeakGap}
                              baseInset={form.logoBaseInset}
                              alt="Basecamp"
                            />
                            <span className="text-xs opacity-75">16px</span>
                          </div>
                          <div className="flex flex-col items-center gap-1">
                            <Logo
                              variant={v.id}
                              size={32}
                              color={form.accentColor}
                              bgColor={form.bgColor}
                              strokeWidth={form.logoStrokeWidth}
                              peakGap={form.logoPeakGap}
                              baseInset={form.logoBaseInset}
                              alt="Basecamp"
                            />
                            <span className="text-xs opacity-75">32px</span>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-white/10">
                          <span className="text-xs opacity-70 block mb-1">Header (30px)</span>
                          <div className="flex items-center gap-2">
                            <Logo
                              variant={v.id}
                              size={30}
                              color={form.accentColor}
                              bgColor={form.bgColor}
                              strokeWidth={form.logoStrokeWidth}
                              peakGap={form.logoPeakGap}
                              baseInset={form.logoBaseInset}
                              alt="Basecamp"
                            />
                            <span className="text-sm font-black">{form.appName || "Basecamp"}</span>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-white/10 flex flex-col items-center text-center">
                          <span className="text-xs opacity-70 mb-1">Login (52px)</span>
                          <Logo
                            variant={v.id}
                            size={52}
                            color={form.accentColor}
                            bgColor={form.bgColor}
                            strokeWidth={form.logoStrokeWidth}
                            peakGap={form.logoPeakGap}
                            baseInset={form.logoBaseInset}
                            alt="Basecamp"
                          />
                        </div>
                      </div>

                      <div
                        style={{ backgroundColor: "#ffffff", color: "#0f172a" }}
                        className="p-3 rounded-2xl border border-slate-300 space-y-2.5"
                      >
                        <p className="text-xs font-bold text-slate-500">Sfondo chiaro</p>
                        <div className="flex items-center gap-4">
                          <div className="flex flex-col items-center gap-1">
                            <Logo
                              variant={v.id}
                              size={16}
                              color={form.accentColor}
                              bgColor={form.bgColor}
                              strokeWidth={form.logoStrokeWidth}
                              peakGap={form.logoPeakGap}
                              baseInset={form.logoBaseInset}
                              alt="Basecamp"
                            />
                            <span className="text-xs text-slate-500">16px</span>
                          </div>
                          <div className="flex flex-col items-center gap-1">
                            <Logo
                              variant={v.id}
                              size={32}
                              color={form.accentColor}
                              bgColor={form.bgColor}
                              strokeWidth={form.logoStrokeWidth}
                              peakGap={form.logoPeakGap}
                              baseInset={form.logoBaseInset}
                              alt="Basecamp"
                            />
                            <span className="text-xs text-slate-500">32px</span>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-slate-200">
                          <span className="text-xs text-slate-500 block mb-1">Header (30px)</span>
                          <div className="flex items-center gap-2">
                            <Logo
                              variant={v.id}
                              size={30}
                              color={form.accentColor}
                              bgColor={form.bgColor}
                              strokeWidth={form.logoStrokeWidth}
                              peakGap={form.logoPeakGap}
                              baseInset={form.logoBaseInset}
                              alt="Basecamp"
                            />
                            <span className="text-sm font-black text-slate-900">{form.appName || "Basecamp"}</span>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-slate-200 flex flex-col items-center text-center">
                          <span className="text-xs text-slate-500 mb-1">Login (52px)</span>
                          <Logo
                            variant={v.id}
                            size={52}
                            color={form.accentColor}
                            bgColor={form.bgColor}
                            strokeWidth={form.logoStrokeWidth}
                            peakGap={form.logoPeakGap}
                            baseInset={form.logoBaseInset}
                            alt="Basecamp"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* LOGO RASTER OPZIONALE */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="space-y-0.5">
            <Label htmlFor="brand-raster-upload" className="text-xs font-black uppercase text-slate-500">
              Logo raster (opzionale — per schermata Home / condivisione)
            </Label>
            <p className="text-xs text-slate-500">
              {form.rasterLogoUrl
                ? "Logo raster attivo per favicon e schermata Home. Nell'app resta attivo il logo SVG."
                : "Nessun file raster caricato: la favicon usa automaticamente il logo SVG."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={rasterInputRef}
              id="brand-raster-upload"
              data-testid="brand-raster-upload"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleUploadRasterLogo}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              disabled={uploadingRaster}
              onClick={() => rasterInputRef.current?.click()}
              className="rounded-xl text-xs font-bold min-h-[44px]"
            >
              <Upload size={13} className="mr-1.5" />
              {uploadingRaster ? "Caricamento..." : "Carica PNG/WebP"}
            </Button>
            {form.rasterLogoUrl && (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={handleRemoveRasterLogo}
                className="rounded-xl text-xs font-bold min-h-[44px] text-rose-500"
              >
                <Trash2 size={13} className="mr-1.5" /> Usa SVG
              </Button>
            )}
          </div>
        </div>

        {/* NOMI E ICONE DELLE 6 SEZIONI */}
        <div className="space-y-3">
          <Label className="text-xs font-black uppercase text-slate-400">
            Nomi e icone delle sezioni (Home, barre di navigazione e titoli)
          </Label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {Object.entries(SECTION_ICON_VARIANTS).map(([secKey, meta]) => {
              const currentVar = form.sectionIcons?.[secKey] || meta.variants[0].id;
              const currentName = form.sectionNames?.[secKey] ?? meta.label;
              return (
                <div
                  key={secKey}
                  className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor={`brand-sec-name-${secKey}`}
                      className="text-xs font-black uppercase text-slate-500 shrink-0"
                    >
                      Nome sezione
                    </Label>
                    <Input
                      id={`brand-sec-name-${secKey}`}
                      data-testid={`brand-sec-name-${secKey}`}
                      value={currentName}
                      onChange={(e) =>
                        updateForm((prev) => ({
                          ...prev,
                          sectionNames: {
                            ...(prev.sectionNames || {}),
                            [secKey]: e.target.value,
                          },
                        }))
                      }
                      className="h-9 max-w-[190px] bg-white border-slate-200 rounded-xl text-xs font-black"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {meta.variants.map((v) => {
                      const active = currentVar === v.id;
                      return (
                        <button
                          key={v.id}
                          id={`brand-sec-${secKey}-${v.id}`}
                          data-testid={`brand-sec-${secKey}-${v.id}`}
                          type="button"
                          onClick={() =>
                            updateForm((prev) => ({
                              ...prev,
                              sectionIcons: {
                                ...(prev.sectionIcons || {}),
                                [secKey]: v.id,
                              },
                            }))
                          }
                          className={`p-2 rounded-xl border-2 flex flex-col items-center justify-center gap-1 min-h-[52px] transition-all ${
                            active ? "bc-selected-ring" : "border-slate-200 bg-white"
                          }`}
                        >
                          <SectionIcon
                            section={secKey}
                            variant={v.id}
                            size={18}
                            color={active ? form.accentColor : "currentColor"}
                          />
                          <span className="text-xs font-bold">{v.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

