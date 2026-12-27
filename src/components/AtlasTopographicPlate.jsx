import React from "react";
import { ArrowUpRight } from "lucide-react";
import { formatCurrency } from "../utils/financeUtils";

export default function AtlasTopographicPlate({
  nextTrip = null,
  saldoLabel = "",
  saldoValue = null,
  onOpenTrips,
}) {
  const hasTrip = Boolean(nextTrip && nextTrip.nome);
  const periodLabel = hasTrip
    ? nextTrip.dataInizio
      ? `${nextTrip.dataInizio}${nextTrip.dataFine ? ` → ${nextTrip.dataFine}` : ""}`
      : nextTrip.quandoTesto || nextTrip.quando || nextTrip.meseProiezione || "Periodo da definire"
    : "Nessun viaggio attivo";

  return (
    <aside
      aria-label="Tavola topografica dell'atlante"
      data-testid="home-topographic-plate"
      className="order-2 lg:order-1 bc-atlas-plate flex flex-col justify-between min-h-[280px]"
    >
      <div className="relative w-full aspect-[16/10] min-h-[200px] bg-[var(--bc-surface,var(--bc-paper-surface))]">
        <svg
          viewBox="0 0 640 400"
          role="img"
          aria-label={
            hasTrip
              ? `Tavola topografica verso ${nextTrip.nome}`
              : "Tavola topografica statica senza viaggio attivo"
          }
          className="w-full h-full block bc-topo-svg"
        >
          <defs>
            <linearGradient id="bcTopoBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--bc-surface, #181c20)" />
              <stop offset="100%" stopColor="var(--bc-surface-2, #20262c)" />
            </linearGradient>
          </defs>

          <rect x="0" y="0" width="640" height="400" fill="url(#bcTopoBg)" />

          {/* Rilievi a strati (verde bosco) */}
          <g fill="none" stroke="var(--bc-forest, #2e6f56)" strokeLinecap="round">
            <path
              className="bc-topo-contour"
              strokeWidth="1.2"
              strokeOpacity="0.45"
              d="M-20,310 C90,260 150,335 285,275 C415,218 495,295 660,225"
            />
            <path
              className="bc-topo-contour"
              strokeWidth="1.35"
              strokeOpacity="0.55"
              d="M-20,255 C105,215 170,275 305,215 C430,160 510,225 660,168"
            />
            <path
              className="bc-topo-contour"
              strokeWidth="1.5"
              strokeOpacity="0.65"
              d="M40,195 C145,155 210,210 330,158 C445,108 525,155 615,112"
            />
            <path
              className="bc-topo-contour"
              strokeWidth="1.15"
              strokeOpacity="0.38"
              d="M-20,360 C120,320 220,375 360,330 C480,290 565,335 660,295"
            />
          </g>

          {/* Percorso illustrativo tratteggiato (terracotta) */}
          <path
            className="bc-topo-route"
            d="M 86 322 C 175 292, 225 235, 316 218 C 392 203, 438 158, 502 126"
            fill="none"
            stroke="var(--bc-terracotta, #c86d51)"
            strokeWidth="2.8"
            strokeDasharray="7 6"
            strokeLinecap="round"
          />

          {/* Campo base di partenza */}
          <circle
            cx="86"
            cy="322"
            r="5"
            fill="var(--bc-surface, #181c20)"
            stroke="var(--bc-cream-text, #f3ede2)"
            strokeWidth="2"
          />

          {/* Pin sulla tappa (solo se presente un viaggio attivo) */}
          {hasTrip && (
            <g className="bc-topo-pin" transform="translate(502, 126)">
              <circle cx="0" cy="0" r="13" fill="var(--bc-terracotta-soft, rgba(200,109,81,0.24))" />
              <path
                d="M0 -24 C-8 -24 -14 -18 -14 -10 C-14 0 0 12 0 12 C0 12 14 0 14 -10 C14 -18 8 -24 0 -24 Z"
                fill="var(--bc-terracotta, #c86d51)"
                stroke="var(--bc-cream-text, #f3ede2)"
                strokeWidth="1.6"
              />
              <circle cx="0" cy="-10" r="4" fill="var(--bc-ink-bg, #121518)" />
            </g>
          )}

          {/* Freccia del Nord */}
          <g transform="translate(588, 58)" stroke="var(--bc-cream-text, #f3ede2)" fill="none">
            <circle cx="0" cy="0" r="20" strokeOpacity="0.35" strokeWidth="1.2" />
            <path d="M0 -13 L0 12 M-5 -6 L0 -14 L5 -6" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <text
              x="0"
              y="33"
              textAnchor="middle"
              fill="var(--bc-cream-text, #f3ede2)"
              stroke="none"
              fontSize="11"
              fontFamily="var(--bc-font-mono)"
            >
              N
            </text>
          </g>

          {/* Scala grafica */}
          <g transform="translate(36, 362)" stroke="var(--bc-sepia-muted, #b8afa0)" fill="none">
            <path d="M0 0 V8 H110 V0 M55 0 V6" strokeWidth="1.4" />
            <text
              x="0"
              y="-5"
              fill="var(--bc-sepia-muted, #b8afa0)"
              stroke="none"
              fontSize="10"
              fontFamily="var(--bc-font-mono)"
            >
              0
            </text>
            <text
              x="110"
              y="-5"
              textAnchor="end"
              fill="var(--bc-sepia-muted, #b8afa0)"
              stroke="none"
              fontSize="10"
              fontFamily="var(--bc-font-mono)"
            >
              SCALA ILL.
            </text>
          </g>
        </svg>
      </div>

      {/* Fascia scura del tema sotto la tavola (mai bianco semitrasparente) */}
      <div className="p-4 sm:p-5 border-t border-[var(--bc-rule)] bg-[var(--bc-surface,var(--bc-paper-surface))] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--bc-terracotta)]">
            {hasTrip ? "Prossima tappa" : "Stato vuoto"} · {saldoLabel}
          </p>
          <p
            data-testid="home-plate-destination"
            className="bc-font-serif text-base sm:text-lg font-semibold text-[var(--bc-cream-text)] truncate"
          >
            {hasTrip ? nextTrip.nome : "Nessun viaggio attivo"}
          </p>
          <p className="text-xs bc-font-serif text-[var(--bc-sepia-muted)] truncate">
            {hasTrip
              ? `${periodLabel} · Percorso illustrativo`
              : "Nessuna tappa pianificata · Tavola statica"}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {saldoValue !== null && saldoValue !== undefined && (
            <span className="bc-tabular text-xs font-bold text-[var(--bc-cream-text)]">
              {formatCurrency(saldoValue, { showPlus: true })}
            </span>
          )}
          {onOpenTrips && (
            <button
              type="button"
              onClick={onOpenTrips}
              className="bc-focus-ring min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border border-[var(--bc-rule-strong)] bg-[var(--bc-surface-2,var(--bc-paper-elevated))] text-[var(--bc-cream-text)] hover:border-[var(--bc-terracotta)] inline-flex items-center gap-1"
            >
              Viaggi <ArrowUpRight size={14} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
