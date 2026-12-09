"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Disc3,
  Grid3X3,
  Hand,
  Music,
  Play,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { CHROMATIC_NOTES } from "@/lib/fretboardData";
import {
  JAM_STYLES,
  formatChordName,
  playBassNote,
  playChordStrum,
  playHiHat,
  playKick,
  playSnare,
} from "@/lib/jamData";

interface JamProgressionsProps {
  onOpenScaleOnFretboard: (rootIndex: number, scaleId: string) => void;
}

export function JamProgressions({
  onOpenScaleOnFretboard,
}: JamProgressionsProps) {
  const [keyIndex, setKeyIndex] = useState<number>(9); // A
  const [styleId, setStyleId] = useState<string>("12-bar-blues");
  const [bpm, setBpm] = useState<number>(92);

  const [enableDrums, setEnableDrums] = useState(true);
  const [enableBass, setEnableBass] = useState(true);
  const [enableChords, setEnableChords] = useState(true);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentBar, setCurrentBar] = useState<number>(0);
  const [currentBeat, setCurrentBeat] = useState<number>(0); // 0..3

  const style = useMemo(
    () => JAM_STYLES.find((s) => s.id === styleId) ?? JAM_STYLES[0],
    [styleId]
  );

  // Refs zodat live aanpassingen tijdens spelen direct doorkomen zonder hapering
  const liveConfigRef = useRef({
    keyIndex,
    style,
    bpm,
    enableDrums,
    enableBass,
    enableChords,
  });

  useEffect(() => {
    liveConfigRef.current = {
      keyIndex,
      style,
      bpm,
      enableDrums,
      enableBass,
      enableChords,
    };
  }, [keyIndex, style, bpm, enableDrums, enableBass, enableChords]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const schedulerIdRef = useRef<number | null>(null);
  const nextStepTimeRef = useRef<number>(0);
  const stepIndexRef = useRef<number>(0); // 8e noten: 8 steps per maat
  const tapTimesRef = useRef<number[]>([]);

  const stopPlayback = useCallback(() => {
    if (schedulerIdRef.current !== null) {
      window.clearInterval(schedulerIdRef.current);
      schedulerIdRef.current = null;
    }
    setIsPlaying(false);
    setCurrentBar(0);
    setCurrentBeat(0);
    stepIndexRef.current = 0;
  }, []);

  useEffect(() => {
    return () => {
      stopPlayback();
      audioCtxRef.current?.close().catch(() => {});
    };
  }, [stopPlayback]);

  function scheduleEighthNote(ctx: AudioContext, step: number, time: number) {
    const cfg = liveConfigRef.current;
    const totalBars = cfg.style.bars.length;
    const barIndex = Math.floor(step / 8) % totalBars;
    const stepInBar = step % 8; // 0..7 (8e noten in een 4/4 maat)
    const beatInBar = Math.floor(stepInBar / 2); // 0..3
    const bar = cfg.style.bars[barIndex];

    const chordRootClass = (cfg.keyIndex + bar.degreeOffset) % 12;
    const bassMidi = 36 + chordRootClass; // C2..B2 bereik
    const chordMidi = 48 + chordRootClass; // C3..B3 bereik
    const eighthSec = 60 / cfg.bpm / 2;

    // UI-update synchroon met de tel
    if (stepInBar % 2 === 0) {
      const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
      window.setTimeout(() => {
        setCurrentBar(barIndex);
        setCurrentBeat(beatInBar);
      }, delayMs);
    }

    // 1. Drums
    if (cfg.enableDrums) {
      playHiHat(ctx, time, stepInBar % 2 === 0 ? 0.11 : 0.06);

      if (cfg.style.groove === "funk") {
        if (stepInBar === 0 || stepInBar === 3 || stepInBar === 5) {
          playKick(ctx, time, 0.46);
        }
        if (stepInBar === 2 || stepInBar === 6) {
          playSnare(ctx, time, 0.3);
        }
      } else if (cfg.style.groove === "rock") {
        if (stepInBar === 0 || stepInBar === 4 || stepInBar === 5) {
          playKick(ctx, time, 0.48);
        }
        if (stepInBar === 2 || stepInBar === 6) {
          playSnare(ctx, time, 0.32);
        }
      } else {
        // Blues, pop, ballad, jazz
        if (stepInBar === 0 || stepInBar === 4) {
          playKick(ctx, time, 0.44);
        }
        if (stepInBar === 2 || stepInBar === 6) {
          playSnare(ctx, time, 0.26);
        }
      }
    }

    // 2. Baslijn
    if (cfg.enableBass) {
      if (stepInBar === 0) {
        playBassNote(ctx, bassMidi, time, eighthSec * 1.9, 0.3);
      } else if (stepInBar === 4) {
        // Kwint op tel 3 voor natuurlijke beweging
        playBassNote(ctx, bassMidi + 7, time, eighthSec * 1.6, 0.24);
      } else if (
        (cfg.style.groove === "blues" || cfg.style.groove === "rock") &&
        stepInBar === 6
      ) {
        playBassNote(ctx, bassMidi + 5, time, eighthSec * 1.2, 0.2);
      } else if (cfg.style.groove === "funk" && stepInBar === 3) {
        playBassNote(ctx, bassMidi + 12, time, eighthSec * 0.9, 0.22);
      }
    }

    // 3. Akkoorden
    if (cfg.enableChords) {
      if (stepInBar === 0) {
        playChordStrum(ctx, chordMidi, bar.quality, time, eighthSec * 3.6, 0.11);
      } else if (
        cfg.style.groove === "funk" &&
        (stepInBar === 3 || stepInBar === 6)
      ) {
        playChordStrum(ctx, chordMidi, bar.quality, time, eighthSec * 1.2, 0.09);
      } else if (
        (cfg.style.groove === "blues" || cfg.style.groove === "pop") &&
        stepInBar === 4
      ) {
        playChordStrum(ctx, chordMidi, bar.quality, time, eighthSec * 3.2, 0.085);
      }
    }
  }

  function startPlayback() {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    stepIndexRef.current = 0;
    nextStepTimeRef.current = ctx.currentTime + 0.06;
    setIsPlaying(true);

    schedulerIdRef.current = window.setInterval(() => {
      if (!audioCtxRef.current) return;
      const now = audioCtxRef.current.currentTime;
      const lookaheadSec = 0.14;

      while (nextStepTimeRef.current < now + lookaheadSec) {
        const cfg = liveConfigRef.current;
        const step = stepIndexRef.current;
        // Subtiele swing voor blues & jazz op de off-beat 8e noten
        const isSwingStyle =
          cfg.style.groove === "blues" || cfg.style.groove === "jazz";
        const eighthSec = 60 / cfg.bpm / 2;
        const swingOffset = isSwingStyle && step % 2 === 1 ? eighthSec * 0.22 : 0;

        scheduleEighthNote(
          audioCtxRef.current,
          step,
          nextStepTimeRef.current + swingOffset
        );

        nextStepTimeRef.current += eighthSec;
        stepIndexRef.current += 1;
      }
    }, 25);
  }

  function handleStyleChange(newStyleId: string) {
    setStyleId(newStyleId);
    const found = JAM_STYLES.find((s) => s.id === newStyleId);
    if (found) {
      setBpm(found.defaultBpm);
    }
    setCurrentBar(0);
    stepIndexRef.current = 0;
  }

  function handleTapTempo() {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-5);

    if (recent.length >= 2) {
      let totalDiff = 0;
      for (let i = 1; i < recent.length; i++) {
        totalDiff += recent[i] - recent[i - 1];
      }
      const avgMs = totalDiff / (recent.length - 1);
      const computed = Math.round(60000 / avgMs);
      setBpm(Math.max(60, Math.min(160, computed)));
    }
  }

  const activeBarObj = style.bars[currentBar % style.bars.length];
  const nextBarObj = style.bars[(currentBar + 1) % style.bars.length];
  const currentChordLabel = formatChordName(keyIndex, activeBarObj);
  const nextChordLabel = formatChordName(keyIndex, nextBarObj);

  return (
    <div className="space-y-6">
      {/* Bediening: Toonsoort, Stijl, BPM & Mix */}
      <section className="rounded-2xl border border-slate-800 bg-[#12161e] p-5 shadow-lg">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          {/* Key */}
          <div className="md:col-span-2">
            <label
              htmlFor="jam-key"
              className="mb-1.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
            >
              Key
            </label>
            <select
              id="jam-key"
              value={keyIndex}
              onChange={(e) => setKeyIndex(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-700 bg-[#0b0e14] px-3 py-2.5 text-sm font-bold text-white focus:border-red-500 focus:outline-none"
            >
              {CHROMATIC_NOTES.map((note, idx) => (
                <option key={note} value={idx}>
                  {note}
                </option>
              ))}
            </select>
          </div>

          {/* Style / Progression */}
          <div className="md:col-span-6">
            <label
              htmlFor="jam-style"
              className="mb-1.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
            >
              Style & Progression
            </label>
            <select
              id="jam-style"
              value={styleId}
              onChange={(e) => handleStyleChange(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0b0e14] px-3.5 py-2.5 text-sm font-semibold text-white focus:border-red-500 focus:outline-none"
            >
              {JAM_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Start / Stop knop */}
          <div className="md:col-span-4">
            <button
              type="button"
              onClick={isPlaying ? stopPlayback : startPlayback}
              className={`inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold tracking-wide uppercase transition ${
                isPlaying
                  ? "border border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700"
                  : "bg-red-800 text-white hover:bg-red-700"
              }`}
            >
              {isPlaying ? (
                <>
                  <Square className="h-4 w-4 fill-current" />
                  Stop Jam
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  Start Backing Track
                </>
              )}
            </button>
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-400">{style.description}</p>

        {/* BPM + Tap Tempo + Instrument Toggles */}
        <div className="mt-4 flex flex-col gap-4 border-t border-slate-800/80 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 items-center gap-3">
            <span className="w-20 font-mono text-sm font-extrabold text-red-400">
              {bpm} BPM
            </span>
            <input
              type="range"
              min={60}
              max={160}
              step={1}
              value={bpm}
              aria-label="Tempo in BPM"
              onChange={(e) => setBpm(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer"
            />
            <button
              type="button"
              onClick={handleTapTempo}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0b0e14] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-red-500/60 hover:text-red-300"
            >
              <Hand className="h-3.5 w-3.5 text-red-400" />
              Tap
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { label: "Drums", active: enableDrums, toggle: () => setEnableDrums((v) => !v) },
                { label: "Bass", active: enableBass, toggle: () => setEnableBass((v) => !v) },
                { label: "Chords", active: enableChords, toggle: () => setEnableChords((v) => !v) },
              ] as const
            ).map((track) => (
              <button
                key={track.label}
                type="button"
                onClick={track.toggle}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  track.active
                    ? "border-red-500/50 bg-red-600/15 text-red-300"
                    : "border-slate-800 bg-[#0b0e14] text-slate-500"
                }`}
              >
                {track.active ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                {track.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Live Stage Display: Huidig Akkoord + Beat LED's */}
      <section className="rounded-2xl border-2 border-slate-800 bg-gradient-to-b from-[#131924] to-[#0a0d13] p-6 shadow-[inset_0_0_32px_rgba(220,38,38,0.1)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-xs font-bold tracking-[0.15em] text-red-400 uppercase">
            <Disc3 className={`h-4 w-4 ${isPlaying ? "animate-spin" : ""}`} />
            Now Playing · Bar {currentBar + 1} of {style.bars.length}
          </span>
          <span className="rounded-md border border-slate-800 bg-[#0b0e14] px-3 py-1 text-xs text-slate-300">
            Next:{" "}
            <strong className="font-mono text-red-300">{nextChordLabel}</strong>
          </span>
        </div>

        <div className="my-6 flex flex-col items-center justify-center">
          <div className="font-mono text-6xl font-extrabold tracking-tight text-red-400 drop-shadow-[0_0_24px_rgba(220,38,38,0.38)] sm:text-7xl">
            {currentChordLabel}
          </div>
          <div className="mt-1 font-mono text-sm text-slate-400">
            Degree: {activeBarObj.roman} · Key of {CHROMATIC_NOTES[keyIndex]}
          </div>

          {/* 4 Beat LED's */}
          <div className="mt-5 flex items-center gap-3">
            {[0, 1, 2, 3].map((beat) => {
              const isLit = isPlaying && currentBeat === beat;
              return (
                <div
                  key={beat}
                  className={`flex h-8 w-8 items-center justify-center rounded-full border font-mono text-xs font-bold transition ${
                    isLit
                      ? beat === 0
                        ? "border-red-500 bg-red-800 text-white shadow-[0_0_14px_#991b1b]"
                        : "border-red-500/70 bg-red-600/30 text-red-200"
                      : "border-slate-800 bg-[#0b0e14] text-slate-600"
                  }`}
                >
                  {beat + 1}
                </div>
              );
            })}
          </div>
        </div>

        {/* Akkoordenschema grid */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {style.bars.map((bar, idx) => {
            const label = formatChordName(keyIndex, bar);
            const isCurrent = isPlaying && currentBar === idx;
            return (
              <div
                key={`bar-${idx}`}
                className={`rounded-xl border px-3 py-3 text-center transition ${
                  isCurrent
                    ? "border-red-500 bg-red-600/20 shadow-[0_0_16px_rgba(220,38,38,0.25)]"
                    : "border-slate-800 bg-[#0c0f15]"
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                  <span>Bar {idx + 1}</span>
                  <span>{bar.roman}</span>
                </div>
                <div
                  className={`mt-1 font-mono text-xl font-extrabold ${
                    isCurrent ? "text-red-300" : "text-slate-200"
                  }`}
                >
                  {label}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recommended Solo Scales with direct Fretboard link */}
      <section className="rounded-2xl border border-slate-800 bg-[#12161e] p-5">
        <div className="mb-3.5 flex items-center gap-2 text-xs font-bold tracking-[0.15em] text-red-400 uppercase">
          <Music className="h-4 w-4" />
          Recommended Scales for Soloing
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {style.recommendedScales.map((rec) => {
            const scaleRoot = (keyIndex + (rec.rootOffset ?? 0)) % 12;
            const fullName = `${CHROMATIC_NOTES[scaleRoot]} ${rec.label}`;
            return (
              <div
                key={`${rec.scaleId}-${scaleRoot}`}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0b0e14] p-4"
              >
                <div>
                  <div className="text-base font-bold text-white">{fullName}</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    {rec.tip}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenScaleOnFretboard(scaleRoot, rec.scaleId)}
                  className="mt-4 inline-flex cursor-pointer items-center justify-between rounded-lg border border-red-500/40 bg-red-600/15 px-3 py-2 text-xs font-bold text-red-300 transition hover:bg-red-600/25"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Grid3X3 className="h-3.5 w-3.5" />
                    Open on Fretboard
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
