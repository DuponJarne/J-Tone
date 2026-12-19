"use client";

import { ReactNode, useEffect, useRef } from "react";
import { animate, createTimeline } from "animejs";
import { EjectIcon, TapeGearArt } from "@/components/DeckIcons";
import { KineticHeading } from "@/components/KineticHeading";
import type { StudioTool } from "@/components/InteractiveHome";

interface DeckTapeMeta {
  code: string;
  deckLabel: string;
  sideTag: string;
}

const DECK_TAPES: Record<Exclude<StudioTool, "home">, DeckTapeMeta> = {
  "song-to-amp": {
    code: "JT-01",
    deckLabel: "TONE MATCH IN DECK",
    sideTag: "SIDE A · MUSTANG LT25",
  },
  tuner: {
    code: "JT-02",
    deckLabel: "TUNER 440 IN DECK",
    sideTag: "SIDE A · CHROMATIC PITCH",
  },
  "chord-recognizer": {
    code: "JT-03",
    deckLabel: "CHORD FINDER IN DECK",
    sideTag: "SIDE A · 8192-PT FFT",
  },
  fretboard: {
    code: "JT-04",
    deckLabel: "FRETBOARD IN DECK",
    sideTag: "SIDE A · 15-FRET NECK",
  },
  jam: {
    code: "JT-05",
    deckLabel: "BACKING IN DECK",
    sideTag: "SIDE A · STUDIO BACKING",
  },
  looper: {
    code: "JT-06",
    deckLabel: "LOOPER IN DECK",
    sideTag: "SIDE A · 4-TRACK TAPE",
  },
};

function SpinningReel() {
  return (
    <div className="jt-deck-reel-burst relative shrink-0 will-change-transform">
      <div className="jt-reel-ring animate-reel-spin relative flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#f5f1ea]/50 bg-[#080707]">
        {[0, 60, 120].map((deg) => (
          <span
            key={deg}
            className="jt-reel-spoke absolute h-[18px] w-[1.8px] bg-[#f5f1ea]/45"
            style={{ transform: `rotate(${deg}deg)` }}
          />
        ))}
        <span className="jt-reel-hub z-10 h-2 w-2 rounded-full border border-[#f5f1ea]/60 bg-[#181615]" />
      </div>
    </div>
  );
}

interface StudioDeckHeaderProps {
  tool: Exclude<StudioTool, "home">;
  title: string;
  subtitle: string;
  onEject: () => void;
  isSwapping?: boolean;
  rightSlot?: ReactNode;
}

export function StudioDeckHeader({
  tool,
  title,
  subtitle,
  onEject,
  isSwapping = false,
  rightSlot,
}: StudioDeckHeaderProps) {
  const tape = DECK_TAPES[tool];
  const headerRef = useRef<HTMLElement>(null);

  // Tactile reel-burst + LED pulse when the new full-width cassette strip lands
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const reels = el.querySelectorAll<HTMLElement>(".jt-deck-reel-burst");
    const led = el.querySelector<HTMLElement>(".jt-deck-lock-led");

    const tl = createTimeline({ defaults: { ease: "outExpo" } });

    if (reels.length) {
      tl.add(
        reels,
        {
          rotate: [-180, 0],
          duration: 380,
          ease: "outCubic",
        },
        320
      );
    }

    if (led) {
      animate(led, {
        scale: [1.7, 1],
        opacity: [0.3, 1],
        duration: 300,
        delay: 300,
        ease: "outExpo",
      });
    }

    return () => {
      tl.pause();
    };
  }, [tool]);

  return (
    <header ref={headerRef} className="mb-6">
      {/* Open full-width spinning-reels cassette strip (FLIP handoff target) */}
      <div
        id="jt-deck-strip-slot"
        className={`flex flex-wrap items-center justify-between gap-4 border-b border-[#f5f1ea]/[0.09] pb-3.5 transition-opacity duration-75 ${
          isSwapping ? "opacity-0" : "opacity-100"
        }`}
      >
        <div className="flex items-center gap-3">
          <span className="text-[#f5f1ea]">
            <TapeGearArt id={tool} size="xs" />
          </span>
          <SpinningReel />
          <div
            aria-hidden="true"
            className="h-[3px] w-20 rounded-full sm:w-28"
            style={{
              background:
                "linear-gradient(90deg, var(--accent-deep), var(--accent-bright), var(--accent-deep))",
            }}
          />
          <SpinningReel />
          <span className="font-mono text-[11px] tracking-[0.14em] text-[#989087] uppercase">
            {tape.code} · {tape.deckLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={onEject}
          title="Eject tape and return to Tape Rack"
          className="jt-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#f5f1ea]/14 bg-transparent px-3 py-1.5 font-mono text-[10.5px] font-bold tracking-[0.12em] text-[#f5f1ea] uppercase hover:border-[#f5f1ea]/35 hover:text-white"
        >
          <span style={{ color: "var(--accent-bright)" }}>
            <EjectIcon className="h-2.5 w-2.5" />
          </span>
          <span>Eject to Rack</span>
        </button>
      </div>

      {/* Open condensed hero title + existing rightSlot (Tone Generator | Saved Presets) */}
      <div className="flex flex-col gap-4 border-b border-[#f5f1ea]/[0.09] py-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div
            className="inline-flex items-center gap-2 font-mono text-[10px] font-bold tracking-[0.16em] uppercase"
            style={{ color: "var(--accent-bright)" }}
          >
            <span
              className="jt-deck-lock-led h-[7px] w-[7px] rounded-full will-change-transform"
              style={{ backgroundColor: "var(--accent-bright)" }}
            />
            <span>{tape.sideTag}</span>
          </div>
          <KineticHeading
            text={title}
            className="font-condensed mt-1 text-4xl leading-[0.9] font-black tracking-[-0.015em] text-[#f5f1ea] uppercase sm:text-5xl"
          />
          <p className="mt-1.5 max-w-[56ch] text-xs text-[#989087] sm:text-sm">
            {subtitle}
          </p>
        </div>

        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
    </header>
  );
}
