import { NextResponse } from "next/server";
import { isRequestAuthenticated } from "@/lib/auth";
import { getSupabaseConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const maxDuration = 30;

const BUCKET = "jtone-recordings";
const INDEX_PATH = "_index.json";

export interface CloudSongEntry {
  id: string;
  slug: string;
  artist: string;
  song: string;
  duration: number;
  syncedAt: string;
}

function toSlug(id: string): string {
  const clean = id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  // Add short deterministic hash so similar titles never collide
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36).slice(0, 6);
  return `${clean || "song"}-${suffix}`;
}

function authHeaders(key: string, extra?: Record<string, string>) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    ...extra,
  };
}

let bucketVerified = false;

async function ensureBucket(url: string, key: string): Promise<void> {
  if (bucketVerified) return;
  const check = await fetch(`${url}/storage/v1/bucket/${BUCKET}`, {
    headers: authHeaders(key),
    cache: "no-store",
  });
  if (check.ok) {
    bucketVerified = true;
    return;
  }
  const create = await fetch(`${url}/storage/v1/bucket`, {
    method: "POST",
    headers: authHeaders(key, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      id: BUCKET,
      name: BUCKET,
      public: false,
      file_size_limit: 25 * 1024 * 1024,
    }),
  });
  if (create.ok || create.status === 409) {
    bucketVerified = true;
    return;
  }
  const detail = await create.text().catch(() => "");
  throw new Error(`Could not initialize Supabase Storage bucket: ${detail}`);
}

async function readIndex(url: string, key: string): Promise<CloudSongEntry[]> {
  const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${INDEX_PATH}`, {
    headers: authHeaders(key),
    cache: "no-store",
  });
  if (!res.ok) return [];
  try {
    const parsed = (await res.json()) as CloudSongEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeJsonObject(
  url: string,
  key: string,
  objectPath: string,
  payload: unknown
): Promise<void> {
  const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${objectPath}`, {
    method: "POST",
    headers: authHeaders(key, {
      "Content-Type": "application/json",
      "x-upsert": "true",
    }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Storage write failed (${objectPath}): ${detail}`);
  }
}

async function createSignedUploadUrl(
  url: string,
  key: string,
  objectPath: string
): Promise<string> {
  const res = await fetch(
    `${url}/storage/v1/object/upload/sign/${BUCKET}/${objectPath}`,
    {
      method: "POST",
      headers: authHeaders(key, {
        "Content-Type": "application/json",
        "x-upsert": "true",
      }),
      body: JSON.stringify({}),
    }
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Could not create upload URL (${objectPath}): ${detail}`);
  }
  const data = (await res.json()) as { url?: string };
  if (!data.url) throw new Error(`Missing signed upload URL for ${objectPath}`);
  return data.url.startsWith("http") ? data.url : `${url}/storage/v1${data.url}`;
}

async function createSignedDownloadUrl(
  url: string,
  key: string,
  objectPath: string
): Promise<string> {
  const res = await fetch(
    `${url}/storage/v1/object/sign/${BUCKET}/${objectPath}`,
    {
      method: "POST",
      headers: authHeaders(key, { "Content-Type": "application/json" }),
      body: JSON.stringify({ expiresIn: 3600 }),
    }
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Could not sign download URL (${objectPath}): ${detail}`);
  }
  const data = (await res.json()) as { signedURL?: string };
  if (!data.signedURL) {
    throw new Error(`Missing signed download URL for ${objectPath}`);
  }
  return data.signedURL.startsWith("http")
    ? data.signedURL
    : `${url}/storage/v1${data.signedURL}`;
}

export async function GET(request: Request) {
  if (!(await isRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseConfig();
  if (!config) {
    return NextResponse.json({ enabled: false, songs: [] });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.toLowerCase().trim();

  try {
    await ensureBucket(config.url, config.key);

    if (!id) {
      const songs = await readIndex(config.url, config.key);
      return NextResponse.json({ enabled: true, songs });
    }

    const slug = toSlug(id);
    const metaRes = await fetch(
      `${config.url}/storage/v1/object/${BUCKET}/${slug}/meta.json`,
      {
        headers: authHeaders(config.key),
        cache: "no-store",
      }
    );
    if (!metaRes.ok) {
      return NextResponse.json({ error: "Song not found in cloud." }, { status: 404 });
    }
    const meta = await metaRes.json();

    const [guitar, vocals, band] = await Promise.all([
      createSignedDownloadUrl(config.url, config.key, `${slug}/guitar.mp3`),
      createSignedDownloadUrl(config.url, config.key, `${slug}/vocals.mp3`),
      createSignedDownloadUrl(config.url, config.key, `${slug}/band.mp3`),
    ]);

    return NextResponse.json({
      enabled: true,
      meta,
      urls: { guitar, vocals, band },
    });
  } catch (err) {
    console.error("Cloud recordings GET error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Cloud storage error." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!(await isRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Supabase is not configured on this server." },
      { status: 501 }
    );
  }

  let body: {
    action?: "prepare" | "commit";
    id?: string;
    artist?: string;
    song?: string;
    duration?: number;
    heard?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const id = (body.id ?? "").toLowerCase().trim();
  if (!id) {
    return NextResponse.json({ error: "Missing recording id." }, { status: 400 });
  }

  const slug = toSlug(id);

  try {
    await ensureBucket(config.url, config.key);

    if (body.action === "prepare") {
      await writeJsonObject(config.url, config.key, `${slug}/meta.json`, {
        id,
        slug,
        artist: body.artist ?? "",
        song: body.song ?? "",
        duration: body.duration ?? 0,
        heard: body.heard ?? null,
        syncedAt: new Date().toISOString(),
      });

      const [guitar, vocals, band] = await Promise.all([
        createSignedUploadUrl(config.url, config.key, `${slug}/guitar.mp3`),
        createSignedUploadUrl(config.url, config.key, `${slug}/vocals.mp3`),
        createSignedUploadUrl(config.url, config.key, `${slug}/band.mp3`),
      ]);

      return NextResponse.json({
        slug,
        uploadUrls: { guitar, vocals, band },
      });
    }

    if (body.action === "commit") {
      const current = await readIndex(config.url, config.key);
      const entry: CloudSongEntry = {
        id,
        slug,
        artist: body.artist ?? "",
        song: body.song ?? "",
        duration: body.duration ?? 0,
        syncedAt: new Date().toISOString(),
      };
      const next = [entry, ...current.filter((e) => e.id !== id)];
      await writeJsonObject(config.url, config.key, INDEX_PATH, next);
      return NextResponse.json({ ok: true, songs: next });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Cloud recordings POST error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not sync to cloud." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!(await isRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseConfig();
  if (!config) {
    return NextResponse.json({ ok: true });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.toLowerCase().trim();
  if (!id) {
    return NextResponse.json({ error: "Missing id." }, { status: 400 });
  }

  const slug = toSlug(id);

  try {
    await ensureBucket(config.url, config.key);
    await fetch(`${config.url}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: authHeaders(config.key, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        prefixes: [
          `${slug}/meta.json`,
          `${slug}/guitar.mp3`,
          `${slug}/vocals.mp3`,
          `${slug}/band.mp3`,
        ],
      }),
    });

    const current = await readIndex(config.url, config.key);
    const next = current.filter((e) => e.id !== id);
    await writeJsonObject(config.url, config.key, INDEX_PATH, next);

    return NextResponse.json({ ok: true, songs: next });
  } catch (err) {
    console.error("Cloud recordings DELETE error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Delete failed." },
      { status: 500 }
    );
  }
}
