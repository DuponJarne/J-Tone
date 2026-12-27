"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Drum,
  ExternalLink,
  Heart,
  Loader2,
  Music,
  Save,
  Send,
} from "lucide-react";
import { AmpKnob } from "@/components/AmpKnob";
import { Lt25AmpConnect } from "@/components/Lt25AmpConnect";
import { AmpKnobs, ToneSettings } from "@/types/tone";

interface CheatSheetProps {
  tone: ToneSettings;
  knobs: AmpKnobs;
  notes: string;
  isFavorited: boolean;
  isRefining: boolean;
  onKnobChange: (key: keyof AmpKnobs, value: number) => void;
  onNotesChange: (notes: string) => void;
  /** Geeft terug of het gelukt is. */
  onSave: () => Promise<boolean>;
  onToggleFavorite: () => void;
  onRefineWithAi: (feedback: string) => Promise<void>;
  /** Naar Backing, met de akkoorden van dit nummer */
  onJam: () => void;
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

  const activeFill = "rgba(217, 45, 32, 0.2)";
  const activeStroke = "#dc2626";
  const idleFill = "var(--svg-idle-fill)";
  const idleStroke = "var(--svg-idle-stroke)";
  const activePole = "#ef4444";
  const idlePole = "var(--svg-idle-pole)";

  const switchIndex = Math.max(1, Math.min(5, position));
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
        {stringYs.map((y, i) => (
          <line
            key={y}
            x1="12"
            y1={y}
            x2="352"
            y2={y}
            stroke="var(--svg-string)"
            strokeWidth={0.8 + i * 0.16}
          />
        ))}

        {/* NECK PICKUP */}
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
            fill={neckActive ? "#dc2626" : "var(--ink-dim)"}
            fontSize="9"
            fontFamily="var(--tabular-nums)"
            fontWeight="600"
          >
            NECK
          </text>
        </g>

        {/* MIDDLE PICKUP */}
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
            fill={middleActive ? "#dc2626" : "var(--ink-dim)"}
            fontSize="9"
            fontFamily="var(--tabular-nums)"
            fontWeight="600"
          >
            MIDDLE
          </text>
        </g>

        {/* BRIDGE PICKUP */}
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
              stroke={
                bridgeActive
                  ? "rgba(220,38,38,0.45)"
                  : "var(--svg-idle-stroke)"
              }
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
              fill={bridgeActive ? "#dc2626" : "var(--ink-dim)"}
              fontSize="9"
              fontFamily="var(--tabular-nums)"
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
              fill={bridgeActive ? "#dc2626" : "var(--ink-dim)"}
              fontSize="9"
              fontFamily="var(--tabular-nums)"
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
          stroke="var(--line)"
          strokeWidth="1"
        />

        {/* 5-WAY BLADE SWITCH */}
        <g>
          <text
            x="438"
            y="24"
            textAnchor="middle"
            fill="var(--ink-dim)"
            fontSize="9"
            fontFamily="var(--tabular-nums)"
            fontWeight="600"
          >
            5-WAY SWITCH
          </text>

