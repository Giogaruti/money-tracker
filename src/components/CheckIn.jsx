import React, { useState, useEffect, useMemo, useRef } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import {
  collection,
  query,
  onSnapshot,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  Timestamp,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  ClipboardCheck,
  Plus,
  Save,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Calendar,
  Edit2,
  Landmark,
} from "lucide-react";
import { getAuthorName, resolveAuthorDisplay } from "../utils/authUser";
import {
  formatCurrency,
  computeMonthlyBudgetStatus,
  getBudgetMonthForDate,
  getTransactionDate,
} from "../utils/financeUtils";
import LastUpdatedBar from "./LastUpdatedBar";

const FIRST_FRIDAY_ISO = "2026-10-23";
const LAST_FRIDAY_ISO = "2027-12-31";

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseIsoDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

/**
 * Restituisce il venerdì della settimana corrente (Lun–Dom):
 * Lun (+4), Mar (+3), Mer (+2), Gio (+1), Ven (0), Sab (-1), Dom (-2).
 */
function getCurrentWeekFridayIso() {
  const now = new Date();
  const dow = now.getDay(); // 0=Dom, 1=Lun, ..., 5=Ven, 6=Sab
  const diff = dow === 0 ? -2 : 5 - dow;
  const fri = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff, 12, 0, 0);
  return toIsoDate(fri);
}

/**
 * Genera tutti i venerdì dal 23/10/2026 fino a endIso (incluso).
 */
function generateFridays(startIso, endIso) {
  const list = [];
  const curr = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  while (curr <= end) {
    list.push(toIsoDate(curr));
    curr.setDate(curr.getDate() + 7);
  }
  return list;
}

function formatEuro(val) {
  return formatCurrency(val);
}

function getCreatedMillis(t) {
  if (typeof t?.createdAt?.seconds === "number") return t.createdAt.seconds * 1000;
  if (t?.createdAt instanceof Date) return t.createdAt.getTime();
  if (t?.createdAt) {
    const p = new Date(t.createdAt).getTime();
    if (!Number.isNaN(p)) return p;
  }
  return getTransactionDate(t).getTime();
}

