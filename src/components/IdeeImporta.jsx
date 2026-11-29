import React, { useState, useMemo } from "react";
import { db } from "../firebase/config";
import { collection, doc, writeBatch, Timestamp } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  Upload,
  Eye,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Calendar,
  ArrowLeft,
  FileText,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import { areDescriptionsSimilar } from "../utils/duplicateUtils";

const EXAMPLE_BLOCKS = `Weekend lungo a Lisbona
Periodo: primavera 2027
- Volo diretto da Bologna
- **Zona consigliata:** Baixa o Alfama
---
Controllare tariffe luce e gas prima dell'inverno
Periodo: ottobre 2026
Confrontare offerta attuale con mercato libero
---
Nuova scheda palestra 3 giorni
Focus su dorso e gambe`;

function parseIdeaBlocks(rawText) {
  if (!rawText || !rawText.trim()) return [];
  // Separa i blocchi su una riga contenente almeno tre trattini (---)
  const rawBlocks = rawText.split(/^\s*-{3,}\s*$/m);
  const parsed = [];

  rawBlocks.forEach((block, idx) => {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l, i, arr) => {
        // Rimuovi righe vuote iniziali e finali del blocco
        const firstNonEmpty = arr.findIndex((x) => x.trim() !== "");
        const lastNonEmpty = arr.length - 1 - [...arr].reverse().findIndex((x) => x.trim() !== "");
        if (firstNonEmpty === -1) return false;
        return i >= firstNonEmpty && i <= lastNonEmpty;
      });

    if (lines.length === 0) return;

    const titolo = lines[0].trim();
    if (!titolo) return;

    let periodo = "";
    const bodyLines = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const periodoMatch = line.match(/^\s*periodo\s*:\s*(.+)$/i);
      if (periodoMatch && !periodo) {
        periodo = periodoMatch[1].trim();
      } else {
        bodyLines.push(line);
      }
    }

    parsed.push({
      key: `blk_${idx}_${titolo.slice(0, 20)}`,
      index: parsed.length + 1,
      titolo,
      periodo,
      testo: bodyLines.join("\n").trim(),
      selected: true,
    });
  });

  return parsed;
}

