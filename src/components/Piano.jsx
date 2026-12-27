import React, { useState, useEffect, useMemo, useRef } from "react";
import { userConfigDoc, userQuery } from "../utils/userScope";
import { db } from "../firebase/config";
import { setDoc, onSnapshot, Timestamp } from "firebase/firestore";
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
  Compass,
  Save,
  Settings as SettingsIcon,
  Landmark,
  CheckCircle2,
  AlertTriangle,
  StickyNote,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import LastUpdatedBar from "./LastUpdatedBar";
import {
  createInitialPiano,
  computePianoProjection,
  computeAutoExecutedMap,
  getPacTransferTotals,
  formatEuro,
} from "../utils/pianoUtils";
import { DEFAULT_TRIP_STATUSES, normalizeTripStatuses } from "../utils/tripStatusesUtils";
import { getBudgetLiberoForMonth, getCurrentMonthKey } from "../utils/appParamsUtils";

function getLatestSnapshot(acc) {
  const list = Array.isArray(acc?.saldi_reali) ? acc.saldi_reali : [];
  if (list.length === 0) return null;
  return [...list].sort((a, b) =>
    String(b.date || "").localeCompare(String(a.date || ""))
  )[0];
}

export default function Piano({
  transactions = [],
  appParams = null,
  onOpenConti,
  onOpenSettings,
}) {
  const [piano, setPiano] = useState(createInitialPiano());
  const [accounts, setAccounts] = useState([]);
  const [unifiedTrips, setUnifiedTrips] = useState([]);
  const [tripStatuses, setTripStatuses] = useState(DEFAULT_TRIP_STATUSES);
  const [saving, setSaving] = useState(false);
  const autoSeededRef = useRef(false);

  const auth = getAuth();
  const user = auth.currentUser;

  useEffect(() => {
    if (!user) return;
    const unsubPiano = onSnapshot(userConfigDoc(db, "settings", user.uid, "piano"), (snap) => {
      const defaults = createInitialPiano();
      if (snap.exists()) {
        const data = snap.data();
        setPiano({
          ...defaults,
          ...data,
          proiezioneOverrides: {
            ...defaults.proiezioneOverrides,
            ...(data.proiezioneOverrides || {}),
          },
          vociEseguite: {
            ...defaults.vociEseguite,
            ...(data.vociEseguite || {}),
          },
          vociEseguiteAutoSeeded: Boolean(data.vociEseguiteAutoSeeded),
        });
      } else {
        setPiano(defaults);
      }
    });

    const unsubAcc = onSnapshot(userQuery(db, "pacs", user.uid), (snap) => {
      setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const unsubTrips = onSnapshot(userQuery(db, "trips_unified", user.uid), (snap) => {
      setUnifiedTrips(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const unsubStatuses = onSnapshot(userConfigDoc(db, "settings", user.uid, "trip_statuses"), (snap) => {
      if (snap.exists() && Array.isArray(snap.data()?.items)) {
        setTripStatuses(normalizeTripStatuses(snap.data().items));
      }
    });

    return () => {
      unsubPiano();
      unsubAcc();
      unsubTrips();
      unsubStatuses();
    };
  }, [user]);

  const revolutDepositAccount = useMemo(() => {
    const byName = accounts.find((a) => {
      const n = (a.nome || "").toLowerCase();
      return n.includes("revolut") && (n.includes("deposito") || a.tipo === "Conto Deposito");
    });
    return byName || accounts.find((a) => a.tipo === "Conto Deposito") || null;
  }, [accounts]);

  const latestDepositSnapshot = useMemo(
    () => getLatestSnapshot(revolutDepositAccount),
    [revolutDepositAccount]
  );

  // Pre-spunta automatica al primo caricamento in base alla data dell'istantanea del saldo reale
  useEffect(() => {
    if (!user || !appParams || !latestDepositSnapshot || autoSeededRef.current) return;
    if (piano.vociEseguiteAutoSeeded) {
      autoSeededRef.current = true;
      return;
    }
    const autoMap = computeAutoExecutedMap(appParams, latestDepositSnapshot, getCurrentMonthKey());
    if (Object.keys(autoMap).length === 0) return;

    autoSeededRef.current = true;
    const merged = { ...autoMap, ...(piano.vociEseguite || {}) };
    setPiano((prev) => ({ ...prev, vociEseguite: merged, vociEseguiteAutoSeeded: true }));
    setDoc(
      userConfigDoc(db, "settings", user.uid, "piano"),
      {
        vociEseguite: merged,
        vociEseguiteAutoSeeded: true,
        creato_da: user.uid,
        autore_nome: getAuthorName(user),
        updatedAt: Timestamp.now(),
      },
      { merge: true }
    ).catch((err) => console.error("Errore auto-seed vociEseguite:", err));
  }, [user, appParams, latestDepositSnapshot, piano.vociEseguiteAutoSeeded]);

  const pacTransferTotals = useMemo(
    () => getPacTransferTotals(transactions, accounts),
    [transactions, accounts]
  );

  const projection = useMemo(
    () =>
      computePianoProjection(piano, latestDepositSnapshot, appParams, {
        pacBaseAmount: pacTransferTotals.count > 0 ? pacTransferTotals.netTransfers : null,
        unifiedTrips,
        tripStatuses,
      }),
    [piano, latestDepositSnapshot, appParams, pacTransferTotals, unifiedTrips, tripStatuses]
  );

  const currentBudget = useMemo(
    () => getBudgetLiberoForMonth(appParams, getCurrentMonthKey()),
    [appParams]
  );

  const updateOverride = (monthKey, field, val) => {
    setPiano((prev) => ({
      ...prev,
      proiezioneOverrides: {
        ...(prev.proiezioneOverrides || {}),
        [monthKey]: {
          ...(prev.proiezioneOverrides?.[monthKey] || {}),
          [field]: val,
        },
      },
    }));
  };

  const toggleVoceEseguita = async (execKey, label) => {
    if (!user) return;
    const prevVal = Boolean(piano?.vociEseguite?.[execKey]);
    const nextVal = !prevVal;
    const nextMap = {
      ...(piano.vociEseguite || {}),
      [execKey]: nextVal,
    };

    setPiano((prev) => ({
      ...prev,
      vociEseguite: nextMap,
      vociEseguiteAutoSeeded: true,
    }));

    try {
      await setDoc(
        userConfigDoc(db, "settings", user.uid, "piano"),
        {
          vociEseguite: nextMap,
          vociEseguiteAutoSeeded: true,
          creato_da: user.uid,
          autore_nome: getAuthorName(user),
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      );
      toast.success(
        nextVal
          ? `"${label}" segnato come eseguito (già nel saldo reale).`
          : `"${label}" rimesso tra le voci previste.`
      );
    } catch (err) {
      console.error("Errore aggiornamento voce eseguita:", err);
      toast.error("Errore nel salvataggio dello stato.");
    }
  };

  const handleSaveNotes = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await setDoc(
        userConfigDoc(db, "settings", user.uid, "piano"),
        {
          proiezioneOverrides: piano.proiezioneOverrides || {},
          vociEseguite: piano.vociEseguite || {},
          vociEseguiteAutoSeeded: true,
          creato_da: user.uid,
          autore_nome: getAuthorName(user),
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      );
      toast.success("Note della proiezione salvate!");
    } catch (err) {
      console.error("Errore salvataggio piano:", err);
      toast.error("Errore durante il salvataggio.");
    } finally {
      setSaving(false);
    }
  };

  const currentMonthRow = projection.rows.find((r) => r.isCurrentMonth) || null;

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Compass className="text-blue-600" size={26} />
            Piano & Proiezione
          </h2>
          <p className="text-slate-500 text-xs font-medium mt-1">
            La colonna Viaggi esclude automaticamente i viaggi annullati o chiusi.
          </p>
          <LastUpdatedBar items={[piano, appParams]} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenSettings && onOpenSettings()}
            className="rounded-2xl text-xs font-bold h-10"
          >
            <SettingsIcon size={14} className="mr-1.5" /> Modifica parametri
          </Button>
          <Button
            type="button"
            onClick={handleSaveNotes}
            disabled={saving}
            className="rounded-2xl bg-slate-900 hover:bg-slate-800 text-xs font-bold h-10"
          >
            <Save size={14} className="mr-1.5" />
            {saving ? "Salvataggio..." : "Salva note"}
          </Button>
        </div>
      </header>

      {projection.consistencyCheck && (
        <div
          id="piano-consistency-alert"
          data-testid="piano-consistency-alert"
          role="alert"
          className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-xs space-y-1.5"
        >
          <p className="font-black text-amber-950 flex items-center gap-2">
            <AlertTriangle size={17} className="text-amber-600 shrink-0" />
            Controllo di coerenza ({projection.consistencyCheck.monthLabel}): deposito proiettato{" "}
            {formatEuro(projection.consistencyCheck.projectedDeposit)} supera saldo reale{" "}
            {formatEuro(projection.consistencyCheck.realBalance)} + entrate future{" "}
            {formatEuro(projection.consistencyCheck.futureInflows)}.
          </p>
          {projection.consistencyCheck.suspicious.length > 0 && (
            <ul className="list-disc pl-6 font-bold text-amber-900">
              {projection.consistencyCheck.suspicious.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Card className="border-none shadow-2xl rounded-[2.5rem] bg-slate-900 text-white">
        <CardContent className="p-6 md:p-8 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-3xl bg-white/5 border border-white/10">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Deposito stimato a fine {projection.endMonthLabel}
            </p>
            <p className="text-3xl font-black text-emerald-400 mt-1">
              {formatEuro(projection.finalDeposit)}
            </p>
            <p className="text-[11px] text-slate-300 mt-1 flex items-center gap-1.5">
              {projection.goalReached === true ? (
                <CheckCircle2 size={13} className="text-emerald-400" />
              ) : projection.goalReached === false ? (
                <AlertTriangle size={13} className="text-amber-400" />
              ) : null}
              Obiettivo estate:{" "}
              {projection.goalMin !== null && projection.goalMax !== null
                ? `${formatEuro(projection.goalMin)} – ${formatEuro(projection.goalMax)}`
                : "da definire"}
            </p>
          </div>

          <div className="p-4 rounded-3xl bg-white/5 border border-white/10">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              ETF versati a {projection.endMonthLabel}
            </p>
            <p className="text-3xl font-black text-blue-400 mt-1">
              {formatEuro(projection.finalEtf)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Base iniziale: {formatEuro(projection.initialEtf)}{" "}
              ({projection.etfSource === "storico_pac" ? "da storico PAC" : projection.etfSource === "parametro" ? "da Impostazioni" : "non impostata"})
            </p>
          </div>

          <div className="p-4 rounded-3xl bg-white/5 border border-white/10 flex flex-col justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Saldo iniziale Deposito (da Conti)
              </p>
              <p className="text-2xl font-black text-white mt-1">
                {latestDepositSnapshot ? formatEuro(latestDepositSnapshot.amount) : formatEuro(0)}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Budget libero mese corrente: <strong>{formatEuro(currentBudget.effettivo)}</strong>
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenConti && onOpenConti()}
              className="mt-2 rounded-xl bg-white/10 border-white/20 text-white hover:bg-white/20 text-[10px] font-bold h-8"
            >
              <Landmark size={12} className="mr-1" /> Aggiorna saldo in Conti
            </Button>
          </div>
        </CardContent>
      </Card>

      {currentMonthRow && (
        <Card className="border-none shadow-lg rounded-[2rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-black text-slate-900">
              Entrate previste di {currentMonthRow.label} (già incluse nel saldo reale?)
            </CardTitle>
            <p className="text-xs text-slate-500">
              Spunta le voci già presenti nel saldo reale del deposito: non verranno riapplicate nel mese in corso.
            </p>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2.5">
            {currentMonthRow.versamentoPrevisto !== null && (
              <label className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-xs font-bold">
                <input
                  type="checkbox"
                  checked={currentMonthRow.versamentoEseguito}
                  onChange={() =>
                    toggleVoceEseguita(
                      currentMonthRow.versamentoKey,
                      `Versamento ${currentMonthRow.label}`
                    )
                  }
                  className="h-4 w-4 accent-emerald-600 rounded"
                />
                <span>
                  Versamento deposito ({formatEuro(currentMonthRow.versamentoPrevisto)})
                </span>
                {currentMonthRow.versamentoEseguito && (
                  <Badge className="bg-emerald-100 text-emerald-800 border-none text-[9px] font-black uppercase">
                    Eseguito
                  </Badge>
                )}
              </label>
            )}
            {currentMonthRow.extraDetails.map((ex) => (
              <label
                key={ex.execKey}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-xs font-bold"
              >
                <input
                  type="checkbox"
                  checked={ex.eseguito}
                  onChange={() => toggleVoceEseguita(ex.execKey, ex.nome)}
                  className="h-4 w-4 accent-emerald-600 rounded"
                />
                <span>
                  {ex.nome} ({formatEuro(ex.quotaDeposito)})
                </span>
                {ex.eseguito && (
                  <Badge className="bg-emerald-100 text-emerald-800 border-none text-[9px] font-black uppercase">
                    Eseguito
                  </Badge>
                )}
              </label>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-black text-slate-900">
            Proiezione mensile (fino a {projection.endMonthLabel})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead className="pl-5 text-[10px] font-black uppercase text-slate-400 min-w-[220px]">Mese & Nota</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Budget</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Versam.</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Extra</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Viaggi (auto)</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Deposito</TableHead>
                <TableHead className="text-right pr-5 text-[10px] font-black uppercase text-slate-400">ETF cum.</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {projection.rows.map((r) => (
                <TableRow key={r.key} data-testid={`piano-row-${r.key}`}>
                  <TableCell className="pl-5 py-3 align-top">
                    <div className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                      {r.label}
                      {r.isCurrentMonth && (
                        <Badge className="bg-blue-600 text-white border-none text-[8px] font-black uppercase">
                          In corso
                        </Badge>
                      )}
                    </div>
                    {r.extraDetails.map((ex, i) => (
                      <Badge
                        key={i}
                        className={`mt-1 mr-1 border-none text-[9px] font-black ${
                          ex.eseguito && r.isCurrentMonth
                            ? "bg-slate-100 text-slate-500 line-through"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {ex.nome} ({ex.dataLabel})
                      </Badge>
                    ))}
                    {r.nota && (
                      <p
                        data-testid={`piano-nota-display-${r.key}`}
                        className="mt-1.5 text-[11px] font-semibold text-amber-300 flex items-start gap-1"
                      >
                        <StickyNote size={12} className="shrink-0 mt-0.5" />
                        <span>{r.nota}</span>
                      </p>
                    )}
                    <Input
                      id={`piano-nota-${r.key}`}
                      data-testid={`piano-nota-${r.key}`}
                      type="text"
                      value={r.nota}
                      placeholder="Nota mese..."
                      onChange={(e) => updateOverride(r.key, "nota", e.target.value)}
                      className="mt-1.5 h-7 text-[11px] font-medium bg-slate-50 border-slate-200 rounded-lg"
                    />
                  </TableCell>
                  <TableCell className="text-right text-xs font-bold text-slate-700 pt-4 align-top">
                    {formatEuro(r.budgetLibero)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-bold text-slate-700 pt-4 align-top">
                    {formatEuro(r.versamento)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-black text-emerald-600 pt-4 align-top">
                    {r.extra > 0 ? `+${formatEuro(r.extra)}` : "—"}
                  </TableCell>
                  <TableCell className="text-right text-xs font-black text-amber-700 pt-4 align-top">
                    {r.viaggi > 0 ? formatEuro(r.viaggi) : "—"}
                  </TableCell>
                  <TableCell
                    title={r.nota || undefined}
                    className="text-right text-xs font-black text-slate-900 pt-4 align-top"
                  >
                    {formatEuro(r.saldoDeposito)}
                  </TableCell>
                  <TableCell className="text-right pr-5 text-xs font-black text-blue-600 pt-4 align-top">
                    {formatEuro(r.etfCumulato)}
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
