import React from "react";

/**
 * Logo principale Basecamp in SVG inline (nessun asset esterno).
 * Leggibile anche a 16px: poche linee pulite dentro un quadrato con angoli arrotondati.
 */
export function BrandLogo({
  variant = "mountain",
  size = 28,
  className = "",
  accentColor = "var(--bc-accent, #2ee6a6)",
  bgColor = "var(--bc-surface-2, #161b22)",
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="1.5"
        width="29"
        height="29"
        rx="7.5"
        fill={bgColor}
        stroke={accentColor}
        strokeWidth="2"
      />
      {variant === "compass" ? (
        <>
          <circle cx="16" cy="16" r="7.5" stroke={accentColor} strokeWidth="2.1" />
          <path d="M13 19L15 14L20 12L18 17L13 19Z" fill={accentColor} />
        </>
      ) : variant === "tent" ? (
        <>
          <path
            d="M6.5 23.5L16 8.5L25.5 23.5H6.5Z"
            stroke={accentColor}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <path
            d="M13.5 23.5L16 18L18.5 23.5"
            stroke={accentColor}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </>
      ) : variant === "flag" ? (
        <>
          <path d="M11 24.5V7.5" stroke={accentColor} strokeWidth="2.3" strokeLinecap="round" />
          <path
            d="M11 8.5L23 12.5L11 16.5"
            stroke={accentColor}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
        </>
      ) : (
        /* mountain (default): due linee pulite che formano il picco */
        <path
          d="M6.5 22.5L16 9.5L25.5 22.5"
          stroke={accentColor}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/**
 * Icona di sezione minimale in SVG inline (stesso stile pulito del logo principale, 2-3 linee).
 */
export function SectionIcon({
  section,
  variant,
  size = 20,
  className = "",
  color = "currentColor",
}) {
  const v = variant || getDefaultVariant(section);

  const renderPaths = () => {
    switch (v) {
      // SOLDI
      case "wallet":
        return (
          <>
            <rect x="3" y="6" width="18" height="12" rx="2.5" stroke={color} strokeWidth="1.9" />
            <path d="M15 12h6" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          </>
        );
      case "coins":
        return (
          <>
            <circle cx="9.5" cy="12" r="5" stroke={color} strokeWidth="1.9" />
            <path d="M14.5 7.5A5 5 0 1 1 14.5 16.5" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          </>
        );
      case "card":
        return (
          <>
            <rect x="3" y="5.5" width="18" height="13" rx="2.5" stroke={color} strokeWidth="1.9" />
            <path d="M3 10h18" stroke={color} strokeWidth="1.9" />
          </>
        );

      // FERIE
      case "sun":
        return (
          <>
            <circle cx="12" cy="12" r="4.5" stroke={color} strokeWidth="1.9" />
            <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          </>
        );
      case "calendar":
        return (
          <>
            <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" stroke={color} strokeWidth="1.9" />
            <path d="M3.5 10h17M8 3.5v3M16 3.5v3" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          </>
        );
      case "umbrella":
        return (
          <>
            <path d="M4 13a8 8 0 0 1 16 0H4z" stroke={color} strokeWidth="1.9" strokeLinejoin="round" />
            <path d="M12 13v6a2 2 0 0 0 4 0" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          </>
        );

      // IDEE
      case "bulb":
        return (
          <>
            <path d="M9 15a5 5 0 1 1 6 0c-.8.7-1 1.5-1 2.2h-4c0-.7-.2-1.5-1-2.2z" stroke={color} strokeWidth="1.9" strokeLinejoin="round" />
            <path d="M10 20h4" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          </>
        );
      case "spark":
        return (
          <path
            d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"
            stroke={color}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        );
      case "note":
        return (
          <>
            <rect x="5" y="3.5" width="14" height="17" rx="2.5" stroke={color} strokeWidth="1.9" />
            <path d="M8.5 9h7M8.5 13h7M8.5 17h4" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          </>
        );

      // VIAGGI
      case "plane":
        return (
          <path
            d="M3 11.5L21 4l-4.5 16-4.5-5.5L3 11.5zM12 14.5L21 4"
            stroke={color}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case "pin":
        return (
          <>
            <path d="M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10z" stroke={color} strokeWidth="1.9" strokeLinejoin="round" />
            <circle cx="12" cy="11" r="2" stroke={color} strokeWidth="1.9" />
          </>
        );
      case "bag":
        return (
          <>
            <rect x="4" y="7" width="16" height="13" rx="2.5" stroke={color} strokeWidth="1.9" />
            <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" stroke={color} strokeWidth="1.9" />
          </>
        );

      // PALESTRA
      case "barbell":
        return (
          <>
            <path d="M6 12h12" stroke={color} strokeWidth="2.1" strokeLinecap="round" />
            <path d="M6 8v8M3.5 9.5v5M18 8v8M20.5 9.5v5" stroke={color} strokeWidth="2" strokeLinecap="round" />
          </>
        );
      case "bolt":
        return (
          <path
            d="M13 3L5.5 13.5H12L11 21l7.5-10.5H12L13 3z"
            stroke={color}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        );
      case "pulse":
        return (
          <path
            d="M3 12h4l2.5-6 4 12 2.5-6h5"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );

      // IMPOSTAZIONI
      case "gear":
        return (
          <>
            <circle cx="12" cy="12" r="3.5" stroke={color} strokeWidth="1.9" />
            <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          </>
        );
      case "sliders":
        return (
          <>
            <path d="M4 7h16M4 12h16M4 17h16" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="9" cy="7" r="2" fill="var(--bc-surface, #161b22)" stroke={color} strokeWidth="1.8" />
            <circle cx="15" cy="12" r="2" fill="var(--bc-surface, #161b22)" stroke={color} strokeWidth="1.8" />
            <circle cx="10" cy="17" r="2" fill="var(--bc-surface, #161b22)" stroke={color} strokeWidth="1.8" />
          </>
        );
      case "wrench":
        return (
          <path
            d="M14.5 6.5a4 4 0 0 0 5 5L10 21l-4-4 9.5-9.5a4 4 0 0 0-1-1z"
            stroke={color}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );

      default:
        return <circle cx="12" cy="12" r="7" stroke={color} strokeWidth="1.9" />;
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {renderPaths()}
    </svg>
  );
}

function getDefaultVariant(section) {
  switch (section) {
    case "soldi": return "wallet";
    case "ferie": return "sun";
    case "idee": return "bulb";
    case "viaggi": return "plane";
    case "palestra": return "barbell";
    case "impostazioni": return "gear";
    default: return "gear";
  }
}
