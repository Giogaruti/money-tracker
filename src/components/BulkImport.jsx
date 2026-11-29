import React, { useState, useMemo } from "react";
import { db } from "../firebase/config";
import { collection, doc, writeBatch, Timestamp } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
  AlertTriangle,
  XCircle,
  FileSpreadsheet,
  RotateCcw,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import {
  getAccountsList,
  tipoToLegacyType,
  getTransactionDate,
} from "../utils/financeUtils";
import { findPossibleDuplicate } from "../utils/duplicateUtils";
import { STEP4_SCHEMA_VERSION } from "../utils/migrationStep4";
import LastUpdatedBar from "./LastUpdatedBar";

const EXAMPLE_TEXT = `27/11/2026;Esselunga;-42,80;cibo;BBVA;si
27/11/2026;Scarponi da sci;-380,00;shopping;BBVA;no
28/11/2026;Rimborso cena Marco;48,50;rimborso;Revolut;no`;

function parseItalianDate(raw) {
  const s = (raw || "").trim();
  if (!s) return null;

  // YYYY-MM-DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const d = new Date(year, month - 1, day, 12, 0, 0);
    if (
      d.getFullYear() === year &&
      d.getMonth() === month - 1 &&
      d.getDate() === day
    ) {
      return d;
    }
    return null;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    const d = new Date(year, month - 1, day, 12, 0, 0);
    if (
      d.getFullYear() === year &&
      d.getMonth() === month - 1 &&
      d.getDate() === day
    ) {
      return d;
    }
    return null;
  }

  return null;
}

function parseItalianAmount(raw) {
  if (raw === undefined || raw === null) return NaN;
  let s = String(raw).trim().replace(/€/g, "").replace(/eur/gi, "").replace(/\s+/g, "");
  if (!s) return NaN;

  // Se contiene sia punto che virgola, il punto è separatore migliaia (es. -1.250,50)
  if (s.includes(",") && s.includes(".")) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }

  const num = Number(s);
  return Number.isFinite(num) ? num : NaN;
}

function parseBudgetFlag(raw) {
  const s = (raw || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!s) return { provided: false, value: null, valid: true };
  if (["si", "s", "true", "1", "yes", "y"].includes(s)) {
    return { provided: true, value: true, valid: true };
  }
  if (["no", "n", "false", "0"].includes(s)) {
    return { provided: true, value: false, valid: true };
  }
  return { provided: true, value: null, valid: false };
}

