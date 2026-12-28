import type { BandSheet, Energy } from "@/lib/band/score";
import { CHROMATIC_NOTES, playPluckedMidi } from "@/lib/fretboardData";

export type ChordQuality =
  | "maj"
  | "min"
  | "7"
  | "maj7"
  | "m7"
  | "5"
  | "sus2"
  | "sus4"
  | "dim";

export interface JamChord {
  /** Halve tonen boven de gekozen toonsoort (0 = I, 5 = IV, 7 = V, etc.) */
  degreeOffset: number;
  quality: ChordQuality;
  roman: string;
  /** Zoals het geschreven staat, bv. "7#9"; de band speelt de dichtstbijzijnde quality. */
  suffix?: string;
  /** Andere basnoot (G/B), ook in halve tonen boven de toonsoort */
  bassOffset?: number;
}

export interface ProgressionBar extends JamChord {
  /** Meerdere akkoorden in één maat, gelijk verdeeld. Het eerste is de maat zelf. */
  parts?: JamChord[];
  /** Naam van het stuk (Verse, Chorus) op de eerste maat ervan */
  part?: string;
  /** Hoeveelste maat van het stuk, voor crash en fills */
  inPart?: number;
  /** Hoe vol de band hier speelt; zonder is het gewoon */
  energy?: Energy;
  /** Laatste maat van een stuk: hier komt de fill */
  closing?: boolean;
  /** Jij soleert, dus de band laat ruimte */
  solo?: boolean;
  /** Plaats in het schema op het scherm, want een refrein komt vaker langs */
  cell?: number;
}

/** Een maat in achtsten: hoeveel, en hoeveel er in één tel gaan. */
export interface Meter {
  steps: number;
  perBeat: number;
}

export const METERS = {
  "4/4": { steps: 8, perBeat: 2 },
  "3/4": { steps: 6, perBeat: 2 },
  "6/8": { steps: 6, perBeat: 3 },
} satisfies Record<string, Meter>;

export type MeterId = keyof typeof METERS;

export interface RecommendedScale {
  label: string;
  scaleId: string;
  /** Optioneel: verschuiving t.o.v. de gekozen toonsoort (meestal 0) */
  rootOffset?: number;
  tip: string;
}

export interface JamStyle {
  id: string;
  name: string;
  description: string;
  defaultBpm: number;
  groove: "blues" | "rock" | "pop" | "funk" | "ballad" | "jazz";
  /** Zonder maatsoort is het 4/4 */
  meter?: MeterId;
  /** Schrijf Bb in plaats van A# */
  flats?: boolean;
  /** Wie er meespeelt; zonder hoort het bij de groove */
  band?: BandSheet;
  bars: ProgressionBar[];
  recommendedScales: RecommendedScale[];
}

export const CHORD_INTERVALS: Record<ChordQuality, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  "7": [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  "5": [0, 7],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  dim: [0, 3, 6],
};

export const CHORD_SUFFIX: Record<ChordQuality, string> = {
  maj: "",
  min: "m",
  "7": "7",
  maj7: "maj7",
  m7: "m7",
  "5": "5",
  sus2: "sus2",
  sus4: "sus4",
  dim: "dim",
};

