"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Disc3,
  Grid3X3,
  Hand,
  Loader2,
  Mic,
  MicOff,
  Music,
  Play,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Scribble, WAITING } from "@/components/cd/Scribble";
import { settled } from "@/lib/cloudSync";
import { SYNCED } from "@/lib/syncKeys";
import type {
  JamCoachFeedback,
  JamSessionSummary,
} from "@/app/api/jam-feedback/route";
import { detectPitch } from "@/lib/audioAnalysis";
import { CHROMATIC_NOTES, SCALES } from "@/lib/fretboardData";
import {
  CHORD_INTERVALS,
  JAM_STYLES,
  type JamStyle,
  chordAt,
  formatBar,
  formatChordName,
  noteName,
} from "@/lib/jamData";
import { Band, bandOf, eighthOf, meterOf, swings } from "@/lib/band/Band";
import { SOUNDS, type Sound } from "@/lib/band/score";
import { RecordingJam } from "@/components/RecordingJam";
import { SongJam, type SongPick, type Version } from "@/components/SongJam";
import { type CloudSongMeta, listCloudSongs } from "@/lib/recording/cloudSync";
import { RECORDINGS_CHANGED, listRecordingIds } from "@/lib/recording/store";
import {
  MAX_BPM,
  MIN_BPM,
  type SongChart,
  allCharts,
  chartToStyle,
  dressUp,
  findChart,
  keepChart,
} from "@/lib/songChart";

interface JamProgressionsProps {
  /** Je bewaarde presets, om uit te kiezen */
  songs: SongPick[];
  /** Vanuit een preset geopend: meteen dit nummer */
  startWith: SongPick | null;
  /** Vanuit de kwintencirkel: deze toonsoort, met een stijl die erbij past */
  startKey: { root: number; mode: "major" | "minor" } | null;
  onOpenScaleOnFretboard: (rootIndex: number, scaleId: string) => void;
}

async function fetchChart(pick: SongPick, signal?: AbortSignal): Promise<SongChart> {
  const res = await fetch("/api/chords", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(pick),
    signal,
  });
  const data = (await res.json()) as { chart?: SongChart; error?: string };
  if (!data.chart) throw new Error(data.error);
  return data.chart;
}

