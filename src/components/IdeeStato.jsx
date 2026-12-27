import React, { useState, useMemo, useRef, useEffect } from "react";
import { userConfigDoc } from "../utils/userScope";
import { db } from "../firebase/config";
import { doc, setDoc, collection, writeBatch, onSnapshot, Timestamp } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  FileText,
  Download,
  Upload,
  Copy,
  Check,
  CheckCircle2,
  ArrowLeft,
} from "lucide-react";
import { getAuthorName, resolveAuthorDisplay } from "../utils/authUser";
import { toMillis, formatIdeaDateTime } from "../utils/ideeUtils";
import {
  DEFAULT_IDEE_STATUSES,
  normalizeIdeaStatuses,
  isIdeaArchivedByMeta,
} from "../utils/ideeStatusesUtils";

export default function IdeeStato({
  ideas = [],
  aree = [],
  onBackToList,
}) {
  const auth = getAuth();
  const user = auth.currentUser;
  const fileInputRef = useRef(null);

  const [ideaStatuses, setIdeaStatuses] = useState(DEFAULT_IDEE_STATUSES);
  const [copied, setCopied] = useState(false);
  const [importing, setImporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(
      userConfigDoc(db, "settings", user.uid, "idee_statuses"),
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data()?.items)) {
          setIdeaStatuses(normalizeIdeaStatuses(snap.data().items));
        }
      }
    );
    return unsub;
  }, [user]);

  const latest30Ideas = useMemo(() => {
    return [...ideas]
      .sort(
        (a, b) =>
          toMillis(b.updatedAt || b.createdAt) - toMillis(a.updatedAt || a.createdAt)
      )
      .slice(0, 30);
  }, [ideas]);

  const latestComments = useMemo(() => {
    const all = [];
    ideas.forEach((idea) => {
      if (!Array.isArray(idea.commenti)) return;
      idea.commenti.forEach((c) => {
        all.push({
          ideaId: idea.id,
          ideaTitolo: idea.titolo || "(senza titolo)",
          autore: resolveAuthorDisplay({ autore: c.autore }, user),
          testo: c.testo || "",
          createdAt: c.createdAt,
          ms: toMillis(c.createdAt),
        });
      });
    });
    return all.sort((a, b) => b.ms - a.ms).slice(0, 20);
  }, [ideas, user]);

  const plainTextReport = useMemo(() => {
    const nowStr = new Date().toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

    const archiveCount = ideas.filter((i) => isIdeaArchivedByMeta(i, ideaStatuses)).length;
    const activeCount = ideas.length - archiveCount;

    const lines = [
      `STATO IDEE CONDIVISE (aggiornato al ${nowStr})`,
      "================================================================",
      `Totale idee: ${ideas.length} | Attive: ${activeCount} | Archivio: ${archiveCount}`,
      `Aree configurate: ${aree.join(", ")}`,
      "",
      `1) ULTIME ${latest30Ideas.length} IDEE (più recenti in alto)`,
      ...(latest30Ideas.length === 0
        ? ["- Nessuna idea presente."]
        : latest30Ideas.map((idea, idx) => {
            const autore = resolveAuthorDisplay(idea, user);
            const dataStr = formatIdeaDateTime(idea.updatedAt || idea.createdAt);
            const periodoPart = idea.periodo ? ` | Periodo: ${idea.periodo}` : "";
            const pinPart = idea.fissata ? "[FISSATA] " : "";
            return `${idx + 1}. ${pinPart}${idea.titolo} — Stato: ${
              idea.stato || "Nuova"
            } | Area: ${idea.area || "Altro"}${periodoPart} | Autore: ${autore} | Data: ${dataStr}`;
          })),
      "",
      `2) COMMENTI PIÙ RECENTI (${latestComments.length})`,
      ...(latestComments.length === 0
        ? ["- Nessun commento presente."]
        : latestComments.map(
            (c) =>
              `- [${formatIdeaDateTime(c.createdAt)}] ${c.autore} su "${c.ideaTitolo}": ${c.testo.replace(
                /\r?\n/g,
                " "
              )}`
          )),
    ];

    return lines.join("\n");
  }, [ideas, aree, ideaStatuses, latest30Ideas, latestComments, user]);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(plainTextReport);
      setCopied(true);
      setStatusMsg("Testo dello stato copiato negli appunti.");
      toast.success("Stato copiato negli appunti!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Impossibile copiare negli appunti.");
    }
  };

  const handleExportJson = () => {
    const payload = {
      app: "MyWealth-Idee",
      version: 1,
      exportedAt: new Date().toISOString(),
      aree,
      statuses: ideaStatuses,
      ideas,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateTag = new Date().toISOString().split("T")[0];
    a.href = url;
    a.download = `idee_backup_${dateTag}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(`Backup JSON esportato (${ideas.length} idee).`);
    toast.success("Backup JSON Idee esportato!");
  };

  const handleImportJsonFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      if (
        !parsed ||
        typeof parsed !== "object" ||
        (!Array.isArray(parsed.ideas) && !Array.isArray(parsed.aree))
      ) {
        toast.error("File JSON non valido per la sezione Idee.");
        return;
      }

      const ideasList = Array.isArray(parsed.ideas) ? parsed.ideas : [];
      const ok = window.confirm(
        `Importare questo backup JSON? Verranno ripristinate le aree e ${ideasList.length} idee.`
      );
      if (!ok) return;

      setImporting(true);
      const now = Timestamp.now();
      const author = getAuthorName(user);

      if (Array.isArray(parsed.aree) && parsed.aree.length > 0) {
        await setDoc(
          userConfigDoc(db, "idee_config", user.uid),
          {
            aree: parsed.aree,
            creato_da: user.uid,
            autore_nome: author,
            updatedAt: now,
          },
          { merge: true }
        );
      }

      if (ideasList.length > 0) {
        const colRef = collection(db, "idee");
        const CHUNK = 400;
        for (let i = 0; i < ideasList.length; i += CHUNK) {
          const slice = ideasList.slice(i, i + CHUNK);
          const batch = writeBatch(db);
          for (const item of slice) {
            const { id, ...rest } = item;
            const ref = id ? doc(colRef, id) : doc(colRef);
            batch.set(
              ref,
              {
                ...rest,
                userId: rest.userId || user.uid,
                autore: rest.autore || rest.creato_da || author,
                creato_da: rest.creato_da || rest.autore || author,
                updatedAt: now,
              },
              { merge: true }
            );
          }
          await batch.commit();
        }
      }

      const msg = `Backup JSON importato con successo (${ideasList.length} idee).`;
      setStatusMsg(msg);
      toast.success(msg);
    } catch (err) {
      console.error("Errore import JSON Idee:", err);
      toast.error("Errore nella lettura o importazione del file JSON.");
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Button
          id="btn-idee-stato-torna"
          data-testid="btn-idee-stato-torna"
          type="button"
          variant="outline"
          size="sm"
          onClick={onBackToList}
          className="rounded-xl text-xs font-bold h-9"
        >
          <ArrowLeft size={14} className="mr-1.5" /> Torna alla lista Idee
        </Button>
      </div>

      {statusMsg && (
        <div
          id="idee-stato-status"
          data-testid="idee-stato-status"
          role="status"
          className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-900 flex items-center gap-2"
        >
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          {statusMsg}
        </div>
      )}

      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden">
        <CardHeader className="pb-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100">
          <div>
            <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
              <FileText size={20} className="text-blue-600" />
              Stato Idee — Sola Lettura (#/idee/stato)
            </CardTitle>
            <p className="text-xs text-slate-500">
              Elenco in testo semplice delle ultime 30 idee e dei commenti più recenti, con Export e Import JSON.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              id="btn-idee-stato-copia"
              data-testid="btn-idee-stato-copia"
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
              id="btn-idee-export-json"
              data-testid="btn-idee-export-json"
              type="button"
              size="sm"
              onClick={handleExportJson}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold h-9"
            >
              <Download size={14} className="mr-1.5" /> Esporta JSON
            </Button>

            <input
              ref={fileInputRef}
              id="input-idee-import-json"
              data-testid="input-idee-import-json"
              type="file"
              accept=".json,application/json"
              onChange={handleImportJsonFile}
              className="hidden"
            />
            <Button
              id="btn-idee-import-json"
              data-testid="btn-idee-import-json"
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
            id="idee-stato-plain-text"
            data-testid="idee-stato-plain-text"
            className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed select-all"
          >
            {plainTextReport}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
