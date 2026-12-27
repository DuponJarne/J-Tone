interface BrandLogoProps {
  className?: string;
  frameless?: boolean;
}

export function BrandLogo({
  className = "h-10 w-10",
  frameless = false,
}: BrandLogoProps) {
  const baseClass = frameless
    ? `${className} object-contain`
    : `${className} rounded-xl bg-[#0c0d12] object-contain p-1 ring-1 ring-slate-700/80`;

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png?v=2"
        alt="J-Tone logo"
        className={`jt-logo-dark ${baseClass}`}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo-light.png?v=1"
        alt="J-Tone logo"
        className={`jt-logo-light ${baseClass}`}
      />
    </>
  );
}

/** De "o" van Tone: een CD in de kleur van de letters, met een rode kern. */
export function DiscO() {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="mr-[0.025em] ml-[-0.035em] inline-block h-[0.61em] w-[0.61em] overflow-visible align-[-0.035em]"
    >
      <circle cx="50" cy="50" r="37" fill="none" stroke="currentColor" strokeWidth="26" />
      <circle cx="50" cy="50" r="18" fill="none" stroke="#e5281c" strokeWidth="14" />
    </svg>
  );
}
