import {
  CacheStorage,
  DrumMachine,
  ElectricPiano,
  Soundfont,
  Versilian,
  type NoteEvent,
  type Storage,
} from "smplr";
import {
  CHORD_INTERVALS,
  type ChordQuality,
  type JamStyle,
  METERS,
  chordAt,
  playBassNote,
  playChordStrum,
  playHiHat,
  playKick,
  playSnare,
} from "@/lib/jamData";
import {
  BAND_FOR,
  type BandSheet,
  type Energy,
  type Sound,
  bassFor,
  drumsFor,
  fillFor,
  isElectric,
  isGuitar,
  keysFor,
  strumFor,
} from "./score";

export interface BandConfig {
  keyIndex: number;
  style: JamStyle;
  bpm: number;
  enableDrums: boolean;
  enableBass: boolean;
  enableChords: boolean;
  sound: Sound;
}

interface Voice {
  load: Promise<unknown>;
  start: (event: Exclude<NoteEvent, string | number>) => unknown;
  stop: () => void;
}

export const meterOf = (style: JamStyle) => METERS[style.meter ?? "4/4"];
/** Duur van een achtste: in 6/8 gaan er drie in een tel. */
export const eighthOf = (style: JamStyle, bpm: number) => 60 / bpm / meterOf(style).perBeat;
export const swings = (style: JamStyle) =>
  meterOf(style).steps === 8 && (style.groove === "blues" || style.groove === "jazz");
export const bandOf = (style: JamStyle): BandSheet => style.band ?? BAND_FOR[style.groove];

const near = (value: number, spread: number) => value + (Math.random() - 0.5) * spread;
const vel = (v: number, spread = 8) => Math.max(12, Math.min(127, Math.round(near(v, spread))));

/** Gitaargrepen in halve tonen boven de lage grondtoon, van dikke naar dunne snaar. */
const GRIPS: Record<ChordQuality, number[]> = {
  maj: [0, 7, 12, 16, 19, 24],
  min: [0, 7, 12, 15, 19, 24],
  "7": [0, 7, 10, 16, 19, 24],
  maj7: [0, 7, 11, 16, 19],
  m7: [0, 7, 10, 15, 19, 24],
  "5": [0, 7, 12, 19],
  sus2: [0, 7, 12, 14, 19],
  sus4: [0, 7, 12, 17, 19, 24],
  dim: [0, 6, 12, 15],
};
const THIRD: Record<ChordQuality, number> = {
  maj: 4,
  min: 3,
  "7": 4,
  maj7: 4,
  m7: 3,
  "5": 7,
  sus2: 2,
  sus4: 5,
  dim: 3,
};

const VCSL = {
  snare: "Membranophones/Struck Membranophones/Snare Drum, Modern 1",
  hat: "Idiophones/Struck Idiophones/Hi-Hat Cymbal",
  ride: "Idiophones/Struck Idiophones/Suspended Cymbal 1",
  tomHigh: "Membranophones/Struck Membranophones/Tom 1",
  tomLow: "Membranophones/Struck Membranophones/Tom 2",
};

/** Een buizenversterker met kast: hoe harder je aanslaat, hoe vuiler. */
function createAmp(ctx: BaseAudioContext, out: AudioNode, pan: number) {
  const filter = (type: BiquadFilterType, frequency: number, gain = 0, Q = 0.7) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.gain.value = gain;
    f.Q.value = Q;
    return f;
  };
  const input = filter("highpass", 120);
  const pre = ctx.createGain();
  const tube = ctx.createWaveShaper();
  tube.oversample = "4x";
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 2048 - 1) * 4;
    // Een beetje scheef, zoals een buis: dat geeft ook de warme even boventonen
    curve[i] = Math.tanh(x + 0.25) - Math.tanh(0.25);
  }
  tube.curve = curve;
  const cab = [
    filter("highpass", 85),
    filter("peaking", 420, -3, 0.9),
    filter("peaking", 1900, 2.5, 0.8),
    filter("lowpass", 4300, 0, 0.9),
    filter("lowpass", 4600, 0, 0.6),
  ];
  const level = ctx.createGain();
  const panner = ctx.createStereoPanner();
  panner.pan.value = pan;
  [input, pre, tube, ...cab, level, panner, out].reduce((a, b) => (a.connect(b), b));
  return {
    input,
    set(sound: Sound) {
      const [drive, volume] =
        sound === "driven" ? AMP.driven : sound === "crunch" ? AMP.crunch : AMP.clean;
      pre.gain.value = drive;
      level.gain.value = volume;
    },
  };
}
/** De tonen die de gitaren gebruiken */
const NECK: [number, number] = [40, 70];
/** Vervorming en volume daarna, zodat alle drie even luid zijn. */
const AMP = { driven: [9, 0.125], crunch: [2.6, 0.14], clean: [0.35, 0.45] };

