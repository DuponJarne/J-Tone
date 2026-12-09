/**
 * Pure Web Audio DSP helpers voor:
 * 1. Nauwkeurige toonhoogte-detectie (autocorrelatie -> Hz, noot, octaaf, cents)
 * 2. Live akkoordherkenning (FFT -> 12-toons chroma-profiel -> akkoord-templates)
 */

export const NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
] as const;

export interface StandardString {
  label: string;
  note: string;
  octave: number;
  frequency: number;
  stringNumber: number;
}

export const STANDARD_GUITAR_STRINGS: StandardString[] = [
  { label: "E2", note: "E", octave: 2, frequency: 82.41, stringNumber: 6 },
  { label: "A2", note: "A", octave: 2, frequency: 110.0, stringNumber: 5 },
  { label: "D3", note: "D", octave: 3, frequency: 146.83, stringNumber: 4 },
  { label: "G3", note: "G", octave: 3, frequency: 196.0, stringNumber: 3 },
  { label: "B3", note: "B", octave: 3, frequency: 246.94, stringNumber: 2 },
  { label: "E4", note: "E", octave: 4, frequency: 329.63, stringNumber: 1 },
];

export interface PitchResult {
  frequency: number;
  note: string;
  octave: number;
  cents: number; // -50 tot +50
  midi: number;
  rms: number;
}

export interface ChordResult {
  name: string;
  quality: string;
  root: string;
  confidence: number; // 0 tot 100
  notes: string[];
  chroma: number[]; // 12 waarden (0..1) voor C t/m B
}

/**
 * Bereken RMS-volume van een audio-buffer (0.0 - 1.0).
 */
export function computeRms(buffer: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    sum += buffer[i] * buffer[i];
  }
  return Math.sqrt(sum / buffer.length);
}

/**
 * Detecteer grondtoon (Hz) met genormaliseerde autocorrelatie + parabolische interpolatie.
 * Geoptimaliseerd voor gitaarfrequenties (65 Hz t/m 1200 Hz).
 */
export function detectPitch(
  buffer: Float32Array,
  sampleRate: number,
  minRms = 0.012
): PitchResult | null {
  const rms = computeRms(buffer);
  if (rms < minRms) return null;

  const size = buffer.length;
  const minLag = Math.floor(sampleRate / 1200); // ~1200 Hz bovengrens
  const maxLag = Math.min(Math.floor(sampleRate / 65), Math.floor(size / 2)); // ~65 Hz ondergrens

  const correlations = new Float32Array(maxLag + 1);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let diff = 0;
    let energy = 0;
    const limit = size - lag;
    for (let i = 0; i < limit; i++) {
      const a = buffer[i];
      const b = buffer[i + lag];
      const d = a - b;
      diff += d * d;
      energy += a * a + b * b;
    }
    // Normalized Square Difference Function (NSDF): 1.0 = perfecte periodieke match
    correlations[lag] = energy > 0 ? 1 - diff / energy : 0;
  }

  // Zoek eerste sterke piek (voorkomt octaaf-fouten naar lagere sub-harmonischen)
  let bestLag = -1;
  let bestVal = 0;
  const peakThreshold = 0.62;

  let inPeak = false;
  let localBestLag = -1;
  let localBestVal = 0;

  for (let lag = minLag + 1; lag < maxLag; lag++) {
    const val = correlations[lag];
    if (val > peakThreshold) {
      inPeak = true;
      if (val > localBestVal) {
        localBestVal = val;
        localBestLag = lag;
      }
    } else if (inPeak) {
      // Einde van een piek boven threshold
      if (localBestVal > bestVal * 0.92 && bestLag === -1) {
        bestLag = localBestLag;
        bestVal = localBestVal;
        break;
      }
      if (localBestVal > bestVal) {
        bestVal = localBestVal;
        bestLag = localBestLag;
      }
      inPeak = false;
      localBestVal = 0;
      localBestLag = -1;
    }
  }

  if (bestLag === -1 && localBestLag !== -1) {
    bestLag = localBestLag;
    bestVal = localBestVal;
  }

  if (bestLag <= minLag || bestLag >= maxLag || bestVal < 0.55) {
    return null;
  }

  // Parabolische interpolatie voor sub-sample precisie
  const y1 = correlations[bestLag - 1];
  const y2 = correlations[bestLag];
  const y3 = correlations[bestLag + 1];
  const denom = y1 - 2 * y2 + y3;
  const shift = denom !== 0 ? (0.5 * (y1 - y3)) / denom : 0;
  const refinedLag = bestLag + Math.max(-0.5, Math.min(0.5, shift));

  const frequency = sampleRate / refinedLag;
  if (frequency < 65 || frequency > 1200) return null;

  const midiFloat = 69 + 12 * Math.log2(frequency / 440);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  const noteIndex = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;

  return {
    frequency,
    note: NOTE_NAMES[noteIndex],
    octave,
    cents,
    midi,
    rms,
  };
}

