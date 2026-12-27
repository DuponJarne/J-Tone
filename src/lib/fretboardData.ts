export const CHROMATIC_NOTES = [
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

export const INTERVAL_LABELS: Record<number, string> = {
  0: "R",
  1: "b2",
  2: "2",
  3: "b3",
  4: "3",
  5: "4",
  6: "b5",
  7: "5",
  8: "b6",
  9: "6",
  10: "b7",
  11: "7",
};

export interface ScaleOrChordDef {
  id: string;
  name: string;
  intervals: number[];
  intervalLabels?: string[];
}

export const SCALES: ScaleOrChordDef[] = [
  { id: "major", name: "Major", intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: "natural-minor", name: "Natural minor", intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: "major-pentatonic", name: "Major pentatonic", intervals: [0, 2, 4, 7, 9] },
  { id: "minor-pentatonic", name: "Minor pentatonic", intervals: [0, 3, 5, 7, 10] },
  {
    id: "blues",
    name: "Blues",
    intervals: [0, 3, 5, 6, 7, 10],
    intervalLabels: ["R", "b3", "4", "b5", "5", "b7"],
  },
  { id: "dorian", name: "Dorian", intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: "mixolydian", name: "Mixolydian", intervals: [0, 2, 4, 5, 7, 9, 10] },
  {
    id: "lydian",
    name: "Lydian",
    intervals: [0, 2, 4, 6, 7, 9, 11],
    intervalLabels: ["R", "2", "3", "#4", "5", "6", "7"],
  },
  { id: "phrygian", name: "Phrygian", intervals: [0, 1, 3, 5, 7, 8, 10] },
  { id: "locrian", name: "Locrian", intervals: [0, 1, 3, 5, 6, 8, 10] },
  { id: "harmonic-minor", name: "Harmonic minor", intervals: [0, 2, 3, 5, 7, 8, 11] },
  { id: "melodic-minor", name: "Melodic minor", intervals: [0, 2, 3, 5, 7, 9, 11] },
];

export const CHORDS: ScaleOrChordDef[] = [
  { id: "major", name: "Major", intervals: [0, 4, 7] },
  { id: "minor", name: "Minor", intervals: [0, 3, 7] },
  { id: "7", name: "Dominant 7", intervals: [0, 4, 7, 10] },
  { id: "maj7", name: "Major 7", intervals: [0, 4, 7, 11] },
  { id: "m7", name: "Minor 7", intervals: [0, 3, 7, 10] },
  { id: "sus2", name: "Sus2", intervals: [0, 2, 7] },
  { id: "sus4", name: "Sus4", intervals: [0, 5, 7] },
  { id: "5", name: "Powerchord (5)", intervals: [0, 7] },
  { id: "dim", name: "Diminished", intervals: [0, 3, 6] },
  {
    id: "aug",
    name: "Augmented",
    intervals: [0, 4, 8],
    intervalLabels: ["R", "3", "#5"],
  },
  {
    id: "add9",
    name: "Add9",
    intervals: [0, 2, 4, 7],
    intervalLabels: ["R", "9", "3", "5"],
  },
  {
    id: "m9",
    name: "Minor 9",
    intervals: [0, 2, 3, 7, 10],
    intervalLabels: ["R", "9", "b3", "5", "b7"],
  },
];

export interface TuningDef {
  id: string;
  label: string;
  /** MIDI-noten van snaar 6 (laagste) naar snaar 1 (hoogste) */
  midiNotes: [number, number, number, number, number, number];
  /** Weergavenamen van snaar 6 (laagste) naar snaar 1 (hoogste) */
  stringLabels: [string, string, string, string, string, string];
}

export const TUNINGS: TuningDef[] = [
  {
    id: "standard",
    label: "Standard · E A D G B E",
    midiNotes: [40, 45, 50, 55, 59, 64],
    stringLabels: ["E", "A", "D", "G", "B", "E"],
  },
  {
    id: "drop-d",
    label: "Drop D · D A D G B E",
    midiNotes: [38, 45, 50, 55, 59, 64],
    stringLabels: ["D", "A", "D", "G", "B", "E"],
  },
  {
    id: "double-drop-d",
    label: "Double Drop D · D A D G B D",
    midiNotes: [38, 45, 50, 55, 59, 62],
    stringLabels: ["D", "A", "D", "G", "B", "D"],
  },
  {
    id: "half-step-down",
    label: "Half Step Down · Eb Ab Db Gb Bb Eb",
    midiNotes: [39, 44, 49, 54, 58, 63],
    stringLabels: ["Eb", "Ab", "Db", "Gb", "Bb", "Eb"],
  },
  {
    id: "whole-step-down",
    label: "Whole Step Down · D G C F A D",
    midiNotes: [38, 43, 48, 53, 57, 62],
    stringLabels: ["D", "G", "C", "F", "A", "D"],
  },
  {
    id: "open-g",
    label: "Open G · D G D G B D",
    midiNotes: [38, 43, 50, 55, 59, 62],
    stringLabels: ["D", "G", "D", "G", "B", "D"],
  },
  {
    id: "open-d",
    label: "Open D · D A D F# A D",
    midiNotes: [38, 45, 50, 54, 57, 62],
    stringLabels: ["D", "A", "D", "F#", "A", "D"],
  },
  {
    id: "open-e",
    label: "Open E · E B E G# B E",
    midiNotes: [40, 47, 52, 56, 59, 64],
    stringLabels: ["E", "B", "E", "G#", "B", "E"],
  },
  {
    id: "dadgad",
    label: "DADGAD · D A D G A D",
    midiNotes: [38, 45, 50, 55, 57, 62],
    stringLabels: ["D", "A", "D", "G", "A", "D"],
  },
  {
    id: "drop-c",
    label: "Drop C · C G C F A D",
    midiNotes: [36, 43, 48, 53, 57, 62],
    stringLabels: ["C", "G", "C", "F", "A", "D"],
  },
  {
    id: "c-g-c-f-a-c",
    label: "C G C F A C",
    midiNotes: [36, 43, 48, 53, 57, 60],
    stringLabels: ["C", "G", "C", "F", "A", "C"],
  },
];

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Speel een warme, geplukte gitaartoon af via Web Audio API.
 */
export function playPluckedMidi(
  ctx: AudioContext,
  midi: number,
  startTime = ctx.currentTime,
  duration = 0.85,
  volume = 0.22,
  destination: AudioNode = ctx.destination
) {
  const freq = midiToFrequency(midi);
  const osc = ctx.createOscillator();
  const subOsc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, startTime);

  subOsc.type = "sawtooth";
  subOsc.frequency.setValueAtTime(freq, startTime);

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(Math.min(3600, freq * 6), startTime);
  filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.8), startTime + duration);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.35, startTime);

  osc.connect(filter);
  subOsc.connect(subGain);
  subGain.connect(filter);
  filter.connect(gain);
  gain.connect(destination);

  osc.start(startTime);
  subOsc.start(startTime);
  osc.stop(startTime + duration + 0.05);
  subOsc.stop(startTime + duration + 0.05);
}
