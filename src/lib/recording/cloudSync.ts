import { Mp3Encoder } from "@breezystack/lamejs";
import type { Heard } from "./listen";
import { RATE, Unpacker, type Packed } from "./opus";
import type { GuitarStereoMode } from "./player";
import { RECORDINGS_CHANGED, type Recording } from "./store";

export type CloudStem = "guitar" | "vocals" | "band";
export const CLOUD_STEMS: readonly CloudStem[] = ["guitar", "vocals", "band"];

export interface CloudSongMeta {
  id: string;
  slug: string;
  artist: string;
  song: string;
  duration: number;
  syncedAt: string;
}

export interface CachedCloudRecording {
  id: string;
  artist: string;
  song: string;
  duration: number;
  heard: Heard;
  stems: Record<CloudStem, Blob>;
  syncedAt?: string;
  lastUsedAt: number;
}

// =========================================================================
// 1. LOCAL PHONE CACHE (IndexedDB with automatic 15-song LRU cap ~150 MB)
// =========================================================================
const CACHE_DB = "jtone_cloud_cache_v1";
const CACHE_STORE = "songs";
const MAX_CACHED_SONGS = 15;

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(CACHE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(CACHE_STORE)) {
        req.result.createObjectStore(CACHE_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function runCache<T>(
  mode: IDBTransactionMode,
  act: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openCacheDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, mode);
      const req = act(tx.objectStore(CACHE_STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? req.error);
    });
  } finally {
    db.close();
  }
}

export async function getCachedCloudRecording(
  id: string
): Promise<CachedCloudRecording | undefined> {
  try {
    const found = await runCache<CachedCloudRecording | undefined>("readonly", (s) =>
      s.get(id)
    );
    if (found) {
      // Touch lastUsedAt for LRU eviction
      void runCache("readwrite", (s) => s.put({ ...found, lastUsedAt: Date.now() })).catch(
        () => {}
      );
    }
    return found;
  } catch {
    return undefined;
  }
}

export async function putCachedCloudRecording(
  entry: CachedCloudRecording
): Promise<void> {
  try {
    await runCache("readwrite", (s) => s.put(entry));
    // Enforce LRU cap so phone storage never fills up
    const all = await runCache<CachedCloudRecording[]>("readonly", (s) => s.getAll());
    if (all.length > MAX_CACHED_SONGS) {
      all.sort((a, b) => (a.lastUsedAt ?? 0) - (b.lastUsedAt ?? 0));
      const toEvict = all.slice(0, all.length - MAX_CACHED_SONGS);
      for (const old of toEvict) {
        await runCache("readwrite", (s) => s.delete(old.id));
      }
    }
  } catch {
    // Best-effort cache
  }
}

export async function forgetCachedCloudRecording(id: string): Promise<void> {
  await runCache("readwrite", (s) => s.delete(id)).catch(() => {});
}

// =========================================================================
// 2. CLOUD MANIFEST & DOWNLOAD (works on iPhone, PC, everywhere)
// =========================================================================
export async function listCloudSongs(): Promise<{
  enabled: boolean;
  songs: CloudSongMeta[];
}> {
  try {
    const res = await fetch("/api/recordings/cloud", { cache: "no-store" });
    if (!res.ok) return { enabled: false, songs: [] };
    const data = (await res.json()) as { enabled?: boolean; songs?: CloudSongMeta[] };
    return { enabled: Boolean(data.enabled), songs: data.songs ?? [] };
  } catch {
    return { enabled: false, songs: [] };
  }
}

