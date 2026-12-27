import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RefreshCw, CheckCircle2, Database } from "lucide-react";
import { toast } from "sonner";
import { db } from "../firebase/config";
import { runAutomaticHubMigration } from "../utils/migrationHub";

export default function SettingsMigrationCard({ user }) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);

  const handleRun = async (force = false) => {
    if (!user) return;
    setRunning(true);
    try {
      const res = await runAutomaticHubMigration(db, user, { force });
      setResult(res);
      if (res.skipped) {
        toast.info("Migrazione Hub già completata in precedenza.");
      } else {
        toast.success("Migrazione automatica Hub completata con backup!");
      }
    } catch (err) {
      console.error("Errore migrazione Hub:", err);
      toast.error(err.message || "Errore durante la migrazione Hub.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
            <Database size={20} />
          </div>
          <div>
            <CardTitle className="text-base font-black">
              Migrazione Automatica Hub (Idee, Vacanze, Ferie)
            </CardTitle>
            <p className="text-xs text-slate-500">
              Crea un backup su Firestore e allinea stati, ID, autore e documenti scopati senza perdere dati.
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={running}
            onClick={() => handleRun(true)}
            className="rounded-xl font-bold text-xs"
          >
            <RefreshCw size={14} className={`mr-2 ${running ? "animate-spin" : ""}`} />
            {running ? "Migrazione..." : "Ri-esegui migrazione"}
          </Button>
        </div>
      </CardHeader>
      {result && (
        <CardContent className="pt-2">
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 space-y-1">
            <p className="font-black flex items-center gap-1.5">
              <CheckCircle2 size={15} className="text-emerald-600" />
              {result.skipped ? "Già migrato in precedenza" : "Migrazione completata"}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Badge className="bg-white text-slate-800 border border-emerald-200">
                Idee aggiornate: {result.counts?.ideeMigrated ?? 0}
              </Badge>
              <Badge className="bg-white text-slate-800 border border-emerald-200">
                Viaggi unificati: {result.counts?.tripsUnifiedMigrated ?? 0}
              </Badge>
              <Badge className="bg-white text-slate-800 border border-emerald-200">
                Stati viaggi: {result.counts?.tripStatusesMigrated ?? 0}
              </Badge>
              <Badge className="bg-white text-slate-800 border border-emerald-200">
                Registro ferie: {result.counts?.ferieRecsMigrated ?? 0}
              </Badge>
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
