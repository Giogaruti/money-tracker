import React, { useState, useMemo } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import { doc, setDoc, collection, addDoc, Timestamp } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Clock,
  Plus,
  Trash2,
  Save,
  Anchor,
  RefreshCw,
  AlertTriangle,
  Layers,
  CheckCircle2,
} from "lucide-react";
import { getAuthorName } from "../utils/authUser";
import { computeBancaOreState, formatOre } from "../utils/bancaOreUtils";

export default function FerieBancaOre({ bancaOreDoc, records = [] }) {
  const auth = getAuth();
  const user = auth.currentUser;

  const state = useMemo(
    () => computeBancaOreState(bancaOreDoc, records),
    [bancaOreDoc, records]
  );

  // Form Ancora
  const [ancoraOre, setAncoraOre] = useState(state.ancora?.ore != null ? String(state.ancora.ore) : "");
const [ancoraData, setAncoraData] = useState(state.ancora?.data ?? "");
const [ancoraLotto, setAncoraLotto] = useState(state.ancora?.lottoAnno != null ? String(state.ancora.lottoAnno) : "");
  const [ordineScalo, setOrdineScalo] = useState(state.ordineScalo);
  const [savingAnchor, setSavingAnchor] = useState(false);

  // Form Allinea al cartellino
  const [cartellinoInput, setCartellinoInput] = useState("");
  const [cartellinoDate, setCartellinoDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [aligning, setAligning] = useState(false);

  // Form nuovo accredito manuale
  const [newAccData, setNewAccData] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [newAccOre, setNewAccOre] = useState("");
  const [newAccNota, setNewAccNota] = useState("");
  const [addingAcc, setAddingAcc] = useState(false);

  // Calcolo anteprima "Allinea al cartellino"
  const alignPreview = useMemo(() => {
    if (cartellinoInput === "") return null;
    const target = parseFloat(String(cartellinoInput).replace(",", "."));
    if (!Number.isFinite(target)) return null;
    const diff =
      Math.round((target - state.saldoAttuale + Number.EPSILON) * 100) / 100;
    return {
      target,
      diff,
      absDiff: Math.abs(diff),
      type: diff > 0 ? "accredito" : diff < 0 ? "uso_rettifica" : "pari",
    };
  }, [cartellinoInput, state.saldoAttuale]);

  const handleSaveAnchor = async (e) => {
    e.preventDefault();
    if (!user) return;
    const parsedOre = parseFloat(String(ancoraOre).replace(",", "."));
    if (!Number.isFinite(parsedOre) || !ancoraData) {
      toast.error("Inserisci ore e data valide per l'ancora.");
      return;
    }

    setSavingAnchor(true);
    try {
      const now = Timestamp.now();
      await setDoc(
        userConfigDoc(db, "ferie_banca_ore", user.uid),
        {
          ...bancaOreDoc,
          ancora: {
            ore: parsedOre,
            data: ancoraData,
            lottoAnno: parseInt(ancoraLotto, 10) || Number(ancoraData.slice(0, 4)),
            nota: "Saldo di partenza ancorato",
          },
          ordineScalo,
          creato_da: user.uid, autore_nome: getAuthorName(user),
          updatedAt: now,
        },
        { merge: true }
      );
      toast.success("Ancora e impostazioni lotti salvate!");
    } catch (err) {
      console.error("Errore salvataggio ancora:", err);
      toast.error("Errore nel salvataggio.");
    } finally {
      setSavingAnchor(false);
    }
  };

  const handleAddAccredito = async (e) => {
    e.preventDefault();
    if (!user || !newAccData || !newAccOre) return;
    const parsedOre = parseFloat(String(newAccOre).replace(",", "."));
    if (!Number.isFinite(parsedOre) || parsedOre <= 0) {
      toast.error("Inserisci un numero di ore valido maggiore di 0.");
      return;
    }

    setAddingAcc(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const entry = {
        id: `acc_${Date.now()}`,
        data: newAccData,
        ore: parsedOre,
        lottoAnno: Number(newAccData.slice(0, 4)) || 2026,
        nota: newAccNota.trim(),
        creato_da: user.uid, autore_nome: author,
      };
      const existing = Array.isArray(bancaOreDoc?.accrediti)
        ? bancaOreDoc.accrediti
        : [];
      await setDoc(
        userConfigDoc(db, "ferie_banca_ore", user.uid),
        {
          ...bancaOreDoc,
          accrediti: [entry, ...existing],
          creato_da: user.uid, autore_nome: author,
          updatedAt: now,
        },
        { merge: true }
      );
      setNewAccOre("");
      setNewAccNota("");
      toast.success(`Accredito di +${formatOre(parsedOre)} registrato`);
    } catch (err) {
      console.error("Errore aggiunta accredito:", err);
      toast.error("Errore nel salvataggio dell'accredito.");
    } finally {
      setAddingAcc(false);
    }
  };

  const handleDeleteAccredito = async (acc) => {
    if (!user) return;
    if (!window.confirm(`Eliminare l'accredito del ${acc.data} (+${acc.ore} ore)?`)) {
      return;
    }
    const existing = Array.isArray(bancaOreDoc?.accrediti)
      ? bancaOreDoc.accrediti
      : [];
    const nextList = existing.filter((a) => a.id !== acc.id);
    await setDoc(
      userConfigDoc(db, "ferie_banca_ore", user.uid),
      {
        ...bancaOreDoc,
        accrediti: nextList,
        creato_da: user.uid, autore_nome: getAuthorName(user),
        updatedAt: Timestamp.now(),
      },
      { merge: true }
    );
    toast.success("Accredito eliminato");
  };

  const handleConfirmAlign = async () => {
    if (!user || !alignPreview || alignPreview.type === "pari") return;
    setAligning(true);
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const targetDate = cartellinoDate || new Date().toISOString().split("T")[0];

      if (alignPreview.type === "accredito") {
        const entry = {
          id: `acc_align_${Date.now()}`,
          data: targetDate,
          ore: alignPreview.absDiff,
          lottoAnno: Number(targetDate.slice(0, 4)) || 2026,
          nota: `Allineamento al cartellino (da ${state.saldoAttuale} a ${alignPreview.target})`,
          creato_da: user.uid, autore_nome: author,
        };
        const existing = Array.isArray(bancaOreDoc?.accrediti)
          ? bancaOreDoc.accrediti
          : [];
        await setDoc(
          userConfigDoc(db, "ferie_banca_ore", user.uid),
          {
            ...bancaOreDoc,
            accrediti: [entry, ...existing],
            creato_da: user.uid, autore_nome: author,
            updatedAt: now,
          },
          { merge: true }
        );
        toast.success(
          `Creato accredito di +${formatOre(alignPreview.absDiff)} per allineamento al cartellino.`
        );
      } else {
        // Differenza negativa -> crea un uso di rettifica nel Registro (stato Fatto)
        await addDoc(collection(db, "ferie_registro"), {
          data: targetDate,
          anno: targetDate.slice(0, 4),
          categoria: "banca_ore",
          quantita: alignPreview.absDiff,
          unita: "ore",
          momento: "Spot ore",
          stato: "Fatto",
          voce: "Rettifica allineamento cartellino",
          nota: `Saldo app ${state.saldoAttuale}h -> cartellino ${alignPreview.target}h`,
          userId: user.uid,
          creato_da: user.uid, autore_nome: author,
          createdAt: now,
          updatedAt: now,
        });
        toast.success(
          `Creato uso di rettifica di -${formatOre(alignPreview.absDiff)} nel Registro.`
        );
      }

      setCartellinoInput("");
    } catch (err) {
      console.error("Errore allineamento cartellino:", err);
      toast.error("Errore durante l'allineamento.");
    } finally {
      setAligning(false);
    }
  };

  const sortedAccrediti = useMemo(() => {
    const list = Array.isArray(bancaOreDoc?.accrediti) ? bancaOreDoc.accrediti : [];
    return [...list].sort((a, b) =>
      String(b.data || "").localeCompare(String(a.data || ""))
    );
  }, [bancaOreDoc]);

  return (
    <div className="space-y-6">
      {/* CARD SALDO DEL MOMENTO IN EVIDENZA + DOPO PIANIFICATI */}
      <Card className="border-none shadow-2xl rounded-[2.5rem] bg-slate-900 text-white">
        <CardContent className="p-6 md:p-8 space-y-5">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Saldo Banca Ore del momento
              </p>
              <p className="text-5xl font-black text-emerald-400 mt-1">
                {formatOre(state.saldoAttuale)}
              </p>
              <p className="text-sm font-bold text-slate-300 mt-2">
                Dopo pianificati:{" "}
                <span
                  className={
                    state.saldoDopoPianificati < 0
                      ? "text-rose-400 font-black"
                      : "text-blue-400 font-black"
                  }
                >
                  {formatOre(state.saldoDopoPianificati)}
                </span>{" "}
                {state.sommaUsiPianificati > 0 && (
                  <span className="text-xs text-slate-400">
                    (−{formatOre(state.sommaUsiPianificati)} pianificate)
                  </span>
                )}
              </p>
            </div>

            <div className="text-xs text-slate-400 space-y-1 bg-white/5 p-4 rounded-2xl border border-white/10">
              <p>
                Ancora ({state.ancora.data}):{" "}
                <strong className="text-white">{formatOre(state.ancora.ore)}</strong>
              </p>
              <p>
                Accrediti dopo ancora:{" "}
                <strong className="text-emerald-400">
                  +{formatOre(state.sommaAccrediti)}
                </strong>
              </p>
              <p>
                Usi Fatto dopo ancora:{" "}
                <strong className="text-rose-400">
                  −{formatOre(state.sommaUsiFatti)}
                </strong>
              </p>
              {state.usiStoriciPreAncoraCount > 0 && (
                <p className="text-[10px] text-slate-500">
                  ({state.usiStoriciPreAncoraCount} usi storici pre-ancora non risottratti)
                </p>
              )}
            </div>
          </div>

          {/* LOTTI ANNUI */}
          <div className="pt-4 border-t border-white/10 space-y-2.5">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
              <Layers size={12} /> Lotti annui (scadenza 31/12 anno successivo • scalo:{" "}
              {state.ordineScalo === "recente_prima" ? "più recente prima" : "chi scade prima"})
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {state.lotti.map((lot) => (
                <div
                  key={lot.anno}
                  className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-white">
                      Lotto {lot.anno}
                    </span>
                    <Badge className="bg-white/10 text-slate-200 border-none text-[9px] font-black">
                      Scade {lot.scadenzaLabel}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-300">
                    Disponibile:{" "}
                    <strong className="text-emerald-400">
                      {formatOre(lot.residuoAttuale)}
                    </strong>{" "}
                    • Dopo pianif.:{" "}
                    <strong className="text-blue-300">
                      {formatOre(lot.residuoDopoPianificati)}
                    </strong>
                  </p>
                  {lot.warning && (
                    <p className="text-[11px] font-bold text-amber-300 flex items-center gap-1 pt-1">
                      <AlertTriangle size={12} className="shrink-0" /> {lot.warning}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ALLINEA AL CARTELLINO + ANCORA */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* ALLINEA AL CARTELLINO */}
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <RefreshCw size={18} className="text-blue-600" />
              Allinea al cartellino aziendale
            </CardTitle>
            <p className="text-xs text-slate-500">
              Inserisci il saldo letto sul cartellino: l'app calcola la differenza e propone accredito o rettifica.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-[9px] font-black uppercase text-slate-400">
                  Saldo sul cartellino (ore)
                </Label>
                <Input
                  id="input-cartellino-ore"
                  type="number"
                  step="0.25"
                  placeholder="Es. 28.5"
                  value={cartellinoInput}
                  onChange={(e) => setCartellinoInput(e.target.value)}
                  className="bg-slate-50 border-none rounded-xl h-10 text-sm font-black mt-1"
                />
              </div>
              <div>
                <Label className="text-[9px] font-black uppercase text-slate-400">
                  Data allineamento
                </Label>
                <Input
                  type="date"
                  value={cartellinoDate}
                  onChange={(e) => setCartellinoDate(e.target.value)}
                  className="bg-slate-50 border-none rounded-xl h-10 text-xs font-bold mt-1"
                />
              </div>
            </div>

            {alignPreview && (
              <div
                className={`p-4 rounded-2xl border space-y-3 ${
                  alignPreview.type === "pari"
                    ? "bg-emerald-50 border-emerald-200"
                    : "bg-blue-50 border-blue-200"
                }`}
              >
                {alignPreview.type === "pari" ? (
                  <p className="text-xs font-black text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 size={15} /> Il saldo app ({formatOre(state.saldoAttuale)}) coincide già col cartellino!
                  </p>
                ) : (
                  <>
                    <p className="text-xs font-black text-blue-950">
                      Il saldo app è {formatOre(state.saldoAttuale)}, il cartellino dice{" "}
                      {formatOre(alignPreview.target)}: creo{" "}
                      {alignPreview.type === "accredito"
                        ? `un accredito di +${formatOre(alignPreview.absDiff)}`
                        : `un uso di rettifica di −${formatOre(alignPreview.absDiff)}`}
                      .
                    </p>
                    <Button
                      id="btn-conferma-allineamento"
                      type="button"
                      disabled={aligning}
                      onClick={handleConfirmAlign}
                      className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase"
                    >
                      {aligning ? "Salvataggio..." : "Conferma allineamento"}
                    </Button>
                  </>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* ANCORA DI PARTENZA & ORDINE SCALO LOTTI */}
        <Card className="border-none shadow-xl rounded-[2.5rem] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
              <Anchor size={18} className="text-slate-700" />
              Saldo ancorato & Ordine lotti
            </CardTitle>
            <p className="text-xs text-slate-500">
              Gli usi precedenti alla data dell'ancora restano solo storici e non vengono risottratti.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveAnchor} className="space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <Label className="text-[9px] font-black uppercase text-slate-400">
                    Ore ancora
                  </Label>
                  <Input
                    type="number"
                    step="0.25"
                    value={ancoraOre}
                    onChange={(e) => setAncoraOre(e.target.value)}
                    className="bg-slate-50 border-none rounded-xl h-9 text-sm font-black mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[9px] font-black uppercase text-slate-400">
                    Data ancora
                  </Label>
                  <Input
                    type="date"
                    value={ancoraData}
                    onChange={(e) => setAncoraData(e.target.value)}
                    className="bg-slate-50 border-none rounded-xl h-9 text-xs font-bold mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[9px] font-black uppercase text-slate-400">
                    Lotto anno
                  </Label>
                  <Input
                    type="number"
                    value={ancoraLotto}
                    onChange={(e) => setAncoraLotto(e.target.value)}
                    className="bg-slate-50 border-none rounded-xl h-9 text-xs font-black mt-1"
                  />
                </div>
              </div>

              <div>
                <Label className="text-[9px] font-black uppercase text-slate-400">
                  Regola di scalo usi dai lotti
                </Label>
                <select
                  value={ordineScalo}
                  onChange={(e) => setOrdineScalo(e.target.value)}
                  className="w-full h-9 px-3 mt-1 rounded-xl bg-slate-50 border-none text-xs font-bold outline-none"
                >
                  <option value="scadenza_prima">
                    Scala prima dal lotto che scade prima (consigliato)
                  </option>
                  <option value="recente_prima">
                    Scala prima dal lotto più recente
                  </option>
                </select>
              </div>

              <Button
                type="submit"
                disabled={savingAnchor}
                variant="outline"
                className="w-full h-9 rounded-xl text-xs font-black uppercase"
              >
                <Save size={13} className="mr-1.5" />
                {savingAnchor ? "Salvataggio..." : "Aggiorna ancora / lotti"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* TABELLA SEPARATA ACCREDITI */}
      <Card className="border-none shadow-xl rounded-[2.5rem] bg-white overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Clock size={18} className="text-emerald-600" />
            Accrediti Banca Ore ({sortedAccrediti.length})
          </CardTitle>
          <p className="text-xs text-slate-500">
            Tabella separata degli accrediti. Ogni ora entra nel lotto dell'anno di maturazione.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleAddAccredito}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-4 rounded-2xl bg-slate-50 border border-slate-100"
          >
            <Input
              type="date"
              required
              value={newAccData}
              onChange={(e) => setNewAccData(e.target.value)}
              className="bg-white border-slate-200 rounded-xl h-9 text-xs font-bold"
            />
            <Input
              type="number"
              step="0.25"
              min="0.25"
              required
              placeholder="+ Ore (es. 0.75)"
              value={newAccOre}
              onChange={(e) => setNewAccOre(e.target.value)}
              className="bg-white border-slate-200 rounded-xl h-9 text-xs font-black"
            />
            <Input
              placeholder="Nota (opzionale)"
              value={newAccNota}
              onChange={(e) => setNewAccNota(e.target.value)}
              className="bg-white border-slate-200 rounded-xl h-9 text-xs font-medium"
            />
            <Button
              type="submit"
              disabled={addingAcc}
              className="h-9 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold"
            >
              <Plus size={14} className="mr-1" /> Aggiungi accredito
            </Button>
          </form>

          <div className="rounded-2xl border border-slate-100 overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="pl-5 text-[10px] font-black uppercase text-slate-400">
                    Data
                  </TableHead>
                  <TableHead className="text-right text-[10px] font-black uppercase text-slate-400">
                    Ore
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-slate-400">
                    Lotto
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-slate-400">
                    Nota
                  </TableHead>
                  <TableHead className="w-[60px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedAccrediti.map((acc) => (
                  <TableRow key={acc.id}>
                    <TableCell className="pl-5 text-xs font-black text-slate-900">
                      {acc.data
                        ? new Date(acc.data + "T12:00:00").toLocaleDateString("it-IT")
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right text-xs font-black text-emerald-600">
                      +{formatOre(acc.ore)}
                    </TableCell>
                    <TableCell>
                      <Badge className="bg-slate-100 text-slate-700 border-none text-[9px] font-black">
                        Lotto {acc.lottoAnno || String(acc.data || "").slice(0, 4)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600 font-medium">
                      {acc.nota || "—"}
                    </TableCell>
                    <TableCell className="text-right pr-4">
                      <button
                        type="button"
                        onClick={() => handleDeleteAccredito(acc)}
                        title="Elimina accredito"
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 size={14} />
                      </button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

