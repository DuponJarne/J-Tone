import { NextResponse } from "next/server";
import { isRequestAuthenticated } from "@/lib/auth";
import { RIFF_ID } from "@/lib/syncState";
import { downloadLink, hasStore, uploadLink } from "@/lib/syncStore";

async function link(request: Request, make: (id: string) => Promise<string | null>) {
  if (!(await isRequestAuthenticated()))
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!RIFF_ID.test(id) || !hasStore())
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    const url = await make(id);
    return url
      ? NextResponse.json({ url })
      : NextResponse.json({ error: "Riff not found." }, { status: 404 });
  } catch (err) {
    console.error("Riff link failed", err);
    return NextResponse.json({ error: "Cloud storage did not answer." }, { status: 502 });
  }
}

export const GET = (request: Request) => link(request, downloadLink);
export const POST = (request: Request) => link(request, uploadLink);
