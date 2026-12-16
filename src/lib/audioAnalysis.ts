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
  clarity: number; // 0..1 NSDF piek-kwaliteit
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
 * Detecteer grondtoon (Hz) met McLeod Pitch Method (NSDF + key-maxima + parabolische interpolatie).
 * Geoptimaliseerd voor gitaar op laptop- en telefoonmicrofoons (65 Hz t/m 1200 Hz).
 */
export function detectPitch(
  buffer: Float32Array,
  sampleRate: number,
  minRms = 0.006,
  minClarity = 0.58
): PitchResult | null {
  const size = buffer.length;

  // 1. Verwijder DC-offset (veel laptop/telefoon-microfoons hebben een kleine DC-shift)
  let mean = 0;
  for (let i = 0; i < size; i++) {
    mean += buffer[i];
  }
  mean /= size;

  const centered = new Float32Array(size);
  let sumSq = 0;
  for (let i = 0; i < size; i++) {
    const v = buffer[i] - mean;
    centered[i] = v;
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / size);
  if (rms < minRms) return null;

  const minLag = Math.max(2, Math.floor(sampleRate / 1200)); // ~1200 Hz bovengrens
  const maxLag = Math.min(Math.floor(sampleRate / 65), Math.floor(size / 2)); // ~65 Hz ondergrens

  // Gebruik een stevig venster van max 2048 samples voor snelle, vloeiende 60fps berekening op mobiel
  const windowSize = Math.min(size - maxLag, 2048);
  if (windowSize < 256) return null;

  const nsdf = new Float32Array(maxLag + 1);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let acf = 0;
    let energy = 0;
    for (let i = 0; i < windowSize; i++) {
      const a = centered[i];
      const b = centered[i + lag];
      acf += a * b;
      energy += a * a + b * b;
    }
    // NSDF: (2 * acf) / energy in bereik [-1, 1]
    nsdf[lag] = energy > 0 ? (2 * acf) / energy : 0;
  }

  // 2. McLeod Pitch Method: vind alle positieve key-maxima tussen nuldoorgangen
  const peaks: { lag: number; val: number }[] = [];
  let posStart = false;
  let curMaxLag = -1;
  let curMaxVal = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    const val = nsdf[lag];
    if (val > 0) {
      if (!posStart) {
        posStart = true;
        curMaxLag = lag;
        curMaxVal = val;
      } else if (val > curMaxVal) {
        curMaxLag = lag;
        curMaxVal = val;
      }
    } else if (posStart) {
      if (curMaxLag > minLag && curMaxLag < maxLag) {
        peaks.push({ lag: curMaxLag, val: curMaxVal });
      }
      posStart = false;
      curMaxLag = -1;
      curMaxVal = 0;
    }
  }
  if (posStart && curMaxLag > minLag && curMaxLag < maxLag) {
    peaks.push({ lag: curMaxLag, val: curMaxVal });
  }

  if (peaks.length === 0) return null;

  let globalMax = 0;
  for (const p of peaks) {
    if (p.val > globalMax) globalMax = p.val;
  }

  // Clarity-drempel filtert kamerruis en aanslag-tikken weg, maar pikt echte gitaarsnaren strak op
  if (globalMax < minClarity) return null;

  // Kies de eerste piek die >= 88% van het globale maximum haalt (voorkomt octaaffouten)
  const threshold = globalMax * 0.88;
  const chosen = peaks.find((p) => p.val >= threshold);
  if (!chosen) return null;

  const bestLag = chosen.lag;

  // 3. Parabolische interpolatie voor sub-sample precisie (< 0.5 cent nauwkeurig)
  const y1 = nsdf[bestLag - 1];
  const y2 = nsdf[bestLag];
  const y3 = nsdf[bestLag + 1];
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
    clarity: globalMax,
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
 * Bereken zowel de volledige 12-toons chroma-vector als de bas-chroma (75–230 Hz)
 * met lokale piek-detectie (negeert ruisvloer & filtert 3e-harmonische bleed).
 */
