"use client";

import { type CSSProperties, type DragEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Cloud, CloudOff, Link2, Loader2, Pencil, Play, Smartphone, Square, Trash2, Youtube } from "lucide-react";
import { BurnedDisc } from "@/components/cd/BurnedDisc";
import { Scribble } from "@/components/cd/Scribble";
import { type MeterId, noteName } from "@/lib/jamData";
import { chartToStyle, parseBars } from "@/lib/songChart";
import {
  CLOUD_STEMS,
  type CachedCloudRecording,
  type CloudStem,
  CloudStemPlayer,
  deleteCloudRecording,
  fetchCloudRecording,
  listCloudSongs,
  syncRecordingToCloud,
} from "@/lib/recording/cloudSync";
import { type GuitarStereoMode, StemPlayer } from "@/lib/recording/player";
import {
  MAX_MINUTES,
  MODEL_MB,
  type Model,
  SplitError,
  type SplitStep,
  pickModel,
  splitSong,
} from "@/lib/recording/split";
import {
  type Recording,
  STEMS,
  type Stem,
  findRecording,
  forgetRecording,
  keepRecording,
  recordingId,
} from "@/lib/recording/store";
import "./recording.css";

interface RecordingJamProps {
  artist: string;
  song: string;
  /** Uit het schema van de band, als dat er is */
  meter?: MeterId;
  onOpenScale: (root: number, scaleId: string) => void;
}

const LABELS: Record<Stem, string> = {
  guitar: "Guitar",
  drums: "Drums",
  bass: "Bass",
  vocals: "Vocals",
  rest: "The rest",
};
/** Alles aan, behalve wat jij speelt */
const START: Record<Stem, number> = { guitar: 0, drums: 1, bass: 1, vocals: 1, rest: 1 };

const LINES: Record<SplitStep, string[]> = {
  download: ["fetching the splitter...", "only once, promise...", "nearly unpacked..."],
  prepare: ["warming up...", "reading your song..."],
  split: ["taking out the guitar...", "finding the drums...", "following the bass...", "lifting out the voice..."],
  listen: ["writing down the chords...", "counting the bars..."],
};

const quiet =
  "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-ink/15 px-3.5 text-sm font-semibold text-ink-muted transition-colors duration-150 hover:border-ink/35 hover:text-ink";
const main =
  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-red-800 px-5 text-sm font-semibold text-on-accent transition-colors hover:bg-red-700 disabled:cursor-default disabled:opacity-50";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Je eigen opname van het nummer, uit elkaar gehaald zodat jij de gitaar kunt spelen. */
