import React from "react";
import { Clock } from "lucide-react";
import { getLastModification } from "../utils/authUser";

export default function LastUpdatedBar({ items }) {
  const last = getLastModification(items);

  if (!last) {
    return (
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
        <Clock size={12} />
        <span>Nessuna modifica registrata</span>
      </div>
    );
  }

  const formattedDate = last.date.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const formattedTime = last.date.toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
      <Clock size={12} />
      <span>
        Aggiornato il <strong className="text-slate-600">{formattedDate}</strong> alle{" "}
        <strong className="text-slate-600">{formattedTime}</strong> da{" "}
        <strong className={last.author === "Instinct" ? "text-blue-600" : "text-slate-700"}>
          {last.author}
        </strong>
      </span>
    </div>
  );
}