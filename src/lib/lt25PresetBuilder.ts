/**
 * Converts J-Tone's ToneSettings + AmpKnobs into a valid Fender Mustang LT25
 * preset JSON (firmware v2.1.4 schema) ready for `auditionPreset` or `savePresetAs`.
 *
 * Firmware model IDs, measured defaults, and parameter ranges adapted from
 * `ltamp-js` (MIT License, Copyright (c) 2026 Branimir Kirilov).
 */

import type { AmpKnobs, ToneSettings } from "@/types/tone";

type BlockName = "stomp" | "mod" | "amp" | "delay" | "reverb";
type ParamValue = number | string | boolean;

interface ModelSpec {
  fenderId: string;
  defaults: Record<string, ParamValue>;
}

const BLOCKS: readonly BlockName[] = ["stomp", "mod", "amp", "delay", "reverb"];
const PASSTHRU_ID = "DUBS_Passthru";

/**
 * Exact mapping from J-Tone's `lt25Catalog.ts` amp names (normalized) to
 * Fender Mustang LT25 internal DSP IDs and firmware 2.1.4 defaults.
 */
const AMP_MODELS: Record<string, ModelSpec> = {
  "super clean": {
    fenderId: "DUBS_LinearGain",
    defaults: {
      cabsimType: "none",
      treb: 0.5,
      mid: 0.5,
      volume: -2.06803,
      gateDetectorPosition: "jack",
      gain: 0.5,
      gatePreset: "off",
      bass: 0.5,
    },
  },
  champ: {
    fenderId: "DUBS_Champ57",
    defaults: {
      cabsimType: "57champ",
      treb: 1,
      sag: "match",
      mid: 0.477778,
      volume: -15.295096,
      gateDetectorPosition: "jack",
      bias: 0.5,
      gain: 0.243137,
      gatePreset: "off",
      bass: 0,
    },
  },
  "deluxe dirt": {
    fenderId: "DUBS_Deluxe57",
    defaults: {
      cabsimType: "57dlx",
      treb: 0.844444,
      sag: "match",
      mid: 0.5,
      volume: -9.208964,
      gateDetectorPosition: "jack",
      bias: 0.5,
      gain: 0.722222,
      gatePreset: "off",
      bass: 0.5,
    },
  },
  "50s twin": {
    fenderId: "DUBS_Twin57",
    defaults: {
      cabsimType: "65twn",
      presence: 0.5,
      treb: 0.7,
      sag: "match",
      mid: 0.544444,
      volume: -12.769779,
      gateDetectorPosition: "jack",
      bias: 0.5,
      gain: 0.322222,
      gatePreset: "off",
      bass: 0.62,
    },
  },
  bassman: {
    fenderId: "DUBS_Bassman59",
    defaults: {
      volume: -14.413998,
      gatePreset: "off",
      gateDetectorPosition: "jack",
      cabsimType: "59bman",
      gain: 0.555556,
      treb: 0.377778,
      mid: 0.49,
      bass: 0.62,
      sag: "match",
      bias: 0.5,
      presence: 0.62,
      blend: 0.62,
    },
  },
  princeton: {
    fenderId: "DUBS_Princeton65",
    defaults: {
      volume: -13.167182,
      gatePreset: "off",
      gateDetectorPosition: "jack",
      cabsimType: "65prince",
      gain: 0.233333,
      treb: 1,
      mid: 0.839216,
      bass: 0.337255,
      sag: "match",
      bias: 0.5,
    },
  },
  "deluxe clean": {
    fenderId: "DUBS_Deluxe65",
    defaults: {
      cabsimType: "65dlx",
      treb: 0.560784,
      sag: "match",
      mid: 0.744444,
      volume: -15.752095,
      gateDetectorPosition: "jack",
      bias: 0.5,
      gain: 0.254883,
      gatePreset: "off",
      bass: 0.344444,
    },
  },
  "twin clean": {
    fenderId: "DUBS_Twin65",
    defaults: {
      volume: -11.12674,
      gatePreset: "off",
      gateDetectorPosition: "jack",
      cabsimType: "65twn",
      gain: 0.337255,
      treb: 0.342816,
      mid: 0.5,
      bass: 0.555556,
      sag: "match",
      bias: 0.5,
      bright: true,
    },
  },
  excelsior: {
    fenderId: "DUBS_Excelsior",
    defaults: {
      volume: -16.220806,
      gatePreset: "off",
      gateDetectorPosition: "jack",
      cabsimType: "exlsr",
      gain: 0.233333,
      bright: true,
      sag: "match",
      bias: 0.5,
      treb: 0.222222,
      mid: 0.5,
      bass: 0.922222,
    },
  },
  "small tone": {
    fenderId: "DUBS_Silvertone",
    defaults: {
      volume: -18.225922,
      gatePreset: "off",
      gateDetectorPosition: "jack",
      cabsimType: "57dlx",
      gain: 1,
      treb: 0.67,
      mid: 0.898039,
      bass: 0.662745,
      sag: "match",
      bias: 0.5,
    },
  },
  "70s uk clean": {
    fenderId: "DUBS_DR103",
    defaults: {
      volume: -2.06803,
      gatePreset: "off",
      gateDetectorPosition: "jack",
      cabsimType: "4x12v",
      gain: 0.3,
      treb: 0.721569,
      mid: 0.643137,
      bass: 0.698039,
      sag: "match",
      bias: 0.5,
      master: 1,
      presence: 0.5,
    },
  },
  "60s uk clean": {
    fenderId: "DUBS_Ac30Tb",
    defaults: {
      volume: -0.799366,
      gatePreset: "off",
      gateDetectorPosition: "jack",
      cabsimType: "2x12c",
      gain: 0.322222,
      treb: 0.783447,
      mid: 0.633333,
      bass: 0.7,
      sag: "match",
      bias: 0.5,
      master: 0.376471,
      cut: 0.5,
      bright: true,
    },
  },
  "70s rock": {
    fenderId: "DUBS_Plexi87",
    defaults: {
      cabsimType: "4x12g",
      presence: 0.5,
      treb: 1,
      sag: "match",
      mid: 0.5,
      volume: -6.506824,
      gateDetectorPosition: "jack",
      bias: 0.5,
      gain: 0.766667,
      gatePreset: "low",
      blend: 0.5,
      bass: 0.466667,
    },
  },
  "eighties rock": {
    fenderId: "DUBS_Jcm800",
    defaults: {
      volume: -11.999981,
      gatePreset: "low",
      gateDetectorPosition: "jack",
      cabsimType: "4x12m",
      gain: 0.99,
      treb: 0.67,
      mid: 0.4,
      bass: 0.75,
      sag: "match",
      bias: 0.5,
      master: 0.5,
      presence: 0.5,
    },
  },
  "80s rock": {
    fenderId: "DUBS_Jcm800",
    defaults: {
      volume: -11.999981,
      gatePreset: "low",
      gateDetectorPosition: "jack",
      cabsimType: "4x12m",
      gain: 0.99,
      treb: 0.67,
      mid: 0.4,
      bass: 0.75,
      sag: "match",
      bias: 0.5,
      master: 0.5,
      presence: 0.5,
    },
  },
  "doom metal": {
    fenderId: "DUBS_Or120",
    defaults: {
      volume: -7.07374,
      gatePreset: "off",
      gateDetectorPosition: "jack",
      cabsimType: "4x12m2",
      gain: 0.5,
      treb: 0.588889,
      mid: 0.611111,
      bass: 0.666667,
      sag: "match",
      bias: 0.5,
      master: 0.498039,
    },
  },
  burn: {
    fenderId: "DUBS_SuperSonic",
    defaults: {
      gain2: 0.5,
      cabsimType: "1x12ss",
      treb: 0.722222,
      sag: "match",
      mid: 0.722222,
      volume: -14.849238,
      gateDetectorPosition: "jack",
      bias: 0.5,
      master: 0.360784,
      gain: 0.333333,
      gatePreset: "mid",
      bass: 0.666667,
    },
  },
  "nineties rock": {
    fenderId: "DUBS_Rect2",
    defaults: {
      volume: -12.769779,
      gatePreset: "high",
      gateDetectorPosition: "jack",
      cabsimType: "4x12v2",
      gain: 0.6,
      treb: 0.533333,
      mid: 0.2,
      bass: 0.644444,
      sag: "match",
      bias: 0.5,
      master: 0.380392,
      presence: 0.392157,
    },
  },
  "90s rock": {
    fenderId: "DUBS_Rect2",
    defaults: {
      volume: -12.769779,
      gatePreset: "high",
      gateDetectorPosition: "jack",
      cabsimType: "4x12v2",
      gain: 0.6,
      treb: 0.533333,
      mid: 0.2,
      bass: 0.644444,
      sag: "match",
      bias: 0.5,
      master: 0.380392,
      presence: 0.392157,
    },
  },
  "alt metal": {
    fenderId: "DUBS_MetalRect2",
    defaults: {
      volume: -10.206342,
      gatePreset: "super",
      gateDetectorPosition: "jack",
      cabsimType: "4x12r",
      gain: 0.769145,
      treb: 0.602199,
      mid: 0.135629,
      bass: 0.857598,
      sag: "match",
      bias: 0.5,
      master: 0.380392,
      presence: 0.392157,
    },
  },
  "metal 2000": {
    fenderId: "DUBS_Evh3",
    defaults: {
      volume: -18.763546,
      gatePreset: "high",
      gateDetectorPosition: "jack",
      cabsimType: "4x12g2",
      gain: 0.888889,
      treb: 0.888889,
      mid: 0.333333,
      bass: 0.888889,
      sag: "match",
      bias: 0.5,
      master: 0.5,
      presence: 0.5,
    },
  },
  "super heavy": {
    fenderId: "DUBS_MetalEvh3",
    defaults: {
      cabsimType: "4x12frd",
      presence: 0.5,
      treb: 0.785082,
      sag: "match",
      mid: 0.188889,
      volume: -13.988875,
      gateDetectorPosition: "jack",
      bias: 0.5,
      master: 0.5,
      gain: 0.77273,
      gatePreset: "super",
      bass: 0.078254,
    },
  },
};

