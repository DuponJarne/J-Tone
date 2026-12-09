import { NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { isRequestAuthenticated } from "@/lib/auth";
import {
  LT25_AMP_MODELS,
  LT25_DELAY_NAMES,
  LT25_MOD_NAMES,
  LT25_REVERB_NAMES,
  LT25_STOMP_NAMES,
  buildLT25CatalogPrompt,
} from "@/lib/lt25Catalog";
import { generateMockTone } from "@/lib/mockTone";
import {
  PICKUP_AUTO,
  PICKUP_LABELS,
  ToneRequest,
  ToneSettings,
  ToneSource,
  clampKnob,
  parsePickupChoice,
} from "@/types/tone";

function getActiveProvider(): { provider: ToneSource; label: string } {
  const forced = (process.env.LLM_PROVIDER || "auto").trim().toLowerCase();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY?.trim());
  const geminiModel = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const openAiModel = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  if (forced === "mock") {
    return { provider: "mock", label: "Offline Demo Mode" };
  }
  if (forced === "gemini") {
    return hasGemini
      ? { provider: "gemini", label: `Gemini API (${geminiModel})` }
      : { provider: "mock", label: "Offline Demo Mode (GEMINI_API_KEY missing)" };
  }
  if (forced === "openai") {
    return hasOpenAi
      ? { provider: "openai", label: `OpenAI API (${openAiModel})` }
      : { provider: "mock", label: "Offline Demo Mode (OPENAI_API_KEY missing)" };
  }

  if (hasGemini) return { provider: "gemini", label: `Gemini API (${geminiModel})` };
  if (hasOpenAi) return { provider: "openai", label: `OpenAI API (${openAiModel})` };
  return { provider: "mock", label: "Offline Demo Mode (no API key in .env.local)" };
}

function buildSystemPrompt(): string {
  return [
    "You are an experienced guitar tech and tone specialist for the Fender Mustang LT25 amplifier and the Squier Stratocaster.",
    "Your job is to generate concrete, immediately playable settings for the Fender Mustang LT25 and Stratocaster for any given artist and song.",
    "",
    buildLT25CatalogPrompt(),
    "",
    "Key acoustic and technical rules:",
    "1. STRICT NAMING: Never invent amp models, effect names, or parameter names. Only use the exact amp models, effect names, and parameter names listed above.",
    "2. In each effect's 'settings' string, give concrete values using ONLY that effect's exact parameter names (for example: 'Level 3.5, Decay 4.0, Tone 5.5' for Spring 65, or 'Thresh 5.5' for Metal Gate). Use '-' when the effect is 'None'.",
    "3. The Mustang LT25 has an 8-inch speaker that can sound shrill or boxy at high Treble. Tame harsh highs smartly using Amp Treble, Middle, and the Strat's Tone knobs.",
    "4. Squier Stratocaster single-coils (SSS) have lower output than humbuckers: compensate on rock/metal songs with enough Gain or a Stomp (Overdrive, Blues Drive, Myth Driven, Rock Dirt, Fuzz, Big Fuzz), and use 'Metal Gate' (or hum-cancelling Positions 2/4) on high-gain settings.",
    "5. If the user forces a specific pickup position (1 to 5), you MUST keep that exact position in strat_setup.pickup_position and compensate Treble, Middle, Bass, Gain, and guitar knobs accordingly.",
    "6. If the user selects 'Auto', choose the most authentic pickup position (1 to 5) for the song.",
    "7. If HSS (Bridge Humbucker) is checked, Position 1 has a warmer, higher-output humbucker: less Gain compensation needed, less hum, and less aggressive Treble taming.",
    "8. All 5 amp controls (Gain, Volume, Treble, Middle, Bass) must be strictly between 1.0 and 10.0 (rounded to 0.5 or 0.1).",
    "9. Respond completely in clear, natural English.",
    "10. Always return the officially spelled artist name and song title in 'artist' and 'song' (fixing any user typos).",
  ].join("\n");
}

