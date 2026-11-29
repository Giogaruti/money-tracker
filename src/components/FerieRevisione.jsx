import React, { useState, useMemo } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import { doc, setDoc, collection, addDoc, Timestamp } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  ClipboardCheck,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  CalendarClock,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import { FERIE_CATEGORIES_META } from "../utils/ferieUtils";
import { computeBancaOreState, formatOre } from "../utils/bancaOreUtils";

const ITALIAN_MONTHS = {
  gennaio: 0, febbraio: 1, marzo: 2, aprile: 3, maggio: 4, giugno: 5,
  luglio: 6, agosto: 7, settembre: 8, ottobre: 9, novembre: 10, dicembre: 11,
};

function resolveExpiryDate(scadenzaText, selectedYear) {
  const s = String(scadenzaText || "").toLowerCase().trim();
  if (!s || s.includes("nessuna")) return null;
  const fullMatch = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (fullMatch) {
    return new Date(Number(fullMatch[3]), Number(fullMatch[2]) - 1, Number(fullMatch[1]), 23, 59, 59);
  }
  const shortMatch = s.match(/(\d{1,2})\/(\d{1,2})/);
  if (shortMatch) {
    return new Date(Number(selectedYear), Number(shortMatch[2]) - 1, Number(shortMatch[1]), 23, 59, 59);
  }
  for (const [mName, mIdx] of Object.entries(ITALIAN_MONTHS)) {
    const m = s.match(new RegExp(`${mName}\\s+(\\d{4})`, "i"));
    if (m) return new Date(Number(m[1]), mIdx + 1, 0, 23, 59, 59);
  }
  return null;
}

const CHECKLIST_ITEMS = [
  {
    id: "rev-check-assenze",
    key: "assenze",
    label: "1. Nuove assenze verificate e registrate (Pianificato → Fatto se già godute)",
  },
  {
    id: "rev-check-straordinario",
    key: "straordinario",
    label: "2. Nuovo straordinario / supplementare controllato sul cartellino aziendale",
  },
  {
    id: "rev-check-saldi",
    key: "saldi",
    label: "3. Saldi app confrontati con il cartellino aziendale (ferie, ex festività, art. 39, banca ore)",
  },
  {
    id: "rev-check-scadenze",
    key: "scadenze",
    label: "4. Scadenze entro 2 mesi e limiti di riporto controllati",
  },
];