const STOMP_MODELS: Record<string, ModelSpec> = {
  overdrive: {
    fenderId: "DUBS_Overdrive",
    defaults: { level: 0.444444, mid: 0.5, high: 0.5, low: 0.5, gain: 0.653935 },
  },
  "blues drive": {
    fenderId: "DUBS_Greenbox",
    defaults: { level: -6, gain: 0.288889, tone: 0.144444, blend: 1 },
  },
  "myth driven": {
    fenderId: "DUBS_MythicDrive",
    defaults: { treble: 0.777778, outputLevel: 0.5, gain: 0.5 },
  },
  "myth drive": {
    fenderId: "DUBS_MythicDrive",
    defaults: { treble: 0.777778, outputLevel: 0.5, gain: 0.5 },
  },
  "rock dirt": {
    fenderId: "DUBS_Blackbox",
    defaults: { level: -30, gain: 0.5, tone: 0.333 },
  },
  fuzz: {
    fenderId: "DUBS_VariFuzz",
    defaults: { level: 0.1, gain: 1, tone: "normal" },
  },
  "big fuzz": {
    fenderId: "DUBS_BigFuzz",
    defaults: { level: -24.711111, gain: 0.311111, tone: 0.566667 },
  },
  octobot: {
    fenderId: "DUBS_Octobot",
    defaults: { level: 0.5, octdown: 1, octup: 1 },
  },
  compressor: {
    fenderId: "DUBS_SimpleCompressor",
    defaults: { type: "medium" },
  },
  sustain: {
    fenderId: "DUBS_Sustain",
    defaults: { outputLevel: 0.577778, sensitivity: 0.5 },
  },
  "metal gate": {
    fenderId: "DUBS_ChromeGate",
    defaults: {
      attenuation: -120,
      hysteresis: 2.5,
      gateDetectorPosition: "jack",
      threshold: -65.555557,
    },
  },
  "5 band eq": {
    fenderId: "DUBS_MustangFiveBandEq1",
    defaults: { low: 0, lowmid: 2.5, mid: 11.000001, highmid: 1.5, high: 0, gain: 0 },
  },
  "5-band eq": {
    fenderId: "DUBS_MustangFiveBandEq1",
    defaults: { low: 0, lowmid: 2.5, mid: 11.000001, highmid: 1.5, high: 0, gain: 0 },
  },
};

