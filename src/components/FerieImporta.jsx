import React, { useState, useMemo } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import { collection, doc, setDoc, writeBatch, Timestamp } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import {
  Upload,
  Eye,
  CheckCircle2,
  XCircle,
  Scale,
  RotateCcw,
  FileSpreadsheet,
  Clock,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import { FERIE_CATEGORIES_META } from "../utils/ferieUtils";
import { computeBancaOreState } from "../utils/bancaOreUtils";

const EXAMPLE_REGISTRO = `15/06/2026;Ferie in giorni;1;giorni;Intera giornata;Fatto;malta;
19/06/2026;Ferie in ore;5;ore;Intera giornata;Fatto;malta;Venerdi
10/07/2026;Banca ore;4;ore;Mattina;Pianificato;visita;08:30-12:00 (3,5h effettive)`;

const EXAMPLE_ACCREDITI = `22/05/2026;1,25;Straordinario progetto
05/06/2026;0,75;Supplementare`;

function normalizeText(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function parseDateToIso(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;

  // YYYY-MM-DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const dt = new Date(y, mo - 1, d, 12, 0, 0);
    if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) {
      return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    const dt = new Date(y, mo - 1, d, 12, 0, 0);
    if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) {
      return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return null;
  }

  return null;
}

function parseNumber(raw) {
  if (raw === undefined || raw === null) return NaN;
  let s = String(raw).trim().replace(/\s+/g, "");
  if (!s) return NaN;
  if (s.includes(",") && s.includes(".")) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function resolveCategoryId(rawCat, rawUnita) {
  const c = normalizeText(rawCat);
  const u = normalizeText(rawUnita);
  if (!c) return null;

  if (c === "ferie_giorni" || c.includes("giorn") || (c === "ferie" && u.startsWith("g"))) {
    return "ferie_giorni";
  }
  if (c === "ferie_ore" || (c.includes("ferie") && (c.includes("ore") || u.startsWith("o")))) {
    return "ferie_ore";
  }
  if (c === "ferie") return "ferie_giorni";
  if (c === "ex_festivita" || c.includes("ex fest") || c.includes("exfest")) {
    return "ex_festivita";
  }
  if (c === "art_39" || c.includes("art") || c.includes("39")) {
    return "art_39";
  }
  if (c === "banca_ore" || c.includes("banca")) {
    return "banca_ore";
  }
  if (c === "assenze_giustificate" || c.includes("giustif") || c.includes("donazione")) {
    return "assenze_giustificate";
  }
  return null;
}

function resolveStato(rawStato) {
  const s = normalizeText(rawStato);
  if (!s) return "Fatto";
  if (s.startsWith("pian")) return "Pianificato";
  if (s.startsWith("fatt") || s.startsWith("godut") || s === "ok") return "Fatto";
  return null;
}

function resolveMomento(rawMomento) {
  const s = normalizeText(rawMomento);
  if (!s) return "Intera giornata";
  if (s.includes("matt")) return "Mattina";
  if (s.includes("pomer")) return "Pomeriggio";
  if (s.includes("spot") || s.includes("ore")) return "Spot ore";
  return "Intera giornata";
}

export default function FerieImporta({
  records = [],
  config,
  bancaOreDoc,
  selectedYear,
}) {
  const auth = getAuth();
  const user = auth.currentUser;

  // --- STATO IMPORT REGISTRO ---
  const [regText, setRegText] = useState("");
  const [regPreview, setRegPreview] = useState([]);
  const [hasRegPreview, setHasRegPreview] = useState(false);
  const [importingReg, setImportingReg] = useState(false);
  const [regResult, setRegResult] = useState(null);

  // --- STATO IMPORT ACCREDITI ---
  const [accText, setAccText] = useState("");
  const [accPreview, setAccPreview] = useState([]);
  const [hasAccPreview, setHasAccPreview] = useState(false);
  const [importingAcc, setImportingAcc] = useState(false);
  const [accResult, setAccResult] = useState(null);

  // --- STATO CONTROLLO PARITÀ ---
  const [sheetBalances, setSheetBalances] = useState({});

  // =========================================================================
  // 1. PARSING & IMPORT REGISTRO
  // =========================================================================
  const handlePreviewRegistro = () => {
    setRegResult(null);
    const lines = regText.split(/\r?\n/);
    const parsed = [];

    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const cols = trimmed.split(";").map((c) => c.trim());
      // Salta intestazione
      if (
        parsed.length === 0 &&
        normalizeText(cols[0]) === "data" &&
        normalizeText(cols[1]).includes("categ")
      ) {
        return;
      }

      const lineNumber = idx + 1;
      const errors = [];

      if (cols.length < 2) {
        errors.push("Servono almeno data;categoria;...");
      }

      const isoDate = parseDateToIso(cols[0]);
      if (!isoDate) errors.push(`Data non valida ("${cols[0] || ""}")`);

      const catId = resolveCategoryId(cols[1], cols[3]);
      if (!catId) errors.push(`Categoria non riconosciuta ("${cols[1] || ""}")`);

      const catMeta = FERIE_CATEGORIES_META.find((c) => c.id === catId);
      const rawQty = cols[2] || "";
      const rawUnit = cols[3] || "";
      const momento = resolveMomento(cols[4]);
      const stato = resolveStato(cols[5]);
      const voce = cols[6] || "";
      const nota = cols[7] || "";

      if (!stato) errors.push(`Stato non valido ("${cols[5] || ""}", usa Fatto/Pianificato)`);

      let quantita = null;
      let unita = "";

      if (catMeta?.consuma) {
        const qNum = parseNumber(rawQty);
        if (!Number.isFinite(qNum) || qNum <= 0) {
          errors.push(`Quantità non valida ("${rawQty}")`);
        } else {
          quantita = Math.round((qNum + Number.EPSILON) * 100) / 100;
        }
        unita = rawUnit
          ? normalizeText(rawUnit).startsWith("g")
            ? "giorni"
            : "ore"
          : catMeta.unita;
      }

      const status = errors.length > 0 ? "error" : "valid";
      parsed.push({
        key: `reg_${lineNumber}_${isoDate}_${catId}`,
        lineNumber,
        data: isoDate,
        rawDate: cols[0] || "",
        categoria: catId,
        rawCat: cols[1] || "",
        quantita,
        unita,
        momento,
        stato: stato || "Fatto",
        voce,
        nota,
        errors,
        status,
        selected: status === "valid",
      });
    });

    setRegPreview(parsed);
    setHasRegPreview(true);
  };

  const handleImportRegistro = async () => {
    if (!user) return;
    const validRows = regPreview.filter((r) => r.selected && r.status === "valid");
    if (validRows.length === 0) {
      toast.error("Nessuna riga valida selezionata.");
      return;
    }

    setImportingReg(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const colRef = collection(db, "ferie_registro");

      const CHUNK = 400;
      for (let i = 0; i < validRows.length; i += CHUNK) {
        const slice = validRows.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const r of slice) {
          const ref = doc(colRef);
          batch.set(ref, {
            data: r.data,
            anno: r.data.slice(0, 4),
            categoria: r.categoria,
            quantita: r.quantita,
            unita: r.unita,
            momento: r.momento,
            stato: r.stato,
            voce: r.voce,
            nota: r.nota,
            userId: user.uid,
            creato_da: user.uid, autore_nome: author,
            createdAt: now,
            updatedAt: now,
          });
        }
        await batch.commit();
      }

      setRegResult(`Importate ${validRows.length} righe nel Registro assenze.`);
      setRegText("");
      setRegPreview([]);
      setHasRegPreview(false);
      toast.success(`Importate ${validRows.length} righe nel Registro!`);
    } catch (err) {
      console.error("Errore import registro ferie:", err);
      toast.error("Errore durante l'importazione del Registro.");
    } finally {
      setImportingReg(false);
    }
  };

  // =========================================================================
  // 2. PARSING & IMPORT ACCREDITI BANCA ORE
  // =========================================================================
  const handlePreviewAccrediti = () => {
    setAccResult(null);
    const lines = accText.split(/\r?\n/);
    const parsed = [];

    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const cols = trimmed.split(";").map((c) => c.trim());

      if (
        parsed.length === 0 &&
        normalizeText(cols[0]) === "data" &&
        normalizeText(cols[1]).includes("or")
      ) {
        return;
      }

      const lineNumber = idx + 1;
      const errors = [];

      const isoDate = parseDateToIso(cols[0]);
      if (!isoDate) errors.push(`Data non valida ("${cols[0] || ""}")`);

      const oreNum = parseNumber(cols[1]);
      if (!Number.isFinite(oreNum) || oreNum <= 0) {
        errors.push(`Ore non valide ("${cols[1] || ""}")`);
      }

      const nota = cols[2] || "";
      const status = errors.length > 0 ? "error" : "valid";

      parsed.push({
        key: `acc_${lineNumber}_${isoDate}_${oreNum}`,
        lineNumber,
        data: isoDate,
        rawDate: cols[0] || "",
        ore: Number.isFinite(oreNum) ? Math.round((oreNum + Number.EPSILON) * 100) / 100 : null,
        lottoAnno: isoDate ? Number(isoDate.slice(0, 4)) : null,
        nota,
        errors,
        status,
        selected: status === "valid",
      });
    });

    setAccPreview(parsed);
    setHasAccPreview(true);
  };

  const handleImportAccrediti = async () => {
    if (!user) return;
    const validRows = accPreview.filter((r) => r.selected && r.status === "valid");
    if (validRows.length === 0) {
      toast.error("Nessun accredito valido selezionato.");
      return;
    }

    setImportingAcc(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const existing = Array.isArray(bancaOreDoc?.accrediti) ? bancaOreDoc.accrediti : [];
      const newEntries = validRows.map((r, i) => ({
        id: `acc_imp_${Date.now()}_${i}`,
        data: r.data,
        ore: r.ore,
        lottoAnno: r.lottoAnno || Number(r.data.slice(0, 4)),
        nota: r.nota,
        creato_da: user.uid, autore_nome: author,
      }));

      await setDoc(
        userConfigDoc(db, "ferie_banca_ore", user.uid),
        {
          ...bancaOreDoc,
          accrediti: [...newEntries, ...existing],
          creato_da: user.uid, autore_nome: author,
          updatedAt: now,
        },
        { merge: true }
      );

      const totOre =
        Math.round(validRows.reduce((s, r) => s + r.ore, 0) * 100) / 100;
      setAccResult(
        `Importati ${validRows.length} accrediti (+${totOre.toLocaleString("it-IT")} ore).`
      );
      setAccText("");
      setAccPreview([]);
      setHasAccPreview(false);
      toast.success(`Importati ${validRows.length} accrediti in Banca Ore!`);
    } catch (err) {
      console.error("Errore import accrediti:", err);
      toast.error("Errore durante l'importazione degli accrediti.");
    } finally {
      setImportingAcc(false);
    }
  };

  // =========================================================================
  // 3. CONTROLLO PARITÀ (OK SOTTO 0,01)
  // =========================================================================
  const bancaOreState = useMemo(
    () => computeBancaOreState(bancaOreDoc, records),
    [bancaOreDoc, records]
  );

  const parityRows = useMemo(() => {
    const yearRecords = records.filter((r) =>
      String(r.data || "").startsWith(String(selectedYear))
    );
    const yearDotazioni = config?.anni?.[selectedYear]?.dotazioni || {};

    const list = [];

    FERIE_CATEGORIES_META.forEach((cat) => {
      if (cat.isBancaOre || !cat.consuma) return;
      const rawDot = yearDotazioni[cat.id]?.valore;
      const hasDot =
        rawDot !== "" && rawDot !== null && rawDot !== undefined && Number.isFinite(Number(rawDot));
      const dotazione = hasDot ? Number(rawDot) : 0;

      const catRecs = yearRecords.filter((r) => r.categoria === cat.id);
      const usato = catRecs
        .filter((r) => r.stato === "Fatto")
        .reduce((s, r) => s + (Number(r.quantita) || 0), 0);
      const pianificato = catRecs
        .filter((r) => r.stato === "Pianificato")
        .reduce((s, r) => s + (Number(r.quantita) || 0), 0);

      const residuo = Math.round((dotazione - usato - pianificato + Number.EPSILON) * 100) / 100;

      list.push({
        key: `${cat.id}_residuo`,
        label: `${cat.nome} (residuo dopo pianificati)`,
        unita: cat.unita,
        appVal: residuo,
      });
    });

    list.push({
      key: "banca_ore_attuale",
      label: "Banca ore — Saldo attuale",
      unita: "ore",
      appVal: bancaOreState.saldoAttuale,
    });
    list.push({
      key: "banca_ore_pianificati",
      label: "Banca ore — Dopo pianificati",
      unita: "ore",
      appVal: bancaOreState.saldoDopoPianificati,
    });

    return list.map((item) => {
      const rawSheet = sheetBalances[item.key] ?? "";
      const sheetVal = parseNumber(rawSheet);
      const hasSheet = rawSheet.trim() !== "" && Number.isFinite(sheetVal);
      const diff = hasSheet
        ? Math.round((item.appVal - sheetVal + Number.EPSILON) * 1000) / 1000
        : null;
      const isOk = diff !== null && Math.abs(diff) < 0.01;

      return {
        ...item,
        rawSheet,
        sheetVal: hasSheet ? sheetVal : null,
        diff,
        status: !hasSheet ? "pending" : isOk ? "ok" : "mismatch",
      };
    });
  }, [records, config, selectedYear, bancaOreState, sheetBalances]);

  const okParityCount = parityRows.filter((r) => r.status === "ok").length;

  return (
    <div className="space-y-6">
      {/* ================================================================= */}
      {/* SEZIONE 1: IMPORT REGISTRO                                        */}
      {/* ================================================================= */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
        <CardHeader className="pb-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <div>
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <FileSpreadsheet size={18} className="text-blue-600" />
              1. Importa righe del Registro dal foglio
            </CardTitle>
            <p className="text-xs text-slate-500">
              Formato: <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold">data;categoria;quantita;unita;momento;stato;voce;nota</code>
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRegText(EXAMPLE_REGISTRO)}
            className="rounded-xl text-xs font-bold"
          >
            Inserisci esempio
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {regResult && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-900 flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-600" /> {regResult}
            </div>
          )}

          <textarea
            id="ferie-import-registro-text"
            rows={6}
            value={regText}
            onChange={(e) => setRegText(e.target.value)}
            placeholder={EXAMPLE_REGISTRO}
            className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-mono text-xs text-slate-800 outline-none focus:ring-2 focus:ring-slate-900 resize-y"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={handlePreviewRegistro}
              disabled={!regText.trim() || importingReg}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold h-10"
            >
              <Eye size={14} className="mr-1.5" /> Anteprima Registro
            </Button>
            {hasRegPreview && (
              <Button
                type="button"
                onClick={handleImportRegistro}
                disabled={
                  importingReg ||
                  regPreview.filter((r) => r.selected && r.status === "valid").length === 0
                }
                className="rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-black uppercase h-10"
              >
                <Upload size={14} className="mr-1.5" />
                {importingReg
                  ? "Importazione..."
                  : `Importa valide (${
                      regPreview.filter((r) => r.selected && r.status === "valid").length
                    })`}
              </Button>
            )}
            {(regText || hasRegPreview) && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setRegText("");
                  setRegPreview([]);
                  setHasRegPreview(false);
                }}
                className="rounded-xl text-xs font-bold text-slate-500 h-10"
              >
                <RotateCcw size={13} className="mr-1" /> Svuota
              </Button>
            )}
          </div>

          {hasRegPreview && (
            <div className="rounded-2xl border border-slate-100 overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead className="w-10 text-center text-[9px] font-black uppercase">Riga</TableHead>
                    <TableHead className="text-[9px] font-black uppercase">Data</TableHead>
                    <TableHead className="text-[9px] font-black uppercase">Categoria / Quantità</TableHead>
                    <TableHead className="text-[9px] font-black uppercase">Stato / Voce</TableHead>
                    <TableHead className="text-[9px] font-black uppercase">Esito</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {regPreview.map((r) => (
                    <TableRow
                      key={r.key}
                      className={r.status === "error" ? "bg-rose-50/50" : ""}
                    >
                      <TableCell className="text-center text-[10px] font-mono text-slate-400">
                        #{r.lineNumber}
                      </TableCell>
                      <TableCell className="text-xs font-bold">
                        {r.data || r.rawDate}
                      </TableCell>
                      <TableCell className="text-xs font-bold">
                        {r.categoria || r.rawCat}{" "}
                        {r.quantita !== null ? `• ${r.quantita} ${r.unita}` : ""}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-bold">{r.stato}</span>
                        {r.voce ? ` • ${r.voce}` : ""}
                      </TableCell>
                      <TableCell>
                        {r.status === "valid" ? (
                          <Badge className="bg-emerald-100 text-emerald-800 border-none text-[9px] font-black uppercase">
                            Valida
                          </Badge>
                        ) : (
                          <div className="space-y-0.5">
                            <Badge className="bg-rose-100 text-rose-700 border-none text-[9px] font-black uppercase flex items-center gap-1 w-fit">
                              <XCircle size={10} /> Errore
                            </Badge>
                            <p className="text-[10px] text-rose-600 font-semibold">
                              {r.errors.join(" • ")}
                            </p>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ================================================================= */}
      {/* SEZIONE 2: IMPORT ACCREDITI BANCA ORE                             */}
      {/* ================================================================= */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
        <CardHeader className="pb-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <div>
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <Clock size={18} className="text-emerald-600" />
              2. Importa Accrediti Banca Ore
            </CardTitle>
            <p className="text-xs text-slate-500">
              Formato: <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold">data;ore;nota</code> (es. <code className="bg-slate-100 px-1 rounded">22/05/2026;1,25;Straordinario</code>)
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAccText(EXAMPLE_ACCREDITI)}
            className="rounded-xl text-xs font-bold"
          >
            Inserisci esempio
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {accResult && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-900 flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-600" /> {accResult}
            </div>
          )}

          <textarea
            id="ferie-import-accrediti-text"
            rows={4}
            value={accText}
            onChange={(e) => setAccText(e.target.value)}
            placeholder={EXAMPLE_ACCREDITI}
            className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-mono text-xs text-slate-800 outline-none focus:ring-2 focus:ring-slate-900 resize-y"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={handlePreviewAccrediti}
              disabled={!accText.trim() || importingAcc}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold h-10"
            >
              <Eye size={14} className="mr-1.5" /> Anteprima Accrediti
            </Button>
            {hasAccPreview && (
              <Button
                type="button"
                onClick={handleImportAccrediti}
                disabled={
                  importingAcc ||
                  accPreview.filter((r) => r.selected && r.status === "valid").length === 0
                }
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-black uppercase h-10"
              >
                <Upload size={14} className="mr-1.5" />
                {importingAcc
                  ? "Importazione..."
                  : `Importa accrediti (${
                      accPreview.filter((r) => r.selected && r.status === "valid").length
                    })`}
              </Button>
            )}
          </div>

          {hasAccPreview && (
            <div className="rounded-2xl border border-slate-100 overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead className="w-10 text-center text-[9px] font-black uppercase">Riga</TableHead>
                    <TableHead className="text-[9px] font-black uppercase">Data</TableHead>
                    <TableHead className="text-right text-[9px] font-black uppercase">Ore</TableHead>
                    <TableHead className="text-[9px] font-black uppercase">Nota</TableHead>
                    <TableHead className="text-[9px] font-black uppercase">Esito</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {accPreview.map((r) => (
                    <TableRow
                      key={r.key}
                      className={r.status === "error" ? "bg-rose-50/50" : ""}
                    >
                      <TableCell className="text-center text-[10px] font-mono text-slate-400">
                        #{r.lineNumber}
                      </TableCell>
                      <TableCell className="text-xs font-bold">
                        {r.data || r.rawDate}
                      </TableCell>
                      <TableCell className="text-right text-xs font-black text-emerald-700">
                        {r.ore !== null ? `+${r.ore} h` : "—"}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">{r.nota || "—"}</TableCell>
                      <TableCell>
                        {r.status === "valid" ? (
                          <Badge className="bg-emerald-100 text-emerald-800 border-none text-[9px] font-black uppercase">
                            Valida
                          </Badge>
                        ) : (
                          <p className="text-[10px] text-rose-600 font-semibold">
                            {r.errors.join(" • ")}
                          </p>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ================================================================= */}
      {/* SEZIONE 3: CONTROLLO PARITÀ (OK SOTTO 0,01)                       */}
      {/* ================================================================= */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden">
        <CardHeader className="pb-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <div>
            <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
              <Scale size={18} className="text-blue-600" />
              3. Controllo Parità Ferie ({selectedYear}) — Tolleranza &lt; 0,01
            </CardTitle>
            <p className="text-xs text-slate-500">
              Incolla i saldi del foglio di calcolo per verificare che coincidano con l'app (stato OK sotto 0,01 ore/giorni).
            </p>
          </div>
          <Badge
            className={`border-none text-[10px] font-black uppercase px-3 py-1 ${
              okParityCount === parityRows.length
                ? "bg-emerald-100 text-emerald-800"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            {okParityCount} / {parityRows.length} OK
          </Badge>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead className="pl-6 text-[10px] font-black uppercase text-slate-400">
                  Saldo
                </TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">
                  Valore App
                </TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">
                  Valore Foglio
                </TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">
                  Differenza
                </TableHead>
                <TableHead className="text-center pr-6 text-[10px] font-black uppercase text-slate-400">
                  Stato
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {parityRows.map((row) => (
                <TableRow key={row.key}>
                  <TableCell className="pl-6 text-xs font-black text-slate-900">
                    {row.label}
                  </TableCell>
                  <TableCell className="text-right text-xs font-black text-slate-900">
                    {row.appVal.toLocaleString("it-IT", { maximumFractionDigits: 2 })}{" "}
                    {row.unita}
                  </TableCell>
                  <TableCell className="text-right">
                    <Input
                      type="text"
                      inputMode="decimal"
                      placeholder="Incolla..."
                      value={row.rawSheet}
                      onChange={(e) =>
                        setSheetBalances((prev) => ({
                          ...prev,
                          [row.key]: e.target.value,
                        }))
                      }
                      className="h-8 w-28 ml-auto text-right text-xs font-black bg-slate-50 border-slate-200 rounded-lg"
                    />
                  </TableCell>
                  <TableCell
                    className={`text-right text-xs font-black ${
                      row.status === "ok"
                        ? "text-emerald-600"
                        : row.status === "mismatch"
                        ? "text-rose-600"
                        : "text-slate-400"
                    }`}
                  >
                    {row.diff === null
                      ? "—"
                      : `${row.diff > 0 ? "+" : ""}${row.diff.toLocaleString("it-IT", {
                          maximumFractionDigits: 2,
                        })}`}
                  </TableCell>
                  <TableCell className="text-center pr-6">
                    {row.status === "ok" && (
                      <Badge className="bg-emerald-100 text-emerald-800 border-none text-[10px] font-black uppercase">
                        OK
                      </Badge>
                    )}
                    {row.status === "mismatch" && (
                      <Badge className="bg-rose-100 text-rose-700 border-none text-[10px] font-black uppercase">
                        Scarto ≥ 0,01
                      </Badge>
                    )}
                    {row.status === "pending" && (
                      <Badge className="bg-slate-100 text-slate-400 border-none text-[10px] font-black uppercase">
                        In attesa
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