interface ChordTemplate {
  suffix: string;
  quality: string;
  intervals: number[];
  weights: number[];
}

const CHORD_TEMPLATES: ChordTemplate[] = [
  { suffix: "", quality: "Major", intervals: [0, 4, 7], weights: [1.3, 1.0, 1.0] },
  { suffix: "m", quality: "Minor", intervals: [0, 3, 7], weights: [1.3, 1.0, 1.0] },
  { suffix: "7", quality: "Dominant 7", intervals: [0, 4, 7, 10], weights: [1.2, 0.9, 0.9, 0.95] },
  { suffix: "maj7", quality: "Major 7", intervals: [0, 4, 7, 11], weights: [1.2, 0.9, 0.9, 0.95] },
  { suffix: "m7", quality: "Minor 7", intervals: [0, 3, 7, 10], weights: [1.2, 0.9, 0.9, 0.95] },
  { suffix: "sus4", quality: "Sus4", intervals: [0, 5, 7], weights: [1.2, 1.0, 0.95] },
  { suffix: "sus2", quality: "Sus2", intervals: [0, 2, 7], weights: [1.2, 1.0, 0.95] },
  { suffix: "5", quality: "Power chord", intervals: [0, 7], weights: [1.3, 1.0] },
];

/**
 * Bereken 12-toons chroma-vector uit FFT-magnitudes (dB-waarden uit getFloatFrequencyData).
 */
export function computeChromaFromSpectrum(
  freqDb: Float32Array,
  sampleRate: number,
  fftSize: number
): number[] {
  const chroma = new Array<number>(12).fill(0);
  const binHz = sampleRate / fftSize;

  const minBin = Math.max(1, Math.floor(75 / binHz));
  const maxBin = Math.min(freqDb.length - 1, Math.ceil(1400 / binHz));

  for (let bin = minBin; bin <= maxBin; bin++) {
    const db = freqDb[bin];
    if (db < -72 || !Number.isFinite(db)) continue;

    // Zet dB om naar lineaire energie met nadruk op pieken
    const linear = Math.pow(10, (db + 72) / 22);
    const freq = bin * binHz;
    const midiFloat = 69 + 12 * Math.log2(freq / 440);
    const midi = Math.round(midiFloat);
    const distance = Math.abs(midiFloat - midi);

    // Alleen bins dicht bij een echte halve toon meenemen
    if (distance > 0.35) continue;

    const noteClass = ((midi % 12) + 12) % 12;
    // Lagere frequenties (grondtonen) iets zwaarder wegen dan hoge boventonen
    const registerWeight = freq < 360 ? 1.25 : freq < 750 ? 1.0 : 0.65;
    chroma[noteClass] += linear * registerWeight * (1 - distance);
  }

  const maxVal = Math.max(...chroma, 0);
  if (maxVal <= 0) return chroma;

  return chroma.map((v) => v / maxVal);
}

/**
 * Match een (gesmoothde) 12-toons chroma-vector tegen akkoord-templates.
 */
export function detectChordFromChroma(chroma: number[]): ChordResult | null {
  const activeCount = chroma.filter((v) => v > 0.25).length;
  if (activeCount < 2) return null;

  let bestScore = 0;
  let bestChord: ChordResult | null = null;

  const chromaNorm = Math.sqrt(chroma.reduce((acc, v) => acc + v * v, 0));
  if (chromaNorm === 0) return null;

  for (let root = 0; root < 12; root++) {
    for (const template of CHORD_TEMPLATES) {
      const vec = new Array<number>(12).fill(0);
      template.intervals.forEach((interval, idx) => {
        vec[(root + interval) % 12] = template.weights[idx];
      });

      let dot = 0;
      let templateNormSq = 0;
      for (let i = 0; i < 12; i++) {
        dot += chroma[i] * vec[i];
        templateNormSq += vec[i] * vec[i];
      }

      let score = dot / (chromaNorm * Math.sqrt(templateNormSq));

      // Lichte straf op 2-noots powerchords als er duidelijk een 3e akkoordtoon klinkt
      if (template.intervals.length === 2 && activeCount >= 3) {
        score *= 0.88;
      }

      // Lichte voorkeur als de grondtoon sterk aanwezig is
      if (chroma[root] > 0.5) {
        score += 0.04;
      }

      if (score > bestScore) {
        bestScore = score;
        bestChord = {
          name: `${NOTE_NAMES[root]}${template.suffix}`,
          quality: template.quality,
          root: NOTE_NAMES[root],
          confidence: Math.min(99, Math.round(score * 100)),
          notes: template.intervals.map((iv) => NOTE_NAMES[(root + iv) % 12]),
          chroma: [...chroma],
        };
      }
    }
  }

  if (!bestChord || bestScore < 0.64) return null;
  return bestChord;
}
