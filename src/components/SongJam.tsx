"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, RotateCw, Trash2 } from "lucide-react";
import { SongAutocomplete } from "@/components/SongAutocomplete";
import { BurnedDisc } from "@/components/cd/BurnedDisc";
import { METERS, type MeterId, formatBar } from "@/lib/jamData";
import { type ChartPart, GROOVES, type SongChart, parseBars, usesFlats } from "@/lib/songChart";

export interface SongPick {
  artist: string;
  song: string;
}

interface SongJamProps {
  songs: SongPick[];
  picked: SongPick | null;
  chart: SongChart | null;
  part: number | null;
  loading: boolean;
  error: string | null;
  keyIndex: number;
  bpm: number;
  onPick: (pick: SongPick) => void;
  onPart: (part: number | null) => void;
  onRetry: () => void;
  onSave: (chart: SongChart) => void;
}

const same = (a: SongPick | null, b: SongPick) => a?.artist === b.artist && a.song === b.song;
const quiet =
  "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-ink/15 px-3.5 text-sm font-semibold text-ink-muted transition-colors duration-150 hover:border-ink/35 hover:text-ink";

/** Kies een nummer, en de band speelt de akkoorden ervan. */
export function SongJam({
  songs,
  picked,
  chart,
  part,
  loading,
  error,
  keyIndex,
  bpm,
  onPick,
  onPart,
  onRetry,
  onSave,
}: SongJamProps) {
  const [editing, setEditing] = useState(false);

  const blank = (): SongChart => ({
    artist: picked!.artist,
    song: picked!.song,
    key: keyIndex,
    mode: "major",
    bpm,
    meter: "4/4",
    groove: "rock",
    parts: [{ name: "Verse", bars: "" }],
  });

  const pick = (next: SongPick) => {
    setEditing(false);
    onPick(next);
  };

  return (
    <div className="space-y-6">
      {songs.length > 0 && (
        <ul className="song-discs" aria-label="Your songs">
          {songs.map((s) => (
            <li key={`${s.artist}::${s.song}`}>
              <button
                type="button"
                aria-pressed={same(picked, s)}
                aria-label={`${s.song}, ${s.artist}`}
                onClick={() => pick(s)}
              >
                <BurnedDisc artist={s.artist} song={s.song} />
                <span>{s.song}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <SongAutocomplete
        label={songs.length > 0 ? "Or find another song" : "Find a song"}
        placeholder="Song or artist"
        emptyText="No songs found."
        onSelect={(artist, song) => pick({ artist, song })}
      />

      {picked && (
        <div className="border-t border-ink/10 pt-6" aria-live="polite">
          <h2 className="font-display text-2xl font-bold tracking-tight text-ink">{picked.song}</h2>
          <p className="mt-0.5 text-sm text-ink-muted">{picked.artist}</p>

          {loading ? (
            <p className="mt-4 flex items-center gap-2.5 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Looking up the chords. This can take half a minute, but only the first time.
            </p>
          ) : editing ? (
            <ChartEditor
              chart={chart ?? blank()}
              keyIndex={keyIndex}
              bpm={bpm}
              onCancel={() => setEditing(false)}
              onSave={(next) => {
                setEditing(false);
                onSave(next);
              }}
            />
          ) : chart ? (
            <>
              <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Part to play">
                {[null, ...chart.parts.keys()].map((i) => (
                  <button
                    key={i ?? "all"}
                    type="button"
                    aria-pressed={part === i}
                    onClick={() => onPart(i)}
                    className={
                      part === i
                        ? "min-h-10 cursor-pointer rounded-lg border border-transparent bg-red-800 px-3.5 text-sm font-semibold text-on-accent"
                        : quiet
                    }
                  >
                    {i === null ? "Whole song" : chart.parts[i].name}
                  </button>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" className={quiet} onClick={() => setEditing(true)}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit chords
                </button>
                {chart.rough && (
                  <button type="button" className={quiet} onClick={onRetry}>
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Look up again
                  </button>
                )}
                <p className="text-sm text-ink-muted">
                  {chart.rough
                    ? "This is a quick guess, because the better lookup was busy."
                    : "Looked up by AI, so trust your ears and fix what sounds wrong."}
                </p>
              </div>
            </>
          ) : (
            error && (
              <div className="mt-4 space-y-3">
                <p className="text-sm text-ink">{error}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={quiet} onClick={() => setEditing(true)}>
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Type the chords
                  </button>
                  <button type="button" className={quiet} onClick={onRetry}>
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Try again
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

function ChartEditor({
  chart,
  keyIndex,
  bpm,
  onSave,
  onCancel,
}: {
  chart: SongChart;
  keyIndex: number;
  bpm: number;
  onSave: (chart: SongChart) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState(chart.mode);
  const [meter, setMeter] = useState<MeterId>(chart.meter);
  const [groove, setGroove] = useState(chart.groove);
  // In de toonsoort waarin je nu speelt, zodat je leest wat je hoort
  const [parts, setParts] = useState<ChartPart[]>(() =>
    chart.parts.map((p) => ({
      name: p.name,
      bars: parseBars(p.bars, chart.key)
        .bars.map((b) => formatBar(keyIndex, b, usesFlats(keyIndex, chart.mode)))
        .join(" | "),
    }))
  );
  const read = parts.map((p) => parseBars(p.bars, keyIndex));
  const filled = parts.filter((_, i) => read[i].bars.length > 0);
  const ready = filled.length > 0 && read.every((r) => r.unknown.length === 0);
  const change = (i: number, next: Partial<ChartPart>) =>
    setParts(parts.map((p, n) => (n === i ? { ...p, ...next } : p)));

  return (
    <form
      className="mt-5 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        onSave({
          ...chart,
          key: keyIndex,
          bpm,
          mode,
          meter,
          groove,
          parts: filled.map((p) => ({ ...p, name: p.name.trim() || "Part" })),
          rough: undefined,
        });
      }}
    >
      <p id="chart-help" className="max-w-prose text-sm text-ink-muted">
        Put a | between bars. Two chords in one bar get a space between them, like Dm | C Bb | A.
      </p>
      {parts.map((p, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[9rem_1fr_auto]">
          <input
            className="jt-input h-11 rounded-lg px-3 text-base sm:text-sm"
            aria-label={`Name of part ${i + 1}`}
            value={p.name}
            maxLength={24}
            onChange={(e) => change(i, { name: e.target.value })}
          />
          <div>
            <textarea
              className="jt-input block w-full rounded-lg px-3 py-2.5 text-base leading-relaxed sm:text-sm"
              aria-label={`Chords of ${p.name || `part ${i + 1}`}`}
              aria-describedby="chart-help"
              aria-invalid={read[i].unknown.length > 0}
              rows={Math.min(5, Math.max(2, Math.ceil(p.bars.length / 60)))}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              value={p.bars}
              onChange={(e) => change(i, { bars: e.target.value })}
            />
            {read[i].unknown.length > 0 && (
              <p className="mt-1.5 text-sm font-medium text-ink" role="alert">
                The band can&apos;t read {read[i].unknown.slice(0, 4).join(", ")}. Chords start with a
                capital, like Bb or F#m7.
              </p>
            )}
          </div>
          <button
            type="button"
            className={`${quiet} h-11 justify-center sm:w-11 sm:px-0`}
            aria-label={`Remove ${p.name || `part ${i + 1}`}`}
            disabled={parts.length === 1}
            onClick={() => setParts(parts.filter((_, n) => n !== i))}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ))}
      <button
        type="button"
        className={quiet}
        onClick={() => setParts([...parts, { name: "", bars: "" }])}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Add a part
      </button>

      <div className="flex flex-wrap gap-4">
        <Choice label="Feel" value={groove} options={GROOVES} onChange={setGroove} />
        <Choice
          label="Time"
          value={meter}
          options={Object.keys(METERS) as MeterId[]}
          onChange={setMeter}
        />
        <Choice label="Sounds" value={mode} options={["major", "minor"] as const} onChange={setMode} />
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!ready}
          className="min-h-11 cursor-pointer rounded-lg bg-red-800 px-5 text-sm font-semibold text-on-accent transition-colors hover:bg-red-700 disabled:cursor-default disabled:opacity-50"
        >
          Save chords
        </button>
        <button type="button" className={`${quiet} min-h-11`} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
}) {
  return (
    <label className="text-xs font-medium text-ink-muted">
      {label}
      <select
        className="jt-input mt-1.5 block h-11 min-w-28 rounded-lg px-3 text-base text-ink sm:text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o[0].toUpperCase() + o.slice(1)}
          </option>
        ))}
      </select>
    </label>
  );
}