export default function CheckIn({ transactions = [], settings = null, appParams = null }) {
  const [savedCheckins, setSavedCheckins] = useState({});
  const [accounts, setAccounts] = useState([]);
  const [expandedDate, setExpandedDate] = useState(null);
  const [showAllFuture, setShowAllFuture] = useState(false);

  // Stato del form (sempre con ID e label stabili per Instinct e Gioele)
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveConfirmation, setSaveConfirmation] = useState("");
  const [form, setForm] = useState({
    data: getCurrentWeekFridayIso(),
    speseSettimana: "",
    novitaPiani: "",
    note: "",
    saldoBbva: "",
    saldoDepositoRevolut: "",
    saldoContoRevolut: "",
    movimentiNumero: "0",
    movimentiTotale: "0.00",
  });

  const formRef = useRef(null);
  const auth = getAuth();
  const user = auth.currentUser;
  const currentFridayIso = useMemo(() => getCurrentWeekFridayIso(), []);

  // Carica check-in e conti da Firestore
  useEffect(() => {
    if (!user) return;
    const unsubCheckins = onSnapshot(userQuery(db, "checkins", user.uid), (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        const key = data.data || d.id;
        map[key] = { id: d.id, ...data };
      });
      setSavedCheckins(map);
    });

    const unsubAccounts = onSnapshot(userQuery(db, "pacs", user.uid), (snap) => {
      setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubCheckins();
      unsubAccounts();
    };
  }, [user]);

  // Calcola i movimenti creati nella settimana che termina il venerdì `fridayIso` (Sabato -> Venerdì)
  const computeWeeklyMovements = (fridayIso) => {
    if (!fridayIso) return { count: 0, total: 0, startLabel: "", endLabel: "" };
    const friDate = parseIsoDate(fridayIso);
    const endMs = new Date(
      friDate.getFullYear(),
      friDate.getMonth(),
      friDate.getDate(),
      23,
      59,
      59,
      999
    ).getTime();
    const startDate = new Date(
      friDate.getFullYear(),
      friDate.getMonth(),
      friDate.getDate() - 6,
      0,
      0,
      0,
      0
    );
    const startMs = startDate.getTime();

    const weekTxs = transactions.filter((t) => {
      const ms = getCreatedMillis(t);
      return ms >= startMs && ms <= endMs;
    });

    const total =
      Math.round(
        (weekTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0) + Number.EPSILON) * 100
      ) / 100;

    return {
      count: weekTxs.length,
      total,
      startLabel: startDate.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" }),
      endLabel: friDate.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" }),
    };
  };

  // Calcola speso del mese contro il budget (senza extra) e totale extra budget del mese
  // usando la stessa fonte unica di verità (`appParams` con decorrenza) della pagina Budget e del Piano.
  const computeMonthlyBudgetSummary = (isoDate) => {
    if (!isoDate) {
      return {
        spent: 0,
        extraBudgetSpent: 0,
        budget: null,
        remaining: null,
        text: "",
        extraText: formatEuro(0),
      };
    }
    const d = parseIsoDate(isoDate);
    const activePeriod = getBudgetMonthForDate(d, transactions, appParams);
    const status = computeMonthlyBudgetStatus(
      transactions,
      settings,
      appParams,
      activePeriod.year,
      activePeriod.monthIdx
    );
    const spent = status.spent;
    const extraBudgetSpent = status.extraBudgetSpent;
    const budget = status.budget;
    const remaining = status.remaining;
    const periodLabel = status.period?.labelWithStatus || status.period?.label || "";
    return {
      spent,
      extraBudgetSpent,
      budget,
      remaining,
      periodLabel,
      text: `${formatEuro(spent)} / ${formatEuro(budget)} (${periodLabel} • residuo ${formatEuro(remaining)})`,
      extraText: `${formatEuro(extraBudgetSpent)} (${periodLabel})`,
    };
  };

  const formWeeklyInfo = useMemo(
    () => computeWeeklyMovements(form.data),
    [form.data, transactions]
  );

  const formBudgetSummary = useMemo(
    () => computeMonthlyBudgetSummary(form.data),
    [form.data, transactions, settings, appParams]
  );

  // Apri form per una specifica data (es. "Nuovo check-in" del venerdì in corso o modifica di una riga)
  const openFormForDate = (targetIso) => {
    setSaveConfirmation("");
    const existing = savedCheckins[targetIso];
    const weekly = computeWeeklyMovements(targetIso);

    if (existing) {
      setForm({
        data: targetIso,
        speseSettimana: existing.speseSettimana || "",
        novitaPiani: existing.novitaPiani || "",
        note: existing.note || "",
        saldoBbva: existing.saldoBbva !== null && existing.saldoBbva !== undefined ? String(existing.saldoBbva) : "",
        saldoDepositoRevolut:
          existing.saldoDepositoRevolut !== null && existing.saldoDepositoRevolut !== undefined
            ? String(existing.saldoDepositoRevolut)
            : "",
        saldoContoRevolut:
          existing.saldoContoRevolut !== null && existing.saldoContoRevolut !== undefined
            ? String(existing.saldoContoRevolut)
            : "",
        movimentiNumero:
          existing.movimentiNumero !== undefined && existing.movimentiNumero !== null
            ? String(existing.movimentiNumero)
            : String(weekly.count),
        movimentiTotale:
          existing.movimentiTotale !== undefined && existing.movimentiTotale !== null
            ? String(existing.movimentiTotale)
            : weekly.total.toFixed(2),
      });
    } else {
      setForm({
        data: targetIso,
        speseSettimana: "",
        novitaPiani: "",
        note: "",
        saldoBbva: "",
        saldoDepositoRevolut: "",
        saldoContoRevolut: "",
        movimentiNumero: String(weekly.count),
        movimentiTotale: weekly.total.toFixed(2),
      });
    }

    setIsFormVisible(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  };

  const handleDateChange = (newIso) => {
    const existing = savedCheckins[newIso];
    if (existing) {
      openFormForDate(newIso);
      return;
    }
    const weekly = computeWeeklyMovements(newIso);
    setForm((prev) => ({
      ...prev,
      data: newIso,
      movimentiNumero: String(weekly.count),
      movimentiTotale: weekly.total.toFixed(2),
    }));
  };

  // Aggiorna l'istantanea reale di un conto in `pacs` (Step 8)
  const upsertAccountSnapshot = async (matcherFn, defaultName, defaultTipo, amountNum, dateIso, author, now) => {
    const matched = accounts.find(matcherFn);
    const newSnap = {
      id: `snap_checkin_${dateIso}_${Date.now()}`,
      amount: amountNum,
      date: dateIso,
      nota: "Aggiornato dal Check-in del venerdì",
      creato_da: user.uid, autore_nome: author,
      createdAt: now,
    };

    if (matched) {
      const existingSnaps = Array.isArray(matched.saldi_reali) ? matched.saldi_reali : [];
      await updateDoc(doc(db, "pacs", matched.id), {
        saldi_reali: [newSnap, ...existingSnaps],
        creato_da: user.uid, autore_nome: author,
        updatedAt: now,
      });
      return matched.nome;
    } else {
      await addDoc(collection(db, "pacs"), {
        nome: defaultName,
        tipo: defaultTipo,
        capitaleIniziale: 0,
        tassoAnnuo: defaultTipo === "Conto Deposito" ? 0.02 : 0,
        saldi_reali: [newSnap],
        userId: user.uid,
        creato_da: user.uid, autore_nome: author,
        createdAt: now,
        updatedAt: now,
      });
      return defaultName;
    }
  };

  const handleSaveCheckin = async (e) => {
    e.preventDefault();
    if (!user || !form.data) return;

    setSaving(true);
    setSaveConfirmation("");
    try {
      const now = Timestamp.now();
      const author = getAuthorName(user);
      const docId = form.data;

      const parseOptNum = (val) => {
        if (val === "" || val === null || val === undefined) return null;
        const n = parseFloat(String(val).replace(",", "."));
        return Number.isFinite(n) ? n : null;
      };

      const saldoBbvaNum = parseOptNum(form.saldoBbva);
      const saldoDepRevNum = parseOptNum(form.saldoDepositoRevolut);
      const saldoContoRevNum = parseOptNum(form.saldoContoRevolut);
      const movNum = parseInt(form.movimentiNumero, 10);
      const movTot = parseOptNum(form.movimentiTotale);

      const budgetSnap = computeMonthlyBudgetSummary(docId);

      const payload = {
        data: docId,
        speseSettimana: (form.speseSettimana || "").trim(),
        novitaPiani: (form.novitaPiani || "").trim(),
        note: (form.note || "").trim(),
        saldoBbva: saldoBbvaNum,
        saldoDepositoRevolut: saldoDepRevNum,
        saldoContoRevolut: saldoContoRevNum,
        movimentiNumero: Number.isFinite(movNum) ? movNum : 0,
        movimentiTotale: movTot !== null ? movTot : 0,
        spesoMeseSnapshot: budgetSnap.spent,
        budgetMeseSnapshot: budgetSnap.budget,
        spesoMeseTesto: budgetSnap.text,
        userId: savedCheckins[docId]?.userId || user.uid,
        creato_da: user.uid, autore_nome: author,
        createdAt: savedCheckins[docId]?.createdAt || now,
        updatedAt: now,
      };

      await setDoc(doc(db, "checkins", userCheckinDocId(user.uid, docId)), payload, { merge: true });

      // Aggiorna le istantanee dei Conti per ogni saldo compilato
      const updatedAccounts = [];
      if (saldoBbvaNum !== null) {
        const name = await upsertAccountSnapshot(
          (a) => (a.nome || "").toLowerCase().includes("bbva"),
          "BBVA",
          "Conto Corrente",
          saldoBbvaNum,
          docId,
          author,
          now
        );
        updatedAccounts.push(name);
      }
      if (saldoDepRevNum !== null) {
        const name = await upsertAccountSnapshot(
          (a) => {
            const n = (a.nome || "").toLowerCase();
            return n.includes("revolut") && (n.includes("deposito") || a.tipo === "Conto Deposito");
          },
          "Deposito Revolut",
          "Conto Deposito",
          saldoDepRevNum,
          docId,
          author,
          now
        );
        updatedAccounts.push(name);
      }
      if (saldoContoRevNum !== null) {
        const name = await upsertAccountSnapshot(
          (a) => {
            const n = (a.nome || "").toLowerCase();
            return n.includes("revolut") && !n.includes("deposito") && a.tipo !== "Conto Deposito";
          },
          "Revolut",
          "Conto Corrente",
          saldoContoRevNum,
          docId,
          author,
          now
        );
        updatedAccounts.push(name);
      }

      const formattedDate = parseIsoDate(docId).toLocaleDateString("it-IT");
      const msg =
        updatedAccounts.length > 0
          ? `Check-in del ${formattedDate} salvato. Aggiornati i saldi in Conti: ${updatedAccounts.join(", ")}.`
          : `Check-in del ${formattedDate} salvato con successo.`;

      setSaveConfirmation(msg);
      setExpandedDate(docId);
      toast.success(msg);
    } catch (err) {
      console.error("Errore salvataggio check-in:", err);
      toast.error("Errore durante il salvataggio del check-in.");
    } finally {
      setSaving(false);
    }
  };

  // Genera l'elenco di tutti i venerdì (dal 23/10/2026 in poi, inclusi i futuri vuoti)
  const diaryRows = useMemo(() => {
    const allFridays = generateFridays(FIRST_FRIDAY_ISO, LAST_FRIDAY_ISO);

    // Aggiungi anche eventuali date salvate fuori dal calendario standard dei venerdì
    const extraDates = Object.keys(savedCheckins).filter(
      (k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && !allFridays.includes(k)
    );
    const merged = Array.from(new Set([...allFridays, ...extraDates]));

    // Limite futuro visibile di default: 4 venerdì dopo quello corrente (così i futuri sono già presenti e vuoti, ma senza 50 righe vuote in cima)
    const currFriDate = parseIsoDate(currentFridayIso);
    const defaultMaxDate = new Date(
      currFriDate.getFullYear(),
      currFriDate.getMonth(),
      currFriDate.getDate() + 28,
      12,
      0,
      0
    );
    const defaultMaxIso = toIsoDate(defaultMaxDate);

    const visible = showAllFuture
      ? merged
      : merged.filter((iso) => iso <= defaultMaxIso || Boolean(savedCheckins[iso]));

    // Più recente in alto
    return visible
      .sort((a, b) => b.localeCompare(a))
      .map((iso) => {
        const entry = savedCheckins[iso] || null;
        const isCurrent = iso === currentFridayIso;
        const isFuture = iso > currentFridayIso;
        return {
          iso,
          dateLabel: parseIsoDate(iso).toLocaleDateString("it-IT", {
            weekday: "short",
            day: "2-digit",
            month: "long",
            year: "numeric",
          }),
          entry,
          isCurrent,
          isFuture,
        };
      });
  }, [savedCheckins, currentFridayIso, showAllFuture]);

  const checkinListItems = useMemo(() => Object.values(savedCheckins), [savedCheckins]);

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      {/* HEADER */}
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <ClipboardCheck className="text-blue-600" size={26} />
            Check-in del Venerdì
          </h2>
          <p className="text-slate-500 text-xs font-medium mt-1">
            Diario settimanale dal 23/10/2026: spese, piani, saldi reali e stato budget.
          </p>
          <LastUpdatedBar items={checkinListItems} />
        </div>
        <Button
          id="btn-nuovo-checkin"
          type="button"
          onClick={() => openFormForDate(currentFridayIso)}
          className="rounded-2xl bg-slate-900 hover:bg-slate-800 px-5 font-bold h-11"
        >
          <Plus className="mr-1.5" size={16} />
          Nuovo check-in
        </Button>
      </header>

      {/* CONFERMA VISIBILE DOPO IL SALVATAGGIO */}
      {saveConfirmation && (
        <Card
          id="checkin-save-confirmation"
          role="status"
          className="border-2 border-emerald-200 bg-emerald-50 rounded-[2rem] shadow-sm"
        >
          <CardContent className="p-4 flex items-center gap-3 text-emerald-900">
            <CheckCircle2 size={22} className="text-emerald-600 shrink-0" />
            <p className="text-sm font-black">{saveConfirmation}</p>
          </CardContent>
        </Card>
      )}

      {/* FORM CHECK-IN (COMODO ANCHE PER INSTINCT: LABEL E ID STABILI, UN SOLO PULSANTE SALVA) */}
      {isFormVisible && (
        <div ref={formRef}>
          <Card className="border-2 border-blue-200 shadow-xl rounded-[2.5rem] bg-white">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg font-black text-slate-900">
                  Compila Check-in del Venerdì
                </CardTitle>
                <p className="text-xs text-slate-500">
                  I saldi inseriti aggiornano automaticamente le istantanee nella sezione Conti.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsFormVisible(false)}
                className="rounded-xl text-xs font-bold text-slate-500"
              >
                Chiudi
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveCheckin} className="space-y-4">
                {/* RIGA 1: DATA + SPESO DEL MESE CONTRO IL BUDGET (SOLA LETTURA) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="checkin-data"
                      className="text-[10px] font-black uppercase text-slate-500"
                    >
                      Data
                    </Label>
                    <Input
                      id="checkin-data"
                      name="data"
                      type="date"
                      required
                      value={form.data}
                      onChange={(e) => handleDateChange(e.target.value)}
                      className="bg-slate-50 border-slate-200 rounded-xl h-11 font-bold"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="checkin-speso-mese"
                      className="text-xs font-black uppercase text-slate-500"
                    >
                      Speso del mese contro budget (netto rimborsi, senza extra)
                    </Label>
                    <Input
                      id="checkin-speso-mese"
                      name="spesoMese"
                      type="text"
                      readOnly
                      value={formBudgetSummary.text}
                      className="bg-slate-100 border-slate-200 rounded-xl h-11 font-black text-xs text-slate-700"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="checkin-extra-budget-mese"
                      className="text-xs font-black uppercase text-slate-500"
                    >
                      Totale extra budget del mese
                    </Label>
                    <Input
                      id="checkin-extra-budget-mese"
                      name="extraBudgetMese"
                      type="text"
                      readOnly
                      value={formBudgetSummary.extraText}
                      className="bg-slate-100 border-slate-200 rounded-xl h-11 font-black text-xs text-slate-700"
                    />
                  </div>
                </div>

                {/* RIGA 2: MOVIMENTI CARICATI QUESTA SETTIMANA (PRECOMPILATI, MODIFICABILI) */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-2">
                  <p className="text-[10px] font-black uppercase text-slate-500">
                    Movimenti caricati questa settimana ({formWeeklyInfo.startLabel} –{" "}
                    {formWeeklyInfo.endLabel}, precompilati e modificabili)
                  </p>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <Label
                        htmlFor="checkin-movimenti-numero"
                        className="text-[10px] font-bold text-slate-500"
                      >
                        Numero movimenti
                      </Label>
                      <Input
                        id="checkin-movimenti-numero"
                        name="movimentiNumero"
                        type="number"
                        step="1"
                        min="0"
                        value={form.movimentiNumero}
                        onChange={(e) =>
                          setForm({ ...form, movimentiNumero: e.target.value })
                        }
                        className="bg-white border-slate-200 rounded-xl h-10 font-black"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor="checkin-movimenti-totale"
                        className="text-[10px] font-bold text-slate-500"
                      >
                        Totale movimenti caricati (lordo, €)
                      </Label>
                      <Input
                        id="checkin-movimenti-totale"
                        name="movimentiTotale"
                        type="number"
                        step="0.01"
                        value={form.movimentiTotale}
                        onChange={(e) =>
                          setForm({ ...form, movimentiTotale: e.target.value })
                        }
                        className="bg-white border-slate-200 rounded-xl h-10 font-black"
                      />
                    </div>
                  </div>
                </div>

                {/* RIGA 3: SALDI DICHIARATI (OPZIONALI, AGGIORNANO CONTI) */}
                <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-100 space-y-2">
                  <p className="text-[10px] font-black uppercase text-emerald-800 flex items-center gap-1.5">
                    <Landmark size={12} />
                    Saldi reali dichiarati (opzionali — aggiornano l'istantanea in Conti)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label
                        htmlFor="checkin-saldo-bbva"
                        className="text-[10px] font-bold text-slate-600"
                      >
                        Saldo BBVA dichiarato (€)
                      </Label>
                      <Input
                        id="checkin-saldo-bbva"
                        name="saldoBbva"
                        type="number"
                        step="0.01"
                        placeholder="Opzionale"
                        value={form.saldoBbva}
                        onChange={(e) => setForm({ ...form, saldoBbva: e.target.value })}
                        className="bg-white border-emerald-200 rounded-xl h-10 font-black"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor="checkin-saldo-deposito-revolut"
                        className="text-[10px] font-bold text-slate-600"
                      >
                        Saldo deposito Revolut (€)
                      </Label>
                      <Input
                        id="checkin-saldo-deposito-revolut"
                        name="saldoDepositoRevolut"
                        type="number"
                        step="0.01"
                        placeholder="Opzionale"
                        value={form.saldoDepositoRevolut}
                        onChange={(e) =>
                          setForm({ ...form, saldoDepositoRevolut: e.target.value })
                        }
                        className="bg-white border-emerald-200 rounded-xl h-10 font-black"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor="checkin-saldo-conto-revolut"
                        className="text-[10px] font-bold text-slate-600"
                      >
                        Saldo conto corrente Revolut (€)
                      </Label>
                      <Input
                        id="checkin-saldo-conto-revolut"
                        name="saldoContoRevolut"
                        type="number"
                        step="0.01"
                        placeholder="Opzionale"
                        value={form.saldoContoRevolut}
                        onChange={(e) =>
                          setForm({ ...form, saldoContoRevolut: e.target.value })
                        }
                        className="bg-white border-emerald-200 rounded-xl h-10 font-black"
                      />
                    </div>
                  </div>
                </div>

                {/* RIGA 4: TESTI LIBERI */}
                <div className="space-y-1.5">
                  <Label
                    htmlFor="checkin-spese-settimana"
                    className="text-[10px] font-black uppercase text-slate-500"
                  >
                    Spese della settimana
                  </Label>
                  <textarea
                    id="checkin-spese-settimana"
                    name="speseSettimana"
                    rows={2}
                    placeholder="Riassunto delle spese principali della settimana..."
                    value={form.speseSettimana}
                    onChange={(e) =>
                      setForm({ ...form, speseSettimana: e.target.value })
                    }
                    className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-slate-900/10 resize-y"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="checkin-novita-piani"
                    className="text-[10px] font-black uppercase text-slate-500"
                  >
                    Novità sui piani
                  </Label>
                  <textarea
                    id="checkin-novita-piani"
                    name="novitaPiani"
                    rows={2}
                    placeholder="Aggiornamenti su viaggi, PAC, aumento stipendio, buste..."
                    value={form.novitaPiani}
                    onChange={(e) =>
                      setForm({ ...form, novitaPiani: e.target.value })
                    }
                    className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-slate-900/10 resize-y"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="checkin-note"
                    className="text-[10px] font-black uppercase text-slate-500"
                  >
                    Note
                  </Label>
                  <textarea
                    id="checkin-note"
                    name="note"
                    rows={2}
                    placeholder="Note libere o promemoria per il prossimo venerdì..."
                    value={form.note}
                    onChange={(e) => setForm({ ...form, note: e.target.value })}
                    className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-slate-900/10 resize-y"
                  />
                </div>

                <Button
                  id="btn-salva-checkin"
                  type="submit"
                  disabled={saving}
                  className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-widest shadow-lg"
                >
                  <Save size={16} className="mr-2" />
                  {saving ? "Salvataggio..." : "Salva check-in"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ELENCO DIARIO (PIÙ RECENTE IN ALTO, ESPANDIBILE) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">
            Diario dei venerdì ({diaryRows.length} righe visualizzate)
          </p>
          <button
            type="button"
            onClick={() => setShowAllFuture((prev) => !prev)}
            className="text-xs font-bold text-blue-600 hover:underline"
          >
            {showAllFuture
              ? "Mostra solo prossimi 4 venerdì futuri"
              : "Mostra tutti i venerdì futuri fino a dic 2027"}
          </button>
        </div>

        {diaryRows.map((row) => {
          const isExpanded = expandedDate === row.iso;
          const e = row.entry;
          const liveBudget = computeMonthlyBudgetSummary(row.iso);

          return (
            <Card
              key={row.iso}
              className={`border shadow-sm rounded-2xl overflow-hidden transition-all ${
                row.isCurrent
                  ? "border-blue-300 bg-white ring-1 ring-blue-100"
                  : e
                  ? "border-emerald-100 bg-white"
                  : "border-slate-100 bg-slate-50/70"
              }`}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => setExpandedDate(isExpanded ? null : row.iso)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    setExpandedDate(isExpanded ? null : row.iso);
                  }
                }}
                className="p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 cursor-pointer hover:bg-slate-50/80 transition-colors"
              >
                <div className="flex items-center gap-3">
                  {isExpanded ? (
                    <ChevronDown size={18} className="text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight size={18} className="text-slate-400 shrink-0" />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-slate-900 capitalize flex items-center gap-1.5">
                        <Calendar size={13} className="text-slate-400" />
                        {row.dateLabel}
                      </span>
                      {row.isCurrent && (
                        <Badge className="bg-blue-600 text-white text-[9px] font-black uppercase border-none">
                          Venerdì in corso
                        </Badge>
                      )}
                      {e ? (
                        <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 text-[9px] font-black uppercase border-none">
                          Compilato
                        </Badge>
                      ) : row.isFuture ? (
                        <Badge className="bg-slate-200 text-slate-500 hover:bg-slate-200 text-[9px] font-black uppercase border-none">
                          Futuro (vuoto)
                        </Badge>
                      ) : (
                        <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 text-[9px] font-black uppercase border-none">
                          Vuoto
                        </Badge>
                      )}
                    </div>
                    {e && (
                      <p className="text-[11px] text-slate-500 font-medium mt-0.5 line-clamp-1">
                        {e.speseSettimana || e.novitaPiani || e.note || "Nessuna nota testuale"}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  {e && (
                    <span className="text-[10px] font-bold text-slate-400">
                      {e.movimentiNumero ?? 0} mov. ({formatEuro(e.movimentiTotale ?? 0)})
                    </span>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      openFormForDate(row.iso);
                    }}
                    className="rounded-xl text-[10px] font-black uppercase h-8 px-3"
                  >
                    <Edit2 size={12} className="mr-1" />
                    {e ? "Modifica" : "Compila"}
                  </Button>
                </div>
              </div>

              {isExpanded && (
                <div className="px-5 pb-5 pt-3 border-t border-slate-100 bg-white space-y-4">
                  {!e ? (
                    <div className="text-xs text-slate-500 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                      <p>
                        Check-in ancora vuoto. Speso del mese contro budget:{" "}
                        <strong className="text-slate-800">{liveBudget.text}</strong>
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => openFormForDate(row.iso)}
                        className="rounded-xl bg-slate-900 text-xs font-bold"
                      >
                        Compila questo venerdì
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                          <p className="text-[9px] font-black uppercase text-slate-400">
                            Movimenti caricati
                          </p>
                          <p className="text-xs font-black text-slate-900 mt-0.5">
                            {e.movimentiNumero ?? 0} movimenti • {formatEuro(e.movimentiTotale ?? 0)}
                          </p>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                          <p className="text-xs font-black uppercase text-slate-400">
                            Speso del mese contro budget (netto rimborsi, senza extra)
                          </p>
                          <p className="text-xs font-black text-slate-900 mt-0.5">
                            {e.spesoMeseTesto || liveBudget.text}
                          </p>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                          <p className="text-xs font-black uppercase text-slate-400">
                            Totale extra budget del mese
                          </p>
                          <p className="text-xs font-black text-slate-900 mt-0.5">
                            {liveBudget.extraText}
                          </p>
                        </div>
                      </div>

                      {(e.saldoBbva !== null && e.saldoBbva !== undefined) ||
                      (e.saldoDepositoRevolut !== null && e.saldoDepositoRevolut !== undefined) ||
                      (e.saldoContoRevolut !== null && e.saldoContoRevolut !== undefined) ? (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
                            <p className="text-[9px] font-black uppercase text-emerald-700">
                              Saldo BBVA
                            </p>
                            <p className="text-xs font-black text-emerald-950 mt-0.5">
                              {e.saldoBbva !== null && e.saldoBbva !== undefined
                                ? formatEuro(e.saldoBbva)
                                : "—"}
                            </p>
                          </div>
                          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
                            <p className="text-[9px] font-black uppercase text-emerald-700">
                              Deposito Revolut
                            </p>
                            <p className="text-xs font-black text-emerald-950 mt-0.5">
                              {e.saldoDepositoRevolut !== null &&
                              e.saldoDepositoRevolut !== undefined
                                ? formatEuro(e.saldoDepositoRevolut)
                                : "—"}
                            </p>
                          </div>
                          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
                            <p className="text-[9px] font-black uppercase text-emerald-700">
                              Conto Revolut
                            </p>
                            <p className="text-xs font-black text-emerald-950 mt-0.5">
                              {e.saldoContoRevolut !== null &&
                              e.saldoContoRevolut !== undefined
                                ? formatEuro(e.saldoContoRevolut)
                                : "—"}
                            </p>
                          </div>
                        </div>
                      ) : null}

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-slate-50">
                          <p className="text-[9px] font-black uppercase text-slate-400 mb-1">
                            Spese della settimana
                          </p>
                          <p className="text-slate-700 whitespace-pre-wrap">
                            {e.speseSettimana || "—"}
                          </p>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50">
                          <p className="text-[9px] font-black uppercase text-slate-400 mb-1">
                            Novità sui piani
                          </p>
                          <p className="text-slate-700 whitespace-pre-wrap">
                            {e.novitaPiani || "—"}
                          </p>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50">
                          <p className="text-[9px] font-black uppercase text-slate-400 mb-1">
                            Note
                          </p>
                          <p className="text-slate-700 whitespace-pre-wrap">
                            {e.note || "—"}
                          </p>
                        </div>
                      </div>

                      <p className="text-[10px] font-bold text-slate-400">
                        Compilato da{" "}
                        <span
                          className={
                            e.creato_da === "Instinct" ? "text-blue-600" : "text-slate-700"
                          }
                        >
                          {resolveAuthorDisplay(e, user)}
                        </span>
                      </p>
                    </>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

