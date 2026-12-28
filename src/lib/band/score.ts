import type { JamStyle } from "@/lib/jamData";

/*
 * Wat de band speelt, als tekst: één teken per zestiende. 4/4 heeft er 16, 3/4 en 6/8 hebben er 12.
 */

export const SOUNDS = [
  { id: "driven", label: "Loud Guitars" },
  { id: "crunch", label: "Crunch Guitars" },
  { id: "clean", label: "Clean Guitar" },
  { id: "acoustic", label: "Acoustic Guitar" },
  { id: "cp80", label: "Studio Piano" },
  { id: "wurlitzer", label: "Wurlitzer EP" },
  { id: "organ", label: "Hammond Organ" },
] as const;
export type Sound = (typeof SOUNDS)[number]["id"];
export const SOUND_IDS = SOUNDS.map((s) => s.id);
export const isElectric = (s: Sound) => s === "driven" || s === "crunch" || s === "clean";
export const isGuitar = (s: Sound) => isElectric(s) || s === "acoustic";

export const STRUMS = ["strum", "chug", "ring", "arpeggio", "stabs", "offbeat", "shuffle"] as const;
export type Strum = (typeof STRUMS)[number];

/** 1 = rustig, 2 = gewoon, 3 = voluit */
export type Energy = 1 | 2 | 3;

export interface BandSheet {
  rhythm: Sound;
  /** Speelt er zachter onder mee */
  second?: Sound;
  strum: Strum;
}

type Groove = JamStyle["groove"];
type Meter = "4/4" | "3/4" | "6/8";
type Levels = Record<Energy, string>;

export const BAND_FOR: Record<Groove, BandSheet> = {
  rock: { rhythm: "driven", strum: "strum" },
  pop: { rhythm: "acoustic", second: "cp80", strum: "strum" },
  blues: { rhythm: "crunch", second: "organ", strum: "shuffle" },
  funk: { rhythm: "clean", strum: "stabs" },
  ballad: { rhythm: "clean", second: "cp80", strum: "arpeggio" },
  jazz: { rhythm: "wurlitzer", strum: "ring" },
};

/** Leest wat de AI of een ander toestel stuurt. */
export function readBand(raw: unknown): BandSheet | null {
  const v = (raw ?? {}) as Record<string, unknown>;
  const sound = (x: unknown) => SOUND_IDS.find((id) => id === x);
  const rhythm = sound(v.rhythm);
  const strum = STRUMS.find((s) => s === v.strum);
  if (!rhythm || !strum) return null;
  const second = sound(v.second);
  // Beide elektrische gitaren zitten al in één geluid
  const extra = second && second !== rhythm && !(isElectric(second) && isElectric(rhythm));
  return { rhythm, strum, ...(extra && { second }) };
}

export const readEnergy = (v: unknown): Energy | undefined =>
  v === 1 || v === 2 || v === 3 ? v : undefined;

/** Hoe hard een stuk meestal gaat, als niemand het zegt. */
export const guessEnergy = (part: string): Energy =>
  /chorus|refrain|solo|jam/i.test(part) ? 3 : /break|interlude/i.test(part) ? 1 : 2;

/*
 * Gitaar. D = harde aanslag, d = gewone, u = omhoog, m = gedempt, x = tik op dode snaren,
 * / = stilte, cijfer = één snaar, 5 en 6 bij shuffle = de blues-kwint en -sext.
 */