/** De meespelers: laden, en per achtste zeggen wat iedereen doet. */
export class Band {
  private voices = new Map<string, Voice>();
  private ready = new Set<string>();
  private amps: ReturnType<typeof createAmp>[];
  private storage: Storage | undefined;
  private ampSound: Sound | null = null;

  constructor(
    private ctx: BaseAudioContext,
    private out: AudioNode
  ) {
    this.amps = [-0.7, 0.7].map((pan) => createAmp(ctx, out, pan));
    // Zo hoeft je gsm de geluiden maar één keer te downloaden
    this.storage = typeof caches === "undefined" ? undefined : CacheStorage();
  }

  private async bring(name: string, make: () => Voice) {
    if (this.ready.has(name)) return;
    try {
      const voice = this.voices.get(name) ?? make();
      this.voices.set(name, voice);
      await voice.load;
      this.ready.add(name);
    } catch (err) {
      this.voices.delete(name);
      console.warn(`${name} did not load, using a simple sound:`, err);
    }
  }

  private get(name: string) {
    return this.ready.has(name) ? this.voices.get(name) : undefined;
  }

  async load(sounds: Sound[]) {
    const { ctx, out: destination, storage } = this;
    const c = ctx as AudioContext;
    const font = (instrument: string, kit: string, volume: number, range: [number, number], to = destination, pan = 0) => () =>
      Soundfont(c, {
        instrument,
        kit,
        volume,
        pan,
        destination: to,
        storage,
        // Uitgepakt is elke noot zo'n megabyte; een gsm heeft geen plaats voor alle 88
        notesToLoad: { notes: Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i) },
      }) as Voice;
    /** De opnames zijn niet even luid; dit zet ze in verhouding. */
    const bus = (gain: number, pan = 0) => {
      const g = ctx.createGain();
      const p = ctx.createStereoPanner();
      g.gain.value = gain;
      p.pan.value = pan;
      g.connect(p).connect(destination);
      return g;
    };
    const drum = (instrument: string, notes: number[], gain: number, pan = 0) => () =>
      Versilian(c, {
        instrument,
        destination: bus(gain, pan),
        storage,
        // Alleen de slagen die we spelen
        notesToLoad: { notes, velocityRange: [0, 127] },
      } as Parameters<typeof Versilian>[1]) as Voice;

