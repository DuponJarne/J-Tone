import {
  PICKUP_LABELS,
  ToneSettings,
  clampKnob,
  parsePickupChoice,
} from "@/types/tone";

interface MockBase {
  amp_model: string;
  knobs: { gain: number; volume: number; treble: number; middle: number; bass: number };
  auto_pos: number;
  guitar_knobs: string;
  effects: {
    stomp: [string, string];
    mod: [string, string];
    delay: [string, string];
    reverb: [string, string];
  };
  explanation: string;
}

export function generateMockTone(
  artist: string,
  song: string,
  pickupChoice: string,
  isHss: boolean,
  warning?: string
): ToneSettings {
  const key = `${artist} ${song}`.toLowerCase();
  const forcedPos = parsePickupChoice(pickupChoice);

  let base: MockBase;

  if (key.includes("sultans of swing") || key.includes("dire straits")) {
    base = {
      amp_model: "Twin Clean",
      knobs: { gain: 3.5, volume: 6.5, treble: 6.0, middle: 5.5, bass: 5.0 },
      auto_pos: 2,
      guitar_knobs:
        "Volume at 9, Tone 1 at 8, Tone 2 at 8 for that signature Mark Knopfler 'quack'.",
      effects: {
        stomp: ["Sustain", "Sense 4.5, Level 6.0 to even out fingerpicking"],
        mod: ["None", "-"],
        delay: ["None", "-"],
        reverb: ["Spring 65", "Level 3.0, Decay 3.5, Tone 5.5"],
      },
      explanation:
        "Twin Clean delivers sparkling Fender headroom with crisp attack. Position 2 on your Squier Strat gives you the classic Dire Straits 'quack', while Sustain brings out soft fingerpicked notes without making the 8-inch speaker harsh.",
    };
  } else if (
    key.includes("under the bridge") ||
    key.includes("red hot chili") ||
    key.includes("slow dancing") ||
    key.includes("john mayer") ||
    key.includes("little wing") ||
    key.includes("hendrix")
  ) {
    base = {
      amp_model: "Deluxe Clean",
      knobs: { gain: 4.5, volume: 6.5, treble: 5.5, middle: 6.0, bass: 5.8 },
      auto_pos: 4,
      guitar_knobs:
        "Volume at 8.5, Tone 1 (Neck) at 7.5, Tone 2 at 7.0 for glassy warmth.",
      effects: {
        stomp: ["Compressor", "Type: Smooth / Optical for even chord dynamics"],
        mod: ["Chorus", "Level 2.5, Speed 2.5, Depth 2.0 (very subtle)"],
        delay: ["None", "-"],
        reverb: ["Spring 65", "Level 3.8, Decay 4.2, Tone 5.0"],
      },
      explanation:
        "Deluxe Clean pushed slightly into warmth gives you that dynamic Strat tone: crystal clean with a light touch and subtle grit when you dig in. Position 4 (Middle + Neck) is hum-cancelling and balances chime with warmth.",
    };
  } else if (
    key.includes("enter sandman") ||
    key.includes("metallica") ||
    key.includes("master of puppets") ||
    key.includes("slipknot") ||
    key.includes("iron maiden") ||
    key.includes("metal")
  ) {
    base = {
      amp_model: "Metal 2000",
      knobs: { gain: 8.0, volume: 6.0, treble: 6.2, middle: 4.5, bass: 6.5 },
      auto_pos: 1,
      guitar_knobs:
        "Volume at 10, Tone 2 rolled back to 6.5 to tame sharp single-coil highs.",
      effects: {
        stomp: ["Metal Gate", "Thresh 5.5 (essential to tame single-coil hum)"],
        mod: ["None", "-"],
        delay: ["None", "-"],
        reverb: ["Small Room", "Level 1.8, Decay 2.0, Tone 5.0"],
      },
      explanation:
        "Metal 2000 brings the tight, saturated high-gain that lower-output single-coils need, with scooped Middle for chugging riffs. Metal Gate tames 60Hz single-coil hum while rolling Tone 2 back keeps the LT25's 8-inch speaker punchy.",
    };
  } else if (
    key.includes("smells like teen spirit") ||
    key.includes("nirvana") ||
    key.includes("come as you are") ||
    key.includes("grunge")
  ) {
    base = {
      amp_model: "Nineties Rock",
      knobs: { gain: 7.2, volume: 6.0, treble: 5.8, middle: 6.5, bass: 6.2 },
      auto_pos: 1,
      guitar_knobs: "Volume at 10, Tone 2 at 7.0 for raw grit without harsh spikes.",
      effects: {
        stomp: ["Rock Dirt", "Level 6.0, Distort 5.5, Filter 5.0"],
        mod: ["Chorus", "Level 4.5, Speed 3.5, Depth 5.5 (for clean intro parts)"],
        delay: ["None", "-"],
        reverb: ["Small Room", "Level 2.2, Decay 2.5, Tone 5.0"],
      },
      explanation:
        "Nineties Rock nails that raw, mid-heavy grunge texture with enough saturation for a Strat. Pairing the bridge pickup with Rock Dirt creates that signature wall-of-sound chorus while keeping the 8-inch speaker full.",
    };
  } else if (
    key.includes("comfortably numb") ||
    key.includes("pink floyd") ||
    key.includes("shine on") ||
    key.includes("gilmour")
  ) {
    base = {
      amp_model: "70s UK Clean",
      knobs: { gain: 5.0, volume: 6.5, treble: 5.4, middle: 6.2, bass: 6.0 },
      auto_pos: 5,
      guitar_knobs: "Volume at 9.5, Tone 1 at 7.5 for a singing, rounded lead tone.",
      effects: {
        stomp: ["Big Fuzz", "Level 6.5, Tone 5.0, Sustain 6.5"],
        mod: ["Chorus", "Level 3.5, Speed 2.0, Depth 3.5"],
        delay: ["Echo", "Level 3.5, Time 420ms, Feedback 4.0, Wow 3.0"],
        reverb: ["Large Hall", "Level 4.0, Decay 5.0, Tone 5.0"],
      },
      explanation:
        "A strong 70s UK Clean platform pushed by Big Fuzz gets you close to classic David Gilmour Strat tones. Position 5 (Neck) rounds out the fuzz into a singing lead, while Echo and Large Hall add arena depth.",
    };
  } else if (
    key.includes("back in black") ||
    key.includes("ac/dc") ||
    key.includes("acdc") ||
    key.includes("highway to hell") ||
    key.includes("sweet child")
  ) {
    base = {
      amp_model: "Eighties Rock",
      knobs: { gain: 6.5, volume: 6.5, treble: 5.6, middle: 6.5, bass: 5.8 },
      auto_pos: 1,
      guitar_knobs: "Volume at 10, Tone 2 at 6.5 to thicken up the bridge single-coil.",
      effects: {
        stomp: ["Overdrive", "Level 6.5, Gain 3.5, Low 5.5, Mid 6.0, High 4.5"],
        mod: ["None", "-"],
        delay: ["None", "-"],
        reverb: ["Small Room", "Level 2.0, Decay 2.2, Tone 5.0"],
      },
      explanation:
        "Eighties Rock delivers classic British crunch with assertive mids. Since Squier Strat single-coils have lower output than humbuckers, a light Overdrive pushes the amp right into tight classic-rock crunch.",
    };
  } else {
    base = {
      amp_model: "60s UK Clean",
      knobs: { gain: 4.8, volume: 6.5, treble: 5.5, middle: 5.8, bass: 5.5 },
      auto_pos: 4,
      guitar_knobs:
        "Volume at 9, Tone 1 at 8, Tone 2 at 7.5 for a balanced all-around Strat tone.",
      effects: {
        stomp: ["Blues Drive", "Level 6.0, Gain 4.0, Tone 5.0, Blend 6.0"],
        mod: ["None", "-"],
        delay: ["Delay", "Level 2.5, Time 340ms, Feedback 3.0, Tone 5.0"],
        reverb: ["Spring 65", "Level 3.2, Decay 3.8, Tone 5.0"],
      },
      explanation: `For '${song}' by ${artist}, 60s UK Clean paired with Blues Drive gives a versatile, musical tone that responds well to pick dynamics. Treble is moderated for the LT25's 8-inch speaker so your Strat stays sparkling without getting harsh.`,
    };
  }

  const chosenPos = forcedPos ?? base.auto_pos;
  const knobs = { ...base.knobs };
  let guitarKnobs = base.guitar_knobs;
  let explanation = base.explanation;

  if (forcedPos !== null && forcedPos !== base.auto_pos) {
    if (forcedPos === 1) {
      knobs.treble = clampKnob(knobs.treble - 1.2);
      knobs.bass = clampKnob(knobs.bass + 0.6);
      guitarKnobs =
        "Volume at 9.5, roll Tone 2 back to 6.0 - 6.5 to tame the bright bridge pickup.";
      explanation +=
        " Because you selected Position 1 (Bridge), Treble has been lowered and Bass boosted slightly to keep the bright bridge pickup balanced on the LT25.";
    } else if (forcedPos === 2) {
      knobs.treble = clampKnob(knobs.treble - 0.5);
      knobs.gain = clampKnob(knobs.gain + 0.4);
      guitarKnobs =
        "Volume at 9.5, Tone 1 & Tone 2 at 8.0 for crisp, controlled 'quack'.";
      explanation +=
        " For Position 2 (Bridge + Middle), Gain is nudged up and Treble tamed slightly to keep the signature 'quack' tight.";
    } else if (forcedPos === 3) {
      knobs.treble = clampKnob(knobs.treble - 0.2);
      guitarKnobs = "Volume at 9.5, Tone 2 at 7.5 for a direct, balanced middle tone.";
      explanation +=
        " Position 3 (Middle) gives a direct, balanced voice with a neutral EQ setup.";
    } else if (forcedPos === 4) {
      knobs.treble = clampKnob(knobs.treble + 0.4);
      knobs.bass = clampKnob(knobs.bass - 0.3);
      guitarKnobs = "Volume at 9.5, Tone 1 at 8.5 for maximum glassy chime in Position 4.";
      explanation +=
        " For Position 4 (Middle + Neck), Treble is lifted slightly so the glassy chime cuts clearly through the mix.";
    } else if (forcedPos === 5) {
      knobs.treble = clampKnob(knobs.treble + 1.0);
      knobs.bass = clampKnob(knobs.bass - 0.8);
      guitarKnobs =
        "Volume at 10, Tone 1 at 9.0 - 10 to keep the warm neck pickup crisp and articulate.";
      explanation +=
        " Because you selected Position 5 (Neck), Bass is pulled back and Treble boosted to prevent the low end from getting muddy.";
    }
  }

  if (isHss && (chosenPos === 1 || chosenPos === 2)) {
    knobs.gain = clampKnob(knobs.gain - 0.8);
    knobs.treble = clampKnob(knobs.treble + 0.5);
    knobs.bass = clampKnob(knobs.bass - 0.4);
    guitarKnobs =
      "Volume at 9.5, Tone 2 at 8.0 - 8.5 (your HSS bridge humbucker is naturally warmer and fuller).";
    explanation +=
      " Since you are using an HSS bridge humbucker, Gain is reduced slightly and Treble lifted for crisp definition without hum.";
  }

  return {
    artist: artist.trim(),
    song: song.trim(),
    amp_model: base.amp_model,
    knobs,
    strat_setup: {
      pickup_position: chosenPos,
      pickup_label: PICKUP_LABELS[chosenPos],
      guitar_knobs: guitarKnobs,
    },
    effects: {
      stomp: { effect: base.effects.stomp[0], settings: base.effects.stomp[1] },
      mod: { effect: base.effects.mod[0], settings: base.effects.mod[1] },
      delay: { effect: base.effects.delay[0], settings: base.effects.delay[1] },
      reverb: { effect: base.effects.reverb[0], settings: base.effects.reverb[1] },
    },
    explanation,
    is_hss: isHss,
    source: "mock",
    warning,
  };
}
