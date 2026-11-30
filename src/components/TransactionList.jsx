import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Utensils, Home, Car, ShoppingBag, Heart, Wallet, ArrowDownRight, ArrowUpRight, ArrowLeftRight } from "lucide-react";
import { formatCurrency,
  getTransactionTipo,
  getContaNelBudget,
  isExtraBudget,
  getLinkedRefundsMap,
  getNetExpenseAmount,
  getTransactionDate,
} from '../utils/financeUtils';

const categoryConfig = {
  casa: { icon: Home, color: 'text-blue-500', bg: 'bg-blue-50' },
  cibo: { icon: Utensils, color: 'text-orange-500', bg: 'bg-orange-50' },
  trasporti: { icon: Car, color: 'text-slate-500', bg: 'bg-slate-50' },
  shopping: { icon: ShoppingBag, color: 'text-pink-500', bg: 'bg-pink-50' },
  salute: { icon: Heart, color: 'text-red-500', bg: 'bg-red-50' },
  risparmio: { icon: Wallet, color: 'text-emerald-500', bg: 'bg-emerald-50' },
};

export default function TransactionList({ transactions, allTransactions }) {
  const refundsMap = useMemo(
    () => getLinkedRefundsMap(allTransactions || transactions),
    [allTransactions, transactions]
  );

  return (
    <Card className="border-none shadow-lg">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-lg font-bold">Ultimi Movimenti</CardTitle>
        <Badge variant="outline" className="font-mono">
          {transactions.length} operazioni
        </Badge>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-[450px] pr-4">
          {transactions.length === 0 ? (
            <p className="text-center text-muted-foreground py-10">Nessuna transazione registrata.</p>
          ) : (
            <div className="space-y-4">
              {transactions.map((t) => {
                const config = categoryConfig[t.category] || categoryConfig.casa;
                const Icon = config.icon;
                const tipo = getTransactionTipo(t);
                const isExtra = isExtraBudget(t);
                const inBudget = getContaNelBudget(t);
                const amount =
                  tipo === 'uscita' ? getNetExpenseAmount(t, refundsMap) : Number(t.amount || 0);

                return (
                  <div key={t.id} className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 transition-colors border border-transparent hover:border-slate-100">
                    <div className="flex items-center gap-4">
                      <div className={`p-2.5 rounded-full ${config.bg}`}>
                        <Icon className={config.color} size={20} />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-semibold text-sm text-slate-900">{t.label}</p>
                          {tipo === 'uscita' && isExtra && (
                            <Badge data-testid={`tx-badge-extra-${t.id}`} className="text-xs font-black uppercase bg-indigo-100 text-indigo-800 border-none px-2 py-0.5">
                              Extra budget
                            </Badge>
                          )}
                          {tipo === 'uscita' && !isExtra && !inBudget && (
                            <Badge className="text-xs font-black uppercase bg-amber-100 text-amber-800 border-none px-2 py-0.5">
                              Fuori budget
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {t.date
                            ? getTransactionDate(t).toLocaleDateString('it-IT', { day: '2-digit', month: 'short' })
                            : 'In attesa...'}
                          {t.conto ? ` • ${t.conto}` : ''}
                        </p>
                      </div>
                    </div>
                    
                    <div className="text-right">
                      <div
                        className={`flex items-center justify-end font-bold text-sm ${
                          tipo === 'entrata'
                            ? 'text-emerald-600'
                            : tipo === 'rimborso'
                            ? 'text-blue-600'
                            : tipo === 'trasferimento'
                            ? 'text-violet-600'
                            : 'text-slate-900'
                        }`}
                      >
                        {tipo === 'entrata' || tipo === 'rimborso' ? (
                          <ArrowUpRight size={14} className="mr-1" />
                        ) : tipo === 'trasferimento' ? (
                          <ArrowLeftRight size={14} className="mr-1" />
                        ) : (
                          <ArrowDownRight size={14} className="mr-1" />
                        )}
                        €{amount.toLocaleString('it-IT', { minimumFractionDigits: 2 })}
                      </div>
                      <p className="text-[10px] uppercase tracking-wider font-medium text-slate-400">
                        {t.category}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

