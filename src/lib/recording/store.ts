import type { Heard } from "./listen";
import type { Packed } from "./opus";

/** Wat er in een opname zit; `rest` is alles wat geen van de andere is, zoals toetsen. */
export const STEMS = ["guitar", "drums", "bass", "vocals", "rest"] as const;
export type Stem = (typeof STEMS)[number];

export interface Recording {
  id: string;
  duration: number;
  stems: Record<Stem, Packed>;
  heard: Heard;
}

const DB = "jtone_recordings_v1";
const STORE = "songs";

export const RECORDINGS_CHANGED = "jtone:recordings-changed";
export const recordingId = (artist: string, song: string) => `${artist}::${song}`.toLowerCase().trim();

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = act(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? req.error);
    });
  } finally {
    db.close();
  }
}

export const findRecording = (id: string) =>
  run<Recording | undefined>("readonly", (s) => s.get(id)).catch(() => undefined);

export const listRecordingIds = () =>
  run<IDBValidKey[]>("readonly", (s) => s.getAllKeys())
    .then((keys) => keys.map(String))
    .catch(() => [] as string[]);

export async function forgetRecording(id: string) {
  await run("readwrite", (s) => s.delete(id));
  if (typeof window !== "undefined") window.dispatchEvent(new Event(RECORDINGS_CHANGED));
}

export async function keepRecording(recording: Recording) {
  // Vraag de browser om dit niet zomaar op te ruimen als de schijf vol raakt
  await navigator.storage?.persist?.().catch(() => false);
  await run("readwrite", (s) => s.put(recording));
  if (typeof window !== "undefined") window.dispatchEvent(new Event(RECORDINGS_CHANGED));
}
