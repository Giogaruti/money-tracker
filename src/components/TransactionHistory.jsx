import React, { useState, useMemo, useEffect } from "react";
import { db } from "../firebase/config";
import {
  collection,
  query,
  where,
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
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getAuth } from "firebase/auth";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import AddTransaction from "./AddTransaction";

export default function TransactionHistory({ transactions }) {
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterType, setFilterType] = useState("all");
  const [filterMonth, setFilterMonth] = useState("all");
  const [filterVacation, setFilterVacation] = useState("all"); // Nuovo stato filtro vacanze
  const [date, setDate] = useState(null);
  const [sortConfig, setSortConfig] = useState("date-desc");
  const [vacations, setVacations] = useState([]); // Stato per salvare la lista delle vacanze

  const auth = getAuth();
  const user = auth.currentUser;

  const [editingTransaction, setEditingTransaction] = useState(null);

  const handleDelete = async (id) => {
    if (
      window.confirm(
        "Vuoi davvero eliminare questo movimento? L'azione è irreversibile.",
      )
    ) {
      await deleteDoc(doc(db, "transactions", id));
    }
  };

  // Caricamento dinamico delle vacanze
  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, "vacations"),
      where("userId", "==", user.uid),
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setVacations(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
    });
    return unsubscribe;
  }, [user]);

  // Logica Filtri
  const filteredTransactions = useMemo(() => {
    return transactions
      .filter((t) => {
        if (t.userId !== user?.uid) return false;
        const tDate = t.date?.seconds
          ? new Date(t.date.seconds * 1000)
          : new Date(t.date);
        const matchesSearch = t.label
          .toLowerCase()
          .includes(search.toLowerCase());
        const matchesCategory =
          filterCategory === "all" || t.category === filterCategory;
        const matchesType = filterType === "all" || t.type === filterType;
        // Controllo sul nuovo filtro vacanza
        const matchesVacation =
          filterVacation === "all" || t.vacationId === filterVacation;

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
          matchesVacation
        );
      })
      .sort((a, b) => {
        const dateA = a.date?.seconds || new Date(a.date).getTime() / 1000;
        const dateB = b.date?.seconds || new Date(b.date).getTime() / 1000;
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
  ]);

  const availableMonths = useMemo(() => {
    const months = transactions
      .filter((t) => t.userId === user?.uid)
      .map((t) => {
        const d = t.date?.seconds
          ? new Date(t.date.seconds * 1000)
          : new Date(t.date);
        return {
          id: `${d.getMonth()}-${d.getFullYear()}`,
          label: d.toLocaleDateString("it-IT", {
            month: "long",
            year: "numeric",
          }),
        };
      });
    return Array.from(new Set(months.map((m) => m.id))).map((id) =>
      months.find((m) => m.id === id),
    );
  }, [transactions, user]);

  const resetFilters = () => {
    setSearch("");
    setFilterCategory("all");
    setFilterType("all");
    setFilterMonth("all");
    setDate(null);
    setFilterVacation("all"); // Resetta anche la vacanza
  };

  return (
    <div className="w-full animate-in fade-in duration-500 pb-20 px-4">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight text-left">
            Registro Transazioni
          </h2>
          <p className="text-slate-500 text-[10px] font-bold uppercase tracking-widest text-left">
            Storico Movimenti Finanziari
          </p>
        </div>
        <div className="flex items-center gap-3">
          {(date ||
            filterMonth !== "all" ||
            search !== "" ||
            filterCategory !== "all" ||
            filterVacation !== "all") && (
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

      {/* --- BARRA FILTRI --- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 mb-6 bg-white p-2 rounded-2xl border border-slate-100 shadow-sm">
        {/* Ricerca */}
        <div className="relative">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            size={14}
          />
          <Input
            placeholder="Cerca..."
            className="pl-9 h-10 text-xs border-none bg-slate-50 rounded-xl font-medium"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Calendario Popover */}
        <Popover>
          <PopoverTrigger asChild>
            <button
              className={cn(
                "flex items-center gap-2 h-10 px-3 rounded-xl text-[10px] font-black uppercase tracking-tight transition-all text-left",
                date ? "bg-blue-600 text-white" : "bg-slate-50 text-slate-500",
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

        {/* Vacanza */}
        <Select value={filterVacation} onValueChange={setFilterVacation}>
          <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-emerald-50 text-emerald-700 rounded-xl">
            <SelectValue placeholder="Vacanza" />
          </SelectTrigger>
          <SelectContent className="rounded-xl border-none shadow-2xl">
            <SelectItem value="all" className="text-xs font-bold">
              Tutte (Standard)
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

        {/* Tipo */}
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-slate-50 rounded-xl">
            <SelectValue placeholder="Tipo" />
          </SelectTrigger>
          <SelectContent className="rounded-xl border-none shadow-2xl">
            <SelectItem value="all" className="text-xs font-bold">
              Tutti i tipi
            </SelectItem>
            <SelectItem value="expense" className="text-xs font-bold">
              Uscite
            </SelectItem>
            <SelectItem value="income" className="text-xs font-bold">
              Entrate
            </SelectItem>
          </SelectContent>
        </Select>

        {/* Categoria */}
        <Select value={filterCategory} onValueChange={setFilterCategory}>
          <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-slate-50 rounded-xl">
            <SelectValue placeholder="Categoria" />
          </SelectTrigger>
          <SelectContent className="rounded-xl border-none shadow-2xl">
            <SelectItem value="all" className="text-xs font-bold">
              Tutte
            </SelectItem>
            {[
              "casa",
              "cibo",
              "trasporti",
              "shopping",
              "svago",
              "salute",
              "extra",
              "rimborso",
              "regalo",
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

        {/* Ordinamento */}
        <Select value={sortConfig} onValueChange={setSortConfig}>
          <SelectTrigger className="h-10 text-[10px] font-black uppercase border-none bg-slate-900 text-white rounded-xl shadow-lg shadow-slate-200">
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

      {/* --- TABELLA --- */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-slate-50/50">
            <TableRow className="h-10 border-none">
              <TableHead className="text-[9px] font-black uppercase text-slate-400 pl-6 w-[140px]">
                Data
              </TableHead>
              <TableHead className="text-[9px] font-black uppercase text-slate-400">
                Descrizione
              </TableHead>
              <TableHead className="text-[9px] font-black uppercase text-slate-400">
                Categoria
              </TableHead>
              <TableHead className="text-right text-[9px] font-black uppercase text-slate-400 pr-6 w-[120px]">
                Importo
              </TableHead>
              <TableHead className="w-[80px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredTransactions.map((t) => (
              <TableRow
                key={t.id}
                className="hover:bg-slate-50/50 border-slate-50 h-11 transition-colors"
              >
                <TableCell className="pl-6 text-[10px] font-bold text-slate-400">
                  {new Date(
                    t.date?.seconds * 1000 || t.date,
                  ).toLocaleDateString("it-IT")}
                </TableCell>
                <TableCell className="text-xs font-bold text-slate-800 tracking-tight flex items-center">
                  {t.label}
                  {t.vacationId && (
                    <Palmtree
                      size={12}
                      className="ml-2 text-emerald-500 flex-shrink-0"
                      title="Spesa Vacanza"
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Badge
                    variant="secondary"
                    className="text-[8px] font-black uppercase bg-slate-100 text-slate-400 border-none px-2 py-0.5 rounded-md"
                  >
                    {t.category}
                  </Badge>
                </TableCell>
                <TableCell
                  className={`text-right pr-6 text-xs font-black ${t.type === "income" ? "text-emerald-500" : "text-slate-900"}`}
                >
                  {t.type === "income" ? "+" : "-"} €{" "}
                  {t.amount.toLocaleString("it-IT", {
                    minimumFractionDigits: 2,
                  })}
                </TableCell>
                <TableCell className="text-right flex justify-end gap-1 pr-6">
                  <button
                    onClick={() => setEditingTransaction(t)}
                    className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    onClick={() => handleDelete(t.id)}
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    <Trash2 size={16} />
                  </button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Dialog
        open={!!editingTransaction}
        onOpenChange={(open) => !open && setEditingTransaction(null)}
      >
        <DialogContent className="sm:max-w-[425px] rounded-[2rem] border-none shadow-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight">
              Modifica Movimento
            </DialogTitle>
          </DialogHeader>
          {editingTransaction && (
            <AddTransaction
              editData={editingTransaction}
              onComplete={() => setEditingTransaction(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
