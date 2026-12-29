import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { Innertube } from "youtubei.js";
import { isRequestAuthenticated } from "@/lib/auth";

export const runtime = "nodejs";
export const maxDuration = 60;

const execFileAsync = promisify(execFile);

const MAX_DURATION_SEC = 720; // 12 minutes max
const DEFAULT_RAPIDAPI_HOST = "youtube-mp36.p.rapidapi.com";

function isValidYouTubeUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    return (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtu.be"
    );
  } catch {
    return false;
  }
}

function extractVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      return id && id.length >= 8 ? id : null;
    }
    const v = u.searchParams.get("v");
    if (v && v.length >= 8) return v;
    const m = u.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{8,})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function runYtDlp(args: string[]): Promise<{ stdout: string; stderr: string }> {
  try {
    return await execFileAsync("python", ["-m", "yt_dlp", ...args], {
      timeout: 55_000,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      return await execFileAsync("yt-dlp", args, {
        timeout: 55_000,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
      });
    }
    throw err;
  }
}

async function fetchViaYtDlp(target: string): Promise<NextResponse> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "jtone-yt-"));
  const outTemplate = path.join(tmpDir, "track.%(ext)s");

  try {
    const args = [
      "--no-playlist",
      "--no-warnings",
      "--match-filter",
      `duration <= ${MAX_DURATION_SEC}`,
      "-f",
      "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio",
      "--print",
      "after_move:%(title)s",
      "-o",
      outTemplate,
      target,
    ];

    const { stdout } = await runYtDlp(args);
    const title = stdout.trim().split(/\r?\n/).pop()?.trim() || "youtube-track";

    const files = await fs.readdir(tmpDir);
    const audioFile = files.find((f) => f.startsWith("track.") && !f.endsWith(".part"));
    if (!audioFile) {
      throw new Error(
        "UNAVAILABLE: Could not extract audio (video may be longer than 12 minutes or restricted)."
      );
    }

    const fullPath = path.join(tmpDir, audioFile);
    const ext = path.extname(audioFile).toLowerCase() || ".m4a";
    const mimeType =
      ext === ".m4a" || ext === ".mp4"
        ? "audio/mp4"
        : ext === ".webm" || ext === ".opus"
          ? "audio/webm"
          : ext === ".mp3"
            ? "audio/mpeg"
            : "application/octet-stream";

    const buf = await fs.readFile(fullPath);
    const safeFileName = `${title.replace(/[^a-zA-Z0-9 _-]+/g, "").trim() || "youtube-track"}${ext}`;

    return new NextResponse(Buffer.from(buf), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(buf.byteLength),
        "Content-Disposition": `inline; filename="${safeFileName}"`,
        "X-Track-Title": encodeURIComponent(title),
        "X-Track-Ext": ext,
      },
    });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function resolveVideoId(opts: { url: string; query: string }): Promise<string> {
  if (opts.url) {
    const id = extractVideoId(opts.url);
    if (!id) throw new Error("UNAVAILABLE: Could not read video ID from YouTube URL.");
    return id;
  }

  // Primary: lightweight HTML search on YouTube (fast & doesn't require Innertube player)
  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(opts.query)}`;
    const res = await fetch(searchUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      cache: "no-store",
    });
    if (res.ok) {
      const html = await res.text();
      const match = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
      if (match?.[1]) return match[1];
    }
  } catch {
    // Fall through to youtubei.js search
  }

  // Fallback: youtubei.js search
  try {
    const yt = await Innertube.create({ retrieve_player: false });
    const results = await yt.search(opts.query, { type: "video" });
    const first = results.videos.find(
      (v) => "id" in v && typeof v.id === "string" && v.id.length >= 8
    ) as { id?: string } | undefined;
    if (first?.id) return first.id;
  } catch {
    // Fall through
  }

  throw new Error(
    "UNAVAILABLE: Could not find a matching YouTube video automatically. Try clicking 'From YouTube' and pasting the link directly."
  );
}

/**
 * RapidAPI youtube-mp36 extractor — streams MP3 directly to avoid Vercel's 4.5MB buffered body cap.
 */
async function fetchViaRapidApi(opts: {
  url: string;
  query: string;
  apiKey: string;
  host: string;
}): Promise<NextResponse> {
  const videoId = await resolveVideoId({ url: opts.url, query: opts.query });
  const endpoint = `https://${opts.host}/dl?id=${encodeURIComponent(videoId)}`;

  let downloadLink = "";
  let title = "youtube-track";

  // Poll up to 10 times (~15s) while RapidAPI converts the video to MP3
  for (let attempt = 0; attempt < 10; attempt++) {
    const res = await fetch(endpoint, {
      method: "GET",
      headers: {
        "x-rapidapi-key": opts.apiKey,
        "x-rapidapi-host": opts.host,
      },
      cache: "no-store",
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          "UNAVAILABLE: Invalid or unsubscribed RAPIDAPI_KEY in Vercel settings."
        );
      }
      if (res.status === 429) {
        throw new Error(
          "UNAVAILABLE: RapidAPI monthly quota reached. Try again later or upload an MP3 file."
        );
      }
      throw new Error(`UNAVAILABLE: RapidAPI returned HTTP ${res.status}.`);
    }

    const data = (await res.json()) as {
      link?: string;
      title?: string;
      duration?: number;
      status?: string;
      msg?: string;
    };

    if (typeof data.duration === "number" && data.duration > MAX_DURATION_SEC) {
      throw new Error("UNAVAILABLE: Video is longer than 12 minutes.");
    }

    if (data.status === "ok" && data.link) {
      downloadLink = data.link;
      title = data.title?.trim() || title;
      break;
    }

    if (data.status === "processing") {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }

    throw new Error(
      `UNAVAILABLE: ${data.msg || `RapidAPI status: ${data.status || "failed"}`}`
    );
  }

  if (!downloadLink) {
    throw new Error(
      "UNAVAILABLE: Conversion took too long. Click Import again in a few seconds."
    );
  }

  let audioRes: Response | null = null;
  for (let retry = 0; retry < 4; retry++) {
    const attemptRes = await fetch(downloadLink, {
      redirect: "follow",
      cache: "no-store",
    });
    if (attemptRes.ok && attemptRes.body) {
      audioRes = attemptRes;
      break;
    }
    audioRes = attemptRes;
    if (attemptRes.status === 404 || attemptRes.status === 503 || attemptRes.status === 425) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    break;
  }

  if (!audioRes || !audioRes.ok || !audioRes.body) {
    const hostHint = (() => {
      try {
        return new URL(downloadLink).hostname;
      } catch {
        return "cdn";
      }
    })();
    throw new Error(
      `UNAVAILABLE: RapidAPI MP3 file was not ready on ${hostHint} (HTTP ${audioRes?.status ?? 0}). Try clicking Import once more or paste a different YouTube link.`
    );
  }

  const safeFileName = `${title.replace(/[^a-zA-Z0-9 _-]+/g, "").trim() || "youtube-track"}.mp3`;
  const headers = new Headers({
    "Content-Type": audioRes.headers.get("content-type") || "audio/mpeg",
    "Content-Disposition": `inline; filename="${safeFileName}"`,
    "X-Track-Title": encodeURIComponent(title),
    "X-Track-Ext": ".mp3",
  });
  const contentLen = audioRes.headers.get("content-length");
  if (contentLen) headers.set("Content-Length", contentLen);

  // Stream directly so songs > 4.5MB (e.g. Sultans of Swing) never hit Vercel's buffered payload limit
  return new NextResponse(audioRes.body, {
    status: 200,
    headers,
  });
}

