import { NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { isRequestAuthenticated } from "@/lib/auth";

export interface JamSessionSummary {
  key: string;
  styleName: string;
  scaleName: string;
  bpm: number;
  durationSec: number;
  totalNotes: number;
  inKeyPct: number;
  chordTonePct: number;
  restPct: number;
  timingAccuracyPct: number;
  avgTimingOffsetMs: number;
  timingTendency: "locked" | "rushing" | "dragging";
  uniqueNotesCount: number;
  rootRepetitionPct: number;
  pitchRangeSemitones: number;
  notesPerBar: number;
  topNotes: { note: string; count: number }[];
  outsideEvents: { note: string; chord: string; bar: number }[];
}

export interface JamTabLick {
  title: string;
  purpose: string;
  tab: string;
}

export interface JamCoachFeedback {
  headline: string;
  score: number;
  strengths: string[];
  improvements: string[];
  pro_tips: string[];
  tab_licks: JamTabLick[];
  next_challenge: string;
  source: "gemini" | "local";
}

function buildFallbackFeedback(summary: JamSessionSummary): JamCoachFeedback {
  const varietyScore = Math.min(100, summary.uniqueNotesCount * 18);
  const spamPenalty = summary.rootRepetitionPct > 55 ? 25 : 0;
  const rawScore = Math.round(
    summary.inKeyPct * 0.3 +
      summary.chordTonePct * 0.2 +
      summary.timingAccuracyPct * 0.3 +
      varietyScore * 0.2 -
      spamPenalty
  );
  const score = Math.max(25, Math.min(96, rawScore));
  const topNote = summary.topNotes[0]?.note ?? summary.key;
  const firstOutside = summary.outsideEvents[0];

  const fallbackTab = [
    "e|--------------------------5-8b10-|",
    "B|--------------------5-8----------|",
    "G|------------5-7/9----------------|",
    "D|------5-7------------------------|",
    "A|--5/7----------------------------|",
    "E|---------------------------------|",
  ].join("\n");

  return {
    headline:
      summary.rootRepetitionPct > 55
        ? `Locked on ${topNote}, now break out into real melodic phrases`
        : summary.timingAccuracyPct >= 75 && summary.inKeyPct >= 80
          ? `Great pocket & phrasing in ${summary.key} ${summary.scaleName}`
          : `Solid take — tighten up timing & melodic movement`,
    score,
    strengths: [
      `Timing pocket: ${summary.timingAccuracyPct}% of your notes landed cleanly on the groove (${summary.timingTendency}).`,
      `You explored ${summary.uniqueNotesCount} distinct notes across a ${summary.pitchRangeSemitones}-semitone range (${summary.inKeyPct}% in-key).`,
    ],
    improvements: [
      summary.rootRepetitionPct > 50
        ? `You played ${topNote} for ${summary.rootRepetitionPct}% of your take. When the chord changes on Bar 5, deliberately move off ${topNote} onto a different chord tone (like the 3rd or 5th) and hold it for 2 beats so the melody follows the band.`
        : firstOutside
          ? `On Bar ${firstOutside.bar} (${firstOutside.chord}), you hit ${firstOutside.note} which clashes with ${firstOutside.chord}. Next time you land on ${firstOutside.note} there, immediately slide 1 fret up or down onto the nearest note of ${firstOutside.chord} (e.g. the root or 5th) so it turns into a cool bluesy approach note instead of sounding off.`
          : `Your solo stayed within ${summary.pitchRangeSemitones} frets. Right as the turnaround hits in the last 2 bars, slide up 2–3 frets on the G or B string to peak on a higher note before landing back on ${summary.key} on Bar 1.`,
      summary.timingAccuracyPct < 70
        ? `Your timing averaged ${summary.avgTimingOffsetMs}ms off the beat (${summary.timingTendency}). Focus on locking your very first note of each lick right onto the snare hit on Beat 2 or Beat 4.`
        : summary.restPct < 18
          ? "You played almost nonstop — try playing a 3–4 note lick on Beats 1–2, then leaving Beats 3–4 completely silent so the backing track breathes before your answer phrase."
          : "Try starting a lick right after Beat 1 (on the 'and' of 1) and ending it cleanly on Beat 3 of the next bar for a more vocal blues/rock pocket.",
    ],
    pro_tips: [
      `When to use vibrato: right as Bar 1 (${summary.key}) or the IV chord arrives, land on a single chord tone on Beat 1 and shake it slowly with your ring finger for 2 full beats before playing any fast notes.`,
      "When to switch pickups on your Strat: start your first 4 bars in Position 4 (Neck+Middle) with lighter picking, then flick to Position 5 (Neck) or Position 1 (Bridge) for the final 4 bars so the second half of your solo builds real energy.",
    ],
    tab_licks: [
      {
        title: `Box-to-Box Connector Lick (${summary.key} feel)`,
        purpose:
          "Slides out of a static box into the next register so your solo moves smoothly up the neck.",
        tab: fallbackTab,
      },
    ],
    next_challenge: `On your next pass at ${summary.bpm} BPM, use at least 5 different notes of ${summary.key} ${summary.scaleName}, avoid repeating the same note twice in a row, and lock every phrase ending to Beat 1 or 3.`,
    source: "local",
  };
}

export async function POST(request: Request) {
  if (!(await isRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: JamSessionSummary;
  try {
    body = (await request.json()) as JamSessionSummary;
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  if (!body || typeof body.totalNotes !== "number" || body.totalNotes < 3) {
    return NextResponse.json(
      { error: "Play at least a few notes before requesting AI feedback." },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(buildFallbackFeedback(body));
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  const prompt = [
    "You are a concise, encouraging, practical electric guitar coach helping a guitarist soloing on a Squier Stratocaster over a backing track.",
    "Analyze the measured pitch/phrasing summary from their live jam take and give concrete, immediately playable feedback.",
    "",
    `Jam Context:`,
    `- Key: ${body.key}`,
    `- Style / Progression: ${body.styleName}`,
    `- Target Solo Scale: ${body.key} ${body.scaleName}`,
    `- Tempo: ${body.bpm} BPM`,
    `- Take length: ${body.durationSec}s`,
    "",
    `Measured Playing Stats:`,
    `- Notes detected: ${body.totalNotes} (~${body.notesPerBar} notes/bar)`,
    `- In-scale accuracy: ${body.inKeyPct}%`,
    `- Chord-tone hits (notes inside the active chord): ${body.chordTonePct}%`,
    `- Timing / Groove Pocket accuracy (within ±45ms of the beat/8th grid): ${body.timingAccuracyPct}% (avg offset ${body.avgTimingOffsetMs}ms, tendency: ${body.timingTendency})`,
    `- Melodic variety: ${body.uniqueNotesCount} distinct notes used across a ${body.pitchRangeSemitones}-semitone range`,
    `- Root-note repetition: ${body.rootRepetitionPct}% of notes were the single most repeated note`,
    `- Breathing room / rests between phrases: ${body.restPct}%`,
    `- Most played notes: ${
      body.topNotes.length > 0
        ? body.topNotes.map((n) => `${n.note} (${n.count}x)`).join(", ")
        : "none"
    }`,
    `- Notable outside-scale notes: ${
      body.outsideEvents.length > 0
        ? body.outsideEvents
            .slice(0, 6)
            .map((e) => `${e.note} over ${e.chord} (Bar ${e.bar})`)
            .join(", ")
        : "none (100% inside the scale)"
    }`,
    "",
    "Rules:",
    "1. Judge the solo holistically on 4 pillars: (a) Timing & Rhythm Pocket, (b) Melodic Variety & Range, (c) Note Choice & Chord-Tone Targeting, and (d) Phrasing & Breathing Room.",
    "2. ANTI-CHEESE RULE: If rootRepetitionPct > 50% or uniqueNotesCount <= 2, explicitly call out that spamming 1–2 notes isn't a real solo and cap the score below 65 even if inKeyPct is 100%!",
    "3. BE ULTRA-CONCRETE IN 'improvements': NEVER write vague advice like 'resolve a half-step into a chord tone' without naming the EXACT target note, string/fret, and bar! For example: 'On Bar 2 (G), you hit C# (G-string fret 6) — immediately slide up 1 fret to D (fret 7, the 5th of G) or down 1 fret to C, so the clash turns into an intentional blues resolution.'",
    "4. BE SPECIFIC ABOUT TIMING IN 'pro_tips': Give 2 Stratocaster playing tips that explicitly state WHEN in this progression to use them (exact bar, beat, or chord transition) and HOW to execute them (e.g., 'Right as Bar 5 arrives, switch to Neck pickup (Pos 5) and hold the target note with slow vibrato for 2 full beats before running down the scale').",
    "5. Provide 2 short, 100% playable 6-string guitar tabs in 'tab_licks' in Standard Tuning (e B G D A E) that are mathematically IN THE EXACT KEY (${body.key} ${body.scaleName}):",
    "   - Lick 1: A targeted fix/resolution lick addressing their main mistake (e.g. resolving an outside note or targeting a chord change).",
    "   - Lick 2: A short 'Connector Lick' (using a slide like 5/7 or bend like 7b9) that links two adjacent scale boxes up the neck.",
    "   - Every 'tab' string MUST have exactly 6 lines starting with e|, B|, G|, D|, A|, E| separated by \\n, with clean aligned dashes and real fret numbers in ${body.key}.",
    "6. Keep every bullet clear, practical, and easy to apply immediately with a guitar in hand.",
    "7. Output strictly valid JSON matching the schema.",
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.5,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            score: { type: Type.INTEGER },
            strengths: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            improvements: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            pro_tips: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            tab_licks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  purpose: { type: Type.STRING },
                  tab: { type: Type.STRING },
                },
                required: ["title", "purpose", "tab"],
              },
            },
            next_challenge: { type: Type.STRING },
          },
          required: [
            "headline",
            "score",
            "strengths",
            "improvements",
            "pro_tips",
            "tab_licks",
            "next_challenge",
          ],
        },
      },
    });

    const raw = response.text?.trim();
    if (!raw) {
      return NextResponse.json(buildFallbackFeedback(body));
    }

    const parsed = JSON.parse(raw) as Omit<JamCoachFeedback, "source">;
    return NextResponse.json({
      headline: parsed.headline || `Jam Review in ${body.key}`,
      score: Math.max(1, Math.min(100, Math.round(parsed.score || 75))),
      strengths: (parsed.strengths ?? []).slice(0, 3),
      improvements: (parsed.improvements ?? []).slice(0, 3),
      pro_tips: (parsed.pro_tips ?? []).slice(0, 3),
      tab_licks: (parsed.tab_licks ?? []).slice(0, 2),
      next_challenge: parsed.next_challenge || "",
      source: "gemini",
    } satisfies JamCoachFeedback);
  } catch (err) {
    console.error("Jam feedback Gemini error:", err);
    return NextResponse.json(buildFallbackFeedback(body));
  }
}
