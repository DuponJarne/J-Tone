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
    <div className="space-y-8">
      {/* Open audio input bar */}
      <section className="border-b border-white/[0.08] pb-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex-1">
            <label
              htmlFor="audio-input-select"
              className="mb-2 block text-xs font-medium text-slate-400"
            >
              Microphone or audio interface
            </label>
            <div className="flex gap-2">
              <select
                id="audio-input-select"
                value={selectedDeviceId}
                disabled={isListening}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="w-full rounded-lg border border-white/[0.09] bg-[#0b0d12] px-3.5 py-2.5 text-sm text-white transition-[border-color] duration-150 focus:border-red-500/70 focus:outline-none disabled:opacity-55"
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
                className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-white/[0.09] bg-white/[0.03] px-3 text-slate-400 transition-[border-color,color] duration-150 hover:border-white/[0.2] hover:text-white disabled:opacity-45"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={isListening ? stopListening : startListening}
            className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold transition-[transform,background-color,border-color] duration-150 active:scale-[0.98] ${
              isListening
                ? "border border-white/[0.15] bg-white/[0.06] text-white hover:bg-white/[0.1]"
                : "bg-red-800 text-white hover:bg-red-700"
            }`}
          >
            {isListening ? (
              <>
                <MicOff className="h-4 w-4" />
                <span>Stop Listening</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" />
                <span>Start Listening</span>
              </>
            )}
          </button>
        </div>

        {/* Live input signal meter */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-red-400" />
              Input signal
            </span>
            <span className="font-mono text-slate-400 tabular-nums">
              {isListening ? `${inputLevel}%` : "Off"}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={`h-full transition-[width] duration-75 ${
                inputLevel > 82
                  ? "bg-red-500"
                  : inputLevel > 15
                    ? "bg-red-600/85"
                    : "bg-slate-600"
              }`}
              style={{ width: `${inputLevel}%` }}
            />
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Main instrument display: Full-width 2-column studio split */}
      {mode === "tuner" ? (
        <section className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          {/* Left (7 cols): Wide Pitch Readout + Full-Width Cents Meter */}
          <div className="lg:col-span-7">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-2 font-medium text-slate-300">
                <AudioWaveform className="h-4 w-4 text-red-400" />
                Pitch Meter
              </span>
              <span className="font-mono tabular-nums">A4 = 440 Hz</span>
            </div>

            {/* Large note + frequency */}
            <div className="my-10 text-center">
              <div
                className={`font-mono text-8xl font-bold tracking-tight tabular-nums transition-colors duration-150 sm:text-9xl ${
                  isInTune
                    ? "text-emerald-400"
                    : pitch
                      ? "text-white"
                      : "text-slate-700"
                }`}
              >
                {pitch ? (
                  <>
                    {pitch.note}
                    <span className="text-4xl text-slate-500 sm:text-5xl">
                      {pitch.octave}
                    </span>
                  </>
                ) : (
                  "--"
                )}
              </div>

              <div className="mt-4 flex items-center justify-center gap-4 font-mono text-sm tabular-nums">
                <span className="text-slate-300">
                  {pitch ? `${pitch.frequency.toFixed(1)} Hz` : "0.0 Hz"}
                </span>
                <span className="text-slate-700">·</span>
                <span
                  className={
                    isInTune
                      ? "font-semibold text-emerald-400"
                      : "text-slate-400"
                  }
                >
                  {pitch
                    ? `${pitch.cents > 0 ? "+" : ""}${pitch.cents} cents`
                    : "0 cents"}
                </span>
              </div>

              <p
                className={`mt-2.5 text-sm font-medium ${
                  isInTune ? "text-emerald-400" : "text-slate-500"
                }`}
              >
                {tuningStatus}
              </p>
            </div>

            {/* Wide precision tuning meter */}
            <div>
              <div className="relative h-3.5 rounded-full bg-white/[0.06]">
                <div className="absolute top-0 right-[46%] bottom-0 left-[46%] rounded-full bg-emerald-500/20" />
                <div className="absolute top-0 bottom-0 left-1/2 w-px -translate-x-1/2 bg-emerald-400/80" />
                {pitch && (
                  <div
                    className={`absolute top-1/2 h-6 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left] duration-75 ${
                      isInTune ? "bg-emerald-400" : "bg-red-500"
                    }`}
                    style={{ left: `${needlePercent}%` }}
                  />
                )}
              </div>
              <div className="mt-2.5 flex justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                <span>-50c Flat</span>
                <span>0c In tune</span>
                <span>+50c Sharp</span>
              </div>
            </div>
          </div>

          {/* Right (5 cols): 6 Standard Guitar Strings Reference Rack */}
          <div className="border-t border-white/[0.08] pt-6 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
            <div className="mb-4 flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium text-slate-200">
                Standard tuning
              </span>
              <span className="flex items-center gap-1.5 text-slate-500">
                <Volume2 className="h-3.5 w-3.5" />
                Click to hear pitch
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2">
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
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-4 py-3.5 text-left transition-[transform,border-color,background-color] duration-150 active:scale-[0.97] ${
                      isMatched
                        ? isInTune
                          ? "border-emerald-500/70 bg-emerald-500/15 text-emerald-200"
                          : "border-red-600/70 bg-red-800/20 text-white"
                        : isPlaying
                          ? "border-white/40 bg-white/[0.08] text-white"
                          : "border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-white/[0.18]"
                    }`}
                  >
                    <span className="font-mono text-base font-bold">
                      {str.label}
                    </span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {str.frequency.toFixed(1)} Hz
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          {/* Left (8 cols): Large Detected Chord + Wide 12-Note Chroma Spectrum */}
          <div className="lg:col-span-8">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-2 font-medium text-slate-300">
                <Music className="h-4 w-4 text-red-400" />
                Detected Chord
              </span>
              {chord && (
                <span className="font-mono text-red-400 tabular-nums">
                  {chord.confidence}% match
                </span>
              )}
            </div>

            <div className="my-10 text-center">
              <div
                className={`text-8xl font-bold tracking-tight transition-colors duration-150 sm:text-9xl ${
                  chord ? "text-white" : "text-slate-700"
                }`}
              >
                {chord ? chord.name : "--"}
              </div>
              <p className="mt-3 text-sm text-slate-400">
                {chord ? (
                  <>
                    <span className="font-medium text-slate-200">
                      {chord.quality}
                    </span>
                    <span className="mx-2 text-slate-700">·</span>
                    <span className="font-mono text-slate-400">
                      {chord.notes.join(" · ")}
                    </span>
                  </>
                ) : (
                  "Strum a full chord on your guitar..."
                )}
              </p>
            </div>

            {/* Wide 12-note Chroma bars */}
            <div className="border-t border-white/[0.08] pt-6">
              <div className="mb-3 text-xs font-medium text-slate-400">
                Chroma spectrum
              </div>
              <div className="grid grid-cols-12 items-end gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 sm:p-5">
                {NOTE_NAMES.map((note, idx) => {
                  const energy = chroma[idx] || 0;
                  const isChordNote = chord?.notes.includes(note) ?? false;
                  const heightPct = Math.max(8, Math.round(energy * 100));
                  return (
                    <div
                      key={note}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <div className="flex h-24 w-full items-end">
                        <div
                          className={`w-full rounded-t transition-[height] duration-75 ${
                            isChordNote
                              ? "bg-red-600"
                              : energy > 0.35
                                ? "bg-red-500/45"
                                : "bg-white/[0.1]"
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span
                        className={`font-mono text-xs font-semibold ${
                          isChordNote ? "text-white" : "text-slate-500"
                        }`}
                      >
                        {note}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right (4 cols): Recently Played Chords Log */}
          <div className="border-t border-white/[0.08] pt-6 lg:col-span-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-200">
                Recently played
              </span>
              {chordHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setChordHistory([]);
                    lastHistoryChordRef.current = "";
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs text-slate-500 transition-colors hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            {chordHistory.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-500">
                No chords detected yet. Start listening and strum a chord to see
                your progression build up here.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06] border-y border-white/[0.06]">
                {chordHistory.map((item, idx) => (
                  <div
                    key={`${item}-${idx}`}
                    className="flex items-center justify-between py-2.5"
                  >
                    <span
                      className={`font-mono text-base font-bold ${
                        idx === 0 ? "text-red-400" : "text-slate-300"
                      }`}
                    >
                      {item}
                    </span>
                    <span className="font-mono text-[11px] text-slate-600">
                      {idx === 0 ? "Latest" : `#${idx + 1}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
