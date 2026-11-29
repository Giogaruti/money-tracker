import React from "react";

export const DEFAULT_LOGO_STROKE_WIDTH = 2.6;

/**
 * Calcola le coordinate SVG (viewBox 0 0 32 32) del logo Basecamp:
 * - Due cime affiancate (una principale più alta a sinistra, una secondaria più bassa a destra)
 * - Linea di base sotto che suggerisce il terreno del campo base
 * - Spessore unico (`strokeWidth`) e estremità arrotondate
 */
export function getLogoGeometry({
  strokeWidth = DEFAULT_LOGO_STROKE_WIDTH,
  peakGap = 0,
  baseInset = 0,
} = {}) {
  const sw = Number(strokeWidth) || DEFAULT_LOGO_STROKE_WIDTH;
  const gap = Number(peakGap) || 0;
  const inset = Number(baseInset) || 0;

  const mainLeftX = Math.max(2.5, 4.5 - gap * 0.4);
  const mainApexX = Math.max(8, 13.0 - gap * 0.5);
  const mainApexY = 8.0;
  const mainRightX = Math.min(24, 20.5 - gap * 0.2);
  const footY = 21.2;

  const secStartX = Math.max(14, 17.4 + gap * 0.2);
  const secStartY = 16.4;
  const secApexX = Math.min(26, 22.4 + gap * 0.5);
  const secApexY = 12.2;
  const secRightX = Math.min(29.5, 27.5 + gap * 0.4);

  const baseLeftX = Math.max(2.5, Math.min(12, 3.5 + inset));
  const baseRightX = Math.min(29.5, Math.max(20, 28.5 - inset));
  const baseY = 25.2;

  return {
    strokeWidth: sw,
    mainPeakPath: `M ${mainLeftX} ${footY} L ${mainApexX} ${mainApexY} L ${mainRightX} ${footY}`,
    secondaryPeakPath: `M ${secStartX} ${secStartY} L ${secApexX} ${secApexY} L ${secRightX} ${footY}`,
    baseLinePath: `M ${baseLeftX} ${baseY} H ${baseRightX}`,
  };
}

/**
 * Unico componente Logo per tutto l'hub Basecamp.
 * Varianti:
 * - "peak" (valore iniziale): solo il picco (due cime + linea di base), senza quadrato di contorno
 * - "square": stesso disegno dentro il quadrato con angoli arrotondati
 */
export default function Logo({
  variant = "peak",
  size = 28,
  color = "var(--bc-accent, #2ee6a6)",
  bgColor = "var(--bc-surface-2, #161b22)",
  strokeWidth = DEFAULT_LOGO_STROKE_WIDTH,
  peakGap = 0,
  baseInset = 0,
  alt = "Basecamp",
  className = "",
  ...rest
}) {
  const isSquared = variant === "square" || variant === "mountain_square";
  const geom = getLogoGeometry({ strokeWidth, peakGap, baseInset });

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={alt}
      className={className}
      {...rest}
    >
      <title>{alt}</title>
      {isSquared && (
        <rect
          x="1.5"
          y="1.5"
          width="29"
          height="29"
          rx="7.5"
          fill={bgColor}
          stroke={color}
          strokeWidth="2"
        />
      )}
      <g
        transform={isSquared ? "translate(3.2, 3.2) scale(0.8)" : undefined}
        stroke={color}
        strokeWidth={geom.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={geom.mainPeakPath} />
        <path d={geom.secondaryPeakPath} />
        <path d={geom.baseLinePath} />
      </g>
    </svg>
  );
}