"use client";

import { FormEvent, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  ExternalLink,
  Heart,
  Info,
  Loader2,
  MessageSquare,
  Music,
  Save,
  Send,
  Sliders,
  Sparkles,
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

const SWITCH_POSITIONS = [
  { pos: 1, short: "1 · Bridge" },
  { pos: 2, short: "2 · Brg+Mid" },
  { pos: 3, short: "3 · Middle" },
  { pos: 4, short: "4 · Mid+Nck" },
  { pos: 5, short: "5 · Neck" },
];

const SOURCE_LABELS: Record<ToneSettings["source"], string> = {
  gemini: "Gemini AI",
  openai: "OpenAI",
  mock: "Offline Demo",
};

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
    {
      slot: "Stomp",
      color: "text-red-400",
      data: tone.effects.stomp,
    },
    {
      slot: "Mod",
      color: "text-sky-400",
      data: tone.effects.mod,
    },
    {
      slot: "Delay",
      color: "text-emerald-400",
      data: tone.effects.delay,
    },
    {
      slot: "Reverb",
      color: "text-purple-400",
      data: tone.effects.reverb,
    },
  ];

  return (
    <div className="space-y-5">
      {tone.warning && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>{tone.warning}</span>
        </div>
      )}

      {/* 1. LT25 LCD Screen */}
      <div className="rounded-2xl border-2 border-slate-700/80 bg-gradient-to-b from-[#131924] to-[#0a0d13] p-5 shadow-[inset_0_0_32px_rgba(220,38,38,0.12),0_12px_30px_rgba(0,0,0,0.45)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold tracking-[0.16em] text-red-400 uppercase">
            Fender Mustang LT25 · Recommended Amp Model
          </span>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-xs font-semibold text-red-300">
              <Sparkles className="h-3 w-3" />
              {SOURCE_LABELS[tone.source]}
            </span>
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={isFavorited ? "Remove from favorites" : "Add to favorites"}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                isFavorited
                  ? "border-red-500/70 bg-red-600/25 text-red-200 hover:bg-red-600/35"
                  : "border-slate-700 bg-slate-800/80 text-slate-300 hover:border-red-500/50 hover:text-red-300"
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${isFavorited ? "fill-red-500 text-red-500" : ""}`} />
              {isFavorited ? "Favorited" : "Favorite"}
            </button>
          </div>
        </div>

        <h2 className="mt-1.5 text-3xl font-extrabold tracking-tight text-white drop-shadow-[0_0_16px_rgba(220,38,38,0.3)] sm:text-4xl">
          {tone.amp_model}
        </h2>

        <p className="mt-1.5 flex items-center gap-2 text-sm text-slate-300 sm:text-base">
          <Music className="h-4 w-4 shrink-0 text-red-400" />
          <span>
            <span className="font-semibold text-white">{tone.song}</span> — {tone.artist}
          </span>
        </p>
      </div>

      {/* 2. Physical Knobs */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold tracking-wider text-slate-200 uppercase">
            <Sliders className="h-4 w-4 text-red-400" />
            Physical Knobs (1.0 – 10.0)
          </h3>
          <span className="text-xs text-slate-400">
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
      <section className="rounded-xl border border-slate-800 bg-[#12161e] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold tracking-[0.16em] text-red-400 uppercase">
            Squier Stratocaster Setup
          </span>
          <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-xs font-semibold text-slate-200">
            {tone.is_hss ? "HSS (Bridge Humbucker)" : "SSS (Single-Coils)"}
          </span>
        </div>

        <div className="my-3.5 grid grid-cols-5 gap-1.5 sm:gap-2">
          {SWITCH_POSITIONS.map((item) => {
            const isActive = item.pos === tone.strat_setup.pickup_position;
            return (
              <div
                key={item.pos}
                className={`rounded-lg border px-1 py-2 text-center text-[10px] font-semibold transition sm:text-xs ${
                  isActive
                    ? "border-red-500 bg-red-600/20 text-red-200 shadow-[0_0_12px_rgba(220,38,38,0.25)]"
                    : "border-slate-800 bg-[#181e29] text-slate-500"
                }`}
              >
                {item.short}
              </div>
            );
          })}
        </div>

        <div className="space-y-1.5 text-sm">
          <p className="text-slate-100">
            <span className="font-semibold text-slate-300">Pickup position:</span>{" "}
            {tone.strat_setup.pickup_label}
          </p>
          <p className="text-slate-300">
            <span className="font-semibold text-slate-200">Guitar knobs:</span>{" "}
            {tone.strat_setup.guitar_knobs}
          </p>
        </div>
      </section>

      {/* 4. Effects Chain (LT25 Slots) */}
      <section>
        <h3 className="mb-3 text-sm font-bold tracking-wider text-slate-200 uppercase">
          Effects Chain (LT25 Slots)
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {effectSlots.map(({ slot, color, data }) => {
            const isOff = ["geen", "none", "off", "-", ""].includes(
              data.effect.trim().toLowerCase()
            );
            return (
              <div
                key={slot}
                className={`rounded-xl border p-4 ${
                  isOff
                    ? "border-dashed border-slate-800 bg-[#10141b] opacity-55"
                    : "border-slate-800 bg-[#12161e]"
                }`}
              >
                <div className={`text-[11px] font-extrabold tracking-[0.14em] uppercase ${color}`}>
                  {slot}
                </div>
                <div className="mt-1 text-base font-bold text-white">{data.effect}</div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  {data.settings}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Tone Breakdown */}
      <section className="rounded-r-xl border border-slate-800 border-l-4 border-l-red-500 bg-[#12161e] p-4 sm:p-5">
        <div className="mb-1.5 flex items-center gap-2 text-xs font-bold tracking-wider text-red-400 uppercase">
          <Info className="h-4 w-4" />
          Why these settings?
        </div>
        <p className="text-sm leading-relaxed text-slate-200">{tone.explanation}</p>
      </section>

      {/* 5b. Refine Tone with AI Feedback */}
      <section className="rounded-xl border border-slate-800 bg-[#12161e] p-4">
        <div className="mb-2 flex items-center gap-2 text-xs font-bold tracking-wider text-red-400 uppercase">
          <MessageSquare className="h-4 w-4" />
          Refine Tone with AI
        </div>
        <p className="mb-3 text-xs text-slate-400">
          Something sound off on your amp? Tell the AI what to change and it will recalculate the LT25 settings.
        </p>
        <form onSubmit={handleRefineSubmit} className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            disabled={isRefining}
            placeholder="e.g. Too bright on my speaker, make it warmer / Give me the solo tone / Add more gain..."
            className="flex-1 rounded-lg border border-slate-700 bg-[#0b0e14] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-red-500 focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isRefining || !feedback.trim()}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-red-500/50 bg-red-600/15 px-4 py-2.5 text-sm font-bold text-red-300 transition hover:bg-red-600/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRefining ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Refining...
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                Send to AI
              </>
            )}
          </button>
        </form>
      </section>

      {/* 6. Save Preset */}
      <section className="rounded-xl border border-slate-800 bg-[#12161e] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label
              htmlFor="preset-note"
              className="mb-1.5 block text-xs font-semibold text-slate-300"
            >
              Optional personal note for this preset
            </label>
            <input
              id="preset-note"
              type="text"
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="e.g. Master at 3.0 at home, capo on fret 2, played with pick..."
              className="w-full rounded-lg border border-slate-700 bg-[#0b0e14] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-red-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleSaveClick}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-red-800 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-red-700"
          >
            {justSaved ? (
              <>
                <Check className="h-4 w-4" />
                Saved!
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Save to my presets
              </>
            )}
          </button>
        </div>
      </section>

      {/* 7. Direct Tab Links */}
      <section className="rounded-xl border border-slate-800 bg-[#12161e] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-300 uppercase">
          <BookOpen className="h-4 w-4 text-red-400" />
          Open Tabs & Chords
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <a
            href={`https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(
              `${tone.artist} ${tone.song}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-between rounded-lg border border-slate-700 bg-[#0b0e14] px-4 py-3 text-sm font-semibold text-slate-100 transition hover:border-red-500/60 hover:bg-red-600/10 hover:text-red-300"
          >
            <span className="flex items-center gap-2.5">
              <Music className="h-4 w-4 text-red-400" />
              Search on Ultimate Guitar
            </span>
            <ExternalLink className="h-4 w-4 text-slate-400" />
          </a>

          <a
            href={`https://www.songsterr.com/?pattern=${encodeURIComponent(
              `${tone.artist} ${tone.song}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-between rounded-lg border border-slate-700 bg-[#0b0e14] px-4 py-3 text-sm font-semibold text-slate-100 transition hover:border-red-500/60 hover:bg-red-600/10 hover:text-red-300"
          >
            <span className="flex items-center gap-2.5">
              <Music className="h-4 w-4 text-red-400" />
              Search on Songsterr
            </span>
            <ExternalLink className="h-4 w-4 text-slate-400" />
          </a>
        </div>
      </section>
    </div>
  );
}
