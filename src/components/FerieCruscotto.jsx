import React, { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { FERIE_CATEGORIES_META } from "../utils/ferieUtils";
import { computeBancaOreState, formatOre } from "../utils/bancaOreUtils";

const ITALIAN_MONTHS = {
  gennaio: 0,
  febbraio: 1,
  marzo: 2,
  aprile: 3,
  maggio: 4,
  giugno: 5,
  luglio: 6,
  agosto: 7,
  settembre: 8,
  ottobre: 9,
  novembre: 10,
  dicembre: 11,
};

/**
 * Ricava una data di scadenza stimata dal testo del campo `scadenza` per l'anno selezionato.
 * Gestisce: "31/12 dell'anno", "31/12/2026", "Giugno 2028", ecc.
 */
function resolveExpiryDate(scadenzaText, selectedYear) {
  const s = String(scadenzaText || "").toLowerCase().trim();
  if (!s || s.includes("nessuna")) return null;

  // Formato DD/MM/YYYY
  const fullMatch = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (fullMatch) {
    return new Date(
      Number(fullMatch[3]),
      Number(fullMatch[2]) - 1,
      Number(fullMatch[1]),
      23,
      59,
      59
    );
  }

  // Formato DD/MM (es. "31/12 dell'anno")
  const shortMatch = s.match(/(\d{1,2})\/(\d{1,2})/);
  if (shortMatch) {
    return new Date(
      Number(selectedYear),
      Number(shortMatch[2]) - 1,
      Number(shortMatch[1]),
      23,
      59,
      59
    );
  }

  // Formato "mese YYYY" (es. "giugno 2028") -> ultimo giorno del mese
  for (const [mName, mIdx] of Object.entries(ITALIAN_MONTHS)) {
    const mRegex = new RegExp(`${mName}\\s+(\\d{4})`, "i");
    const m = s.match(mRegex);
    if (m) {
      const yr = Number(m[1]);
      return new Date(yr, mIdx + 1, 0, 23, 59, 59);
    }
  }

  return null;
}

/**
 * Estrae eventuale limite massimo di riporto dal testo (es. "massimo 5 giorni" -> 5).
 */
function resolveMaxRiporto(catId, riportoText, configLimiteGiorni) {
  if (catId === "ferie_giorni") {
    return configLimiteGiorni !== null && configLimiteGiorni !== undefined
      ? Number(configLimiteGiorni)
      : null;
  }
  const s = String(riportoText || "").toLowerCase();
  const match = s.match(/massimo\s+(\d+(?:[.,]\d+)?)\s*(giorn|or)/i);
  if (match) {
    const n = parseFloat(match[1].replace(",", "."));
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function formatQty(val, unita) {
  if (val === null || val === undefined || val === "") return "da definire";
  const num = Math.round((Number(val) + Number.EPSILON) * 100) / 100;
  const formatted = num.toLocaleString("it-IT", { maximumFractionDigits: 2 });
  return unita ? `${formatted} ${unita}` : formatted;
}

export default function FerieCruscotto({ records = [], config, bancaOreDoc = null, selectedYear }) {
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const sogliaMesi = config?.sogliaAvvisoScadenzaMesi ?? null;
  const twoMonthsFromToday = useMemo(() => {
    if (sogliaMesi === null || !Number.isFinite(Number(sogliaMesi))) return null;
    const d = new Date(today);
    d.setMonth(d.getMonth() + Number(sogliaMesi));
    return d;
  }, [today, sogliaMesi]);

  const yearRecords = useMemo(
    () => records.filter((r) => String(r.data || "").startsWith(String(selectedYear))),
    [records, selectedYear]
  );

  const bancaOreState = useMemo(
    () => computeBancaOreState(bancaOreDoc, records),
    [bancaOreDoc, records]
  );

  const rows = useMemo(() => {
    const yearDotazioni = config?.anni?.[selectedYear]?.dotazioni || {};
    const scadenzeMap = config?.scadenze || {};

    return FERIE_CATEGORIES_META.map((cat) => {
      const catRecords = yearRecords.filter((r) => r.categoria === cat.id);
      const scadObj = scadenzeMap[cat.id] || {
        scadenza: cat.defaultScadenza,
        riporto: cat.defaultRiporto,
      };

      // Banca ore: calcolo a differenza e lotti (Step 20)
      if (cat.isBancaOre) {
        return {
          ...cat,
          mode: "banca_ore",
          scadenza: scadObj.scadenza,
          riporto: scadObj.riporto,
          bancaOre: bancaOreState,
          warnings: bancaOreState.lotWarnings || [],
        };
      }

      // Assenze giustificate: solo conteggio eventi
      if (!cat.consuma) {
        const fatti = catRecords.filter((r) => r.stato === "Fatto").length;
        const pianificati = catRecords.filter((r) => r.stato === "Pianificato").length;
        return {
          ...cat,
          mode: "conteggio",
          fatti,
          pianificati,
          scadenza: scadObj.scadenza,
          warnings: [],
        };
      }

      // Categorie a consumo standard
      const rawDot = yearDotazioni[cat.id]?.valore;
      const hasDotazione =
        rawDot !== "" && rawDot !== null && rawDot !== undefined && Number.isFinite(Number(rawDot));
      const dotazione = hasDotazione ? Number(rawDot) : null;

      const usato =
        Math.round(
          (catRecords
            .filter((r) => r.stato === "Fatto")
            .reduce((sum, r) => sum + (Number(r.quantita) || 0), 0) +
            Number.EPSILON) *
            100
        ) / 100;

      const pianificato =
        Math.round(
          (catRecords
            .filter((r) => r.stato === "Pianificato")
            .reduce((sum, r) => sum + (Number(r.quantita) || 0), 0) +
            Number.EPSILON) *
            100
        ) / 100;

      const disponibileOggi =
        dotazione !== null
          ? Math.round((dotazione - usato + Number.EPSILON) * 100) / 100
          : null;

      const residuoDopoPianificati =
        dotazione !== null
          ? Math.round((dotazione - usato - pianificato + Number.EPSILON) * 100) / 100
          : null;

      // Calcolo avvisi testuali
      const warnings = [];
      if (residuoDopoPianificati !== null && residuoDopoPianificati > 0) {
        // 1. Scadenza entro 2 mesi
        const expiryDate = resolveExpiryDate(scadObj.scadenza, selectedYear);
        if (expiryDate && twoMonthsFromToday && expiryDate >= today && expiryDate <= twoMonthsFromToday) {
          warnings.push(
            `Scadenza entro ${sogliaMesi} mesi (${expiryDate.toLocaleDateString("it-IT")}): restano ${formatQty(
              residuoDopoPianificati,
              cat.unita
            )} non pianificati.`
          );
        } else if (expiryDate && expiryDate < today) {
          warnings.push(
            `Scadenza superata (${expiryDate.toLocaleDateString("it-IT")}) con residuo ${formatQty(
              residuoDopoPianificati,
              cat.unita
            )}.`
          );
        }

        // 2. Riporto oltre il massimo consentito (es. ferie in giorni > 5 al 31/12)
        const maxRiporto = resolveMaxRiporto(cat.id, scadObj.riporto, config?.limiteRiportoGiorni);
        if (maxRiporto !== null && residuoDopoPianificati > maxRiporto) {
          const eccedenza =
            Math.round((residuoDopoPianificati - maxRiporto + Number.EPSILON) * 100) / 100;
          warnings.push(
            `Riporto oltre il massimo consentito (${maxRiporto} ${cat.unita} al 31/12): residuo ${formatQty(
              residuoDopoPianificati,
              cat.unita
            )} (+${formatQty(eccedenza, cat.unita)} in eccesso).`
          );
        }
      }

      if (residuoDopoPianificati !== null && residuoDopoPianificati < 0) {
        warnings.push(
          `Saldo negativo dopo pianificati (${formatQty(residuoDopoPianificati, cat.unita)}).`
        );
      }

      return {
        ...cat,
        mode: "consumo",
        dotazione,
        usato,
        pianificato,
        disponibileOggi,
        residuoDopoPianificati,
        scadenza: scadObj.scadenza,
        riporto: scadObj.riporto,
        warnings,
      };
    });
  }, [config, yearRecords, selectedYear, today, twoMonthsFromToday, bancaOreState]);

  const allWarnings = useMemo(
    () =>
      rows.flatMap((r) =>
        r.warnings.map((w) => ({ categoria: r.nome, text: w }))
      ),
    [rows]
  );

  return (
    <Card
      id="ferie-cruscotto-saldi"
      className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden"
    >
      <CardHeader className="pb-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-slate-100">
        <div>
          <CardTitle className="text-lg font-black text-slate-900">
            Cruscotto Saldi — {selectedYear}
          </CardTitle>
          <p className="text-xs text-slate-500">
            Riepilogo testuale live dal Registro: Disponibile oggi = Dotazione − Usato • Residuo = Dotazione − Usato − Pianificato.
          </p>
        </div>
        {allWarnings.length > 0 ? (
          <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100 border-none text-[10px] font-black uppercase px-3 py-1">
            {allWarnings.length} {allWarnings.length === 1 ? "avviso" : "avvisi"}
          </Badge>
        ) : (
          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-none text-[10px] font-black uppercase px-3 py-1 flex items-center gap-1">
            <CheckCircle2 size={11} /> Nessun avviso
          </Badge>
        )}
      </CardHeader>

      <CardContent className="p-5 space-y-4">
        {/* BANNER AVVISI TESTUALI IN EVIDENZA */}
        {allWarnings.length > 0 && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1.5"
          >
            <p className="text-[10px] font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
              <AlertTriangle size={13} className="text-amber-600" />
              Avvisi scadenze e riporti
            </p>
            {allWarnings.map((w, idx) => (
              <p key={idx} className="text-xs font-bold text-amber-950">
                • <strong>{w.categoria}:</strong> {w.text}
              </p>
            ))}
          </div>
        )}

        {/* CRUSCOTTO TESTUALE PER CATEGORIA */}
        <div className="divide-y divide-slate-100">
          {rows.map((row) => {
            if (row.mode === "banca_ore") {
              const bo = row.bancaOre;
              return (
                <div key={row.id} className="py-3.5 space-y-1.5">
                  <div className="flex flex-col lg:flex-row lg:items-baseline justify-between gap-2">
                    <p className="text-sm font-black text-slate-900">{row.nome}</p>
                    <p className="text-xs font-mono text-slate-700 flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        Saldo del momento:{" "}
                        <strong className="text-emerald-700 text-sm">
                          {formatOre(bo.saldoAttuale)}
                        </strong>
                      </span>
                      <span>
                        Dopo pianificati:{" "}
                        <strong
                          className={
                            bo.saldoDopoPianificati < 0
                              ? "text-rose-600"
                              : "text-blue-700"
                          }
                        >
                          {formatOre(bo.saldoDopoPianificati)}
                        </strong>
                      </span>
                      <span className="text-slate-500">
                        (Ancora {bo.ancora.ore}h + Accr. {bo.sommaAccrediti}h − Usi {bo.sommaUsiFatti}h)
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                    {bo.lotti.map((lot) => (
                      <span key={lot.anno} className="font-semibold text-slate-600">
                        Lotto {lot.anno} (scade {lot.scadenzaLabel}):{" "}
                        <strong>{formatOre(lot.residuoAttuale)}</strong>
                        {lot.usatoPianificato > 0
                          ? ` (${formatOre(lot.residuoDopoPianificati)} dopo pianif.)`
                          : ""}
                      </span>
                    ))}
                    {row.warnings.map((w, idx) => (
                      <span key={idx} className="text-amber-700 font-bold">
                        ⚠ {w}
                      </span>
                    ))}
                  </div>
                </div>
              );
            }

            if (row.mode === "conteggio") {
              return (
                <div
                  key={row.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div>
                    <span className="font-black text-slate-900">{row.nome}:</span>{" "}
                    <span className="font-bold text-slate-700">
                      {row.fatti} fatti, {row.pianificati} pianificati
                    </span>{" "}
                    <span className="text-slate-400 font-medium">
                      (non consumano saldi)
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div key={row.id} className="py-3.5 space-y-1.5">
                <div className="flex flex-col lg:flex-row lg:items-baseline justify-between gap-2">
                  <p className="text-sm font-black text-slate-900">{row.nome}</p>
                  <p className="text-xs font-mono text-slate-700 flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      Dotazione:{" "}
                      <strong className="text-slate-900">
                        {formatQty(row.dotazione, row.unita)}
                      </strong>
                    </span>
                    <span>
                      Usato:{" "}
                      <strong className="text-slate-900">
                        {formatQty(row.usato, row.unita)}
                      </strong>
                    </span>
                    <span>
                      Pianificato:{" "}
                      <strong className="text-amber-700">
                        {formatQty(row.pianificato, row.unita)}
                      </strong>
                    </span>
                    <span>
                      Disponibile oggi:{" "}
                      <strong className="text-blue-700">
                        {formatQty(row.disponibileOggi, row.unita)}
                      </strong>
                    </span>
                    <span>
                      Residuo dopo pianificati:{" "}
                      <strong
                        className={
                          row.residuoDopoPianificati === null
                            ? "text-slate-400"
                            : row.residuoDopoPianificati < 0
                            ? "text-rose-600"
                            : "text-emerald-700"
                        }
                      >
                        {formatQty(row.residuoDopoPianificati, row.unita)}
                      </strong>
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1">
                    <Info size={11} className="text-slate-400" />
                    Scadenza: <strong>{row.scadenza}</strong>
                  </span>
                  {row.warnings.map((w, idx) => (
                    <span key={idx} className="text-amber-700 font-bold">
                      ⚠ {w}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
