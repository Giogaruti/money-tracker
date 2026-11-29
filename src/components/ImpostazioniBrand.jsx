import React, { useState, useEffect, useMemo } from "react";
import { db } from "../firebase/config";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Palette, Save, RotateCcw, CheckCircle2, History } from "lucide-react";
import {
  MAIN_ICON_VARIANTS,
  SECTION_ICON_VARIANTS,
  createInitialBrand,
  mergeBrandWithDefaults,
  saveBrand,
  applyBrandToDocument,
  formatBrandHistoryLine,
} from "../utils/brandUtils";
import { BrandLogo, SectionIcon } from "./BrandIcons";

export default function ImpostazioniBrand({ user, brand: currentBrand }) {
  const [form, setForm] = useState(() => mergeBrandWithDefaults(currentBrand));
  const [saving, setSaving] = useState(false);
  const [confirmation, setConfirmation] = useState("");

  useEffect(() => {
    if (currentBrand) {
      setForm(mergeBrandWithDefaults(currentBrand));
    }
  }, [currentBrand]);

  const historyLine = useMemo(() => formatBrandHistoryLine(form), [form]);

  const updateForm = (updater) => {
    setForm((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      // Anteprima live immediata su tutta l'app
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
      const line = formatBrandHistoryLine(saved);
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
      const line = formatBrandHistoryLine(saved);
      setConfirmation(`Ripristinati i valori iniziali di Basecamp. ${line || ""}`);
      toast.success("Brand ripristinato ai valori iniziali Basecamp!");
    } catch (err) {
      console.error("Errore ripristino brand:", err);
      toast.error("Errore durante il ripristino.");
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
            Nome dell'app, colori del tema, logo principale e icone delle sezioni (salvati su Firebase).
          </p>
          {historyLine && (
            <p
              id="brand-last-updated"
              data-testid="brand-last-updated"
              className="text-[11px] font-bold flex items-center gap-1.5 pt-0.5"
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

        {/* NOME APP + ANTEPRIMA */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <div className="space-y-1.5">
            <Label htmlFor="brand-app-name" className="text-[10px] font-black uppercase text-slate-400">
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
            <BrandLogo
              variant={form.mainIcon}
              size={36}
              accentColor={form.accentColor}
              bgColor={form.bgColor}
            />
            <div>
              <p className="text-base font-black tracking-tight" style={{ color: form.textColor }}>
                {form.appName || "Basecamp"}
              </p>
              <p className="text-[10px] font-bold text-slate-400">
                Anteprima logo e titolo (favicon aggiornata automaticamente)
              </p>
            </div>
          </div>
        </div>

        {/* 3 SELETTORI COLORE */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { id: "brand-bg-color", key: "bgColor", label: "Colore di sfondo" },
            { id: "brand-text-color", key: "textColor", label: "Colore del testo" },
            { id: "brand-accent-color", key: "accentColor", label: "Colore di accento" },
          ].map((c) => (
            <div key={c.key} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <Label htmlFor={c.id} className="text-[10px] font-black uppercase text-slate-400">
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

        {/* ICONA PRINCIPALE (4 VARIANTI SVG) */}
        <div className="space-y-2">
          <Label className="text-[10px] font-black uppercase text-slate-400">
            Icona principale dell'app
          </Label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {MAIN_ICON_VARIANTS.map((v) => {
              const active = form.mainIcon === v.id;
              return (
                <button
                  key={v.id}
                  id={`brand-main-icon-${v.id}`}
                  data-testid={`brand-main-icon-${v.id}`}
                  type="button"
                  onClick={() => updateForm({ mainIcon: v.id })}
                  className={`p-3 rounded-2xl border-2 flex items-center gap-2.5 text-left min-h-[48px] transition-all ${
                    active ? "bc-selected-ring" : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <BrandLogo
                    variant={v.id}
                    size={28}
                    accentColor={form.accentColor}
                    bgColor={form.bgColor}
                  />
                  <span className="text-xs font-black">{v.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* NOMI E ICONE DELLE 6 SEZIONI (unica fonte per Home, barre e titoli) */}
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
                          <span className="text-[10px] font-bold">{v.label}</span>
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