export const JAM_STYLES: JamStyle[] = [
  {
    id: "12-bar-blues",
    name: "12-Bar Blues",
    description: "Classic 12-bar blues progression — shines on Strat Position 4 or 5",
    defaultBpm: 92,
    groove: "blues",
    bars: [
      { degreeOffset: 0, quality: "7", roman: "I7" },
      { degreeOffset: 0, quality: "7", roman: "I7" },
      { degreeOffset: 0, quality: "7", roman: "I7" },
      { degreeOffset: 0, quality: "7", roman: "I7" },
      { degreeOffset: 5, quality: "7", roman: "IV7" },
      { degreeOffset: 5, quality: "7", roman: "IV7" },
      { degreeOffset: 0, quality: "7", roman: "I7" },
      { degreeOffset: 0, quality: "7", roman: "I7" },
      { degreeOffset: 7, quality: "7", roman: "V7" },
      { degreeOffset: 5, quality: "7", roman: "IV7" },
      { degreeOffset: 0, quality: "7", roman: "I7" },
      { degreeOffset: 7, quality: "7", roman: "V7" },
    ],
    recommendedScales: [
      {
        label: "Minor pentatonic",
        scaleId: "minor-pentatonic",
        tip: "The classic blues sound that works effortlessly across all 12 bars.",
      },
      {
        label: "Blues",
        scaleId: "blues",
        tip: "Adds the flat-five blue note (b5) for extra grit and expressive bends.",
      },
      {
        label: "Mixolydian",
        scaleId: "mixolydian",
        tip: "Brings a brighter, jazzy blues flavor over the I7 chord.",
      },
    ],
  },
  {
    id: "classic-rock",
    name: "Classic Rock (I - bVII - IV - I)",
    description: "Driving rock groove in the style of AC/DC, Hendrix & Sweet Home Alabama",
    defaultBpm: 112,
    groove: "rock",
    bars: [
      { degreeOffset: 0, quality: "maj", roman: "I" },
      { degreeOffset: 10, quality: "maj", roman: "bVII" },
      { degreeOffset: 5, quality: "maj", roman: "IV" },
      { degreeOffset: 0, quality: "maj", roman: "I" },
    ],
    recommendedScales: [
      {
        label: "Mixolydian",
        scaleId: "mixolydian",
        tip: "Fits the bVII chord naturally for authentic classic-rock lead lines.",
      },
      {
        label: "Minor pentatonic",
        scaleId: "minor-pentatonic",
        tip: "Adds a raw, bluesy rock bite over major chords.",
      },
      {
        label: "Major pentatonic",
        scaleId: "major-pentatonic",
        tip: "Bright and melodic for open, singing rock phrases.",
      },
    ],
  },
  {
    id: "funk-groove",
    name: "Funk Groove (i7 - IV7)",
    description: "Tight Dorian funk vamp — built for Strat Position 2 or 4 ('quack')",
    defaultBpm: 102,
    groove: "funk",
    bars: [
      { degreeOffset: 0, quality: "m7", roman: "i7" },
      { degreeOffset: 0, quality: "m7", roman: "i7" },
      { degreeOffset: 5, quality: "7", roman: "IV7" },
      { degreeOffset: 5, quality: "7", roman: "IV7" },
    ],
    recommendedScales: [
      {
        label: "Dorian",
        scaleId: "dorian",
        tip: "The go-to funk scale — highlights the major 6th over the IV7 chord.",
      },
      {
        label: "Minor pentatonic",
        scaleId: "minor-pentatonic",
        tip: "Great for percussive, rhythmic funk riffs and tight licks.",
      },
    ],
  },
  {
    id: "pop-anthem",
    name: "Pop / Indie (I - V - vi - IV)",
    description: "The most iconic chord progression in modern pop and rock",
    defaultBpm: 104,
    groove: "pop",
    bars: [
      { degreeOffset: 0, quality: "maj", roman: "I" },
      { degreeOffset: 7, quality: "maj", roman: "V" },
      { degreeOffset: 9, quality: "min", roman: "vi" },
      { degreeOffset: 5, quality: "maj", roman: "IV" },
    ],
    recommendedScales: [
      {
        label: "Major",
        scaleId: "major",
        tip: "All 7 notes fit seamlessly across the entire progression.",
      },
      {
        label: "Major pentatonic",
        scaleId: "major-pentatonic",
        tip: "No 'wrong' notes — easy to craft catchy, melodic hooks.",
      },
    ],
  },
  {
    id: "minor-ballad",
    name: "Minor Rock Ballad (i - iv - v - i)",
    description: "Emotional minor progression for slow, sustained solos",
    defaultBpm: 82,
    groove: "ballad",
    bars: [
      { degreeOffset: 0, quality: "min", roman: "i" },
      { degreeOffset: 5, quality: "min", roman: "iv" },
      { degreeOffset: 7, quality: "min", roman: "v" },
      { degreeOffset: 0, quality: "min", roman: "i" },
    ],
    recommendedScales: [
      {
        label: "Natural minor",
        scaleId: "natural-minor",
        tip: "Rich, emotional minor color for slow Gilmour/Mayer-style bends.",
      },
      {
        label: "Minor pentatonic",
        scaleId: "minor-pentatonic",
        tip: "Instantly familiar and expressive on every beat.",
      },
      {
        label: "Blues",
        scaleId: "blues",
        tip: "Adds extra tension on transitions to the iv and v chords.",
      },
    ],
  },
  {
    id: "neo-soul-jazz",
    name: "Neo-Soul / Jazz (ii7 - V7 - Imaj7 - vi7)",
    description: "Warm jazz/soul loop — sounds lush on Strat Neck pickup (Position 5)",
    defaultBpm: 90,
    groove: "jazz",
    bars: [
      { degreeOffset: 2, quality: "m7", roman: "ii7" },
      { degreeOffset: 7, quality: "7", roman: "V7" },
      { degreeOffset: 0, quality: "maj7", roman: "Imaj7" },
      { degreeOffset: 9, quality: "m7", roman: "vi7" },
    ],
    recommendedScales: [
      {
        label: "Major",
        scaleId: "major",
        tip: "The full major scale covers all four chords smoothly.",
      },
      {
        label: "Major pentatonic",
        scaleId: "major-pentatonic",
        tip: "Ideal for relaxed, lyrical neo-soul phrases.",
      },
    ],
  },
];

