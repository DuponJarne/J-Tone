export { LT25_AMP_MODELS } from "@/lib/lt25Catalog";

export const PICKUP_AUTO = "Auto (choose best position for the song)";

export const PICKUP_OPTIONS = [
  PICKUP_AUTO,
  "Position 1: Bridge (bright & cutting)",
  "Position 2: Bridge + Middle ('quack')",
  "Position 3: Middle (balanced)",
  "Position 4: Middle + Neck (glassy & warm)",
  "Position 5: Neck (full & round)",
] as const;

export const PICKUP_LABELS: Record<number, string> = {
  1: "Position 1: Bridge (bright & cutting)",
  2: "Position 2: Bridge + Middle ('quack')",
  3: "Position 3: Middle (balanced)",
  4: "Position 4: Middle + Neck (glassy & warm)",
  5: "Position 5: Neck (full & round)",
};

export interface AmpKnobs {
  gain: number;
  volume: number;
  treble: number;
  middle: number;
  bass: number;
}

export interface StratSetup {
  pickup_position: number; // 1 to 5
  pickup_label: string;
  guitar_knobs: string;
}

export interface EffectSlot {
  effect: string;
  settings: string;
}

export interface EffectsChain {
  stomp: EffectSlot;
  mod: EffectSlot;
  delay: EffectSlot;
  reverb: EffectSlot;
}

export type ToneSource = "gemini" | "openai" | "mock";

export interface ToneSettings {
  artist: string;
  song: string;
  amp_model: string;
  knobs: AmpKnobs;
  strat_setup: StratSetup;
  effects: EffectsChain;
  explanation: string;
  is_hss: boolean;
  source: ToneSource;
  warning?: string;
}

export interface SavedPreset extends ToneSettings {
  id: string;
  saved_at: string;
  notes: string;
}

export interface ToneRequest {
  artist: string;
  song: string;
  pickupChoice: string;
  isHss: boolean;
  forceMock?: boolean;
  feedback?: string;
  previousSettings?: ToneSettings;
}

export function parsePickupChoice(pickupChoice: string): number | null {
  if (pickupChoice === PICKUP_AUTO) return null;
  const match = pickupChoice.match(/(?:Position|Stand)\s+([1-5])/i);
  return match ? Number(match[1]) : null;
}

export function clampKnob(value: number): number {
  if (Number.isNaN(value)) return 5.0;
  return Math.round(Math.max(1.0, Math.min(10.0, value)) * 10) / 10;
}