export function JamProgressions({
  songs,
  startWith,
  startKey,
  onOpenScaleOnFretboard,
}: JamProgressionsProps) {
  const [keyIndex, setKeyIndex] = useState<number>(startKey?.root ?? 9); // A
  const [styleId, setStyleId] = useState<string>(
    startKey ? (startKey.mode === "major" ? "pop-anthem" : "minor-ballad") : "12-bar-blues"
  );
  const [bpm, setBpm] = useState<number>(
    () => JAM_STYLES.find((s) => s.id === styleId)?.defaultBpm ?? 92
  );
  /** Zelf gekozen; anders wat bij de stijl of het nummer hoort */
  const [ownSound, setOwnSound] = useState<Sound | null>(null);

  const [enableDrums, setEnableDrums] = useState(true);
  const [enableBass, setEnableBass] = useState(true);
  const [enableChords, setEnableChords] = useState(true);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingSamples, setIsLoadingSamples] = useState(false);
  const [currentBar, setCurrentBar] = useState<number>(0);
  const [currentBeat, setCurrentBeat] = useState<number>(0); // 0..3

  // Live Pitch Feedback + AI Jam Coach state
  const [coachActive, setCoachActive] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [targetScaleId, setTargetScaleId] = useState<string>("minor-pentatonic");
  const [liveNote, setLiveNote] = useState<{
    note: string;
    octave: number;
    status: "chord" | "scale" | "outside";
  } | null>(null);
  const [liveStats, setLiveStats] = useState({
    totalNotes: 0,
    inKeyPct: 0,
    chordTonePct: 0,
    timingPct: 0,
  });
  const [coachFeedback, setCoachFeedback] = useState<JamCoachFeedback | null>(
    null
  );
  const [isAnalyzingTake, setIsAnalyzingTake] = useState(false);
  const [takeAudioUrl, setTakeAudioUrl] = useState<string | null>(null);
  const [backingAudioUrl, setBackingAudioUrl] = useState<string | null>(null);
  const [replayBackingVol, setReplayBackingVol] = useState<number>(0.55);
  const [isReplayingTake, setIsReplayingTake] = useState<boolean>(false);
  const [recordedMistakes, setRecordedMistakes] = useState<
    { note: string; chord: string; bar: number; offsetSec: number }[]
  >([]);
  const [activeReplayKey, setActiveReplayKey] = useState<string | null>(null);

  const [source, setSource] = useState<"style" | "song">(startWith ? "song" : "style");
  const [picked, setPicked] = useState<SongPick | null>(startWith);
  const [chart, setChart] = useState<SongChart | null>(null);
  const [part, setPart] = useState<number | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const [looked, setLooked] = useState<SongPick[]>([]);
  const [version, setVersion] = useState<Version>("band");

  const style = useMemo(
    () =>
      source === "song" && chart
        ? chartToStyle(chart, part)
        : (JAM_STYLES.find((s) => s.id === styleId) ?? JAM_STYLES[0]),
    [styleId, source, chart, part]
  );
  const sound = ownSound ?? bandOf(style).rhythm;

  // Sync default target scale when style changes
  useEffect(() => {
    const firstRec = style.recommendedScales[0];
    if (firstRec) {
      setTargetScaleId(firstRec.scaleId);
    }
  }, [style]);

  const activeScaleDef = useMemo(
    () => SCALES.find((s) => s.id === targetScaleId) ?? SCALES[0],
    [targetScaleId]
  );

  // Mic listener refs + take accumulator + Dual-Track MediaRecorders (Guitar Mic + Clean Backing Bus)
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micRafRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const backingRecorderRef = useRef<MediaRecorder | null>(null);
  const backingRecDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const backingChunksRef = useRef<Blob[]>([]);
  const replayAudioRef = useRef<HTMLAudioElement | null>(null);
  const replayBackingAudioRef = useRef<HTMLAudioElement | null>(null);
  const replayStopTimerRef = useRef<number | null>(null);
  const currentBarRef = useRef<number>(0);
  const currentBeatRef = useRef<number>(0);
  const takeRef = useRef<{
    startedAt: number;
    totalNotes: number;
    inKeyNotes: number;
    chordToneNotes: number;
    inPocketNotes: number;
    timingAbsSumMs: number;
    timingSignedSumMs: number;
    minMidi: number;
    maxMidi: number;
    activeFrames: number;
    silentFrames: number;
    noteCounts: Record<string, number>;
    outsideEvents: {
      note: string;
      chord: string;
      bar: number;
      offsetSec: number;
    }[];
    lastMidi: number | null;
    stableMidi: number | null;
    stableFrames: number;
    lastLoggedMidi: number | null;
    silentSinceMs: number;
  }>({
    startedAt: 0,
    totalNotes: 0,
    inKeyNotes: 0,
    chordToneNotes: 0,
    inPocketNotes: 0,
    timingAbsSumMs: 0,
    timingSignedSumMs: 0,
    minMidi: 999,
    maxMidi: 0,
    activeFrames: 0,
    silentFrames: 0,
    noteCounts: {},
    outsideEvents: [],
    lastMidi: null,
    stableMidi: null,
    stableFrames: 0,
    lastLoggedMidi: null,
    silentSinceMs: 0,
  });
  const gridOriginAudioTimeRef = useRef<number>(0);

  const liveCoachCfgRef = useRef({
    keyIndex,
    style,
    bpm,
    activeScaleDef,
  });

  useEffect(() => {
    liveCoachCfgRef.current = { keyIndex, style, bpm, activeScaleDef };
  }, [keyIndex, style, bpm, activeScaleDef]);

  useEffect(() => {
    currentBarRef.current = currentBar;
    currentBeatRef.current = currentBeat;
  }, [currentBar, currentBeat]);

  const stopTakeRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        // ignore recorder state errors
      }
    }
    mediaRecorderRef.current = null;

    const bRec = backingRecorderRef.current;
    if (bRec && bRec.state !== "inactive") {
      try {
        bRec.stop();
      } catch {
        // ignore recorder state errors
      }
    }
    backingRecorderRef.current = null;
  }, []);

  const startTakeRecording = useCallback(
    (stream: MediaStream | null) => {
      if (!stream || typeof MediaRecorder === "undefined") return;
      stopTakeRecording();
      recordedChunksRef.current = [];
      backingChunksRef.current = [];

      try {
        const rec = new MediaRecorder(stream);
        rec.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            recordedChunksRef.current.push(e.data);
          }
        };
        rec.onstop = () => {
          if (recordedChunksRef.current.length === 0) return;
          const mime = rec.mimeType || "audio/webm";
          const blob = new Blob(recordedChunksRef.current, { type: mime });
          const url = URL.createObjectURL(blob);
          setTakeAudioUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
        };
        rec.start(250);
        mediaRecorderRef.current = rec;
      } catch {
        // Browser does not support MediaRecorder on this stream
      }

      // Parallel clean backing-track recording (isolated from mic/coach analysis!)
      const backingStream = backingRecDestRef.current?.stream;
      if (backingStream) {
        try {
          const bRec = new MediaRecorder(backingStream);
          bRec.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) {
              backingChunksRef.current.push(e.data);
            }
          };
          bRec.onstop = () => {
            if (backingChunksRef.current.length === 0) return;
            const mime = bRec.mimeType || "audio/webm";
            const blob = new Blob(backingChunksRef.current, { type: mime });
            const url = URL.createObjectURL(blob);
            setBackingAudioUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return url;
            });
          };
          bRec.start(250);
          backingRecorderRef.current = bRec;
        } catch {
          // Backing track MediaRecorder optional fallback
        }
      }
    },
    [stopTakeRecording]
  );

  // Sync backing replay volume live
  useEffect(() => {
    if (replayBackingAudioRef.current) {
      replayBackingAudioRef.current.volume = replayBackingVol;
    }
  }, [replayBackingVol]);

  function stopReplayAudio() {
    if (replayStopTimerRef.current !== null) {
      window.clearTimeout(replayStopTimerRef.current);
      replayStopTimerRef.current = null;
    }
    replayAudioRef.current?.pause();
    replayBackingAudioRef.current?.pause();
    setIsReplayingTake(false);
    setActiveReplayKey(null);
  }

  function handleToggleFullReplay() {
    const gAudio = replayAudioRef.current;
    const bAudio = replayBackingAudioRef.current;
    if (!gAudio) return;

    if (isReplayingTake && activeReplayKey === "full") {
      stopReplayAudio();
      return;
    }

    stopReplayAudio();
    gAudio.currentTime = 0;
    if (bAudio) {
      bAudio.volume = replayBackingVol;
      bAudio.currentTime = 0;
    }
    setIsReplayingTake(true);
    setActiveReplayKey("full");
    gAudio.play().catch(() => {});
    bAudio?.play().catch(() => {});
  }

  function handleReplayMoment(offsetSec: number, key: string) {
    const gAudio = replayAudioRef.current;
    const bAudio = replayBackingAudioRef.current;
    if (!gAudio) return;

    if (activeReplayKey === key && isReplayingTake) {
      stopReplayAudio();
      return;
    }

    stopReplayAudio();
    const startAt = Math.max(0, offsetSec - 1.4);
    gAudio.currentTime = startAt;
    if (bAudio) {
      bAudio.volume = replayBackingVol;
      bAudio.currentTime = startAt;
    }
    setIsReplayingTake(true);
    setActiveReplayKey(key);
    gAudio.play().catch(() => {});
    bAudio?.play().catch(() => {});
    replayStopTimerRef.current = window.setTimeout(() => {
      stopReplayAudio();
    }, 4200);
  }

  function findOffsetForTip(tipText: string, tipIndex: number): number {
    // Match "Bar X" mentioned inside the tip to the recorded mistake in that bar
    const barMatch = tipText.match(/\bBar\s+(\d+)\b/i);
    if (barMatch) {
      const targetBar = Number(barMatch[1]);
      const found = recordedMistakes.find((m) => m.bar === targetBar);
      if (found) return found.offsetSec;
    }
    // Otherwise match by index in recordedMistakes, or fall back to start of take
    return recordedMistakes[tipIndex]?.offsetSec ?? recordedMistakes[0]?.offsetSec ?? 1.5;
  }

  function formatSec(sec: number): string {
    const whole = Math.max(0, Math.floor(sec));
    const m = Math.floor(whole / 60);
    const s = whole % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function resetTakeStats() {
    takeRef.current = {
      startedAt: performance.now(),
      totalNotes: 0,
      inKeyNotes: 0,
      chordToneNotes: 0,
      inPocketNotes: 0,
      timingAbsSumMs: 0,
      timingSignedSumMs: 0,
      minMidi: 999,
      maxMidi: 0,
      activeFrames: 0,
      silentFrames: 0,
      noteCounts: {},
      outsideEvents: [],
      lastMidi: null,
      stableMidi: null,
      stableFrames: 0,
      lastLoggedMidi: null,
      silentSinceMs: 0,
    };
    setLiveStats({
      totalNotes: 0,
      inKeyPct: 0,
      chordTonePct: 0,
      timingPct: 0,
    });
    setCoachFeedback(null);
    setCoachError(null);
    setRecordedMistakes([]);
    setActiveReplayKey(null);
    setIsReplayingTake(false);
    setTakeAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setBackingAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }

  const requestAiFeedback = useCallback(async () => {
    stopTakeRecording();
    const t = takeRef.current;
    if (t.totalNotes < 3) return;
    setRecordedMistakes([...t.outsideEvents]);

    const cfg = liveCoachCfgRef.current;
    const durationSec = Math.max(
      1,
      Math.round((performance.now() - t.startedAt) / 1000)
    );
    const inKeyPct = Math.round((t.inKeyNotes / t.totalNotes) * 100);
    const chordTonePct = Math.round((t.chordToneNotes / t.totalNotes) * 100);
    const timingAccuracyPct = Math.round(
      (t.inPocketNotes / t.totalNotes) * 100
    );
    const avgTimingOffsetMs = Math.round(t.timingAbsSumMs / t.totalNotes);
    const avgSignedMs = t.timingSignedSumMs / t.totalNotes;
    const timingTendency: "locked" | "rushing" | "dragging" =
      avgSignedMs < -18
        ? "rushing"
        : avgSignedMs > 18
          ? "dragging"
          : "locked";

    const totalFrames = Math.max(1, t.activeFrames + t.silentFrames);
    const restPct = Math.round((t.silentFrames / totalFrames) * 100);
    const sortedNotes = Object.entries(t.noteCounts).sort(
      (a, b) => b[1] - a[1]
    );
    const topNotes = sortedNotes
      .slice(0, 5)
      .map(([note, count]) => ({ note, count }));
    const uniqueNotesCount = sortedNotes.length;
    const maxSingleCount = sortedNotes[0]?.[1] ?? 0;
    const rootRepetitionPct = Math.round(
      (maxSingleCount / t.totalNotes) * 100
    );
    const pitchRangeSemitones =
      t.maxMidi >= t.minMidi ? t.maxMidi - t.minMidi : 0;
    const barsElapsed = Math.max(
      1,
      durationSec / (eighthOf(cfg.style, cfg.bpm) * meterOf(cfg.style).steps)
    );
    const notesPerBar = Number((t.totalNotes / barsElapsed).toFixed(1));

    const payload: JamSessionSummary = {
      key: noteName(cfg.keyIndex, cfg.style.flats),
      styleName: cfg.style.name,
      scaleName: cfg.activeScaleDef.name,
      bpm: cfg.bpm,
      durationSec,
      totalNotes: t.totalNotes,
      inKeyPct,
      chordTonePct,
      restPct,
      timingAccuracyPct,
      avgTimingOffsetMs,
      timingTendency,
      uniqueNotesCount,
      rootRepetitionPct,
      pitchRangeSemitones,
      notesPerBar,
      topNotes,
      outsideEvents: t.outsideEvents.slice(0, 8),
    };

    setIsAnalyzingTake(true);
    setCoachError(null);
    try {
      const res = await fetch("/api/jam-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as JamCoachFeedback & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not generate AI feedback.");
      }
      setCoachFeedback(data);
    } catch (err) {
      setCoachError(
        err instanceof Error ? err.message : "Could not generate AI feedback."
      );
    } finally {
      setIsAnalyzingTake(false);
    }
  }, []);

  const stopMicCoach = useCallback(() => {
    stopTakeRecording();
    if (micRafRef.current !== null) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    try {
      micSourceRef.current?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    micSourceRef.current = null;
    micStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    micStreamRef.current = null;
    setCoachActive(false);
    setLiveNote(null);
  }, []);

  const startMicCoach = useCallback(async () => {
    setCoachError(null);
    // Share ONE single AudioContext between backing track & mic so Windows/iOS never drops playback!
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    ctx.resume().catch(() => {});

    try {
      // Use standard { audio: true } so Windows Intel SST / Realtek stays in shared mode
      // (never mutes headphone playback!) and browser AEC subtracts the backing track from the mic!
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(stream);
      micSourceRef.current = source;
      const preAmp = ctx.createGain();
      preAmp.gain.value = 2.6;

      const highpass = ctx.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 65;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = 1500;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;

      // Mic goes ONLY to analyser (never to destination) so there is zero feedback
      source.connect(preAmp);
      preAmp.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(analyser);

      const timeBuf = new Float32Array(analyser.fftSize);
      resetTakeStats();
      startTakeRecording(stream);
      setCoachActive(true);

      let lastTick = 0;
      const loop = (now: number) => {
        if (now - lastTick >= 55) {
          lastTick = now;
          analyser.getFloatTimeDomainData(timeBuf);
          const pitch = detectPitch(timeBuf, ctx.sampleRate, 0.007, 0.62);
          const t = takeRef.current;

          if (pitch) {
            t.activeFrames += 1;
            t.silentSinceMs = 0;

            // Stabilize note (require 2 consecutive identical MIDI frames before displaying/logging!)
            if (t.stableMidi === pitch.midi) {
              t.stableFrames += 1;
            } else {
              t.stableMidi = pitch.midi;
              t.stableFrames = 1;
            }

            if (t.stableFrames >= 2) {
              const cfg = liveCoachCfgRef.current;
              const noteClass = ((pitch.midi % 12) + 12) % 12;
              const scaleRel = (noteClass - cfg.keyIndex + 12) % 12;
              const inScale = cfg.activeScaleDef.intervals.includes(scaleRel);

              const barIdx = currentBarRef.current % cfg.style.bars.length;
              const { steps, perBeat } = meterOf(cfg.style);
              const bar = chordAt(
                cfg.style.bars[barIdx],
                currentBeatRef.current * perBeat,
                steps
              );
              const chordRoot = (cfg.keyIndex + bar.degreeOffset) % 12;
              const chordRel = (noteClass - chordRoot + 12) % 12;
              const isChordTone =
                CHORD_INTERVALS[bar.quality].includes(chordRel);

              const status: "chord" | "scale" | "outside" = isChordTone
                ? "chord"
                : inScale
                  ? "scale"
                  : "outside";

              setLiveNote({ note: pitch.note, octave: pitch.octave, status });

              if (t.stableFrames === 2 && t.lastLoggedMidi !== pitch.midi) {
                t.lastLoggedMidi = pitch.midi;
                t.totalNotes += 1;
                if (inScale || isChordTone) t.inKeyNotes += 1;
                if (isChordTone) t.chordToneNotes += 1;
                if (pitch.midi < t.minMidi) t.minMidi = pitch.midi;
                if (pitch.midi > t.maxMidi) t.maxMidi = pitch.midi;
                t.noteCounts[pitch.note] = (t.noteCounts[pitch.note] ?? 0) + 1;

                // Measure timing against the backing track's 8th-note beat grid (compensating ~55ms stabilization delay)
                const eighthSec = eighthOf(cfg.style, cfg.bpm);
                const onsetTime = Math.max(0, ctx.currentTime - 0.055);
                const origin = gridOriginAudioTimeRef.current || onsetTime;
                const posInGrid = (onsetTime - origin) / eighthSec;
                const nearestGrid = Math.round(posInGrid);
                const signedOffsetMs = (posInGrid - nearestGrid) * eighthSec * 1000;
                const absOffsetMs = Math.abs(signedOffsetMs);
                t.timingAbsSumMs += absOffsetMs;
                t.timingSignedSumMs += signedOffsetMs;
                if (absOffsetMs <= 55) {
                  t.inPocketNotes += 1;
                }

                if (status === "outside" && t.outsideEvents.length < 16) {
                  t.outsideEvents.push({
                    note: pitch.note,
                    chord: formatChordName(cfg.keyIndex, bar, cfg.style.flats),
                    bar: barIdx + 1,
                    offsetSec: Math.max(
                      0,
                      (performance.now() - t.startedAt) / 1000
                    ),
                  });
                }

                setLiveStats({
                  totalNotes: t.totalNotes,
                  inKeyPct: Math.round((t.inKeyNotes / t.totalNotes) * 100),
                  chordTonePct: Math.round(
                    (t.chordToneNotes / t.totalNotes) * 100
                  ),
                  timingPct: Math.round(
                    (t.inPocketNotes / t.totalNotes) * 100
                  ),
                });
              }
            }
          } else {
            t.silentFrames += 1;
            if (t.silentSinceMs === 0) t.silentSinceMs = now;
            if (now - t.silentSinceMs > 180) {
              t.lastLoggedMidi = null;
              t.stableMidi = null;
              t.stableFrames = 0;
              setLiveNote(null);
            }
          }
        }
        micRafRef.current = requestAnimationFrame(loop);
      };

      micRafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      stopMicCoach();
      const msg =
        err instanceof Error ? err.message : "Microphone access denied.";
      setCoachError(`Could not start Live Coach (${msg}).`);
    }
  }, [stopMicCoach]);

  const liveConfigRef = useRef({
    keyIndex,
    style,
    bpm,
    enableDrums,
    enableBass,
    enableChords,
    sound,
  });

  useEffect(() => {
    liveConfigRef.current = {
      keyIndex,
      style,
      bpm,
      enableDrums,
      enableBass,
      enableChords,
      sound,
    };
  }, [
    keyIndex,
    style,
    bpm,
    enableDrums,
    enableBass,
    enableChords,
    sound,
  ]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterBusRef = useRef<AudioNode | null>(null);
  const schedulerIdRef = useRef<number | null>(null);
  const nextStepTimeRef = useRef<number>(0);
  const stepIndexRef = useRef<number>(0); // 8th-note steps (8 per bar)
  const tapTimesRef = useRef<number[]>([]);

  const bandRef = useRef<Band | null>(null);

  const ensureStudioAudioGraph = useCallback(() => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new AudioCtx();
      masterBusRef.current = null;
      bandRef.current = null;
    }

    const ctx = audioCtxRef.current;
    if (!masterBusRef.current) {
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
      // Vangt de hardste klappen zacht op in plaats van ze af te hakken
      const ceiling = ctx.createWaveShaper();
      ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
        const x = Math.abs(i / 1024 - 1);
        return Math.sign(i - 1024) * (x < 0.7 ? x : 0.7 + 0.28 * Math.tanh((x - 0.7) / 0.28));
      });
      compressor.connect(ceiling);
      ceiling.connect(ctx.destination);

      // Tap clean backing track into a MediaStreamDestination for synced replay (never enters mic!)
      try {
        const recDest = ctx.createMediaStreamDestination();
        ceiling.connect(recDest);
        backingRecDestRef.current = recDest;
      } catch {
        backingRecDestRef.current = null;
      }

      // Native Web Audio stereo room reverb (100% reliable across all browsers, zero AudioWorklet issues)
      try {
        const sr = ctx.sampleRate;
        const length = Math.floor(sr * 1.1);
        const impulse = ctx.createBuffer(2, length, sr);
        for (let ch = 0; ch < 2; ch++) {
          const data = impulse.getChannelData(ch);
          for (let i = 0; i < length; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.8);
          }
        }
        const convolver = ctx.createConvolver();
        convolver.buffer = impulse;
        const wetGain = ctx.createGain();
        wetGain.gain.value = 0.16;
        warmShelf.connect(convolver);
        convolver.connect(wetGain);
        wetGain.connect(compressor);
      } catch {
        // Dry mix still plays cleanly
      }

      masterBusRef.current = warmShelf;
    }

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return {
      ctx,
      destination: masterBusRef.current ?? ctx.destination,
    };
  }, []);

  const second = bandOf(style).second;
  const loadBand = useCallback(async () => {
    const { ctx, destination } = ensureStudioAudioGraph();
    bandRef.current ??= new Band(ctx, destination);
    await bandRef.current.load(second ? [sound, second] : [sound]);
  }, [ensureStudioAudioGraph, sound, second]);

  // Een ander instrument schuift aan zonder dat de band stopt
  useEffect(() => {
    if (bandRef.current) void loadBand();
  }, [loadBand]);

  const stopPlayback = useCallback(
    (triggerCoachReview = false) => {
      if (schedulerIdRef.current !== null) {
        window.clearInterval(schedulerIdRef.current);
        schedulerIdRef.current = null;
      }
      bandRef.current?.stop();
      setIsPlaying(false);
      setCurrentBar(0);
      setCurrentBeat(0);
      stepIndexRef.current = 0;

      if (triggerCoachReview && takeRef.current.totalNotes >= 4) {
        void requestAiFeedback();
      }
    },
    [requestAiFeedback]
  );

  useEffect(() => {
    return () => {
      stopPlayback(false);
      stopMicCoach();
      audioCtxRef.current?.close().catch(() => {});
    };
  }, [stopPlayback, stopMicCoach]);

  function scheduleEighthNote(ctx: AudioContext, step: number, time: number) {
    const cfg = liveConfigRef.current;
    const { steps, perBeat } = meterOf(cfg.style);
    const stepInBar = step % steps;
    if (stepInBar % perBeat === 0) {
      const barIndex = Math.floor(step / steps) % cfg.style.bars.length;
      const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
      window.setTimeout(() => {
        setCurrentBar(barIndex);
        setCurrentBeat(Math.floor(stepInBar / perBeat));
      }, delayMs);
    }
    bandRef.current?.play(cfg, step, time);
  }

  async function startPlayback() {
    const { ctx } = ensureStudioAudioGraph();
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }
    setIsLoadingSamples(true);
    await loadBand();
    setIsLoadingSamples(false);

    stepIndexRef.current = 0;
    nextStepTimeRef.current = ctx.currentTime + 0.08;
    gridOriginAudioTimeRef.current = nextStepTimeRef.current;
    if (coachActive) {
      resetTakeStats();
      startTakeRecording(micStreamRef.current);
    }
    setIsPlaying(true);

    schedulerIdRef.current = window.setInterval(() => {
      if (!audioCtxRef.current) return;
      if (audioCtxRef.current.state === "suspended") {
        audioCtxRef.current.resume().catch(() => {});
      }
      const now = audioCtxRef.current.currentTime;
      const lookaheadSec = 0.14;

      while (nextStepTimeRef.current < now + lookaheadSec) {
        const cfg = liveConfigRef.current;
        const step = stepIndexRef.current;
        const eighthSec = eighthOf(cfg.style, cfg.bpm);
        const swingOffset = swings(cfg.style) && step % 2 === 1 ? eighthSec * 0.24 : 0;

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

  function rewind() {
    setCurrentBar(0);
    setCurrentBeat(0);
    stepIndexRef.current = 0;
  }

  // Alleen het laatst gekozen nummer telt, ook als een vorige zoektocht later klaar is
  const lookupRef = useRef<AbortController | null>(null);

  const showChart = useCallback((next: SongChart) => {
    setChart(next);
    setPart(null);
    setOwnSound(null);
    setKeyIndex(next.key);
    setBpm(next.bpm);
  }, []);

  /** Nummers van vroeger weten nog niet wie er meespeelt: één keer navragen, op de achtergrond. */
  const askBand = useCallback(async (mine: SongChart) => {
    const { artist, song } = mine;
    const found = await fetchChart({ artist, song }).catch(() => null);
    // Misschien heb je intussen zelf iets verbeterd
    const latest = findChart(artist, song);
    if (!found?.band || found.rough || !latest || latest.band) return;
    const next = dressUp(latest, found);
    keepChart(next);
    setChart((now) => (now?.artist === artist && now.song === song && !schedulerIdRef.current ? next : now));
  }, []);

  const loadSong = useCallback(
    async (pick: SongPick, again = false) => {
      lookupRef.current?.abort();
      setPicked(pick);
      setChartError(null);
      setChartLoading(false);
      const known = again ? null : findChart(pick.artist, pick.song);
      if (known) {
        if (!known.band) void askBand(known);
        return showChart(known);
      }

      const job = new AbortController();
      lookupRef.current = job;
      setChart(null);
      setChartLoading(true);
      if (!again) {
        // Misschien staat het al op een ander toestel, met jouw verbeteringen
        await settled();
        if (job.signal.aborted) return;
        const synced = findChart(pick.artist, pick.song);
        if (synced) {
          setChartLoading(false);
          if (!synced.band) void askBand(synced);
          return showChart(synced);
        }
      }
      try {
        const found = await fetchChart(pick, job.signal);
        if (job.signal.aborted) return;
        const next = { ...found, ...pick };
        keepChart(next);
        setLooked(allCharts());
        showChart(next);
      } catch (err) {
        if (job.signal.aborted) return;
        setChartError(
          err instanceof Error && /^(No reliable|Looking up|Please)/.test(err.message)
            ? err.message
            : "The chord lookup did not answer. Check your connection."
        );
      } finally {
        if (!job.signal.aborted) setChartLoading(false);
      }
    },
    [showChart, askBand]
  );

  const [recordedIds, setRecordedIds] = useState<string[]>([]);
  const [cloudSongs, setCloudSongs] = useState<CloudSongMeta[]>([]);

  useEffect(() => {
    const refresh = () => setLooked(allCharts());
    const refreshRecs = () => {
      void listRecordingIds().then(setRecordedIds);
      void listCloudSongs().then((res) => setCloudSongs(res.songs));
    };
    refreshRecs();
    window.addEventListener(SYNCED, refresh);
    window.addEventListener(RECORDINGS_CHANGED, refreshRecs);
    return () => {
      window.removeEventListener(SYNCED, refresh);
      window.removeEventListener(RECORDINGS_CHANGED, refreshRecs);
    };
  }, []);

  useEffect(() => {
    setLooked(allCharts());
    if (startWith) void loadSong(startWith);
    return () => lookupRef.current?.abort();
  }, [startWith, loadSong]);

  const recordedSet = useMemo(
    () => new Set([...recordedIds, ...cloudSongs.map((c) => c.id)]),
    [recordedIds, cloudSongs]
  );

  const songList = useMemo(() => {
    const seen = new Set<string>();
    const titleCase = (raw: string) =>
      raw
        .trim()
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
    const fromCloud: SongPick[] = cloudSongs
      .map((c) => ({ artist: c.artist, song: c.song }))
      .filter((p) => p.song.length > 0);
    const fromRecordings: SongPick[] = recordedIds
      .map((rawId) => {
        const [a = "", s = ""] = rawId.split("::");
        return { artist: titleCase(a), song: titleCase(s) };
      })
      .filter((p) => p.song.length > 0);

    return [...songs, ...looked, ...fromCloud, ...fromRecordings].filter((s) => {
      const id = `${s.artist}::${s.song}`.toLowerCase().trim();
      return !seen.has(id) && seen.add(id);
    });
  }, [songs, looked, cloudSongs, recordedIds]);

  function changeSource(next: "style" | "song") {
    if (next === source) return;
    if (isPlaying) stopPlayback(false);
    setSource(next);
    setOwnSound(null);
    rewind();
    if (next === "song" && chart) {
      setKeyIndex(chart.key);
      setBpm(chart.bpm);
    } else if (next === "style") {
      setBpm(JAM_STYLES.find((s) => s.id === styleId)?.defaultBpm ?? 92);
    }
  }

  const onRecording = source === "song" && version === "recording" && !!picked;
  /** De band heeft niets te spelen */
  const noSong = onRecording || (source === "song" && !chart);

  function changeVersion(next: Version) {
    if (next === version) return;
    stopPlayback(false);
    setVersion(next);
    rewind();
    // Voor je eigen opname is geen schema nodig, dus dat zoeken we pas nu op
    if (next === "band" && picked && !chart && !chartLoading) void loadSong(picked);
  }

  function handleStyleChange(newStyleId: string) {
    setStyleId(newStyleId);
    setOwnSound(null);
    const found = JAM_STYLES.find((s) => s.id === newStyleId);
    if (found) {
      setBpm(found.defaultBpm);
    }
    rewind();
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
      setBpm(Math.max(MIN_BPM, Math.min(MAX_BPM, calculatedBpm)));
    }
  }

  // Een refrein dat vier keer komt, staat maar één keer op het blad
  const sheet = style.bars.filter(
    (bar, i) => bar.cell === undefined || style.bars.findIndex((b) => b.cell === bar.cell) === i
  );
  const route = style.bars.flatMap((bar, i) => (bar.part ? [{ name: bar.part, start: i }] : []));
  const routeAt = route.findLastIndex((r) => r.start <= currentBar % style.bars.length);
  const activeBarData = style.bars[currentBar % style.bars.length];
  const nextBarData = style.bars[(currentBar + 1) % style.bars.length];
  const { steps: barSteps, perBeat } = meterOf(style);
  const activeChord = chordAt(activeBarData, currentBeat * perBeat, barSteps);
  const activeChordName = formatChordName(keyIndex, activeChord, style.flats);
  const nextChordName = formatBar(keyIndex, nextBarData, style.flats);

  // Spacebar shortcut to start/stop the backing band
  const playbackToggleRef = useRef<() => void>(() => {});
  playbackToggleRef.current = () => {
    if (isLoadingSamples || noSong) return;
    if (isPlaying) stopPlayback(coachActive);
    else void startPlayback();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        tag === "BUTTON" ||
        el?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      playbackToggleRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="divide-y divide-white/[0.08]">
      {/* Controls: Key, Style, Instrument, Transport & Mixer */}
      <section className="space-y-6 pb-8">
        <div
          className="inline-flex rounded-lg border border-white/[0.09] bg-white/[0.02] p-0.5"
          role="group"
          aria-label="What to play"
        >
          {(
            [
              ["style", "A style"],
              ["song", "A real song"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={source === id}
              onClick={() => changeSource(id)}
              className={`min-h-10 cursor-pointer rounded-md px-4 text-sm font-semibold transition-[background-color,color] duration-150 ${
                source === id ? "mk-on" : "text-slate-400 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {source === "song" && (
          <SongJam
            songs={songList}
            recordedIds={recordedSet}
            picked={picked}
            chart={chart}
            part={part}
            loading={chartLoading}
            error={chartError}
            keyIndex={keyIndex}
            bpm={bpm}
            version={version}
            recording={
              picked && (
                <RecordingJam
                  key={`${picked.artist}::${picked.song}`}
                  artist={picked.artist}
                  song={picked.song}
                  meter={chart?.meter}
                  onOpenScale={onOpenScaleOnFretboard}
                />
              )
            }
            onVersion={changeVersion}
            onPick={(pick) => {
              stopPlayback(false);
              if (version === "band" || findChart(pick.artist, pick.song)) return void loadSong(pick);
              lookupRef.current?.abort();
              setChartLoading(false);
              setChartError(null);
              setChart(null);
              setPicked(pick);
            }}
            onPart={(next) => {
              setPart(next);
              rewind();
            }}
            onRetry={() => picked && void loadSong(picked, true)}
            onSave={(next) => {
              keepChart(next);
              setLooked(allCharts());
              setChartError(null);
              setPart(null);
              setChart(next);
              rewind();
            }}
          />
        )}

        {/* Key */}
        <div hidden={onRecording}>
          <label className="mk mb-2.5 block">
            Key
          </label>
          <div className="flex flex-wrap gap-1.5">
            {CHROMATIC_NOTES.map((note, idx) => (
              <button
                key={note}
                type="button"
                aria-pressed={keyIndex === idx}
                onClick={() => setKeyIndex(idx)}
                className={`min-w-[38px] cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.96] ${
                  keyIndex === idx
                    ? "mk-on"
                    : "border-white/[0.08] bg-white/[0.02] text-slate-400 hover:border-white/[0.18] hover:text-white"
                }`}
              >
                {note}
              </button>
            ))}
          </div>
        </div>

        {/* Style / Progression */}
        {source === "style" && (
        <div>
          <label className="mk mb-2.5 block">
            Style & groove
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {JAM_STYLES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={styleId === item.id}
                onClick={() => handleStyleChange(item.id)}
                className={`cursor-pointer rounded-lg border p-3.5 text-left transition-[transform,background-color,border-color] duration-150 active:scale-[0.99] ${
                  styleId === item.id
                    ? "mk-on mk-box"
                    : "border-white/[0.07] bg-white/[0.02] hover:border-white/[0.16]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-semibold ${
                      styleId === item.id ? "text-white" : "text-slate-200"
                    }`}
                  >
                    {item.name}
                  </span>
                  <span className="tabular-nums text-xs text-slate-500">
                    {item.defaultBpm} BPM
                  </span>
                </div>
                <p className="mt-1 text-xs leading-snug text-slate-400">
                  {item.description}
                </p>
              </button>
            ))}
          </div>
        </div>

        )}

        {/* Instrument + Transport + Mixer */}
        <div className="space-y-4 pt-2" hidden={onRecording}>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="mk mr-1.5">
              Playing the chords
            </span>
            <div className="inline-flex flex-wrap rounded-lg border border-white/[0.09] bg-white/[0.02] p-0.5">
              {SOUNDS.map((inst) => (
                <button
                  key={inst.id}
                  type="button"
                  aria-pressed={sound === inst.id}
                  onClick={() => setOwnSound(inst.id)}
                  className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150 ${
                    sound === inst.id
                      ? "mk-on"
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
                disabled={isLoadingSamples || noSong}
                onClick={() => {
                  if (isPlaying) stopPlayback(coachActive);
                  else void startPlayback();
                }}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition-[transform,background-color] duration-150 active:scale-[0.98] disabled:opacity-60 ${
                  isPlaying
                    ? "border border-white/[0.15] bg-white/[0.08] text-white hover:bg-white/[0.12]"
                    : "bg-red-800 text-on-accent hover:bg-red-700"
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

              <button
                type="button"
                onClick={() => {
                  if (coachActive) {
                    stopMicCoach();
                    if (takeRef.current.totalNotes >= 4 && !coachFeedback) {
                      void requestAiFeedback();
                    }
                  } else {
                    void startMicCoach();
                  }
                }}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98] ${
                  coachActive
                    ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/20"
                    : "border-white/[0.12] bg-white/[0.03] text-slate-200 hover:border-red-500/50 hover:text-white"
                }`}
              >
                {coachActive ? (
                  <>
                    <MicOff className="h-3.5 w-3.5" />
                    <span>Coach Listening</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 text-red-400" />
                    <span>Live Coach</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-3 rounded-lg border border-white/[0.09] bg-white/[0.02] px-3.5 py-2">
                <span className="mk">Tempo</span>
                <input
                  type="range"
                  aria-label="Tempo"
                  min={MIN_BPM}
                  max={MAX_BPM}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="w-24 accent-red-600 sm:w-32"
                />
                <span className="w-16 tabular-nums text-xs font-semibold text-white">
                  {bpm} BPM
                </span>
              </div>

              <button
                type="button"
                onClick={handleTapTempo}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.02] px-3.5 py-2 text-xs font-semibold text-slate-300 transition-[transform,border-color,color] duration-150 hover:border-white/[0.2] hover:text-white active:scale-[0.96]"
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
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-[border-color,background-color,color] duration-150 ${
                    track.active
                      ? "border-red-600/50 bg-red-800/15 text-red-200"
                      : "border-white/[0.08] bg-white/[0.02] text-slate-500 hover:text-slate-300"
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
      </section>

      {/* Live Chord Switcher + Progression Grid */}
      <section className="py-8" hidden={noSong}>
        {route.length > 1 && (
          <ol className="mk mb-5 flex flex-wrap gap-x-4 gap-y-1" aria-label="The song from start to end">
            {route.map((r, i) => (
              <li
                key={r.start}
                aria-current={isPlaying && i === routeAt ? "step" : undefined}
                className={`transition-opacity duration-150 ${
                  isPlaying && i === routeAt
                    ? "underline decoration-2 underline-offset-4"
                    : "opacity-50"
                }`}
              >
                {r.name}
              </li>
            ))}
          </ol>
        )}
        <div className="mb-6 flex flex-col items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 sm:flex-row">
          <div className="text-center sm:text-left">
            <div className="tabular-nums text-xs text-slate-500">
              Bar {(currentBar % style.bars.length) + 1} of {style.bars.length}
            </div>
            <div className="mt-1 flex items-baseline justify-center gap-3 sm:justify-start">
              <span className="text-5xl font-bold tracking-tight text-white">
                {activeChordName}
              </span>
              <span className="tabular-nums text-sm font-semibold text-red-400">
                {activeChord.roman}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Beat</span>
            <div className="flex items-center gap-2">
              {Array.from({ length: barSteps / perBeat }, (_, b) => (
                <div
                  key={b}
                  className={`flex h-8 w-8 items-center justify-center rounded-full border tabular-nums text-xs font-semibold transition-[transform,background-color,border-color] duration-100 ${
                    isPlaying && currentBeat === b
                      ? b === 0
                        ? "scale-110 border-red-500 bg-red-700 text-on-accent"
                        : "scale-105 border-red-500/70 bg-red-800/25 text-red-200"
                      : "border-ink/[0.16] bg-ink/[0.04] text-ink-soft"
                  }`}
                >
                  {b + 1}
                </div>
              ))}
            </div>
          </div>

          <div className="text-center sm:text-right">
            <div className="text-xs font-medium text-slate-500">
              Next bar
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-300">
              {nextChordName}
            </div>
            <div className="tabular-nums text-xs text-slate-500">
              {nextBarData.roman}
            </div>
          </div>
        </div>

        {/* Live Pitch Feedback + AI Jam Coach */}
        {(coachActive ||
          liveStats.totalNotes > 0 ||
          coachFeedback ||
          isAnalyzingTake ||
          coachError) && (
          <div className="mb-6 space-y-5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-5">
            {/* Live 0ms Pitch Telemetry */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <div
                  className={`flex h-14 w-16 shrink-0 flex-col items-center justify-center rounded-lg border tabular-nums transition-colors duration-75 ${
                    !liveNote
                      ? "border-white/[0.07] bg-white/[0.02] text-slate-600"
                      : liveNote.status === "chord"
                        ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                        : liveNote.status === "scale"
                          ? "border-white/25 bg-white/[0.07] text-white"
                          : "border-red-500/60 bg-red-800/25 text-red-300"
                  }`}
                >
                  <span className="text-xl font-bold leading-none">
                    {liveNote ? `${liveNote.note}${liveNote.octave}` : "--"}
                  </span>
                  <span className="mt-1 text-[9px] font-semibold">
                    {!liveNote
                      ? "Play"
                      : liveNote.status === "chord"
                        ? "Chord"
                        : liveNote.status === "scale"
                          ? "In Key"
                          : "Out"}
                  </span>
                </div>

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-white">
                      Live Jam Coach
                    </span>
                    <select
                      aria-label="Target solo scale"
                      value={targetScaleId}
                      onChange={(e) => setTargetScaleId(e.target.value)}
                      className="rounded-md border border-white/[0.1] bg-raised px-2 py-0.5 text-xs font-medium text-slate-300 focus:border-red-500/70 focus:outline-none"
                    >
                      {style.recommendedScales.map((rec) => (
                        <option key={rec.scaleId} value={rec.scaleId}>
                          {noteName(keyIndex, style.flats)} {rec.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {coachActive
                      ? "Listening live — headphones or audio interface recommended. Hit Stop for AI coaching."
                      : "Take finished — analyze your playing with AI or start another pass."}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 tabular-nums text-xs">
                <div>
                  <span className="block text-xs text-slate-500">
                    In Key
                  </span>
                  <span className="text-base font-bold text-white">
                    {liveStats.totalNotes > 0 ? `${liveStats.inKeyPct}%` : "--"}
                  </span>
                </div>
                <div>
                  <span className="block text-xs text-slate-500">
                    Chord Tones
                  </span>
                  <span className="text-base font-bold text-emerald-400">
                    {liveStats.totalNotes > 0
                      ? `${liveStats.chordTonePct}%`
                      : "--"}
                  </span>
                </div>
                <div>
                  <span className="block text-xs text-slate-500">
                    Timing
                  </span>
                  <span className="text-base font-bold text-white">
                    {liveStats.totalNotes > 0 ? `${liveStats.timingPct}%` : "--"}
                  </span>
                </div>
                <div>
                  <span className="block text-xs text-slate-500">
                    Notes
                  </span>
                  <span className="text-base font-bold text-slate-300">
                    {liveStats.totalNotes}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={isAnalyzingTake || liveStats.totalNotes < 3}
                  onClick={() => void requestAiFeedback()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-red-800 px-3.5 py-2 font-sans text-xs font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-red-700 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {isAnalyzingTake ? (
                    "Analyzing..."
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>AI Feedback</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {isAnalyzingTake && <Scribble lines={WAITING.take} label="Looking at your take" />}

            {coachError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>{coachError}</span>
              </div>
            )}

            {/* Replay Recorded Take (Synced Guitar + Backing Track with Volume Control) */}
            {takeAudioUrl && (
              <div className="space-y-3 border-t border-white/[0.08] pt-4">
                <audio
                  ref={replayAudioRef}
                  src={takeAudioUrl}
                  onEnded={() => stopReplayAudio()}
                  className="hidden"
                />
                {backingAudioUrl && (
                  <audio
                    ref={replayBackingAudioRef}
                    src={backingAudioUrl}
                    className="hidden"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleToggleFullReplay}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-[transform,background-color,border-color] duration-150 active:scale-[0.97] ${
                        isReplayingTake && activeReplayKey === "full"
                          ? "border-red-500 bg-red-800 text-on-accent"
                          : "border-white/[0.12] bg-white/[0.04] text-white hover:border-red-500/60"
                      }`}
                    >
                      {isReplayingTake && activeReplayKey === "full" ? (
                        <>
                          <Square className="h-3 w-3 fill-current" />
                          <span>Stop Replay</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3 w-3 fill-current text-red-400" />
                          <span>Play My Take + Backing</span>
                        </>
                      )}
                    </button>
                  </div>

                  {backingAudioUrl && (
                    <div className="flex items-center gap-2.5 text-xs text-slate-400">
                      <Volume2 className="h-3.5 w-3.5 text-red-400" />
                      <span>Backing Vol</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={replayBackingVol}
                        onChange={(e) =>
                          setReplayBackingVol(Number(e.target.value))
                        }
                        aria-label="Replay backing track volume"
                        className="w-24 accent-red-600"
                      />
                      <span className="w-9 tabular-nums text-xs text-slate-300">
                        {Math.round(replayBackingVol * 100)}%
                      </span>
                    </div>
                  )}
                </div>

                {recordedMistakes.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-xs text-slate-500">
                      Jump straight to a moment (guitar + backing synced):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {recordedMistakes.slice(0, 6).map((ev, idx) => {
                        const key = `mistake-${idx}`;
                        const isThisPlaying =
                          activeReplayKey === key && isReplayingTake;
                        return (
                          <button
                            key={`${ev.note}-${ev.bar}-${idx}`}
                            type="button"
                            onClick={() => handleReplayMoment(ev.offsetSec, key)}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 tabular-nums text-xs font-semibold transition-[transform,background-color,border-color] duration-150 active:scale-[0.97] ${
                              isThisPlaying
                                ? "border-red-500 bg-red-800 text-on-accent"
                                : "border-white/[0.1] bg-white/[0.03] text-slate-300 hover:border-red-500/60 hover:text-white"
                            }`}
                          >
                            {isThisPlaying ? (
                              <Square className="h-2.5 w-2.5 fill-current" />
                            ) : (
                              <Play className="h-3 w-3 fill-current text-red-400" />
                            )}
                            <span>{formatSec(ev.offsetSec)}</span>
                            <span className="text-slate-500">·</span>
                            <span>
                              {ev.note} over {ev.chord} (Bar {ev.bar})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* AI Coach Review Breakdown */}
            {coachFeedback && (
              <div className="space-y-4 border-t border-white/[0.08] pt-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-red-400" />
                    <h4 className="mk">
                      {coachFeedback.headline}
                    </h4>
                  </div>
                  <span className="tabular-nums text-xs font-bold text-red-400">
                    Score {coachFeedback.score}/100
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 text-xs font-semibold text-emerald-400">
                      What worked
                    </div>
                    <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
                      {coachFeedback.strengths.map((s, idx) => (
                        <li key={idx}>• {s}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-semibold text-red-400">
                      What to try next
                    </div>
                    <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
                      {coachFeedback.improvements.map((imp, idx) => {
                        const tipKey = `tip-${idx}`;
                        const tipOffset = findOffsetForTip(imp, idx);
                        const isTipPlaying =
                          activeReplayKey === tipKey && isReplayingTake;
                        return (
                          <li
                            key={idx}
                            className="flex items-start justify-between gap-2.5"
                          >
                            <span>• {imp}</span>
                            {takeAudioUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleReplayMoment(tipOffset, tipKey)
                                }
                                title="Hear this moment in your take"
                                className={`mt-0.5 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 py-1 tabular-nums text-xs font-semibold transition-[transform,background-color,border-color] duration-150 active:scale-[0.96] ${
                                  isTipPlaying
                                    ? "border-red-500 bg-red-800 text-on-accent"
                                    : "border-white/[0.12] bg-white/[0.03] text-slate-300 hover:border-red-500/60 hover:text-white"
                                }`}
                              >
                                {isTipPlaying ? (
                                  <Square className="h-2.5 w-2.5 fill-current" />
                                ) : (
                                  <Play className="h-2.5 w-2.5 fill-current text-red-400" />
                                )}
                                <span>{formatSec(tipOffset)}</span>
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>

                {coachFeedback.pro_tips && coachFeedback.pro_tips.length > 0 && (
                  <div className="border-t border-white/[0.06] pt-3">
                    <div className="mb-1.5 text-xs font-semibold text-slate-300">
                      Strat & phrasing tips
                    </div>
                    <ul className="space-y-1.5 text-xs leading-relaxed text-slate-400">
                      {coachFeedback.pro_tips.map((tip, idx) => (
                        <li key={idx}>• {tip}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {coachFeedback.tab_licks && coachFeedback.tab_licks.length > 0 && (
                  <div className="space-y-3 border-t border-white/[0.06] pt-4">
                    <div className="text-xs font-semibold text-red-400">
                      Suggested Guitar Tabs (Fix & Neck Connector Licks)
                    </div>
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                      {coachFeedback.tab_licks.map((lick, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-white/[0.08] bg-well p-3.5"
                        >
                          <div className="text-xs font-semibold text-white">
                            {lick.title}
                          </div>
                          <p className="mt-0.5 text-xs leading-snug text-slate-400">
                            {lick.purpose}
                          </p>
                          <pre className="mt-2.5 overflow-x-auto tabular-nums text-xs leading-[1.45] text-red-200/95">
                            {lick.tab}
                          </pre>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {coachFeedback.next_challenge && (
                  <p className="border-t border-white/[0.06] pt-3 text-xs leading-relaxed text-slate-400">
                    <span className="font-semibold text-slate-200">
                      Next loop challenge:{" "}
                    </span>
                    {coachFeedback.next_challenge}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div>
          <div className="mk mb-3 flex items-center gap-2">
            <Disc3
              className={`h-4 w-4 text-red-400 ${isPlaying ? "animate-spin" : ""}`}
            />
            <span>
              Progression in {noteName(keyIndex, style.flats)} ({style.name})
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {sheet.map((bar, idx) => {
              const chordLabel = formatBar(keyIndex, bar, style.flats);
              const isCurrent =
                isPlaying && (activeBarData.cell ?? currentBar % style.bars.length) === (bar.cell ?? idx);

              return (
                <Fragment key={`${style.id}-${idx}`}>
                {bar.part && (
                  <h3 className="mk col-span-full pt-3 first:pt-0">
                    {bar.part}
                  </h3>
                )}
                <div
                  className={`flex items-center justify-between rounded-lg border px-3.5 py-3 transition-colors duration-100 ${
                    isCurrent
                      ? "border-red-600/80 bg-red-800/20"
                      : "border-white/[0.07] bg-white/[0.015]"
                  }`}
                >
                  <div>
                    <span className="block tabular-nums text-xs text-slate-500">
                      Bar {(bar.inPart ?? idx) + 1}
                    </span>
                    <span
                      className={`text-lg font-bold ${
                        isCurrent ? "text-white" : "text-slate-200"
                      }`}
                    >
                      {chordLabel}
                    </span>
                  </div>
                  <span
                    className={`tabular-nums text-xs font-semibold ${
                      isCurrent ? "text-red-300" : "text-slate-500"
                    }`}
                  >
                    {bar.parts ? null : bar.roman}
                  </span>
                </div>
                </Fragment>
              );
            })}
          </div>
        </div>
      </section>

      {/* Recommended Solo Scales */}
      <section className="pt-8" hidden={noSong}>
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
          <Music className="h-4 w-4 text-red-400" />
          <span>Recommended solo scales</span>
        </div>

        <div className="grid grid-cols-1 divide-y divide-white/[0.06] border-y border-white/[0.06] md:grid-cols-3 md:divide-x md:divide-y-0">
          {style.recommendedScales.map((rec) => {
            const targetRoot = (keyIndex + (rec.rootOffset ?? 0)) % 12;
            const scaleName = `${noteName(targetRoot, style.flats)} ${rec.label}`;
            return (
              <div
                key={`${rec.scaleId}-${rec.label}`}
                className="flex flex-col justify-between py-4 md:px-5 first:md:pl-0 last:md:pr-0"
              >
                <div>
                  <div className="text-sm font-semibold text-white">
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
                  className="mt-4 inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-red-400 transition-colors hover:text-red-300"
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                  <span>Open on Fretboard</span>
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
