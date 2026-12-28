import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { SOUND_IDS, STRUMS } from "@/lib/band/score";
import { GROOVES } from "@/lib/songChart";

const RULES = [
  "You write chord charts for guitarists who want to play along with a simple backing band.",
  "Give the chords of the original studio recording, the way reliable published charts write them.",
  "Rules:",
  "1. If you are not sure you know this exact song, set 'known' to false and leave 'sections' empty. Never invent chords.",
  "2. Write concert pitch chords for a guitar in standard tuning. If the original uses a capo, transpose the shapes. If the guitars are tuned down a half step, write the chords as fingered.",
  "3. 'key' is only the note name (like 'D' or 'Bb'). 'mode' is the real tonal centre: major or minor.",
  "4. 'sections' lists each different section once, in song order (Intro, Verse, Chorus, Bridge, Solo, Outro). Skip a section that is identical to an earlier one.",
  "5. 'bars' has one string per bar with the chord of that bar. Repeat the chord if it lasts several bars. If the chord changes inside a bar, separate the chords with a space, like 'C Bb'. Write one full pass through the section with the real number of bars.",
  "6. Use normal chord names: Dm, C, Bb, F#m7, E7#9, Asus4, D5, G/B. For riff-based songs, use the root or power chord under the riff.",
  "7. 'bpm' is the tempo of the recording. For 6/8, count the dotted quarter note.",
  "8. 'groove' is the closest feel. Use blues and jazz only when the song swings or shuffles.",
  "9. 'energy' of a section is how full the band plays there on the record: 1 quiet or stripped down, 2 normal, 3 full and loud. A loose, loud band can be 3 everywhere; most songs change.",
  "10. 'order' is the whole song from start to end, using the exact section names from 'sections', with every repeat, like Intro, Verse, Chorus, Verse, Chorus, Solo, Chorus. Include solos. If the solo uses the chords of the verse, still give it its own section called Solo.",
  "11. 'band' describes the rhythm part of the recording. 'rhythm' is the main chord instrument: driven (distorted electric guitars), crunch (slightly dirty electric guitar), clean (clean electric guitar), acoustic (acoustic guitar), cp80 (piano), wurlitzer (electric piano) or organ. 'second' is the instrument that supports it, or none.",
  "12. 'strum' is how the rhythm part is played: strum (open strummed chords), chug (palm muted or driving down strokes), ring (chords left ringing), arpeggio (picked notes), stabs (short funky hits), offbeat (reggae or ska) or shuffle (blues boogie).",
].join("\n");

const FIELDS =
  'Return JSON with exactly these fields: {"known": boolean, "artist": string, "song": string, "key": string, "mode": "major"|"minor", "bpm": number, "meter": "4/4"|"3/4"|"6/8", "groove": string, "sections": [{"name": string, "bars": string[], "energy": 1|2|3}], "order": string[], "band": {"rhythm": string, "second": string, "strum": string}}. ' +
  `groove is one of: ${GROOVES.join(", ")}. rhythm and second are one of: ${SOUND_IDS.join(", ")}; second can be none. strum is one of: ${STRUMS.join(", ")}.`;

/** Het lichte model van de tones maakt te veel fouten in akkoorden; dit denkt eerst na. */
const CHORD_MODEL = "gemini-3.5-flash";
const PATIENCE_MS = 40_000;

const env = (name: string) => process.env[name]?.trim() || "";

/** Vraagt het schema op. null = er is geen AI ingesteld. */
export async function askForChart(artist: string, song: string) {
  const forced = env("LLM_PROVIDER").toLowerCase() || "auto";
  const useGemini = env("GEMINI_API_KEY") && (forced === "auto" || forced === "gemini");
  const useOpenAi = env("OPENAI_API_KEY") && (forced === "auto" || forced === "openai");
  const prompt = `Artist: ${artist}\nSong: ${song}`;

  if (useGemini) {
    const ai = new GoogleGenAI({ apiKey: env("GEMINI_API_KEY") });
    const string = { type: Type.STRING };
    const ask = async (model: string, careful: boolean) => {
      const res = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        ...(careful && {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal: AbortSignal.timeout(PATIENCE_MS),
        }),
        systemInstruction: RULES,
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            known: { type: Type.BOOLEAN },
            artist: string,
            song: string,
            key: string,
            mode: { type: Type.STRING, enum: ["major", "minor"] },
            bpm: { type: Type.NUMBER },
            meter: { type: Type.STRING, enum: ["4/4", "3/4", "6/8"] },
            groove: { type: Type.STRING, enum: GROOVES },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: string,
                  bars: { type: Type.ARRAY, items: string },
                  energy: { type: Type.INTEGER },
                },
                required: ["name", "bars", "energy"],
              },
            },
            order: { type: Type.ARRAY, items: string },
            band: {
              type: Type.OBJECT,
              properties: {
                rhythm: { type: Type.STRING, enum: SOUND_IDS },
                second: { type: Type.STRING, enum: [...SOUND_IDS, "none"] },
                strum: { type: Type.STRING, enum: [...STRUMS] },
              },
              required: ["rhythm", "second", "strum"],
            },
          },
          required: ["known", "artist", "song", "key", "mode", "bpm", "meter", "groove", "sections", "order", "band"],
        },
      },
      });
      return JSON.parse(res.text || "{}") as Record<string, unknown>;
    };
    try {
      return await ask(env("GEMINI_CHORDS_MODEL") || CHORD_MODEL, true);
    } catch (err) {
      // Te druk of tegoed op: liever een ruwe versie dan niets
      console.warn("Chord model failed, using the light one:", err);
      return { ...(await ask(env("GEMINI_MODEL") || "gemini-3.5-flash-lite", false)), rough: true };
    }
  }

  if (useOpenAi) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env("OPENAI_API_KEY")}`,
      },
      body: JSON.stringify({
        model: env("OPENAI_MODEL") || "gpt-4o-mini",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `${RULES}\n\n${FIELDS}` },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI API error (${res.status})`);
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return JSON.parse(json.choices?.[0]?.message?.content || "{}") as Record<string, unknown>;
  }

  return null;
}
