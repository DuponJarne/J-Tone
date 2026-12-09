"use client";

import { useState } from "react";
import { Eye, Music, Search, Trash2 } from "lucide-react";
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
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by artist, song, amp model, or pickup position..."
          className="w-full rounded-xl border border-slate-800 bg-[#12161e] py-2.5 pr-4 pl-10 text-sm text-white placeholder-slate-500 focus:border-red-500 focus:outline-none"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#12161e]/60 p-8 text-center text-sm text-slate-400">
          {presets.length === 0
            ? "You have no saved presets yet. Generate a tone first and click 'Save to my presets' or the heart button."
            : "No saved presets match your search."}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((preset) => (
            <div
              key={preset.id}
              className="rounded-xl border border-slate-800 bg-[#12161e] p-4 transition hover:border-slate-700"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-base font-bold text-white">
                    <Music className="h-4 w-4 shrink-0 text-red-400" />
                    <span>
                      {preset.song} — <span className="text-slate-300">{preset.artist}</span>
                    </span>
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="rounded bg-red-500/15 px-2 py-0.5 font-semibold text-red-300">
                      {preset.amp_model}
                    </span>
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
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-600/15 px-3 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-600/25"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(preset.id)}
                    aria-label="Delete preset"
                    className="inline-flex cursor-pointer items-center rounded-lg border border-slate-700 bg-slate-800/70 p-1.5 text-slate-400 transition hover:border-red-500/50 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Knobs summary */}
              <div className="mt-3 grid grid-cols-5 gap-2 rounded-lg bg-[#0c0f15] p-2.5 text-center">
                {(
                  [
                    ["Gain", preset.knobs.gain ?? 5.0],
                    ["Vol", preset.knobs.volume ?? 6.0],
                    ["Treble", preset.knobs.treble ?? 5.5],
                    ["Mid", preset.knobs.middle ?? 5.5],
                    ["Bass", preset.knobs.bass ?? 5.5],
                  ] as const
                ).map(([label, val]) => (
                  <div key={label}>
                    <div className="font-mono text-sm font-bold text-red-400">
                      {val.toFixed(1)}
                    </div>
                    <div className="text-[10px] tracking-wider text-slate-500 uppercase">
                      {label}
                    </div>
                  </div>
                ))}
              </div>

              {preset.notes && (
                <p className="mt-2.5 text-xs text-slate-300">
                  <span className="font-semibold text-slate-400">Note:</span> {preset.notes}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
