import React, { useState, useMemo, useEffect } from "react";
import { userQuery, userConfigDoc, userCheckinDocId } from "../utils/userScope";
import { db } from "../firebase/config";
import {
  collection,
  query,
  onSnapshot,
  doc,
  deleteDoc,
} from "firebase/firestore";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import {
  Search,
  Calendar as CalendarIcon,
  X,
  ChevronDown,
  Palmtree,
  Trash2,
  Edit2,
  Tag,
  Link2,
  AlertTriangle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getAuth } from "firebase/auth";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import AddTransaction from "./AddTransaction";
import LastUpdatedBar from "./LastUpdatedBar";
import { formatCurrency,
  getAccountsList,
  getTransactionTipo,
  getContaNelBudget,
  isExtraBudget,
  getUsedBuste,
  getLinkedRefundsMap,
  getNetExpenseAmount,
  getTransactionDate,
} from "../utils/financeUtils";

export default function TransactionHistory({ transactions, settings }) {
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterType, setFilterType] = useState("all");
  const [filterMonth, setFilterMonth] = useState("all");
  const [filterVacation, setFilterVacation] = useState("all");
  const [filterConto, setFilterConto] = useState("all");
  const [filterBudget, setFilterBudget] = useState("all");
  const [filterBusta, setFilterBusta] = useState("all");
  const [date, setDate] = useState(null);
  const [sortConfig, setSortConfig] = useState("date-desc");
  const [vacations, setVacations] = useState([]);

  const auth = getAuth();
  const user = auth.currentUser;

  const [editingTransaction, setEditingTransaction] = useState(null);
  const [deletingTransaction, setDeletingTransaction] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const accounts = useMemo(() => getAccountsList(settings), [settings]);
  const usedBuste = useMemo(() => getUsedBuste(transactions), [transactions]);
  const refundsMap = useMemo(() => getLinkedRefundsMap(transactions), [transactions]);
  const transactionsById = useMemo(() => {
    const map = new Map();
    transactions.forEach((t) => map.set(t.id, t));
    return map;
  }, [transactions]);

  const confirmDelete = async () => {
    if (!deletingTransaction) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, "transactions", deletingTransaction.id));
      toast.success("Movimento eliminato.");
      setDeletingTransaction(null);
    } catch (err) {
      toast.error("Errore durante l'eliminazione.");
    } finally {
      setIsDeleting(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    const q = userQuery(db, "vacations", user.uid);
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setVacations(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return unsubscribe;
  }, [user]);

  const filteredTransactions = useMemo(() => {
    return transactions
      .filter((t) => {
        const tDate = getTransactionDate(t);
        const tipo = getTransactionTipo(t);
        const inBudget = getContaNelBudget(t);
        const conto = t.conto || "Altro";
        const busta = (t.busta || "").trim();

        const q = search.trim().toLowerCase();
        const matchesSearch =
          !q ||
          (t.label || "").toLowerCase().includes(q) ||
          (t.nota || "").toLowerCase().includes(q) ||
          busta.toLowerCase().includes(q);

        const matchesCategory =
          filterCategory === "all" || t.category === filterCategory;
        const matchesType = filterType === "all" || tipo === filterType;
        const matchesVacation =
          filterVacation === "all" || t.vacationId === filterVacation;
        const matchesConto = filterConto === "all" || conto === filterConto;
        const isExtra = isExtraBudget(t);
        const matchesBudget =
          filterBudget === "all" ||
          (filterBudget === "in_budget" && inBudget) ||
          (filterBudget === "extra_budget" && tipo === "uscita" && isExtra) ||
          (filterBudget === "out_budget" && tipo === "uscita" && !isExtra && !inBudget);
        const matchesBusta = filterBusta === "all" || busta === filterBusta;

        let matchesDate = true;
        if (date) {
          matchesDate = tDate.toDateString() === date.toDateString();
        } else if (filterMonth !== "all") {
          const monthYear = `${tDate.getMonth()}-${tDate.getFullYear()}`;
          matchesDate = monthYear === filterMonth;
        }

        return (
          matchesSearch &&
          matchesCategory &&
          matchesType &&
          matchesDate &&
          matchesVacation &&
          matchesConto &&
          matchesBudget &&
          matchesBusta
        );
      })
      .sort((a, b) => {
        const dateA = getTransactionDate(a).getTime();
        const dateB = getTransactionDate(b).getTime();
        if (sortConfig === "date-asc") return dateA - dateB;
        if (sortConfig === "date-desc") return dateB - dateA;
        if (sortConfig === "amount-desc") return b.amount - a.amount;
        if (sortConfig === "amount-asc") return a.amount - b.amount;
        return 0;
      });
  }, [
    transactions,
    search,
    filterCategory,
    filterType,
    filterMonth,
    date,
    sortConfig,
    filterVacation,
    filterConto,
    filterBudget,
    filterBusta,
  ]);

  const availableMonths = useMemo(() => {
    const months = transactions.map((t) => {
      const d = getTransactionDate(t);
      return {
        id: `${d.getMonth()}-${d.getFullYear()}`,
        label: d.toLocaleDateString("it-IT", {
          month: "long",
          year: "numeric",
        }),
      };
    });
    return Array.from(new Set(months.map((m) => m.id))).map((id) =>
      months.find((m) => m.id === id)
    );
  }, [transactions]);

  const hasActiveFilters =
    date ||
    filterMonth !== "all" ||
    search !== "" ||
    filterCategory !== "all" ||
    filterType !== "all" ||
    filterVacation !== "all" ||
    filterConto !== "all" ||
    filterBudget !== "all" ||
    filterBusta !== "all";

  const resetFilters = () => {
    setSearch("");
    setFilterCategory("all");
    setFilterType("all");
    setFilterMonth("all");
    setDate(null);
    setFilterVacation("all");
    setFilterConto("all");
    setFilterBudget("all");
    setFilterBusta("all");
  };

  return (
    <div className="w-full animate-in fade-in duration-500 pb-20 px-2">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight text-left">
            Registro Transazioni
          </h2>
          <p className="text-slate-500 text-[10px] font-bold uppercase tracking-widest text-left">
            Storico Movimenti Finanziari
          </p>
          <LastUpdatedBar items={transactions} />
        </div>
        <div className="flex items-center gap-3">
          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="text-[10px] font-black uppercase text-rose-500 flex items-center gap-1 hover:opacity-70 transition-all"
            >
              <X size={12} /> Reset Filtri
            </button>
          )}
          <div className="bg-slate-900 text-white px-3 py-1 rounded-lg font-black text-[10px] uppercase tracking-tighter">
            {filteredTransactions.length} Movimenti
          </div>
        </div>
      </header>

      {/* --- BARRA FILTRI (2 righe pulite) --- */}
      <div className="space-y-2 mb-6 bg-white p-3 rounded-2xl border border-slate-100 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {/* Ricerca */}
          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              size={14}
            />
            <Input
              placeholder="Cerca causale, nota, busta..."
              className="pl-9 h-10 text-xs border-none bg-slate-50 rounded-xl font-medium"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* Giorno */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                className={cn(
                  "flex items-center gap-2 h-10 px-3 rounded-xl text-[10px] font-black uppercase tracking-tight transition-all text-left",
                  date ? "bg-blue-600 text-white" : "bg-slate-50 text-slate-500"
                )}
              >
                <CalendarIcon size={14} />
                {date ? format(date, "dd MMM yyyy", { locale: it }) : "Giorno"}
                <ChevronDown size={12} className="ml-auto opacity-50" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              className="w-auto p-0 rounded-2xl border-none shadow-2xl"
              align="start"
            >
              <Calendar
                mode="single"
                selected={date}
                onSelect={(d) => {
                  setDate(d);
                  setFilterMonth("all");
                }}
                locale={it}
                initialFocus
              />
            </PopoverContent>
          </Popover>

          {/* Mese */}
          <Select
            value={filterMonth}
            onValueChange={(v) => {
              setFilterMonth(v);
              setDate(null);
            }}
          >
            <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-slate-50 rounded-xl">
              <SelectValue placeholder="Mese" />
            </SelectTrigger>
            <SelectContent className="rounded-xl border-none shadow-2xl">
              <SelectItem value="all" className="text-xs font-bold">
                Tutti i mesi
              </SelectItem>
              {availableMonths.map((m) => (
                <SelectItem
                  key={m.id}
                  value={m.id}
                  className="text-xs font-bold capitalize"
                >
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Tipo */}
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-slate-50 rounded-xl">
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent className="rounded-xl border-none shadow-2xl">
              <SelectItem value="all" className="text-xs font-bold">
                Tutti i tipi
              </SelectItem>
              <SelectItem value="uscita" className="text-xs font-bold">
                Uscite
              </SelectItem>
              <SelectItem value="entrata" className="text-xs font-bold">
                Entrate
              </SelectItem>
              <SelectItem value="rimborso" className="text-xs font-bold">
                Rimborsi
              </SelectItem>
              <SelectItem value="trasferimento" className="text-xs font-bold">
                Trasferimenti (PAC/Dep.)
              </SelectItem>
            </SelectContent>
          </Select>

          {/* Ordinamento */}
          <Select value={sortConfig} onValueChange={setSortConfig}>
            <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-slate-900 text-white rounded-xl shadow-sm">
              <SelectValue placeholder="Ordina" />
            </SelectTrigger>
            <SelectContent className="rounded-xl border-none shadow-2xl">
              <SelectItem value="date-desc" className="text-xs font-bold">
                Più Recenti
              </SelectItem>
              <SelectItem value="date-asc" className="text-xs font-bold">
                Meno Recenti
              </SelectItem>
              <SelectItem value="amount-desc" className="text-xs font-bold">
                Importo ⬆
              </SelectItem>
              <SelectItem value="amount-asc" className="text-xs font-bold">
                Importo ⬇
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* SECONDA RIGA FILTRI: Conto, Budget, Busta, Categoria, Vacanza */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {/* Conto */}
          <Select value={filterConto} onValueChange={setFilterConto}>
            <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-slate-50 rounded-xl">
              <SelectValue placeholder="Conto" />
            </SelectTrigger>
            <SelectContent className="rounded-xl border-none shadow-2xl">
              <SelectItem value="all" className="text-xs font-bold">
                Tutti i conti
              </SelectItem>
              {accounts.map((acc) => (
                <SelectItem key={acc} value={acc} className="text-xs font-bold">
                  {acc}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Conta nel budget */}
          <Select value={filterBudget} onValueChange={setFilterBudget}>
            <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-amber-50 text-amber-800 rounded-xl">
              <SelectValue placeholder="Budget" />
            </SelectTrigger>
            <SelectContent className="rounded-xl border-none shadow-2xl">
              <SelectItem value="all" className="text-xs font-bold">
                Budget: Tutti
              </SelectItem>
              <SelectItem value="in_budget" className="text-xs font-bold">
                Solo nel budget
              </SelectItem>
              <SelectItem value="extra_budget" className="text-xs font-bold">
                Solo Extra budget
              </SelectItem>
              <SelectItem value="out_budget" className="text-xs font-bold">
                Solo fuori budget
              </SelectItem>
            </SelectContent>
          </Select>

          {/* Busta */}
          <Select value={filterBusta} onValueChange={setFilterBusta}>
            <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-slate-50 rounded-xl">
              <SelectValue placeholder="Busta" />
            </SelectTrigger>
            <SelectContent className="rounded-xl border-none shadow-2xl">
              <SelectItem value="all" className="text-xs font-bold">
                Tutte le buste
              </SelectItem>
              {usedBuste.map((b) => (
                <SelectItem key={b} value={b} className="text-xs font-bold">
                  {b}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Categoria */}
          <Select value={filterCategory} onValueChange={setFilterCategory}>
            <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-slate-50 rounded-xl">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent className="rounded-xl border-none shadow-2xl">
              <SelectItem value="all" className="text-xs font-bold">
                Tutte le categorie
              </SelectItem>
              {[
                "casa",
                "cibo",
                "trasporti",
                "shopping",
                "svago",
                "salute",
                "stipendio",
                "rimborso",
                "regalo",
                "risparmio",
                "altro",
              ].map((c) => (
                <SelectItem
                  key={c}
                  value={c}
                  className="text-xs font-bold capitalize"
                >
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Vacanza */}
          <Select value={filterVacation} onValueChange={setFilterVacation}>
            <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-emerald-50 text-emerald-700 rounded-xl">
              <SelectValue placeholder="Vacanza" />
            </SelectTrigger>
            <SelectContent className="rounded-xl border-none shadow-2xl">
              <SelectItem value="all" className="text-xs font-bold">
                Tutte le vacanze
              </SelectItem>
              {vacations.map((v) => (
                <SelectItem
                  key={v.id}
                  value={v.id}
                  className="text-xs font-bold capitalize"
                >
                  {v.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* --- TABELLA --- */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
        <Table>
          <TableHeader className="bg-slate-50/50">
            <TableRow className="h-10 border-none">
              <TableHead className="text-[9px] font-black uppercase text-slate-400 pl-6 w-[100px]">
                Data
              </TableHead>
              <TableHead className="text-[9px] font-black uppercase text-slate-400">
                Descrizione & Tag
              </TableHead>
              <TableHead className="text-[9px] font-black uppercase text-slate-400">
                Conto / Cat.
              </TableHead>
              <TableHead className="text-right text-[9px] font-black uppercase text-slate-400 pr-4 w-[140px]">
                Importo
              </TableHead>
              <TableHead className="w-[84px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredTransactions.map((t) => {
              const tipo = getTransactionTipo(t);
              const isExtra = isExtraBudget(t);
              const inBudget = getContaNelBudget(t);
              const refundedAmount = refundsMap.get(t.id) || 0;
              const netAmount =
                tipo === "uscita" ? getNetExpenseAmount(t, refundsMap) : Number(t.amount || 0);
              const linkedExpense = t.rimborsa_movimento
                ? transactionsById.get(t.rimborsa_movimento)
                : null;

              const sign =
                tipo === "entrata" || tipo === "rimborso"
                  ? "+"
                  : tipo === "trasferimento"
                  ? "⇄"
                  : "-";

              const amountColor =
                tipo === "entrata"
                  ? "text-emerald-600"
                  : tipo === "rimborso"
                  ? "text-blue-600"
                  : tipo === "trasferimento"
                  ? "text-violet-600"
                  : "text-slate-900";

              return (
                <TableRow
                  key={t.id}
                  className="hover:bg-slate-50/50 border-slate-50 transition-colors"
                >
                  <TableCell className="pl-6 text-[10px] font-bold text-slate-400 align-top pt-3.5">
                    {getTransactionDate(t).toLocaleDateString("it-IT")}
                  </TableCell>
                  <TableCell className="py-3 align-top">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-800 tracking-tight">
                        {t.label}
                      </span>
                      {t.vacationId && (
                        <Palmtree
                          size={12}
                          className="text-emerald-500 flex-shrink-0"
                          title="Spesa Vacanza"
                        />
                      )}
                      {tipo === "uscita" && isExtra && (
                        <Badge className="text-xs font-black uppercase bg-indigo-100 text-indigo-800 hover:bg-indigo-100 border-none px-2 py-0.5 rounded-md">
                          Extra budget
                        </Badge>
                      )}
                      {tipo === "uscita" && !isExtra && !inBudget && (
                        <Badge className="text-xs font-black uppercase bg-amber-100 text-amber-800 hover:bg-amber-100 border-none px-2 py-0.5 rounded-md">
                          Fuori budget
                        </Badge>
                      )}
                      {tipo === "trasferimento" && (
                        <Badge className="text-[8px] font-black uppercase bg-violet-100 text-violet-700 hover:bg-violet-100 border-none px-1.5 py-0.5 rounded-md">
                          Trasferimento
                        </Badge>
                      )}
                      {tipo === "rimborso" && (
                        <Badge className="text-[8px] font-black uppercase bg-blue-100 text-blue-700 hover:bg-blue-100 border-none px-1.5 py-0.5 rounded-md">
                          Rimborso
                        </Badge>
                      )}
                      {t.busta && (
                        <Badge className="text-[8px] font-black uppercase bg-slate-100 text-slate-600 hover:bg-slate-100 border-none px-1.5 py-0.5 rounded-md flex items-center gap-1">
                          <Tag size={8} /> {t.busta}
                        </Badge>
                      )}
                    </div>

                    {linkedExpense && (
                      <p className="text-[10px] text-blue-600 font-semibold mt-0.5 flex items-center gap-1">
                        <Link2 size={10} /> Rimborsa: {linkedExpense.label}
                      </p>
                    )}

                    {t.nota && (
                      <p className="text-[10px] text-slate-400 italic mt-0.5">
                        {t.nota}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="py-3 align-top">
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge
                        variant="outline"
                        className="text-[8px] font-black uppercase text-slate-600 border-slate-200 px-1.5 py-0.5 rounded-md"
                      >
                        {t.conto || "Altro"}
                      </Badge>
                      <Badge
                        variant="secondary"
                        className="text-[8px] font-black uppercase bg-slate-100 text-slate-400 border-none px-1.5 py-0.5 rounded-md"
                      >
                        {t.category}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell className={`text-right pr-4 py-3 align-top text-xs font-black ${amountColor}`}>
                    <div>
                      {sign} €{" "}
                      {netAmount.toLocaleString("it-IT", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                    {tipo === "uscita" && refundedAmount > 0 && (
                      <div className="text-[9px] font-bold text-blue-500 mt-0.5">
                        Lordo € {Number(t.amount || 0).toFixed(2)} • Rimb. € {refundedAmount.toFixed(2)}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-right py-2.5 pr-4 align-top">
                    <div className="flex justify-end gap-1">
                      <button
                        onClick={() => setEditingTransaction(t)}
                        title="Modifica movimento"
                        className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        onClick={() => setDeletingTransaction(t)}
                        title="Elimina movimento"
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {filteredTransactions.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-10 text-xs font-bold text-slate-400">
                  Nessun movimento trovato con i filtri selezionati.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* DIALOG MODIFICA */}
      <Dialog
        open={!!editingTransaction}
        onOpenChange={(open) => !open && setEditingTransaction(null)}
      >
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight">
              Modifica Movimento
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Aggiorna i dettagli del movimento. Il campo autore resta invariato.
            </DialogDescription>
          </DialogHeader>
          {editingTransaction && (
            <AddTransaction
              editData={editingTransaction}
              transactions={transactions}
              settings={settings}
              onComplete={() => setEditingTransaction(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* DIALOG CONFERMA ESPLICITA ELIMINAZIONE */}
      <Dialog
        open={!!deletingTransaction}
        onOpenChange={(open) => !open && setDeletingTransaction(null)}
      >
        <DialogContent className="sm:max-w-[400px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
              <AlertTriangle size={20} className="text-rose-500" />
              Conferma eliminazione
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 pt-1">
              Stai per eliminare definitivamente questo movimento. L'operazione non può essere annullata.
            </DialogDescription>
          </DialogHeader>
          {deletingTransaction && (
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-1 my-2">
              <p className="text-sm font-black text-slate-900">{deletingTransaction.label}</p>
              <p className="text-xs font-bold text-slate-500">
                {getTransactionDate(deletingTransaction).toLocaleDateString("it-IT")} • €{" "}
                {Number(deletingTransaction.amount || 0).toLocaleString("it-IT", {
                  minimumFractionDigits: 2,
                })}
              </p>
            </div>
          )}
          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeletingTransaction(null)}
              className="flex-1 rounded-xl font-bold"
              disabled={isDeleting}
            >
              Annulla
            </Button>
            <Button
              type="button"
              onClick={confirmDelete}
              disabled={isDeleting}
              className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold"
            >
              {isDeleting ? "Eliminazione..." : "Elimina"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

