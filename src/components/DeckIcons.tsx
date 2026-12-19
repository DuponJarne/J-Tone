import type { ReactNode } from "react";
import type { StudioTool } from "@/components/InteractiveHome";

export function EjectIcon({ className = "h-3 w-3" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M8 2.5L2.5 9.5h11L8 2.5zM2.5 11.5h11v2h-11v2z" />
    </svg>
  );
}

export function TapeGearArt({
  id,
  size = "md",
}: {
  id: Exclude<StudioTool, "home">;
  size?: "xs" | "sm" | "md";
}) {
  const boxClass =
    size === "xs"
      ? "h-7 w-7 rounded-md"
      : size === "sm"
        ? "h-8 w-8 rounded-md"
        : "h-10 w-10 rounded-md";

  const iconClass = size === "xs" ? "h-4 w-4" : "h-5 w-5";

  let svg: ReactNode;
  switch (id) {
    case "song-to-amp":
      svg = (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={iconClass}>
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <circle cx="7" cy="9" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="12" cy="9" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="17" cy="9" r="1.4" fill="currentColor" stroke="none" />
          <line x1="5" y1="15" x2="19" y2="15" strokeDasharray="2 2" />
        </svg>
      );
      break;
    case "tuner":
      svg = (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={iconClass}>
          <path d="M4 16a8 8 0 0 1 16 0" />
          <line x1="12" y1="16" x2="16" y2="9" strokeLinecap="round" />
          <circle cx="12" cy="16" r="1.6" fill="currentColor" stroke="none" />
        </svg>
      );
      break;
    case "chord-recognizer":
      svg = (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={iconClass}>
          <path d="M4 17V9M8 17V5M12 17V11M16 17V7M20 17V13" strokeLinecap="round" />
        </svg>
      );
      break;
    case "fretboard":
      svg = (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className={iconClass}>
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
          <line x1="8" y1="4" x2="8" y2="20" />
          <line x1="16" y1="4" x2="16" y2="20" />
          <circle cx="12" cy="12" r="2.2" fill="#f59e0b" stroke="none" />
        </svg>
      );
      break;
    case "jam":
      svg = (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={iconClass}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="3" fill="#dc2626" stroke="none" />
        </svg>
      );
      break;
    case "looper":
      svg = (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={iconClass}>
          <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
          <circle cx="8" cy="12" r="2.3" />
          <circle cx="16" cy="12" r="2.3" />
          <line x1="10.3" y1="12" x2="13.7" y2="12" strokeLinecap="round" />
        </svg>
      );
      break;
  }

  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center border border-current/25 bg-black/25 ${boxClass}`}
    >
      {svg}
    </span>
  );
}
