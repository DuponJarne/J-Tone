"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Heart,
  Loader2,
  Music,
  Save,
  Send,
} from "lucide-react";
import { AmpKnob } from "@/components/AmpKnob";
import { AmpKnobs, ToneSettings } from "@/types/tone";

interface CheatSheetProps {
  tone: ToneSettings;
  knobs: AmpKnobs;
  notes: string;
  isFavorited: boolean;
  isRefining: boolean;
  onKnobChange: (key: keyof AmpKnobs, value: number) => void;
  onNotesChange: (notes: string) => void;
  onSave: () => void;
  onToggleFavorite: () => void;
  onRefineWithAi: (feedback: string) => Promise<void>;
}

function StratPickupDiagram({
  position,
  isHss,
}: {
  position: number;
  isHss: boolean;
}) {
  const neckActive = position === 4 || position === 5;
  const middleActive = position === 2 || position === 3 || position === 4;
  const bridgeActive = position === 1 || position === 2;

  const activeFill = "rgba(220, 38, 38, 0.22)";
  const activeStroke = "#ef4444";
  const idleFill = "rgba(255, 255, 255, 0.03)";
  const idleStroke = "rgba(255, 255, 255, 0.16)";
  const activePole = "#fca5a5";
  const idlePole = "rgba(255, 255, 255, 0.28)";

  // 5-way switch blade position (1 = right/bridge, 5 = left/neck)
  const switchIndex = Math.max(1, Math.min(5, position));
  // Slot runs horizontally from x=394 (Pos 5 Neck) to x=482 (Pos 1 Bridge)
  const tipX = 482 - (switchIndex - 1) * 22;

  const stringYs = [22, 34, 46, 58, 70, 82];

  return (
    <div className="w-full">
      <svg
        viewBox="0 0 520 108"
        className="h-auto w-full select-none"
        role="img"
        aria-label={`Stratocaster pickup position ${position}`}
      >
        {/* 6 Guitar Strings */}
        {stringYs.map((y, i) => (
          <line
            key={y}
            x1="12"
            y1={y}
            x2="352"
            y2={y}
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={0.8 + i * 0.16}
          />
        ))}

        {/* NECK PICKUP (Pos 5 / 4) */}
        <g>
          <rect
            x="48"
            y="12"
            width="28"
            height="80"
            rx="14"
            fill={neckActive ? activeFill : idleFill}
            stroke={neckActive ? activeStroke : idleStroke}
            strokeWidth={neckActive ? "1.8" : "1.2"}
          />
          {stringYs.map((y) => (
            <circle
              key={`n-${y}`}
              cx="62"
              cy={y}
              r="2.4"
              fill={neckActive ? activePole : idlePole}
            />
          ))}
          <text
            x="62"
            y="105"
            textAnchor="middle"
            fill={neckActive ? "#f87171" : "rgba(255,255,255,0.38)"}
            fontSize="9"
            fontFamily="monospace"
            fontWeight="600"
          >
            NECK
          </text>
        </g>

        {/* MIDDLE PICKUP (Pos 4 / 3 / 2) */}
        <g>
          <rect
            x="162"
            y="12"
            width="28"
            height="80"
            rx="14"
            fill={middleActive ? activeFill : idleFill}
            stroke={middleActive ? activeStroke : idleStroke}
            strokeWidth={middleActive ? "1.8" : "1.2"}
          />
          {stringYs.map((y) => (
            <circle
              key={`m-${y}`}
              cx="176"
              cy={y}
              r="2.4"
              fill={middleActive ? activePole : idlePole}
            />
          ))}
          <text
            x="176"
            y="105"
            textAnchor="middle"
            fill={middleActive ? "#f87171" : "rgba(255,255,255,0.38)"}
            fontSize="9"
            fontFamily="monospace"
            fontWeight="600"
          >
            MIDDLE
          </text>
        </g>

        {/* BRIDGE PICKUP (Pos 2 / 1) — Humbucker if HSS, slanted Single-Coil if SSS */}
        {isHss ? (
          <g>
            <rect
              x="268"
              y="12"
              width="48"
              height="80"
              rx="8"
              fill={bridgeActive ? activeFill : idleFill}
              stroke={bridgeActive ? activeStroke : idleStroke}
              strokeWidth={bridgeActive ? "1.8" : "1.2"}
            />
            <line
              x1="292"
              y1="14"
              x2="292"
              y2="90"
              stroke={bridgeActive ? "rgba(239,68,68,0.45)" : "rgba(255,255,255,0.12)"}
              strokeWidth="1"
            />
            {stringYs.map((y) => (
              <g key={`hb-${y}`}>
                <circle
                  cx="280"
                  cy={y}
                  r="2.2"
                  fill={bridgeActive ? activePole : idlePole}
                />
                <circle
                  cx="304"
                  cy={y}
                  r="2.2"
                  fill={bridgeActive ? activePole : idlePole}
                />
              </g>
            ))}
            <text
              x="292"
              y="105"
              textAnchor="middle"
              fill={bridgeActive ? "#f87171" : "rgba(255,255,255,0.38)"}
              fontSize="9"
              fontFamily="monospace"
              fontWeight="600"
            >
              BRIDGE (HB)
            </text>
          </g>
        ) : (
          <g>
            <g transform="rotate(-10 290 52)">
              <rect
                x="276"
                y="12"
                width="28"
                height="80"
                rx="14"
                fill={bridgeActive ? activeFill : idleFill}
                stroke={bridgeActive ? activeStroke : idleStroke}
                strokeWidth={bridgeActive ? "1.8" : "1.2"}
              />
              {stringYs.map((y) => (
                <circle
                  key={`b-${y}`}
                  cx="290"
                  cy={y}
                  r="2.4"
                  fill={bridgeActive ? activePole : idlePole}
                />
              ))}
            </g>
            <text
              x="290"
              y="105"
              textAnchor="middle"
              fill={bridgeActive ? "#f87171" : "rgba(255,255,255,0.38)"}
              fontSize="9"
              fontFamily="monospace"
              fontWeight="600"
            >
              BRIDGE
            </text>
          </g>
        )}

        {/* Divider */}
        <line
          x1="366"
          y1="16"
          x2="366"
          y2="92"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1"
        />

        {/* 5-WAY BLADE SWITCH */}
        <g>
          <text
            x="438"
            y="24"
            textAnchor="middle"
            fill="rgba(255,255,255,0.45)"
            fontSize="9"
            fontFamily="monospace"
            fontWeight="600"
          >
            5-WAY SWITCH
          </text>

          {/* Switch slot track */}
          <rect
            x="388"
            y="49"
            width="100"
            height="6"
            rx="3"
            fill="rgba(255,255,255,0.08)"
          />

          {/* 5 Detent ticks (5 on left -> 1 on right, matching Neck -> Bridge) */}
          {[5, 4, 3, 2, 1].map((pos, idx) => {
            const x = 394 + idx * 22;
            const isSel = pos === switchIndex;
            return (
              <g key={`sw-${pos}`}>
                <line
                  x1={x}
                  y1="62"
                  x2={x}
                  y2="68"
                  stroke={isSel ? "#ef4444" : "rgba(255,255,255,0.22)"}
                  strokeWidth={isSel ? "2" : "1"}
                />
                <text
                  x={x}
                  y="81"
                  textAnchor="middle"
                  fill={isSel ? "#ffffff" : "rgba(255,255,255,0.38)"}
                  fontSize="10"
                  fontFamily="monospace"
                  fontWeight={isSel ? "700" : "500"}
                >
                  {pos}
                </text>
              </g>
            );
          })}

          {/* Physical white Strat switch tip at active detent */}
          <rect
            x={tipX - 6}
            y="38"
            width="12"
            height="20"
            rx="4"
            fill="#f8fafc"
            stroke="#dc2626"
            strokeWidth="1.6"
          />

          <text
            x="438"
            y="105"
            textAnchor="middle"
            fill="#f87171"
            fontSize="9"
            fontFamily="monospace"
            fontWeight="700"
          >
            POS {switchIndex}
          </text>
        </g>
      </svg>
    </div>
  );
}