export async function fetchCloudRecording(
  id: string,
  onProgress?: (pct: number) => void,
  expectedSyncedAt?: string
): Promise<CachedCloudRecording | null> {
  const cached = await getCachedCloudRecording(id);
  if (
    cached &&
    (!expectedSyncedAt || (cached.syncedAt && cached.syncedAt === expectedSyncedAt))
  ) {
    onProgress?.(1);
    return cached;
  }

  onProgress?.(0.08);
  const res = await fetch(`/api/recordings/cloud?id=${encodeURIComponent(id)}`, {
    cache: "no-store",
  });
  if (!res.ok) return null;

  const data = (await res.json()) as {
    meta: {
      id: string;
      artist: string;
      song: string;
      duration: number;
      heard: Heard;
      syncedAt?: string;
    };
    urls: Record<CloudStem, string>;
  };

  onProgress?.(0.2);
  let doneCount = 0;
  const downloadBlob = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Download failed (HTTP ${r.status})`);
    const b = await r.blob();
    doneCount++;
    onProgress?.(0.2 + (doneCount / 3) * 0.75);
    return b;
  };

  const [guitar, vocals, band] = await Promise.all([
    downloadBlob(data.urls.guitar),
    downloadBlob(data.urls.vocals),
    downloadBlob(data.urls.band),
  ]);

  const entry: CachedCloudRecording = {
    id: data.meta.id,
    artist: data.meta.artist,
    song: data.meta.song,
    duration: data.meta.duration,
    heard: data.meta.heard,
    stems: { guitar, vocals, band },
    syncedAt: data.meta.syncedAt ?? expectedSyncedAt,
    lastUsedAt: Date.now(),
  };

  await putCachedCloudRecording(entry);
  onProgress?.(1);
  return entry;
}

export async function deleteCloudRecording(id: string): Promise<void> {
  await Promise.all([
    fetch(`/api/recordings/cloud?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
    forgetCachedCloudRecording(id),
  ]);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(RECORDINGS_CHANGED));
  }
}

// =========================================================================
// 3. PC -> CLOUD ENCODE & UPLOAD (3 iPhone-proof MP3 stems)
// =========================================================================
async function unpackFullStem(
  packed: Packed,
  totalSamples: number
): Promise<{ left: Float32Array; right: Float32Array }> {
  const bytes = new Uint8Array(await packed.data.arrayBuffer());
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  let decodeError: unknown = null;
  const totalPackets = packed.offsets.length - 1;
  const unpacker = new Unpacker(
    bytes,
    packed.offsets,
    0,
    (at, l, r) => {
      if (at >= totalSamples) return;
      const start = Math.max(0, -at);
      const dest = Math.max(0, at);
      const count = Math.min(l.length - start, totalSamples - dest);
      if (count > 0) {
        left.set(l.subarray(start, start + count), dest);
        right.set(r.subarray(start, start + count), dest);
      }
    },
    (err) => {
      decodeError = err;
    }
  );

  try {
    // Feed in paced batches so the WebCodecs decoder queue never overflows
    const step = 200;
    for (let p = 0; p < totalPackets && !decodeError; p += step) {
      unpacker.until(Math.min(totalPackets - 1, p + step - 1));
      while (unpacker.queueSize > 60 && !decodeError) {
        await new Promise((r) => setTimeout(r, 4));
      }
    }
    if (!decodeError) {
      await unpacker.flush();
    }
    if (decodeError) throw decodeError;
  } finally {
    unpacker.close();
  }

  return { left, right };
}

