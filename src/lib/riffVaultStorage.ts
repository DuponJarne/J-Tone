/**
 * IndexedDB storage & PCM/WAV utilities for J-Tone 4-Track Looper & Riff Vault.
 * Keeps recorded riffs (mixed WAV + metadata) locally in the browser with no 5MB localStorage ceiling.
 */

export interface SavedRiff {
  id: string;
  title: string;
  bpm: number;
  bars: number;
  durationSec: number;
  trackCount: number;
  chords: string;
  notes: string;
  createdAt: string;
  wavBlob: Blob;
}

const DB_NAME = "jtone_riff_vault_v1";
const STORE_NAME = "riffs";
const DB_VERSION = 1;

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this browser."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("Could not open Riff Vault database."));
  });
}

export async function loadSavedRiffs(): Promise<SavedRiff[]> {
  try {
    const db = await openVaultDb();
    return await new Promise<SavedRiff[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as SavedRiff[]) ?? [];
        rows.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        resolve(rows);
      };
      req.onerror = () =>
        reject(req.error ?? new Error("Failed to read Riff Vault."));
    });
  } catch {
    return [];
  }
}

export async function saveRiffToVault(riff: SavedRiff): Promise<void> {
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.put(riff);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("Failed to save riff to vault."));
  });
}

export async function deleteRiffFromVault(id: string): Promise<void> {
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("Failed to delete riff from vault."));
  });
}

/**
 * Apply a short micro-fade at both ends of a mono Float32Array so loops never click at the seam.
 */
export function applySeamlessLoopFade(
  samples: Float32Array,
  sampleRate: number,
  fadeMs = 8
): Float32Array {
  const out = new Float32Array(samples);
  const fadeSamples = Math.min(
    Math.floor((fadeMs / 1000) * sampleRate),
    Math.floor(out.length / 4)
  );
  if (fadeSamples <= 1) return out;

  for (let i = 0; i < fadeSamples; i++) {
    const gain = i / fadeSamples;
    out[i] *= gain;
    out[out.length - 1 - i] *= gain;
  }
  return out;
}

/**
 * Downsample a Float32Array into N peak bars (0..1) for crisp waveform rendering.
 */
export function computeWaveformPeaks(
  samples: Float32Array,
  buckets = 96
): number[] {
  if (samples.length === 0) return Array(buckets).fill(0);
  const step = Math.max(1, Math.floor(samples.length / buckets));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < buckets; i++) {
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(samples[j]);
      if (v > peak) peak = v;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  // Normalize softly so quiet guitar takes remain readable without crushing dynamics
  const scale = maxPeak < 0.25 ? 0.85 / maxPeak : 1 / Math.max(maxPeak, 0.85);
  return peaks.map((p) => Math.min(1, p * scale));
}

/**
 * Mix multiple mono tracks (with individual volume) into a single 16-bit PCM WAV Blob.
 */
export function mixTracksToWavBlob(
  tracks: Array<{ samples: Float32Array; volume: number }>,
  sampleRate: number
): Blob {
  const maxLen = tracks.reduce((acc, t) => Math.max(acc, t.samples.length), 0);
  const mixed = new Float32Array(maxLen);

  for (const track of tracks) {
    const len = track.samples.length;
    const vol = track.volume;
    for (let i = 0; i < len; i++) {
      mixed[i] += track.samples[i] * vol;
    }
  }

  // Soft-clip / normalize only if peaks exceed 0.96
  let peak = 0;
  for (let i = 0; i < mixed.length; i++) {
    const a = Math.abs(mixed[i]);
    if (a > peak) peak = a;
  }
  if (peak > 0.96) {
    const norm = 0.96 / peak;
    for (let i = 0; i < mixed.length; i++) {
      mixed[i] *= norm;
    }
  }

  return encodeMonoWav(mixed, sampleRate);
}

export function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

/**
 * Lightweight offline chord hint detector: splits a mono loop into bar slices and scores
 * major/minor/5th chord templates via Goertzel pitch-class energy across guitar octaves (E2–E5).
 */
const NOTE_LABELS = [
  "C",
  "C#",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];

function goertzelPower(
  samples: Float32Array,
  start: number,
  length: number,
  sampleRate: number,
  freq: number
): number {
  const omega = (2 * Math.PI * freq) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  const end = Math.min(samples.length, start + length);
  for (let i = start; i < end; i++) {
    s0 = samples[i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return s1 * s1 + s2 * s2 - coeff * s1 * s2;
}

export function detectLoopChordsHint(
  samples: Float32Array,
  sampleRate: number,
  slices = 4
): string {
  if (samples.length < sampleRate * 0.4) return "";
  const count = Math.max(1, Math.min(8, slices));
  const sliceLen = Math.floor(samples.length / count);
  const windowLen = Math.min(sliceLen, Math.floor(sampleRate * 0.45));
  const detected: string[] = [];

  for (let s = 0; s < count; s++) {
    const offset = s * sliceLen + Math.floor((sliceLen - windowLen) / 2);
    // Check RMS energy to skip silent bars
    let sumSq = 0;
    for (let i = offset; i < offset + windowLen; i++) {
      const v = samples[i] ?? 0;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, windowLen));
    if (rms < 0.008) continue;

    const chroma = new Float32Array(12);
    for (let pc = 0; pc < 12; pc++) {
      let energy = 0;
      // Sum octaves 2, 3, 4 (guitar fundamental range ~82Hz–988Hz)
      for (let oct = 2; oct <= 4; oct++) {
        const midi = (oct + 1) * 12 + pc;
        const freq = 440 * Math.pow(2, (midi - 69) / 12);
        if (freq < 78 || freq > 1050) continue;
        energy += Math.sqrt(
          Math.max(0, goertzelPower(samples, offset, windowLen, sampleRate, freq))
        );
      }
      chroma[pc] = energy;
    }

    let maxC = 0.0001;
    for (let i = 0; i < 12; i++) if (chroma[i] > maxC) maxC = chroma[i];
    for (let i = 0; i < 12; i++) chroma[i] /= maxC;

    let bestName = "";
    let bestScore = -Infinity;
    for (let root = 0; root < 12; root++) {
      const majScore =
        chroma[root] * 1.2 +
        chroma[(root + 4) % 12] * 1.0 +
        chroma[(root + 7) % 12] * 0.9 -
        chroma[(root + 3) % 12] * 0.6;
      if (majScore > bestScore) {
        bestScore = majScore;
        bestName = NOTE_LABELS[root];
      }
      const minScore =
        chroma[root] * 1.2 +
        chroma[(root + 3) % 12] * 1.0 +
        chroma[(root + 7) % 12] * 0.9 -
        chroma[(root + 4) % 12] * 0.6;
      if (minScore > bestScore) {
        bestScore = minScore;
        bestName = `${NOTE_LABELS[root]}m`;
      }
    }

    if (bestName && detected[detected.length - 1] !== bestName) {
      detected.push(bestName);
    }
  }

  return detected.join(" · ");
}
