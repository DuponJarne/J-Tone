export type EarScale = "minor" | "major";

export interface RiffNote {
  midi: number;
  /** In tellen vanaf het begin van de riff */
  start: number;
  length: number;
}

export interface Riff {
  /** Midi van de grondtoon waar de riff omheen ligt */
  root: number;
  scale: EarScale;
  notes: RiffNote[];
  beats: number;
}

interface Level {
  notes: number;
  /** Laagste en hoogste trap van de ladder, 0 = grondtoon */
  range: [number, number];
  /** Grootste sprong, in trappen */
  leap: number;
  fromRoot: boolean;
  eighths: boolean;
  blue: boolean;
  bpm: number;
}

const level = (
  notes: number,
  range: [number, number],
  leap: number,
  bpm: number,
  more: Partial<Level> = {}
): Level => ({ notes, range, leap, bpm, fromRoot: false, eighths: false, blue: false, ...more });

export const LEVELS: Level[] = [
  level(2, [0, 2], 2, 76, { fromRoot: true }),
  level(3, [0, 2], 2, 76, { fromRoot: true }),
  level(3, [0, 4], 2, 80, { fromRoot: true }),
  level(4, [-1, 4], 2, 80, { fromRoot: true }),
  level(4, [-1, 5], 2, 84),
  level(4, [-2, 5], 3, 84, { eighths: true }),
  level(5, [-2, 5], 3, 88, { eighths: true }),
  level(5, [-2, 7], 3, 92, { eighths: true, blue: true }),
  level(6, [-2, 7], 4, 96, { eighths: true, blue: true }),
  level(7, [-2, 7], 4, 100, { eighths: true, blue: true }),
];
/** Zoveel zuivere riffs na elkaar voor het volgende niveau */
export const TO_LEVEL_UP = 3;

const STEPS: Record<EarScale, number[]> = { minor: [0, 3, 5, 7, 10], major: [0, 2, 4, 7, 9] };
const BLUE: Record<EarScale, number[]> = { minor: [0, 3, 5, 6, 7, 10], major: [0, 2, 3, 4, 7, 9] };
const CHORD: Record<EarScale, number[]> = { minor: [0, 3, 7], major: [0, 4, 7] };

const WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven"];

/** Grondtoon tussen E3 en D#4: midden op de hals, op elk nummer van fret goed te doen. */
export const rootMidi = (pitchClass: number) => 52 + ((pitchClass - 4 + 12) % 12);

/** Alle noten die op dit niveau kunnen voorkomen, van laag naar hoog. */
export function notesInPlay(levelIndex: number, scale: EarScale, root: number): number[] {
  const { range, blue } = LEVELS[levelIndex];
  const steps = STEPS[scale];
  const at = (i: number) =>
    root + steps[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5);
  const low = at(range[0]);
  const high = at(range[1]);
  const all: number[] = [];
  for (let midi = low; midi <= high; midi++) {
    if ((blue ? BLUE : STEPS)[scale].includes((((midi - root) % 12) + 12) % 12)) all.push(midi);
  }
  return all;
}

export function describeLevel(levelIndex: number, rootName: string) {
  const l = LEVELS[levelIndex];
  return [
    `${WORDS[l.notes]} notes`,
    l.fromRoot ? `starting on ${rootName}` : "starting anywhere",
    l.blue ? "with blue notes" : l.eighths ? "with faster ones in between" : "",
  ]
    .filter(Boolean)
    .join(", ");
}

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

function rhythm(count: number, eighths: boolean): number[] {
  const out: number[] = [];
  // De laatste noot mag uitklinken
  while (out.length < count - 1) {
    const left = count - 1 - out.length;
    if (eighths && left >= 2 && Math.random() < 0.6) out.push(...pick([[0.5, 0.5], [1.5, 0.5]]));
    else out.push(1);
  }
  return [...out, 2];
}

/**
 * Een riffje dat klinkt als een zin: meestal stapjes, vaak even dezelfde kant op,
 * en aan het einde thuis op een noot van het akkoord. Nooit twee keer dezelfde noot
 * na elkaar, want dat hoor je niet als nieuwe noot.
 */
export function makeRiff(levelIndex: number, scale: EarScale, root: number, last?: Riff | null): Riff {
  const l = LEVELS[levelIndex];
  const pool = notesInPlay(levelIndex, scale, root);
  const isHome = (midi: number) => CHORD[scale].includes((((midi - root) % 12) + 12) % 12);
  const build = () => {
    let at = pool.indexOf(l.fromRoot ? root : pick(pool.filter(isHome)));
    let way = Math.random() < 0.5 ? 1 : -1;
    const line = [pool[at]];
    while (line.length < l.notes) {
      const final = line.length === l.notes - 1;
      const near = pool
        .map((_, i) => i)
        .filter((i) => i !== at && Math.abs(i - at) <= l.leap && !(line.length > 1 && l.notes > 2 && pool[i] === line[line.length - 2] && Math.random() < 0.7));
      const options = near.length ? near : [at === 0 ? 1 : at - 1];
      const home = options.filter((i) => isHome(pool[i]));
      const onward = options.filter((i) => Math.sign(i - at) === way);
      const next =
        final && home.length && Math.random() < 0.8
          ? pick(home)
          : onward.length && Math.random() < 0.65
            ? pick(onward)
            : pick(options);
      way = Math.sign(next - at);
      at = next;
      line.push(pool[at]);
    }
    return line;
  };
  let line = build();
  for (let i = 0; i < 12 && last && line.join() === last.notes.map((n) => n.midi).join(); i++) line = build();

  let start = 0;
  const notes = rhythm(l.notes, l.eighths).map((length, i) => {
    const note = { midi: line[i], start, length };
    start += length;
    return note;
  });
  return { root, scale, notes, beats: start };
}

/** Halve tonen dat iemand ernaast zit; in welk octaaf je speelt maakt niet uit. */
export function missedBy(played: number, target: number, shift: number) {
  const straight = played - (target + shift);
  // Binnen een octaaf klopt het gevoel van hoger en lager; daarbuiten telt de kortste weg
  return Math.abs(straight) < 12 ? straight : ((((straight + 6) % 12) + 12) % 12) - 6;
}

const OPEN: [name: string, midi: number][] = [
  ["Low E", 40],
  ["A", 45],
  ["D", 50],
  ["G", 55],
  ["B", 59],
  ["High E", 64],
];

/** Waar je de noot speelt, in de positie rond de grondtoon op de lage E-snaar. */
export function onNeck(midi: number, root: number) {
  const base = root - 52;
  const all = OPEN.map(([string, open]) => ({ string, fret: midi - open })).filter(
    (s) => s.fret >= 0 && s.fret <= 22
  );
  const off = (fret: number) => Math.max(0, base - 1 - fret, fret - (base + 3));
  return all.reduce((a, b) => (off(b.fret) < off(a.fret) ? b : a));
}

const DEGREES = ["root", "b2", "2", "b3", "3", "4", "b5", "5", "b6", "6", "b7", "7"];
export const degreeOf = (midi: number, root: number) => DEGREES[(((midi - root) % 12) + 12) % 12];
