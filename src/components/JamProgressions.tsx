"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Disc3,
  Grid3X3,
  Hand,
  Loader2,
  Music,
  Play,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { DrumMachine, ElectricPiano, Reverb, Soundfont } from "smplr";
import { CHROMATIC_NOTES } from "@/lib/fretboardData";
import {
  type ChordQuality,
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

type CompInstrumentId =
  | "wurlitzer"
  | "cp80"
  | "electric_guitar_clean"
  | "drawbar_organ";

interface CompInstrumentOption {
  id: CompInstrumentId;
  label: string;
}

const COMP_INSTRUMENTS: CompInstrumentOption[] = [
  { id: "wurlitzer", label: "Wurlitzer EP" },
  { id: "cp80", label: "Studio Piano" },
  { id: "electric_guitar_clean", label: "Clean Guitar" },
  { id: "drawbar_organ", label: "Hammond Organ" },
];

/**
 * Open studio voicings (spread across ~1.5 octaves) so chords sound lush and warm
 * instead of muddy root-position blocks, leaving midrange space for your Stratocaster.
 */
const STUDIO_VOICINGS: Record<ChordQuality, number[]> = {
  maj: [0, 7, 12, 16], // R, 5, R+8, 3+8
  min: [0, 7, 12, 15], // R, 5, R+8, b3+8
  "7": [0, 10, 16, 19], // R, b7, 3+8, 5+8 (classic blues/funk shell voicing)
  maj7: [0, 11, 16, 19], // R, 7, 3+8, 5+8
  m7: [0, 10, 15, 19], // R, b7, b3+8, 5+8
};

type PlayableInstrument = {
  start: (event: {
    note: number | string;
    time?: number;
    duration?: number;
    velocity?: number;
  }) => unknown;
  stop: () => void;
};

function humanizeTime(time: number, maxJitterSec = 0.006): number {
  return time + (Math.random() - 0.5) * maxJitterSec;
}

function humanizeVel(vel: number, spread = 8): number {
  return Math.max(
    25,
    Math.min(125, Math.round(vel + (Math.random() - 0.5) * spread))
  );
}

export function JamProgressions({
  onOpenScaleOnFretboard,
}: JamProgressionsProps) {
  const [keyIndex, setKeyIndex] = useState<number>(9); // A
  const [styleId, setStyleId] = useState<string>("12-bar-blues");
  const [bpm, setBpm] = useState<number>(92);
  const [compInstrument, setCompInstrument] =
    useState<CompInstrumentId>("wurlitzer");

  const [enableDrums, setEnableDrums] = useState(true);
  const [enableBass, setEnableBass] = useState(true);
  const [enableChords, setEnableChords] = useState(true);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingSamples, setIsLoadingSamples] = useState(false);
  const [samplesReady, setSamplesReady] = useState(false);
  const [currentBar, setCurrentBar] = useState<number>(0);
  const [currentBeat, setCurrentBeat] = useState<number>(0); // 0..3

  const style = useMemo(
    () => JAM_STYLES.find((s) => s.id === styleId) ?? JAM_STYLES[0],
    [styleId]
  );

  const liveConfigRef = useRef({
    keyIndex,
    style,
    bpm,
    enableDrums,
    enableBass,
    enableChords,
    compInstrument,
  });

  useEffect(() => {
    liveConfigRef.current = {
      keyIndex,
      style,
      bpm,
      enableDrums,
      enableBass,
      enableChords,
      compInstrument,
    };
  }, [
    keyIndex,
    style,
    bpm,
    enableDrums,
    enableBass,
    enableChords,
    compInstrument,
  ]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterBusRef = useRef<AudioNode | null>(null);
  const reverbRef = useRef<ReturnType<typeof Reverb> | null>(null);
  const schedulerIdRef = useRef<number | null>(null);
  const nextStepTimeRef = useRef<number>(0);
  const stepIndexRef = useRef<number>(0); // 8th-note steps (8 per bar)
  const tapTimesRef = useRef<number[]>([]);

  // Studio sample instruments
  const drumsRef = useRef<ReturnType<typeof DrumMachine> | null>(null);
  const drumMapRef = useRef<{
    kick: string;
    snare: string;
    hihatClosed: string;
    hihatOpen: string;
    crash: string;
  }>({
    kick: "kick",
    snare: "snare",
    hihatClosed: "hihat-close",
    hihatOpen: "hihat-open",
    crash: "crash",
  });
  const bassRef = useRef<ReturnType<typeof Soundfont> | null>(null);
  const compRef = useRef<PlayableInstrument | null>(null);
  const loadedCompIdRef = useRef<CompInstrumentId | null>(null);

  const ensureStudioAudioGraph = useCallback(() => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      // Studio master bus: warm low-shelf EQ -> gentle glue compressor -> destination
      const warmShelf = ctx.createBiquadFilter();
      warmShelf.type = "lowshelf";
      warmShelf.frequency.value = 95;
      warmShelf.gain.value = 2.5;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.18;

      warmShelf.connect(compressor);
      compressor.connect(ctx.destination);
      masterBusRef.current = warmShelf;
      reverbRef.current = Reverb(ctx);
    }

    const ctx = audioCtxRef.current;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return {
      ctx,
      destination: masterBusRef.current ?? ctx.destination,
      reverb: reverbRef.current,
    };
  }, []);

  const loadStudioSamples = useCallback(
    async (instrumentId: CompInstrumentId) => {
      const { ctx, destination, reverb } = ensureStudioAudioGraph();
      setIsLoadingSamples(true);

      try {
        const promises: Promise<unknown>[] = [];

        if (!drumsRef.current) {
          const dm = DrumMachine(ctx, {
            instrument: "LM-2",
            destination,
            volume: 102,
          });
          if (reverb) {
            dm.output.addEffect("reverb", reverb, 0.14);
          }
          drumsRef.current = dm;
          promises.push(
            dm.load.then(() => {
              const groups = dm.getGroupNames();
              const samples = dm.getSampleNames();
              const all = [...groups, ...samples];
              const pick = (patterns: string[], fallback: string) =>
                all.find((n) =>
                  patterns.some((p) => n.toLowerCase().includes(p))
                ) ?? fallback;

              const closedHat = pick(
                ["hihat-close", "closed", "chh", "hihat", "hat"],
                groups[2] ?? "hihat"
              );
              drumMapRef.current = {
                kick: pick(["kick", "bd", "bass"], groups[0] ?? "kick"),
                snare: pick(["snare", "sd"], groups[1] ?? "snare"),
                hihatClosed: closedHat,
                hihatOpen: pick(["hihat-open", "open", "ohh"], closedHat),
                crash: pick(["crash", "ride", "cymbal"], closedHat),
              };
            })
          );
        }

        if (!bassRef.current) {
          const b = Soundfont(ctx, {
            instrument: "electric_bass_finger",
            destination,
            volume: 112,
          });
          if (reverb) {
            b.output.addEffect("reverb", reverb, 0.06);
          }
          bassRef.current = b;
          promises.push(b.load);
        }

        if (!compRef.current || loadedCompIdRef.current !== instrumentId) {
          compRef.current?.stop();

          if (instrumentId === "wurlitzer") {
            const ep = ElectricPiano(ctx, {
              instrument: "WurlitzerEP200",
              destination,
              volume: 92,
            });
            if (reverb) ep.output.addEffect("reverb", reverb, 0.24);
            compRef.current = ep;
            promises.push(ep.load);
          } else if (instrumentId === "cp80") {
            const ep = ElectricPiano(ctx, {
              instrument: "CP80",
              destination,
              volume: 90,
            });
            if (reverb) ep.output.addEffect("reverb", reverb, 0.28);
            compRef.current = ep;
            promises.push(ep.load);
          } else {
            const sf = Soundfont(ctx, {
              instrument: instrumentId,
              destination,
              volume: instrumentId === "drawbar_organ" ? 74 : 92,
            });
            if (reverb) sf.output.addEffect("reverb", reverb, 0.24);
            compRef.current = sf;
            promises.push(sf.load);
          }

          loadedCompIdRef.current = instrumentId;
        }

        await Promise.all(promises);
        setSamplesReady(true);
      } catch (err) {
        console.warn("Could not load studio samples, using fallback:", err);
      } finally {
        setIsLoadingSamples(false);
      }
    },
    [ensureStudioAudioGraph]
  );

  // Live-switch comping instrument without stopping the groove
  useEffect(() => {
    if (samplesReady && loadedCompIdRef.current !== compInstrument) {
      void loadStudioSamples(compInstrument);
    }
  }, [compInstrument, samplesReady, loadStudioSamples]);

  const stopPlayback = useCallback(() => {
    if (schedulerIdRef.current !== null) {
      window.clearInterval(schedulerIdRef.current);
      schedulerIdRef.current = null;
    }
    bassRef.current?.stop();
    compRef.current?.stop();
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
    const nextBarIndex = (barIndex + 1) % totalBars;
    const stepInBar = step % 8; // 0..7 (8th notes)
    const beatInBar = Math.floor(stepInBar / 2); // 0..3
    const bar = cfg.style.bars[barIndex];
    const nextBar = cfg.style.bars[nextBarIndex];

    const chordRootClass = (cfg.keyIndex + bar.degreeOffset) % 12;
    const nextRootClass = (cfg.keyIndex + nextBar.degreeOffset) % 12;
    // Keep bass in sweet E1 (28) .. D#2 (39) electric bass register
    const bassMidi = chordRootClass >= 4 ? 24 + chordRootClass : 36 + chordRootClass;
    const nextBassMidi =
      nextRootClass >= 4 ? 24 + nextRootClass : 36 + nextRootClass;
    // Keep comping root around C3..B3 (48..59)
    const chordMidi = 48 + chordRootClass;
    const eighthSec = 60 / cfg.bpm / 2;
    const isPhraseStart = barIndex % 4 === 0 && stepInBar === 0;
    const isPhraseEnd = barIndex % 4 === 3 && stepInBar === 7;

    // Synced UI update
    if (stepInBar % 2 === 0) {
      const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
      window.setTimeout(() => {
        setCurrentBar(barIndex);
        setCurrentBeat(beatInBar);
      }, delayMs);
    }

    // -----------------------------------------------------------------------
    // 1. STUDIO DRUMS (humanized velocity, ghost snares, open hat & crash)
    // -----------------------------------------------------------------------
    if (cfg.enableDrums) {
      const dm = drumsRef.current;
      const dMap = drumMapRef.current;
      const hit = (
        sample: string,
        vel: number,
        fallback: () => void,
        t = time
      ) => {
        if (dm) {
          dm.start({
            note: sample,
            time: humanizeTime(t, 0.005),
            velocity: humanizeVel(vel, 9),
          });
        } else {
          fallback();
        }
      };

      if (isPhraseStart) {
        hit(dMap.crash, 74, () => playHiHat(ctx, time, 0.14));
      } else if (isPhraseEnd) {
        hit(dMap.hihatOpen, 70, () => playHiHat(ctx, time, 0.13));
      } else {
        const hatVel =
          stepInBar === 0 || stepInBar === 4
            ? 74
            : stepInBar === 2 || stepInBar === 6
              ? 64
              : 44;
        hit(dMap.hihatClosed, hatVel, () =>
          playHiHat(ctx, time, stepInBar % 2 === 0 ? 0.1 : 0.05)
        );
      }

      if (cfg.style.groove === "funk") {
        if (stepInBar === 0) hit(dMap.kick, 114, () => playKick(ctx, time, 0.48));
        if (stepInBar === 3 || stepInBar === 5)
          hit(dMap.kick, 96, () => playKick(ctx, time, 0.38));
        if (stepInBar === 2 || stepInBar === 6)
          hit(dMap.snare, 102, () => playSnare(ctx, time, 0.3));
        // Funk ghost snare for pocket feel
        if (stepInBar === 7)
          hit(dMap.snare, 42, () => playSnare(ctx, time, 0.1));
      } else if (cfg.style.groove === "rock") {
        if (stepInBar === 0 || stepInBar === 4)
          hit(dMap.kick, 116, () => playKick(ctx, time, 0.5));
        if (stepInBar === 5)
          hit(dMap.kick, 92, () => playKick(ctx, time, 0.36));
        if (stepInBar === 2 || stepInBar === 6)
          hit(dMap.snare, 108, () => playSnare(ctx, time, 0.32));
        if (isPhraseEnd)
          hit(dMap.snare, 78, () => playSnare(ctx, time, 0.22));
      } else if (cfg.style.groove === "blues" || cfg.style.groove === "jazz") {
        if (stepInBar === 0 || stepInBar === 4)
          hit(dMap.kick, 98, () => playKick(ctx, time, 0.42));
        if (stepInBar === 2 || stepInBar === 6)
          hit(dMap.snare, 86, () => playSnare(ctx, time, 0.24));
        if (stepInBar === 5 && barIndex % 2 === 1)
          hit(dMap.snare, 38, () => playSnare(ctx, time, 0.09));
      } else {
        // Pop / Ballad
        if (stepInBar === 0) hit(dMap.kick, 104, () => playKick(ctx, time, 0.44));
        if (stepInBar === 4 || (cfg.style.groove === "pop" && stepInBar === 5))
          hit(dMap.kick, 88, () => playKick(ctx, time, 0.34));
        if (stepInBar === 2 || stepInBar === 6)
          hit(dMap.snare, 92, () => playSnare(ctx, time, 0.26));
      }
    }

    // -----------------------------------------------------------------------
    // 2. GENRE-AUTHENTIC ELECTRIC BASSLINE
    // -----------------------------------------------------------------------
    if (cfg.enableBass) {
      const bassNote = (midi: number, duration: number, vel: number) => {
        if (bassRef.current) {
          bassRef.current.start({
            note: midi,
            time: humanizeTime(time, 0.006),
            duration,
            velocity: humanizeVel(vel, 8),
          });
        } else {
          playBassNote(ctx, midi, time, duration, vel / 360);
        }
      };

      const thirdOffset =
        bar.quality === "min" || bar.quality === "m7" ? 3 : 4;
      // Chromatic approach note 1 semitone below or above next bar's root
      const approachMidi =
        nextBassMidi > bassMidi ? nextBassMidi - 1 : nextBassMidi + 1;

      if (cfg.style.groove === "blues") {
        // Classic walking/shuffle blues bassline
        if (stepInBar === 0) bassNote(bassMidi, eighthSec * 1.8, 108);
        else if (stepInBar === 2)
          bassNote(bassMidi + thirdOffset, eighthSec * 1.7, 94);
        else if (stepInBar === 4) bassNote(bassMidi + 7, eighthSec * 1.7, 98);
        else if (stepInBar === 6)
          bassNote(
            barIndex === nextBarIndex ? bassMidi + 9 : approachMidi,
            eighthSec * 1.7,
            92
          );
      } else if (cfg.style.groove === "jazz") {
        // Smooth 4-beat walking jazz bass
        if (stepInBar === 0) bassNote(bassMidi, eighthSec * 1.9, 104);
        else if (stepInBar === 2)
          bassNote(bassMidi + thirdOffset, eighthSec * 1.85, 92);
        else if (stepInBar === 4) bassNote(bassMidi + 7, eighthSec * 1.85, 96);
        else if (stepInBar === 6) bassNote(approachMidi, eighthSec * 1.85, 94);
      } else if (cfg.style.groove === "rock") {
        // Driving 8th-note rock bass with dynamics
        if (stepInBar === 0) bassNote(bassMidi, eighthSec * 1.4, 112);
        else if (stepInBar === 2 || stepInBar === 3)
          bassNote(bassMidi, eighthSec * 0.9, 86);
        else if (stepInBar === 4) bassNote(bassMidi + 7, eighthSec * 1.4, 100);
        else if (stepInBar === 6) bassNote(bassMidi + 5, eighthSec * 0.95, 92);
        else if (stepInBar === 7) bassNote(approachMidi, eighthSec * 0.85, 88);
      } else if (cfg.style.groove === "funk") {
        // Syncopated funk pocket with octave pops
        if (stepInBar === 0) bassNote(bassMidi, eighthSec * 1.1, 112);
        else if (stepInBar === 3) bassNote(bassMidi + 12, eighthSec * 0.65, 96);
        else if (stepInBar === 5) bassNote(bassMidi + 7, eighthSec * 0.75, 92);
        else if (stepInBar === 6) bassNote(bassMidi + 10, eighthSec * 0.75, 88);
      } else {
        // Pop / Ballad warm groove
        if (stepInBar === 0) bassNote(bassMidi, eighthSec * 3.2, 104);
        else if (stepInBar === 4) bassNote(bassMidi + 7, eighthSec * 2.4, 90);
        else if (stepInBar === 7) bassNote(approachMidi, eighthSec * 0.9, 84);
      }
    }

    // -----------------------------------------------------------------------
    // 3. STUDIO COMPING CHORDS (Spread voicings + strum + groove rhythm)
    // -----------------------------------------------------------------------
    if (cfg.enableChords) {
      const strumChord = (duration: number, vel: number, strumSpread = 0.016) => {
        const voicing = STUDIO_VOICINGS[bar.quality];
        if (compRef.current) {
          voicing.forEach((semi, idx) => {
            compRef.current?.start({
              note: chordMidi + semi,
              time: humanizeTime(time + idx * strumSpread, 0.004),
              duration,
              velocity: humanizeVel(Math.max(46, vel - idx * 3), 8),
            });
          });
        } else {
          playChordStrum(ctx, chordMidi, bar.quality, time, duration, 0.1);
        }
      };

      if (cfg.style.groove === "funk") {
        // Crisp syncopated funk chord stabs
        if (stepInBar === 0) strumChord(eighthSec * 0.9, 88, 0.01);
        else if (stepInBar === 3) strumChord(eighthSec * 0.7, 78, 0.008);
        else if (stepInBar === 6) strumChord(eighthSec * 0.85, 82, 0.01);
      } else if (cfg.style.groove === "blues") {
        // Laid-back blues shuffle comping
        if (stepInBar === 0) strumChord(eighthSec * 2.4, 82, 0.018);
        else if (stepInBar === 3) strumChord(eighthSec * 1.1, 68, 0.012);
        else if (stepInBar === 6) strumChord(eighthSec * 1.5, 74, 0.014);
      } else if (cfg.style.groove === "jazz") {
        // Syncopated jazz comping
        if (stepInBar === 0) strumChord(eighthSec * 2.2, 78, 0.02);
        else if (stepInBar === 5) strumChord(eighthSec * 2.1, 72, 0.018);
      } else if (cfg.style.groove === "rock") {
        // Punchy rock rhythm hits
        if (stepInBar === 0) strumChord(eighthSec * 2.8, 90, 0.012);
        else if (stepInBar === 3) strumChord(eighthSec * 1.4, 78, 0.01);
        else if (stepInBar === 6) strumChord(eighthSec * 1.6, 82, 0.012);
      } else {
        // Pop / Ballad warm sustained pads
        if (stepInBar === 0) strumChord(eighthSec * 3.8, 82, 0.024);
        else if (stepInBar === 4) strumChord(eighthSec * 3.4, 72, 0.02);
      }
    }
  }

  async function startPlayback() {
    const { ctx } = ensureStudioAudioGraph();
    if (!samplesReady) {
      await loadStudioSamples(compInstrument);
    }

    stepIndexRef.current = 0;
    nextStepTimeRef.current = ctx.currentTime + 0.08;
    setIsPlaying(true);

    schedulerIdRef.current = window.setInterval(() => {
      if (!audioCtxRef.current) return;
      const now = audioCtxRef.current.currentTime;
      const lookaheadSec = 0.14;

      while (nextStepTimeRef.current < now + lookaheadSec) {
        const cfg = liveConfigRef.current;
        const step = stepIndexRef.current;
        const isSwingStyle =
          cfg.style.groove === "blues" || cfg.style.groove === "jazz";
        const eighthSec = 60 / cfg.bpm / 2;
        const swingOffset = isSwingStyle && step % 2 === 1 ? eighthSec * 0.24 : 0;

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
    setCurrentBeat(0);
    stepIndexRef.current = 0;
  }

  function handleTapTempo() {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-5);

    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) {
        sum += recent[i] - recent[i - 1];
      }
      const avgMs = sum / (recent.length - 1);
      const calculatedBpm = Math.round(60000 / avgMs);
      setBpm(Math.max(55, Math.min(180, calculatedBpm)));
    }
  }

  const activeBarData = style.bars[currentBar % style.bars.length];
  const nextBarData = style.bars[(currentBar + 1) % style.bars.length];
  const activeChordName = formatChordName(keyIndex, activeBarData);
  const nextChordName = formatChordName(keyIndex, nextBarData);

  return (
    <div className="space-y-6">
      {/* Controls: Key, Style, Instrument, Play/Stop, Tempo, Mixer */}
      <div className="space-y-5 rounded-2xl border border-slate-800 bg-[#13161d] p-5 shadow-xl">
        {/* Key */}
        <div>
          <label className="mb-2 block text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Key
          </label>
          <div className="flex flex-wrap gap-1.5">
            {CHROMATIC_NOTES.map((note, idx) => (
              <button
                key={note}
                type="button"
                onClick={() => setKeyIndex(idx)}
                className={`min-w-[38px] cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                  keyIndex === idx
                    ? "border-red-600 bg-red-800 text-white"
                    : "border-slate-800 bg-[#0b0d12] text-slate-400 hover:border-slate-600 hover:text-white"
                }`}
              >
                {note}
              </button>
            ))}
          </div>
        </div>

        {/* Style / Progression */}
        <div>
          <label className="mb-2 block text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Style & Groove
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {JAM_STYLES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleStyleChange(item.id)}
                className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                  styleId === item.id
                    ? "border-red-600 bg-red-800/15"
                    : "border-slate-800 bg-[#0b0d12] hover:border-slate-600"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-extrabold ${
                      styleId === item.id ? "text-red-300" : "text-white"
                    }`}
                  >
                    {item.name}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {item.defaultBpm} BPM
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-400">
                  {item.description}
                </p>
              </button>
            ))}
          </div>
        </div>

        {/* Instrument selector + Transport + Mixer */}
        <div className="space-y-4 border-t border-slate-800 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              Comping Instrument:
            </span>
            <div className="inline-flex flex-wrap rounded-lg border border-slate-800 bg-[#0b0d12] p-0.5">
              {COMP_INSTRUMENTS.map((inst) => (
                <button
                  key={inst.id}
                  type="button"
                  onClick={() => setCompInstrument(inst.id)}
                  className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-bold transition ${
                    compInstrument === inst.id
                      ? "bg-red-800 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {inst.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            {/* Play/Stop + Tempo + Tap */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isLoadingSamples}
                onClick={() => {
                  if (isPlaying) stopPlayback();
                  else void startPlayback();
                }}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-6 py-3 text-sm font-extrabold tracking-wide uppercase transition disabled:opacity-60 ${
                  isPlaying
                    ? "bg-red-900 text-white hover:bg-red-800"
                    : "bg-red-800 text-white shadow-[0_0_24px_rgba(153,27,27,0.4)] hover:bg-red-700"
                }`}
              >
                {isLoadingSamples ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading Band...</span>
                  </>
                ) : isPlaying ? (
                  <>
                    <Square className="h-4 w-4 fill-current" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    <span>Start Jam</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-[#0b0d12] px-3.5 py-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase">
                  Tempo
                </span>
                <input
                  type="range"
                  min={55}
                  max={180}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="w-24 accent-red-600 sm:w-32"
                />
                <span className="w-16 font-mono text-xs font-bold text-red-400">
                  {bpm} BPM
                </span>
              </div>

              <button
                type="button"
                onClick={handleTapTempo}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0d12] px-3.5 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-red-600 hover:text-white"
              >
                <Hand className="h-3.5 w-3.5" />
                <span>Tap</span>
              </button>
            </div>

            {/* Band Mixer Toggles */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                {
                  label: "Drums",
                  active: enableDrums,
                  toggle: () => setEnableDrums((v) => !v),
                },
                {
                  label: "Bass",
                  active: enableBass,
                  toggle: () => setEnableBass((v) => !v),
                },
                {
                  label: "Chords",
                  active: enableChords,
                  toggle: () => setEnableChords((v) => !v),
                },
              ].map((track) => (
                <button
                  key={track.label}
                  type="button"
                  onClick={track.toggle}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    track.active
                      ? "border-red-600/50 bg-red-800/15 text-red-200"
                      : "border-slate-800 bg-[#0b0d12] text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {track.active ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                  <span>{track.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Live Chord Switcher + Progression Grid */}
      <div className="rounded-2xl border border-slate-800 bg-[#13161d] p-5 shadow-xl">
        <div className="mb-5 flex flex-col items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0b0d12] p-5 sm:flex-row">
          <div className="text-center sm:text-left">
            <div className="text-[11px] font-bold tracking-widest text-slate-500 uppercase">
              Now Playing (Bar {(currentBar % style.bars.length) + 1} of{" "}
              {style.bars.length})
            </div>
            <div className="mt-1 flex items-baseline justify-center gap-3 sm:justify-start">
              <span className="text-5xl font-black tracking-tight text-red-400">
                {activeChordName}
              </span>
              <span className="font-mono text-sm font-bold text-slate-400">
                {activeBarData.roman}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2">
            <span className="text-[10px] font-bold tracking-widest text-slate-500 uppercase">
              Beat
            </span>
            <div className="flex items-center gap-2.5">
              {[0, 1, 2, 3].map((b) => (
                <div
                  key={b}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border font-mono text-xs font-bold transition ${
                    isPlaying && currentBeat === b
                      ? b === 0
                        ? "scale-110 border-red-400 bg-red-700 text-white shadow-[0_0_16px_rgba(185,28,28,0.6)]"
                        : "scale-105 border-red-500 bg-red-800/30 text-red-200"
                      : "border-slate-800 bg-[#13161d] text-slate-500"
                  }`}
                >
                  {b + 1}
                </div>
              ))}
            </div>
          </div>

          <div className="text-center sm:text-right">
            <div className="text-[11px] font-bold tracking-widest text-slate-500 uppercase">
              Next Bar
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-300">
              {nextChordName}
            </div>
            <div className="font-mono text-xs text-slate-500">
              {nextBarData.roman}
            </div>
          </div>
        </div>

        <div>
          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
            <Disc3
              className={`h-4 w-4 text-red-400 ${isPlaying ? "animate-spin" : ""}`}
            />
            <span>
              Chord Progression in {CHROMATIC_NOTES[keyIndex]} ({style.name})
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {style.bars.map((bar, idx) => {
              const chordLabel = formatChordName(keyIndex, bar);
              const isCurrent =
                isPlaying && currentBar % style.bars.length === idx;

              return (
                <div
                  key={`${style.id}-${idx}`}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-3 transition ${
                    isCurrent
                      ? "border-red-500 bg-red-800/20 shadow-[0_0_18px_rgba(153,27,27,0.3)]"
                      : "border-slate-800 bg-[#0b0d12]"
                  }`}
                >
                  <div>
                    <span className="block font-mono text-[10px] text-slate-500">
                      Bar {idx + 1}
                    </span>
                    <span
                      className={`text-lg font-extrabold ${
                        isCurrent ? "text-red-300" : "text-white"
                      }`}
                    >
                      {chordLabel}
                    </span>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${
                      isCurrent
                        ? "bg-red-800 text-white"
                        : "bg-slate-800/80 text-slate-400"
                    }`}
                  >
                    {bar.roman}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recommended Solo Scales */}
      <div className="rounded-2xl border border-slate-800 bg-[#13161d] p-5 shadow-xl">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-red-400 uppercase">
          <Music className="h-4 w-4" />
          <span>Recommended Scales to Solo Over This Progression</span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {style.recommendedScales.map((rec) => {
            const targetRoot = (keyIndex + (rec.rootOffset ?? 0)) % 12;
            const scaleName = `${CHROMATIC_NOTES[targetRoot]} ${rec.label}`;
            return (
              <div
                key={`${rec.scaleId}-${rec.label}`}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0b0d12] p-4"
              >
                <div>
                  <div className="text-sm font-extrabold text-white">
                    {scaleName}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    {rec.tip}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onOpenScaleOnFretboard(targetRoot, rec.scaleId)
                  }
                  className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-red-600/40 bg-red-800/15 px-3 py-2 text-xs font-bold text-red-300 transition hover:bg-red-800 hover:text-white"
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                  <span>Open on Fretboard</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
