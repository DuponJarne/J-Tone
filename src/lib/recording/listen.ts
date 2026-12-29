/*
 * Luistert naar de losse sporen van een opname: waar vallen de tellen en de maten, welke akkoorden
 * klinken er en in welke toonsoort. Draait in een worker, want een lang nummer duurt even.
 */

/** Genoeg voor akkoorden, en vier keer minder werk dan 44100. */
export const LISTEN_RATE = 11025;

export interface Heard {
  key: number;
  mode: "major" | "minor";
  bpm: number;
  meter: "4/4" | "3/4";
  /** Per maat: "Em" of "C D" */
  bars: string[];
  /** Begin van elke maat, in seconden, met het einde van de laatste erachter */
  barTimes: number[];
}

export interface Listening {
  /** Alles met toonhoogte behalve bas en zang */
  harmony: Float32Array;
  bass: Float32Array;
  drums: Float32Array;
}

const SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const FLAT_KEYS = { major: [5, 10, 3, 8, 1], minor: [2, 7, 0, 5, 10, 3] };

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = i; k < i + len / 2; k++) {
        const m = k + len / 2;
        const tr = re[m] * cr - im[m] * ci;
        const ti = re[m] * ci + im[m] * cr;
        re[m] = re[k] - tr;
        im[m] = im[k] - ti;
        re[k] += tr;
        im[k] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

/** Spectrum per stapje van `hop`, gecentreerd op dat moment. */
function spectra(x: Float32Array, size: number, hop: number, each: (mag: Float64Array, frame: number) => void) {
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const mag = new Float64Array(size / 2);
  const frames = Math.ceil(x.length / hop);
  for (let f = 0; f < frames; f++) {
    const from = f * hop - size / 2;
    for (let i = 0; i < size; i++) {
      re[i] = (x[from + i] ?? 0) * window[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < mag.length; k++) mag[k] = Math.hypot(re[k], im[k]);
    each(mag, f);
  }
  return frames;
}

const energy = (x: Float32Array) => {
  let sum = 0;
  for (let i = 0; i < x.length; i += 7) sum += x[i] * x[i];
  return (sum * 7) / x.length;
};

const BEAT_HOP = 128;
const FPS = LISTEN_RATE / BEAT_HOP;

/** Hoe hard er op elk moment iets aangeslagen wordt. */
function onsets(x: Float32Array) {
  const size = 512;
  const bands = 24;
  const edges = Array.from({ length: bands + 1 }, (_, i) => Math.round(2 + (size / 2 - 3) * (i / bands) ** 1.7));
  let before = new Float64Array(bands);
  const out: number[] = [];
  const floor = Math.sqrt(energy(x)) * 0.05 * size + 1e-6;
  spectra(x, size, BEAT_HOP, (mag) => {
    const now = new Float64Array(bands);
    let flux = 0;
    for (let b = 0; b < bands; b++) {
      let sum = 0;
      const to = Math.max(edges[b] + 1, edges[b + 1]);
      for (let k = edges[b]; k < to; k++) sum += mag[k];
      now[b] = Math.log1p(sum / (to - edges[b]) / floor);
      flux += Math.max(0, now[b] - before[b]);
    }
    before = now;
    out.push(flux);
  });
  // Trek het plaatselijke gemiddelde eraf, zodat luide stukken niet alles bepalen
  const half = Math.round(FPS / 2);
  const cum = [0];
  for (const v of out) cum.push(cum[cum.length - 1] + v);
  const flat = out.map((v, i) => {
    const a = Math.max(0, i - half);
    const b = Math.min(out.length, i + half);
    return Math.max(0, v - (cum[b] - cum[a]) / (b - a));
  });
  const scale = Math.sqrt(flat.reduce((s, v) => s + v * v, 0) / flat.length) || 1;
  return flat.map((v) => v / scale);
}

/** Tellen per minuut waarop de aanslagen zichzelf het best herhalen. */
function tempo(on: number[]) {
  const score = (lag: number) => {
    const a = Math.floor(lag);
    const w = lag - a;
    let sum = 0;
    for (let i = 0; i + a + 1 < on.length; i++) sum += on[i] * (on[i + a] * (1 - w) + on[i + a + 1] * w);
    return sum / (on.length - a);
  };
  let best = 120;
  let top = -Infinity;
  for (let bpm = 55; bpm <= 210; bpm += 0.5) {
    const lag = (60 * FPS) / bpm;
    // Mensen tikken het liefst rond de 110 mee; een halve of dubbele tel verliest daardoor
    const taste = Math.exp(-0.5 * (Math.log2(bpm / 112) / 0.75) ** 2);
    const v = (score(lag) + 0.5 * score(lag * 2) + 0.25 * score(lag * 4)) * taste;
    if (v > top) [top, best] = [v, bpm];
  }
  return best;
}

/** Volgt de tellen door het nummer, ook als de drummer wat versnelt of vertraagt. */
function beats(on: number[], bpm: number) {
  const period = (60 * FPS) / bpm;
  const soft = on.map((_, i) => 0.25 * (on[i - 1] ?? 0) + 0.5 * on[i] + 0.25 * (on[i + 1] ?? 0));
  const total = new Float64Array(on.length);
  const from = new Int32Array(on.length).fill(-1);
  for (let i = 0; i < on.length; i++) {
    let best = 0;
    for (let j = Math.max(0, Math.round(i - period * 1.6)); j <= i - period * 0.6; j++) {
      const v = total[j] - 90 * Math.log((i - j) / period) ** 2;
      if (v > best) {
        best = v;
        from[i] = j;
      }
    }
    total[i] = soft[i] + best;
  }
  let at = on.length - 1;
  for (let i = Math.max(0, Math.round(on.length - period * 1.5)); i < on.length; i++) if (total[i] > total[at]) at = i;
  const list: number[] = [];
  for (; at >= 0; at = from[at]) list.unshift(at / FPS);
  // Vooraan doortellen tot het begin van de opname
  const step = 60 / bpm;
  while (list[0] > step * 0.9) list.unshift(list[0] - step);
  return list;
}

const CHROMA_HOP = 1024;
type Chroma = Float64Array[];

/** Hoeveel honderdsten van een halve toon de opname naast A = 440 zit. */
function tuning(x: Float32Array) {
  let sx = 0;
  let sy = 0;
  spectra(x, 8192, LISTEN_RATE, (mag) => {
    const top = Math.max(...mag.subarray(80, 900));
    for (let k = 80; k < 900; k++) {
      if (mag[k] < top * 0.15 || mag[k] < mag[k - 1] || mag[k] < mag[k + 1]) continue;
      const [a, b, c] = [mag[k - 1], mag[k], mag[k + 1]].map((v) => Math.log(v + 1e-9));
      const bin = k + (0.5 * (a - c)) / (a - 2 * b + c || 1);
      const note = 12 * Math.log2((bin * LISTEN_RATE) / 8192 / 440);
      const off = (note - Math.round(note)) * 2 * Math.PI;
      sx += Math.cos(off) * mag[k];
      sy += Math.sin(off) * mag[k];
    }
  });
  return Math.atan2(sy, sx) / (2 * Math.PI);
}

function chroma(x: Float32Array, size: number, low: number, high: number, off: number): Chroma {
  const pitch: [number, number, number][] = [];
  for (let k = 1; k < size / 2; k++) {
    const f = (k * LISTEN_RATE) / size;
    if (f < low || f > high) continue;
    const note = 69 + 12 * Math.log2(f / 440) - off;
    const near = Math.round(note);
    pitch.push([k, ((near % 12) + 12) % 12, Math.exp(-0.5 * ((note - near) / 0.22) ** 2)]);
  }
  const out: Chroma = [];
  spectra(x, size, CHROMA_HOP, (mag) => {
    const c = new Float64Array(12);
    for (const [k, pc, w] of pitch) c[pc] += Math.sqrt(mag[k]) * w;
    out.push(c);
  });
  return out;
}

/** Gemiddelde over een stuk tijd, met de zachtste toon als nulpunt en de luidste als 1. */
function over(c: Chroma, from: number, to: number) {
  const a = Math.max(0, Math.round((from * LISTEN_RATE) / CHROMA_HOP));
  const b = Math.min(c.length, Math.max(a + 1, Math.round((to * LISTEN_RATE) / CHROMA_HOP)));
  const sum = new Float64Array(12);
  for (let i = a; i < b; i++) for (let p = 0; p < 12; p++) sum[p] += c[i][p];
  const low = Math.min(...sum);
  const top = Math.max(...sum) - low;
  return top > 1e-9 ? sum.map((v) => (v - low) / top) : sum;
}

const cosine = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
};

/** Majeur 0..11, mineur 12..23. */
const SHAPES = Array.from({ length: 24 }, (_, i) => {
  const shape = new Float64Array(12);
  const minor = i >= 12;
  const put = (n: number, w: number) => (shape[(i + n) % 12] = w);
  put(0, 1);
  put(minor ? 3 : 4, 0.75);
  put(7, 0.9);
  return shape;
});

/** Zoekt de beste reeks: elke stap heeft per keuze een score, en wisselen kost iets. */
function bestPath(scores: number[][], cost: (step: number, from: number, to: number) => number) {
  const n = scores[0].length;
  let total = [...scores[0]];
  const back: number[][] = [];
  for (let s = 1; s < scores.length; s++) {
    const next: number[] = [];
    const via: number[] = [];
    for (let to = 0; to < n; to++) {
      let best = -Infinity;
      let who = 0;
      for (let from = 0; from < n; from++) {
        const v = total[from] - cost(s, from, to);
        if (v > best) [best, who] = [v, from];
      }
      next.push(best + scores[s][to]);
      via.push(who);
    }
    back.push(via);
    total = next;
  }
  let at = total.indexOf(Math.max(...total));
  const path = [at];
  for (let s = back.length - 1; s >= 0; s--) path.unshift((at = back[s][at]));
  return path;
}

/** Welke tel is de eerste van de maat? Daar wisselen akkoorden en daar slaat de bas aan. */
function downbeats(times: number[], harmony: Chroma, bass: Chroma, bassHit: number[], hint?: Heard["meter"]) {
  const change = times.map((t, i) => {
    const back = times[Math.max(0, i - 2)];
    const on = times[Math.min(times.length - 1, i + 2)];
    if (i < 2 || on <= t) return 0;
    const jump = (c: Chroma) => 1 - cosine(over(c, back, t), over(c, t, on));
    const f = Math.round(t * FPS);
    const hit = Math.max(...[-3, -2, -1, 0, 1, 2, 3].map((d) => bassHit[f + d] ?? 0));
    return jump(harmony) + 0.8 * jump(bass) + 0.06 * Math.min(4, hit);
  });
  const mean = change.reduce((a, b) => a + b, 0) / change.length;
  const fit = (size: number) => {
    const scores = change.map((v) => Array.from({ length: size }, (_, p) => (p === 0 ? v - mean : 0)));
    // Een maat met een tel te veel of te weinig bestaat, maar is zeldzaam
    const path = bestPath(scores, (_, from, to) => (to === (from + 1) % size ? 0 : mean * 6));
    const starts = path.flatMap((p, i) => (p === 0 ? [i] : []));
    const score = starts.reduce((s, i) => s + change[i] - mean, 0) / Math.sqrt(starts.length || 1);
    return { size, starts, score };
  };
  if (hint) return fit(hint === "3/4" ? 3 : 4);
  const [four, three] = [fit(4), fit(3)];
  return three.score > four.score * 1.35 ? three : four;
}

function findKey(path: number[]) {
  // Hoe vertrouwd elk akkoord klinkt boven grondtoon 0, van thuis tot vreemd
  const major: Record<number, number> = { 0: 1, 5: 0.7, 7: 0.75, 21: 0.6, 14: 0.45, 16: 0.35, 10: 0.35 };
  const minor: Record<number, number> = { 12: 1, 17: 0.6, 19: 0.55, 8: 0.6, 3: 0.55, 10: 0.65, 7: 0.5, 5: 0.3 };
  let best = { key: 0, mode: "major" as Heard["mode"], score: -Infinity };
  for (let key = 0; key < 12; key++) {
    for (const mode of ["major", "minor"] as const) {
      const fits = mode === "major" ? major : minor;
      let score = 0;
      path.forEach((c, i) => {
        const degree = ((c % 12) - key + 12) % 12;
        const home = fits[degree + (c >= 12 ? 12 : 0)] ?? -0.3;
        // Een nummer begint en eindigt meestal thuis
        score += home * (i < 4 || i >= path.length - 4 ? 3 : 1);
      });
      if (score > best.score) best = { key, mode, score };
    }
  }
  return best;
}

export function listen({ harmony, bass, drums }: Listening, hint?: Heard["meter"]): Heard {
  // Zonder drums tellen we op de aanslagen van de rest
  const beatSource = energy(drums) > energy(harmony) * 0.01 ? drums : harmony;
  const on = onsets(beatSource);
  const times = beats(on, tempo(on));
  const quiet = energy(bass) < energy(harmony) * 0.002;
  const off = tuning(harmony);
  const high = chroma(harmony, 4096, 80, 1100, off);
  const deep = quiet ? high : chroma(bass, 8192, 38, 200, off);
  const { size, starts } = downbeats(times, high, deep, onsets(quiet ? harmony : bass), hint);

  const last = times[times.length - 1];
  const step = (last - times[0]) / (times.length - 1);
  const barTimes = [...starts.map((i) => times[i]), last + step * (size - (times.length - 1 - starts[starts.length - 1]))];
  // In vieren mag het akkoord halverwege de maat wisselen
  const cuts = size === 4 ? 2 : 1;
  const units = barTimes.slice(0, -1).flatMap((from, i) => {
    const long = (barTimes[i + 1] - from) / cuts;
    return Array.from({ length: cuts }, (_, c) => [from + c * long, from + (c + 1) * long]);
  });
  const heard = units.map(([a, b]) => ({ top: over(high, a, b), low: over(deep, a, b) }));
  const scores = heard.map(({ top, low }) =>
    SHAPES.map((shape, i) => cosine(top, shape) + 0.22 * low[i % 12] + 0.05 * low[(i + 7) % 12])
  );
  const rough = bestPath(scores, (s, a, b) => (a === b ? 0 : s % cuts === 0 ? 0.08 : 0.22));
  const { key, mode } = findKey(rough);
  // Nog eens, nu met een duwtje naar akkoorden die in de toonsoort passen
  const home = (mode === "major" ? [0, 5, 7, 14, 16, 21] : [12, 17, 19, 3, 8, 10, 7]).map(
    (c) => ((c + key) % 12) + (c >= 12 ? 12 : 0)
  );
  const path = bestPath(
    scores.map((row) => row.map((v, i) => v + (home.includes(i) ? 0.05 : 0))),
    (s, a, b) => (a === b ? 0 : s % cuts === 0 ? 0.08 : 0.22)
  );

  // Klinkt een akkoord het hele nummer door met een kleine septiem, dan is het een 7
  const sevenths = SHAPES.map((_, i) => {
    const mine = heard.filter((_, u) => path[u] === i);
    if (mine.length < 2) return false;
    const mean = (n: number) => mine.reduce((s, h) => s + h.top[(i + n) % 12], 0) / mine.length;
    return mean(10) > 0.62 && mean(10) > mean(11) + 0.2 && mean(10) > mean(2) + 0.12;
  });
  const names = FLAT_KEYS[mode].includes(key) ? FLAT : SHARP;
  const name = (i: number) => names[i % 12] + (i >= 12 ? "m" : "") + (sevenths[i] ? "7" : "");
  const bars = barTimes.slice(0, -1).map((_, i) => {
    const [a, b] = [path[i * cuts], path[(i + 1) * cuts - 1]];
    return a === b ? name(a) : `${name(a)} ${name(b)}`;
  });

  const gaps = times.slice(1).map((t, i) => t - times[i]);
  gaps.sort((a, b) => a - b);
  return {
    key,
    mode,
    bpm: Math.round(60 / gaps[Math.floor(gaps.length / 2)]),
    meter: size === 3 ? "3/4" : "4/4",
    bars,
    barTimes,
  };
}
