import { NextResponse } from "next/server";
import { isRequestAuthenticated } from "@/lib/auth";
import { SavedPreset, ToneSettings } from "@/types/tone";

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim();

  if (!url || !key) return null;
  return { url, key };
}

function supabaseHeaders(key: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: key,
    "Content-Type": "application/json",
  };
  // Alleen legacy JWT-keys (eyJ...) gebruiken Authorization: Bearer; nieuwe sb_secret_ keys gebruiken alleen apikey
  if (key.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

function formatSavedAt() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
}

export async function GET() {
  if (!(await isRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const config = getSupabaseConfig();
  if (!config) {
    return NextResponse.json({ storage: "local", presets: [] });
  }

  try {
    const res = await fetch(
      `${config.url}/rest/v1/presets?select=*&order=created_at.desc`,
      {
        headers: supabaseHeaders(config.key),
        cache: "no-store",
      }
    );

    if (!res.ok) {
      const detail = await res.text();
      return NextResponse.json(
        { error: `Kon presets niet laden uit Supabase: ${detail}` },
        { status: 500 }
      );
    }

    const presets = (await res.json()) as SavedPreset[];
    return NextResponse.json({ storage: "supabase", presets });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Onbekende fout";
    return NextResponse.json(
      { error: `Supabase verbindingsfout: ${message}` },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!(await isRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const config = getSupabaseConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Supabase is nog niet geconfigureerd in .env.local." },
      { status: 400 }
    );
  }

  try {
    const body = (await request.json()) as {
      tone?: ToneSettings;
      notes?: string;
    };
    const tone = body.tone;
    if (!tone || !tone.artist || !tone.song) {
      return NextResponse.json(
        { error: "Ongeldige preset-gegevens." },
        { status: 400 }
      );
    }

    const payload = {
      artist: tone.artist,
      song: tone.song,
      amp_model: tone.amp_model,
      knobs: tone.knobs,
      strat_setup: tone.strat_setup,
      effects: tone.effects,
      explanation: tone.explanation,
      is_hss: Boolean(tone.is_hss),
      source: tone.source || "gemini",
      notes: String(body.notes || "").trim(),
      saved_at: formatSavedAt(),
    };

    const res = await fetch(`${config.url}/rest/v1/presets`, {
      method: "POST",
      headers: {
        ...supabaseHeaders(config.key),
        Prefer: "return=representation",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const detail = await res.text();
      return NextResponse.json(
        { error: `Kon preset niet opslaan in Supabase: ${detail}` },
        { status: 500 }
      );
    }

    const rows = (await res.json()) as SavedPreset[];
    return NextResponse.json({ preset: rows[0] });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Onbekende fout";
    return NextResponse.json(
      { error: `Fout bij opslaan: ${message}` },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!(await isRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const config = getSupabaseConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Supabase is nog niet geconfigureerd in .env.local." },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ error: "Preset ID ontbreekt." }, { status: 400 });
  }

  try {
    const res = await fetch(
      `${config.url}/rest/v1/presets?id=eq.${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: supabaseHeaders(config.key),
      }
    );

    if (!res.ok) {
      const detail = await res.text();
      return NextResponse.json(
        { error: `Kon preset niet verwijderen uit Supabase: ${detail}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Onbekende fout";
    return NextResponse.json(
      { error: `Fout bij verwijderen: ${message}` },
      { status: 500 }
    );
  }
}