const MOD_MODELS: Record<string, ModelSpec> = {
  chorus: {
    fenderId: "DUBS_ChorusTriangle",
    defaults: {
      level: 0.458346,
      rateHz: 0.08,
      tapTimeBPM: 4.8,
      noteDivision: "off",
      depth: 1,
      lrPhase: 0.5,
      avgDelay: 0.22,
    },
  },
  flanger: {
    fenderId: "DUBS_TriangleFlanger",
    defaults: {
      level: 1,
      rate: 0.106745,
      tapTimeBPM: 120,
      noteDivision: "off",
      depth: 0.666667,
      feedback: 0.777778,
      phase: 0.25,
    },
  },
  vibratone: {
    fenderId: "DUBS_Vibratone",
    defaults: {
      rotor: 1.07,
      feedback: 0.68,
      noteDivision: "off",
      level: 0.96,
      tapTimeBPM: 120,
      depth: 0.18,
      phase: 0.52,
    },
  },
  tremolo: {
    fenderId: "DUBS_SineTremolo",
    defaults: {
      duty: 0.5,
      noteDivision: "off",
      dist: 0,
      level: 0.78976,
      shape: 0,
      tapTimeBPM: 120,
      rate: 5.07,
    },
  },
  phaser: {
    fenderId: "DUBS_Phaser",
    defaults: {
      noteDivision: "off",
      feedback: 0.72,
      level: 0.99,
      depth: 0.99,
      shape: "sine",
      tapTimeBPM: 120,
      rate: 0.46695,
    },
  },
  "step filter": {
    fenderId: "DUBS_StepFilter",
    defaults: {
      noteDivision: "off",
      level: 0.733333,
      tapTimeBPM: 120,
      rate: 5.07,
      hiFrq: 0.5,
      reson: 0.5,
      loFrq: 0.5,
    },
  },
  "touch wah": {
    fenderId: "DUBS_EcFilter",
    defaults: {
      level: 0.811111,
      q: 0.5,
      thresh: 0.5,
      mode: "High Up",
      type: "Band Pass",
    },
  },
};

