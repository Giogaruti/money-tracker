import React from "react";
import { Clock } from "lucide-react";
import { getAuth } from "firebase/auth";
import { getLastModification } from "../utils/authUser";

export default function LastUpdatedBar({ items }) {
  const user = getAuth().currentUser;
  const last = getLastModification(items, user);

  if (!last) {
    return (
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
        <Clock size={13} />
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
    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
      <Clock size={13} />
      <span>
        Aggiornato il <strong className="text-slate-600">{formattedDate}</strong> alle{" "}
        <strong className="text-slate-600">{formattedTime}</strong> da{" "}
        <strong className="text-slate-700">{last.author}</strong>
      </span>
    </div>
  );
}