const STRUM_44: Record<Strum, Levels> = {
  strum: { 1: "D.......d...d...", 2: "D...d.u...u.d.u.", 3: "D.d.D.uuD.u.D.du" },
  chug: { 1: "m.m.m.m.m.m.m.m.", 2: "D.m.m.D.m.m.D.m.", 3: "D.d.d.d.D.d.d.d." },
  ring: { 1: "D...............", 2: "D.........d.....", 3: "D.....d.D.....d." },
  arpeggio: { 1: "0...2...3...2...", 2: "0.2.3.4.3.2.4.3.", 3: "D.2.3.4.d.2.4.3." },
  stabs: { 1: "D/....d/........", 2: "D/.xu/.x.xD/.xu/", 3: "D/xuxxu/x.D/xuD/" },
  offbeat: { 1: "....D/......D/..", 2: "..D/..D/..D/..D/", 3: "..Du/.Du/.Du/.D/" },
  shuffle: { 1: "5.......6.......", 2: "5.5.6.6.5.5.6.6.", 3: "5.5.6.6.5.5.6.6." },
};
const STRUM_34: Partial<Record<Strum, Levels>> = {
  arpeggio: { 1: "0...2...3...", 2: "0.2.3.4.3.2.", 3: "D.2.d.4.d.2." },
  strum: { 1: "D...d...d...", 2: "D...d.u.d.u.", 3: "D.u.D.u.D.u." },
};
const STRUM_68: Partial<Record<Strum, Levels>> = {
  arpeggio: { 1: "0.2.3.4.3.2.", 2: "0.2.3.4.3.2.", 3: "D.2.3.d.3.2." },
  strum: { 1: "D.....d.....", 2: "D...u.D...u.", 3: "D.d.u.D.d.u." },
  chug: { 1: "m.m.m.m.m.m.", 2: "D.m.m.D.m.m.", 3: "D.d.d.D.d.d." },
};

/** Toetsen, zelfde tekens: alleen D en d. */
const KEYS_44: Record<Groove, Levels> = {
  rock: { 1: "D...............", 2: "D.....d.....d...", 3: "D.d.d.d.D.d.d.d." },
  pop: { 1: "D...............", 2: "D...d...D...d...", 3: "D...d.d.D...d.d." },
  ballad: { 1: "D...............", 2: "D.......d.......", 3: "D...d...D...d..." },
  funk: { 1: "D/....d/........", 2: "D/....d/....D/..", 3: "D/.d..d/..D/..d/" },
  blues: { 1: "D...............", 2: "D.....d/....d...", 3: "D.....d...d...d/" },
  jazz: { 1: "D...............", 2: "D.........d/....", 3: "D/....d...../.d/" },
};
const KEYS_34: Levels = { 1: "D...........", 2: "D...d...d...", 3: "D...d.d.d.d." };
const KEYS_68: Levels = { 1: "D...........", 2: "D.....d.....", 3: "D...d.D...d." };

/** Bas. R/r = grondtoon, 3, 5, 7, 8 = octaaf, a = aanloop naar het volgende akkoord. */
const BASS_44: Record<Groove, Levels> = {
  rock: { 1: "R.......r.....r.", 2: "R.....r.R.r...a.", 3: "R.r.r.r.R.r.r.a." },
  pop: { 1: "R...............", 2: "R.....r.R.....a.", 3: "R...r.r.R.r.5.a." },
  ballad: { 1: "R...............", 2: "R.......5.....a.", 3: "R.....r.5...5.a." },
  funk: { 1: "R.....r.....r...", 2: "R..r..8...5r7.a.", 3: "R..r8.r.R.5r7.8a" },
  blues: { 1: "R.......5.......", 2: "R...3...5...a...", 3: "R.r.3.3.5.5.a.a." },
  jazz: { 1: "R.......5.......", 2: "R...3...5...a...", 3: "R...3...5.5.a..." },
};
const BASS_34: Levels = { 1: "R...........", 2: "R.......5.a.", 3: "R...r...5.a." };
const BASS_68: Levels = { 1: "R...........", 2: "R.....5...a.", 3: "R...r.5...a." };