export default function BulkImport({ transactions = [], settings = null }) {
  const [rawText, setRawText] = useState("");
  const [previewRows, setPreviewRows] = useState([]);
  const [hasPreview, setHasPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const auth = getAuth();
  const user = auth.currentUser;
  const accounts = useMemo(() => getAccountsList(settings), [settings]);

  const handleGeneratePreview = () => {
    setImportResult(null);
    const rawLines = rawText.split(/\r?\n/);
    const parsed = [];
    const seenValidInBatch = [];

    rawLines.forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const cols = trimmed.split(";").map((c) => c.trim());

      // Salta eventuale riga di intestazione
      if (
        parsed.length === 0 &&
        cols[0]?.toLowerCase() === "data" &&
        cols[1]?.toLowerCase().includes("descri")
      ) {
        return;
      }

      const lineNumber = index + 1;
      const errors = [];

      if (cols.length < 3) {
        errors.push("Servono almeno 3 campi: data;descrizione;importo");
      }

      const rawDate = cols[0] || "";
      const rawDesc = cols[1] || "";
      const rawAmount = cols[2] || "";
      const rawCat = cols[3] || "";
      const rawConto = cols[4] || "";
      const rawBudget = cols[5] || "";

      const parsedDate = parseItalianDate(rawDate);
      if (!parsedDate) {
        errors.push(`Data non valida ("${rawDate}")`);
      }

      if (!rawDesc) {
        errors.push("Descrizione mancante");
      }

      const signedAmount = parseItalianAmount(rawAmount);
      if (!Number.isFinite(signedAmount) || signedAmount === 0) {
        errors.push(`Importo non valido ("${rawAmount}")`);
      }

      const budgetFlag = parseBudgetFlag(rawBudget);
      if (!budgetFlag.valid) {
        errors.push(`Valore conta_nel_budget non valido ("${rawBudget}", usa si/no)`);
      }

      const normalizedCat = (rawCat || "").toLowerCase().trim() || "altro";

      // Determina tipo dal segno e dalla categoria
      let tipo = "uscita";
      if (Number.isFinite(signedAmount)) {
        if (["risparmio", "trasferimento", "pac"].includes(normalizedCat)) {
          tipo = "trasferimento";
        } else if (signedAmount < 0) {
          tipo = "uscita";
        } else if (normalizedCat === "rimborso") {
          tipo = "rimborso";
        } else {
          tipo = "entrata";
        }
      }

      const absAmount = Number.isFinite(signedAmount)
        ? Math.abs(Math.round((signedAmount + Number.EPSILON) * 100) / 100)
        : 0;

      // Risolvi conto (case-insensitive sui conti configurati)
      let resolvedConto = "Altro";
      if (rawConto) {
        const matchedAcc = accounts.find(
          (a) => a.toLowerCase() === rawConto.toLowerCase()
        );
        resolvedConto = matchedAcc || rawConto;
      }

      // Determina conta_nel_budget
      let contaNelBudget = false;
      if (tipo === "uscita") {
        contaNelBudget = budgetFlag.provided ? Boolean(budgetFlag.value) : true;
      }

      // Controllo duplicati (Step 5: contro DB esistente + righe precedenti dello stesso blocco)
      let duplicateOf = null;
      let duplicateSource = null;

      if (errors.length === 0) {
        const candidate = {
          date: parsedDate,
          amount: absAmount,
          label: rawDesc,
        };

        const dbMatch = findPossibleDuplicate(candidate, transactions);
        if (dbMatch) {
          duplicateOf = dbMatch;
          duplicateSource = "db";
        } else {
          const batchMatch = findPossibleDuplicate(candidate, seenValidInBatch);
          if (batchMatch) {
            duplicateOf = batchMatch;
            duplicateSource = "batch";
          }
        }

        seenValidInBatch.push({
          id: `batch-${lineNumber}`,
          date: parsedDate,
          amount: absAmount,
          label: rawDesc,
          conto: resolvedConto,
          category: normalizedCat,
          lineNumber,
        });
      }

      const status =
        errors.length > 0 ? "error" : duplicateOf ? "duplicate" : "valid";

      parsed.push({
        key: `${lineNumber}-${rawDesc}-${rawAmount}`,
        lineNumber,
        rawLine: trimmed,
        date: parsedDate,
        rawDate,
        label: rawDesc,
        signedAmount,
        amount: absAmount,
        tipo,
        category: normalizedCat,
        conto: resolvedConto,
        conta_nel_budget: contaNelBudget,
        errors,
        duplicateOf,
        duplicateSource,
        status,
        selected: status === "valid", // i duplicati partono deselezionati, selezionabili a mano
      });
    });

    setPreviewRows(parsed);
    setHasPreview(true);
  };

  const toggleRowSelection = (key) => {
    setPreviewRows((prev) =>
      prev.map((row) =>
        row.key === key && row.status !== "error"
          ? { ...row, selected: !row.selected }
          : row
      )
    );
  };

  const stats = useMemo(() => {
    const valid = previewRows.filter((r) => r.status === "valid").length;
    const duplicates = previewRows.filter((r) => r.status === "duplicate").length;
    const errors = previewRows.filter((r) => r.status === "error").length;
    const selectedRows = previewRows.filter((r) => r.selected && r.status !== "error");
    const selectedTotalSigned = selectedRows.reduce(
      (acc, r) => acc + (Number.isFinite(r.signedAmount) ? r.signedAmount : 0),
      0
    );
    return {
      total: previewRows.length,
      valid,
      duplicates,
      errors,
      selectedCount: selectedRows.length,
      selectedTotalSigned,
    };
  }, [previewRows]);

  const handleImportValid = async () => {
    if (!user) {
      toast.error("Devi essere loggato per importare movimenti.");
      return;
    }

    const rowsToImport = previewRows.filter(
      (r) => r.selected && r.status !== "error"
    );
    if (rowsToImport.length === 0) {
      toast.error("Nessuna riga valida selezionata da importare.");
      return;
    }

    setImporting(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const colRef = collection(db, "transactions");

      // Scrittura a batch da 400 (limite Firestore: 500)
      const CHUNK_SIZE = 400;
      for (let i = 0; i < rowsToImport.length; i += CHUNK_SIZE) {
        const chunk = rowsToImport.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);

        for (const row of chunk) {
          const newDocRef = doc(colRef);
          batch.set(newDocRef, {
            amount: row.amount,
            label: row.label,
            category: row.category,
            date: Timestamp.fromDate(row.date),
            type: tipoToLegacyType(row.tipo),
            tipo: row.tipo,
            conto: row.conto,
            conta_nel_budget: row.conta_nel_budget,
            busta: "",
            rimborsa_movimento: null,
            nota: "",
            userId: user.uid,
            creato_da: user.uid, autore_nome: author,
            createdAt: now,
            updatedAt: now,
            schemaVersion: STEP4_SCHEMA_VERSION,
          });
        }

        await batch.commit();
      }

      const signedTotal = rowsToImport.reduce(
        (acc, r) => acc + r.signedAmount,
        0
      );
      const formattedTotal = signedTotal.toLocaleString("it-IT", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

      const summary = {
        count: rowsToImport.length,
        signedTotal,
        formattedTotal,
      };
      setImportResult(summary);
      setRawText("");
      setPreviewRows([]);
      setHasPreview(false);

      toast.success(
        `Importati ${summary.count} movimenti, totale ${summary.formattedTotal} EUR`
      );
    } catch (err) {
      console.error("Errore durante l'importazione in blocco:", err);
      toast.error("Errore durante il salvataggio dei movimenti.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="text-blue-600" size={24} />
            Importa in blocco
          </h2>
          <p className="text-slate-500 text-xs font-medium mt-1">
            Incolla le righe dal tuo estratto conto e controlla anteprima, errori e possibili duplicati prima di salvare.
          </p>
          <LastUpdatedBar items={transactions} />
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setRawText(EXAMPLE_TEXT);
            setImportResult(null);
          }}
          className="rounded-xl text-xs font-bold"
        >
          Inserisci esempio
        </Button>
      </header>

      {/* RISULTATO FINALE IMPORTAZIONE */}
      {importResult && (
        <Card className="border-2 border-emerald-200 bg-emerald-50 rounded-[2rem] shadow-sm">
          <CardContent className="p-5 flex items-center gap-3 text-emerald-900">
            <CheckCircle2 size={24} className="text-emerald-600 shrink-0" />
            <div>
              <p className="text-base font-black">
                Importati {importResult.count} movimenti, totale {importResult.formattedTotal} EUR
              </p>
              <p className="text-xs font-medium text-emerald-700 mt-0.5">
                I movimenti sono stati salvati con attribuzione automatica e sono già visibili in Dashboard e Movimenti.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* CASELLA DI TESTO */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-black uppercase tracking-widest text-slate-400">
            Formato: data;descrizione;importo;categoria;conto;conta_nel_budget
          </CardTitle>
          <p className="text-[11px] text-slate-500 font-medium">
            Separatore <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold">;</code> •
            Importo con virgola decimale (uscite negative, es. <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold">-24,50</code>; entrate positive, es. <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold">48,50</code>) •
            <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold">conta_nel_budget</code>: si / no.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <textarea
            rows={10}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`27/11/2026;Esselunga;-42,80;cibo;BBVA;si\n27/11/2026;Scarponi da sci;-380,00;shopping;BBVA;no\n28/11/2026;Rimborso cena Marco;48,50;rimborso;Revolut;no`}
            className="w-full p-4 rounded-2xl bg-slate-50 border border-slate-200 font-mono text-xs text-slate-800 outline-none focus:ring-2 focus:ring-slate-900 transition resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              onClick={handleGeneratePreview}
              disabled={!rawText.trim() || importing}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold px-6 h-11"
            >
              <Eye size={16} className="mr-2" /> Anteprima
            </Button>

            {(rawText || hasPreview) && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setRawText("");
                  setPreviewRows([]);
                  setHasPreview(false);
                  setImportResult(null);
                }}
                className="rounded-xl text-slate-500 hover:text-slate-900 text-xs font-bold"
              >
                <RotateCcw size={14} className="mr-1.5" /> Svuota
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* TABELLA ANTEPRIMA */}
      {hasPreview && (
        <div className="space-y-4 animate-in fade-in duration-300">
          {/* BARRA STATISTICHE & AZIONE IMPORTA */}
          <div className="bg-white p-5 rounded-[2rem] shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-slate-900 text-white font-black text-[10px] px-3 py-1 rounded-lg">
                {stats.total} Righe
              </Badge>
              <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-none font-black text-[10px] px-3 py-1 rounded-lg">
                {stats.valid} Valide
              </Badge>
              {stats.duplicates > 0 && (
                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-none font-black text-[10px] px-3 py-1 rounded-lg">
                  {stats.duplicates} Possibili duplicati
                </Badge>
              )}
              {stats.errors > 0 && (
                <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100 border-none font-black text-[10px] px-3 py-1 rounded-lg">
                  {stats.errors} Errori
                </Badge>
              )}
            </div>

            <Button
              type="button"
              onClick={handleImportValid}
              disabled={importing || stats.selectedCount === 0}
              className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-wider px-6 h-11 shadow-lg shadow-blue-200"
            >
              <Upload size={15} className="mr-2" />
              {importing
                ? "Importazione..."
                : `Importa le righe valide (${stats.selectedCount})`}
            </Button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50/70">
                <TableRow className="h-10 border-none">
                  <TableHead className="w-[46px] pl-4 text-center text-[9px] font-black uppercase text-slate-400">
                    Imp.
                  </TableHead>
                  <TableHead className="text-[9px] font-black uppercase text-slate-400 w-[56px]">
                    Riga
                  </TableHead>
                  <TableHead className="text-[9px] font-black uppercase text-slate-400 w-[96px]">
                    Data
                  </TableHead>
                  <TableHead className="text-[9px] font-black uppercase text-slate-400">
                    Descrizione & Stato
                  </TableHead>
                  <TableHead className="text-[9px] font-black uppercase text-slate-400">
                    Cat. / Conto / Budget
                  </TableHead>
                  <TableHead className="text-right pr-6 text-[9px] font-black uppercase text-slate-400 w-[120px]">
                    Importo
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {previewRows.map((row) => (
                  <TableRow
                    key={row.key}
                    className={
                      row.status === "error"
                        ? "bg-rose-50/40"
                        : row.status === "duplicate"
                        ? "bg-amber-50/40"
                        : "hover:bg-slate-50/50"
                    }
                  >
                    <TableCell className="pl-4 text-center align-top pt-3.5">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        disabled={row.status === "error"}
                        onChange={() => toggleRowSelection(row.key)}
                        className="h-4 w-4 accent-slate-900 rounded cursor-pointer disabled:opacity-30"
                      />
                    </TableCell>
                    <TableCell className="text-[10px] font-mono font-bold text-slate-400 align-top pt-3.5">
                      #{row.lineNumber}
                    </TableCell>
                    <TableCell className="text-[11px] font-bold text-slate-600 align-top pt-3.5">
                      {row.date
                        ? row.date.toLocaleDateString("it-IT")
                        : row.rawDate || "—"}
                    </TableCell>
                    <TableCell className="py-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900">
                          {row.label || "—"}
                        </span>
                        {row.status === "valid" && (
                          <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 border-none text-[8px] font-black uppercase px-1.5 py-0.5">
                            Valida
                          </Badge>
                        )}
                        {row.status === "duplicate" && (
                          <Badge className="bg-amber-200 text-amber-900 hover:bg-amber-200 border-none text-[8px] font-black uppercase px-1.5 py-0.5 flex items-center gap-1">
                            <AlertTriangle size={9} /> Possibile duplicato
                          </Badge>
                        )}
                        {row.status === "error" && (
                          <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100 border-none text-[8px] font-black uppercase px-1.5 py-0.5 flex items-center gap-1">
                            <XCircle size={9} /> Errore
                          </Badge>
                        )}
                      </div>

                      {row.errors.length > 0 && (
                        <p className="text-[10px] font-semibold text-rose-600 mt-1">
                          {row.errors.join(" • ")}
                        </p>
                      )}

                      {row.duplicateOf && (
                        <p className="text-[10px] font-semibold text-amber-800 mt-1">
                          Possibile duplicato di "{row.duplicateOf.label}" (
                          {row.duplicateSource === "batch"
                            ? `riga #${row.duplicateOf.lineNumber} di questo elenco`
                            : `${getTransactionDate(row.duplicateOf).toLocaleDateString("it-IT")} • € ${Number(row.duplicateOf.amount || 0).toFixed(2)}`}
                          ). Spunta la casella a sinistra per importarla comunque.
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="py-3 align-top">
                      <div className="flex flex-wrap gap-1">
                        <Badge
                          variant="secondary"
                          className="text-[8px] font-black uppercase bg-slate-100 text-slate-500 border-none px-1.5 py-0.5"
                        >
                          {row.category}
                        </Badge>
                        <Badge
                          variant="outline"
                          className="text-[8px] font-black uppercase text-slate-600 border-slate-200 px-1.5 py-0.5"
                        >
                          {row.conto}
                        </Badge>
                        {row.tipo === "uscita" && (
                          <Badge
                            className={`text-[8px] font-black uppercase border-none px-1.5 py-0.5 ${
                              row.conta_nel_budget
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {row.conta_nel_budget ? "Nel budget" : "Fuori budget"}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell
                      className={`text-right pr-6 py-3 align-top text-xs font-black ${
                        row.tipo === "entrata"
                          ? "text-emerald-600"
                          : row.tipo === "rimborso"
                          ? "text-blue-600"
                          : row.tipo === "trasferimento"
                          ? "text-violet-600"
                          : "text-slate-900"
                      }`}
                    >
                      {Number.isFinite(row.signedAmount)
                        ? `${row.signedAmount > 0 ? "+" : "-"} € ${row.amount.toLocaleString(
                            "it-IT",
                            { minimumFractionDigits: 2, maximumFractionDigits: 2 }
                          )}`
                        : "—"}
                    </TableCell>
                  </TableRow>
                ))}
                {previewRows.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-center py-8 text-xs font-bold text-slate-400"
                    >
                      Nessuna riga trovata nel testo incollato.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}

