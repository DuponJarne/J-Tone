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
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by artist, song, amp model, or pickup position..."
          className="w-full rounded-lg border border-white/[0.09] bg-white/[0.03] py-2.5 pr-4 pl-10 text-sm text-white placeholder-slate-500 transition-[border-color] duration-150 focus:border-red-500/70 focus:outline-none"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="py-12 text-center text-sm text-slate-500">
          {presets.length === 0
            ? "No saved presets yet. Generate a tone and click Save Preset or Favorite."
            : "No saved presets match your search."}
        </p>
      ) : (
        <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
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
                    className="cursor-pointer text-left text-base font-semibold text-white transition-colors hover:text-red-400"
                  >
                    {preset.song}{" "}
                    <span className="font-normal text-slate-400">
                      — {preset.artist}
                    </span>
                  </button>
                  <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500">
                    <span className="font-semibold text-red-400">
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
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-[transform,border-color,color] duration-150 hover:border-red-500/50 hover:text-white active:scale-[0.97]"
                  >
                    <span>Open</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-red-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(preset.id)}
                    aria-label="Delete preset"
                    className="inline-flex cursor-pointer items-center rounded-lg border border-white/[0.08] p-1.5 text-slate-500 transition-[border-color,color] duration-150 hover:border-red-500/50 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Compact inline knobs strip */}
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
                  <span key={label} className="text-slate-500">
                    {label}{" "}
                    <strong className="text-slate-200">{val.toFixed(1)}</strong>
                  </span>
                ))}
              </div>

              {preset.notes && (
                <p className="mt-2 text-xs text-slate-400">{preset.notes}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