export default function FerieRevisione({
  records = [],
  config,
  bancaOreDoc,
  selectedYear,
}) {
  const auth = getAuth();
  const user = auth.currentUser;

  const [checks, setChecks] = useState({
    assenze: false,
    straordinario: false,
    saldi: false,
    scadenze: false,
  });

  // Allineamento al cartellino (Step 20)
  const [cartellinoInput, setCartellinoInput] = useState("");
  const [cartellinoDate, setCartellinoDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [aligning, setAligning] = useState(false);
  const [confirmationMsg, setConfirmationMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [noteRevisione, setNoteRevisione] = useState("");

  const bancaOreState = useMemo(
    () => computeBancaOreState(bancaOreDoc, records),
    [bancaOreDoc, records]
  );

  // Calcola saldi sintetici e scadenze entro 2 mesi per l'anno selezionato
  const summaryData = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const twoMonths = new Date(today);
    const sogliaMesi = config?.sogliaAvvisoScadenzaMesi ?? null;
    if (sogliaMesi !== null) twoMonths.setMonth(twoMonths.getMonth() + Number(sogliaMesi));

    const yearRecords = records.filter((r) =>
      String(r.data || "").startsWith(String(selectedYear))
    );
    const yearDotazioni = config?.anni?.[selectedYear]?.dotazioni || {};
    const scadenzeMap = config?.scadenze || {};

    const categoriesSummary = [];
    const expiringSoon = [];

    FERIE_CATEGORIES_META.forEach((cat) => {
      if (cat.isBancaOre || !cat.consuma) return;
      const rawDot = yearDotazioni[cat.id]?.valore;
      const hasDot =
        rawDot !== "" && rawDot !== null && rawDot !== undefined && Number.isFinite(Number(rawDot));
      const dotazione = hasDot ? Number(rawDot) : null;

      const catRecs = yearRecords.filter((r) => r.categoria === cat.id);
      const usato =
        Math.round(
          catRecs
            .filter((r) => r.stato === "Fatto")
            .reduce((s, r) => s + (Number(r.quantita) || 0), 0) * 100
        ) / 100;
      const pianificato =
        Math.round(
          catRecs
            .filter((r) => r.stato === "Pianificato")
            .reduce((s, r) => s + (Number(r.quantita) || 0), 0) * 100
        ) / 100;

      const dispOggi = dotazione !== null ? Math.round((dotazione - usato) * 100) / 100 : null;
      const residuo =
        dotazione !== null ? Math.round((dotazione - usato - pianificato) * 100) / 100 : null;

      const scadText = scadenzeMap[cat.id]?.scadenza || cat.defaultScadenza;
      const expDate = resolveExpiryDate(scadText, selectedYear);

      if (residuo !== null && residuo > 0 && expDate && expDate >= today && expDate <= twoMonths) {
        expiringSoon.push(
          `${cat.nome}: restano ${residuo} ${cat.unita} (scadenza ${expDate.toLocaleDateString("it-IT")})`
        );
      }

      categoriesSummary.push({
        id: cat.id,
        nome: cat.nome,
        unita: cat.unita,
        dispOggi,
        residuo,
      });
    });

    (bancaOreState.lotWarnings || []).forEach((w) => expiringSoon.push(w));

    return { categoriesSummary, expiringSoon };
  }, [records, config, selectedYear, bancaOreState]);

  // Anteprima allineamento al cartellino
  const alignPreview = useMemo(() => {
    if (cartellinoInput === "") return null;
    const target = parseFloat(String(cartellinoInput).replace(",", "."));
    if (!Number.isFinite(target)) return null;
    const diff =
      Math.round((target - bancaOreState.saldoAttuale + Number.EPSILON) * 100) / 100;
    return {
      target,
      diff,
      absDiff: Math.abs(diff),
      type: diff > 0 ? "accredito" : diff < 0 ? "uso_rettifica" : "pari",
    };
  }, [cartellinoInput, bancaOreState.saldoAttuale]);

  const handleConfirmAlign = async () => {
    if (!user || !alignPreview || alignPreview.type === "pari") return;
    setAligning(true);
    setConfirmationMsg("");
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const targetDate = cartellinoDate || new Date().toISOString().split("T")[0];

      if (alignPreview.type === "accredito") {
        const entry = {
          id: `acc_rev_${Date.now()}`,
          data: targetDate,
          ore: alignPreview.absDiff,
          lottoAnno: Number(targetDate.slice(0, 4)) || 2026,
          nota: `Revisione quindicinale — allineamento cartellino (da ${bancaOreState.saldoAttuale} a ${alignPreview.target})`,
          creato_da: user.uid, autore_nome: author,
        };
        const existing = Array.isArray(bancaOreDoc?.accrediti)
          ? bancaOreDoc.accrediti
          : [];
        await setDoc(
          userConfigDoc(db, "ferie_banca_ore", user.uid),
          {
            ...bancaOreDoc,
            accrediti: [entry, ...existing],
            creato_da: user.uid, autore_nome: author,
            updatedAt: now,
          },
          { merge: true }
        );
        const msg = `Allineamento completato: creato accredito di +${formatOre(
          alignPreview.absDiff
        )} (nuovo saldo: ${formatOre(alignPreview.target)}).`;
        setConfirmationMsg(msg);
        toast.success(msg);
      } else {
        await addDoc(collection(db, "ferie_registro"), {
          data: targetDate,
          anno: targetDate.slice(0, 4),
          categoria: "banca_ore",
          quantita: alignPreview.absDiff,
          unita: "ore",
          momento: "Spot ore",
          stato: "Fatto",
          voce: "Rettifica allineamento cartellino (revisione)",
          nota: `Saldo app ${bancaOreState.saldoAttuale}h -> cartellino ${alignPreview.target}h`,
          userId: user.uid,
          creato_da: user.uid, autore_nome: author,
          createdAt: now,
          updatedAt: now,
        });
        const msg = `Allineamento completato: creato uso di rettifica di -${formatOre(
          alignPreview.absDiff
        )} (nuovo saldo: ${formatOre(alignPreview.target)}).`;
        setConfirmationMsg(msg);
        toast.success(msg);
      }

      setCartellinoInput("");
      setChecks((prev) => ({ ...prev, saldi: true }));
    } catch (err) {
      console.error("Errore allineamento revisione:", err);
      toast.error("Errore durante l'allineamento.");
    } finally {
      setAligning(false);
    }
  };

  // Riepilogo testuale finale copiabile
  const finalSummaryText = useMemo(() => {
    const todayStr = new Date().toLocaleDateString("it-IT");
    const lines = [
      `REVISIONE QUINDICINALE FERIE & BANCA ORE — ${todayStr} (Anno ${selectedYear})`,
      `Checklist: ${Object.values(checks).filter(Boolean).length}/4 completati`,
      "",
      "SALDI:",
      ...summaryData.categoriesSummary.map(
        (c) =>
          `- ${c.nome}: disp. oggi ${
            c.dispOggi !== null ? `${c.dispOggi} ${c.unita}` : "da definire"
          } | dopo pianificati ${
            c.residuo !== null ? `${c.residuo} ${c.unita}` : "da definire"
          }`
      ),
      `- Banca ore: ${formatOre(bancaOreState.saldoAttuale)} (dopo pianificati: ${formatOre(
        bancaOreState.saldoDopoPianificati
      )})`,
      "",
      summaryData.expiringSoon.length > 0
        ? `SCADENZE ENTRO 2 MESI:\n${summaryData.expiringSoon.map((w) => `- ${w}`).join("\n")}`
        : "SCADENZE ENTRO 2 MESI: nessuna.",
    ];
    if (noteRevisione.trim()) {
      lines.push("", `NOTE: ${noteRevisione.trim()}`);
    }
    return lines.join("\n");
  }, [selectedYear, checks, summaryData, bancaOreState, noteRevisione]);

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(finalSummaryText);
      setCopied(true);
      setConfirmationMsg("Riepilogo copiato negli appunti.");
      toast.success("Riepilogo copiato!");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Impossibile copiare automaticamente.");
    }
  };

  const completedCount = Object.values(checks).filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* CONFERMA VISIBILE (utile anche per Instinct) */}
      {confirmationMsg && (
        <Card
          id="rev-conferma-banner"
          role="status"
          className="border-2 border-emerald-200 bg-emerald-50 rounded-[2rem] shadow-sm"
        >
          <CardContent className="p-4 flex items-center gap-3 text-emerald-900">
            <CheckCircle2 size={20} className="text-emerald-600 shrink-0" />
            <p className="text-xs font-black">{confirmationMsg}</p>
          </CardContent>
        </Card>
      )}

      {/* HEADER GUIDA */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-slate-900 text-white">
        <CardContent className="p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 bg-blue-600/30 rounded-2xl">
              <CalendarClock size={24} className="text-blue-400" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Routine quindicinale — Venerdì ore 10:00
              </p>
              <h3 className="text-xl font-black mt-0.5">
                Revisione Ferie & Cartellino Aziendale
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Segui i 4 punti qui sotto mentre hai aperto il cartellino aziendale.
              </p>
            </div>
          </div>
          <Badge className="bg-white/10 text-white border-none px-3.5 py-1.5 rounded-xl font-black text-xs">
            {completedCount} / 4 completati
          </Badge>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* ELENCO DI CONTROLLO */}
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <ClipboardCheck size={18} className="text-blue-600" />
              Elenco di controllo
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {CHECKLIST_ITEMS.map((item) => (
              <label
                key={item.id}
                htmlFor={item.id}
                className={`p-3.5 rounded-2xl border flex items-start gap-3 cursor-pointer transition-all ${
                  checks[item.key]
                    ? "bg-emerald-50/70 border-emerald-200"
                    : "bg-slate-50 border-slate-100 hover:border-slate-200"
                }`}
              >
                <input
                  id={item.id}
                  type="checkbox"
                  checked={checks[item.key]}
                  onChange={(e) =>
                    setChecks((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                />
                <span
                  className={`text-xs font-bold ${
                    checks[item.key] ? "text-emerald-900 line-through" : "text-slate-800"
                  }`}
                >
                  {item.label}
                </span>
              </label>
            ))}

            {/* AVVISO SCADENZE ENTRO 2 MESI */}
            {summaryData.expiringSoon.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-1 mt-2">
                <p className="text-[10px] font-black uppercase text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle size={12} className="text-amber-600" />
                  Scadenze entro 2 mesi
                </p>
                {summaryData.expiringSoon.map((w, idx) => (
                  <p key={idx} className="text-[11px] font-bold text-amber-950">
                    • {w}
                  </p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* CAMPO SALDO CARTELLINO → LANCIA ALLINEAMENTO (STEP 20) */}
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <RefreshCw size={18} className="text-blue-600" />
              Allinea Banca Ore al cartellino
            </CardTitle>
            <p className="text-xs text-slate-500">
              Saldo attuale nell'app:{" "}
              <strong className="text-slate-900">
                {formatOre(bancaOreState.saldoAttuale)}
              </strong>{" "}
              (dopo pianificati: {formatOre(bancaOreState.saldoDopoPianificati)})
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label
                  htmlFor="rev-saldo-cartellino"
                  className="text-[10px] font-black uppercase text-slate-400"
                >
                  Saldo cartellino (ore)
                </Label>
                <Input
                  id="rev-saldo-cartellino"
                  name="saldoCartellino"
                  type="number"
                  step="0.25"
                  placeholder="Es. 28.5"
                  value={cartellinoInput}
                  onChange={(e) => setCartellinoInput(e.target.value)}
                  className="bg-slate-50 border-none rounded-xl h-10 text-sm font-black"
                />
              </div>
              <div className="space-y-1">
                <Label
                  htmlFor="rev-data-allineamento"
                  className="text-[10px] font-black uppercase text-slate-400"
                >
                  Data allineamento
                </Label>
                <Input
                  id="rev-data-allineamento"
                  name="dataAllineamento"
                  type="date"
                  value={cartellinoDate}
                  onChange={(e) => setCartellinoDate(e.target.value)}
                  className="bg-slate-50 border-none rounded-xl h-10 text-xs font-bold"
                />
              </div>
            </div>

            {alignPreview && (
              <div
                id="rev-anteprima-allineamento"
                className={`p-4 rounded-2xl border space-y-3 ${
                  alignPreview.type === "pari"
                    ? "bg-emerald-50 border-emerald-200"
                    : "bg-blue-50 border-blue-200"
                }`}
              >
                {alignPreview.type === "pari" ? (
                  <p className="text-xs font-black text-emerald-800">
                    Il saldo app ({formatOre(bancaOreState.saldoAttuale)}) coincide già con il cartellino.
                  </p>
                ) : (
                  <>
                    <p className="text-xs font-black text-blue-950">
                      Il saldo app è {formatOre(bancaOreState.saldoAttuale)}, il cartellino dice{" "}
                      {formatOre(alignPreview.target)}: creo{" "}
                      {alignPreview.type === "accredito"
                        ? `un accredito di +${formatOre(alignPreview.absDiff)}`
                        : `un uso di rettifica di −${formatOre(alignPreview.absDiff)}`}
                      .
                    </p>
                    <Button
                      id="btn-rev-conferma-allineamento"
                      type="button"
                      disabled={aligning}
                      onClick={handleConfirmAlign}
                      className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase"
                    >
                      {aligning ? "Salvataggio..." : "Conferma allineamento"}
                    </Button>
                  </>
                )}
              </div>
            )}

            <div className="space-y-1 pt-2 border-t border-slate-100">
              <Label
                htmlFor="rev-note"
                className="text-[10px] font-black uppercase text-slate-400"
              >
                Note della revisione (incluse nel riepilogo)
              </Label>
              <Input
                id="rev-note"
                name="noteRevisione"
                placeholder="Es. Chiesto ok HR per ponte..."
                value={noteRevisione}
                onChange={(e) => setNoteRevisione(e.target.value)}
                className="bg-slate-50 border-none rounded-xl h-10 text-xs font-medium"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* RIEPILOGO TESTUALE FINALE COPIABILE */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-black text-slate-900">
              Riepilogo testuale finale
            </CardTitle>
            <p className="text-xs text-slate-500">
              Pronto da copiare e incollare negli appunti o in chat con Instinct.
            </p>
          </div>
          <Button
            id="btn-rev-copia"
            type="button"
            onClick={handleCopySummary}
            className="rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold h-10"
          >
            {copied ? (
              <>
                <Check size={14} className="mr-1.5 text-emerald-400" /> Copiato!
              </>
            ) : (
              <>
                <Copy size={14} className="mr-1.5" /> Copia riepilogo
              </>
            )}
          </Button>
        </CardHeader>
        <CardContent>
          <pre
            id="rev-riepilogo-testo"
            className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 whitespace-pre-wrap select-all"
          >
            {finalSummaryText}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}


