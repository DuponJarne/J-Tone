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
