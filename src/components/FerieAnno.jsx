import React, { useState, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Plus, Calendar as CalendarIcon, CheckCircle2, Clock } from "lucide-react";
import { FERIE_CATEGORIES_META } from "../utils/ferieUtils";

const MONTH_NAMES = [
  "Gennaio", "Febbraio", "Marzo", "Aprile",
  "Maggio", "Giugno", "Luglio", "Agosto",
  "Settembre", "Ottobre", "Novembre", "Dicembre",
];

const WEEKDAYS_SHORT = ["L", "M", "M", "G", "V", "S", "D"];

function toIso(year, monthIdx, day) {
  return `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function addDaysIso(iso, delta) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + delta);
  return toIso(d.getFullYear(), d.getMonth(), d.getDate());
}

function getCategoryName(catId) {
  return FERIE_CATEGORIES_META.find((c) => c.id === catId)?.nome || catId;
}

const LEGEND_ITEMS = [
  { label: "Festività", cls: "bg-pink-200 text-pink-900" },
  { label: "Possibile ponte", cls: "bg-sky-200 text-sky-900" },
  { label: "Ferie fatte", cls: "bg-blue-600 text-white" },
  { label: "Ferie pianificate", cls: "bg-indigo-200 text-indigo-900 ring-1 ring-indigo-400" },
  { label: "Misto", cls: "bg-purple-500 text-white" },
  { label: "Venerdì perm. ore", cls: "bg-yellow-300 text-yellow-950" },
  { label: "Pre-ferie", cls: "bg-emerald-200 text-emerald-900" },
  { label: "Giustificata", cls: "bg-orange-300 text-orange-950" },
];

export default function FerieAnno({
  records = [],
  config,
  selectedYear,
  onSelectYear,
  onAddAbsenceForDate,
}) {
  const [selectedDayIso, setSelectedDayIso] = useState(null);
  const yearNum = Number(selectedYear) || 2026;

  // Mappa festività / chiusure / semi-festivi dell'anno
  const holidaysMap = useMemo(() => {
    const map = new Map();
    const list = config?.anni?.[String(yearNum)]?.festivita || [];
    list.forEach((h) => {
      if (h.data) map.set(h.data, h);
    });
    return map;
  }, [config, yearNum]);

  // Mappa righe registro per data
  const recordsByDate = useMemo(() => {
    const map = new Map();
    records.forEach((r) => {
      if (!r.data || !String(r.data).startsWith(String(yearNum))) return;
      if (!map.has(r.data)) map.set(r.data, []);
      map.get(r.data).push(r);
    });
    return map;
  }, [records, yearNum]);

  const isNonWorking = (iso) => {
    const d = new Date(iso + "T12:00:00");
    const dow = d.getDay();
    if (dow === 0 || dow === 6) return true;
    const h = holidaysMap.get(iso);
    if (h && h.tipo !== "semi_festivo") return true;
    return false;
  };

  // Classifica ogni giorno dell'anno per colore e label
  const dayInfoMap = useMemo(() => {
    const map = new Map();

    // Primo passaggio: identifica tutti i giorni con assenze (per calcolare pre-ferie)
    const absenceDates = new Set(recordsByDate.keys());

    for (let m = 0; m < 12; m++) {
      const daysInMonth = new Date(yearNum, m + 1, 0).getDate();
      for (let day = 1; day <= daysInMonth; day++) {
        const iso = toIso(yearNum, m, day);
        const d = new Date(yearNum, m, day, 12, 0, 0);
        const dow = d.getDay(); // 0=Dom, 1=Lun, ..., 5=Ven, 6=Sab
        const isWeekend = dow === 0 || dow === 6;
        const holiday = holidaysMap.get(iso) || null;
        const dayRecords = recordsByDate.get(iso) || [];

        let cellClass = isWeekend
          ? "bg-slate-100 text-slate-400"
          : "bg-white text-slate-700 hover:bg-slate-100";
        let tag = isWeekend ? "Weekend" : "Lavorativo";

        if (dayRecords.length > 0) {
          const isMisto = dayRecords.length > 1;
          const hasGiustificata = dayRecords.some(
            (r) => r.categoria === "assenze_giustificate"
          );
          const isFridayHourPerm =
            dow === 5 &&
            dayRecords.some(
              (r) =>
                r.unita === "ore" ||
                ["ferie_ore", "ex_festivita", "art_39", "banca_ore"].includes(
                  r.categoria
                )
            );
          const allFatto = dayRecords.every((r) => r.stato === "Fatto");

          if (isMisto) {
            cellClass = "bg-purple-500 text-white font-black";
            tag = "Misto";
          } else if (hasGiustificata) {
            cellClass = "bg-orange-300 text-orange-950 font-black";
            tag = "Assenza giustificata";
          } else if (isFridayHourPerm) {
            cellClass = "bg-yellow-300 text-yellow-950 font-black";
            tag = "Venerdì permesso a ore";
          } else if (allFatto) {
            cellClass = "bg-blue-600 text-white font-black";
            tag = "Ferie / permesso (Fatto)";
          } else {
            cellClass =
              "bg-indigo-200 text-indigo-950 font-black ring-1 ring-inset ring-indigo-400";
            tag = "Ferie / permesso (Pianificato)";
          }
        } else if (holiday && holiday.tipo !== "semi_festivo") {
          cellClass = "bg-pink-200 text-pink-900 font-black";
          tag = holiday.nome;
        } else if (!isWeekend) {
          // Controlla se è possibile ponte (giorno lavorativo tra due giorni non lavorativi)
          const prevIso = addDaysIso(iso, -1);
          const nextIso = addDaysIso(iso, 1);
          const isPonte = isNonWorking(prevIso) && isNonWorking(nextIso);

          // Controlla se è pre-ferie (il giorno dopo ha un'assenza nel registro)
          const isPreFerie = absenceDates.has(nextIso);

          if (isPreFerie) {
            cellClass = "bg-emerald-200 text-emerald-900 font-black";
            tag = "Giorno pre-ferie";
          } else if (isPonte) {
            cellClass = "bg-sky-200 text-sky-900 font-black";
            tag = "Possibile ponte";
          } else if (holiday && holiday.tipo === "semi_festivo") {
            cellClass = "bg-pink-100 text-pink-800 font-bold ring-1 ring-inset ring-pink-300";
            tag = holiday.nome;
          }
        }

        map.set(iso, {
          iso,
          day,
          monthIdx: m,
          dow,
          isWeekend,
          holiday,
          records: dayRecords,
          cellClass,
          tag,
        });
      }
    }

    return map;
  }, [yearNum, holidaysMap, recordsByDate]);

  const selectedDayInfo = selectedDayIso ? dayInfoMap.get(selectedDayIso) : null;

  return (
    <div className="space-y-3">
      {/* BARRA COMPATTA: LEGENDA + INTERRUTTORE 2026 / 2027 */}
      <div className="bg-white px-4 py-2.5 rounded-2xl border border-slate-100 shadow-sm flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {LEGEND_ITEMS.map((item) => (
            <span
              key={item.label}
              className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-tight ${item.cls}`}
            >
              {item.label}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl shrink-0">
          {["2026", "2027"].map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => onSelectYear(yr)}
              className={`px-3 py-1 rounded-lg text-[11px] font-black transition-all ${
                String(selectedYear) === yr
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {yr}
            </button>
          ))}
        </div>
      </div>

      {/* GRIGLIA 12 MESI TUTTI VISIBILI SENZA SCROLL (3 per riga su telefono, 4 su desktop) */}
      <div className="grid grid-cols-3 lg:grid-cols-4 gap-2">
        {MONTH_NAMES.map((mName, mIdx) => {
          const daysInMonth = new Date(yearNum, mIdx + 1, 0).getDate();
          // Lun = 0 ... Dom = 6
          const firstDow = (new Date(yearNum, mIdx, 1).getDay() + 6) % 7;
          const blanks = Array.from({ length: firstDow });
          const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

          return (
            <Card
              key={mName}
              className="border border-slate-100 shadow-sm rounded-2xl bg-white overflow-hidden"
            >
              <CardContent className="p-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-800 text-center mb-1">
                  {mName}
                </p>
                <div className="grid grid-cols-7 gap-0.5 text-center mb-0.5">
                  {WEEKDAYS_SHORT.map((w, idx) => (
                    <span
                      key={idx}
                      className={`text-[8px] font-black ${
                        idx >= 5 ? "text-slate-300" : "text-slate-400"
                      }`}
                    >
                      {w}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-0.5">
                  {blanks.map((_, i) => (
                    <div key={`b-${i}`} className="h-5" />
                  ))}
                  {days.map((day) => {
                    const iso = toIso(yearNum, mIdx, day);
                    const info = dayInfoMap.get(iso);
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => setSelectedDayIso(iso)}
                        title={`${iso} — ${info?.tag || ""}`}
                        className={`h-5 w-full rounded-[4px] text-[10px] leading-none flex items-center justify-center transition-transform active:scale-90 ${
                          info?.cellClass || "bg-white text-slate-700"
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* DIALOG DETTAGLIO GIORNO */}
      <Dialog
        open={!!selectedDayInfo}
        onOpenChange={(open) => !open && setSelectedDayIso(null)}
      >
        <DialogContent className="sm:max-w-[440px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black capitalize flex items-center gap-2">
              <CalendarIcon size={18} className="text-blue-600" />
              {selectedDayInfo
                ? new Date(selectedDayInfo.iso + "T12:00:00").toLocaleDateString(
                    "it-IT",
                    {
                      weekday: "long",
                      day: "2-digit",
                      month: "long",
                      year: "numeric",
                    }
                  )
                : ""}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {selectedDayInfo?.tag}
              {selectedDayInfo?.holiday?.orario
                ? ` • Orario ${selectedDayInfo.holiday.orario}`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {selectedDayInfo && (
            <div className="space-y-4 py-2">
              {selectedDayInfo.records.length === 0 ? (
                <p className="text-xs text-slate-400 font-bold text-center py-4 bg-slate-50 rounded-2xl">
                  Nessuna assenza registrata in questa data.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedDayInfo.records.map((rec) => (
                    <div
                      key={rec.id}
                      className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex justify-between items-start gap-2"
                    >
                      <div>
                        <p className="text-xs font-black text-slate-900">
                          {getCategoryName(rec.categoria)}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-600">
                          {rec.momento}
                          {rec.quantita ? ` • ${rec.quantita} ${rec.unita || ""}` : ""}
                        </p>
                        {rec.voce && (
                          <p className="text-[11px] font-bold text-blue-700 mt-0.5">
                            Voce: {rec.voce}
                          </p>
                        )}
                        {rec.nota && (
                          <p className="text-[10px] text-slate-500 italic mt-0.5">
                            {rec.nota}
                          </p>
                        )}
                      </div>
                      <Badge
                        className={`border-none text-[9px] font-black uppercase shrink-0 flex items-center gap-1 ${
                          rec.stato === "Fatto"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {rec.stato === "Fatto" ? (
                          <CheckCircle2 size={10} />
                        ) : (
                          <Clock size={10} />
                        )}
                        {rec.stato}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              <Button
                type="button"
                onClick={() => {
                  const target = selectedDayInfo.iso;
                  setSelectedDayIso(null);
                  onAddAbsenceForDate(target);
                }}
                className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs uppercase tracking-wider"
              >
                <Plus size={15} className="mr-1.5" />
                Aggiungi assenza per questa data
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}