/** Drums: X hard, x gewoon, o zacht. Snare: t = tik op de rand. */
export interface DrumBar {
  kick: string;
  snare: string;
  hat: string;
  /** Wat de rechterhand speelt */
  top: "closed" | "loose" | "ride";
}
const four = (kick: string, snare: string, hat: string, top: DrumBar["top"] = "closed") => ({
  kick,
  snare,
  hat,
  top,
});
const DRUMS_44: Record<Groove, Record<Energy, DrumBar>> = {
  rock: {
    1: four("X.......x.......", "....t.......t...", "x.o.x.o.x.o.x.o."),
    2: four("X.....x.X.......", "....X.......X...", "X.x.X.x.X.x.X.x."),
    3: four("X.....x.X.x.....", "....X..o....X..o", "X...X...X...X...", "loose"),
  },
  pop: {
    1: four("X.......x.......", "....t.......t...", "x.o.x.o.x.o.x.o."),
    2: four("X.....x...x.....", "....X.......X...", "X.x.X.x.X.x.X.x."),
    3: four("X.....x.x.x.....", "....X.......X.o.", "X.x.X.x.X.x.X.x.", "loose"),
  },
  ballad: {
    1: four("X...............", "........t.......", "x...o...x...o..."),
    2: four("X.........x.....", "....x.......x...", "x.o.x.o.x.o.x.o."),
    3: four("X.....x...x.....", "....X.......X...", "X.x.X.x.X.x.X.x.", "ride"),
  },
  funk: {
    1: four("X.....x.........", "....t.......t...", "x.o.x.o.x.o.x.o."),
    2: four("X..x..x...x.....", "....X..o.o..X..o", "XoxoXoxoXoxoXoxo"),
    3: four("X..x..x..xx...x.", "....X..o.o..X.oo", "XoxoXoxoXoxoXoxo"),
  },
  blues: {
    1: four("X.......x.......", "....t.......t...", "x.o.x.o.x.o.x.o."),
    2: four("X.......X.......", "....X.......X...", "X.x.X.x.X.x.X.x."),
    3: four("X.....x.X.......", "....X.....o.X...", "X.x.X.x.X.x.X.x.", "ride"),
  },
  jazz: {
    1: four("o.......o.......", "................", "x...x.o.x...x.o.", "ride"),
    2: four("o...o...o...o...", "..........o.....", "X...X.x.X...X.x.", "ride"),
    3: four("x...o...x.o.o...", "......o.......o.", "X...X.x.X...X.x.", "ride"),
  },
};
const DRUMS_34: Record<Energy, DrumBar> = {
  1: four("X...........", "........t...", "x.o.x.o.x.o."),
  2: four("X...........", "....x...x...", "X.x.x.x.x.x."),
  3: four("X.........x.", "....X...X...", "X...X...X...", "loose"),
};
const DRUMS_68: Record<Energy, DrumBar> = {
  1: four("X...........", "......t.....", "x.o.o.x.o.o."),
  2: four("X.........x.", "......X.....", "X.x.x.X.x.x."),
  3: four("X...x.....x.", "......X....o", "X.x.x.X.x.x.", "ride"),
};

/** De laatste helft van een maat. s = snare, h/l = hoge/lage tom. */
const FILLS: Record<Meter, string[]> = {
  "4/4": ["s.s.h.l.", "s.sshhll", "..ssh.l.", "h.h.l.ls"],
  "3/4": ["..s.h.l.", "s.s.h.ll"],
  "6/8": ["s.h.l.", "sshhll"],
};
/** Klein vulletje tussendoor, en het enige wat op een swingende maat past: rechte achtsten. */
const SMALL: Record<Meter, string> = { "4/4": "s.s.", "3/4": "s.s.", "6/8": "s.s." };

export const strumFor = (strum: Strum, meter: Meter, e: Energy): string =>
  meter === "4/4"
    ? STRUM_44[strum][e]
    : ((meter === "3/4" ? STRUM_34 : STRUM_68)[strum]?.[e] ?? STRUM_44[strum][e].slice(0, 12));
export const keysFor = (g: Groove, meter: Meter, e: Energy): string =>
  meter === "4/4" ? KEYS_44[g][e] : (meter === "3/4" ? KEYS_34 : KEYS_68)[e];
export const bassFor = (g: Groove, meter: Meter, e: Energy): string =>
  meter === "4/4" ? BASS_44[g][e] : (meter === "3/4" ? BASS_34 : BASS_68)[e];
export const drumsFor = (g: Groove, meter: Meter, e: Energy): DrumBar =>
  meter === "4/4" ? DRUMS_44[g][e] : (meter === "3/4" ? DRUMS_34 : DRUMS_68)[e];
export function fillFor(meter: Meter, size: "big" | "small", swing: boolean, turn: number): string {
  if (size === "small") return SMALL[meter];
  return swing ? FILLS[meter][0] : FILLS[meter][turn % FILLS[meter].length];
}
