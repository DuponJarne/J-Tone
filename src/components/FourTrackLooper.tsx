"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkPlus,
  Circle,
  Download,
  FolderOpen,
  Mic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  SavedRiff,
  applySeamlessLoopFade,
  computeWaveformPeaks,
  detectLoopChordsHint,
  loadSavedRiffs,
  mixTracksToWavBlob,
  saveRiffToVault,
} from "@/lib/riffVaultStorage";
import { type SyncStatus, removeRiff, syncRiffs } from "@/lib/cloudSync";

interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

interface TrackState {
  id: number;
  name: string;
  buffer: AudioBuffer | null;
  peaks: number[];
  volume: number; // 0..1
  muted: boolean;
  solo: boolean;
}

type BarMode = 2 | 4 | 8 | 0; // 0 = Free length

const DEFAULT_TRACKS: TrackState[] = [
  { id: 1, name: "Rhythm / Chords", buffer: null, peaks: [], volume: 0.9, muted: false, solo: false },
  { id: 2, name: "Overdub / Lead", buffer: null, peaks: [], volume: 0.85, muted: false, solo: false },
  { id: 3, name: "Harmony / Riff", buffer: null, peaks: [], volume: 0.8, muted: false, solo: false },
  { id: 4, name: "Texture / Bass", buffer: null, peaks: [], volume: 0.8, muted: false, solo: false },
];