export function CheatSheet({
  tone,
  knobs,
  notes,
  isFavorited,
  isRefining,
  onKnobChange,
  onNotesChange,
  onSave,
  onToggleFavorite,
  onRefineWithAi,
}: CheatSheetProps) {
  const [justSaved, setJustSaved] = useState(false);
  const [feedback, setFeedback] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const chars = el.querySelectorAll(".jt-amp-char");
    const sections = el.querySelectorAll(".jt-sheet-reveal");

    const charAnim = chars.length
      ? animate(chars, {
          translateY: ["105%", "0%"],
          opacity: [0, 1],
          delay: stagger(18),
          duration: 420,
          ease: "outExpo",
        })
      : null;

    const secAnim = sections.length
      ? animate(sections, {
          translateY: [14, 0],
          opacity: [0, 1],
          delay: stagger(55, { start: 80 }),
          duration: 420,
          ease: "outExpo",
        })
      : null;

    return () => {
      charAnim?.pause();
      secAnim?.pause();
    };
  }, [tone.amp_model, tone.song, tone.artist]);

  const handleSaveClick = () => {
    onSave();
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2200);
  };

  const handleRefineSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!feedback.trim() || isRefining) return;
    const text = feedback.trim();
    await onRefineWithAi(text);
    setFeedback("");
  };

  const effectSlots = [
    { slot: "Stomp", data: tone.effects.stomp },
    { slot: "Mod", data: tone.effects.mod },
    { slot: "Delay", data: tone.effects.delay },
    { slot: "Reverb", data: tone.effects.reverb },
  ];

  return (
    <div ref={containerRef} className="divide-y divide-white/[0.08]">
      {tone.warning && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>{tone.warning}</span>
        </div>
      )}

      {/* 1. Amp Model Hero Strip */}
      <section className="flex flex-col gap-4 pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-400">
            Fender Mustang LT25 · Recommended Amp Model
          </p>
          <h2
            aria-label={tone.amp_model}
            className="mt-1 flex flex-wrap overflow-hidden text-3xl font-bold tracking-tight text-white sm:text-4xl"
          >
            {tone.amp_model.split("").map((ch, idx) => (
              <span
                key={`${tone.amp_model}-${idx}`}
                aria-hidden="true"
                className="jt-amp-char inline-block will-change-transform"
              >
                {ch === " " ? "\u00A0" : ch}
              </span>
            ))}
          </h2>
          <p className="jt-sheet-reveal mt-1.5 text-sm text-slate-400">
            <span className="font-medium text-slate-200">{tone.song}</span> —{" "}
            {tone.artist}
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={
            isFavorited ? "Remove from favorites" : "Add to favorites"
          }
          className={`inline-flex cursor-pointer items-center gap-2 self-start rounded-lg border px-3.5 py-2 text-xs font-semibold transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.97] sm:self-auto ${
            isFavorited
              ? "border-red-600/60 bg-red-800/20 text-red-200 hover:bg-red-800/30"
              : "border-white/[0.1] bg-white/[0.02] text-slate-300 hover:border-white/[0.2] hover:text-white"
          }`}
        >
          <Heart
            className={`h-3.5 w-3.5 ${isFavorited ? "fill-red-500 text-red-500" : ""}`}
          />
          <span>{isFavorited ? "Favorited" : "Favorite"}</span>
        </button>
      </section>

      {/* 2. Physical Knobs */}
      <section className="jt-sheet-reveal py-8">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">
            Amp Knobs
          </h3>
          <span className="text-xs text-slate-500">
            Drag sliders to fine-tune before saving
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <AmpKnob
            label="Gain"
            value={knobs.gain}
            onChange={(v) => onKnobChange("gain", v)}
          />
          <AmpKnob
            label="Volume"
            value={knobs.volume}
            onChange={(v) => onKnobChange("volume", v)}
          />
          <AmpKnob
            label="Treble"
            value={knobs.treble}
            onChange={(v) => onKnobChange("treble", v)}
          />
          <AmpKnob
            label="Middle"
            value={knobs.middle}
            onChange={(v) => onKnobChange("middle", v)}
          />
          <div className="col-span-2 sm:col-span-1">
            <AmpKnob
              label="Bass"
              value={knobs.bass}
              onChange={(v) => onKnobChange("bass", v)}
            />
          </div>
        </div>
      </section>

      {/* 3. Stratocaster Setup */}
      <section className="jt-sheet-reveal py-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">
            Squier Stratocaster Setup
          </h3>
          <span className="font-mono text-xs text-slate-400">
            {tone.is_hss ? "HSS · Bridge Humbucker" : "SSS · Single-Coils"}
          </span>
        </div>

        <div className="grid grid-cols-1 items-center gap-6 rounded-xl border border-white/[0.07] bg-white/[0.02] p-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <StratPickupDiagram
              position={tone.strat_setup.pickup_position}
              isHss={tone.is_hss}
            />
          </div>

          <div className="space-y-4 border-t border-white/[0.08] pt-4 text-sm lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            <div>
              <span className="block text-xs text-slate-500">
                Pickup position
              </span>
              <span className="mt-1 block text-base font-semibold text-white">
                {tone.strat_setup.pickup_label}
              </span>
            </div>
            <div>
              <span className="block text-xs text-slate-500">Guitar knobs</span>
              <span className="mt-1 block text-sm leading-relaxed text-slate-300">
                {tone.strat_setup.guitar_knobs}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Effects Chain */}
      <section className="jt-sheet-reveal py-8">
        <h3 className="mb-4 text-sm font-semibold text-white">
          Effects Chain (LT25 Slots)
        </h3>
        <div className="grid grid-cols-1 divide-y divide-white/[0.06] border-y border-white/[0.06] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {effectSlots.map(({ slot, data }) => {
            const isOff = ["geen", "none", "off", "-", ""].includes(
              data.effect.trim().toLowerCase()
            );
            return (
              <div
                key={slot}
                className={`py-4 sm:px-4 first:sm:pl-0 last:sm:pr-0 ${
                  isOff ? "opacity-45" : ""
                }`}
              >
                <div className="font-mono text-[11px] font-semibold tracking-wider text-red-400 uppercase">
                  {slot}
                </div>
                <div className="mt-1 text-base font-semibold text-white">
                  {data.effect}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {data.settings}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Tone Breakdown */}
      <section className="jt-sheet-reveal py-8">
        <h3 className="mb-2 text-sm font-semibold text-white">
          Why these settings
        </h3>
        <p className="max-w-[70ch] text-sm leading-relaxed text-slate-300">
          {tone.explanation}
        </p>
      </section>

      {/* 6. Refine + Save + Tabs */}
      <section className="space-y-6 pt-8">
        {/* Refine Tone */}
        <div>
          <label
            htmlFor="refine-feedback-input"
            className="mb-2 block text-xs font-medium text-slate-400"
          >
            Refine tone with AI
          </label>
          <form
            onSubmit={handleRefineSubmit}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <input
              id="refine-feedback-input"
              type="text"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              disabled={isRefining}
              placeholder="e.g. Too bright on my speaker, make it warmer / Give me the solo tone..."
              className="flex-1 rounded-lg border border-white/[0.09] bg-white/[0.03] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 transition-[border-color] duration-150 focus:border-red-500/70 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isRefining || !feedback.trim()}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-white transition-[transform,background-color,border-color] duration-150 hover:border-red-500/50 hover:bg-red-800/20 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isRefining ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Refining...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>Refine</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Save Preset */}
        <div>
          <label
            htmlFor="preset-note"
            className="mb-2 block text-xs font-medium text-slate-400"
          >
            Personal note (optional)
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              id="preset-note"
              type="text"
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="e.g. Master at 3.0 at home, capo on fret 2..."
              className="flex-1 rounded-lg border border-white/[0.09] bg-white/[0.03] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 transition-[border-color] duration-150 focus:border-red-500/70 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSaveClick}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-red-800 px-5 py-2.5 text-sm font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-red-700 active:scale-[0.98]"
            >
              {justSaved ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  <span>Save Preset</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Direct Tab Links */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <a
            href={`https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(
              `${tone.artist} ${tone.song}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.09] bg-white/[0.02] px-4 py-2 text-xs font-semibold text-slate-300 transition-[border-color,color] duration-150 hover:border-white/[0.2] hover:text-white"
          >
            <Music className="h-3.5 w-3.5 text-red-400" />
            <span>Ultimate Guitar Tabs</span>
            <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
          </a>

          <a
            href={`https://www.songsterr.com/?pattern=${encodeURIComponent(
              `${tone.artist} ${tone.song}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.09] bg-white/[0.02] px-4 py-2 text-xs font-semibold text-slate-300 transition-[border-color,color] duration-150 hover:border-white/[0.2] hover:text-white"
          >
            <Music className="h-3.5 w-3.5 text-red-400" />
            <span>Songsterr Tabs</span>
            <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
          </a>
        </div>
      </section>
    </div>
  );
}