function floatToInt16(src: Float32Array): Int16Array {
  const out = new Int16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const s = Math.max(-1, Math.min(1, src[i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

function encodeMp3Blob(
  left: Float32Array,
  right: Float32Array | null,
  sampleRate: number,
  kbps: number
): Blob {
  const channels = right ? 2 : 1;
  const encoder = new Mp3Encoder(channels, sampleRate, kbps);
  const l16 = floatToInt16(left);
  const r16 = right ? floatToInt16(right) : undefined;
  const blockSize = 1152;
  const chunks: Uint8Array<ArrayBuffer>[] = [];

  for (let i = 0; i < l16.length; i += blockSize) {
    const lChunk = l16.subarray(i, i + blockSize);
    const rChunk = r16 ? r16.subarray(i, i + blockSize) : undefined;
    const mp3buf = encoder.encodeBuffer(lChunk, rChunk);
    if (mp3buf.length > 0) {
      chunks.push(new Uint8Array(mp3buf));
    }
  }
  const end = encoder.flush();
  if (end.length > 0) {
    chunks.push(new Uint8Array(end));
  }
  return new Blob(chunks, { type: "audio/mpeg" });
}

export async function syncRecordingToCloud(
  recording: Recording,
  artist: string,
  song: string,
  onProgress?: (label: string, pct: number) => void
): Promise<void> {
  const totalSamples = Math.ceil(recording.duration * RATE);

  onProgress?.("Unpacking stems...", 0.1);
  const [guitar, vocals, drums, bass, rest] = await Promise.all([
    unpackFullStem(recording.stems.guitar, totalSamples),
    unpackFullStem(recording.stems.vocals, totalSamples),
    unpackFullStem(recording.stems.drums, totalSamples),
    unpackFullStem(recording.stems.bass, totalSamples),
    unpackFullStem(recording.stems.rest, totalSamples),
  ]);

  // Mix drums + bass + rest into stereo band stem
  const bandL = new Float32Array(totalSamples);
  const bandR = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    bandL[i] = Math.max(-1, Math.min(1, drums.left[i] + bass.left[i] + rest.left[i]));
    bandR[i] = Math.max(-1, Math.min(1, drums.right[i] + bass.right[i] + rest.right[i]));
  }

  // Mono-sum vocals to save space (still super crisp!)
  const vocalsMono = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    vocalsMono[i] = (vocals.left[i] + vocals.right[i]) * 0.5;
  }

  onProgress?.("Encoding Guitar MP3...", 0.35);
  await new Promise((r) => setTimeout(r, 10));
  const guitarMp3 = encodeMp3Blob(guitar.left, guitar.right, RATE, 128);

  onProgress?.("Encoding Vocals MP3...", 0.5);
  await new Promise((r) => setTimeout(r, 10));
  const vocalsMp3 = encodeMp3Blob(vocalsMono, null, RATE, 96);

  onProgress?.("Encoding Band MP3...", 0.65);
  await new Promise((r) => setTimeout(r, 10));
  const bandMp3 = encodeMp3Blob(bandL, bandR, RATE, 128);

  onProgress?.("Requesting upload links...", 0.75);
  const prepRes = await fetch("/api/recordings/cloud", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "prepare",
      id: recording.id,
      artist,
      song,
      duration: recording.duration,
      heard: recording.heard,
    }),
  });
  if (!prepRes.ok) {
    const err = (await prepRes.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error || "Could not prepare cloud upload.");
  }
  const { uploadUrls } = (await prepRes.json()) as {
    uploadUrls: Record<CloudStem, string>;
  };

  onProgress?.("Uploading to Supabase...", 0.82);
  const uploadOne = async (url: string, blob: Blob) => {
    const r = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "audio/mpeg", "x-upsert": "true" },
      body: blob,
    });
    if (!r.ok) throw new Error(`Upload failed (HTTP ${r.status})`);
  };

  await Promise.all([
    uploadOne(uploadUrls.guitar, guitarMp3),
    uploadOne(uploadUrls.vocals, vocalsMp3),
    uploadOne(uploadUrls.band, bandMp3),
  ]);

  onProgress?.("Finishing sync...", 0.96);
  const commitRes = await fetch("/api/recordings/cloud", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "commit",
      id: recording.id,
      artist,
      song,
      duration: recording.duration,
    }),
  });
  if (!commitRes.ok) {
    throw new Error("Could not finalize cloud sync.");
  }

  onProgress?.("Synced!", 1);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(RECORDINGS_CHANGED));
  }
}

// =========================================================================
// 4. IPHONE-SAFE 3-STEM PLAYER (standard Web Audio API + Guitar Stereo Matrix)
// =========================================================================
const STEREO_MATRIX: Record<
  GuitarStereoMode,
  { ll: number; rl: number; lr: number; rr: number }
> = {
  full: { ll: 1, rl: 0, lr: 0, rr: 1 },
  sides: { ll: 0.78, rl: -0.78, lr: -0.78, rr: 0.78 },
  center: { ll: 0.55, rl: 0.55, lr: 0.55, rr: 0.55 },
  left: { ll: 0.9, rl: 0, lr: 0.9, rr: 0 },
  right: { ll: 0, rl: 0.9, lr: 0, rr: 0.9 },
};

export class CloudStemPlayer {
  onEnd: (() => void) | null = null;
  playing = false;
  private ctx: AudioContext | null = null;
  private buffers: Partial<Record<CloudStem, AudioBuffer>> = {};
  private gains = {} as Record<CloudStem, GainNode>;
  private inputs = {} as Record<CloudStem, AudioNode>;
  private guitarMatrix: { ll: GainNode; rl: GainNode; lr: GainNode; rr: GainNode } | null = null;
  private stereoMode: GuitarStereoMode = "full";
  private levels: Record<CloudStem, number> = { guitar: 0, vocals: 1, band: 1 };
  private sources: AudioBufferSourceNode[] = [];
  private from = 0;
  private startedAt = 0;
  private endTimer = 0;