export async function POST(request: Request) {
  if (!(await isRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let url = "";
  let query = "";
  try {
    const body = (await request.json()) as { url?: string; query?: string };
    url = (body.url ?? "").trim();
    query = (body.query ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  if (url) {
    if (!isValidYouTubeUrl(url)) {
      return NextResponse.json(
        { error: "Please paste a valid YouTube link (youtube.com or youtu.be)." },
        { status: 400 }
      );
    }
  } else if (query.length < 2) {
    return NextResponse.json(
      { error: "Provide a YouTube URL or a song search query." },
      { status: 400 }
    );
  }

  try {
    const isServerless = Boolean(process.env.VERCEL);
    const rapidApiKey = process.env.RAPIDAPI_KEY?.trim();
    const rapidApiHost =
      process.env.RAPIDAPI_HOST?.trim() || DEFAULT_RAPIDAPI_HOST;

    if (!isServerless) {
      try {
        const target = url || `ytsearch1:${query}`;
        return await fetchViaYtDlp(target);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.startsWith("UNAVAILABLE:")) throw err;
        if (!rapidApiKey) throw err;
        return await fetchViaRapidApi({
          url,
          query,
          apiKey: rapidApiKey,
          host: rapidApiHost,
        });
      }
    }

    if (!rapidApiKey) {
      return NextResponse.json(
        {
          error:
            "RAPIDAPI_KEY is not set in Vercel Environment Variables yet. Add RAPIDAPI_KEY and redeploy.",
        },
        { status: 501 }
      );
    }

    return await fetchViaRapidApi({
      url,
      query,
      apiKey: rapidApiKey,
      host: rapidApiHost,
    });
  } catch (err) {
    console.error("YouTube audio extraction error:", err);
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("UNAVAILABLE:")) {
      return NextResponse.json(
        { error: msg.replace(/^UNAVAILABLE:\s*/, "") },
        { status: 422 }
      );
    }
    return NextResponse.json(
      {
        error: msg
          ? `YouTube import failed: ${msg}`
          : "Could not fetch audio from YouTube right now. Try another link or upload an MP3 file.",
      },
      { status: 502 }
    );
  }
}
