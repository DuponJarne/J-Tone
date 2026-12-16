"use client";

import { useState } from "react";
import { ArrowUpRight, Search, Trash2 } from "lucide-react";
import { SavedPreset } from "@/types/tone";

interface SavedPresetsProps {
  presets: SavedPreset[];
  onLoad: (preset: SavedPreset) => void;
  onDelete: (id: string) => void;
}

export function SavedPresets({ presets, onLoad, onDelete }: SavedPresetsProps) {
  const [query, setQuery] = useState("");

  const filtered = presets.filter((preset) => {
    const term = query.trim().toLowerCase();
    if (!term) return true;
    const haystack = [
      preset.artist,
      preset.song,
      preset.amp_model,
      preset.strat_setup.pickup_label,
      preset.notes,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(term);
  });

  return (
    <div className="space-y-6">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6f685f]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by artist, song, amp model, or pickup position..."
          className="jt-input w-full rounded-lg py-2.5 pr-4 pl-10 text-sm"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="py-14 text-center text-sm text-[#9e968c]">
          {presets.length === 0
            ? "No saved presets yet. Generate a tone and click Save Preset or Favorite."
            : "No saved presets match your search."}
        </p>
      ) : (
        <div className="divide-y divide-[#f5f1ea]/[0.08] border-y border-[#f5f1ea]/[0.08]">
          {filtered.map((preset) => (
            <div
              key={preset.id}
              className="group py-5 transition-colors"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onLoad(preset)}
                    className="font-display cursor-pointer text-left text-base font-bold tracking-tight text-[#f5f1ea] transition-colors hover:text-[#ef4444]"
                  >
                    {preset.song}{" "}
                    <span className="font-sans font-normal text-[#9e968c]">
                      / {preset.artist}
                    </span>
                  </button>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#6f685f]">
                    <span className="font-semibold text-[#ef4444]">
                      {preset.amp_model}
                    </span>
                    <span>·</span>
                    <span>Pos {preset.strat_setup.pickup_position}</span>
                    <span>·</span>
                    <span>{preset.is_hss ? "HSS" : "SSS"}</span>
                    <span>·</span>
                    <span>{preset.saved_at}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onLoad(preset)}
                    className="jt-btn-press inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#f5f1ea]/12 bg-[#080706]/70 px-3 py-1.5 text-xs font-semibold text-[#f5f1ea] hover:border-[#ef4444]/50"
                  >
                    <span>Open</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-[#ef4444]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(preset.id)}
                    aria-label="Delete preset"
                    className="jt-btn-press inline-flex cursor-pointer items-center rounded-lg border border-[#f5f1ea]/10 p-1.5 text-[#6f685f] hover:border-[#d92d20]/50 hover:text-[#f87171]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-xs tabular-nums">
                {(
                  [
                    ["Gain", preset.knobs.gain ?? 5.0],
                    ["Vol", preset.knobs.volume ?? 6.0],
                    ["Treble", preset.knobs.treble ?? 5.5],
                    ["Mid", preset.knobs.middle ?? 5.5],
                    ["Bass", preset.knobs.bass ?? 5.5],
                  ] as const
                ).map(([label, val]) => (
                  <span key={label} className="text-[#6f685f]">
                    {label}{" "}
                    <strong className="text-[#f5f1ea]">{val.toFixed(1)}</strong>
                  </span>
                ))}
              </div>

              {preset.notes && (
                <p className="mt-2 text-xs text-[#9e968c]">{preset.notes}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
