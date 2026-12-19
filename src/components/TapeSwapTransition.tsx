"use client";

import { useEffect, useRef } from "react";
import { createTimeline } from "animejs";
import { EjectIcon, TapeGearArt } from "@/components/DeckIcons";
import type { StudioTool } from "@/components/InteractiveHome";

export interface SlotRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const DECK_META: Record<
  Exclude<StudioTool, "home">,
  { code: string; deckLabel: string; accent: string; deep: string }
> = {
  "song-to-amp": {
    code: "JT-01",
    deckLabel: "TONE MATCH IN DECK",
    accent: "#ef4444",
    deep: "#4b1818",
  },
  tuner: {
    code: "JT-02",
    deckLabel: "TUNER 440 IN DECK",
    accent: "#34d399",
    deep: "#0b3b2c",
  },
  "chord-recognizer": {
    code: "JT-03",
    deckLabel: "CHORD FINDER IN DECK",
    accent: "#38bdf8",
    deep: "#0c2c4a",
  },
  fretboard: {
    code: "JT-04",
    deckLabel: "FRETBOARD IN DECK",
    accent: "#fbbf24",
    deep: "#452809",
  },
  jam: {
    code: "JT-05",
    deckLabel: "BACKING IN DECK",
    accent: "#f4f1ec",
    deep: "#575047",
  },
  looper: {
    code: "JT-06",
    deckLabel: "LOOPER IN DECK",
    accent: "#c084fc",
    deep: "#3b0764",
  },
};

function FullWidthVintageCassette({
  tool,
}: {
  tool: Exclude<StudioTool, "home">;
}) {
  const meta = DECK_META[tool];
  return (
    <div className="jt-flying-cassette relative flex w-full items-center justify-between gap-4 overflow-hidden rounded-md border border-[#f5f1ea]/20 bg-[#12100f] px-3 py-2">
      {/* Matte vintage cassette top-edge color stripe */}
      <span
        aria-hidden="true"
        className="absolute top-0 right-0 left-0 h-[2px]"
        style={{ backgroundColor: meta.accent }}
      />

      <div className="flex min-w-0 items-center gap-3">
        <span className="text-[#f5f1ea]">
          <TapeGearArt id={tool} size="xs" />
        </span>

        {/* Left reel */}
        <div className="jt-flight-reel jt-reel-ring relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#f5f1ea]/50 bg-[#080707] will-change-transform">
          {[0, 60, 120].map((deg) => (
            <span
              key={`l-${deg}`}
              className="jt-reel-spoke absolute h-[18px] w-[1.8px] bg-[#f5f1ea]/45"
              style={{ transform: `rotate(${deg}deg)` }}
            />
          ))}
          <span className="jt-reel-hub z-10 h-2 w-2 rounded-full border border-[#f5f1ea]/60 bg-[#181615]" />
        </div>

        {/* Matte vintage magnetic tape in that cassette's exact color */}
        <div
          className="h-[3px] w-20 shrink-0 rounded-full sm:w-28"
          style={{
            background: `linear-gradient(90deg, ${meta.deep}, ${meta.accent}, ${meta.deep})`,
          }}
        />

        {/* Right reel */}
        <div className="jt-flight-reel jt-reel-ring relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#f5f1ea]/50 bg-[#080707] will-change-transform">
          {[0, 60, 120].map((deg) => (
            <span
              key={`r-${deg}`}
              className="jt-reel-spoke absolute h-[18px] w-[1.8px] bg-[#f5f1ea]/45"
              style={{ transform: `rotate(${deg}deg)` }}
            />
          ))}
          <span className="jt-reel-hub z-10 h-2 w-2 rounded-full border border-[#f5f1ea]/60 bg-[#181615]" />
        </div>

        <span className="truncate font-mono text-[11px] font-semibold tracking-[0.14em] text-[#f5f1ea] uppercase">
          {meta.code} · {meta.deckLabel}
        </span>
      </div>

      <span className="hidden shrink-0 items-center gap-1.5 rounded-md border border-[#f5f1ea]/14 px-3 py-1.5 font-mono text-[10.5px] font-bold tracking-[0.12em] text-[#f5f1ea] uppercase sm:inline-flex">
        <span style={{ color: meta.accent }}>
          <EjectIcon className="h-2.5 w-2.5" />
        </span>
        <span>Eject to Rack</span>
      </span>
    </div>
  );
}

