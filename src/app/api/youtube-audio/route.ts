import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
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

async function runYtDlp(args: string[]): Promise<{ stdout: string; stderr: string }> {
  // Try python -m yt_dlp first (works cleanly on Windows & Linux), fallback to yt-dlp binary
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

  let target = "";
  if (url) {
    if (!isValidYouTubeUrl(url)) {
      return NextResponse.json(
        { error: "Please paste a valid YouTube link (youtube.com or youtu.be)." },
        { status: 400 }
      );
    }
    target = url;
  } else if (query.length >= 2) {
    target = `ytsearch1:${query}`;
  } else {
    return NextResponse.json(
      { error: "Provide a YouTube URL or a song search query." },
      { status: 400 }
    );
  }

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
      return NextResponse.json(
        {
          error:
            "Could not extract audio (the video may be longer than 10 minutes, age-restricted, or unavailable).",
        },
        { status: 422 }
      );
    }

    const fullPath = path.join(tmpDir, audioFile);
    const ext = path.extname(audioFile).toLowerCase();
    const mimeType =
      ext === ".m4a" || ext === ".mp4"
        ? "audio/mp4"
        : ext === ".webm" || ext === ".opus"
          ? "audio/webm"
          : ext === ".mp3"
            ? "audio/mpeg"
            : "application/octet-stream";

    const audioBytes = await fs.readFile(fullPath);
    const safeFileName = `${title.replace(/[^a-zA-Z0-9 _-]+/g, "").trim() || "youtube-track"}${ext || ".m4a"}`;

    return new NextResponse(new Uint8Array(audioBytes), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(audioBytes.byteLength),
        "Content-Disposition": `inline; filename="${safeFileName}"`,
        "X-Track-Title": encodeURIComponent(title),
        "X-Track-Ext": ext || ".m4a",
      },
    });
  } catch (err) {
    console.error("YouTube audio extraction error:", err);
    const msg = err instanceof Error ? err.message : "";
    if (/ENOENT|No module named yt_dlp/i.test(msg)) {
      return NextResponse.json(
        {
          error:
            "yt-dlp is not available on this server. Run J-Tone locally with Python + yt-dlp installed.",
        },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: "Could not download audio from YouTube. Try another link or check the URL." },
      { status: 502 }
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
