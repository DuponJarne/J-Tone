"use client";

import { useState } from "react";
import { ArrowUpRight, Search, Trash2 } from "lucide-react";
import { BurnedDisc } from "@/components/cd/BurnedDisc";
import { SavedPreset } from "@/types/tone";

interface SavedPresetsProps {
  presets: SavedPreset[];
  onLoad: (preset: SavedPreset) => void;
  onDelete: (id: string) => void;
}

/** Je CD's los op de pagina, met rond de gekozen CD een cirkel in stift. */
export function SavedPresets({ presets, onLoad, onDelete }: SavedPresetsProps) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const term = query.trim().toLowerCase();
  const filtered = presets.filter((p) =>
    [p.artist, p.song, p.amp_model, p.strat_setup.pickup_label, p.notes]
      .join(" ")
      .toLowerCase()
      .includes(term)
  );
  const selected = filtered.find((p) => p.id === selectedId) ?? filtered[0];

  return (
    <div className="space-y-6">
      {presets.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-dim" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search your CDs"
            placeholder="Search by artist, song, amp model or pickup"
            className="jt-input w-full rounded-lg py-2.5 pr-4 pl-10 text-sm"
          />
        </div>
      )}

      {selected ? (
        <div className="shelf">
          <ul className="shelf-discs" aria-label="Your CDs">
            {filtered.map((preset) => (
              <li key={preset.id}>
                <button
                  type="button"
                  className={preset.id === selected.id ? "mk-on" : undefined}
                  aria-pressed={preset.id === selected.id}
                  aria-label={`${preset.song}, ${preset.artist}`}
                  onClick={() => setSelectedId(preset.id)}
                  onDoubleClick={() => onLoad(preset)}
                >
                  <BurnedDisc artist={preset.artist} song={preset.song} />
                </button>
              </li>
            ))}
          </ul>
          <section className="shelf-info" aria-label="Selected CD">
            <h2 className="mk mk-big">{selected.song}</h2>
            <p className="mt-1 text-sm text-ink-muted">{selected.artist}</p>
            <ul className="shelf-knobs" aria-label="Amp knobs">
              {(
                [
                  ["Gain", selected.knobs.gain ?? 5],
                  ["Volume", selected.knobs.volume ?? 6],
                  ["Treble", selected.knobs.treble ?? 5.5],
                  ["Middle", selected.knobs.middle ?? 5.5],
                  ["Bass", selected.knobs.bass ?? 5.5],
                ] as const
              ).map(([label, value]) => (
                <li key={label}>
                  <span>{label}</span> <b className="mk">{value.toFixed(1)}</b>
                </li>
              ))}
            </ul>
            <dl>
              <dt>Amp</dt>
              <dd>{selected.amp_model}</dd>
              <dt>Pickup</dt>
              <dd>
                Position {selected.strat_setup.pickup_position}, {selected.is_hss ? "HSS" : "SSS"}
              </dd>
              <dt>Saved</dt>
              <dd>{selected.saved_at?.slice(0, 10)}</dd>
            </dl>
            {selected.notes && <p className="mb-4 text-sm text-ink-muted">{selected.notes}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onLoad(selected)}
                className="jt-btn-primary jt-btn-press inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold"
              >
                Open settings
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(selected.id)}
                aria-label={`Delete ${selected.song}`}
                className="jt-btn-press inline-flex cursor-pointer items-center rounded-lg border border-ink/12 px-3 text-ink-muted hover:border-accent/50 hover:text-[#f87171]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </section>
        </div>
      ) : (
        <p className="text-sm text-ink-muted">
          {presets.length === 0
            ? "No CDs yet. Dial in a song and press Save Preset to burn the first one."
            : "No CD matches that search."}
        </p>
      )}
    </div>
  );
}