interface TapeSwapTransitionProps {
  fromTool: Exclude<StudioTool, "home">;
  toTool: Exclude<StudioTool, "home">;
  fromNavRect: SlotRect | null;
  toNavRect: SlotRect | null;
  onComplete: () => void;
}

/**
 * Full-width matte vintage cassette-strip swap:
 * - Zero neon glow, zero blur, zero screen freeze.
 * - Old full-width cassette strip lifts out of the deck bay and folds back up into its navbar link.
 * - New full-width cassette strip unfolds straight out of the clicked navbar link and physically
 *   inserts down into the full-width deck bay with a mechanical lock-in click.
 */
export function TapeSwapTransition({
  fromTool,
  toTool,
  onComplete,
}: TapeSwapTransitionProps) {
  const bayRef = useRef<HTMLDivElement>(null);
  const oldStripRef = useRef<HTMLDivElement>(null);
  const newStripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bay = bayRef.current;
    const oldEl = oldStripRef.current;
    const newEl = newStripRef.current;
    if (!bay || !oldEl || !newEl) {
      onComplete();
      return;
    }

    const targetEl = document.getElementById("jt-deck-strip-slot");
    const targetRect = targetEl?.getBoundingClientRect();

    if (!targetRect || targetRect.width === 0) {
      onComplete();
      return;
    }

    // Start the clipping window right underneath the sticky navbar (64px) so the new cassette
    // visibly slides all the way down from under the navbar and lands pixel-exact on #jt-deck-strip-slot
    const navbarBottom = 64;
    const finalTop = targetRect.top - 9;
    const contentHeight = targetRect.height - 16;
    const cassetteHeight = contentHeight + 18;
    const bayTop = Math.min(navbarBottom, finalTop);
    const restingOffsetY = finalTop - bayTop;
    const bayHeight = restingOffsetY + cassetteHeight + 6;

    bay.style.left = `${targetRect.left - 13}px`;
    bay.style.top = `${bayTop}px`;
    bay.style.width = `${targetRect.width + 26}px`;
    bay.style.height = `${bayHeight}px`;

    // Keep old cassette pinned at exact resting spot underneath
    oldEl.style.top = `${restingOffsetY}px`;
    newEl.style.top = `${restingOffsetY}px`;

    // Start the new cassette just hidden above the navbar bottom edge so it travels down from high up
    const startDeltaY = -(restingOffsetY + cassetteHeight + 6);

    const newReels = newEl.querySelectorAll<HTMLElement>(".jt-flight-reel");
    const tl = createTimeline({ defaults: { ease: "outExpo" } });

    // New cassette emerges from under the navbar and glides down onto the old cassette
    tl.add(
      newEl,
      {
        translateY: [startDeltaY, 0],
        duration: 420,
        ease: "outExpo",
      },
      0
    );

    // Crisp 3px mechanical lock-in click when it lands
    tl.add(
      newEl,
      {
        translateY: [0, 3, 0],
        duration: 150,
        ease: "outQuad",
      },
      410
    );

    // Reels spin up as the new cassette travels down & seats
    if (newReels.length > 0) {
      tl.add(
        newReels,
        {
          rotate: [0, 300],
          duration: 480,
          ease: "outCubic",
        },
        20
      );
    }

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, 580);

    return () => {
      tl.pause();
      window.clearTimeout(doneTimer);
    };
  }, [fromTool, toTool, onComplete]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {/* Clipped physical deck bay window — cassettes slide cleanly in/out through the top slot edge */}
      <div ref={bayRef} className="fixed overflow-hidden">
        {/* Outgoing full-width cassette sliding out upward */}
        <div
          ref={oldStripRef}
          className="absolute inset-x-0 top-0 will-change-transform"
        >
          <FullWidthVintageCassette tool={fromTool} />
        </div>

        {/* Incoming full-width cassette feeding solidly downward from the slot edge */}
        <div
          ref={newStripRef}
          style={{ transform: "translateY(-120%)" }}
          className="absolute inset-x-0 top-0 will-change-transform"
        >
          <FullWidthVintageCassette tool={toTool} />
        </div>
      </div>
    </div>
  );
}
