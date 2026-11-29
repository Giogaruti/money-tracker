import { formatCurrency } from "../utils/financeUtils";
import React, { useState, useMemo, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { TrendingUp, ArrowLeft } from "lucide-react";
import {
  getAllRecordedExerciseNames,
  computeExerciseHistory,
} from "../utils/palestraUtils";

export default function PalestraAnalisi({ workouts = [], onBack }) {
  const exerciseNames = useMemo(
    () => getAllRecordedExerciseNames(workouts),
    [workouts]
  );

  const [selectedExercise, setSelectedExercise] = useState("");

  useEffect(() => {
    if (!selectedExercise && exerciseNames.length > 0) {
      setSelectedExercise(exerciseNames[0]);
    } else if (
      selectedExercise &&
      exerciseNames.length > 0 &&
      !exerciseNames.includes(selectedExercise)
    ) {
      setSelectedExercise(exerciseNames[0]);
    }
  }, [exerciseNames, selectedExercise]);

  const { rows, summary } = useMemo(
    () => computeExerciseHistory(workouts, selectedExercise),
    [workouts, selectedExercise]
  );

  return (
    <div id="palestra-analisi-page" data-testid="palestra-analisi-page" className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Button
          id="btn-palestra-analisi-torna"
          data-testid="btn-palestra-analisi-torna"
          type="button"
          variant="outline"
          onClick={onBack}
          className="rounded-xl text-xs font-bold min-h-[44px]"
        >
          <ArrowLeft size={14} className="mr-1.5" /> Torna a Palestra
        </Button>
      </div>

      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
            <TrendingUp size={20} className="text-blue-600" />
            Analisi Progressione Esercizi (#/palestra/analisi)
          </CardTitle>
          <p className="text-xs text-slate-500">
            Scegli un esercizio tra tutti quelli registrati (anche se rimossi dalla scheda attuale) per vedere la storia nel tempo.
          </p>
        </CardHeader>

        <CardContent className="space-y-5">
          {exerciseNames.length === 0 ? (
            <p className="text-center text-slate-500 font-bold text-xs py-8 bg-slate-50 rounded-2xl">
              Nessun esercizio registrato ancora. Salva il tuo primo allenamento per vedere l'analisi.
            </p>
          ) : (
            <>
              <div className="space-y-1.5 max-w-md">
                <Label
                  htmlFor="palestra-analisi-select"
                  className="text-[10px] font-black uppercase text-slate-400"
                >
                  Seleziona esercizio ({exerciseNames.length} disponibili)
                </Label>
                <select
                  id="palestra-analisi-select"
                  data-testid="palestra-analisi-select"
                  name="esercizioAnalisi"
                  value={selectedExercise}
                  onChange={(e) => setSelectedExercise(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-black text-slate-900 outline-none"
                >
                  {exerciseNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              {/* RIEPILOGO TESTUALE ANDAMENTO */}
              {summary && (
                <div
                  id="palestra-analisi-summary"
                  data-testid="palestra-analisi-summary"
                  className="p-4 rounded-2xl bg-slate-900 text-white grid grid-cols-1 md:grid-cols-3 gap-3 text-xs"
                >
                  <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                    <p className="text-[9px] font-black uppercase text-slate-400">
                      Carico massimo (primo → ultimo)
                    </p>
                    <p className="text-base font-black mt-1">
                      {summary.firstMaxKg} kg → {summary.lastMaxKg} kg{" "}
                      <span
                        className={
                          summary.diffMaxKg >= 0 ? "text-emerald-400" : "text-rose-400"
                        }
                      >
                        ({summary.diffMaxKg >= 0 ? "+" : ""}
                        {summary.diffMaxKg} kg)
                      </span>
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Dal {summary.firstDate} al {summary.lastDate}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                    <p className="text-[9px] font-black uppercase text-slate-400">
                      Ripetizioni totali (primo → ultimo)
                    </p>
                    <p className="text-base font-black mt-1">
                      {summary.firstTotalReps} → {summary.lastTotalReps}{" "}
                      <span
                        className={
                          summary.diffTotalReps >= 0 ? "text-emerald-400" : "text-rose-400"
                        }
                      >
                        ({summary.diffTotalReps >= 0 ? "+" : ""}
                        {summary.diffTotalReps})
                      </span>
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Sessioni registrate: {summary.sessionsCount}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                    <p className="text-[9px] font-black uppercase text-slate-400">
                      Ultimo volume totale
                    </p>
                    <p className="text-base font-black text-blue-400 mt-1">
                      {summary.lastVolume.toLocaleString("it-IT")} kg
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Somma di (ripetizioni × carico)
                    </p>
                  </div>
                </div>
              )}

              {/* PICCOLO GRAFICO ANDAMENTO CARICO MASSIMO */}
              {rows.length > 1 && (
                <div className="h-52 w-full bg-slate-50 rounded-2xl p-3 border border-slate-100">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={rows}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="dataLabel" tick={{ fontSize: 12, fontWeight: 700 }} />
                      <YAxis tick={{ fontSize: 12, fontWeight: 700 }} width={36} />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="maxKg"
                        name="Carico max (kg)"
                        stroke="#2563eb"
                        strokeWidth={3}
                        dot={{ r: 4 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* TABELLA STORIA COMPLETA (OGNI NUMERO LEGGIBILE NEL DOM) */}
              <div className="rounded-2xl border border-slate-100 overflow-x-auto">
                <Table>
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      <TableHead className="pl-4 text-[10px] font-black uppercase text-slate-400">
                        Data
                      </TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-slate-400">
                        Serie (rip. × kg)
                      </TableHead>
                      <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">
                        Carico max
                      </TableHead>
                      <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">
                        Rip. tot.
                      </TableHead>
                      <TableHead className="text-right pr-4 text-[10px] font-black uppercase text-slate-400">
                        Volume
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...rows].reverse().map((r) => (
                      <TableRow key={r.workoutId}>
                        <TableCell className="pl-4 text-xs font-black text-slate-900 whitespace-nowrap">
                          {r.dataLabel}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-slate-700">
                          {r.serieLabel}
                          {r.nota ? (
                            <span className="block text-[10px] text-slate-400 italic">
                              {r.nota}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right text-xs font-black text-slate-900">
                          {r.maxKg} kg
                        </TableCell>
                        <TableCell className="text-right text-xs font-bold text-slate-700">
                          {r.totalReps}
                        </TableCell>
                        <TableCell className="text-right pr-4 text-xs font-black text-blue-700">
                          {r.volume.toLocaleString("it-IT")} kg
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}


