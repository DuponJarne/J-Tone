import { NextResponse } from "next/server";
import { isRequestAuthenticated } from "@/lib/auth";
import { readSync } from "@/lib/syncState";
import { addToState, hasStore, loadState } from "@/lib/syncStore";

const MAX_BODY = 2_000_000;

async function answer(run: () => Promise<object>) {
  if (!(await isRequestAuthenticated()))
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  if (!hasStore()) return NextResponse.json({ storage: "local" });
  try {
    return NextResponse.json({ storage: "cloud", state: await run() });
  } catch (err) {
    console.error("Sync failed", err);
    return NextResponse.json({ error: "Cloud storage did not answer." }, { status: 502 });
  }
}

export const GET = () => answer(loadState);

export async function POST(request: Request) {
  const body = await request.text();
  if (body.length > MAX_BODY) return NextResponse.json({ error: "Too much at once." }, { status: 413 });
  let change;
  try {
    change = readSync(JSON.parse(body));
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  return answer(() => addToState(change));
}