export function FourTrackLooper() {
  const [tracks, setTracks] = useState<TrackState[]>(DEFAULT_TRACKS);
  const [armedTrackId, setArmedTrackId] = useState<number>(1);
  const [bpm, setBpm] = useState<number>(96);
  const [barMode, setBarMode] = useState<BarMode>(4);
  const [countInEnabled, setCountInEnabled] = useState<boolean>(true);
  const [clickEnabled, setClickEnabled] = useState<boolean>(true);
  const [latencyMs, setLatencyMs] = useState<number>(25);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [countInBeat, setCountInBeat] = useState<number | null>(null); // 1..4
  const [playheadProgress, setPlayheadProgress] = useState<number>(0); // 0..1
  const [currentBeatDisplay, setCurrentBeatDisplay] = useState<{ bar: number; beat: number }>({
    bar: 1,
    beat: 1,
  });

  // Audio input & metering
  const [devices, setDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [inputLevel, setInputLevel] = useState<number>(0);
  const [inputReady, setInputReady] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Riff Vault state
  const [vaultRiffs, setVaultRiffs] = useState<SavedRiff[]>([]);
  const [riffTitle, setRiffTitle] = useState<string>("");
  const [riffChords, setRiffChords] = useState<string>("");
  const [riffNotes, setRiffNotes] = useState<string>("");
  const [justSaved, setJustSaved] = useState<boolean>(false);
  const [previewRiffId, setPreviewRiffId] = useState<string | null>(null);

  // Web Audio refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceInputRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const playingSourcesRef = useRef<
    Array<{ trackId: number; source: AudioBufferSourceNode; gain: GainNode }>
  >([]);
  const loopDurationRef = useRef<number>(0);
  const loopStartCtxTimeRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const lastClickBeatRef = useRef<number>(-1);
  const countInTimersRef = useRef<number[]>([]);

  // PCM recording capture refs
  const isCapturingRef = useRef<boolean>(false);
  const captureChunksRef = useRef<Float32Array[]>([]);
  const captureSamplesTotalRef = useRef<number>(0);
  const captureTargetSamplesRef = useRef<number | null>(null);
  const recordingTrackIdRef = useRef<number>(1);
  const autoStopTriggeredRef = useRef<boolean>(false);

  // Tap tempo refs
  const tapTimesRef = useRef<number[]>([]);

  // Preview audio element for Vault playback
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  // Keep latest tracks & settings accessible inside callbacks
  const tracksRef = useRef<TrackState[]>(tracks);
  tracksRef.current = tracks;
  const clickEnabledRef = useRef<boolean>(clickEnabled);
  clickEnabledRef.current = clickEnabled;
  const bpmRef = useRef<number>(bpm);
  bpmRef.current = bpm;
  const barModeRef = useRef<BarMode>(barMode);
  barModeRef.current = barMode;
  const latencyMsRef = useRef<number>(latencyMs);
  latencyMsRef.current = latencyMs;

  const hasAnyRecordedTrack = useMemo(
    () => tracks.some((t) => t.buffer !== null),
    [tracks]
  );

  const masterDurationSec = useMemo(() => {
    const firstWithBuf = tracks.find((t) => t.buffer !== null);
    if (firstWithBuf?.buffer) return firstWithBuf.buffer.duration;
    if (barMode > 0) return barMode * 4 * (60 / bpm);
    return 0;
  }, [tracks, barMode, bpm]);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>("syncing");
  const shareRiffs = useCallback(() => {
    setSyncStatus("syncing");
    void syncRiffs(() => void loadSavedRiffs().then(setVaultRiffs)).then(setSyncStatus);
  }, []);

  // Eerst wat hier al staat, daarna wat je op een ander toestel opnam
  useEffect(() => {
    void loadSavedRiffs().then(setVaultRiffs);
    shareRiffs();
  }, [shareRiffs]);

  // Enumerate audio input devices
  const refreshDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list
        .filter((d) => d.kind === "audioinput")
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Audio Input ${idx + 1}`,
        }));
      setDevices(inputs);

      // Prefer Fender Mustang LT25 USB Audio if connected
      if (!selectedDeviceId && inputs.length > 0) {
        const lt25 = inputs.find((d) => /mustang|fender|lt25/i.test(d.label));
        if (lt25) setSelectedDeviceId(lt25.deviceId);
      }
    } catch {
      // Ignore permission-gated enumeration errors until user records
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  // Synthesize crisp woodblock metronome click
  const playMetronomeClick = useCallback((accent: boolean, when?: number) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const t = when ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(accent ? 1320 : 880, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(accent ? 0.22 : 0.13, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  }, []);

  // Ensure AudioContext & live mic/USB input stream are ready
  const ensureAudioInput = useCallback(async (): Promise<AudioContext> => {
    let ctx = audioCtxRef.current;
    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      ctx = new AudioCtx();
      audioCtxRef.current = ctx;
    }
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    if (!streamRef.current) {
      const constraints: MediaStreamConstraints = {
        audio: {
          deviceId: selectedDeviceId ? { exact: selectedDeviceId } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);

      // ScriptProcessorNode gives 0ms-padding raw PCM Float32 samples for sample-locked loops
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      src.connect(proc);
      proc.connect(silentGain);
      silentGain.connect(ctx.destination);

      sourceInputRef.current = src;
      analyserRef.current = analyser;
      processorRef.current = proc;
      setInputReady(true);
      void refreshDevices();
    }

    return ctx;
  }, [selectedDeviceId, refreshDevices]);

  // Restart mic stream when user changes audio input device
  const handleDeviceChange = useCallback(
    async (newId: string) => {
      setSelectedDeviceId(newId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        sourceInputRef.current?.disconnect();
        processorRef.current?.disconnect();
        setInputReady(false);
      }
    },
    []
  );

  // Compute effective track gain accounting for Mute & Solo
  const computeTrackGain = (track: TrackState, allTracks: TrackState[]): number => {
    const anySolo = allTracks.some((t) => t.solo);
    if (track.muted) return 0;
    if (anySolo && !track.solo) return 0;
    return track.volume;
  };

  // Stop all currently playing loop buffer sources
  const stopPlaybackSources = useCallback(() => {
    for (const item of playingSourcesRef.current) {
      try {
        item.source.stop();
        item.source.disconnect();
        item.gain.disconnect();
      } catch {
        // Already stopped
      }
    }
    playingSourcesRef.current = [];
    if (clickTimerRef.current !== null) {
      window.clearInterval(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    lastClickBeatRef.current = -1;
  }, []);

  // Start sample-locked loop playback across all recorded tracks
  const startLoopPlayback = useCallback(
    (overrideTracks?: TrackState[], anchorTime?: number) => {
      const ctx = audioCtxRef.current;
      if (!ctx) return;
      const list = overrideTracks ?? tracksRef.current;
      const recorded = list.filter((t) => t.buffer !== null);
      if (recorded.length === 0) return;

      stopPlaybackSources();

      const masterDur = recorded[0].buffer!.duration;
      loopDurationRef.current = masterDur;
      const startAt = anchorTime ?? ctx.currentTime + 0.02;
      loopStartCtxTimeRef.current = startAt;

      const activeNodes: Array<{
        trackId: number;
        source: AudioBufferSourceNode;
        gain: GainNode;
      }> = [];

      for (const track of recorded) {
        const src = ctx.createBufferSource();
        src.buffer = track.buffer!;
        src.loop = true;
        src.loopStart = 0;
        src.loopEnd = masterDur;

        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(computeTrackGain(track, list), startAt);

        src.connect(gainNode);
        gainNode.connect(ctx.destination);
        src.start(startAt);
        activeNodes.push({ trackId: track.id, source: src, gain: gainNode });
      }

      playingSourcesRef.current = activeNodes;
      setIsPlaying(true);

      // Metronome click sync while playing
      lastClickBeatRef.current = -1;
      clickTimerRef.current = window.setInterval(() => {
        if (!clickEnabledRef.current || !audioCtxRef.current) return;
        const elapsed = audioCtxRef.current.currentTime - loopStartCtxTimeRef.current;
        if (elapsed < 0) return;
        const beatDur = 60 / bpmRef.current;
        const totalBeats = Math.floor(elapsed / beatDur);
        if (totalBeats !== lastClickBeatRef.current) {
          lastClickBeatRef.current = totalBeats;
          playMetronomeClick(totalBeats % 4 === 0);
        }
      }, 25);
    },
    [stopPlaybackSources, playMetronomeClick]
  );

  // Update live track gains whenever volume / mute / solo changes
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    for (const item of playingSourcesRef.current) {
      const track = tracks.find((t) => t.id === item.trackId);
      if (track) {
        item.gain.gain.setTargetAtTime(
          computeTrackGain(track, tracks),
          ctx.currentTime,
          0.015
        );
      }
    }
  }, [tracks]);

  // Finalize captured PCM into an AudioBuffer & start/continue loop playback
  const finishCapture = useCallback(() => {
    if (!isCapturingRef.current) return;
    isCapturingRef.current = false;
    autoStopTriggeredRef.current = false;
    setIsRecording(false);

    const ctx = audioCtxRef.current;
    if (!ctx) return;

    const sampleRate = ctx.sampleRate;
    const chunks = captureChunksRef.current;
    const totalCaptured = captureSamplesTotalRef.current;
    captureChunksRef.current = [];
    captureSamplesTotalRef.current = 0;

    if (totalCaptured < sampleRate * 0.25) {
      return;
    }

    // Concatenate raw Float32 PCM chunks
    const raw = new Float32Array(totalCaptured);
    let offset = 0;
    for (const chunk of chunks) {
      raw.set(chunk, offset);
      offset += chunk.length;
    }

    // Apply input latency compensation shift (trims initial latencyMs)
    const latencySamples = Math.min(
      Math.floor((latencyMsRef.current / 1000) * sampleRate),
      Math.floor(raw.length / 4)
    );
    const shifted = raw.subarray(latencySamples);

    // Determine exact target sample length
    const existingMaster = tracksRef.current.find(
      (t) => t.buffer !== null && t.id !== recordingTrackIdRef.current
    );
    const targetLen =
      captureTargetSamplesRef.current ??
      (existingMaster?.buffer
        ? existingMaster.buffer.length
        : shifted.length);

    const fitted = new Float32Array(targetLen);
    fitted.set(shifted.subarray(0, Math.min(shifted.length, targetLen)));

    const smooth = applySeamlessLoopFade(fitted, sampleRate, 8);
    const audioBuf = ctx.createBuffer(1, smooth.length, sampleRate);
    audioBuf.copyToChannel(smooth as Float32Array<ArrayBuffer>, 0);

    const peaks = computeWaveformPeaks(smooth, 96);
    const targetTrackId = recordingTrackIdRef.current;

    const updatedTracks = tracksRef.current.map((t) =>
      t.id === targetTrackId ? { ...t, buffer: audioBuf, peaks } : t
    );

    setTracks(updatedTracks);

    // Auto-detect chords on Track 1 if user hasn't typed chords yet
    if (targetTrackId === 1) {
      const slices = barModeRef.current > 0 ? barModeRef.current : 4;
      const hint = detectLoopChordsHint(smooth, sampleRate, slices);
      if (hint) {
        setRiffChords((prev) => prev || hint);
      }
    }

    // Auto-arm the next empty track so user can immediately overdub with Spacebar!
    const nextEmpty = updatedTracks.find((t) => t.buffer === null);
    if (nextEmpty) {
      setArmedTrackId(nextEmpty.id);
    }

    // Immediately lock into seamless loop playback!
    startLoopPlayback(updatedTracks);
  }, [startLoopPlayback]);

  // Attach PCM capture callback whenever processor is ready
  useEffect(() => {
    const proc = processorRef.current;
    if (!proc) return;
    proc.onaudioprocess = (ev: AudioProcessingEvent) => {
      if (!isCapturingRef.current) return;
      const input = ev.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input.length);
      copy.set(input);
      captureChunksRef.current.push(copy);
      captureSamplesTotalRef.current += copy.length;

      const target = captureTargetSamplesRef.current;
      const latencyPad = Math.floor(
        (latencyMsRef.current / 1000) * (audioCtxRef.current?.sampleRate ?? 44100)
      );
      if (
        target !== null &&
        !autoStopTriggeredRef.current &&
        captureSamplesTotalRef.current >= target + latencyPad
      ) {
        autoStopTriggeredRef.current = true;
        window.setTimeout(() => {
          finishCapture();
        }, 0);
      }
    };
  }, [inputReady, finishCapture]);

  // Clear pending count-in timers
  const clearCountInTimers = useCallback(() => {
    for (const id of countInTimersRef.current) {
      window.clearTimeout(id);
    }
    countInTimersRef.current = [];
    setCountInBeat(null);
  }, []);

  // Begin recording on the currently armed track
  const startRecording = useCallback(async () => {
    setErrorMsg(null);
    try {
      const ctx = await ensureAudioInput();
      clearCountInTimers();

      const targetTrackId = armedTrackId;
      recordingTrackIdRef.current = targetTrackId;

      const existingMaster = tracksRef.current.find(
        (t) => t.buffer !== null && t.id !== targetTrackId
      );

      // Compute exact target length in samples (null only for Free-length first track)
      let targetSamples: number | null = null;
      if (existingMaster?.buffer) {
        targetSamples = existingMaster.buffer.length;
      } else if (barMode > 0) {
        const durSec = barMode * 4 * (60 / bpm);
        targetSamples = Math.round(durSec * ctx.sampleRate);
      }

      const beginCaptureNow = () => {
        captureChunksRef.current = [];
        captureSamplesTotalRef.current = 0;
        captureTargetSamplesRef.current = targetSamples;
        autoStopTriggeredRef.current = false;
        isCapturingRef.current = true;
        setIsRecording(true);
        setCountInBeat(null);

        // If other tracks exist, start them right in sync for overdubbing!
        if (existingMaster) {
          const otherTracks = tracksRef.current.map((t) =>
            t.id === targetTrackId ? { ...t, buffer: null } : t
          );
          startLoopPlayback(otherTracks, ctx.currentTime);
        } else {
          // Track 1 fresh recording: anchor playhead to now + run click if enabled
          loopDurationRef.current =
            targetSamples !== null ? targetSamples / ctx.sampleRate : 0;
          loopStartCtxTimeRef.current = ctx.currentTime;
          lastClickBeatRef.current = -1;
          if (clickTimerRef.current !== null) {
            window.clearInterval(clickTimerRef.current);
          }
          clickTimerRef.current = window.setInterval(() => {
            if (!clickEnabledRef.current || !audioCtxRef.current) return;
            const elapsed =
              audioCtxRef.current.currentTime - loopStartCtxTimeRef.current;
            if (elapsed < 0) return;
            const beatDur = 60 / bpmRef.current;
            const totalBeats = Math.floor(elapsed / beatDur);
            if (totalBeats !== lastClickBeatRef.current) {
              lastClickBeatRef.current = totalBeats;
              playMetronomeClick(totalBeats % 4 === 0);
            }
          }, 25);
        }
      };

      // Optional 1-bar count-in before recording starts
      if (countInEnabled) {
        stopPlaybackSources();
        setIsPlaying(false);
        const beatMs = (60 / bpm) * 1000;
        for (let b = 0; b < 4; b++) {
          const timerId = window.setTimeout(() => {
            setCountInBeat(b + 1);
            playMetronomeClick(b === 0);
          }, b * beatMs);
          countInTimersRef.current.push(timerId);
        }
        const goTimer = window.setTimeout(() => {
          beginCaptureNow();
        }, 4 * beatMs);
        countInTimersRef.current.push(goTimer);
      } else {
        beginCaptureNow();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not access microphone or LT25 USB audio input."
      );
    }
  }, [
    ensureAudioInput,
    clearCountInTimers,
    armedTrackId,
    barMode,
    bpm,
    countInEnabled,
    startLoopPlayback,
    stopPlaybackSources,
    playMetronomeClick,
  ]);

  const handleStopAll = useCallback(() => {
    clearCountInTimers();
    if (isCapturingRef.current) {
      finishCapture();
      return;
    }
    stopPlaybackSources();
    setIsPlaying(false);
    setPlayheadProgress(0);
    setCurrentBeatDisplay({ bar: 1, beat: 1 });
  }, [clearCountInTimers, finishCapture, stopPlaybackSources]);

  const handleTogglePlay = useCallback(async () => {
    if (isRecording) {
      finishCapture();
      return;
    }
    if (isPlaying) {
      stopPlaybackSources();
      setIsPlaying(false);
      return;
    }
    if (!hasAnyRecordedTrack) {
      await startRecording();
      return;
    }
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === "suspended") {
      await audioCtxRef.current.resume();
    }
    startLoopPlayback();
  }, [
    isRecording,
    isPlaying,
    hasAnyRecordedTrack,
    finishCapture,
    stopPlaybackSources,
    startRecording,
    startLoopPlayback,
  ]);

  const handleClearTrack = useCallback(
    (trackId: number) => {
      const next = tracksRef.current.map((t) =>
        t.id === trackId ? { ...t, buffer: null, peaks: [] } : t
      );
      setTracks(next);
      setArmedTrackId(trackId);
      if (isPlaying) {
        if (next.some((t) => t.buffer !== null)) {
          startLoopPlayback(next);
        } else {
          stopPlaybackSources();
          setIsPlaying(false);
          setPlayheadProgress(0);
        }
      }
    },
    [isPlaying, startLoopPlayback, stopPlaybackSources]
  );

  const handleClearAllTracks = useCallback(() => {
    clearCountInTimers();
    isCapturingRef.current = false;
    setIsRecording(false);
    stopPlaybackSources();
    setIsPlaying(false);
    setPlayheadProgress(0);
    setTracks(DEFAULT_TRACKS);
    setArmedTrackId(1);
    setRiffChords("");
    setRiffTitle("");
    setRiffNotes("");
  }, [clearCountInTimers, stopPlaybackSources]);

  // Tap Tempo
  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-5);
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const avgMs = sum / (recent.length - 1);
      const nextBpm = Math.max(60, Math.min(180, Math.round(60000 / avgMs)));
      setBpm(nextBpm);
    }
  };

  // Keyboard shortcuts: Space = Record/Stop/Play, R = Record armed track, M = Metronome
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el?.isContentEditable
      ) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (isRecording) {
          finishCapture();
        } else if (countInBeat !== null) {
          clearCountInTimers();
        } else if (isPlaying) {
          stopPlaybackSources();
          setIsPlaying(false);
        } else {
          void handleTogglePlay();
        }
      } else if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (isRecording) {
          finishCapture();
        } else {
          void startRecording();
        }
      } else if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setClickEnabled((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isRecording,
    isPlaying,
    countInBeat,
    finishCapture,
    clearCountInTimers,
    stopPlaybackSources,
    handleTogglePlay,
    startRecording,
  ]);

  // Animation frame loop for live input level meter & loop playhead needle
  useEffect(() => {
    const timeData = new Uint8Array(256);
    const tick = () => {
      if (analyserRef.current) {
        analyserRef.current.getByteTimeDomainData(timeData);
        let peak = 0;
        for (let i = 0; i < timeData.length; i++) {
          const v = Math.abs(timeData[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setInputLevel(Math.min(1, peak * 1.8));
      }

      if ((isPlaying || isRecording) && audioCtxRef.current) {
        const dur = loopDurationRef.current;
        const elapsed = Math.max(
          0,
          audioCtxRef.current.currentTime - loopStartCtxTimeRef.current
        );
        if (dur > 0) {
          const frac = (elapsed % dur) / dur;
          setPlayheadProgress(frac);
          const beatDur = 60 / bpmRef.current;
          const totalBeats = Math.floor((elapsed % dur) / beatDur);
          setCurrentBeatDisplay({
            bar: Math.floor(totalBeats / 4) + 1,
            beat: (totalBeats % 4) + 1,
          });
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, isRecording]);

  // Cleanup Web Audio & preview URL on unmount
  useEffect(() => {
    return () => {
      clearCountInTimers();
      stopPlaybackSources();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewAudioRef.current?.pause();
    };
  }, [clearCountInTimers, stopPlaybackSources]);

  // Build mixed WAV from active tracks
  const buildMixedWav = (): Blob | null => {
    const activeTracks = tracks
      .filter((t) => t.buffer !== null)
      .map((t) => ({
        samples: t.buffer!.getChannelData(0),
        volume: computeTrackGain(t, tracks),
      }))
      .filter((t) => t.volume > 0);
    if (activeTracks.length === 0) return null;
    const sr =
      tracks.find((t) => t.buffer !== null)?.buffer?.sampleRate ?? 44100;
    return mixTracksToWavBlob(activeTracks, sr);
  };

  const handleSaveToVault = async () => {
    const wavBlob = buildMixedWav();
    if (!wavBlob) return;
    const recordedCount = tracks.filter((t) => t.buffer !== null).length;
    const title =
      riffTitle.trim() ||
      `Riff ${new Date().toLocaleDateString()} · ${bpm} BPM`;

    const riff: SavedRiff = {
      id: `riff_${Date.now()}`,
      title,
      bpm,
      bars: barMode > 0 ? barMode : Math.max(1, Math.round(masterDurationSec / (4 * (60 / bpm)))),
      durationSec: Number(masterDurationSec.toFixed(2)),
      trackCount: recordedCount,
      chords: riffChords.trim(),
      notes: riffNotes.trim(),
      createdAt: new Date().toISOString(),
      wavBlob,
    };

    await saveRiffToVault(riff);
    setVaultRiffs((prev) => [riff, ...prev]);
    shareRiffs();
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2000);
  };

  const handleExportWav = (blob?: Blob | null, filename?: string) => {
    const targetBlob = blob ?? buildMixedWav();
    if (!targetBlob) return;
    const url = URL.createObjectURL(targetBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(filename || riffTitle.trim() || "jtone-riff")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleTogglePreviewRiff = (riff: SavedRiff) => {
    if (previewRiffId === riff.id) {
      previewAudioRef.current?.pause();
      setPreviewRiffId(null);
      return;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const url = URL.createObjectURL(riff.wavBlob);
    previewUrlRef.current = url;
    const audio = new Audio(url);
    audio.loop = true;
    previewAudioRef.current = audio;
    setPreviewRiffId(riff.id);
    void audio.play();
  };

  const handleLoadRiffIntoTrack1 = async (riff: SavedRiff) => {
    try {
      let ctx = audioCtxRef.current;
      if (!ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        ctx = new AudioCtx();
        audioCtxRef.current = ctx;
      }
      if (ctx.state === "suspended") await ctx.resume();

      const arrBuf = await riff.wavBlob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrBuf);
      const peaks = computeWaveformPeaks(decoded.getChannelData(0), 96);

      stopPlaybackSources();
      setIsPlaying(false);

      const loaded: TrackState[] = DEFAULT_TRACKS.map((t) =>
        t.id === 1
          ? { ...t, name: riff.title, buffer: decoded, peaks }
          : { ...t }
      );
      setTracks(loaded);
      setBpm(riff.bpm);
      setRiffTitle(riff.title);
      setRiffChords(riff.chords);
      setRiffNotes(riff.notes);
      setArmedTrackId(2);
      startLoopPlayback(loaded);
    } catch {
      setErrorMsg("Could not decode saved WAV riff into Track 1.");
    }
  };

  const handleDeleteRiff = async (id: string) => {
    if (previewRiffId === id) {
      previewAudioRef.current?.pause();
      setPreviewRiffId(null);
    }
    await removeRiff(id);
    setVaultRiffs((prev) => prev.filter((r) => r.id !== id));
    shareRiffs();
  };

  const activeBarsTotal = barMode > 0 ? barMode : 4;

  return (
    <div className="divide-y divide-ink/[0.08]">
      {/* 1. COMPACT TRANSPORT & TIMING BAR (ABOVE THE FOLD) */}
      <section className="pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Primary Transport Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => (isRecording ? finishCapture() : void startRecording())}
              className={`jt-btn-press inline-flex cursor-pointer items-center gap-2 rounded-md px-4 py-2.5 text-xs font-bold tracking-wide transition-colors ${
                isRecording
                  ? "bg-red-600 text-on-accent"
                  : countInBeat !== null
                    ? "bg-amber-600 text-white"
                    : "bg-red-700 text-on-accent hover:bg-red-600"
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop Rec (TRK 0{armedTrackId})</span>
                </>
              ) : countInBeat !== null ? (
                <>
                  <Circle className="h-3.5 w-3.5 animate-pulse fill-current" />
                  <span>Count-in · {countInBeat}</span>
                </>
              ) : (
                <>
                  <Circle className="h-3.5 w-3.5 fill-current" />
                  <span>Rec TRK 0{armedTrackId}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleTogglePlay()}
              disabled={!hasAnyRecordedTrack && !isRecording}
              className="jt-btn-press inline-flex cursor-pointer items-center gap-2 rounded-md border border-ink/14 px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-red-500/60 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Play</span>
                </>
              )}
            </button>

            {(isPlaying || isRecording || countInBeat !== null) && (
              <button
                type="button"
                onClick={handleStopAll}
                className="jt-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-ink/14 px-3 py-2.5 text-xs font-semibold text-ink-muted hover:text-ink"
              >
                <Square className="h-3 w-3" />
                <span>Stop</span>
              </button>
            )}

            {hasAnyRecordedTrack && (
              <button
                type="button"
                onClick={handleClearAllTracks}
                title="Clear all 4 tracks"
                className="jt-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-ink/12 px-3 py-2.5 text-xs font-medium text-ink-muted hover:border-red-500/40 hover:text-red-400"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* Timing & Metronome Controls */}
          <div className="flex flex-wrap items-center gap-3">
            {/* BPM + Tap */}
            <div className="flex items-center gap-2 rounded-md border border-ink/12 px-2.5 py-1.5">
              <span className="tabular-nums text-xs font-semibold text-ink-muted">
                BPM
              </span>
              <input
                type="range"
                min={60}
                max={180}
                value={bpm}
                disabled={hasAnyRecordedTrack}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="w-20 cursor-pointer disabled:opacity-40"
              />
              <span className="w-8 text-right tabular-nums text-xs font-bold text-ink">
                {bpm}
              </span>
              <button
                type="button"
                disabled={hasAnyRecordedTrack}
                onClick={handleTapTempo}
                className="cursor-pointer rounded border border-ink/14 px-2 py-0.5 tabular-nums text-xs font-semibold text-ink-muted hover:text-ink disabled:opacity-40"
              >
                Tap
              </button>
            </div>

            {/* Bars length selector */}
            <div className="flex items-center rounded-md border border-ink/12 p-0.5 tabular-nums text-xs">
              {([2, 4, 8, 0] as BarMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={hasAnyRecordedTrack}
                  onClick={() => setBarMode(m)}
                  className={`cursor-pointer rounded px-2.5 py-1 font-semibold transition-colors disabled:opacity-45 ${
                    barMode === m
                      ? "bg-red-700 text-on-accent"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {m === 0 ? "Free" : `${m} Bars`}
                </button>
              ))}
            </div>

            {/* Count-in & Click toggles */}
            <button
              type="button"
              onClick={() => setCountInEnabled((v) => !v)}
              className={`cursor-pointer rounded-md border px-2.5 py-1.5 tabular-nums text-xs font-semibold transition-colors ${
                countInEnabled
                  ? "border-red-500/50 bg-red-800/15 text-red-300"
                  : "border-ink/12 text-ink-muted hover:text-ink"
              }`}
            >
              1-Bar Count
            </button>

            <button
              type="button"
              onClick={() => setClickEnabled((v) => !v)}
              className={`cursor-pointer rounded-md border px-2.5 py-1.5 tabular-nums text-xs font-semibold transition-colors ${
                clickEnabled
                  ? "border-red-500/50 bg-red-800/15 text-red-300"
                  : "border-ink/12 text-ink-muted hover:text-ink"
              }`}
            >
              Click {clickEnabled ? "On" : "Off"}
            </button>
          </div>
        </div>

        {/* Live Loop Playhead & Bar Counter */}
        <div className="mt-4 flex items-center gap-3">
          <div className="flex items-center gap-2 tabular-nums text-xs">
            <span className="font-bold text-red-400">
              {countInBeat !== null
                ? `COUNT ${countInBeat}/4`
                : `BAR ${currentBeatDisplay.bar} · BEAT ${currentBeatDisplay.beat}`}
            </span>
            <span className="text-ink-dim">·</span>
            <span className="text-ink-muted">
              {masterDurationSec > 0 ? `${masterDurationSec.toFixed(1)}s loop` : "Free length"}
            </span>
          </div>

          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-ink/[0.08]">
            {/* Bar division markers */}
            {Array.from({ length: activeBarsTotal - 1 }, (_, i) => (
              <span
                key={i}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-ink/20"
                style={{ left: `${((i + 1) / activeBarsTotal) * 100}%` }}
              />
            ))}
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${Math.max(0, Math.min(100, playheadProgress * 100))}%`,
                backgroundColor: "var(--accent-bright)",
              }}
            />
          </div>

          <span className="hidden tabular-nums text-xs text-ink-dim sm:inline">
            Space = Play/Stop · R = Rec · M = Click
          </span>
        </div>

        {errorMsg && (
          <p className="mt-3 text-xs font-medium text-red-400">{errorMsg}</p>
        )}
      </section>

      {/* 2. FOUR TRACKS */}
      <section className="py-6">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-sm font-bold tracking-tight text-ink">
            Tracks
          </h2>
          <span className="tabular-nums text-xs text-ink-muted">
            Click a track to arm · Track 1 sets loop length
          </span>
        </div>

        <div className="divide-y divide-ink/[0.08] border-y border-ink/[0.08]">
          {tracks.map((track) => {
            const isArmed = armedTrackId === track.id;
            const isRecThis = isRecording && recordingTrackIdRef.current === track.id;
            const hasAudio = track.buffer !== null;

            return (
              <div
                key={track.id}
                onClick={() => setArmedTrackId(track.id)}
                className={`flex flex-col gap-3 py-3.5 transition-colors sm:flex-row sm:items-center sm:gap-4 ${
                  isArmed ? "bg-red-900/[0.08] px-2.5 -mx-2.5 rounded-lg" : ""
                }`}
              >
                {/* Left: Arm dot + Track code + editable name */}
                <div className="flex w-full shrink-0 items-center gap-2.5 sm:w-44">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setArmedTrackId(track.id);
                    }}
                    title={`Arm Track ${track.id}`}
                    className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                      isRecThis
                        ? "animate-pulse border-red-500 bg-red-600 text-on-accent"
                        : isArmed
                          ? "border-red-500 bg-red-600/20 text-red-400"
                          : "border-ink/16 text-ink-dim hover:border-red-500/50"
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full bg-current" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 tabular-nums text-xs font-bold">
                      <span className={isArmed ? "text-red-400" : "text-ink-muted"}>
                        TRK 0{track.id}
                      </span>
                      {isRecThis && (
                        <span className="text-red-500">· REC</span>
                      )}
                      {hasAudio && !isRecThis && (
                        <span className="text-ink-dim">
                          · {track.buffer!.duration.toFixed(1)}s
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={track.name}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setTracks((prev) =>
                          prev.map((t) =>
                            t.id === track.id ? { ...t, name: e.target.value } : t
                          )
                        )
                      }
                      aria-label={`Track ${track.id} name`}
                      className="jt-inline-input mt-0.5 w-full truncate bg-transparent text-xs font-semibold text-ink focus:outline-none"
                    />
                  </div>
                </div>

                {/* Center: Waveform Lane with Live Playhead */}
                <div className="relative flex h-12 flex-1 items-center overflow-hidden rounded-md border border-ink/[0.09] bg-ink/[0.025] px-2">
                  {hasAudio ? (
                    <>
                      <div className="flex h-full w-full items-center gap-[2px]">
                        {track.peaks.map((pk, idx) => (
                          <div
                            key={idx}
                            className="flex-1 rounded-full transition-opacity"
                            style={{
                              height: `${Math.max(8, Math.round(pk * 88))}%`,
                              backgroundColor: track.muted
                                ? "var(--ink-dim)"
                                : "var(--accent-bright)",
                              opacity: track.muted ? 0.35 : 0.85,
                            }}
                          />
                        ))}
                      </div>
                      {(isPlaying || isRecording) && (
                        <div
                          className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-ink"
                          style={{
                            left: `${Math.max(0, Math.min(100, playheadProgress * 100))}%`,
                          }}
                        />
                      )}
                    </>
                  ) : (
                    <div className="flex w-full items-center justify-between px-2 tabular-nums text-xs text-ink-dim">
                      <span>
                        {isRecThis
                          ? "Recording live take..."
                          : isArmed
                            ? "Armed — press Rec or R to record"
                            : "Empty track"}
                      </span>
                      {isRecThis && (
                        <span className="h-2 w-2 animate-ping rounded-full bg-red-500" />
                      )}
                    </div>
                  )}
                </div>

                {/* Right: Mute / Solo / Volume / Clear */}
                <div
                  className="flex shrink-0 items-center gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setTracks((prev) =>
                        prev.map((t) =>
                          t.id === track.id ? { ...t, muted: !t.muted } : t
                        )
                      )
                    }
                    title="Mute track"
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded tabular-nums text-xs font-bold transition-colors ${
                      track.muted
                        ? "bg-red-700 text-on-accent"
                        : "border border-ink/14 text-ink-muted hover:text-ink"
                    }`}
                  >
                    M
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setTracks((prev) =>
                        prev.map((t) =>
                          t.id === track.id ? { ...t, solo: !t.solo } : t
                        )
                      )
                    }
                    title="Solo track"
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded tabular-nums text-xs font-bold transition-colors ${
                      track.solo
                        ? "bg-amber-600 text-white"
                        : "border border-ink/14 text-ink-muted hover:text-ink"
                    }`}
                  >
                    S
                  </button>

                  <div className="flex items-center gap-1.5">
                    {track.muted || track.volume === 0 ? (
                      <VolumeX className="h-3.5 w-3.5 text-ink-dim" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-ink-muted" />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={track.volume}
                      aria-label={`Track ${track.id} volume`}
                      onChange={(e) =>
                        setTracks((prev) =>
                          prev.map((t) =>
                            t.id === track.id
                              ? { ...t, volume: Number(e.target.value) }
                              : t
                          )
                        )
                      }
                      className="w-20 cursor-pointer"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!hasAudio}
                    onClick={() => handleClearTrack(track.id)}
                    title={`Clear Track ${track.id}`}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-ink/12 text-ink-muted hover:border-red-500/50 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. SAVE TO RIFF VAULT BAR (appears when at least 1 track is recorded) */}
      {hasAnyRecordedTrack && (
        <section className="py-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-red-400" />
              <h3 className="font-display text-sm font-bold text-ink">
                Save to Riff Vault
              </h3>
            </div>
            <span className="tabular-nums text-xs text-ink-muted">
              Stored locally in browser (IndexedDB) + instant .WAV export
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <input
              type="text"
              value={riffTitle}
              onChange={(e) => setRiffTitle(e.target.value)}
              placeholder="Riff title (e.g. Late Night Blues in Am)"
              className="jt-input rounded-md px-3 py-2 text-xs sm:col-span-4"
            />
            <input
              type="text"
              value={riffChords}
              onChange={(e) => setRiffChords(e.target.value)}
              placeholder="Chords / Key (auto-detected on Track 1)"
              className="jt-input rounded-md px-3 py-2 tabular-nums text-xs sm:col-span-4"
            />
            <div className="flex items-center gap-2 sm:col-span-4">
              <button
                type="button"
                onClick={() => void handleSaveToVault()}
                className="jt-btn-press inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-600"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                <span>{justSaved ? "Saved to Vault!" : "Save Riff"}</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportWav()}
                className="jt-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-ink/14 px-3 py-2 text-xs font-semibold text-ink hover:border-red-500/50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>.WAV</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 4. RIFF VAULT ARCHIVE */}
      <section className="py-6">
        <div className="mb-3 flex items-baseline justify-between">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-red-400" />
            <h2 className="font-display text-sm font-bold text-ink">
              Riff Vault
            </h2>
            <span className="tabular-nums text-xs text-ink-muted">
              ({vaultRiffs.length})
            </span>
          </div>
          <span className="text-xs text-ink-muted" role="status">
            {syncStatus === "syncing" ? (
              "Syncing your riffs"
            ) : syncStatus === "synced" ? (
              "On all your devices"
            ) : syncStatus === "local" ? (
              "Only on this device"
            ) : (
              <button type="button" className="cursor-pointer underline underline-offset-4" onClick={shareRiffs}>
                Not everything synced. Try again
              </button>
            )}
          </span>
        </div>

        {vaultRiffs.length === 0 ? (
          <p className="text-xs text-ink-muted">
            No riffs saved yet. Record a chord progression on Track 1, layer a
            solo on Track 2, and save it here so you never lose an idea.
          </p>
        ) : (
          <div className="divide-y divide-ink/[0.08]">
            {vaultRiffs.map((riff) => {
              const isPreviewing = previewRiffId === riff.id;
              return (
                <div
                  key={riff.id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleTogglePreviewRiff(riff)}
                      className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                        isPreviewing
                          ? "border-red-500 bg-red-700 text-on-accent"
                          : "border-ink/16 text-ink hover:border-red-500/60"
                      }`}
                    >
                      {isPreviewing ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-ink">
                        {riff.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 tabular-nums text-xs text-ink-muted">
                        <span>{riff.bpm} BPM</span>
                        <span>·</span>
                        <span>{riff.durationSec}s</span>
                        <span>·</span>
                        <span>
                          {riff.trackCount} {riff.trackCount === 1 ? "track" : "tracks"}
                        </span>
                        {riff.chords && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-red-400">
                              {riff.chords}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleLoadRiffIntoTrack1(riff)}
                      className="cursor-pointer rounded-md border border-ink/14 px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-red-500/60"
                    >
                      Load to track 1
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportWav(riff.wavBlob, riff.title)}
                      title="Download WAV"
                      className="cursor-pointer rounded-md border border-ink/14 p-1.5 text-ink-muted hover:text-ink"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteRiff(riff.id)}
                      title="Delete riff"
                      className="cursor-pointer rounded-md border border-ink/14 p-1.5 text-ink-muted hover:border-red-500/50 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. AUDIO INPUT & LT25 ROUTING STRIP (BELOW THE FOLD) */}
      <section className="pt-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
          <div className="min-w-0 sm:col-span-6">
            <label
              htmlFor="looper-audio-input"
              className="mb-1.5 flex items-center gap-1.5 tabular-nums text-xs font-semibold text-ink-muted"
            >
              <Mic className="h-3 w-3 text-red-400" />
              <span>Audio Input (LT25 USB or Mic)</span>
            </label>
            <div className="flex min-w-0 items-center gap-2">
              <select
                id="looper-audio-input"
                value={selectedDeviceId}
                onChange={(e) => void handleDeviceChange(e.target.value)}
                className="jt-input w-full min-w-0 flex-1 truncate rounded-md px-3 py-2 text-xs"
              >
                <option value="">Default audio input</option>
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void refreshDevices()}
                title="Refresh audio inputs"
                className="shrink-0 cursor-pointer rounded-md border border-ink/14 p-2 text-ink-muted hover:text-ink"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Live Input Level Meter */}
          <div className="sm:col-span-3">
            <div className="mb-1.5 flex items-center justify-between tabular-nums text-xs text-ink-muted">
              <span>Input Signal</span>
              <span>{inputReady ? `${Math.round(inputLevel * 100)}%` : "Standby"}</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-ink/[0.08]">
              <div
                className="h-full rounded-full transition-[width] duration-75"
                style={{
                  width: `${Math.round(inputLevel * 100)}%`,
                  backgroundColor:
                    inputLevel > 0.85 ? "#ef4444" : "var(--accent-bright)",
                }}
              />
            </div>
          </div>

          {/* Latency Trim */}
          <div className="sm:col-span-3">
            <div className="mb-1.5 flex items-center justify-between tabular-nums text-xs text-ink-muted">
              <span>Latency Trim</span>
              <span className="tabular-nums">{latencyMs} ms</span>
            </div>
            <input
              type="range"
              min={0}
              max={120}
              step={5}
              value={latencyMs}
              onChange={(e) => setLatencyMs(Number(e.target.value))}
              className="w-full cursor-pointer"
            />
          </div>
        </div>

        <p className="mt-3 text-xs text-ink-muted">
          <span className="font-semibold text-ink">LT25 Tip:</span>{" "}
          Micro-USB sends your amp tone straight into this recorder. To hear
          your loop back through your LT25 speaker, connect a 3.5mm AUX cable
          from your PC to the LT25{" "}
          <span className="tabular-nums text-xs">AUX IN</span>.
        </p>
      </section>
    </div>
  );
}