          <rect
            x="388"
            y="49"
            width="100"
            height="6"
            rx="3"
            fill="var(--svg-switch-slot)"
          />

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
                  stroke={isSel ? "#dc2626" : "var(--svg-idle-stroke)"}
                  strokeWidth={isSel ? "2" : "1"}
                />
                <text
                  x={x}
                  y="81"
                  textAnchor="middle"
                  fill={isSel ? "var(--ink)" : "var(--ink-dim)"}
                  fontSize="10"
                  fontFamily="var(--tabular-nums)"
                  fontWeight={isSel ? "700" : "500"}
                >
                  {pos}
                </text>
              </g>
            );
          })}

          <rect
            x={tipX - 6}
            y="38"
            width="12"
            height="20"
            rx="4"
            fill="var(--svg-switch-tip)"
            stroke="#d92d20"
            strokeWidth="1.6"
          />

          <text
            x="438"
            y="105"
            textAnchor="middle"
            fill="#dc2626"
            fontSize="9"
            fontFamily="var(--tabular-nums)"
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
  onJam,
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
          translateY: ["100%", "0%"],
          opacity: [0, 1],
          delay: stagger(16),
          duration: 380,
          ease: "outExpo",
        })
      : null;

    const secAnim = sections.length
      ? animate(sections, {
          translateY: [10, 0],
          opacity: [0, 1],
          delay: stagger(45, { start: 60 }),
          duration: 360,
          ease: "outExpo",
        })
      : null;

    return () => {
      charAnim?.pause();
      secAnim?.pause();
    };
  }, [tone.amp_model, tone.song, tone.artist]);

  const handleSaveClick = async () => {
    if (!(await onSave())) return;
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
    { slot: "STOMP", data: tone.effects.stomp },
    { slot: "MOD", data: tone.effects.mod },
    { slot: "DELAY", data: tone.effects.delay },
    { slot: "REVERB", data: tone.effects.reverb },
  ];

  return (
    <div ref={containerRef} className="divide-y divide-ink/[0.08] border-t border-ink/[0.08]">
      {tone.warning && (
        <div className="flex items-start gap-3 py-4 text-sm text-accent-bright">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-accent-bright" />
          <span>{tone.warning}</span>
        </div>
      )}

      {/* 1. Open Amp Model Hero */}
      <section className="flex flex-col gap-5 py-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-accent shadow-[0_0_8px_rgba(217,45,32,0.85)]" />
            <span className="tabular-nums text-xs font-semibold text-accent-bright">
              LT25 Amp Model
            </span>
          </div>
          <h2
            aria-label={tone.amp_model}
            className="font-display mt-1.5 flex flex-wrap overflow-hidden text-4xl font-black tracking-[-0.03em] text-ink sm:text-5xl"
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

          <p className="jt-sheet-reveal mt-2 text-sm text-ink-muted">
            <span className="font-semibold text-ink">{tone.song}</span>
            <span className="mx-2 text-ink-dim">/</span>
            <span>{tone.artist}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2 self-start sm:self-auto">
        <button
          type="button"
          onClick={onJam}
          className="jt-btn-press inline-flex cursor-pointer items-center gap-2 rounded-lg border border-ink/12 px-4 py-2 text-xs font-semibold text-ink-muted hover:border-ink/25 hover:text-ink"
        >
          <Drum className="h-3.5 w-3.5" />
          <span>Jam to this song</span>
        </button>
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={
            isFavorited ? "Remove from favorites" : "Add to favorites"
          }
          className={`jt-btn-press inline-flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold ${
            isFavorited
              ? "border-accent/55 bg-accent/15 text-accent-bright hover:bg-accent/25"
              : "border-ink/12 bg-transparent text-ink-muted hover:border-ink/25 hover:text-ink"
          }`}
        >
          <Heart
            className={`h-3.5 w-3.5 ${isFavorited ? "fill-accent text-accent" : ""}`}
          />
          <span>{isFavorited ? "Favorited" : "Favorite"}</span>
        </button>
        </div>
      </section>

      {/* 1b. Direct Mustang LT25 USB Strip */}
      <Lt25AmpConnect tone={tone} knobs={knobs} />

      {/* 2. Physical Rotary Amp Knobs — straight on the open canvas */}
      <section className="jt-sheet-reveal py-8">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-base font-bold tracking-tight text-ink">
            Amp Controls
          </h3>
          <span className="tabular-nums text-xs text-ink-dim">
            Drag knobs vertically or use arrow keys
          </span>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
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

      {/* 3. Open Signal Chain (STOMP → MOD → DELAY → REVERB) */}
      <section className="jt-sheet-reveal py-8">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-base font-bold tracking-tight text-ink">
            Signal Chain
          </h3>
          <span className="tabular-nums text-xs text-ink-dim">
            IN → STOMP → MOD → AMP → DELAY → REVERB
          </span>
        </div>

        <div className="grid grid-cols-1 divide-y divide-ink/[0.08] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {effectSlots.map(({ slot, data }, idx) => {
            const isOff = ["geen", "none", "off", "-", ""].includes(
              data.effect.trim().toLowerCase()
            );
            return (
              <div
                key={slot}
                className={`py-4 sm:px-5 first:sm:pl-0 last:sm:pr-0 ${
                  isOff ? "opacity-65" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isOff
                          ? "bg-ink/20 ring-1 ring-ink/10"
                          : "bg-accent-bright "
                      }`}
                    />
                    <span className="tabular-nums text-xs font-semibold text-ink-muted">
                      {slot}
                    </span>
                  </div>
                  {idx < effectSlots.length - 1 && (
                    <ArrowRight className="hidden h-3 w-3 text-ink-dim/70 lg:block" />
                  )}
                </div>

                <div
                  className={`font-display mt-2.5 text-lg font-bold tracking-tight ${
                    isOff ? "text-ink-dim" : "text-ink"
                  }`}
                >
                  {isOff ? "Bypass" : data.effect}
                </div>

                {!isOff && (
                  <p className="mt-1.5 tabular-nums text-xs leading-relaxed text-ink-muted">
                    {data.settings}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Open Squier Stratocaster Setup */}
      <section className="jt-sheet-reveal py-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold tracking-tight text-ink">
            Squier Stratocaster
          </h3>
          <span className="tabular-nums text-xs text-ink-muted">
            {tone.is_hss ? "HSS · Bridge Humbucker" : "SSS · Single-Coils"}
          </span>
        </div>

        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <StratPickupDiagram
              position={tone.strat_setup.pickup_position}
              isHss={tone.is_hss}
            />
          </div>

          <div className="space-y-4 border-t border-ink/[0.08] pt-4 text-sm lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-7">
            <div>
              <span className="block tabular-nums text-xs text-ink-dim">
                Pickup Position
              </span>
              <span className="mt-1 block text-base font-semibold text-ink">
                {tone.strat_setup.pickup_label}
              </span>
            </div>
            <div>
              <span className="block tabular-nums text-xs text-ink-dim">
                Guitar Knobs
              </span>
              <span className="mt-1 block text-sm leading-relaxed text-ink-soft">
                {tone.strat_setup.guitar_knobs}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Tone Notes */}
      <section className="jt-sheet-reveal py-8">
        <h3 className="font-display mb-2 text-base font-bold tracking-tight text-ink">
          Why these settings
        </h3>
        <p className="max-w-[70ch] text-sm leading-relaxed text-ink-soft">
          {tone.explanation}
        </p>
      </section>

      {/* 6. Open Refine + Save + Tabs */}
      <section className="space-y-6 pt-8">
        <div>
          <label
            htmlFor="refine-feedback-input"
            className="mb-1.5 block tabular-nums text-xs font-medium text-ink-muted"
          >
            Refine Tone With AI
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
              className="jt-input flex-1 rounded-lg px-3.5 py-2.5 text-sm disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isRefining || !feedback.trim()}
              className="jt-btn-press inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-ink/14 bg-transparent px-4 py-2.5 text-sm font-semibold text-ink hover:border-accent-bright/60 hover:bg-accent-bright/10 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isRefining ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Refining...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 text-accent-bright" />
                  <span>Refine</span>
                </>
              )}
            </button>
          </form>
        </div>

        <div>
          <label
            htmlFor="preset-note"
            className="mb-1.5 block tabular-nums text-xs font-medium text-ink-muted"
          >
            Personal Note (Optional)
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              id="preset-note"
              type="text"
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="e.g. Master at 3.0 at home, capo on fret 2..."
              className="jt-input flex-1 rounded-lg px-3.5 py-2.5 text-sm"
            />
            <button
              type="button"
              onClick={handleSaveClick}
              className="jt-btn-primary jt-btn-press inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
            >
              {justSaved ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  <span>{isFavorited ? "Update Preset" : "Save Preset"}</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <a
            href={`https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(
              `${tone.artist} ${tone.song}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="jt-btn-press inline-flex items-center gap-2 rounded-lg border border-ink/10 px-3.5 py-2 text-xs font-semibold text-ink-soft hover:border-ink/25 hover:text-ink"
          >
            <Music className="h-3.5 w-3.5 text-accent-bright" />
            <span>Ultimate Guitar Tabs</span>
            <ExternalLink className="h-3.5 w-3.5 text-ink-dim" />
          </a>

          <a
            href={`https://www.songsterr.com/?pattern=${encodeURIComponent(
              `${tone.artist} ${tone.song}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="jt-btn-press inline-flex items-center gap-2 rounded-lg border border-ink/10 px-3.5 py-2 text-xs font-semibold text-ink-soft hover:border-ink/25 hover:text-ink"
          >
            <Music className="h-3.5 w-3.5 text-accent-bright" />
            <span>Songsterr Tabs</span>
            <ExternalLink className="h-3.5 w-3.5 text-ink-dim" />
          </a>
        </div>
      </section>
    </div>
  );
}
