import React, { useState, useMemo, useRef } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import { doc, setDoc, collection, writeBatch, Timestamp } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  FileText,
  Download,
  Upload,
  Copy,
  Check,
  CheckCircle2,
} from "lucide-react";
import { getAuthorName, getLastModification } from "../utils/authUser";
import { FERIE_CATEGORIES_META } from "../utils/ferieUtils";
import { computeBancaOreState, formatOre } from "../utils/bancaOreUtils";

function formatQty(val, unita) {
  if (val === null || val === undefined || val === "") return "da definire";
  const num = Math.round((Number(val) + Number.EPSILON) * 100) / 100;
  return `${num.toLocaleString("it-IT", { maximumFractionDigits: 2 })} ${unita}`;
}

export default function FerieStato({
  records = [],
  config,
  bancaOreDoc,
  selectedYear,
}) {
  const auth = getAuth();
  const user = auth.currentUser;
  const fileInputRef = useRef(null);

  const [copied, setCopied] = useState(false);
  const [importing, setImporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const bancaOreState = useMemo(
    () => computeBancaOreState(bancaOreDoc, records),
    [bancaOreDoc, records]
  );

  // Calcola tutti i dati di stato in sola lettura
  const stateData = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const in60Days = new Date(today);
    in60Days.setDate(in60Days.getDate() + 60);

    const todayIso = today.toISOString().split("T")[0];
    const in60Iso = in60Days.toISOString().split("T")[0];

    const yearRecords = records.filter((r) =>
      String(r.data || "").startsWith(String(selectedYear))
    );
    const yearDotazioni = config?.anni?.[selectedYear]?.dotazioni || {};
    const scadenzeMap = config?.scadenze || {};

    // 1. Saldi per categoria
    const saldi = FERIE_CATEGORIES_META.filter(
      (c) => !c.isBancaOre && c.consuma
    ).map((cat) => {
      const rawDot = yearDotazioni[cat.id]?.valore;
      const hasDot =
        rawDot !== "" &&
        rawDot !== null &&
        rawDot !== undefined &&
        Number.isFinite(Number(rawDot));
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

      const disponibile =
        dotazione !== null ? Math.round((dotazione - usato) * 100) / 100 : null;
      const residuo =
        dotazione !== null
          ? Math.round((dotazione - usato - pianificato) * 100) / 100
          : null;

      return {
        id: cat.id,
        nome: cat.nome,
        unita: cat.unita,
        dotazione,
        usato,
        pianificato,
        disponibile,
        residuo,
        scadenza: scadenzeMap[cat.id]?.scadenza || cat.defaultScadenza,
        riporto: scadenzeMap[cat.id]?.riporto || cat.defaultRiporto,
      };
    });

    // Assenze giustificate
    const giustRecs = yearRecords.filter(
      (r) => r.categoria === "assenze_giustificate"
    );
    const giustFatti = giustRecs.filter((r) => r.stato === "Fatto").length;
    const giustPian = giustRecs.filter((r) => r.stato === "Pianificato").length;

    // 2. Giornate pianificate dei prossimi 60 giorni
    const plannedNext60 = records
      .filter(
        (r) =>
          r.stato === "Pianificato" &&
          r.data &&
          r.data >= todayIso &&
          r.data <= in60Iso
      )
      .sort((a, b) => String(a.data).localeCompare(String(b.data)));

    // 3. Ultima revisione / ultima modifica
    const lastMod = getLastModification([...records, config, bancaOreDoc]);
    const lastAlignAcc = (bancaOreDoc?.accrediti || [])
      .filter((a) => String(a.nota || "").toLowerCase().includes("allineamento"))
      .sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")))[0];

    return {
      todayIso,
      in60Iso,
      saldi,
      giustFatti,
      giustPian,
      plannedNext60,
      lastMod,
      lastAlignAcc,
    };
  }, [records, config, bancaOreDoc, selectedYear]);

  // Testo semplice leggibile in un solo colpo d'occhio (per Gioele e Instinct)
  const plainTextReport = useMemo(() => {
    const nowStr = new Date().toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

    const lines = [
      `STATO FERIE E BANCA ORE — Anno ${selectedYear} (aggiornato al ${nowStr})`,
      "================================================================",
      "",
      "1) SALDI PER CATEGORIA",
      ...stateData.saldi.map(
        (s) =>
          `- ${s.nome}: Dotazione ${formatQty(s.dotazione, s.unita)} | Usato ${formatQty(
            s.usato,
            s.unita
          )} | Pianificato ${formatQty(
            s.pianificato,
            s.unita
          )} | Disp. oggi ${formatQty(
            s.disponibile,
            s.unita
          )} | Residuo ${formatQty(s.residuo, s.unita)}`
      ),
      `- Assenze giustificate: ${stateData.giustFatti} fatti, ${stateData.giustPian} pianificati (non consumano saldi)`,
      "",
      "2) BANCA ORE E LOTTI",
      `- Saldo del momento: ${formatOre(bancaOreState.saldoAttuale)} (Dopo pianificati: ${formatOre(
        bancaOreState.saldoDopoPianificati
      )})`,
      `- Ancora: ${formatOre(bancaOreState.ancora.ore)} al ${bancaOreState.ancora.data} | Accrediti: +${formatOre(
        bancaOreState.sommaAccrediti
      )} | Usi Fatto: -${formatOre(bancaOreState.sommaUsiFatti)}`,
      ...bancaOreState.lotti.map(
        (l) =>
          `  * Lotto ${l.anno} (scade ${l.scadenzaLabel}): disponibile ${formatOre(
            l.residuoAttuale
          )}, dopo pianificati ${formatOre(l.residuoDopoPianificati)}${
            l.warning ? ` [!] ${l.warning}` : ""
          }`
      ),
      "",
      "3) PROSSIME SCADENZE",
      ...stateData.saldi.map(
        (s) => `- ${s.nome}: ${s.scadenza} (${s.riporto})`
      ),
      ...(bancaOreState.lotWarnings.length > 0
        ? bancaOreState.lotWarnings.map((w) => `- [AVVISO BANCA ORE] ${w}`)
        : []),
      "",
      `4) GIORNATE PIANIFICATE PROSSIMI 60 GIORNI (${stateData.todayIso} -> ${stateData.in60Iso})`,
      ...(stateData.plannedNext60.length === 0
        ? ["- Nessuna giornata pianificata nei prossimi 60 giorni."]
        : stateData.plannedNext60.map(
            (r) =>
              `- ${r.data}: ${r.categoria} (${
                r.quantita ? `${r.quantita} ${r.unita}` : "intera giornata"
              }, ${r.momento})${r.voce ? ` — ${r.voce}` : ""}`
          )),
      "",
      "5) ULTIMA REVISIONE / MODIFICA",
      stateData.lastAlignAcc
        ? `- Ultimo allineamento cartellino: ${stateData.lastAlignAcc.data} (${stateData.lastAlignAcc.nota})`
        : "- Ultimo allineamento cartellino: nessuno registrato",
      stateData.lastMod
        ? `- Ultima modifica dati Ferie: ${stateData.lastMod.date.toLocaleDateString(
            "it-IT"
          )} alle ${stateData.lastMod.date.toLocaleTimeString("it-IT", {
            hour: "2-digit",
            minute: "2-digit",
          })} da ${stateData.lastMod.author}`
        : "- Ultima modifica dati Ferie: nessuna",
    ];

    return lines.join("\n");
  }, [selectedYear, stateData, bancaOreState]);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(plainTextReport);
      setCopied(true);
      toast.success("Stato copiato negli appunti!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Impossibile copiare negli appunti.");
    }
  };

  // --- ESPORTA JSON ---
  const handleExportJson = () => {
    const payload = {
      app: "MyWealth-Ferie",
      version: 1,
      exportedAt: new Date().toISOString(),
      selectedYear,
      config,
      bancaOreDoc,
      records,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateTag = new Date().toISOString().split("T")[0];
    a.href = url;
    a.download = `ferie_backup_${dateTag}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Backup JSON Ferie esportato!");
  };

  // --- IMPORTA JSON ---
  const handleImportJsonFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      if (!parsed || typeof parsed !== "object" || (!parsed.config && !parsed.records && !parsed.bancaOreDoc)) {
        toast.error("File JSON non valido per la sezione Ferie.");
        return;
      }

      const recCount = Array.isArray(parsed.records) ? parsed.records.length : 0;
      const ok = window.confirm(
        `Importare questo backup JSON? Verranno ripristinati configurazione, banca ore e ${recCount} righe del Registro.`
      );
      if (!ok) return;

      setImporting(true);
      const now = Timestamp.now();
      const author = getAuthorName(user);

      if (parsed.config) {
        await setDoc(
          userConfigDoc(db, "ferie_config", user.uid),
          { ...parsed.config, creato_da: user.uid, autore_nome: author, updatedAt: now },
          { merge: true }
        );
      }

      if (parsed.bancaOreDoc) {
        await setDoc(
          userConfigDoc(db, "ferie_banca_ore", user.uid),
          { ...parsed.bancaOreDoc, creato_da: user.uid, autore_nome: author, updatedAt: now },
          { merge: true }
        );
      }

      if (Array.isArray(parsed.records) && parsed.records.length > 0) {
        const colRef = collection(db, "ferie_registro");
        const CHUNK = 400;
        for (let i = 0; i < parsed.records.length; i += CHUNK) {
          const slice = parsed.records.slice(i, i + CHUNK);
          const batch = writeBatch(db);
          for (const rec of slice) {
            const { id, ...rest } = rec;
            const ref = id ? doc(colRef, id) : doc(colRef);
            batch.set(
              ref,
              {
                ...rest,
                userId: rest.userId || user.uid,
                creato_da: rest.creato_da || author,
                updatedAt: now,
              },
              { merge: true }
            );
          }
          await batch.commit();
        }
      }

      const msg = `Backup JSON importato con successo (${recCount} righe del Registro).`;
      setStatusMsg(msg);
      toast.success(msg);
    } catch (err) {
      console.error("Errore import JSON Ferie:", err);
      toast.error("Errore nella lettura o importazione del file JSON.");
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-4">
      {statusMsg && (
        <div
          id="ferie-stato-status"
          role="status"
          className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-900 flex items-center gap-2"
        >
          <CheckCircle2 size={16} className="text-emerald-600" /> {statusMsg}
        </div>
      )}

      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden">
        <CardHeader className="pb-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100">
          <div>
            <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
              <FileText size={20} className="text-blue-600" />
              Stato Ferie — Sola Lettura ({selectedYear})
            </CardTitle>
            <p className="text-xs text-slate-500">
              Una sola schermata in testo semplice per Gioele e Instinct, con Export e Import JSON.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              id="btn-ferie-stato-copia"
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyText}
              className="rounded-xl text-xs font-bold h-9"
            >
              {copied ? (
                <>
                  <Check size={14} className="mr-1.5 text-emerald-600" /> Copiato
                </>
              ) : (
                <>
                  <Copy size={14} className="mr-1.5" /> Copia testo
                </>
              )}
            </Button>

            <Button
              id="btn-ferie-export-json"
              type="button"
              size="sm"
              onClick={handleExportJson}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold h-9"
            >
              <Download size={14} className="mr-1.5" /> Esporta JSON
            </Button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJsonFile}
              className="hidden"
            />
            <Button
              id="btn-ferie-import-json"
              type="button"
              variant="outline"
              size="sm"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl text-xs font-bold h-9"
            >
              <Upload size={14} className="mr-1.5" />
              {importing ? "Importazione..." : "Importa JSON"}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-5">
          <pre
            id="ferie-stato-plain-text"
            className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed select-all"
          >
            {plainTextReport}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}