const FLAT_NOTES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

export function noteName(noteClass: number, flats = false): string {
  return (flats ? FLAT_NOTES : CHROMATIC_NOTES)[((noteClass % 12) + 12) % 12];
}

export function formatChordName(keyIndex: number, chord: JamChord, flats = false): string {
  const name = noteName(keyIndex + chord.degreeOffset, flats);
  const bass =
    chord.bassOffset === undefined ? "" : `/${noteName(keyIndex + chord.bassOffset, flats)}`;
  return `${name}${chord.suffix ?? CHORD_SUFFIX[chord.quality]}${bass}`;
}

/** Alle akkoorden van een maat, zoals je ze leest. */
export function formatBar(keyIndex: number, bar: ProgressionBar, flats = false): string {
  return (bar.parts ?? [bar]).map((c) => formatChordName(keyIndex, c, flats)).join(" ");
}

/** Het akkoord dat op deze achtste klinkt. */
export function chordAt(bar: ProgressionBar, step: number, steps: number): JamChord {
  if (!bar.parts) return bar;
  return bar.parts[Math.floor((step * bar.parts.length) / steps)];
}

/** Synthese van een strakke Kick-drum */
export function playKick(ctx: AudioContext, time: number, volume = 0.45) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(140, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

  gain.gain.setValueAtTime(volume, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.24);
}

/** Synthese van een Snare-drum (noise + body) */
export function playSnare(ctx: AudioContext, time: number, volume = 0.28) {
  const bufferSize = Math.floor(ctx.sampleRate * 0.14);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(1800, time);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(volume, time);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(time);
  noise.stop(time + 0.14);

  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = "triangle";
  body.frequency.setValueAtTime(190, time);
  body.frequency.exponentialRampToValueAtTime(110, time + 0.07);
  bodyGain.gain.setValueAtTime(volume * 0.6, time);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
  body.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  body.start(time);
  body.stop(time + 0.09);
}

/** Synthese van een korte Hi-Hat */
export function playHiHat(ctx: AudioContext, time: number, volume = 0.1) {
  const bufferSize = Math.floor(ctx.sampleRate * 0.045);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.setValueAtTime(7000, time);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.04);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  noise.start(time);
  noise.stop(time + 0.045);
}

/** Synthese van een warme basnoot */
export function playBassNote(
  ctx: AudioContext,
  midi: number,
  time: number,
  duration = 0.45,
  volume = 0.28
) {
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, time);

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(420, time);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(volume, time + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(time);
  osc.stop(time + duration + 0.03);
}

/** Strum een akkoord op een specifiek tijdstip */
export function playChordStrum(
  ctx: AudioContext,
  rootMidi: number,
  quality: ChordQuality,
  time: number,
  duration = 0.75,
  volume = 0.11
) {
  const intervals = CHORD_INTERVALS[quality];
  intervals.forEach((iv, idx) => {
    playPluckedMidi(ctx, rootMidi + iv, time + idx * 0.022, duration, volume);
  });
}
