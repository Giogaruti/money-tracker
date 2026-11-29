import React, { useState, useEffect, useMemo } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import { doc, setDoc, collection, query, onSnapshot, Timestamp } from "firebase/firestore";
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
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import LastUpdatedBar from "./LastUpdatedBar";
import {
  createInitialPiano,
  computePianoProjection,
  formatEuro,
} from "../utils/pianoUtils";
import { getBudgetLiberoForMonth, getCurrentMonthKey } from "../utils/appParamsUtils";

function getLatestSnapshot(acc) {
  const list = Array.isArray(acc?.saldi_reali) ? acc.saldi_reali : [];
  if (list.length === 0) return null;
  return [...list].sort((a, b) =>
    String(b.date || "").localeCompare(String(a.date || ""))
  )[0];
}

export default function Piano({
  appParams = null,
  onOpenConti,
  onOpenSettings,
}) {
  const [piano, setPiano] = useState(createInitialPiano());
  const [accounts, setAccounts] = useState([]);
  const [saving, setSaving] = useState(false);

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
        });
      } else {
        setPiano(defaults);
      }
    });

    const unsubAcc = onSnapshot(userQuery(db, "pacs", user.uid), (snap) => {
      setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubPiano();
      unsubAcc();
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

  const projection = useMemo(
    () => computePianoProjection(piano, latestDepositSnapshot, appParams),
    [piano, latestDepositSnapshot, appParams]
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

  const handleSaveOverrides = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await setDoc(
        userConfigDoc(db, "settings", user.uid, "piano"),
        {
          proiezioneOverrides: piano.proiezioneOverrides || {},
          creato_da: user.uid, autore_nome: getAuthorName(user),
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      );
      toast.success("Viaggi e note della proiezione salvati!");
    } catch (err) {
      console.error("Errore salvataggio piano:", err);
      toast.error("Errore durante il salvataggio.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Compass className="text-blue-600" size={26} />
            Piano & Proiezione
          </h2>
          <p className="text-slate-500 text-xs font-medium mt-1">
            Calcolato in tempo reale dai parametri di Impostazioni (compresa la decorrenza mensile).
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
            onClick={handleSaveOverrides}
            disabled={saving}
            className="rounded-2xl bg-slate-900 hover:bg-slate-800 text-xs font-bold h-10"
          >
            <Save size={14} className="mr-1.5" />
            {saving ? "Salvataggio..." : "Salva viaggi/note"}
          </Button>
        </div>
      </header>

      {/* RIEPILOGO PROIEZIONE */}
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
              Senza ipotesi di rendimento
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

      {/* TABELLA PROIEZIONE MESE PER MESE */}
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
                <TableHead className="pl-5 text-[10px] font-black uppercase text-slate-400">Mese</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Budget</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Versam.</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Extra</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Viaggi</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">Deposito</TableHead>
                <TableHead className="text-right pr-5 text-[10px] font-black uppercase text-slate-400">ETF cum.</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {projection.rows.map((r) => (
                <TableRow key={r.key}>
                  <TableCell className="pl-5">
                    <p className="text-xs font-black text-slate-900">{r.label}</p>
                    {r.extraDetails.map((ex, i) => (
                      <Badge
                        key={i}
                        className="mt-1 mr-1 bg-emerald-100 text-emerald-800 border-none text-[9px] font-black"
                      >
                        {ex.nome} ({ex.dataLabel})
                      </Badge>
                    ))}
                  </TableCell>
                  <TableCell className="text-right text-xs font-bold text-slate-700">
                    {formatEuro(r.budgetLibero)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-bold text-slate-700">
                    {formatEuro(r.versamento)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-black text-emerald-600">
                    {r.extra > 0 ? `+${formatEuro(r.extra)}` : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Input
                      type="number"
                      step="1"
                      value={r.viaggi || ""}
                      placeholder="0"
                      onChange={(e) =>
                        updateOverride(
                          r.key,
                          "viaggi",
                          e.target.value === "" ? 0 : parseFloat(e.target.value)
                        )
                      }
                      className="h-8 w-20 ml-auto text-right text-xs font-black bg-slate-50 border-slate-200 rounded-lg"
                    />
                  </TableCell>
                  <TableCell className="text-right text-xs font-black text-slate-900">
                    {formatEuro(r.saldoDeposito)}
                  </TableCell>
                  <TableCell className="text-right pr-5 text-xs font-black text-blue-600">
                    {formatEuro(r.etfCumulato)}
                  </TableCell>
                </TableRow>
              ))}
              {projection.rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-xs font-bold text-slate-400">
                    Mese finale proiezione da definire in Impostazioni.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}