    const jobs = [
      this.bring("kick", () => DrumMachine(c, { instrument: "LM-2", destination: bus(1.4), storage }) as Voice),
      this.bring("crash", () => DrumMachine(c, { instrument: "LM-2", destination: bus(1, -0.3), storage }) as Voice),
      this.bring("snare", drum(VCSL.snare, [61], 0.8)),
      this.bring("rim", drum(VCSL.snare, [64], 1.8)),
      this.bring("hat", drum(VCSL.hat, [42, 43, 44, 46], 0.75, 0.25)),
      this.bring("ride", drum(VCSL.ride, [70], 1, -0.35)),
      this.bring("tomHigh", drum(VCSL.tomHigh, [64], 0.6, 0.2)),
      this.bring("tomLow", drum(VCSL.tomLow, [64], 0.4, -0.25)),
      this.bring("bass", font("electric_bass_finger", "MusyngKite", 96, [28, 51])),
    ];
    for (const sound of new Set(sounds)) {
      if (isElectric(sound)) {
        // Twee verschillende opnames, links en rechts: dat klinkt als twee keer ingespeeld
        jobs.push(this.bring("left", font("electric_guitar_clean", "MusyngKite", 100, NECK, this.amps[0].input)));
        jobs.push(this.bring("right", font("electric_guitar_clean", "FluidR3_GM", 100, NECK, this.amps[1].input)));
      } else if (sound === "acoustic") {
        // De opname is dof: minder buik, meer snaar
        const wood = ctx.createBiquadFilter();
        const shine = ctx.createBiquadFilter();
        wood.type = "lowshelf";
        wood.frequency.value = 260;
        wood.gain.value = -9;
        shine.type = "highshelf";
        shine.frequency.value = 1800;
        shine.gain.value = 11;
        wood.connect(shine).connect(bus(1.5, -0.2));
        jobs.push(this.bring(sound, font("acoustic_guitar_steel", "MusyngKite", 100, NECK, wood)));
      } else if (sound === "organ") {
        jobs.push(this.bring(sound, font("drawbar_organ", "MusyngKite", 74, [57, 68], bus(2.6, 0.2))));
      } else {
        const instrument = sound === "cp80" ? "CP80" : "WurlitzerEP200";
        jobs.push(
          this.bring(sound, () => ElectricPiano(c, { instrument, volume: 90, destination: bus(0.5), storage }) as Voice)
        );
      }
    }
    await Promise.all(jobs);
  }

  stop() {
    this.voices.forEach((v) => v.stop());
  }

  /** Speelt één achtste. `step` telt door over alle maten en rondes heen. */
  play(cfg: BandConfig, step: number, time: number) {
    const { style, keyIndex } = cfg;
    const { steps } = meterOf(style);
    const meter = style.meter ?? "4/4";
    const total = style.bars.length;
    const pass = Math.floor(step / steps);
    const at = pass % total;
    const inBar = step % steps;
    const bar = style.bars[at];
    const next = style.bars[(at + 1) % total];
    const chord = chordAt(bar, inBar, steps);
    const change = inBar > 0 && chord !== chordAt(bar, inBar - 1, steps);
    let left = 1;
    while (inBar + left < steps && chordAt(bar, inBar + left, steps) === chord) left++;

    const sixteenth = eighthOf(style, cfg.bpm) / 2;
    const energy: Energy = bar.energy ?? 2;
    const power = energy === 3 ? 1 : energy === 2 ? 0.92 : 0.78;
    const inPart = bar.inPart ?? at;
    const closing = bar.closing ?? at === total - 1;
    const pc = (offset: number) => (keyIndex + offset) % 12;
    const root = pc(chord.degreeOffset);
    const swing = swings(style);

    /** Zestienden vanaf `i` tot de volgende aanslag, maar nooit voorbij dit akkoord. */
    const ring = (row: string, i: number) => {
      let n = 1;
      while (i + n < row.length && row[i + n] === ".") n++;
      return Math.min(n, inBar * 2 + left * 2 - i);
    };

    for (let half = 0; half < 2; half++) {
      const i = inBar * 2 + half;
      const t = time + half * sixteenth;
      if (cfg.enableDrums) {
        const size = closing ? "big" : energy > 1 && inPart % 8 === 7 ? "small" : null;
        this.drum(cfg, i, t, energy, power, inPart, size, pass);
      }

      if (cfg.enableBass) {
        const row = bassFor(style.groove, meter, energy);
        const hit = change && half === 0 ? "R" : row[i];
        if (hit !== "." && hit) {
          const low = (n: number) => (n >= 4 ? 24 + n : 36 + n);
          const own = low(pc(chord.bassOffset ?? chord.degreeOffset));
          const goal = low(pc(next.bassOffset ?? next.degreeOffset));
          // Nog een akkoord in deze maat? Dan is de volgende maat niet het doel
          const lead = inBar + left < steps || goal === own ? own : goal > own ? goal - 1 : goal + 1;
          const fifth = chord.quality === "dim" ? 6 : 7;
          const notes: Record<string, number> = {
            "3": own + THIRD[chord.quality],
            "5": own + fifth,
            "7": own + (chord.quality === "maj7" ? 11 : 10),
            "8": own + 12,
            a: lead,
          };
          const loud = (hit === "R" ? 108 : hit === "r" ? 90 : 95) * power;
          const long = ring(row, i) * sixteenth * 0.94;
          const midi = notes[hit] ?? own;
          const voice = this.get("bass");
          if (voice) voice.start({ note: midi, time: near(t, 0.006), duration: long, velocity: vel(loud) });
          else playBassNote(this.ctx as AudioContext, midi, t, long, loud / 360);
        }
      }

      if (cfg.enableChords) {
        const sheet = bandOf(style);
        const parts: [Sound, boolean][] = [[cfg.sound, true]];
        if (sheet.second && sheet.second !== cfg.sound && energy > 1) {
          if (!(isElectric(sheet.second) && isElectric(cfg.sound))) parts.push([sheet.second, false]);
        }
        for (const [sound, main] of parts) {
          const row = isGuitar(sound)
            ? strumFor(main || sheet.strum !== "shuffle" ? sheet.strum : "ring", meter, bar.solo ? 2 : energy)
            : sound === "organ"
              ? keysFor("ballad", meter, 1)
              : keysFor(style.groove, meter, bar.solo ? 1 : energy);
          let hit = row[i];
          if (change && half === 0 && !/[Dd05]/.test(hit)) hit = "D";
          if (!hit || hit === "." || hit === "/") continue;
          const long = ring(row, i) * sixteenth;
          const loud = power * (main ? 1 : 0.72);
          if (isGuitar(sound)) this.strum(sound, hit, root, chord.quality, t, long, loud, energy, !!bar.solo, swing);
          else this.keys(sound, hit, root, chord.quality, t, long, loud);
        }
      }
    }
  }

  private drum(
    cfg: BandConfig,
    i: number,
    t: number,
    energy: Energy,
    power: number,
    inPart: number,
    size: "big" | "small" | null,
    pass: number
  ) {
    const { style } = cfg;
    const meter = style.meter ?? "4/4";
    const bar = drumsFor(style.groove, meter, energy);
    const c = this.ctx as AudioContext;
    const hit = (name: string, note: number | string, v: number, spare?: () => void) => {
      const voice = this.get(name);
      if (voice) voice.start({ note, time: near(t, 0.005), velocity: vel(127 * ((v * power) / 127) ** 0.7, 7) });
      else spare?.();
    };
    const loud = (ch: string) => (ch === "X" ? 116 : ch === "x" ? 92 : ch === "o" ? 46 : 0);

    const fill = size && energy > 1 ? fillFor(meter, size, swings(style), pass) : "";
    const from = bar.kick.length - fill.length;
    if (fill && i >= from) {
      const ch = fill[i - from];
      // Naar het einde toe harder, en de voet houdt de tel vast
      const v = 84 + (30 * (i - from)) / fill.length;
      if (ch === "s") hit("snare", 61, v, () => playSnare(c, t, 0.26));
      if (ch === "h") hit("tomHigh", 64, v + 6, () => playSnare(c, t, 0.2));
      if (ch === "l") hit("tomLow", 64, v + 6, () => playKick(c, t, 0.3));
      if ((i - from) % 4 === 0) {
        hit("kick", "kick", 88, () => playKick(c, t, 0.36));
        hit("hat", 44, 60);
      }
      return;
    }

    const crash = i === 0 && energy > 1 && (inPart === 0 || (energy === 3 && inPart % 8 === 0));
    if (crash) hit("crash", "crash", 112, () => playHiHat(c, t, 0.14));

    const top = loud(bar.hat[i]);
    if (top && !crash) {
      const open = bar.top === "closed" && inPart % 4 === 3 && i === bar.hat.length - 2 && energy > 1;
      if (bar.top === "ride") hit("ride", 70, top, () => playHiHat(c, t, top / 1100));
      else hit("hat", open ? 46 : bar.top === "loose" ? 43 : 42, bar.top === "loose" ? top * 0.72 : top, () => playHiHat(c, t, top / 1100));
    }
    const kick = loud(bar.kick[i]);
    if (kick) hit("kick", "kick", kick, () => playKick(c, t, kick / 240));
    const snare = bar.snare[i];
    if (snare === "t") hit("rim", 64, 100, () => playSnare(c, t, 0.12));
    else if (loud(snare)) hit("snare", 61, loud(snare), () => playSnare(c, t, loud(snare) / 350));
  }

  private strum(
    sound: Sound,
    hit: string,
    root: number,
    quality: ChordQuality,
    t: number,
    long: number,
    loud: number,
    energy: Energy,
    solo: boolean,
    swing: boolean
  ) {
    // De grondtoon op de lage E- of A-snaar
    const low = 40 + ((root + 8) % 12);
    const grip = GRIPS[quality].map((n) => low + n).filter((n) => n <= 70);
    const power = [low, low + (quality === "dim" ? 6 : 7), low + 12];
    const dirty = sound === "driven" || sound === "crunch";

    const pluck = (voice: Voice | undefined, notes: number[], v: number, lag: number) => {
      const up = hit === "u";
      const strings = hit === "x" ? notes.slice(1, 4) : up ? notes.slice(-3).reverse() : notes;
      const muted = hit === "m";
      const spread = muted || hit === "x" ? 0.003 : up ? 0.007 : energy === 1 ? 0.016 : 0.009;
      strings.forEach((note, n) =>
        voice?.start({
          note,
          time: near(t + lag + n * spread, 0.004),
          duration: hit === "x" ? 0.03 : muted ? Math.min(long, 0.13) : Math.max(0.05, long - 0.015),
          velocity: vel(v - (up ? 0 : n * 2), 9),
          ampRelease: muted || hit === "x" ? 0.03 : 0.07,
          ...((muted || hit === "x") && { lpfCutoffHz: muted ? 1100 : 2600 }),
        })
      );
    };
    const strength =
      loud * (hit === "D" ? 108 : hit === "u" ? 78 : hit === "x" ? 52 : hit === "m" ? 98 : 92);

    const names = isElectric(sound) ? ["left", "right"] : [sound];
    if (!names.some((n) => this.get(n))) {
      if (hit !== "x") playChordStrum(this.ctx as AudioContext, low + 12, quality, t, long, 0.1);
      return;
    }
    if (isElectric(sound) && this.ampSound !== sound) {
      this.amps.forEach((a) => a.set(sound));
      this.ampSound = sound;
    }

    names.forEach((name, n) => {
      // In een rustig stuk en onder jouw solo speelt er maar één gitaar
      if (n === 1 && (solo || energy === 1)) return;
      const lag = n === 1 ? 0.008 + Math.random() * 0.012 : 0;
      const voice = this.get(name);
      if (/[56]/.test(hit)) {
        // De bluesshuffle: kwint, sext, kwint, sext
        return pluck(voice, [low, low + (hit === "6" ? 9 : 7)], loud * (swing ? 100 : 94), lag);
      }
      if (/\d/.test(hit)) {
        const note = grip[Number(hit) % grip.length];
        voice?.start({
          note,
          time: near(t + lag, 0.006),
          // Getokkelde snaren blijven door elkaar klinken
          duration: Math.max(long, 0.5),
          velocity: vel(loud * (hit === "0" ? 100 : 86)),
          ampRelease: 0.25,
        });
        return;
      }
      // Vol vervormd wordt een hele greep brij: links powerchords, rechts met de terts erbij
      const notes =
        hit === "m" || (sound === "driven" && n === 0) ? power : dirty ? grip.slice(0, 4) : grip;
      pluck(voice, notes, strength, lag);
    });
  }

  private keys(
    sound: Sound,
    hit: string,
    root: number,
    quality: ChordQuality,
    t: number,
    long: number,
    loud: number
  ) {
    const voice = this.get(sound);
    // Altijd de ligging rond de centrale c: de hand blijft liggen in plaats van mee te springen
    const hand = CHORD_INTERVALS[quality].map((n) => 57 + ((root + n + 3) % 12)).sort((a, b) => a - b);
    const notes = sound === "organ" ? hand : [45 + ((root + 3) % 12), ...hand];
    if (!voice) return playChordStrum(this.ctx as AudioContext, 48 + root, quality, t, long, 0.08);
    notes.forEach((note, n) =>
      voice.start({
        note,
        time: near(t + n * 0.006, 0.006),
        duration: long,
        velocity: vel(loud * (hit === "D" ? 86 : 72) - (n === 0 ? 4 : 0)),
      })
    );
  }
}
