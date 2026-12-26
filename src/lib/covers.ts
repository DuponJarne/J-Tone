const STORE = "jtone_covers_v1";

type Track = { artist: string; song: string };

const looking = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();

export const songKey = (t: Track) => `${t.artist}::${t.song}`.toLowerCase().trim();

function stored(): Record<string, string> {
  try {
    return JSON.parse(window.localStorage.getItem(STORE) || "{}") ?? {};
  } catch {
    return {};
  }
}

/** Zonder accenten, leestekens en "(Remastered 2009)"-achtige toevoegingen. */
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[([].*?[)\]]/g, "")
    .normalize("NFD")
    .replace(/[^\p{L}\p{N}]/gu, "");
const alike = (a: string, b: string) => {
  const [x, y] = [plain(a), plain(b)];
  return Boolean(x && y) && (x.includes(y) || y.includes(x));
};

async function search(track: Track) {
  const q = encodeURIComponent(`${track.artist} ${track.song}`);
  const res = await fetch(`/api/search-songs?q=${q}`);
  const { results = [] } = (await res.json()) as {
    results?: Array<Track & { artwork: string }>;
  };
  // Liever geen hoes dan de verkeerde
  const hit = results.find(
    (r) => r.artwork && alike(r.artist, track.artist) && alike(r.song, track.song)
  );
  return hit ? hit.artwork.replace(/\/\d+x\d+bb\./, "/400x400bb.") : null;
}

/** De al bekende hoes, zonder te zoeken. */
export const knownCover = (track: Track): string | null => stored()[songKey(track)] ?? null;

/** Albumhoes bij een song. Eén zoekopdracht tegelijk, want iTunes begrenst het aantal. */
export function findCover(track: Track): Promise<string | null> {
  const key = songKey(track);
  const known = stored()[key];
  if (known) return Promise.resolve(known);
  let job = looking.get(key);
  if (!job) {
    job = queue.then(() => search(track)).catch(() => null);
    queue = job;
    looking.set(key, job);
    void job.then((url) => {
      if (!url) return;
      try {
        window.localStorage.setItem(STORE, JSON.stringify({ ...stored(), [key]: url }));
      } catch {
        // Opslag vol: dan zoeken we de volgende keer opnieuw
      }
    });
  }
  return job;
}
