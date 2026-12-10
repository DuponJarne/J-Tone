interface BrandLogoProps {
  className?: string;
  frameless?: boolean;
}

export function BrandLogo({
  className = "h-10 w-10",
  frameless = false,
}: BrandLogoProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo.png?v=2"
      alt="J-Tone logo"
      className={
        frameless
          ? `${className} object-contain`
          : `${className} rounded-xl bg-[#0c0d12] object-contain p-1 ring-1 ring-slate-700/80`
      }
    />
  );
}
