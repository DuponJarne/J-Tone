import type {
  ChordQuality,
  JamChord,
  JamStyle,
  MeterId,
  ProgressionBar,
  RecommendedScale,
} from "@/lib/jamData";
import {
  type BandSheet,
  type Energy,
  guessEnergy,
  readBand,
  readEnergy,
} from "@/lib/band/score";
import { CHANGED, CHART_STORE as STORE } from "@/lib/syncKeys";

export interface ChartPart {
  name: string;
  /** "Dm | C | Bb | A": maten tussen streepjes, meerdere akkoorden per maat met een spatie */
  bars: string;
  energy?: Energy;
}

export interface SongChart {
  artist: string;
  song: string;
  /** 0 = C */
  key: number;
  mode: "major" | "minor";
  bpm: number;
  meter: MeterId;
  groove: JamStyle["groove"];
  parts: ChartPart[];
  /** Het hele nummer van begin tot einde, als plaatsen in `parts` */
  order?: number[];
  /** Wie er meespeelt; oudere schema's hebben dit nog niet */
  band?: BandSheet;
  /** Van het lichte model: vaker fout */
  rough?: boolean;
  /** Wanneer dit het laatst veranderde: het nieuwste wint tussen je toestellen */
  at?: number;
}

export const GROOVES: JamStyle["groove"][] = ["rock", "pop", "blues", "funk", "ballad", "jazz"];
export const MIN_BPM = 40;
export const MAX_BPM = 220;
const MAX_CHORDS = 4;