const DELAY_MODELS: Record<string, ModelSpec> = {
  delay: {
    fenderId: "DUBS_MonoDelay",
    defaults: {
      level: 0.288889,
      time: 0.095,
      tapTimeBPM: 631.578857,
      noteDivision: "off",
      feedback: 0.222222,
      brite: 0.5,
      attenuate: 0.5,
    },
  },
  reverse: {
    fenderId: "DUBS_ReverseDelay",
    defaults: {
      level: 0.75,
      time: 0.4,
      tapTimeBPM: 150,
      noteDivision: "off",
      feedback: 0.3,
      attenuate: 1,
      chase: 0.65,
    },
  },
  echo: {
    fenderId: "DUBS_TapeDelayLite",
    defaults: {
      noteDivision: "off",
      wowLevel: 1,
      feedback: 0.044444,
      tapTimeBPM: 120,
      dlyTime: 0.18,
      wetLvl: 0.223,
      stereoSpread: 0,
    },
  },
};

const REVERB_MODELS: Record<string, ModelSpec> = {
  "large hall": {
    fenderId: "DUBS_LargeHallReverb",
    defaults: { level: 0.1675, decay: 0.277778, dwell: 0.5, diffuse: 0.0222, tone: 0.633333 },
  },
  "small room": {
    fenderId: "DUBS_SmallRoomReverb",
    defaults: { level: 0.3118, decay: 0.5, dwell: 0.5, diffuse: 0.5, tone: 0.5 },
  },
  "spring 65": {
    fenderId: "DUBS_Spring65",
    defaults: { wetLvl: 0.5, decay: 0.388889, dwell: 0.28889, diffuse: 1, tone: 1 },
  },
  plate: {
    fenderId: "DUBS_LargePlate",
    defaults: { tone: 0.744444, decay: 0.677778, level: 0.166667, dwell: 0.5, diffuse: 0.5 },
  },
  arena: {
    fenderId: "DUBS_ArenaReverb",
    defaults: { tone: 0.5, decay: 0.5, level: 0.4, dwell: 0.5, diffuse: 0.5 },
  },
};

