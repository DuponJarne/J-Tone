"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Square, Volume2 } from "lucide-react";
import {
  CHORDS,
  CHROMATIC_NOTES,
  INTERVAL_LABELS,
  SCALES,
  TUNINGS,
  playPluckedMidi,
} from "@/lib/fretboardData";

const FRET_COUNT = 15;
const SINGLE_INLAY_FRETS = new Set([3, 5, 7, 9, 15]);
const DOUBLE_INLAY_FRETS = new Set([12]);

interface FretboardExplorerProps {
  initialRoot?: number;
  initialScaleId?: string;
}

export function FretboardExplorer({
  initialRoot = 9,
  initialScaleId = "minor-pentatonic",
}: FretboardExplorerProps) {
  const [mode, setMode] = useState<"scale" | "chord">("scale");
  const [rootIndex, setRootIndex] = useState<number>(initialRoot);
  const [scaleId, setScaleId] = useState<string>(initialScaleId);
  const [chordId, setChordId] = useState<string>("minor");
  const [tuningId, setTuningId] = useState<string>("standard");
  const [displayMode, setDisplayMode] = useState<"notes" | "intervals">("notes");
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeMidi, setActiveMidi] = useState<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const timeoutsRef = useRef<number[]>([]);

  const activeDef = useMemo(() => {
    if (mode === "scale") {
      return SCALES.find((s) => s.id === scaleId) ?? SCALES[0];
    }
    return CHORDS.find((c) => c.id === chordId) ?? CHORDS[0];
  }, [mode, scaleId, chordId]);

  const tuning = useMemo(() => {
    return TUNINGS.find((t) => t.id === tuningId) ?? TUNINGS[0];
  }, [tuningId]);

  // Map elke nootklasse (0..11) die in de scale/chord zit naar zijn interval-label
  const intervalMap = useMemo(() => {
    const map = new Map<number, { interval: number; label: string }>();
    activeDef.intervals.forEach((semitone, idx) => {
      const noteClass = (rootIndex + semitone) % 12;
      const label =
        activeDef.intervalLabels?.[idx] ?? INTERVAL_LABELS[semitone] ?? "";
      map.set(noteClass, { interval: semitone, label });
    });
    return map;
  }, [activeDef, rootIndex]);

  const formulaNotes = useMemo(() => {
    return activeDef.intervals.map((semitone, idx) => {
      const noteClass = (rootIndex + semitone) % 12;
      return {
        note: CHROMATIC_NOTES[noteClass],
        interval:
          activeDef.intervalLabels?.[idx] ?? INTERVAL_LABELS[semitone] ?? "",
        isRoot: semitone === 0,
      };
    });
  }, [activeDef, rootIndex]);

  // Snaren van boven (hoge E / snaar 1) naar beneden (lage E / snaar 6)
  const displayStrings = useMemo(() => {
    return [5, 4, 3, 2, 1, 0].map((idx) => ({
      stringIndex: idx,
      openMidi: tuning.midiNotes[idx],
      label: tuning.stringLabels[idx],
      thicknessPx: 1 + (5 - idx) * 0.35, // dun boven, dikker onder
    }));
  }, [tuning]);

  function getAudioContext(): AudioContext {
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }

  function clearPlaybackTimers() {
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
    setIsPlaying(false);
    setActiveMidi(null);
  }

  useEffect(() => {
    return () => {
      clearPlaybackTimers();
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  function handlePlaySingleNote(midi: number) {
    const ctx = getAudioContext();
    playPluckedMidi(ctx, midi, ctx.currentTime, 0.9, 0.24);
    setActiveMidi(midi);
    const id = window.setTimeout(() => {
      setActiveMidi((curr) => (curr === midi ? null : curr));
    }, 320);
    timeoutsRef.current.push(id);
  }

  function handlePlayPattern() {
    if (isPlaying) {
      clearPlaybackTimers();
      return;
    }

    clearPlaybackTimers();
    const ctx = getAudioContext();
    setIsPlaying(true);

    // Begin in octaaf 3 (bijv. A3 = MIDI 57, C3 = MIDI 48)
    const baseMidi = 48 + rootIndex;

    if (mode === "scale") {
      // Speel de scale opgaand inclusief octaaf-root
      const notesToPlay = [...activeDef.intervals, 12].map((iv) => baseMidi + iv);
      const stepSec = 0.28;

      notesToPlay.forEach((midi, idx) => {
        const start = ctx.currentTime + idx * stepSec;
        playPluckedMidi(ctx, midi, start, 0.65, 0.2);

        const highlightId = window.setTimeout(() => {
          setActiveMidi(midi);
        }, idx * stepSec * 1000);
        timeoutsRef.current.push(highlightId);
      });

      const endId = window.setTimeout(() => {
        setIsPlaying(false);
        setActiveMidi(null);
      }, notesToPlay.length * stepSec * 1000 + 350);
      timeoutsRef.current.push(endId);
    } else {
      // Strum het akkoord van laag naar hoog
      const chordNotes = activeDef.intervals.map((iv) => baseMidi + iv);
      const strumSec = 0.055;

      chordNotes.forEach((midi, idx) => {
        playPluckedMidi(ctx, midi, ctx.currentTime + idx * strumSec, 1.4, 0.18);
      });

      const endId = window.setTimeout(() => {
        setIsPlaying(false);
      }, 1200);
      timeoutsRef.current.push(endId);
    }
  }

  const rootName = CHROMATIC_NOTES[rootIndex];
  const headingTitle = `${rootName} ${activeDef.name.toLowerCase()}`;

  return (
    <div className="divide-y divide-white/[0.08]">
      {/* Open control strip */}
      <section className="pb-6">
        <div className="flex flex-wrap items-end gap-3 sm:gap-4">
          {/* Scale / Chord toggle */}
          <div>
            <div className="mb-2 text-xs font-medium text-slate-400">
              Mode
            </div>
            <div className="inline-flex rounded-lg border border-white/[0.09] bg-white/[0.02] p-0.5">
              <button
                type="button"
                onClick={() => {
                  clearPlaybackTimers();
                  setMode("scale");
                }}
                className={`cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150 ${
                  mode === "scale"
                    ? "bg-red-800 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Scale
              </button>
              <button
                type="button"
                onClick={() => {
                  clearPlaybackTimers();
                  setMode("chord");
                }}
                className={`cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150 ${
                  mode === "chord"
                    ? "bg-red-800 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Chord
              </button>
            </div>
          </div>

          {/* Root selector */}
          <div className="w-24">
            <label
              htmlFor="fb-root"
              className="mb-2 block text-xs font-medium text-slate-400"
            >
              Root
            </label>
            <select
              id="fb-root"
              value={rootIndex}
              onChange={(e) => {
                clearPlaybackTimers();
                setRootIndex(Number(e.target.value));
              }}
              className="w-full rounded-lg border border-white/[0.09] bg-[#0b0d12] px-3 py-2 text-sm font-semibold text-white transition-[border-color] duration-150 focus:border-red-500/70 focus:outline-none"
            >
              {CHROMATIC_NOTES.map((note, idx) => (
                <option key={note} value={idx}>
                  {note}
                </option>
              ))}
            </select>
          </div>

          {/* Scale or Chord selector */}
          <div className="min-w-[190px] flex-1">
            <label
              htmlFor="fb-pattern"
              className="mb-2 block text-xs font-medium text-slate-400"
            >
              {mode === "scale" ? "Scale" : "Chord"}
            </label>
            {mode === "scale" ? (
              <select
                id="fb-pattern"
                value={scaleId}
                onChange={(e) => {
                  clearPlaybackTimers();
                  setScaleId(e.target.value);
                }}
                className="w-full rounded-lg border border-white/[0.09] bg-[#0b0d12] px-3.5 py-2 text-sm font-medium text-white transition-[border-color] duration-150 focus:border-red-500/70 focus:outline-none"
              >
                {SCALES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : (
              <select
                id="fb-pattern"
                value={chordId}
                onChange={(e) => {
                  clearPlaybackTimers();
                  setChordId(e.target.value);
                }}
                className="w-full rounded-lg border border-white/[0.09] bg-[#0b0d12] px-3.5 py-2 text-sm font-medium text-white transition-[border-color] duration-150 focus:border-red-500/70 focus:outline-none"
              >
                {CHORDS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Tuning selector */}
          <div className="min-w-[230px] flex-1">
            <label
              htmlFor="fb-tuning"
              className="mb-2 block text-xs font-medium text-slate-400"
            >
              Tuning
            </label>
            <select
              id="fb-tuning"
              value={tuningId}
              onChange={(e) => setTuningId(e.target.value)}
              className="w-full rounded-lg border border-white/[0.09] bg-[#0b0d12] px-3.5 py-2 text-sm font-medium text-white transition-[border-color] duration-150 focus:border-red-500/70 focus:outline-none"
            >
              {TUNINGS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Formula + Display Toggle + Play */}
      <section className="flex flex-wrap items-center justify-between gap-4 py-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {headingTitle}
          </h2>
          <div className="mt-2.5 flex flex-wrap items-center gap-4">
            {formulaNotes.map((item) => (
              <div key={`${item.note}-${item.interval}`} className="text-center">
                <div
                  className={`font-mono text-sm font-bold ${
                    item.isRoot ? "text-red-400" : "text-slate-100"
                  }`}
                >
                  {item.note}
                </div>
                <div className="font-mono text-[11px] text-slate-500">
                  {item.interval}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Notes / Intervals toggle */}
          <div className="inline-flex rounded-lg border border-white/[0.09] bg-white/[0.02] p-0.5">
            <button
              type="button"
              onClick={() => setDisplayMode("notes")}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150 ${
                displayMode === "notes"
                  ? "bg-red-800 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Notes
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode("intervals")}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150 ${
                displayMode === "intervals"
                  ? "bg-red-800 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Intervals
            </button>
          </div>

          {/* Play scale / chord button */}
          <button
            type="button"
            onClick={handlePlayPattern}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-[transform,background-color] duration-150 active:scale-[0.97] ${
              isPlaying
                ? "border border-white/[0.15] bg-white/[0.06] text-white hover:bg-white/[0.1]"
                : "bg-red-800 text-white hover:bg-red-700"
            }`}
          >
            {isPlaying ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>{mode === "scale" ? "Play scale" : "Play chord"}</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Interactive Fretboard (Fret 0 - 15) */}
      <section className="pt-6">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
              Root ({rootName})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-100" />
              {mode === "scale" ? "Scale note" : "Chord note"}
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Volume2 className="h-3.5 w-3.5" />
            Click any note to hear it
          </span>
        </div>

        <div className="overflow-x-auto pb-2">
          <div className="min-w-[820px]">
            {/* Fretboard body */}
            <div className="relative rounded-xl border border-white/[0.09] bg-gradient-to-b from-[#241710] via-[#1b110c] to-[#241710] py-2">
              {/* Inlay dots op de achtergrond */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-[42px_46px_repeat(15,minmax(0,1fr))]">
                <div />
                <div />
                {Array.from({ length: FRET_COUNT }, (_, i) => i + 1).map((fret) => (
                  <div
                    key={`inlay-${fret}`}
                    className="relative flex items-center justify-center border-r border-slate-400/35"
                  >
                    {SINGLE_INLAY_FRETS.has(fret) && (
                      <span className="h-3 w-3 rounded-full bg-amber-100/20" />
                    )}
                    {DOUBLE_INLAY_FRETS.has(fret) && (
                      <div className="flex h-full flex-col items-center justify-around py-8">
                        <span className="h-3 w-3 rounded-full bg-amber-100/25" />
                        <span className="h-3 w-3 rounded-full bg-amber-100/25" />
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* 6 snaren */}
              <div className="relative z-10 flex flex-col">
                {displayStrings.map((str) => (
                  <div
                    key={`string-${str.stringIndex}`}
                    className="relative grid h-11 grid-cols-[42px_46px_repeat(15,minmax(0,1fr))] items-center"
                  >
                    {/* Snaarlijn over frets 0..15 */}
                    <div
                      className="pointer-events-none absolute right-0 left-[42px] bg-gradient-to-r from-slate-300/75 via-slate-400/65 to-slate-300/75"
                      style={{ height: `${str.thicknessPx}px` }}
                    />

                    {/* Snaarnaam links */}
                    <div className="z-10 flex items-center justify-center font-mono text-sm font-bold text-slate-400">
                      {str.label}
                    </div>

                    {/* Open snaar (Fret 0) + Topkam (Nut) */}
                    {(() => {
                      const midi = str.openMidi;
                      const noteClass = ((midi % 12) + 12) % 12;
                      const match = intervalMap.get(noteClass);
                      const isRoot = match?.interval === 0;
                      const isActive = activeMidi === midi;

                      return (
                        <div className="relative z-10 flex h-full items-center justify-center border-r-[5px] border-amber-100/85">
                          {match && (
                            <button
                              type="button"
                              onClick={() => handlePlaySingleNote(midi)}
                              title={`${CHROMATIC_NOTES[noteClass]} (open string)`}
                              className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full font-mono text-xs font-extrabold shadow-md transition ${
                                isRoot
                                  ? "bg-red-800 text-white hover:bg-red-700"
                                  : "bg-slate-100 text-slate-950 hover:bg-white"
                              } ${isActive ? "scale-115 ring-3 ring-red-300" : ""}`}
                            >
                              {displayMode === "notes"
                                ? CHROMATIC_NOTES[noteClass]
                                : match.label}
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {/* Frets 1 t/m 15 */}
                    {Array.from({ length: FRET_COUNT }, (_, i) => i + 1).map((fret) => {
                      const midi = str.openMidi + fret;
                      const noteClass = ((midi % 12) + 12) % 12;
                      const match = intervalMap.get(noteClass);
                      const isRoot = match?.interval === 0;
                      const isActive = activeMidi === midi;

                      return (
                        <div
                          key={`s${str.stringIndex}-f${fret}`}
                          className="relative z-10 flex h-full items-center justify-center"
                        >
                          {match && (
                            <button
                              type="button"
                              onClick={() => handlePlaySingleNote(midi)}
                              title={`${CHROMATIC_NOTES[noteClass]} · Fret ${fret} (${match.label})`}
                              className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full font-mono text-xs font-extrabold shadow-md transition ${
                                isRoot
                                  ? "bg-red-800 text-white hover:bg-red-700"
                                  : "bg-slate-100 text-slate-950 hover:bg-white"
                              } ${isActive ? "scale-115 ring-3 ring-red-300" : ""}`}
                            >
                              {displayMode === "notes"
                                ? CHROMATIC_NOTES[noteClass]
                                : match.label}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Fret-nummers onderaan */}
            <div className="mt-2 grid grid-cols-[42px_46px_repeat(15,minmax(0,1fr))] text-center font-mono text-xs text-slate-500">
              <div />
              <div className="text-[10px] text-slate-600">0</div>
              {Array.from({ length: FRET_COUNT }, (_, i) => i + 1).map((fret) => (
                <div
                  key={`num-${fret}`}
                  className={
                    SINGLE_INLAY_FRETS.has(fret) || DOUBLE_INLAY_FRETS.has(fret)
                      ? "font-bold text-red-400/85"
                      : ""
                  }
                >
                  {fret}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
