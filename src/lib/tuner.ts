import { type TuningDef, midiToFrequency } from "@/lib/fretboardData";

export interface TunerString {
  /** 6 is de dikste snaar */
  number: number;
  name: string;
  midi: number;
  frequency: number;
}

export const stringsOf = (tuning: TuningDef): TunerString[] =>
  tuning.midiNotes.map((midi, i) => ({
    number: 6 - i,
    name: `${tuning.stringLabels[i]}${Math.floor(midi / 12) - 1}`,
    midi,
    frequency: midiToFrequency(midi),
  }));

/** De snaar die het dichtst bij deze toon ligt, en hoeveel cent je er nog vanaf zit. */
export function nearestString(frequency: number, strings: TunerString[]) {
  return strings
    .map((string) => ({ string, cents: Math.round(1200 * Math.log2(frequency / string.frequency)) }))
    .reduce((a, b) => (Math.abs(b.cents) < Math.abs(a.cents) ? b : a));
}

/** Wat je met de stemmechaniek moet doen. */
export function advice(cents: number, name: string) {
  const far = Math.abs(cents);
  if (far <= 4) return `${name} is in tune`;
  const way = cents < 0 ? "up" : "down";
  if (far <= 50) return `Tune ${way} a little to ${name}`;
  const half = Math.round(far / 100);
  return half < 1 ? `Tune ${way} to ${name}` : `Tune ${way} ${half} half step${half > 1 ? "s" : ""} to ${name}`;
}
