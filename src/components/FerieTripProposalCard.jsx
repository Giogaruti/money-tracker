import React, { useMemo, useState } from "react";
import { db } from "../firebase/config";
import { collection, addDoc, updateDoc, doc, Timestamp } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { CalendarClock, CheckCircle2 } from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import { computeTripLeaveProposal } from "../utils/tripsUnifiedUtils";

export default function FerieTripProposalCard({
  trips = [],
  ferieConfig = null,
  existingRecords = [],
  onConfirmed,
}) {
  const auth = getAuth();
  const user = auth.currentUser;
  const [confirmingId, setConfirmingId] = useState(null);

  const proposals = useMemo(() => {
    return (trips || [])
      .map((trip) => ({
        trip,
        proposal: computeTripLeaveProposal(trip, ferieConfig, existingRecords),
      }))
      .filter(({ proposal }) => proposal.eligible && proposal.days.some((d) => !d.alreadyInRegistro));
  }, [trips, ferieConfig, existingRecords]);

  if (proposals.length === 0) return null;

  const handleConfirmProposal = async (trip, proposal) => {
    if (!user) return;
    const pendingDays = proposal.days.filter((d) => !d.alreadyInRegistro);
    if (pendingDays.length === 0) return;

    setConfirmingId(trip.id);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const createdIds = [];

      for (const day of pendingDays) {
        const ref = await addDoc(collection(db, "ferie_registro"), {
          data: day.data,
          anno: day.data.slice(0, 4),
          categoria: "ferie_giorni",
          quantita: day.quantita,
          unita: "giorni",
          momento: day.momento,
          stato: trip.stato === "Conclusa" ? "Fatto" : "Pianificato",
          voce: trip.nome,
          tripId: trip.id,
          nota: `Proposta automatica da viaggio "${trip.nome}"`,
          userId: user.uid,
          creato_da: user.uid,
          autore_nome: author,
          createdAt: now,
          updatedAt: now,
        });
        createdIds.push(ref.id);
      }

      const prevLinked = Array.isArray(trip.ferieCollegate) ? trip.ferieCollegate : [];
      await updateDoc(doc(db, "trips_unified", trip.id), {
        ferieCollegate: Array.from(new Set([...prevLinked, ...createdIds])),
        updatedAt: now,
      });

      toast.success(`Inseriti ${proposal.totalDays} giorni di ferie per "${trip.nome}"`);
      if (onConfirmed) onConfirmed();
    } catch (err) {
      console.error("Errore conferma proposta ferie:", err);
      toast.error("Errore durante l'inserimento in Ferie.");
    } finally {
      setConfirmingId(null);
    }
  };

  return (
    <Card className="border-2 border-blue-200 shadow-lg rounded-[2rem] bg-white">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
          <CalendarClock size={18} className="text-blue-600" />
          Proposte Ferie da Vacanze con date ({proposals.length})
        </CardTitle>
        <p className="text-xs text-slate-500">
          Lun–Gio = 1 giorno, Venerdì = 0,5 giorni (mezza giornata), esclusi festivi e chiusure. Nulla viene scritto finché non confermi.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {proposals.map(({ trip, proposal }) => {
          const pendingCount = proposal.days.filter((d) => !d.alreadyInRegistro).length;
          return (
            <div
              key={trip.id}
              className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-black text-slate-900">{trip.nome}</p>
                  <Badge className="bg-blue-100 text-blue-800 border-none text-[9px] font-black uppercase">
                    {trip.dataInizio} → {trip.dataFine || trip.dataInizio}
                  </Badge>
                </div>
                <p className="text-xs font-bold text-slate-600 mt-1">
                  Ferie necessarie: <strong>{proposal.totalDays} giorni</strong> ({proposal.fullDays} Lun–Gio + {proposal.halfFridays} Ven mezza giornata) • {pendingCount} giorni da inserire
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={confirmingId === trip.id}
                onClick={() => handleConfirmProposal(trip, proposal)}
                className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shrink-0"
              >
                <CheckCircle2 size={14} className="mr-1.5" />
                {confirmingId === trip.id ? "Inserimento..." : "Conferma in Ferie"}
              </Button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