function buildUserPrompt(
  artist: string,
  song: string,
  pickupChoice: string,
  isHss: boolean,
  feedback?: string,
  previousSettings?: ToneSettings
): string {
  const forcedPos = parsePickupChoice(pickupChoice);
  const guitarType = isHss
    ? "Squier Stratocaster HSS (Bridge humbucker, middle & neck single-coils)"
    : "Squier Stratocaster SSS (3x single-coil pickups, 5-way switch)";

  const pickupInstruction =
    forcedPos === null
      ? "Pickup position: Auto. Choose the most authentic position (1 to 5) for this song."
      : `Pickup position: REQUIRED ${PICKUP_LABELS[forcedPos]} (pickup_position = ${forcedPos}). Compensate Treble, Middle, Bass, Gain, and Strat Tone knobs specifically for this position.`;

  const lines = [
    `Artist: ${artist}`,
    `Song: ${song}`,
    `Guitar: ${guitarType}`,
    pickupInstruction,
  ];

  if (feedback && feedback.trim()) {
    lines.push("");
    lines.push("USER FEEDBACK / ADJUSTMENT REQUEST:");
    lines.push(feedback.trim());
    if (previousSettings) {
      lines.push("");
      lines.push("CURRENT SETTINGS TO REFINE:");
      lines.push(
        JSON.stringify({
          amp_model: previousSettings.amp_model,
          knobs: previousSettings.knobs,
          strat_setup: previousSettings.strat_setup,
          effects: previousSettings.effects,
        })
      );
    }
    lines.push(
      "Adjust the settings directly to address the user's feedback while keeping everything authentic to the song and strictly within the Fender Mustang LT25 catalog."
    );
  }

  lines.push("");
  lines.push("Return ONLY a valid JSON object matching the required schema.");
  return lines.join("\n");
}

function normalizeTone(
  raw: Record<string, unknown>,
  artist: string,
  song: string,
  pickupChoice: string,
  isHss: boolean,
  source: ToneSource
): ToneSettings {
  const forcedPos = parsePickupChoice(pickupChoice);
  const knobsRaw = (raw.knobs as Record<string, unknown>) || {};
  const stratRaw = (raw.strat_setup as Record<string, unknown>) || {};
  const fxRaw = (raw.effects as Record<string, unknown>) || {};

  const rawPos = Number(stratRaw.pickup_position ?? 4);
  const pos = Math.max(1, Math.min(5, Math.round(forcedPos ?? (Number.isNaN(rawPos) ? 4 : rawPos))));

  const readSlot = (slotKey: string) => {
    const slot = (fxRaw[slotKey] as Record<string, unknown>) || {};
    return {
      effect: String(slot.effect || "None"),
      settings: String(slot.settings || "-"),
    };
  };

  return {
    artist: String(raw.artist || artist).trim(),
    song: String(raw.song || song).trim(),
    amp_model: String(raw.amp_model || "Deluxe Clean"),
    knobs: {
      gain: clampKnob(Number(knobsRaw.gain ?? 5.0)),
      volume: clampKnob(Number(knobsRaw.volume ?? 6.0)),
      treble: clampKnob(Number(knobsRaw.treble ?? 5.5)),
      middle: clampKnob(Number(knobsRaw.middle ?? 5.5)),
      bass: clampKnob(Number(knobsRaw.bass ?? 5.5)),
    },
    strat_setup: {
      pickup_position: pos,
      pickup_label: PICKUP_LABELS[pos],
      guitar_knobs: String(
        stratRaw.guitar_knobs || "Volume at 9, Tone 1 at 8, Tone 2 at 7.5."
      ),
    },
    effects: {
      stomp: readSlot("stomp"),
      mod: readSlot("mod"),
      delay: readSlot("delay"),
      reverb: readSlot("reverb"),
    },
    explanation: String(
      raw.explanation || "Optimized for Fender Mustang LT25 and Squier Stratocaster."
    ),
    is_hss: isHss,
    source,
  };
}