// ---------- Value Conversion Helpers ----------

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Converts a 1.0–10.0 LT25 knob reading to normalized 0.0–1.0. */
function knob1To10ToUnit(val: number): number {
  return Number(clamp((val - 1) / 9, 0, 1).toFixed(6));
}

/** Converts a 1.0–10.0 LT25 Volume knob to dB in the musical range (-34 dB to 0 dB). */
function ampVolumeToDb(knobVal: number): number {
  const norm = clamp((knobVal - 1) / 9, 0, 1);
  // Slight logarithmic taper so 5.5 lands around -11 dB (matching factory presets)
  const db = -34 * Math.pow(1 - norm, 1.45);
  return Number(clamp(db, -60, 0).toFixed(6));
}

/** Maps a 1–10 dial reading linearly into [min, max]. */
function knob1To10ToRange(val: number, min: number, max: number): number {
  const norm = clamp((val - 1) / 9, 0, 1);
  return Number((min + norm * (max - min)).toFixed(6));
}

/** Maps a 1–10 dial reading logarithmically into [min, max] (used for mod Hz). */
function knob1To10ToLogRange(val: number, min: number, max: number): number {
  const norm = clamp((val - 1) / 9, 0, 1);
  return Number((min * Math.pow(max / min, norm)).toFixed(6));
}

/** Extracts a named numeric parameter from a settings string like "Level 5.5, Time 380ms". */
function parseNumericParam(
  text: string,
  aliases: string[]
): { value: number; unit: string } | null {
  for (const alias of aliases) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(
      `(?:^|[,;/\\n\\s])${escaped}\\s*[:=]?\\s*([+-]?\\d+(?:\\.\\d+)?)\\s*(ms|s|hz|db|%)?`,
      "i"
    );
    const match = text.match(regex);
    if (match) {
      const value = Number(match[1]);
      if (!Number.isNaN(value)) {
        return { value, unit: (match[2] ?? "").toLowerCase() };
      }
    }
  }
  return null;
}

/** Extracts a string enum choice from settings text. */
function parseChoiceParam(
  text: string,
  choices: readonly string[]
): string | null {
  const lower = text.toLowerCase();
  for (const choice of choices) {
    if (lower.includes(choice.toLowerCase())) return choice;
  }
  return null;
}

function interpretKnobAsUnit(
  parsed: { value: number; unit: string },
  minUnit = 0
): number {
  if (parsed.unit === "%") {
    return Number(clamp(parsed.value / 100, minUnit, 1).toFixed(6));
  }
  if (parsed.value >= 0 && parsed.value <= 1 && parsed.unit === "") {
    return Number(clamp(parsed.value, minUnit, 1).toFixed(6));
  }
  return Number(clamp(knob1To10ToUnit(parsed.value), minUnit, 1).toFixed(6));
}

function interpretDelaySeconds(parsed: { value: number; unit: string }): number {
  let seconds: number;
  if (parsed.unit === "ms") {
    seconds = parsed.value / 1000;
  } else if (parsed.unit === "s") {
    seconds = parsed.value;
  } else if (parsed.value > 10) {
    // Bare number like "Time 350" means 350 ms
    seconds = parsed.value / 1000;
  } else if (parsed.value <= 1) {
    seconds = parsed.value;
  } else {
    // 1–10 dial reading -> 0.03s to 1.0s
    seconds = knob1To10ToRange(parsed.value, 0.03, 1.0);
  }
  return Number(clamp(seconds, 0.03, 1.0).toFixed(6));
}

function interpretRateHz(
  parsed: { value: number; unit: string },
  minHz: number,
  maxHz: number
): number {
  if (parsed.unit === "hz") {
    return Number(clamp(parsed.value, minHz, maxHz).toFixed(6));
  }
  return knob1To10ToLogRange(parsed.value, minHz, maxHz);
}