  constructor(private recording: CachedCloudRecording) {}

  get time(): number {
    if (!this.playing || !this.ctx) return this.from;
    const played = Math.max(0, this.ctx.currentTime - this.startedAt);
    return Math.min(this.recording.duration, this.from + played);
  }

  level(stem: CloudStem, value: number) {
    this.levels[stem] = value;
    if (this.ctx && this.gains[stem]) {
      this.gains[stem].gain.setTargetAtTime(value ** 2, this.ctx.currentTime, 0.02);
    }
  }

  guitarStereo(mode: GuitarStereoMode) {
    this.stereoMode = mode;
    if (!this.ctx || !this.guitarMatrix) return;
    const m = STEREO_MATRIX[mode];
    const now = this.ctx.currentTime;
    this.guitarMatrix.ll.gain.setTargetAtTime(m.ll, now, 0.02);
    this.guitarMatrix.rl.gain.setTargetAtTime(m.rl, now, 0.02);
    this.guitarMatrix.lr.gain.setTargetAtTime(m.lr, now, 0.02);
    this.guitarMatrix.rr.gain.setTargetAtTime(m.rr, now, 0.02);
  }

  private async ensureReady(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      for (const stem of CLOUD_STEMS) {
        const gain = ctx.createGain();
        gain.gain.value = (this.levels[stem] ?? 1) ** 2;
        gain.connect(ctx.destination);
        this.gains[stem] = gain;

        if (stem === "guitar") {
          const splitter = ctx.createChannelSplitter(2);
          const merger = ctx.createChannelMerger(2);
          const m = STEREO_MATRIX[this.stereoMode];
          const ll = ctx.createGain();
          const rl = ctx.createGain();
          const lr = ctx.createGain();
          const rr = ctx.createGain();
          ll.gain.value = m.ll;
          rl.gain.value = m.rl;
          lr.gain.value = m.lr;
          rr.gain.value = m.rr;

          splitter.connect(ll, 0);
          splitter.connect(lr, 0);
          splitter.connect(rl, 1);
          splitter.connect(rr, 1);

          ll.connect(merger, 0, 0);
          rl.connect(merger, 0, 0);
          lr.connect(merger, 0, 1);
          rr.connect(merger, 0, 1);

          merger.connect(gain);
          this.guitarMatrix = { ll, rl, lr, rr };
          this.inputs[stem] = splitter;
        } else {
          this.inputs[stem] = gain;
        }
      }
    }

    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }

    const ctx = this.ctx;
    await Promise.all(
      CLOUD_STEMS.map(async (stem) => {
        if (!this.buffers[stem]) {
          const arr = await this.recording.stems[stem].arrayBuffer();
          this.buffers[stem] = await ctx.decodeAudioData(arr.slice(0));
        }
      })
    );

    return ctx;
  }

  async play(from = this.from) {
    this.haltSources();
    this.from = from >= this.recording.duration - 0.3 ? 0 : Math.max(0, from);
    this.playing = true;
    const ctx = await this.ensureReady();
    if (!this.playing) return;

    const startAt = ctx.currentTime + 0.04;
    this.startedAt = startAt;

    const created: AudioBufferSourceNode[] = [];
    for (const stem of CLOUD_STEMS) {
      const buf = this.buffers[stem];
      if (!buf) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.inputs[stem]);
      src.start(startAt, Math.min(this.from, Math.max(0, buf.duration - 0.05)));
      created.push(src);
    }
    this.sources = created;

    const remainingMs = Math.max(100, (this.recording.duration - this.from) * 1000);
    this.endTimer = window.setTimeout(() => {
      if (!this.playing) return;
      this.stop();
      this.from = 0;
      this.onEnd?.();
    }, remainingMs);
  }

  private haltSources() {
    window.clearTimeout(this.endTimer);
    for (const s of this.sources) {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.sources = [];
  }

  stop() {
    this.from = this.time;
    this.playing = false;
    this.haltSources();
  }

  seek(to: number) {
    const at = Math.min(Math.max(0, to), Math.max(0, this.recording.duration - 0.5));
    if (this.playing) return void this.play(at);
    this.from = at;
  }

  dispose() {
    this.stop();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
