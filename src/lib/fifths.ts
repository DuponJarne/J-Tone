/** Alles over een toonsoort, uitgerekend vanaf zijn plaats op de cirkel (0 = C, met de klok mee). */
export type Mode = "major" | "minor";

export interface FifthsChord {
  name: string;
  roman: string;
  /** Toonklasse van de grondtoon, 0 = C */
  root: number;
  quality: "maj" | "min" | "dim";
  /** Plaats op de cirkel naast de gekozen toonsoort; het verminderde akkoord staat er niet op */
  spot: { step: -1 | 0 | 1; ring: Mode } | null;
}

export const MAJORS = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"];
export const MINORS = ["Am", "Em", "Bm", "F#m", "C#m", "G#m", "D#m", "Bbm", "Fm", "Cm", "Gm", "Dm"];

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const SHARPS = ["F", "C", "G", "D", "A", "E", "B"];

export const wrap = (n: number) => ((n % 12) + 12) % 12;
export const rootOf = (pos: number, mode: Mode) => wrap(pos * 7 + (mode === "minor" ? 9 : 0));
export const nameOf = (pos: number, mode: Mode) =>
  (mode === "major" ? MAJORS[pos] : MINORS[pos].slice(0, -1));

/** Welke noten een kruis of mol krijgen. Tot en met F# met kruizen, daarna met mollen. */
export function signature(pos: number) {
  const sharp = pos <= 6;
  const count = sharp ? pos : 12 - pos;
  const letters = sharp ? SHARPS.slice(0, count) : [...SHARPS].reverse().slice(0, count);
  return { sharp, notes: letters.map((l) => l + (sharp ? "#" : "b")) };
}

/** De zeven noten, elk met een eigen letter. */
export function scaleOf(pos: number, mode: Mode) {
  const { sharp, notes } = signature(pos);
  const first = LETTERS.indexOf(nameOf(pos, mode)[0]);
  return LETTERS.map((_, i) => {
    const n = (first + i) % 7;
    const altered = notes.some((x) => x[0] === LETTERS[n]);
    return {
      name: LETTERS[n] + (altered ? (sharp ? "#" : "b") : ""),
      root: wrap(LETTER_PC[n] + (altered ? (sharp ? 1 : -1) : 0)),
    };
  });
}

type Shape = [roman: string, quality: FifthsChord["quality"], spot: FifthsChord["spot"]];
const at = (step: -1 | 0 | 1, ring: Mode) => ({ step, ring });
const SHAPES: Record<Mode, Shape[]> = {
  major: [
    ["I", "maj", at(0, "major")],
    ["ii", "min", at(-1, "minor")],
    ["iii", "min", at(1, "minor")],
    ["IV", "maj", at(-1, "major")],
    ["V", "maj", at(1, "major")],
    ["vi", "min", at(0, "minor")],
    ["vii°", "dim", null],
  ],
  minor: [
    ["i", "min", at(0, "minor")],
    ["ii°", "dim", null],
    ["III", "maj", at(0, "major")],
    ["iv", "min", at(-1, "minor")],
    ["v", "min", at(1, "minor")],
    ["VI", "maj", at(-1, "major")],
    ["VII", "maj", at(1, "major")],
  ],
};
const SUFFIX = { maj: "", min: "m", dim: "dim" };

export function chordsOf(pos: number, mode: Mode): FifthsChord[] {
  return scaleOf(pos, mode).map(({ name, root }, i) => {
    const [roman, quality, spot] = SHAPES[mode][i];
    return { name: name + SUFFIX[quality], roman, root, quality, spot };
  });
}

/** Bekende schema's, als trappen (0 = de eerste). */
export const PROGRESSIONS: Record<Mode, { label: string; steps: number[] }[]> = {
  major: [
    { label: "Pop and rock", steps: [0, 4, 5, 3] },
    { label: "Three-chord rock", steps: [0, 3, 4, 0] },
    { label: "Fifties ballad", steps: [0, 5, 3, 4] },
    { label: "Jazz turnaround", steps: [1, 4, 0, 0] },
  ],
  minor: [
    { label: "Rock anthem", steps: [0, 5, 2, 6] },
    { label: "Slow minor", steps: [0, 3, 4, 0] },
    { label: "Driving minor", steps: [0, 6, 5, 6] },
  ],
};

/** Wat er verandert als je één plaats opschuift, bijvoorbeeld F wordt F#. */
export function changedNote(from: number, to: number) {
  const a = scaleOf(from, "major");
  const b = scaleOf(to, "major");
  const old = a.find((n) => !b.some((m) => m.root === n.root));
  const next = b.find((n) => !a.some((m) => m.root === n.root));
  return old && next ? { old: old.name, next: next.name } : null;
}
