import { NextResponse } from "next/server";
import { isRequestAuthenticated } from "@/lib/auth";
import { readChart } from "@/lib/songChart";
import { askForChart } from "@/lib/songChartAi";

/** Het nadenken duurt soms een halve minuut. */
export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  if (!(await isRequestAuthenticated())) return fail("Unauthorized.", 401);

  const body = (await request.json().catch(() => null)) as {
    artist?: unknown;
    song?: unknown;
  } | null;
  const artist = String(body?.artist || "").trim().slice(0, 120);
  const song = String(body?.song || "").trim().slice(0, 120);
  if (!artist || !song) return fail("Please pick a song first.", 400);

  try {
    const raw = await askForChart(artist, song);
    if (!raw) return fail("Looking up chords needs an AI key.", 503);
    const chart = raw.known === false ? null : readChart(raw, artist, song);
    if (!chart) return fail("No reliable chords found for this song.", 404);
    return NextResponse.json({ chart });
  } catch (err) {
    console.error("Chord lookup failed:", err);
    return fail("The chord lookup did not answer.", 502);
  }
}