function interpretDb(
  parsed: { value: number; unit: string },
  minDb: number,
  maxDb: number
): number {
  if (parsed.unit === "db" || parsed.value < 0) {
    return Number(clamp(parsed.value, minDb, maxDb).toFixed(6));
  }
  return knob1To10ToRange(parsed.value, minDb, maxDb);
}

function isEffectOff(name: string): boolean {
  const n = name.trim().toLowerCase();
  return !n || n === "none" || n === "off" || n === "geen" || n === "-";
}

function applyEffectSettings(
  block: Exclude<BlockName, "amp">,
  fenderId: string,
  settingsText: string,
  params: Record<string, ParamValue>
): void {
  const text = settingsText || "";
  const short = fenderId.replace("DUBS_", "");

  const setUnit = (key: string, aliases: string[], minUnit = 0) => {
    const p = parseNumericParam(text, aliases);
    if (p) params[key] = interpretKnobAsUnit(p, minUnit);
  };

  if (block === "stomp") {
    switch (short) {
      case "Overdrive":
        setUnit("level", ["level"]);
        setUnit("gain", ["gain", "drive"]);
        setUnit("low", ["low"]);
        setUnit("mid", ["mid"]);
        setUnit("high", ["high"]);
        break;
      case "Greenbox": {
        const lvl = parseNumericParam(text, ["level"]);
        if (lvl) params.level = interpretDb(lvl, -27, 0);
        setUnit("gain", ["gain", "drive"]);
        setUnit("tone", ["tone"]);
        setUnit("blend", ["blend"]);
        break;
      }
      case "MythicDrive":
        setUnit("outputLevel", ["level"]);
        setUnit("gain", ["gain", "drive"]);
        setUnit("treble", ["treble", "tone"]);
        break;
      case "Blackbox": {
        const lvl = parseNumericParam(text, ["level"]);
        if (lvl) params.level = interpretDb(lvl, -40, -7);
        setUnit("gain", ["distort", "distortion", "gain"]);
        setUnit("tone", ["filter", "tone"]);
        break;
      }
      case "VariFuzz": {
        setUnit("level", ["level"]);
        setUnit("gain", ["gain", "fuzz"]);
        const vari = parseChoiceParam(text, ["tight", "normal", "loose"]);
        if (vari) params.tone = vari;
        break;
      }
      case "BigFuzz": {
        const lvl = parseNumericParam(text, ["level"]);
        if (lvl) params.level = interpretDb(lvl, -40, -8);
        setUnit("tone", ["tone"]);
        setUnit("gain", ["sustain", "gain"]);
        break;
      }
      case "Octobot":
        setUnit("level", ["direct", "level"]);
        setUnit("octdown", ["down", "octdown"]);
        setUnit("octup", ["sizzle", "up", "octup"]);
        break;
      case "SimpleCompressor": {
        const type = parseChoiceParam(text, ["soft", "medium", "hard"]);
        if (type) params.type = type;
        break;
      }
      case "Sustain":
        setUnit("sensitivity", ["sense", "sustain", "sensitivity"]);
        setUnit("outputLevel", ["level"]);
        break;
      case "ChromeGate": {
        const thr = parseNumericParam(text, ["thresh", "threshold"]);
        if (thr) params.threshold = interpretDb(thr, -70, -30);
        break;
      }
      case "MustangFiveBandEq1": {
        const bands: Array<[string, string[]]> = [
          ["low", ["low"]],
          ["lowmid", ["low mid", "lowmid"]],
          ["mid", ["mid"]],
          ["highmid", ["mid high", "high mid", "highmid"]],
          ["high", ["high"]],
        ];
        for (const [key, aliases] of bands) {
          const p = parseNumericParam(text, aliases);
          if (p) {
            // If user/AI gave -12..+12 dB or 1..10 knob
            if (p.unit === "db" || p.value < 0) {
              params[key] = Number(clamp(p.value, -12, 12).toFixed(6));
            } else {
              params[key] = knob1To10ToRange(p.value, -12, 12);
            }
          }
        }
        break;
      }
    }
  } else if (block === "mod") {
    switch (short) {
      case "ChorusTriangle": {
        setUnit("level", ["level"]);
        const spd = parseNumericParam(text, ["speed", "rate"]);
        if (spd) params.rateHz = interpretRateHz(spd, 0.08, 10);
        setUnit("depth", ["depth"]);
        break;
      }
      case "TriangleFlanger": {
        setUnit("level", ["level"]);
        const spd = parseNumericParam(text, ["speed", "rate"]);
        if (spd) params.rate = interpretRateHz(spd, 0.08, 10);
        setUnit("depth", ["depth"]);
        setUnit("feedback", ["feedback"]);
        break;
      }
      case "Vibratone": {
        setUnit("level", ["level"]);
        const spd = parseNumericParam(text, ["speed", "rotor", "rate"]);
        if (spd) params.rotor = interpretRateHz(spd, 0.67, 5.67);
        setUnit("depth", ["depth"]);
        setUnit("feedback", ["feedback"]);
        setUnit("phase", ["phase"]);
        break;
      }
      case "SineTremolo": {
        setUnit("level", ["level"]);
        const spd = parseNumericParam(text, ["speed", "rate"]);
        if (spd) params.rate = interpretRateHz(spd, 1.3, 10);
        break;
      }
      case "Phaser": {
        setUnit("level", ["level"]);
        const spd = parseNumericParam(text, ["speed", "rate"]);
        if (spd) params.rate = interpretRateHz(spd, 0.08, 10);
        setUnit("depth", ["depth"]);
        break;
      }
      case "StepFilter": {
        setUnit("level", ["level"]);
        const spd = parseNumericParam(text, ["speed", "rate"]);
        if (spd) params.rate = interpretRateHz(spd, 0.08, 10);
        setUnit("reson", ["resonate", "resonance"]);
        setUnit("loFrq", ["low freq", "low"]);
        setUnit("hiFrq", ["hi freq", "high freq", "high"]);
        break;
      }
      case "EcFilter": {
        setUnit("level", ["level"]);
        setUnit("thresh", ["thresh", "threshold"]);
        setUnit("q", ["peak", "q"]);
        const mode = parseChoiceParam(text, [
          "High Up",
          "High Down",
          "Low Up",
          "Low Down",
        ]);
        if (mode) params.mode = mode;
        const filter = parseChoiceParam(text, [
          "Band Pass",
          "Low Pass",
          "High Pass",
        ]);
        if (filter) params.type = filter;
        break;
      }
    }
  } else if (block === "delay") {
    switch (short) {
      case "MonoDelay": {
        setUnit("level", ["level"], 0.001);
        const t = parseNumericParam(text, ["time"]);
        if (t) params.time = interpretDelaySeconds(t);
        setUnit("feedback", ["feedback"]);
        setUnit("brite", ["tone", "brite"]);
        break;
      }
      case "ReverseDelay": {
        setUnit("level", ["level"], 0.001);
        const t = parseNumericParam(text, ["time"]);
        if (t) params.time = interpretDelaySeconds(t);
        setUnit("feedback", ["feedback"]);
        break;
      }
      case "TapeDelayLite": {
        setUnit("wetLvl", ["level"], 0.001);
        const t = parseNumericParam(text, ["time"]);
        if (t) params.dlyTime = interpretDelaySeconds(t);
        setUnit("feedback", ["feedback"]);
        setUnit("wowLevel", ["wow"]);
        break;
      }
    }
  } else if (block === "reverb") {
    if (short === "Spring65") {
      setUnit("wetLvl", ["level"], 0.001);
    } else {
      setUnit("level", ["level"], 0.001);
    }
    setUnit("decay", ["decay"]);
    setUnit("tone", ["tone"]);
  }

  // Keep tapTimeBPM in sync with rate/time the same way Fender Tone does
  if (typeof params.tapTimeBPM === "number") {
    const rate = [params.rate, params.rateHz, params.rotor].find(
      (v): v is number => typeof v === "number"
    );
    const time = [params.time, params.dlyTime].find(
      (v): v is number => typeof v === "number"
    );
    const bpm = rate !== undefined ? rate * 60 : time ? 60 / time : undefined;
    if (bpm !== undefined && Number.isFinite(bpm)) {
      params.tapTimeBPM = Number(bpm.toFixed(6));
    }
  }
}

