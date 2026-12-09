"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  AudioWaveform,
  Mic,
  MicOff,
  Music,
  RefreshCw,
  RotateCcw,
  Volume2,
} from "lucide-react";
import {
  ChordResult,
  NOTE_NAMES,
  PitchResult,
  STANDARD_GUITAR_STRINGS,
  computeChromaFromSpectrum,
  computeRms,
  detectChordFromChroma,
  detectPitch,
} from "@/lib/audioAnalysis";

interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

interface ChordRecognizerProps {
  mode: "tuner" | "chords";
}

export function ChordRecognizer({ mode }: ChordRecognizerProps) {
  const [devices, setDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("default");
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [inputLevel, setInputLevel] = useState(0);
  const [pitch, setPitch] = useState<PitchResult | null>(null);
  const [chord, setChord] = useState<ChordResult | null>(null);
  const [chroma, setChroma] = useState<number[]>(() => new Array(12).fill(0));
  const [chordHistory, setChordHistory] = useState<string[]>([]);
  const [playingRefFreq, setPlayingRefFreq] = useState<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const smoothedChromaRef = useRef<number[]>(new Array(12).fill(0));
  const stableChordRef = useRef<{ name: string; frames: number }>({
    name: "",
    frames: 0,
  });
  const lastHistoryChordRef = useRef<string>("");

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = list
        .filter((d) => d.kind === "audioinput")
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Audio Input ${idx + 1}`,
        }));
      setDevices(audioInputs);
    } catch {
      // Negeer als browser nog geen permissie heeft
    }
  }, []);

  useEffect(() => {
    refreshDevices();
  }, [refreshDevices]);

  const stopListening = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    smoothedChromaRef.current = new Array(12).fill(0);
    stableChordRef.current = { name: "", frames: 0 };
    setIsListening(false);
    setInputLevel(0);
    setPitch(null);
    setChord(null);
    setChroma(new Array(12).fill(0));
  }, []);

  // Ruim microfoon netjes op bij verlaten van de pagina/tab
  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  async function startListening() {
    setError(null);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "Your browser does not support microphone access (requires localhost or HTTPS)."
      );
      return;
    }

    try {
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      };
      if (selectedDeviceId && selectedDeviceId !== "default") {
        audioConstraints.deviceId = { exact: selectedDeviceId };
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
      });
      streamRef.current = stream;

      // Na toestemming kunnen we de echte namen van alle audio-interfaces ophalen
      await refreshDevices();

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);

      // Analyser voor toonhoogte (tijdsdomein)
      const pitchAnalyser = ctx.createAnalyser();
      pitchAnalyser.fftSize = 4096;

      // Analyser voor akkoordherkenning (hoge frequentieresolutie)
      const chordAnalyser = ctx.createAnalyser();
      chordAnalyser.fftSize = 8192;
      chordAnalyser.smoothingTimeConstant = 0.72;

      source.connect(pitchAnalyser);
      source.connect(chordAnalyser);

      const timeBuffer = new Float32Array(pitchAnalyser.fftSize);
      const freqBuffer = new Float32Array(chordAnalyser.frequencyBinCount);

      setIsListening(true);

      let frameCounter = 0;

      const analyze = () => {
        if (!audioCtxRef.current) return;

        pitchAnalyser.getFloatTimeDomainData(timeBuffer);
        chordAnalyser.getFloatFrequencyData(freqBuffer);

        const rms = computeRms(timeBuffer);
        const normalizedLevel = Math.min(100, Math.round(rms * 420));

        // Update UI met ~20 fps voor soepele maar rustige weergave
        frameCounter++;
        if (frameCounter % 3 === 0) {
          setInputLevel(normalizedLevel);

          if (rms > 0.01) {
            const detectedPitch = detectPitch(timeBuffer, ctx.sampleRate, 0.01);
            if (detectedPitch) {
              setPitch(detectedPitch);
            }

            const rawChroma = computeChromaFromSpectrum(
              freqBuffer,
              ctx.sampleRate,
              chordAnalyser.fftSize
            );

            // Exponential smoothing zodat akkoorden niet flikkeren
            const prev = smoothedChromaRef.current;
            const next = prev.map((val, idx) => val * 0.55 + rawChroma[idx] * 0.45);
            smoothedChromaRef.current = next;
            setChroma(next);

            const detectedChord = detectChordFromChroma(next);
            if (detectedChord) {
              if (stableChordRef.current.name === detectedChord.name) {
                stableChordRef.current.frames += 1;
              } else {
                stableChordRef.current = { name: detectedChord.name, frames: 1 };
              }

              // Pas tonen als het akkoord minimaal 3 updates stabiel is
              if (stableChordRef.current.frames >= 3) {
                setChord(detectedChord);
                if (
                  stableChordRef.current.frames === 5 &&
                  lastHistoryChordRef.current !== detectedChord.name
                ) {
                  lastHistoryChordRef.current = detectedChord.name;
                  setChordHistory((hist) => [detectedChord.name, ...hist].slice(0, 8));
                }
              }
            }
          } else {
            // Langzaam uitdempen bij stilte
            smoothedChromaRef.current = smoothedChromaRef.current.map((v) => v * 0.75);
            setChroma([...smoothedChromaRef.current]);
          }
        }

        rafRef.current = requestAnimationFrame(analyze);
      };

      rafRef.current = requestAnimationFrame(analyze);
    } catch (err) {
      stopListening();
      const message =
        err instanceof Error ? err.message : "Could not open microphone.";
      setError(
        `No access to audio input (${message}). Check your browser microphone permissions.`
      );
    }
  }

  function playReferenceTone(freq: number) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, ctx.currentTime);

      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.2);

      osc.connect(gain);
      gain.connect(ctx.destination);

      setPlayingRefFreq(freq);
      osc.start();
      osc.stop(ctx.currentTime + 1.25);
      osc.onended = () => {
        ctx.close().catch(() => {});
        setPlayingRefFreq((curr) => (curr === freq ? null : curr));
      };
    } catch {
      // Negeer als browser audio blokkeert
    }
  }

  // Bereken visuele positie van de stem-naald (0% = -50 cents, 50% = 0 cents, 100% = +50 cents)
  const clampedCents = pitch ? Math.max(-50, Math.min(50, pitch.cents)) : 0;
  const needlePercent = 50 + clampedCents;
  const isInTune = pitch !== null && Math.abs(pitch.cents) <= 4;

  const tuningStatus = !pitch
    ? "Pluck a single string..."
    : isInTune
      ? "In tune"
      : pitch.cents < 0
        ? "Too flat (tune up)"
        : "Too sharp (tune down)";

  return (
    <div className="space-y-6">
      {/* Audio input & controls */}
      <section className="rounded-2xl border border-slate-800 bg-[#12161e] p-5 shadow-lg">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex-1">
            <label
              htmlFor="audio-input-select"
              className="mb-1.5 block text-xs font-semibold tracking-wider text-slate-300 uppercase"
            >
              Microphone or Audio Interface
            </label>
            <div className="flex gap-2">
              <select
                id="audio-input-select"
                value={selectedDeviceId}
                disabled={isListening}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0b0e14] px-3.5 py-2.5 text-sm text-white focus:border-red-500 focus:outline-none disabled:opacity-60"
              >
                <option value="default">Default audio input</option>
                {devices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={refreshDevices}
                disabled={isListening}
                title="Refresh audio devices"
                className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-[#0b0e14] px-3 text-slate-300 transition hover:border-red-500/60 hover:text-red-300 disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={isListening ? stopListening : startListening}
            className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-extrabold tracking-wide uppercase transition ${
              isListening
                ? "border border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700"
                : "bg-red-800 text-white hover:bg-red-700"
            }`}
          >
            {isListening ? (
              <>
                <MicOff className="h-4 w-4" />
                Stop listening
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" />
                Start listening
              </>
            )}
          </button>
        </div>

        {/* Live input signal meter */}
        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-red-400" />
              Input Signal
            </span>
            <span className="font-mono text-slate-300">
              {isListening ? `${inputLevel}%` : "Off"}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#0b0e14] ring-1 ring-slate-800">
            <div
              className={`h-full transition-all duration-75 ${
                inputLevel > 82
                  ? "bg-red-500"
                  : inputLevel > 15
                    ? "bg-red-500/85"
                    : "bg-slate-600"
              }`}
              style={{ width: `${inputLevel}%` }}
            />
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Hoofdweergave: uitsluitend Stemmer OF Akkoordherkenning */}
      {mode === "tuner" ? (
        <section className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-gradient-to-b from-[#131924] to-[#0c1017] p-6 shadow-xl">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-bold tracking-[0.14em] text-red-400 uppercase">
              <AudioWaveform className="h-4 w-4" />
              Chromatic Tuner
            </span>
            <span className="font-mono text-xs text-slate-400">A4 = 440 Hz</span>
          </div>

          {/* Grote noot + frequentie */}
          <div className="my-8 text-center">
            <div
              className={`font-mono text-7xl font-extrabold tracking-tight transition ${
                isInTune
                  ? "text-emerald-400 drop-shadow-[0_0_24px_rgba(52,211,153,0.35)]"
                  : pitch
                    ? "text-white"
                    : "text-slate-600"
              }`}
            >
              {pitch ? (
                <>
                  {pitch.note}
                  <span className="text-4xl text-slate-400">{pitch.octave}</span>
                </>
              ) : (
                "--"
              )}
            </div>

            <div className="mt-3 flex items-center justify-center gap-3 font-mono text-sm">
              <span className="rounded-md border border-slate-800 bg-[#0b0e14] px-3 py-1 text-red-400">
                {pitch ? `${pitch.frequency.toFixed(1)} Hz` : "0.0 Hz"}
              </span>
              <span
                className={`rounded-md border px-3 py-1 ${
                  isInTune
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-800 bg-[#0b0e14] text-slate-300"
                }`}
              >
                {pitch
                  ? `${pitch.cents > 0 ? "+" : ""}${pitch.cents} cents`
                  : "0 cents"}
              </span>
            </div>

            <p
              className={`mt-3 text-sm font-semibold ${
                isInTune ? "text-emerald-400" : "text-slate-400"
              }`}
            >
              {tuningStatus}
            </p>
          </div>

          {/* Visuele stem-meter */}
          <div className="mb-8">
            <div className="relative h-5 rounded-full border border-slate-800 bg-[#0b0e14]">
              <div className="absolute top-0 bottom-0 left-[46%] right-[46%] bg-emerald-500/20" />
              <div className="absolute top-0 bottom-0 left-1/2 w-0.5 -translate-x-1/2 bg-emerald-400/70" />
              {pitch && (
                <div
                  className={`absolute top-1/2 h-7 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-75 ${
                    isInTune
                      ? "bg-emerald-400 shadow-[0_0_12px_#34d399]"
                      : "bg-red-500 shadow-[0_0_10px_#ef4444]"
                  }`}
                  style={{ left: `${needlePercent}%` }}
                />
              )}
            </div>
            <div className="mt-2 flex justify-between font-mono text-xs text-slate-500">
              <span>-50c (Flat)</span>
              <span>0c (In tune)</span>
              <span>+50c (Sharp)</span>
            </div>
          </div>

          {/* 6 standard guitar strings (reference tones) */}
          <div>
            <div className="mb-2.5 flex items-center justify-between text-xs font-semibold tracking-wider text-slate-400 uppercase">
              <span>Standard Guitar Tuning</span>
              <span className="flex items-center gap-1 text-slate-500">
                <Volume2 className="h-3.5 w-3.5" />
                Click for reference tone
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {STANDARD_GUITAR_STRINGS.map((str) => {
                const isMatched =
                  pitch !== null &&
                  pitch.note === str.note &&
                  pitch.octave === str.octave;
                const isPlaying = playingRefFreq === str.frequency;
                return (
                  <button
                    key={str.label}
                    type="button"
                    onClick={() => playReferenceTone(str.frequency)}
                    className={`cursor-pointer rounded-xl border px-2 py-3 text-center transition ${
                      isMatched
                        ? isInTune
                          ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                          : "border-red-500 bg-red-600/20 text-red-200"
                        : isPlaying
                          ? "border-sky-500 bg-sky-500/20 text-sky-200"
                          : "border-slate-800 bg-[#0b0e14] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <div className="font-mono text-sm font-bold">{str.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {str.frequency.toFixed(1)} Hz
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        <section className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-gradient-to-b from-[#131924] to-[#0c1017] p-6 shadow-xl">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-bold tracking-[0.14em] text-red-400 uppercase">
              <Music className="h-4 w-4" />
              Live Chord Recognition
            </span>
            {chord && (
              <span className="rounded-md border border-red-500/40 bg-red-600/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-red-300">
                {chord.confidence}% match
              </span>
            )}
          </div>

          {/* Large chord display */}
          <div className="my-8 text-center">
            <div
              className={`text-7xl font-extrabold tracking-tight ${
                chord
                  ? "text-red-400 drop-shadow-[0_0_24px_rgba(220,38,38,0.38)]"
                  : "text-slate-600"
              }`}
            >
              {chord ? chord.name : "--"}
            </div>
            <p className="mt-3 text-sm text-slate-300">
              {chord ? (
                <>
                  <span className="font-semibold text-white">{chord.quality}</span>
                  <span className="mx-2 text-slate-600">·</span>
                  <span className="font-mono text-slate-400">
                    Notes: {chord.notes.join(" - ")}
                  </span>
                </>
              ) : (
                <span className="text-slate-400">
                  Strum a full chord on your guitar...
                </span>
              )}
            </p>
          </div>

          {/* 12-note Chroma bars */}
          <div className="mb-7">
            <div className="mb-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Active Notes (Chroma Spectrum)
            </div>
            <div className="grid grid-cols-12 items-end gap-1.5 rounded-xl border border-slate-800 bg-[#0b0e14] p-4">
              {NOTE_NAMES.map((note, idx) => {
                const energy = chroma[idx] || 0;
                const isChordNote = chord?.notes.includes(note) ?? false;
                const heightPct = Math.max(8, Math.round(energy * 100));
                return (
                  <div key={note} className="flex flex-col items-center gap-1.5">
                    <div className="flex h-20 w-full items-end">
                      <div
                        className={`w-full rounded-t transition-all duration-75 ${
                          isChordNote
                            ? "bg-red-500"
                            : energy > 0.35
                              ? "bg-red-400/50"
                              : "bg-slate-700/70"
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={`font-mono text-xs font-bold ${
                        isChordNote ? "text-red-300" : "text-slate-500"
                      }`}
                    >
                      {note}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recently played chords */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                Recently Played Chords
              </span>
              {chordHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setChordHistory([]);
                    lastHistoryChordRef.current = "";
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs text-slate-500 transition hover:text-slate-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>

            {chordHistory.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#0b0e14]/60 px-3.5 py-3 text-xs text-slate-500">
                No chords detected yet.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {chordHistory.map((item, idx) => (
                  <span
                    key={`${item}-${idx}`}
                    className={`rounded-lg border px-3 py-1.5 font-mono text-sm font-bold ${
                      idx === 0
                        ? "border-red-500/60 bg-red-600/20 text-red-200"
                        : "border-slate-800 bg-[#0b0e14] text-slate-300"
                    }`}
                  >
                    {item}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
