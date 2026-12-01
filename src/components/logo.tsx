/**
 * The ClearPath Financial mark: a dollar sign whose vertical stroke ends in a
 * small upward arrow. `tone` picks the colors for a light or a green
 * background. The same drawing is in src/app/icon.svg for the browser tab.
 */
export function LogoMark({
  tone = "onLight",
  className = "size-7",
}: {
  tone?: "onLight" | "onBrand";
  className?: string;
}) {
  const square = tone === "onLight" ? "var(--color-brand-700)" : "#ffffff";
  const ink = tone === "onLight" ? "#ffffff" : "var(--color-brand-700)";
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" fill={square} />
      <g
        fill="none"
        stroke={ink}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* The S */}
        <path d="M20 14c0-1.7-1.7-2.6-4-2.6-2.5 0-4 1.2-4 2.9 0 1.9 1.7 2.6 4 3.3 2.5.7 4.2 1.5 4.2 3.5 0 1.8-1.7 2.9-4.2 2.9-2.4 0-4.2-1-4.2-2.7" />
        {/* The vertical stroke, and the arrowhead at its top */}
        <path d="M16 26.6V4.9" />
        <path d="M13.6 7.3 16 4.9l2.4 2.4" />
      </g>
    </svg>
  );
}

/**
 * The mark with the company name beside it. `compactOnMobile` drops the name
 * on phone-width screens, where the header needs the room for its links.
 */
export function Logo({
  tone = "onLight",
  compactOnMobile = false,
}: {
  tone?: "onLight" | "onBrand";
  compactOnMobile?: boolean;
}) {
  return (
    <span className="flex items-center gap-2">
      <LogoMark tone={tone} />
      <span
        className={`text-[15px] leading-none font-semibold tracking-tight ${
          tone === "onLight" ? "text-brand-900" : "text-white"
        } ${compactOnMobile ? "hidden sm:inline" : ""}`}
      >
        ClearPath
        <span
          className={`ml-1 font-normal ${
            tone === "onLight" ? "text-brand-700" : "text-brand-200"
          }`}
        >
          Financial
        </span>
      </span>
    </span>
  );
}