/** Formats a preset display name for the LT25's 16-character OLED screen. */
export function formatLt25PresetName(raw: string): string {
  const cleaned = raw
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .toUpperCase()
    .slice(0, 16);
  return (cleaned || "J-TONE PRESET").padEnd(16, " ");
}

function buildChainConnections() {
  const order = ["preset", ...BLOCKS, "preset"];
  const connections = [];
  for (let i = 0; i < order.length - 1; i++) {
    for (const index of [0, 1]) {
      connections.push({
        input: { nodeId: order[i], index },
        output: { nodeId: order[i + 1], index },
      });
    }
  }
  return connections;
}

/**
 * Builds the full Fender Mustang LT25 JSON preset string from J-Tone's
 * generated `ToneSettings` and current `AmpKnobs`.
 */
export function buildLt25PresetJson(
  tone: ToneSettings,
  knobs: AmpKnobs,
  customName?: string
): string {
  const ampKey = tone.amp_model.trim().toLowerCase();
  const ampSpec = AMP_MODELS[ampKey] ?? AMP_MODELS["deluxe clean"];

  const ampParams: Record<string, ParamValue> = {
    ...ampSpec.defaults,
    gain: knob1To10ToUnit(knobs.gain),
    volume: ampVolumeToDb(knobs.volume),
    treb: knob1To10ToUnit(knobs.treble),
    mid: knob1To10ToUnit(knobs.middle),
    bass: knob1To10ToUnit(knobs.bass),
  };

  const buildEffectNode = (
    block: Exclude<BlockName, "amp">,
    effectName: string,
    settingsText: string,
    catalog: Record<string, ModelSpec>
  ) => {
    if (isEffectOff(effectName)) {
      return {
        nodeId: block,
        nodeType: "dspUnit",
        FenderId: PASSTHRU_ID,
        dspUnitParameters: {},
      };
    }

    const spec = catalog[effectName.trim().toLowerCase()];
    if (!spec) {
      return {
        nodeId: block,
        nodeType: "dspUnit",
        FenderId: PASSTHRU_ID,
        dspUnitParameters: {},
      };
    }

    const params: Record<string, ParamValue> = { ...spec.defaults };
    applyEffectSettings(block, spec.fenderId, settingsText, params);
    params.bypass = false;
    params.bypassType =
      block === "delay" || block === "reverb" ? "Pre" : "Post";

    return {
      nodeId: block,
      nodeType: "dspUnit",
      FenderId: spec.fenderId,
      dspUnitParameters: params,
    };
  };

  const nodes = [
    buildEffectNode(
      "stomp",
      tone.effects.stomp.effect,
      tone.effects.stomp.settings,
      STOMP_MODELS
    ),
    buildEffectNode(
      "mod",
      tone.effects.mod.effect,
      tone.effects.mod.settings,
      MOD_MODELS
    ),
    {
      nodeId: "amp",
      nodeType: "dspUnit",
      FenderId: ampSpec.fenderId,
      dspUnitParameters: ampParams,
    },
    buildEffectNode(
      "delay",
      tone.effects.delay.effect,
      tone.effects.delay.settings,
      DELAY_MODELS
    ),
    buildEffectNode(
      "reverb",
      tone.effects.reverb.effect,
      tone.effects.reverb.settings,
      REVERB_MODELS
    ),
  ];

  const defaultName = tone.song || tone.amp_model || "J-TONE";
  const presetId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `jtone-${Date.now()}`;

  const preset = {
    nodeType: "preset",
    nodeId: "preset",
    version: "1.1",
    numInputs: 2,
    numOutputs: 2,
    info: {
      displayName: formatLt25PresetName(customName ?? defaultName),
      preset_id: presetId,
      author: "J-Tone",
      source_id: "",
      timestamp: Math.floor(Date.now() / 1000),
      created_at: 0,
      product_id: "mustang-lt",
      is_factory_default: false,
      bpm: 0,
    },
    audioGraph: {
      nodes,
      connections: buildChainConnections(),
    },
  };

  return JSON.stringify(preset);
}