const NATURAL: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "Bb" wordt 10; onzin wordt null. */
export function parseNote(text: string): number | null {
  const m = /^([A-G])([#b♯♭]?)$/.exec(text.trim());
  if (!m) return null;
  const shift = m[2] === "" ? 0 : "#♯".includes(m[2]) ? 1 : -1;
  return (NATURAL[m[1]] + shift + 12) % 12;
}

/** Het akkoord dat de band speelt voor alles wat je achter de grondtoon kunt schrijven. */
function qualityOf(suffix: string): ChordQuality | null {
  const s = suffix.replace(/[()\s]/g, "").replace(/Δ/g, "maj7").replace(/ø/g, "m7b5");
  if (s === "") return "maj";
  if (!/^(maj|min|m|M|-|dim|°|aug|\+|sus|add|no|b|#|\d)+$/.test(s)) return null;
  if (s === "5") return "5";
  if (/dim|°|m7b5|^mb5|-7b5/.test(s)) return "dim";
  if (/sus2/.test(s)) return "sus2";
  if (/sus/.test(s)) return "sus4";
  if (/^(maj|M)(7|9|11|13)/.test(s)) return "maj7";
  if (/^(maj|M)/.test(s)) return "maj";
  if (/^(min|m|-)/.test(s)) return /^(min|m|-)(7|9|11|13)/.test(s) ? "m7" : "min";
  if (/^(7|9|11|13)/.test(s)) return "7";
  return /^(6|69|add|2|4|aug|\+|b5|#5|no)/.test(s) ? "maj" : null;
}

const NUMERALS = ["I", "bII", "II", "bIII", "III", "IV", "bV", "V", "bVI", "VI", "bVII", "VII"];

function parseChord(text: string, key: number): JamChord | null {
  const m = /^([A-G][#b♯♭]?)([^/]*)(?:\/([A-G][#b♯♭]?))?$/.exec(text);
  if (!m) return null;
  const root = parseNote(m[1]);
  const quality = qualityOf(m[2]);
  if (root === null || !quality) return null;
  const degreeOffset = (root - key + 12) % 12;
  const minor = quality === "min" || quality === "m7" || quality === "dim";
  const numeral = NUMERALS[degreeOffset];
  const bass = m[3] ? parseNote(m[3]) : null;
  return {
    degreeOffset,
    quality,
    roman:
      (minor ? numeral.replace(/[IV]+/, (n) => n.toLowerCase()) : numeral) +
      (quality === "7" || quality === "m7" ? "7" : quality === "maj7" ? "maj7" : quality === "dim" ? "°" : ""),
    suffix: m[2],
    ...(bass !== null && bass !== root && { bassOffset: (bass - key + 12) % 12 }),
  };
}

/** Leest een regel met akkoorden. Wat niet te lezen is komt in `unknown`. */
export function parseBars(text: string, key: number) {
  const bars: ProgressionBar[] = [];
  const unknown: string[] = [];
  const cells = text
    .split(/[|\n]+/)
    .map((c) => c.trim())
    .filter(Boolean);
  for (const cell of cells) {
    const chords: JamChord[] = [];
    for (const word of cell.split(/[\s,]+/)) {
      if (word === "%") continue;
      const chord = parseChord(word, key);
      if (chord) chords.push(chord);
      else unknown.push(word);
    }
    const last = bars[bars.length - 1];
    if (chords.length === 0) {
      // "%" is de vorige maat nog eens
      if (last && cell === "%") bars.push({ ...last });
      continue;
    }
    const parts = chords.slice(0, MAX_CHORDS);
    bars.push({ ...parts[0], ...(parts.length > 1 && { parts }) });
  }
  return { bars, unknown };
}

const FLAT_MAJOR = [5, 10, 3, 8, 1];
const FLAT_MINOR = [2, 7, 0, 5, 10, 3];
export const usesFlats = (key: number, mode: SongChart["mode"]) =>
  (mode === "major" ? FLAT_MAJOR : FLAT_MINOR).includes(key);

function scalesFor(mode: SongChart["mode"], bars: ProgressionBar[]): RecommendedScale[] {
  const chords = bars.flatMap((b) => b.parts ?? [b]);
  const has = (degree: number, ...qualities: ChordQuality[]) =>
    chords.some((c) => c.degreeOffset === degree && qualities.includes(c.quality));
  if (mode === "minor") {
    const list: RecommendedScale[] = [
      {
        label: "Minor pentatonic",
        scaleId: "minor-pentatonic",
        tip: "Five notes that work over the whole song. Start here.",
      },
      has(5, "maj", "7")
        ? {
            label: "Dorian",
            scaleId: "dorian",
            tip: "This song has a major IV chord, and Dorian has the note that makes it shine.",
          }
        : {
            label: "Natural minor",
            scaleId: "natural-minor",
            tip: "Adds two notes to the pentatonic for longer, more melodic lines.",
          },
    ];
    list.push(
      has(7, "maj", "7")
        ? {
            label: "Harmonic minor",
            scaleId: "harmonic-minor",
            tip: "Switch to this over the major V chord: its raised 7th is a note of that chord.",
          }
        : {
            label: "Blues",
            scaleId: "blues",
            tip: "The pentatonic with one extra note to slide through for grit.",
          }
    );
    return list;
  }
  return [
    {
      label: "Major pentatonic",
      scaleId: "major-pentatonic",
      tip: "Five notes that work over the whole song. Start here.",
    },
    has(10, "maj", "7", "5") || has(0, "7")
      ? {
          label: "Mixolydian",
          scaleId: "mixolydian",
          tip: "This song uses the flat 7th, and Mixolydian is the major scale with that note.",
        }
      : {
          label: "Major",
          scaleId: "major",
          tip: "Adds two notes to the pentatonic for longer, more melodic lines.",
        },
    {
      label: "Minor pentatonic",
      scaleId: "minor-pentatonic",
      tip: "Rougher and bluesier over the same chords. Bend the third up a little.",
    },
  ];
}

/** De stukken zoals ze na elkaar komen. Zonder volgorde speelt elk stuk één keer. */
export function songOrder(chart: SongChart): number[] {
  const known = (chart.order ?? []).filter((i) => i in chart.parts);
  return known.length ? known : chart.parts.map((_, i) => i);
}

const MAX_ORDER = 40;
export const readOrder = (raw: unknown, parts: number): number[] | undefined => {
  const list = (Array.isArray(raw) ? raw : [])
    .filter((i): i is number => Number.isInteger(i) && i >= 0 && i < parts)
    .slice(0, MAX_ORDER);
  return list.length ? list : undefined;
};

/** Zet de namen die de AI geeft om naar plaatsen in `parts`. */
function orderByName(raw: unknown, parts: ChartPart[]) {
  const bare = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const names = parts.map((p) => bare(p.name));
  const list = (Array.isArray(raw) ? raw : []).map((n) => {
    const name = bare(String(n));
    const exact = names.indexOf(name);
    // "Verse 2" is hier gewoon het couplet
    return exact >= 0 ? exact : names.indexOf(name.replace(/\d+$/, ""));
  });
  return readOrder(list, parts.length);
}

/** Vult een ouder schema aan met de band en de volgorde, en laat jouw akkoorden met rust. */
export function dressUp(mine: SongChart, found: SongChart): SongChart {
  const twin = (name: string) =>
    found.parts.find((p) => p.name.toLowerCase() === name.toLowerCase());
  const order = songOrder(found).map((i) =>
    mine.parts.findIndex((p) => p.name.toLowerCase() === found.parts[i].name.toLowerCase())
  );
  return {
    ...mine,
    band: found.band,
    parts: mine.parts.map((p) => ({ ...p, energy: p.energy ?? twin(p.name)?.energy })),
    // Heten je stukken anders, dan past de volgorde niet
    ...(!mine.order && !order.includes(-1) && { order }),
  };
}

/** Maakt er een schema van dat de band kan spelen: één stuk, of alles na elkaar. */
export function chartToStyle(chart: SongChart, part: number | null): JamStyle {
  const route = part === null ? songOrder(chart) : [part];
  let cell = 0;
  const parts = chart.parts.map((p) => {
    const { bars } = parseBars(p.bars, chart.key);
    const energy = p.energy ?? guessEnergy(p.name);
    return bars.map((bar, i) => ({
      ...bar,
      inPart: i,
      energy,
      closing: i === bars.length - 1,
      cell: cell++,
      ...(/solo/i.test(p.name) && { solo: true }),
      ...(i === 0 && { part: p.name }),
    }));
  });
  const bars = route.flatMap((i) => parts[i]);
  return {
    id: `song-${part ?? "all"}`,
    name: part === null ? chart.song : `${chart.song}, ${chart.parts[part].name}`,
    description: chart.artist,
    defaultBpm: chart.bpm,
    groove: chart.groove,
    meter: chart.meter,
    flats: usesFlats(chart.key, chart.mode),
    ...(chart.band && { band: chart.band }),
    bars,
    recommendedScales: scalesFor(chart.mode, bars),
  };
}

const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/** Maakt van een AI-antwoord een schema dat zeker speelbaar is, of null. */
export function readChart(raw: Record<string, unknown>, artist: string, song: string) {
  const key = parseNote(text(raw.key, 12).replace(/\s*(major|minor|m)$/i, ""));
  if (key === null || !Array.isArray(raw.sections)) return null;
  const parts = (raw.sections as Record<string, unknown>[])
    .slice(0, 10)
    .map((s) => ({
      name: text(s?.name, 24) || "Part",
      bars: (Array.isArray(s?.bars) ? s.bars : [])
        .slice(0, 48)
        .map((b) => text(b, 60).replace(/\|/g, " "))
        // Eén onleesbaar akkoord mag de maat niet doen verdwijnen
        .map((b) => (parseBars(b, key).bars.length ? b : "%"))
        .join(" | "),
      energy: readEnergy(s?.energy),
    }))
    .filter((p) => parseBars(p.bars, key).bars.length > 0);
  if (parts.length === 0) return null;
  const bpm = Math.round(Number(raw.bpm));
  const meter = text(raw.meter, 4);
  const groove = text(raw.groove, 10) as JamStyle["groove"];
  const band = readBand(raw.band);
  const order = orderByName(raw.order, parts);
  return {
    artist: text(raw.artist, 80) || artist,
    song: text(raw.song, 80) || song,
    key,
    mode: text(raw.mode, 8).toLowerCase() === "minor" ? "minor" : "major",
    bpm: bpm ? Math.max(MIN_BPM, Math.min(MAX_BPM, bpm)) : 100,
    meter: meter === "3/4" || meter === "6/8" ? meter : "4/4",
    groove: GROOVES.includes(groove) ? groove : "rock",
    parts,
    ...(order && { order }),
    ...(band && { band }),
    ...(raw.rough === true && { rough: true }),
  } satisfies SongChart as SongChart;
}

const chartKey = (artist: string, song: string) => `${artist}::${song}`.toLowerCase().trim();

function stored(): Record<string, SongChart> {
  try {
    return JSON.parse(window.localStorage.getItem(STORE) || "{}") ?? {};
  } catch {
    return {};
  }
}

/** Eerder opgezochte nummers, laatste eerst. */
export const allCharts = (): SongChart[] => Object.values(stored()).reverse();

export const findChart = (artist: string, song: string): SongChart | null =>
  stored()[chartKey(artist, song)] ?? null;

export function keepChart(chart: SongChart, artist = chart.artist, song = chart.song) {
  const { [chartKey(artist, song)]: _old, ...rest } = stored();
  try {
    window.localStorage.setItem(
      STORE,
      // Onder de naam waarmee gezocht is, anders vindt je preset hem niet terug
      JSON.stringify({ ...rest, [chartKey(artist, song)]: { ...chart, artist, song, at: Date.now() } })
    );
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    // Opslag vol: het nummer speelt gewoon, alleen de volgende keer zoeken we opnieuw
  }
}