export function RecordingJam({ artist, song, meter, onOpenScale }: RecordingJamProps) {
  const id = recordingId(artist, song);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [cloudRec, setCloudRec] = useState<CachedCloudRecording | null>(null);
  const [cloudLoadingPct, setCloudLoadingPct] = useState<number | null>(null);
  const [isSyncedInCloud, setIsSyncedInCloud] = useState(false);
  const [model, setModel] = useState<Model | null>(null);
  const [quality, setQuality] = useState<Model>(() => {
    if (typeof window === "undefined") return "htdemucs_6s";
    return window.localStorage.getItem("jtone_split_quality") === "bs_roformer_sw"
      ? "bs_roformer_sw"
      : "htdemucs_6s";
  });
  const [ready, setReady] = useState(false);
  const [work, setWork] = useState<{ step: SplitStep; done: number; left: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [ytOpen, setYtOpen] = useState(false);
  const [ytUrl, setYtUrl] = useState("");
  const [ytBusy, setYtBusy] = useState(false);
  const [ytFallbackLink, setYtFallbackLink] = useState<{ url: string; title: string } | null>(null);
  const ytAbort = useRef<AbortController | null>(null);
  const job = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let gone = false;
    setCloudRec(null);
    setCloudLoadingPct(null);
    void Promise.all([findRecording(id), pickModel(), listCloudSongs()]).then(
      async ([found, best, cloud]) => {
        if (gone) return;
        const cloudEntry = cloud.songs.find((s) => s.id === id);
        const hasCloud = Boolean(cloudEntry);
        setRecording(found ?? null);
        setIsSyncedInCloud(hasCloud);
        setModel(best);
        setReady(true);

        // If not stored locally on this device (e.g. iPhone) but synced in cloud, fetch & cache it!
        if (!found && cloudEntry) {
          setCloudLoadingPct(0.05);
          try {
            const loaded = await fetchCloudRecording(
              id,
              (pct) => {
                if (!gone) setCloudLoadingPct(pct);
              },
              cloudEntry.syncedAt
            );
            if (!gone) {
              setCloudRec(loaded);
              setCloudLoadingPct(null);
            }
          } catch {
            if (!gone) {
              setCloudLoadingPct(null);
              setError("Could not download synced song from cloud.");
            }
          }
        }
      }
    );
    return () => {
      gone = true;
      job.current?.abort();
      ytAbort.current?.abort();
    };
  }, [id]);

  async function importFromYouTube(mode: "url" | "auto") {
    if (ytBusy || work || !model) return;
    const trimmed = ytUrl.trim();
    if (mode === "url" && !trimmed) return;

    const controller = new AbortController();
    ytAbort.current = controller;
    setError(null);
    setYtFallbackLink(null);
    setYtBusy(true);

    try {
      const payload =
        mode === "url"
          ? { url: trimmed }
          : { query: `${artist} ${song} official audio`.trim() };

      const res = await fetch("/api/youtube-audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || "Could not fetch audio from YouTube.");
      }

      const contentType = res.headers.get("content-type") || "";
      let blob: Blob;
      let decodedTitle = `${artist} - ${song}`;
      let ext = ".mp3";

      if (contentType.includes("application/json")) {
        const data = (await res.json()) as {
          directUrl?: string;
          title?: string;
          ext?: string;
        };
        if (!data.directUrl) {
          throw new Error("Could not get MP3 download link from YouTube.");
        }
        decodedTitle = data.title || decodedTitle;
        ext = data.ext || ".mp3";

        // Fetch directly from the user's browser IP (works when RapidAPI CDN blocks cloud IPs)
        try {
          const directRes = await fetch(data.directUrl, {
            signal: controller.signal,
          });
          if (!directRes.ok) {
            throw new Error(`HTTP ${directRes.status}`);
          }
          blob = await directRes.blob();
        } catch {
          if (controller.signal.aborted) return;
          setYtFallbackLink({ url: data.directUrl, title: decodedTitle });
          setError(
            "Converted! Your browser blocked automatic CORS fetch — click the download link below and drop the MP3 here."
          );
          return;
        }
      } else {
        blob = await res.blob();
        const rawTitle = res.headers.get("X-Track-Title");
        ext = res.headers.get("X-Track-Ext") || ".m4a";
        decodedTitle = rawTitle ? decodeURIComponent(rawTitle) : decodedTitle;
      }

      const file = new File([blob], `${decodedTitle}${ext}`, {
        type: blob.type || "audio/mpeg",
      });

      setYtBusy(false);
      setYtUrl("");
      setYtOpen(false);
      await split(file);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(
        err instanceof Error ? err.message : "Could not fetch audio from YouTube."
      );
    } finally {
      if (ytAbort.current === controller) {
        setYtBusy(false);
      }
    }
  }

  const activeModel: Model | null =
    !model ? null : model === "htdemucs_6s" ? "htdemucs_6s" : quality;

  function chooseQuality(next: Model) {
    setQuality(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("jtone_split_quality", next);
    }
  }

  async function split(file: File) {
    const mine = new AbortController();
    job.current = mine;
    setError(null);
    let began = 0;
    const hint = meter === "4/4" || meter === "3/4" ? meter : undefined;
    try {
      const made = await splitSong(
        id,
        file,
        (step, done) => {
          if (mine.signal.aborted) return;
          if (step === "split" && !began) began = performance.now();
          const passed = (performance.now() - began) / 1000;
          setWork({ step, done, left: step === "split" && done > 0.05 ? (passed / done) * (1 - done) : null });
        },
        mine.signal,
        hint,
        activeModel ?? undefined
      );
      if (!mine.signal.aborted) setRecording(made);
    } catch (err) {
      if (mine.signal.aborted) return;
      console.warn("Splitting failed:", err);
      setError(
        err instanceof SplitError
          ? err.message
          : "Splitting did not work. Close other heavy tabs or programs and try again."
      );
    } finally {
      if (job.current === mine) setWork(null);
    }
  }

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file && model) void split(file);
  };

  if (!ready) return null;
  if (recording) {
    return (
      <Player
        key={id}
        recording={recording}
        artist={artist}
        song={song}
        initialSynced={isSyncedInCloud}
        onSyncedChange={setIsSyncedInCloud}
        onOpenScale={onOpenScale}
        onForget={() => {
          void forgetRecording(id);
          setRecording(null);
        }}
      />
    );
  }

  if (cloudLoadingPct !== null) {
    return (
      <div className="rec-drop">
        <div className="rec-disc" data-busy="true" aria-hidden="true">
          <BurnedDisc artist={artist} song={song} />
        </div>
        <div className="min-w-0">
          <h3 className="mk-big mk">Loading from cloud...</h3>
          <p className="mt-2 text-sm tabular-nums text-ink-muted">
            {Math.round(cloudLoadingPct * 100)}% downloaded — cached locally on your phone after this.
          </p>
        </div>
      </div>
    );
  }

  if (cloudRec) {
    return (
      <CloudPlayer
        key={`cloud-${id}`}
        recording={cloudRec}
        artist={artist}
        song={song}
        onOpenScale={onOpenScale}
        onRemoveFromCloud={async () => {
          await deleteCloudRecording(id);
          setCloudRec(null);
          setIsSyncedInCloud(false);
        }}
      />
    );
  }

  // De CD wordt van binnen naar buiten gebrand, zoals in het echt
  const burned = !work ? 0 : work.step === "split" ? work.done : work.step === "listen" ? 1 : 0;
  return (
    <div
      className="rec-drop"
      data-over={over || undefined}
      onDragOver={(e) => {
        e.preventDefault();
        if (!work && model) setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={work ? (e) => e.preventDefault() : drop}
    >
      <div className="rec-disc" data-busy={work ? true : undefined} aria-hidden="true">
        <BurnedDisc artist={artist} song={song} />
        <div className="rec-burn" style={{ "--burned": `${20 + burned * 31}%` } as CSSProperties}>
          <BurnedDisc artist={artist} song={song} />
        </div>
      </div>
      {work ? (
        <div className="min-w-0">
          <Scribble key={work.step} lines={LINES[work.step]} label="Splitting your song" />
          <p className="mt-2 text-sm tabular-nums text-ink-muted">
            {work.step === "download" && `${Math.round(work.done * 100)}% of the splitter downloaded.`}
            {work.step === "split" && `${Math.round(work.done * 100)}% done`}
            {work.step === "split" &&
              work.left !== null &&
              (work.left > 90
                ? `, about ${Math.round(work.left / 60)} minutes left.`
                : work.left > 20
                  ? ", about a minute left."
                  : ", almost there.")}
          </p>
          <p className="mt-1 text-sm text-ink-muted">Keep this page open. You only wait once per song.</p>
          <button
            type="button"
            className={`${quiet} mt-4`}
            onClick={() => {
              job.current?.abort();
              setWork(null);
            }}
          >
            Cancel
          </button>
        </div>
      ) : model ? (
        <div className="min-w-0">
          <h3 className="mk-big mk">{over ? "Let go!" : "Drop your song here"}</h3>
          <p className="mt-2 max-w-prose text-sm text-ink-muted">
            The guitar comes out, so you can play it over the real drums, bass and vocals. An mp3, m4a,
            wav or flac of up to {MAX_MINUTES} minutes works, and it never leaves this computer.
          </p>
          <p className="mt-1.5 max-w-prose text-sm text-ink-muted">
            The first song also downloads the splitter, once, about {MODEL_MB[activeModel ?? model]} MB.
          </p>
          {model === "bs_roformer_sw" && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-lg border border-ink/15 p-0.5 font-mono text-[11px]"
                role="group"
                aria-label="Splitter speed and quality"
              >
                <button
                  type="button"
                  disabled={ytBusy}
                  onClick={() => chooseQuality("htdemucs_6s")}
                  className={`cursor-pointer rounded-md px-3 py-1 font-bold transition-colors ${
                    activeModel === "htdemucs_6s"
                      ? "bg-red-800 text-white"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Fast · 3–5× quicker
                </button>
                <button
                  type="button"
                  disabled={ytBusy}
                  onClick={() => chooseQuality("bs_roformer_sw")}
                  className={`cursor-pointer rounded-md px-3 py-1 font-bold transition-colors ${
                    activeModel === "bs_roformer_sw"
                      ? "bg-red-800 text-white"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Best · Studio
                </button>
              </div>
              <span className="font-mono text-[11px] text-ink-muted">
                {activeModel === "htdemucs_6s"
                  ? "htdemucs_6s (56 MB)"
                  : "bs_roformer_sw (351 MB)"}
              </span>
            </div>
          )}
          {error && (
            <p className="mt-3 text-sm font-semibold text-ink" role="alert">
              {error}
            </p>
          )}
          {ytFallbackLink && (
            <div className="mt-2">
              <a
                href={ytFallbackLink.url}
                target="_blank"
                rel="noopener noreferrer"
                download={`${ytFallbackLink.title}.mp3`}
                className="inline-flex items-center gap-1.5 text-sm font-bold text-red-400 underline hover:text-red-300"
              >
                Download &ldquo;{ytFallbackLink.title}.mp3&rdquo;
              </a>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className={main}
              disabled={ytBusy}
              onClick={() => input.current?.click()}
            >
              Choose a file
            </button>

            <button
              type="button"
              className={quiet}
              disabled={ytBusy}
              onClick={() => {
                setError(null);
                setYtOpen((v) => !v);
              }}
            >
              <Youtube className="h-4 w-4 text-red-500" />
              <span>From YouTube</span>
            </button>

            {song && !ytOpen && (
              <button
                type="button"
                className={quiet}
                disabled={ytBusy}
                onClick={() => void importFromYouTube("auto")}
                title={`Search and import "${artist ? `${artist} - ` : ""}${song}" directly from YouTube`}
              >
                {ytBusy ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Fetching from YouTube...</span>
                  </>
                ) : (
                  <span>Auto-fetch &ldquo;{song}&rdquo;</span>
                )}
              </button>
            )}
          </div>

          {ytOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void importFromYouTube("url");
              }}
              className="mt-3 flex max-w-lg flex-col gap-2 sm:flex-row sm:items-center"
            >
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                <input
                  type="url"
                  value={ytUrl}
                  disabled={ytBusy}
                  onChange={(e) => setYtUrl(e.target.value)}
                  placeholder="Paste YouTube link (youtube.com or youtu.be)..."
                  className="jt-input w-full rounded-lg py-2 pr-3 pl-8 text-xs"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={ytBusy || !ytUrl.trim()}
                  className={main}
                >
                  {ytBusy ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Converting...</span>
                    </>
                  ) : (
                    <span>Import</span>
                  )}
                </button>
                {ytBusy && (
                  <button
                    type="button"
                    className={quiet}
                    onClick={() => {
                      ytAbort.current?.abort();
                      setYtBusy(false);
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}

          {ytBusy && !ytOpen && (
            <div className="mt-2.5 flex items-center gap-3 text-xs text-ink-muted">
              <span>Downloading audio from YouTube, then splitting starts automatically...</span>
              <button
                type="button"
                className="cursor-pointer font-semibold text-ink underline"
                onClick={() => {
                  ytAbort.current?.abort();
                  setYtBusy(false);
                }}
              >
                Cancel
              </button>
            </div>
          )}

          <input
            ref={input}
            type="file"
            accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg"
            className="sr-only"
            tabIndex={-1}
            aria-label="Your recording of this song"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void split(file);
            }}
          />
        </div>
      ) : (
        <div className="min-w-0">
          <h3 className="mk-big mk">Split on your computer first</h3>
          <p className="mt-2 max-w-prose text-sm text-ink-muted">
            Splitting a song requires a PC with Chrome or Edge. Once split on your computer, click{" "}
            <strong className="text-ink">Sync to Phone</strong> and it will play right here on your phone
            with Guitar, Guitar Stereo &amp; Vocals controls.
          </p>
        </div>
      )}
    </div>
  );
}

function Player({
  recording,
  artist,
  song,
  initialSynced,
  onSyncedChange,
  onForget,
  onOpenScale,
}: {
  recording: Recording;
  artist: string;
  song: string;
  initialSynced: boolean;
  onSyncedChange: (synced: boolean) => void;
  onForget: () => void;
  onOpenScale: (root: number, scaleId: string) => void;
}) {
  const { duration, stems } = recording;
  const [heard, setHeard] = useState(recording.heard);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [levels, setLevels] = useState(START);
  const [guitarStereo, setGuitarStereo] = useState<GuitarStereoMode>("full");
  const [editing, setEditing] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [syncing, setSyncing] = useState<{ label: string; pct: number } | null>(null);
  const [syncErr, setSyncErr] = useState<string | null>(null);
  const [synced, setSynced] = useState(initialSynced);
  const player = useRef<StemPlayer | null>(null);
  const grid = useRef<HTMLOListElement>(null);

  useEffect(() => {
    setSynced(initialSynced);
  }, [initialSynced]);

  const handleSyncToPhone = async () => {
    if (syncing) return;
    setSyncErr(null);
    setSyncing({ label: "Preparing...", pct: 0.05 });
    try {
      await syncRecordingToCloud(
        { ...recording, heard },
        artist,
        song,
        (label, pct) => setSyncing({ label, pct })
      );
      setSynced(true);
      onSyncedChange(true);
    } catch (err) {
      setSyncErr(err instanceof Error ? err.message : "Could not sync to cloud.");
    } finally {
      setSyncing(null);
    }
  };

  const handleUnsyncCloud = async () => {
    setSyncErr(null);
    try {
      await deleteCloudRecording(recording.id);
      setSynced(false);
      onSyncedChange(false);
    } catch {
      setSyncErr("Could not remove cloud copy.");
    }
  };

  useEffect(() => {
    const p = new StemPlayer(recording);
    STEMS.forEach((stem) => p.level(stem, START[stem]));
    p.onEnd = () => setPlaying(false);
    player.current = p;
    return () => p.dispose();
    // De opname verandert niet; alleen de akkoorden erbij, en die kent de speler niet
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stems]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      // Tien keer per seconde is genoeg om mee te lezen
      const now = player.current?.time ?? 0;
      setAt((old) => (Math.abs(now - old) > 0.09 ? now : old));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const toggle = () => {
    const p = player.current;
    if (!p) return;
    if (p.playing) {
      p.stop();
      setAt(p.time);
    } else void p.play();
    setPlaying(p.playing);
  };
  const seek = (to: number) => {
    player.current?.seek(to);
    setAt(to);
  };

  const onSpace = useRef(toggle);
  onSpace.current = toggle;
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input:not([type=range]), textarea, select, button, [contenteditable=true]")) return;
      e.preventDefault();
      onSpace.current();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  const save = (next: Recording["heard"]) => {
    setHeard(next);
    keepRecording({ ...recording, heard: next }).then(
      () => setSaveError(false),
      () => setSaveError(true)
    );
  };

  const { bars, barTimes } = heard;
  const style = useMemo(
    () =>
      chartToStyle(
        { artist, song, ...heard, groove: "rock", parts: [{ name: "Song", bars: heard.bars.join(" | ") }] },
        null
      ),
    [artist, song, heard]
  );
  const bar = barTimes.findLastIndex((t) => t <= at + 0.05);
  const chords = bars[bar]?.split(" ") ?? [];
  const inBar = (at - barTimes[bar]) / (barTimes[bar + 1] - barTimes[bar]);
  const chord = chords[Math.min(chords.length - 1, Math.floor(inBar * chords.length))];

  // Het blad schuift zelf mee, zonder de pagina te verspringen
  useEffect(() => {
    const list = grid.current;
    const cell = list?.children[bar] as HTMLElement | undefined;
    if (!list || !cell || !playing) return;
    const top = cell.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + cell.offsetHeight > list.scrollTop + list.clientHeight) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      list.scrollTo({ top: top - 8, behavior: calm ? "auto" : "smooth" });
    }
  }, [bar, playing]);

  const laterBeat = () => {
    const beats = heard.meter === "3/4" ? 3 : 4;
    const long = barTimes.map((t, i) => (i < bars.length ? barTimes[i + 1] - t : t - barTimes[i - 1]));
    // Voorbij een hele maat begint het opnieuw, anders schuiven de akkoorden een maat op
    const shift = barTimes[0] + long[0] / beats > long[0] * 0.95 ? 1 / beats - 1 : 1 / beats;
    save({ ...heard, barTimes: barTimes.map((t, i) => t + long[i] * shift) });
  };

  return (
    <div className="mt-6 space-y-8">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="button" className={main} onClick={toggle}>
          {playing ? <Square className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
          {playing ? "Stop" : "Play along"}
        </button>
        <label className="flex min-w-56 flex-1 items-center gap-3 text-sm tabular-nums text-ink-muted">
          <span className="sr-only">Place in the song</span>
          {clock(at)}
          <input
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={at}
            aria-valuetext={`${clock(at)} of ${clock(duration)}`}
            onChange={(e) => seek(Number(e.target.value))}
            className="min-w-0 flex-1 accent-red-600"
          />
          {clock(duration)}
        </label>
      </div>

      <div className="grid gap-8 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div className="rec-mixer" role="group" aria-label="How loud everyone plays">
          {STEMS.map((stem) => (
            <label key={stem} data-off={levels[stem] === 0 || undefined}>
              <span className="mk">{LABELS[stem]}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={levels[stem]}
                aria-label={LABELS[stem]}
                aria-valuetext={levels[stem] === 0 ? "Off" : `${Math.round(levels[stem] * 100)}%`}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  setLevels({ ...levels, [stem]: value });
                  player.current?.level(stem, value);
                }}
                className="min-w-0 accent-red-600"
              />
              <small>{levels[stem] === 0 ? (stem === "guitar" ? "You" : "Off") : `${Math.round(levels[stem] * 100)}`}</small>
            </label>
          ))}

          {/* Real-time Stereo Focus op het Guitar-spoor (Rhythm L/R vs Lead Center) */}
          <div className="mt-2 border-t border-ink/10 pt-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-ink-muted">
              <span className="font-mono font-semibold tracking-wider uppercase">
                Guitar Stereo
              </span>
              <span className="font-mono text-[10px]">
                {guitarStereo === "full"
                  ? "Full stereo"
                  : guitarStereo === "sides"
                    ? "L/R Rhythm (no center)"
                    : guitarStereo === "center"
                      ? "Center Lead only"
                      : guitarStereo === "left"
                        ? "Left guitar only"
                        : "Right guitar only"}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {(
                [
                  { id: "full", label: "Full" },
                  { id: "sides", label: "Sides" },
                  { id: "center", label: "Mid" },
                  { id: "left", label: "L" },
                  { id: "right", label: "R" },
                ] as Array<{ id: GuitarStereoMode; label: string }>
              ).map((opt) => {
                const active = guitarStereo === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setGuitarStereo(opt.id);
                      player.current?.guitarStereo(opt.id);
                      if (opt.id !== "full" && levels.guitar === 0) {
                        const next = { ...levels, guitar: 0.8 };
                        setLevels(next);
                        player.current?.level("guitar", 0.8);
                      }
                    }}
                    className={`cursor-pointer rounded-md border py-1 font-mono text-[11px] font-bold transition-colors ${
                      active
                        ? "border-red-600 bg-red-800 text-white"
                        : "border-ink/15 text-ink-muted hover:border-ink/35 hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="rec-now">
          <strong>{chord ?? bars[0]}</strong>
          <p className="text-sm text-ink-muted">
            {bar < 0 ? (
              "The first chord"
            ) : bars[bar + 1] ? (
              <>
                Next bar: <b className="text-ink">{bars[bar + 1]}</b>
              </>
            ) : (
              "Last bar"
            )}
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            {noteName(heard.key, style.flats)} {heard.mode}, {heard.bpm} BPM, {heard.meter}
          </p>
        </div>
      </div>

      {editing ? (
        <ChordEditor
          heard={heard}
          onCancel={() => setEditing(false)}
          onSave={(next) => {
            setEditing(false);
            save({ ...heard, bars: next });
          }}
        />
      ) : (
        <div>
          <ol ref={grid} className="rec-bars" aria-label="Chords per bar">
            {bars.map((name, i) => (
              <li key={i}>
                <button
                  type="button"
                  aria-current={i === bar || undefined}
                  aria-label={`Bar ${i + 1}, ${name}, play from ${clock(barTimes[i])}`}
                  onClick={() => seek(barTimes[i])}
                >
                  {name}
                </button>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" className={quiet} onClick={() => setEditing(true)}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit chords
            </button>
            <button type="button" className={quiet} onClick={laterBeat}>
              Bars start a beat later
            </button>
            <p className="text-sm text-ink-muted">Heard from your recording, so fix what sounds wrong.</p>
          </div>
          {saveError && (
            <p className="mt-2 text-sm font-semibold text-ink" role="alert">
              Your change could not be saved on this device.
            </p>
          )}
        </div>
      )}

      <div>
        <h3 className="mk">To solo over it</h3>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {style.recommendedScales.map((rec) => {
            const root = (heard.key + (rec.rootOffset ?? 0)) % 12;
            return (
              <button
                key={`${rec.scaleId}-${rec.label}`}
                type="button"
                className={quiet}
                onClick={() => onOpenScale(root, rec.scaleId)}
              >
                {noteName(root, style.flats)} {rec.label}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2 border-t border-ink/10 pt-5">
        <div className="flex flex-wrap items-center gap-2.5">
          {synced ? (
            <>
              <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 text-sm font-semibold text-emerald-400">
                <Check className="h-4 w-4" aria-hidden="true" />
                Synced to Phone
              </span>
              <button
                type="button"
                className={quiet}
                disabled={Boolean(syncing)}
                onClick={() => void handleSyncToPhone()}
                title="Re-upload updated chords & audio to Supabase"
              >
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                {syncing ? `${syncing.label} ${Math.round(syncing.pct * 100)}%` : "Update cloud"}
              </button>
              <button
                type="button"
                className={quiet}
                disabled={Boolean(syncing)}
                onClick={() => void handleUnsyncCloud()}
              >
                <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
                Remove from phone
              </button>
            </>
          ) : (
            <button
              type="button"
              className={quiet}
              disabled={Boolean(syncing)}
              onClick={() => void handleSyncToPhone()}
            >
              {syncing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>
                    {syncing.label} {Math.round(syncing.pct * 100)}%
                  </span>
                </>
              ) : (
                <>
                  <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sync to Phone</span>
                </>
              )}
            </button>
          )}

          {forgetting ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-1 text-sm text-ink">Remove the split song and its chords from this computer?</p>
              <button type="button" className={quiet} onClick={onForget}>
                Remove
              </button>
              <button type="button" className={quiet} onClick={() => setForgetting(false)}>
                Keep it
              </button>
            </div>
          ) : (
            <button type="button" className={quiet} onClick={() => setForgetting(true)}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Remove from PC
            </button>
          )}
        </div>
        {syncErr && (
          <p className="text-sm font-semibold text-red-400" role="alert">
            {syncErr}
          </p>
        )}
      </div>
    </div>
  );
}

const CLOUD_LABELS: Record<CloudStem, string> = {
  guitar: "Guitar",
  vocals: "Vocals",
  band: "Band",
};

function CloudPlayer({
  recording,
  artist,
  song,
  onOpenScale,
  onRemoveFromCloud,
}: {
  recording: CachedCloudRecording;
  artist: string;
  song: string;
  onOpenScale: (root: number, scaleId: string) => void;
  onRemoveFromCloud: () => Promise<void>;
}) {
  const { duration, heard } = recording;
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [levels, setLevels] = useState<Record<CloudStem, number>>({
    guitar: 0,
    vocals: 1,
    band: 1,
  });
  const [guitarStereo, setGuitarStereo] = useState<GuitarStereoMode>("full");
  const [removing, setRemoving] = useState(false);
  const player = useRef<CloudStemPlayer | null>(null);
  const grid = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const p = new CloudStemPlayer(recording);
    p.level("guitar", 0);
    p.level("vocals", 1);
    p.level("band", 1);
    p.onEnd = () => {
      setPlaying(false);
      setAt(0);
    };
    player.current = p;
    return () => {
      p.dispose();
      player.current = null;
    };
  }, [recording]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      setAt(player.current?.time ?? 0);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const toggle = () => {
    const p = player.current;
    if (!p) return;
    if (playing) {
      p.stop();
      setPlaying(false);
    } else {
      setPlaying(true);
      void p.play();
    }
  };

  const seek = (to: number) => {
    setAt(to);
    player.current?.seek(to);
  };

  const { bars, barTimes } = heard;
  const style = useMemo(
    () =>
      chartToStyle(
        { artist, song, ...heard, groove: "rock", parts: [{ name: "Song", bars: heard.bars.join(" | ") }] },
        null
      ),
    [artist, song, heard]
  );
  const bar = barTimes.findLastIndex((t) => t <= at + 0.05);
  const chords = bars[bar]?.split(" ") ?? [];
  const inBar = (at - barTimes[bar]) / (barTimes[bar + 1] - barTimes[bar]);
  const chord = chords[Math.min(chords.length - 1, Math.floor(inBar * chords.length))];

  useEffect(() => {
    const list = grid.current;
    const cell = list?.children[bar] as HTMLElement | undefined;
    if (!list || !cell || !playing) return;
    const top = cell.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + cell.offsetHeight > list.scrollTop + list.clientHeight) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      list.scrollTo({ top: top - 8, behavior: calm ? "auto" : "smooth" });
    }
  }, [bar, playing]);

  return (
    <div className="mt-6 space-y-8">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="button" className={main} onClick={toggle}>
          {playing ? <Square className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
          {playing ? "Stop" : "Play along"}
        </button>
        <label className="flex min-w-56 flex-1 items-center gap-3 text-sm tabular-nums text-ink-muted">
          <span className="sr-only">Place in the song</span>
          {clock(at)}
          <input
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={at}
            aria-valuetext={`${clock(at)} of ${clock(duration)}`}
            onChange={(e) => seek(Number(e.target.value))}
            className="min-w-0 flex-1 accent-red-600"
          />
          {clock(duration)}
        </label>
      </div>

      <div className="grid gap-8 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div className="rec-mixer" role="group" aria-label="How loud everyone plays">
          {CLOUD_STEMS.map((stem) => (
            <label key={stem} data-off={levels[stem] === 0 || undefined}>
              <span className="mk">{CLOUD_LABELS[stem]}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={levels[stem]}
                aria-label={CLOUD_LABELS[stem]}
                aria-valuetext={levels[stem] === 0 ? "Off" : `${Math.round(levels[stem] * 100)}%`}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  setLevels({ ...levels, [stem]: value });
                  player.current?.level(stem, value);
                }}
                className="min-w-0 accent-red-600"
              />
              <small>
                {levels[stem] === 0 ? (stem === "guitar" ? "You" : "Off") : `${Math.round(levels[stem] * 100)}`}
              </small>
            </label>
          ))}

          {/* Real-time Stereo Focus op het Guitar-spoor (werkt ook op iPhone!) */}
          <div className="mt-2 border-t border-ink/10 pt-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-ink-muted">
              <span className="font-mono font-semibold tracking-wider uppercase">
                Guitar Stereo
              </span>
              <span className="font-mono text-[10px]">
                {guitarStereo === "full"
                  ? "Full stereo"
                  : guitarStereo === "sides"
                    ? "L/R Rhythm (no center)"
                    : guitarStereo === "center"
                      ? "Center Lead only"
                      : guitarStereo === "left"
                        ? "Left guitar only"
                        : "Right guitar only"}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {(
                [
                  { id: "full", label: "Full" },
                  { id: "sides", label: "Sides" },
                  { id: "center", label: "Mid" },
                  { id: "left", label: "L" },
                  { id: "right", label: "R" },
                ] as Array<{ id: GuitarStereoMode; label: string }>
              ).map((opt) => {
                const active = guitarStereo === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setGuitarStereo(opt.id);
                      player.current?.guitarStereo(opt.id);
                      if (opt.id !== "full" && levels.guitar === 0) {
                        const next = { ...levels, guitar: 0.8 };
                        setLevels(next);
                        player.current?.level("guitar", 0.8);
                      }
                    }}
                    className={`cursor-pointer rounded-md border py-1 font-mono text-[11px] font-bold transition-colors ${
                      active
                        ? "border-red-600 bg-red-800 text-white"
                        : "border-ink/15 text-ink-muted hover:border-ink/35 hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="rec-now">
          <strong>{chord ?? bars[0]}</strong>
          <p className="text-sm text-ink-muted">
            {bar < 0 ? (
              "The first chord"
            ) : bars[bar + 1] ? (
              <>
                Next bar: <b className="text-ink">{bars[bar + 1]}</b>
              </>
            ) : (
              "Last bar"
            )}
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            {noteName(heard.key, style.flats)} {heard.mode}, {heard.bpm} BPM, {heard.meter}
          </p>
        </div>
      </div>

      <div>
        <ol ref={grid} className="rec-bars" aria-label="Chords per bar">
          {bars.map((name, i) => (
            <li key={i}>
              <button
                type="button"
                aria-current={i === bar || undefined}
                aria-label={`Bar ${i + 1}, ${name}, play from ${clock(barTimes[i])}`}
                onClick={() => seek(barTimes[i])}
              >
                {name}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div>
        <h3 className="mk">To solo over it</h3>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {style.recommendedScales.map((rec) => {
            const root = (heard.key + (rec.rootOffset ?? 0)) % 12;
            return (
              <button
                key={`${rec.scaleId}-${rec.label}`}
                type="button"
                className={quiet}
                onClick={() => onOpenScale(root, rec.scaleId)}
              >
                {noteName(root, style.flats)} {rec.label}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 border-t border-ink/10 pt-5">
        <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-400">
          <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
          Synced &amp; cached on device
        </span>
        <button
          type="button"
          className={quiet}
          disabled={removing}
          onClick={async () => {
            setRemoving(true);
            await onRemoveFromCloud();
            setRemoving(false);
          }}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          {removing ? "Removing..." : "Remove from cloud"}
        </button>
      </div>
    </div>
  );
}

function ChordEditor({
  heard,
  onSave,
  onCancel,
}: {
  heard: Recording["heard"];
  onSave: (bars: string[]) => void;
  onCancel: () => void;
}) {
  const [bars, setBars] = useState(heard.bars);
  const wrong = bars.map((b) => {
    const read = parseBars(b, heard.key);
    return read.unknown.length > 0 || read.bars.length !== 1;
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!wrong.includes(true)) onSave(bars.map((b) => b.trim().replace(/\s+/g, " ")));
      }}
    >
      <p id="rec-edit" className="mb-3 max-w-prose text-sm text-ink-muted">
        Two chords in one bar get a space between them, like C Bb. A chord starts with a capital, like F#m7.
      </p>
      <ol className="rec-bars">
        {bars.map((b, i) => (
          <li key={i}>
            <input
              className="jt-input"
              value={b}
              aria-label={`Bar ${i + 1}`}
              aria-describedby="rec-edit"
              aria-invalid={wrong[i]}
              maxLength={40}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(e) => setBars(bars.map((old, n) => (n === i ? e.target.value : old)))}
            />
          </li>
        ))}
      </ol>
      {wrong.includes(true) && (
        <p className="mt-2 text-sm font-semibold text-ink" role="alert">
          Bar {wrong.indexOf(true) + 1} can&apos;t be read yet.
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <button type="submit" className={main} disabled={wrong.includes(true)}>
          Save chords
        </button>
        <button type="button" className={`${quiet} min-h-11`} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
