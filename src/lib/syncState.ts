import { readBand, readEnergy } from "@/lib/band/score";
import { type SongChart, readOrder } from "@/lib/songChart";

/** Wat op elk toestel hetzelfde hoort te zijn. `at` is wanneer iets het laatst veranderde. */
export interface EarState {
  level: number;
  root: number;
  scale: "minor" | "major";
  streak: number;
  clean: number;
  at?: number;
}
export interface RiffInfo {
  id: string;
  title: string;
  bpm: number;
  bars: number;
  durationSec: number;
  trackCount: number;
  chords: string;
  notes: string;
  createdAt: string;
}
export interface SyncState {
  charts: Record<string, SongChart>;
  ear: EarState | null;
  riffs: Record<string, RiffInfo>;
  /** Verwijderde riffs, zodat een ander toestel ze niet opnieuw opstuurt */
  gone: Record<string, number>;
}

const MAX_CHARTS = 400;
export const RIFF_ID = /^[\w-]{1,64}$/;

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const entries = (v: unknown) => (isObject(v) ? Object.entries(v) : []);
const num = (v: unknown) => (Number.isFinite(v) ? (v as number) : 0);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function cleanChart(v: unknown): SongChart | null {
  if (!isObject(v) || !str(v.artist, 1) || !str(v.song, 1) || !Array.isArray(v.parts)) return null;
  const parts = v.parts
    .slice(0, 20)
    .filter(isObject)
    .map((p) => ({ name: str(p.name, 40), bars: str(p.bars, 6000), energy: readEnergy(p.energy) }))
    .map(({ energy, ...p }) => ({ ...p, ...(energy && { energy }) }));
  if (parts.length === 0) return null;
  const order = readOrder(v.order, parts.length);
  const band = readBand(v.band);
  return {
    artist: str(v.artist, 120),
    song: str(v.song, 120),
    key: ((Math.round(num(v.key)) % 12) + 12) % 12,
    mode: v.mode === "minor" ? "minor" : "major",
    bpm: num(v.bpm) || 100,
    meter: v.meter === "3/4" || v.meter === "6/8" ? v.meter : "4/4",
    groove: str(v.groove, 10) as SongChart["groove"],
    parts,
    ...(order && { order }),
    ...(band && { band }),
    ...(v.rough === true && { rough: true }),
    at: num(v.at),
  };
}

/** Leest wat van een ander toestel of uit de opslag komt; wat niet klopt valt weg. */
export function readSync(raw: unknown): SyncState {
  const all = isObject(raw) ? raw : {};
  const charts: SyncState["charts"] = {};
  for (const [id, v] of entries(all.charts)) {
    const chart = cleanChart(v);
    if (chart) charts[id.slice(0, 260)] = chart;
  }
  const riffs: SyncState["riffs"] = {};
  for (const [id, v] of entries(all.riffs)) {
    if (!RIFF_ID.test(id) || !isObject(v)) continue;
    riffs[id] = {
      id,
      title: str(v.title, 200),
      bpm: num(v.bpm),
      bars: num(v.bars),
      durationSec: num(v.durationSec),
      trackCount: num(v.trackCount),
      chords: str(v.chords, 500),
      notes: str(v.notes, 4000),
      createdAt: str(v.createdAt, 40),
    };
  }
  const gone: SyncState["gone"] = {};
  for (const [id, v] of entries(all.gone)) if (RIFF_ID.test(id)) gone[id] = num(v);
  const e = all.ear;
  return {
    charts,
    riffs,
    gone,
    ear: isObject(e)
      ? {
          level: num(e.level),
          root: num(e.root),
          scale: e.scale === "major" ? "major" : "minor",
          streak: num(e.streak),
          clean: num(e.clean),
          at: num(e.at),
        }
      : null,
  };
}

/** Voegt twee toestellen samen: per ding wint wat het laatst veranderde. */
export function mergeSync(a: SyncState, b: SyncState): SyncState {
  const charts = { ...a.charts };
  for (const [id, chart] of Object.entries(b.charts)) {
    if (!charts[id] || (chart.at ?? 0) > (charts[id].at ?? 0)) charts[id] = chart;
  }
  const gone = { ...a.gone, ...b.gone };
  const riffs = { ...a.riffs, ...b.riffs };
  for (const id of Object.keys(gone)) delete riffs[id];
  const newest = !a.ear ? b.ear : !b.ear || (a.ear.at ?? 0) >= (b.ear.at ?? 0) ? a.ear : b.ear;
  return {
    charts: Object.fromEntries(
      Object.entries(charts)
        // Oudste eerst, zodat het nieuwste nummer vooraan in de rij komt
        .sort(([, x], [, y]) => (x.at ?? 0) - (y.at ?? 0))
        .slice(-MAX_CHARTS)
    ),
    riffs,
    gone,
    ear: newest && { ...newest, clean: Math.max(a.ear?.clean ?? 0, b.ear?.clean ?? 0) },
  };
}
