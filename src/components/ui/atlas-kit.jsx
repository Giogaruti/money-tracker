import React from "react";
import { cn } from "@/lib/utils";

export function AtlasSectionHeader({ number, title, subtitle, actions, className = "" }) {
  return (
    <header className={cn("flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[var(--bc-rule)]", className)}>
      <div className="min-w-0 space-y-1">
        <div className="flex items-baseline gap-2.5">
          {number && (
            <span className="bc-tabular text-xs font-bold tracking-widest text-[var(--bc-terracotta)]">
              {number}
            </span>
          )}
          <h1 className="bc-font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--bc-cream-text)] break-words">
            {title}
          </h1>
        </div>
        {subtitle && (
          <p className="text-xs sm:text-sm text-[var(--bc-sepia-muted)]">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </header>
  );
}

export function AtlasPanel({ children, className = "" }) {
  return (
    <section
      className={cn(
        "rounded-2xl border border-[var(--bc-rule)] bg-[var(--bc-surface,var(--bc-paper-surface))] p-4 sm:p-6",
        className
      )}
    >
      {children}
    </section>
  );
}

export function AtlasTag({ tone = "neutral", children, className = "" }) {
  const tones = {
    neutral: "bg-[var(--bc-paper-elevated)] text-[var(--bc-cream-text)] border-[var(--bc-rule)]",
    ok: "bg-[rgba(70,156,122,0.18)] text-[#9be0c3] border-[rgba(70,156,122,0.45)]",
    warn: "bg-[rgba(212,155,75,0.18)] text-[#f3d098] border-[rgba(212,155,75,0.45)]",
    err: "bg-[rgba(201,93,87,0.18)] text-[#f5b4b0] border-[rgba(201,93,87,0.45)]",
    closed: "bg-[rgba(108,115,122,0.2)] text-[#c7cdd3] border-[rgba(108,115,122,0.45)]",
    forest: "bg-[var(--bc-forest-soft)] text-[#9ed4be] border-[rgba(46,111,86,0.5)]",
    terracotta: "bg-[var(--bc-terracotta-soft)] text-[#f2b7a5] border-[rgba(200,109,81,0.5)]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border",
        tones[tone] || tones.neutral,
        className
      )}
    >
      {children}
    </span>
  );
}

export function AtlasEmptyState({ title, description, action, className = "" }) {
  return (
    <div className={cn("rounded-2xl border border-dashed border-[var(--bc-rule-strong)] p-6 text-center space-y-2", className)}>
      <p className="bc-font-serif text-base font-semibold text-[var(--bc-cream-text)]">{title}</p>
      {description && <p className="text-xs text-[var(--bc-sepia-muted)]">{description}</p>}
      {action && <div className="pt-2 flex justify-center">{action}</div>}
    </div>
  );
}

export function AtlasErrorState({ message = "Errore di caricamento.", onRetry, className = "" }) {
  return (
    <div role="alert" className={cn("rounded-2xl border border-[rgba(201,93,87,0.45)] bg-[rgba(201,93,87,0.14)] p-4 flex flex-wrap items-center justify-between gap-3", className)}>
      <p className="text-xs sm:text-sm font-semibold text-[#f7c6c3]">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="bc-focus-ring px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#c95d57] text-[#121518] hover:opacity-90"
        >
          Riprova
        </button>
      )}
    </div>
  );
}