export default function IdeeImporta({
  ideas = [],
  aree = [],
  onBackToList,
}) {
  const auth = getAuth();
  const user = auth.currentUser;
  const currentAuthor = getAuthorName(user);

  const [rawText, setRawText] = useState("");
  const [selectedArea, setSelectedArea] = useState(aree[0] || "Altro");
  const [selectedAutore, setSelectedAutore] = useState(currentAuthor);
  const [fonte, setFonte] = useState("");
  const [previewBlocks, setPreviewBlocks] = useState([]);
  const [hasPreview, setHasPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [resultMsg, setResultMsg] = useState("");

  const handleGeneratePreview = () => {
    setResultMsg("");
    const blocks = parseIdeaBlocks(rawText).map((b) => {
      const similar = ideas.find(
        (existing) =>
          existing.titolo && areDescriptionsSimilar(b.titolo, existing.titolo)
      );
      return {
        ...b,
        similarIdea: similar || null,
      };
    });
    setPreviewBlocks(blocks);
    setHasPreview(true);
  };

  const toggleSelect = (key) => {
    setPreviewBlocks((prev) =>
      prev.map((b) => (b.key === key ? { ...b, selected: !b.selected } : b))
    );
  };

  const selectedCount = useMemo(
    () => previewBlocks.filter((b) => b.selected).length,
    [previewBlocks]
  );

  const handleImport = async () => {
    if (!user) return;
    const toImport = previewBlocks.filter((b) => b.selected);
    if (toImport.length === 0) {
      toast.error("Nessuna idea selezionata da importare.");
      return;
    }

    setImporting(true);
    try {
      const now = Timestamp.now();
      const colRef = collection(db, "idee");
      const CHUNK = 400;

      for (let i = 0; i < toImport.length; i += CHUNK) {
        const slice = toImport.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const item of slice) {
          const ref = doc(colRef);
          batch.set(ref, {
            titolo: item.titolo,
            testo: item.testo,
            area: selectedArea || "Altro",
            periodo: item.periodo || "",
            tags: [],
            autore: selectedAutore || currentAuthor,
            creato_da: selectedAutore || currentAuthor,
            modificato_da: selectedAutore || currentAuthor,
            letta_da: [selectedAutore || currentAuthor],
            stato: "Nuova",
            priorita: "Normale",
            fissata: false,
            fonte: fonte.trim(),
            links: [],
            commenti: [],
            userId: user.uid,
            createdAt: now,
            updatedAt: now,
          });
        }
        await batch.commit();
      }

      const msg = `Importate ${toImport.length} idee in blocco (area: ${selectedArea}, autore: ${selectedAutore}).`;
      setResultMsg(msg);
      setRawText("");
      setPreviewBlocks([]);
      setHasPreview(false);
      toast.success(msg);
    } catch (err) {
      console.error("Errore import blocco idee:", err);
      toast.error("Errore durante l'importazione in blocco.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onBackToList}
          className="rounded-xl text-xs font-bold h-9"
        >
          <ArrowLeft size={14} className="mr-1.5" /> Torna alla lista Idee
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setRawText(EXAMPLE_BLOCKS)}
          className="rounded-xl text-xs font-bold h-9"
        >
          Inserisci esempio
        </Button>
      </div>

      {resultMsg && (
        <div
          id="idee-import-status"
          role="status"
          className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-900 flex items-center gap-2"
        >
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          {resultMsg}
        </div>
      )}

      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
            <FileText size={18} className="text-blue-600" />
            Inserimento in blocco (#/idee/importa)
          </CardTitle>
          <p className="text-xs text-slate-500">
            Separa ogni idea con una riga contenente <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold">---</code>. Prima riga = <strong>titolo</strong>, dalla seconda = <strong>testo</strong>. Una riga che inizia con <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold">Periodo:</code> diventa il periodo dell'idea.
          </p>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* OPZIONI PER TUTTO IL BLOCCO: AREA, AUTORE, FONTE */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
            <div className="space-y-1">
              <Label
                htmlFor="import-idee-area"
                className="text-[10px] font-black uppercase text-slate-400"
              >
                Area per tutto il blocco
              </Label>
              <select
                id="import-idee-area"
                value={selectedArea}
                onChange={(e) => setSelectedArea(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold outline-none"
              >
                {aree.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label
                htmlFor="import-idee-autore"
                className="text-[10px] font-black uppercase text-slate-400"
              >
                Autore per tutto il blocco
              </Label>
              <select
                id="import-idee-autore"
                value={selectedAutore}
                onChange={(e) => setSelectedAutore(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold outline-none"
              >
                <option value="Gioele">Gioele</option>
                <option value="Instinct">Instinct</option>
              </select>
            </div>

            <div className="space-y-1">
              <Label
                htmlFor="import-idee-fonte"
                className="text-[10px] font-black uppercase text-slate-400"
              >
                Fonte (facoltativa)
              </Label>
              <Input
                id="import-idee-fonte"
                placeholder='Es. "chat del 29/11/2026"'
                value={fonte}
                onChange={(e) => setFonte(e.target.value)}
                className="bg-white border-slate-200 rounded-xl h-9 text-xs font-semibold"
              />
            </div>
          </div>

          <textarea
            id="import-idee-textarea"
            rows={10}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={EXAMPLE_BLOCKS}
            className="w-full p-4 rounded-2xl bg-slate-50 border border-slate-200 font-mono text-xs text-slate-800 outline-none focus:ring-2 focus:ring-slate-900 resize-y"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              id="btn-anteprima-import-idee"
              type="button"
              onClick={handleGeneratePreview}
              disabled={!rawText.trim() || importing}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold h-10"
            >
              <Eye size={14} className="mr-1.5" /> Anteprima
            </Button>

            {hasPreview && (
              <Button
                id="btn-conferma-import-idee"
                type="button"
                onClick={handleImport}
                disabled={importing || selectedCount === 0}
                className="rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-black uppercase h-10"
              >
                <Upload size={14} className="mr-1.5" />
                {importing ? "Importazione..." : `Importa (${selectedCount})`}
              </Button>
            )}

            {(rawText || hasPreview) && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setRawText("");
                  setPreviewBlocks([]);
                  setHasPreview(false);
                }}
                className="rounded-xl text-xs font-bold text-slate-500 h-10"
              >
                <RotateCcw size={13} className="mr-1" /> Svuota
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ANTEPRIMA BLOCCHI */}
      {hasPreview && (
        <div className="space-y-3">
          <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 px-1">
            Anteprima ({previewBlocks.length} idee rilevate)
          </p>
          {previewBlocks.length === 0 ? (
            <p className="text-xs font-bold text-slate-400 text-center py-6 bg-white rounded-2xl border border-slate-100">
              Nessun blocco valido trovato nel testo incollato.
            </p>
          ) : (
            previewBlocks.map((b) => (
              <Card
                key={b.key}
                className={`border shadow-sm rounded-2xl bg-white ${
                  b.similarIdea ? "border-amber-300 bg-amber-50/30" : "border-slate-100"
                }`}
              >
                <CardContent className="p-4 flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={b.selected}
                    onChange={() => toggleSelect(b.key)}
                    className="mt-1 h-4 w-4 accent-slate-900 rounded cursor-pointer"
                  />
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge className="bg-slate-900 text-white border-none text-[9px] font-black uppercase">
                        {selectedArea}
                      </Badge>
                      <Badge className="bg-blue-100 text-blue-800 border-none text-[9px] font-black uppercase">
                        {selectedAutore}
                      </Badge>
                      {b.periodo && (
                        <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[9px] font-black flex items-center gap-1">
                          <Calendar size={9} /> {b.periodo}
                        </Badge>
                      )}
                      {b.similarIdea && (
                        <Badge className="bg-amber-200 text-amber-900 border-none text-[9px] font-black uppercase flex items-center gap-1">
                          <AlertTriangle size={9} /> Simile a "{b.similarIdea.titolo}"
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm font-black text-slate-900">{b.titolo}</p>
                    {b.testo && (
                      <p className="text-xs text-slate-600 whitespace-pre-wrap">
                        {b.testo}
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}