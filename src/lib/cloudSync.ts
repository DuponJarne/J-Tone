import {
  type SavedRiff,
  deleteRiffFromVault,
  loadSavedRiffs,
  saveRiffToVault,
} from "@/lib/riffVaultStorage";
import { CHANGED, CHART_STORE, EAR_STORE, SYNCED } from "@/lib/syncKeys";
import { type RiffInfo, type SyncState, mergeSync, readSync } from "@/lib/syncState";

/** Verwijderd terwijl er geen verbinding was */
const GONE_STORE = "jtone_riffs_gone";

export type SyncStatus = "local" | "syncing" | "synced" | "error";

const read = (key: string): unknown => {
  try {
    return JSON.parse(window.localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Opslag vol: online staat het wel
  }
};
const tell = () => window.dispatchEvent(new Event(SYNCED));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const here = (): SyncState =>
  readSync({ charts: read(CHART_STORE), ear: read(EAR_STORE), gone: read(GONE_STORE) });

async function ask(change?: Partial<SyncState>): Promise<SyncState | null> {
  const res = await fetch("/api/sync", change && { method: "POST", body: JSON.stringify(change) });
  if (!res.ok) throw new Error(`Sync answered ${res.status}`);
  const data = (await res.json()) as { storage: string; state?: unknown };
  return data.storage === "cloud" ? readSync(data.state) : null;
}

let running: Promise<SyncState | null> | null = null;
let again = false;

async function run(): Promise<SyncState | null> {
  const cloud = await ask();
  if (!cloud) return null;
  // Pas nu lezen: tijdens het wachten kan er iets veranderd zijn
  const mine = here();
  const all = mergeSync(cloud, mine);
  if (!same(all.charts, mine.charts)) write(CHART_STORE, all.charts);
  if (all.ear && !same(all.ear, mine.ear)) write(EAR_STORE, all.ear);
  tell();

  const charts = Object.fromEntries(
    Object.entries(all.charts).filter(([id, c]) => !same(c, cloud.charts[id]))
  );
  const gone = Object.fromEntries(Object.entries(mine.gone).filter(([id]) => !(id in cloud.gone)));
  const news = {
    ...(Object.keys(charts).length > 0 && { charts }),
    ...(Object.keys(gone).length > 0 && { gone }),
    ...(all.ear && !same(all.ear, cloud.ear) && { ear: all.ear }),
  };
  const state = Object.keys(news).length > 0 ? await ask(news) : cloud;
  // Wat intussen verwijderd werd, moet de volgende ronde nog mee
  write(GONE_STORE, Object.fromEntries(Object.entries(here().gone).filter(([id]) => !(id in mine.gone))));
  return state;
}

/** Haalt op en stuurt door. Loopt er al een ronde, dan volgt er daarna nog één. */
export function syncNow(): Promise<SyncState | null> {
  if (running) {
    again = true;
    return running;
  }
  running = run().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow().catch(() => {});
    }
  });
  return running;
}

/** Klaar met de lopende ronde, maar nooit lang wachten op een traag netwerk. */
export const settled = () =>
  Promise.race([
    (running ?? Promise.resolve(null)).then(
      () => {},
      () => {}
    ),
    new Promise<void>((done) => window.setTimeout(done, 3000)),
  ]);

let started = false;
let timer = 0;
let last = 0;

/** Eén keer per bezoek starten, nadat iemand binnen is. */
export function startSync() {
  last = Date.now();
  void syncNow().catch(() => {});
  if (started) return;
  started = true;
  const soon = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(flush, 900);
  };
  const flush = () => {
    window.clearTimeout(timer);
    timer = 0;
    last = Date.now();
    void syncNow().catch(() => {});
  };
  window.addEventListener(CHANGED, soon);
  window.addEventListener("online", soon);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (timer) flush();
    } else if (Date.now() - last > 20_000) flush();
  });
}

/* ---------- Riffs: de opnames zelf, alleen als de Looper open is ---------- */

const infoOf = ({ wavBlob: _wav, ...info }: SavedRiff): RiffInfo => info;

async function link(id: string, method: "GET" | "POST") {
  const res = await fetch(`/api/sync/riff?id=${encodeURIComponent(id)}`, { method });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Riff link answered ${res.status}`);
  return ((await res.json()) as { url: string }).url;
}

async function runRiffs(onNews: () => void): Promise<SyncStatus> {
  const cloud = await syncNow();
  if (!cloud) return "local";
  let local = await loadSavedRiffs();
  let failed = false;

  const dead = local.filter((r) => r.id in cloud.gone);
  for (const r of dead) await deleteRiffFromVault(r.id);
  if (dead.length > 0) onNews();
  local = local.filter((r) => !(r.id in cloud.gone));

  for (const riff of local.filter((r) => !cloud.riffs[r.id])) {
    try {
      const url = await link(riff.id, "POST");
      const sent = url && (await fetch(url, { method: "PUT", headers: { "Content-Type": "audio/wav" }, body: riff.wavBlob }));
      if (!sent || !sent.ok) throw new Error("Upload failed");
      // Pas in de lijst als de opname er echt staat
      await ask({ riffs: { [riff.id]: infoOf(riff) } });
    } catch {
      failed = true;
    }
  }

  const have = new Set(local.map((r) => r.id));
  for (const info of Object.values(cloud.riffs).filter((r) => !have.has(r.id))) {
    if (info.id in here().gone) continue;
    try {
      const url = await link(info.id, "GET");
      if (!url) continue;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Download failed");
      const wavBlob = new Blob([await res.arrayBuffer()], { type: "audio/wav" });
      // Intussen hier verwijderd? Dan niet terugzetten
      if (info.id in here().gone) continue;
      await saveRiffToVault({ ...info, wavBlob });
      onNews();
    } catch {
      failed = true;
    }
  }
  return failed ? "error" : "synced";
}

let riffs: Promise<unknown> = Promise.resolve();
export function syncRiffs(onNews: () => void): Promise<SyncStatus> {
  const job = riffs.then(() => runRiffs(onNews)).catch((): SyncStatus => "error");
  riffs = job;
  return job;
}

export async function removeRiff(id: string) {
  write(GONE_STORE, { ...(read(GONE_STORE) as object | null), [id]: Date.now() });
  await deleteRiffFromVault(id);
}
