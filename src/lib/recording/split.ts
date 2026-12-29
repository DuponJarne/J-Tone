import { type Heard, LISTEN_RATE, type Listening } from "./listen";
import { RATE, canPack, pack } from "./opus";
import { type Recording, STEMS, type Stem, keepRecording } from "./store";

/** Moet bij de versie passen waarmee `unblend` gebouwd is. */
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.26.0/dist/";
const SOURCE_RATE = 44100;
/** Zes losse sporen van een langer nummer passen niet in het geheugen van een tabblad. */
export const MAX_MINUTES = 12;

export type SplitStep = "download" | "prepare" | "split" | "listen";
export type OnStep = (step: SplitStep, done: number) => void;

/** Fout die we zo aan de gebruiker kunnen tonen. */
export class SplitError extends Error {}

export type Model = "bs_roformer_sw" | "htdemucs_6s";

/** Eenmalige download in MB; daarna staat het model in de browser. */
export const MODEL_MB: Record<Model, number> = { bs_roformer_sw: 351, htdemucs_6s: 56 };

/** Het beste model dat dit toestel aankan, of null als splitsen hier niet lukt. */
export async function pickModel(): Promise<Model | null> {
  if (window.matchMedia("(pointer: coarse) and (hover: none)").matches) return null;
  const { gpu } = navigator as { gpu?: { requestAdapter(o: object): Promise<{ features: Set<string> } | null> } };
  const adapter = await gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  if (!adapter || !(await canPack())) return null;
  // Haalt de gitaar er het zuiverst uit, maar rekent met halve getallen en die kent niet elke kaart
  return adapter.features.has("shader-f16") ? "bs_roformer_sw" : "htdemucs_6s";
}

async function resample(buffer: AudioBuffer, rate: number, channels: number) {
  const ctx = new OfflineAudioContext(channels, Math.max(1, Math.ceil(buffer.duration * rate)), rate);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start();
  return ctx.startRendering();
}

async function read(file: File) {
  try {
    return await new OfflineAudioContext(2, 1, SOURCE_RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new SplitError("This file can't be opened. Try an mp3, m4a, wav or flac.");
  }
}

function hear(input: Listening, hint?: Heard["meter"]) {
  return new Promise<Heard>((resolve, reject) => {
    const worker = new Worker(new URL("./listen.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<Heard>) => (worker.terminate(), resolve(e.data));
    worker.onerror = (e) => (worker.terminate(), reject(new Error(e.message)));
    worker.postMessage({ ...input, hint }, [input.harmony.buffer, input.bass.buffer, input.drums.buffer]);
  });
}

/** Haalt een opname uit elkaar, luistert naar de akkoorden en bewaart alles op dit toestel. */
export async function splitSong(
  id: string,
  file: File,
  onStep: OnStep,
  signal: AbortSignal,
  hint?: Heard["meter"],
  preferredModel?: Model
): Promise<Recording> {
  const bestAvailable = await pickModel();
  if (!bestAvailable) throw new SplitError("This device can't split songs.");
  const model: Model =
    preferredModel === "htdemucs_6s"
      ? "htdemucs_6s"
      : preferredModel === "bs_roformer_sw" && bestAvailable === "bs_roformer_sw"
        ? "bs_roformer_sw"
        : bestAvailable;
  onStep("prepare", 0);
  const song = await read(file);
  const { duration } = song;
  if (duration > MAX_MINUTES * 60) throw new SplitError(`Songs can be ${MAX_MINUTES} minutes at most.`);
  if (duration < 10) throw new SplitError("This recording is too short.");
  signal.throwIfAborted();

  const { Separator } = await import("unblend");
  const load = (name: Model) =>
    Separator.load(name, {
      precision: "fp16",
      wasmPaths: ORT,
      signal,
      onProgress: (phase, loaded, total, source) =>
        phase === "download" && source === "network" ? onStep("download", loaded / total) : onStep("prepare", 0),
    });
  const separate = async (name: Model) => {
    const separator = await load(name);
    try {
      return await separator.separate(song, {
        shifts: 0,
        signal,
        onProgress: (p) => onStep("split", p.fraction),
      });
    } finally {
      await separator.unload().catch(() => {});
    }
  };
  const { stems: raw } = await separate(model).catch((err) => {
    if (signal.aborted || model === "htdemucs_6s") throw err;
    console.warn("The best model did not run, using the lighter one:", err);
    return separate("htdemucs_6s");
  });

  onStep("listen", 0);
  const stems = {} as Recording["stems"];
  const mono = {} as Record<Stem, Float32Array<ArrayBuffer>>;
  for (const [n, stem] of STEMS.entries()) {
    signal.throwIfAborted();
    const parts = stem === "rest" ? ["other", "piano"] : [stem];
    const buffer = new AudioBuffer({ length: song.length, numberOfChannels: 2, sampleRate: SOURCE_RATE });
    for (const ch of [0, 1]) {
      const out = buffer.getChannelData(ch);
      for (const part of parts) {
        const from = raw[part];
        for (let i = 0; i < out.length; i++) out[i] += from[i * 2 + ch];
      }
    }
    // Meteen loslaten: elk spoor weegt zo'n 20 MB per minuut
    parts.forEach((part) => delete raw[part]);
    stems[stem] = await pack(await resample(buffer, RATE, 2));
    if (stem !== "vocals") mono[stem] = (await resample(buffer, LISTEN_RATE, 1)).getChannelData(0);
    onStep("listen", (n + 1) / (STEMS.length + 1));
  }
  const harmony = mono.guitar.map((v, i) => v + mono.rest[i]);
  const heard = await hear({ harmony, bass: mono.bass, drums: mono.drums }, hint);
  const recording = { id, duration, stems, heard };
  signal.throwIfAborted();
  await keepRecording(recording).catch(() => {
    throw new SplitError("There is not enough room on this device to save the song.");
  });
  return recording;
}
