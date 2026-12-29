"use client";

import { type ReactNode, useState } from "react";
import { Pencil, Plus, RotateCw, Trash2 } from "lucide-react";
import { Scribble, WAITING } from "@/components/cd/Scribble";
import { SongAutocomplete } from "@/components/SongAutocomplete";
import { BurnedDisc } from "@/components/cd/BurnedDisc";
import { METERS, type MeterId, formatBar } from "@/lib/jamData";
import { type Energy, guessEnergy } from "@/lib/band/score";
import { type ChartPart, GROOVES, type SongChart, parseBars, songOrder, usesFlats } from "@/lib/songChart";

export interface SongPick {
  artist: string;
  song: string;
}

export type Version = "band" | "recording";

interface SongJamProps {
  songs: SongPick[];
  recordedIds?: Set<string>;
  picked: SongPick | null;
  chart: SongChart | null;
  part: number | null;
  loading: boolean;
  error: string | null;
  keyIndex: number;
  bpm: number;
  /** De band speelt het na, of je eigen opname zonder gitaar */
  version: Version;
  /** Wat er in de plaats van het akkoordenschema komt bij je eigen opname */
  recording: ReactNode;
  onVersion: (version: Version) => void;
  onPick: (pick: SongPick) => void;
  onPart: (part: number | null) => void;
  onRetry: () => void;
  onSave: (chart: SongChart) => void;
}

const FULLNESS = ["Quiet", "Normal", "Loud"] as const;

const same = (a: SongPick | null, b: SongPick) => a?.artist === b.artist && a.song === b.song;
const quiet =
  "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-ink/15 px-3.5 text-sm font-semibold text-ink-muted transition-colors duration-150 hover:border-ink/35 hover:text-ink";

/** Kies een nummer, en de band speelt de akkoorden ervan. */
export function SongJam({
  songs,
  recordedIds,
  picked,
  chart,
  part,
  loading,
  error,
  keyIndex,
  bpm,
  version,
  recording,
  onVersion,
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
          {songs.map((s) => {
            const key = `${s.artist}::${s.song}`.toLowerCase().trim();
            const hasRec = recordedIds?.has(key) ?? false;
            return (
              <li key={key}>
                <button
                  type="button"
                  aria-pressed={same(picked, s)}
                  aria-label={`${s.song}, ${s.artist}${hasRec ? " (recording ready)" : ""}`}
                  onClick={() => pick(s)}
                  className="relative"
                >
                  <BurnedDisc artist={s.artist} song={s.song} />
                  {hasRec && (
                    <span
                      title="Your split recording is ready"
                      className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0b0a09]"
                    />
                  )}
                  <span>{s.song}</span>
                </button>
              </li>
            );
          })}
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
          <h2 className="mk-big mk">{picked.song}</h2>
          <p className="mt-0.5 text-sm text-ink-muted">{picked.artist}</p>

          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Who plays along">
            {(
              [
                ["band", "The band"],
                ["recording", "My own recording"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={version === id}
                onClick={() => {
                  setEditing(false);
                  onVersion(id);
                }}
                className={
                  version === id
                    ? "mk-on min-h-10 cursor-pointer rounded-lg border px-3.5 text-sm font-semibold"
                    : quiet
                }
              >
                {label}
              </button>
            ))}
          </div>

          {version === "recording" ? (
            recording
          ) : loading ? (
            <div className="mt-5">
              <Scribble lines={WAITING.chords} label="Looking up the chords" />
              <p className="mt-2 text-sm text-ink-muted">
                This can take half a minute, but only the first time.
              </p>
            </div>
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
                        ? "mk-on min-h-10 cursor-pointer rounded-lg border px-3.5 text-sm font-semibold"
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
  const [parts, setParts] = useState<(ChartPart & { from?: number })[]>(() =>
    chart.parts.map((p, from) => ({
      from,
      name: p.name,
      energy: p.energy ?? guessEnergy(p.name),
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
        // De volgorde schuift mee als je een stuk weghaalt; een nieuw stuk komt achteraan
        const order = [
          ...songOrder(chart).map((old) => filled.findIndex((p) => p.from === old)),
          ...filled.flatMap((p, i) => (p.from === undefined ? [i] : [])),
        ].filter((i) => i >= 0);
        onSave({
          ...chart,
          key: keyIndex,
          bpm,
          mode,
          meter,
          groove,
          parts: filled.map(({ from: _, ...p }) => ({ ...p, name: p.name.trim() || "Part" })),
          order,
          rough: undefined,
        });
      }}
    >
      <p id="chart-help" className="max-w-prose text-sm text-ink-muted">
        Put a | between bars. Two chords in one bar get a space between them, like Dm | C Bb | A.
      </p>
      {parts.map((p, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[9rem_1fr_7rem_auto]">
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
          <select
            className="jt-input h-11 rounded-lg px-3 text-base text-ink sm:text-sm"
            aria-label={`How full the band plays in ${p.name || `part ${i + 1}`}`}
            value={p.energy ?? 2}
            onChange={(e) => change(i, { energy: Number(e.target.value) as Energy })}
          >
            {FULLNESS.map((label, n) => (
              <option key={label} value={n + 1}>
                {label}
              </option>
            ))}
          </select>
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
    <label>
      <span className="mk block">{label}</span>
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

