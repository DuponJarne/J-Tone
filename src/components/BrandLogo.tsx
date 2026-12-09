interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = "h-10 w-10" }: BrandLogoProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo.jpg?v=red2"
      alt="J-Tone logo"
      className={`${className} rounded-xl object-cover ring-1 ring-slate-700/80`}
    />
  );
}