async function generateWithGemini(
  artist: string,
  song: string,
  pickupChoice: string,
  isHss: boolean,
  feedback?: string,
  previousSettings?: ToneSettings
): Promise<ToneSettings> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing");

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const ai = new GoogleGenAI({ apiKey });

  const makeSlotSchema = (allowedNames: string[]) => ({
    type: Type.OBJECT,
    properties: {
      effect: { type: Type.STRING, enum: allowedNames },
      settings: { type: Type.STRING },
    },
    required: ["effect", "settings"],
  });

  const response = await ai.models.generateContent({
    model,
    contents: buildUserPrompt(
      artist,
      song,
      pickupChoice,
      isHss,
      feedback,
      previousSettings
    ),
    config: {
      systemInstruction: buildSystemPrompt(),
      temperature: 0.4,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          artist: { type: Type.STRING },
          song: { type: Type.STRING },
          amp_model: { type: Type.STRING, enum: [...LT25_AMP_MODELS] },
          knobs: {
            type: Type.OBJECT,
            properties: {
              gain: { type: Type.NUMBER },
              volume: { type: Type.NUMBER },
              treble: { type: Type.NUMBER },
              middle: { type: Type.NUMBER },
              bass: { type: Type.NUMBER },
            },
            required: ["gain", "volume", "treble", "middle", "bass"],
          },
          strat_setup: {
            type: Type.OBJECT,
            properties: {
              pickup_position: { type: Type.INTEGER },
              pickup_label: { type: Type.STRING },
              guitar_knobs: { type: Type.STRING },
            },
            required: ["pickup_position", "pickup_label", "guitar_knobs"],
          },
          effects: {
            type: Type.OBJECT,
            properties: {
              stomp: makeSlotSchema(LT25_STOMP_NAMES),
              mod: makeSlotSchema(LT25_MOD_NAMES),
              delay: makeSlotSchema(LT25_DELAY_NAMES),
              reverb: makeSlotSchema(LT25_REVERB_NAMES),
            },
            required: ["stomp", "mod", "delay", "reverb"],
          },
          explanation: { type: Type.STRING },
        },
        required: [
          "artist",
          "song",
          "amp_model",
          "knobs",
          "strat_setup",
          "effects",
          "explanation",
        ],
      },
    },
  });

  if (!response.text) {
    throw new Error("Empty response received from Gemini API.");
  }

  const parsed = JSON.parse(response.text) as Record<string, unknown>;
  return normalizeTone(parsed, artist, song, pickupChoice, isHss, "gemini");
}

async function generateWithOpenAI(
  artist: string,
  song: string,
  pickupChoice: string,
  isHss: boolean,
  feedback?: string,
  previousSettings?: ToneSettings
): Promise<ToneSettings> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error("OPENAI_API_KEY is missing");

  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            buildSystemPrompt() +
            '\n\nReturn JSON with these exact fields: {"artist": string, "song": string, "amp_model": string, "knobs": {"gain": number, "volume": number, "treble": number, "middle": number, "bass": number}, "strat_setup": {"pickup_position": 1-5, "pickup_label": string, "guitar_knobs": string}, "effects": {"stomp": {"effect": string, "settings": string}, "mod": {"effect": string, "settings": string}, "delay": {"effect": string, "settings": string}, "reverb": {"effect": string, "settings": string}}, "explanation": string}.',
        },
        {
          role: "user",
          content: buildUserPrompt(
            artist,
            song,
            pickupChoice,
            isHss,
            feedback,
            previousSettings
          ),
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenAI API error (${res.status})`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error("Empty response received from OpenAI API.");

  const parsed = JSON.parse(content) as Record<string, unknown>;
  return normalizeTone(parsed, artist, song, pickupChoice, isHss, "openai");
}

export async function GET() {
  return NextResponse.json(getActiveProvider());
}

export async function POST(request: Request) {
  if (!(await isRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Partial<ToneRequest>;
    const artist = String(body.artist || "").trim();
    const song = String(body.song || "").trim();
    const pickupChoice = String(body.pickupChoice || PICKUP_AUTO);
    const isHss = Boolean(body.isHss);
    const forceMock = Boolean(body.forceMock);
    const feedback = typeof body.feedback === "string" ? body.feedback.trim() : undefined;
    const previousSettings = body.previousSettings;

    if (!artist || !song) {
      return NextResponse.json(
        { error: "Please enter both an artist and a song." },
        { status: 400 }
      );
    }

    const { provider } = getActiveProvider();

    if (forceMock || provider === "mock") {
      return NextResponse.json(generateMockTone(artist, song, pickupChoice, isHss));
    }

    try {
      if (provider === "gemini") {
        const result = await generateWithGemini(
          artist,
          song,
          pickupChoice,
          isHss,
          feedback,
          previousSettings
        );
        return NextResponse.json(result);
      }
      if (provider === "openai") {
        const result = await generateWithOpenAI(
          artist,
          song,
          pickupChoice,
          isHss,
          feedback,
          previousSettings
        );
        return NextResponse.json(result);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      const warning = `Could not connect to ${provider.toUpperCase()} (${message}). Automatically fell back to Offline Demo Mode.`;
      return NextResponse.json(
        generateMockTone(artist, song, pickupChoice, isHss, warning)
      );
    }

    return NextResponse.json(generateMockTone(artist, song, pickupChoice, isHss));
  } catch {
    return NextResponse.json(
      { error: "Invalid request received." },
      { status: 400 }
    );
  }
}
