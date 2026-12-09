/**
 * Exact Fender Mustang LT25 firmware catalog (Amp models, Amp controls, and Effect slots + parameters).
 * Used as the single source of truth for the AI prompt, JSON schema enums, and offline fallback.
 */

export const LT25_AMP_MODELS = [
  "Super Clean",
  "Champ",
  "Deluxe Dirt",
  "50s Twin",
  "Bassman",
  "Princeton",
  "Deluxe Clean",
  "Twin Clean",
  "Excelsior",
  "Small Tone",
  "70s UK Clean",
  "60s UK Clean",
  "70s Rock",
  "Eighties Rock",
  "Doom Metal",
  "Burn",
  "Nineties Rock",
  "Alt Metal",
  "Metal 2000",
  "Super Heavy",
] as const;

export const LT25_AMP_CONTROLS = [
  "Gain",
  "Volume",
  "Treble",
  "Middle",
  "Bass",
] as const;

export interface LT25EffectDef {
  name: string;
  params: string[];
}

export const LT25_STOMP_EFFECTS: LT25EffectDef[] = [
  { name: "None", params: [] },
  { name: "Overdrive", params: ["Level", "Gain", "Low", "Mid", "High"] },
  { name: "Blues Drive", params: ["Level", "Gain", "Tone", "Blend"] },
  { name: "Myth Driven", params: ["Level", "Gain", "Treble"] },
  { name: "Rock Dirt", params: ["Level", "Distort", "Filter"] },
  { name: "Fuzz", params: ["Level", "Gain", "Vari"] },
  { name: "Big Fuzz", params: ["Level", "Tone", "Sustain"] },
  { name: "OctoBot", params: ["Direct", "Down", "Sizzle"] },
  { name: "Compressor", params: ["Type"] },
  { name: "Sustain", params: ["Sense", "Level"] },
  { name: "Metal Gate", params: ["Thresh"] },
  { name: "5 Band EQ", params: ["Low", "Low Mid", "Mid", "Mid High", "High"] },
];

export const LT25_MOD_EFFECTS: LT25EffectDef[] = [
  { name: "None", params: [] },
  { name: "Chorus", params: ["Level", "Speed", "Depth"] },
  { name: "Flanger", params: ["Level", "Speed", "Depth", "Feedback"] },
  { name: "Vibratone", params: ["Level", "Speed", "Depth", "Feedback", "Phase"] },
  { name: "Tremolo", params: ["Level", "Speed"] },
  { name: "Phaser", params: ["Level", "Speed", "Depth"] },
  { name: "Step Filter", params: ["Level", "Speed", "Resonate", "Low Freq", "Hi Freq"] },
  { name: "Touch Wah", params: ["Level", "Thresh", "Mode", "Filter", "Peak"] },
];

export const LT25_DELAY_EFFECTS: LT25EffectDef[] = [
  { name: "None", params: [] },
  { name: "Delay", params: ["Level", "Time", "Feedback", "Tone"] },
  { name: "Reverse", params: ["Level", "Time", "Feedback"] },
  { name: "Echo", params: ["Level", "Time", "Feedback", "Wow"] },
];

export const LT25_REVERB_EFFECTS: LT25EffectDef[] = [
  { name: "None", params: [] },
  { name: "Large Hall", params: ["Level", "Decay", "Tone"] },
  { name: "Small Room", params: ["Level", "Decay", "Tone"] },
  { name: "Spring 65", params: ["Level", "Decay", "Tone"] },
  { name: "Plate", params: ["Level", "Decay", "Tone"] },
  { name: "Arena", params: ["Level", "Decay", "Tone"] },
];

export const LT25_STOMP_NAMES = LT25_STOMP_EFFECTS.map((e) => e.name);
export const LT25_MOD_NAMES = LT25_MOD_EFFECTS.map((e) => e.name);
export const LT25_DELAY_NAMES = LT25_DELAY_EFFECTS.map((e) => e.name);
export const LT25_REVERB_NAMES = LT25_REVERB_EFFECTS.map((e) => e.name);

function formatSlotReference(title: string, list: LT25EffectDef[]): string {
  const lines = list.map((item) =>
    item.params.length > 0
      ? `  - ${item.name} (params: ${item.params.join(", ")})`
      : `  - ${item.name}`
  );
  return `${title}:\n${lines.join("\n")}`;
}

export function buildLT25CatalogPrompt(): string {
  return [
    `EXACT Fender Mustang LT25 Amp Models (you MUST pick one exact name from this list):\n${LT25_AMP_MODELS.join(", ")}`,
    "",
    `EXACT Amp Controls (scale 1.0 - 10.0): ${LT25_AMP_CONTROLS.join(", ")}`,
    "",
    "EXACT Effect Slots and their exact parameter names (you MUST pick an exact effect name from each slot and ONLY reference its exact parameter names in 'settings', or '-' when 'None'):",
    formatSlotReference("1. Stomp", LT25_STOMP_EFFECTS),
    formatSlotReference("2. Mod", LT25_MOD_EFFECTS),
    formatSlotReference("3. Delay", LT25_DELAY_EFFECTS),
    formatSlotReference("4. Reverb", LT25_REVERB_EFFECTS),
  ].join("\n");
}