export function computeGuitarChroma(
  freqDb: Float32Array,
  sampleRate: number,
  fftSize: number
): { chroma: number[]; bassChroma: number[] } {
  const chroma = new Array<number>(12).fill(0);
  const bassChroma = new Array<number>(12).fill(0);
  const binHz = sampleRate / fftSize;

  const minBin = Math.max(2, Math.floor(75 / binHz));
  const maxBin = Math.min(freqDb.length - 3, Math.ceil(1350 / binHz));

  let dbSum = 0;
  let dbCount = 0;
  for (let b = minBin; b <= maxBin; b++) {
    const v = freqDb[b];
    if (Number.isFinite(v)) {
      dbSum += v;
      dbCount++;
    }
  }
  const avgFloor = dbCount > 0 ? dbSum / dbCount : -85;
  const peakFloor = Math.max(-84, avgFloor + 6);

  for (let bin = minBin; bin <= maxBin; bin++) {
    const db = freqDb[bin];
    if (!Number.isFinite(db) || db < peakFloor) continue;

    // Alleen echte lokale spectrale pieken meenemen
    if (db < freqDb[bin - 1] || db < freqDb[bin + 1]) continue;

    const alpha = freqDb[bin - 1];
    const beta = db;
    const gamma = freqDb[bin + 1];
    const denom = alpha - 2 * beta + gamma;
    const offset = denom !== 0 ? (0.5 * (alpha - gamma)) / denom : 0;
    const refinedBin = bin + Math.max(-0.5, Math.min(0.5, offset));

    const freq = refinedBin * binHz;
    const midiFloat = 69 + 12 * Math.log2(freq / 440);
    const midi = Math.round(midiFloat);
    const distance = Math.abs(midiFloat - midi);
    if (distance > 0.35) continue;

    const noteClass = ((midi % 12) + 12) % 12;
    const aboveFloor = db - peakFloor;
    const energy = Math.pow(10, aboveFloor / 18) * (1 - distance);

    // Gebalanceerde register-weging: lage grondtonen iets sterker, maar hoge G-B-e triads (220-850 Hz) blijven vol meedoen
    const registerWeight =
      freq < 220 ? 1.35 : freq < 480 ? 1.15 : freq < 900 ? 0.95 : 0.45;

    chroma[noteClass] += energy * registerWeight;

    // Aparte bas-chroma voor de lage gitaarsnaren (E2 82 Hz t/m G3 200 Hz)
    if (freq >= 75 && freq <= 205) {
      bassChroma[noteClass] += energy * (freq < 155 ? 1.35 : 1.0);
    }
  }

  // Verminder 3e-harmonische bleed (+7 semitonen)
  const rawCopy = [...chroma];
  for (let n = 0; n < 12; n++) {
    const fifth = (n + 7) % 12;
    chroma[fifth] = Math.max(0, chroma[fifth] - rawCopy[n] * 0.16);
  }

  const maxVal = Math.max(...chroma, 0);
  const normChroma = maxVal > 0 ? chroma.map((v) => v / maxVal) : chroma;

  const maxBass = Math.max(...bassChroma, 0);
  const normBass =
    maxBass > 0 ? bassChroma.map((v) => v / maxBass) : bassChroma;

  return { chroma: normChroma, bassChroma: normBass };
}

/**
 * Legacy wrapper voor 12-toons chroma-vector.
 */
export function computeChromaFromSpectrum(
  freqDb: Float32Array,
  sampleRate: number,
  fftSize: number
): number[] {
  return computeGuitarChroma(freqDb, sampleRate, fftSize).chroma;
}

/**
 * Match een (gesmoothde) 12-toons chroma-vector + bas-chroma tegen akkoord-templates.
 */
export function detectChordFromChroma(
  chroma: number[],
  bassChroma?: number[]
): ChordResult | null {
  const activeCount = chroma.filter((v) => v > 0.22).length;
  if (activeCount < 2) return null;

  let bestScore = -Infinity;
  let bestChord: ChordResult | null = null;

  const chromaSum = chroma.reduce((acc, v) => acc + v, 0);
  if (chromaSum <= 0) return null;

  let bassRoot = -1;
  if (bassChroma) {
    let bestBassVal = 0;
    for (let i = 0; i < 12; i++) {
      if (bassChroma[i] > bestBassVal) {
        bestBassVal = bassChroma[i];
        bassRoot = i;
      }
    }
    if (bestBassVal < 0.4) bassRoot = -1;
  }

  for (let root = 0; root < 12; root++) {
    for (const template of CHORD_TEMPLATES) {
      const inChord = new Set(
        template.intervals.map((iv) => (root + iv) % 12)
      );

      let matchedEnergy = 0;
      let missingPenalty = 0;
      let nonChordEnergy = 0;

      template.intervals.forEach((interval, idx) => {
        const noteIdx = (root + interval) % 12;
        const val = chroma[noteIdx];
        matchedEnergy += val * template.weights[idx];
        if (val < 0.14) {
          missingPenalty += 0.24 * template.weights[idx];
        }
      });

      for (let i = 0; i < 12; i++) {
        if (!inChord.has(i) && chroma[i] > 0.22) {
          nonChordEnergy += chroma[i];
        }
      }

      const maxTemplateWeight = template.weights.reduce((a, b) => a + b, 0);
      let score =
        matchedEnergy / maxTemplateWeight -
        missingPenalty / maxTemplateWeight -
        (nonChordEnergy / Math.max(1, chromaSum)) * 0.65;

      // Subtiele bonus wanneer de grondtoon overeenkomt met de laagste basnoot (helpt C vs Em, maar breekt geen omkeringen/triads)
      if (bassRoot !== -1) {
        if (root === bassRoot) {
          score += 0.14;
        } else if (!inChord.has(bassRoot)) {
          score -= 0.15;
        }
      }

      if (
        template.intervals.length === 3 &&
        (template.suffix === "" || template.suffix === "m")
      ) {
        score += 0.08;
      } else if (template.intervals.length === 2 && activeCount >= 3) {
        score -= 0.14;
      }

      if (score > bestScore) {
        bestScore = score;
        const rootName = NOTE_NAMES[root];
        bestChord = {
          name: `${rootName}${template.suffix}`,
          quality: template.quality,
          root: rootName,
          confidence: Math.max(
            45,
            Math.min(99, Math.round((score + 0.25) * 95))
          ),
          notes: template.intervals.map((iv) => NOTE_NAMES[(root + iv) % 12]),
          chroma: [...chroma],
        };
      }
    }
  }

  if (!bestChord || bestScore < 0.28) return null;
  return bestChord;
}
