import { getSupabaseConfig, supabaseHeaders } from "@/lib/supabase";
import { type SyncState, mergeSync, readSync } from "@/lib/syncState";

/*
 * Riffs, akkoorden en gehoorniveau staan in een privémap van Supabase Storage. Die maakt
 * de app zelf aan, dus er is geen extra tabel nodig.
 */
const BUCKET = process.env.SUPABASE_BUCKET?.trim() || "jtone";
const FILE = "sync.json";
const riffPath = (id: string) => `riffs/${id}.wav`;

export const hasStore = () => getSupabaseConfig() !== null;

async function call(path: string, init: RequestInit = {}) {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Cloud storage is not set up.");
  return fetch(`${config.url}/storage/v1/${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      ...supabaseHeaders(config.key),
      // Storage wil de sleutel altijd ook hier, zoals de eigen bibliotheek van Supabase doet
      Authorization: `Bearer ${config.key}`,
      ...(init.headers as Record<string, string>),
    },
  });
}

/** Supabase meldt "bestaat niet" als 400 met een eigen code in het antwoord. */
async function failure(res: Response) {
  const body = (await res.json().catch(() => ({}))) as { statusCode?: string };
  const missing = res.status === 404 || body.statusCode === "404";
  return { missing, status: res.status };
}

async function withBucket(run: () => Promise<Response>) {
  const res = await run();
  if (res.ok) return res;
  const why = await failure(res);
  // Bij schrijven betekent "bestaat niet" dat de map er nog niet is
  if (!why.missing) throw new Error(`Cloud storage answered ${why.status}.`);
  const made = await call("bucket", {
    method: "POST",
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
  });
  // 409: een ander toestel was net iets eerder
  if (!made.ok && made.status !== 409 && !(await made.text()).includes("409"))
    throw new Error(`Could not create cloud storage (${made.status}).`);
  const again = await run();
  if (!again.ok) throw new Error(`Cloud storage answered ${again.status}.`);
  return again;
}

export async function loadState(): Promise<SyncState> {
  // De extra parameter gaat elke tussenopslag voorbij: een oude versie zou nieuwere dingen wissen
  const res = await call(`object/authenticated/${BUCKET}/${FILE}?v=${Date.now()}-${Math.random()}`);
  if (res.ok) return readSync(await res.json());
  const why = await failure(res);
  // Alleen "bestaat niet" is leeg; bij elke andere fout zou opslaan alles overschrijven
  if (why.missing) return readSync(null);
  throw new Error(`Cloud storage answered ${why.status}.`);
}

let queue: Promise<unknown> = Promise.resolve();

/** Na elkaar, zodat twee wijzigingen tegelijk elkaar niet overschrijven. */
export function addToState(change: SyncState): Promise<SyncState> {
  const job = queue.then(async () => {
    const next = mergeSync(await loadState(), change);
    await withBucket(() =>
      call(`object/${BUCKET}/${FILE}`, {
        method: "POST",
        headers: { "x-upsert": "true", "cache-control": "no-cache" },
        body: JSON.stringify(next),
      })
    );
    const removed = Object.keys(change.gone);
    if (removed.length > 0) {
      await call(`object/${BUCKET}`, {
        method: "DELETE",
        body: JSON.stringify({ prefixes: removed.map(riffPath) }),
      }).catch(() => {});
    }
    return next;
  });
  queue = job.catch(() => {});
  return job;
}

const absolute = (path: string) => `${getSupabaseConfig()!.url}/storage/v1${path}`;

/** Tijdelijke link: de opname gaat rechtstreeks, zonder de grens van onze eigen server. */
export async function uploadLink(id: string) {
  const res = await withBucket(() =>
    call(`object/upload/sign/${BUCKET}/${riffPath(id)}`, {
      method: "POST",
      headers: { "x-upsert": "true" },
      body: "{}",
    })
  );
  return absolute(((await res.json()) as { url: string }).url);
}

export async function downloadLink(id: string) {
  const res = await call(`object/sign/${BUCKET}/${riffPath(id)}`, {
    method: "POST",
    body: JSON.stringify({ expiresIn: 300 }),
  });
  if (!res.ok) {
    if ((await failure(res)).missing) return null;
    throw new Error("Cloud storage did not answer.");
  }
  return absolute(((await res.json()) as { signedURL: string }).signedURL);
}
