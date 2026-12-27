"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { detectPitch } from "@/lib/audioAnalysis";

const DEVICE = "jtone_ear_input";
const EVERY_MS = 40;
/** Zoveel metingen na elkaar dezelfde noot: dan is het geen tik of glijder. */
const STEADY = 3;
const QUIET_MS = 160;

/**
 * Luistert naar losse noten op je gitaar. `onNote` krijgt elke nieuwe noot één keer;
 * een noot die blijft klinken telt niet opnieuw.
 */
export function useGuitarNotes(onNote: (midi: number) => void) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<{ id: string; label: string }[]>([]);
  const [device, setDevice] = useState("default");
  const live = useRef<{ stream: MediaStream; frame: number; nodes: AudioNode[] } | null>(null);
  const callback = useRef(onNote);
  callback.current = onNote;
  // Tijdens het voorspelen niet luisteren, anders hoort hij zijn eigen riff
  const deaf = useRef(true);

  useEffect(() => {
    setDevice(window.localStorage.getItem(DEVICE) || "default");
  }, []);

  const stop = useCallback(() => {
    const now = live.current;
    live.current = null;
    if (now) {
      cancelAnimationFrame(now.frame);
      now.stream.getTracks().forEach((t) => t.stop());
      now.nodes.forEach((n) => n.disconnect());
    }
    setListening(false);
    setHeard(null);
  }, []);
  useEffect(() => stop, [stop]);

  const start = useCallback(
    async (ctx: AudioContext, wanted: string) => {
      stop();
      setError(null);
      const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
      let stream: MediaStream;
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
        stream = await navigator.mediaDevices
          .getUserMedia({
            audio: { ...raw, ...(wanted !== "default" && { deviceId: { exact: wanted } }) },
          })
          // De gekozen ingang is weg, of het toestel wil deze instellingen niet
          .catch((err: Error) => {
            if (err.name === "NotAllowedError") throw err;
            return navigator.mediaDevices.getUserMedia({ audio: true });
          });
      } catch (err) {
        setError(
          (err as Error).name === "NotAllowedError"
            ? "Your browser blocks the microphone. Allow it in the address bar, or answer on screen."
            : "No microphone or guitar input found. Plug one in, or answer on screen."
        );
        return false;
      }

      const source = ctx.createMediaStreamSource(stream);
      const gain = ctx.createGain();
      gain.gain.value = 2.6;
      const low = ctx.createBiquadFilter();
      low.type = "highpass";
      low.frequency.value = 65;
      const high = ctx.createBiquadFilter();
      high.type = "lowpass";
      high.frequency.value = 1500;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      source.connect(gain).connect(low).connect(high).connect(analyser);

      const all = new Float32Array(analyser.fftSize);
      let last = 0;
      let steady = 0;
      let current: number | null = null;
      let sent: number | null = null;
      let quiet = 0;
      const now = { stream, frame: 0, nodes: [source, gain, low, high, analyser] };
      const tick = (t: number) => {
        if (live.current !== now) return;
        now.frame = requestAnimationFrame(tick);
        if (t - last < EVERY_MS) return;
        last = t;
        if (deaf.current) {
          steady = 0;
          current = sent = null;
          return;
        }
        analyser.getFloatTimeDomainData(all);
        // De nieuwste helft is genoeg vanaf de lage E, en reageert sneller
        const pitch = detectPitch(all.subarray(all.length - 3072), ctx.sampleRate, 0.007, 0.72);
        if (!pitch) {
          quiet ||= t;
          if (t - quiet > QUIET_MS) {
            current = sent = null;
            steady = 0;
            setHeard(null);
          }
          return;
        }
        quiet = 0;
        steady = pitch.midi === current ? steady + 1 : 1;
        current = pitch.midi;
        if (steady < STEADY) return;
        setHeard(current);
        if (current !== sent) {
          sent = current;
          callback.current(current);
        }
      };
      live.current = now;
      now.frame = requestAnimationFrame(tick);
      setListening(true);

      const list = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      setDevices(
        list
          .filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default")
          .map((d, i) => ({ id: d.deviceId, label: d.label || `Input ${i + 1}` }))
      );
      return true;
    },
    [stop]
  );

  const choose = useCallback((id: string) => {
    setDevice(id);
    window.localStorage.setItem(DEVICE, id);
  }, []);

  return { listening, heard, error, devices, device, choose, start, stop, deaf };
}
