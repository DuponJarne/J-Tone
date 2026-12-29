import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { ClientType, Innertube } from "youtubei.js";
import { isRequestAuthenticated } from "@/lib/auth";

export const runtime = "nodejs";
export const maxDuration = 60;

const execFileAsync = promisify(execFile);

const MAX_DURATION_SEC = 600; // 10 minutes max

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

async function fetchViaYtDlp(target: string): Promise<{
  bytes: Uint8Array;
  title: string;
  ext: string;
  mimeType: string;
}> {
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
        "UNAVAILABLE: Could not extract audio (video may be longer than 10 minutes or restricted)."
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
    return { bytes: new Uint8Array(buf), title, ext, mimeType };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function readWebStreamToUint8Array(
  stream: ReadableStream<Uint8Array>,
  maxBytes = 25 * 1024 * 1024
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Audio file exceeds 25 MB limit.");
      }
      chunks.push(value);
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Pure Node.js fallback via youtubei.js (works on Vercel serverless without Python/yt-dlp).
 */
async function fetchViaInnertube(opts: {
  url: string;
  query: string;
}): Promise<{
  bytes: Uint8Array;
  title: string;
  ext: string;
  mimeType: string;
}> {
  let videoId = opts.url ? extractVideoId(opts.url) : null;

  if (!videoId) {
    const searchYt = await Innertube.create({ retrieve_player: false });
    const results = await searchYt.search(opts.query, { type: "video" });
    const first = results.videos.find(
      (v) => "id" in v && typeof v.id === "string" && v.id.length >= 8
    ) as { id?: string } | undefined;
    videoId = first?.id ?? null;
  }

  if (!videoId) {
    throw new Error("UNAVAILABLE: Could not find a matching YouTube video.");
  }

  // Try IOS client first (usually provides direct m4a audio URLs without JS deciphering), then ANDROID, then WEB
  const clients: Array<ClientType | undefined> = [
    ClientType.IOS,
    ClientType.ANDROID,
    undefined,
  ];

  let lastErr: unknown = null;
  for (const clientType of clients) {
    try {
      const yt = await Innertube.create(
        clientType ? { client_type: clientType, retrieve_player: false } : {}
      );
      const info = await yt.getBasicInfo(videoId);
      const dur = info.basic_info.duration ?? 0;
      if (dur > MAX_DURATION_SEC) {
        throw new Error("UNAVAILABLE: Video is longer than 10 minutes.");
      }

      const title = info.basic_info.title?.trim() || "youtube-track";
      const format = info.chooseFormat({
        type: "audio",
        quality: "best",
        format: "any",
      });

      const directUrl = await format.decipher(yt.session.player);
      if (directUrl) {
        const res = await fetch(directUrl, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
          },
        });
        if (res.ok && res.body) {
          const bytes = await readWebStreamToUint8Array(res.body);
          if (bytes.byteLength > 10_000) {
            const mimeRaw = (format.mime_type || "audio/mp4").split(";")[0].trim();
            const isWebm = mimeRaw.includes("webm");
            return {
              bytes,
              title,
              ext: isWebm ? ".webm" : ".m4a",
              mimeType: isWebm ? "audio/webm" : "audio/mp4",
            };
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("UNAVAILABLE:")) {
        throw err;
      }
      lastErr = err;
    }
  }

  throw lastErr ?? new Error("YouTube blocked the serverless audio request.");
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
    let result: {
      bytes: Uint8Array;
      title: string;
      ext: string;
      mimeType: string;
    };

    const isServerless = Boolean(process.env.VERCEL);

    if (!isServerless) {
      try {
        const target = url || `ytsearch1:${query}`;
        result = await fetchViaYtDlp(target);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.startsWith("UNAVAILABLE:")) throw err;
        // Fallback to pure Node.js youtubei.js if yt-dlp is unavailable locally
        result = await fetchViaInnertube({ url, query });
      }
    } else {
      result = await fetchViaInnertube({ url, query });
    }

    const safeFileName = `${result.title.replace(/[^a-zA-Z0-9 _-]+/g, "").trim() || "youtube-track"}${result.ext}`;

    return new NextResponse(Buffer.from(result.bytes), {
      status: 200,
      headers: {
        "Content-Type": result.mimeType,
        "Content-Length": String(result.bytes.byteLength),
        "Content-Disposition": `inline; filename="${safeFileName}"`,
        "X-Track-Title": encodeURIComponent(result.title),
        "X-Track-Ext": result.ext,
      },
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
        error:
          "YouTube blocked this cloud server request (datacenter IP). Try pasting a local MP3 file or run J-Tone locally.",
      },
      { status: 502 }
    );
  }
}
