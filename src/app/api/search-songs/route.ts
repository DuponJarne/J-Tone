import { NextResponse } from "next/server";

export interface SongSuggestion {
  artist: string;
  song: string;
  album: string;
  artwork: string;
}

interface ItunesTrack {
  artistName?: string;
  trackName?: string;
  collectionName?: string;
  artworkUrl60?: string;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") || "").trim();

  if (query.length < 2) {
    return NextResponse.json({ results: [] });
  }

  try {
    const url = new URL("https://itunes.apple.com/search");
    url.searchParams.set("term", query);
    url.searchParams.set("entity", "song");
    url.searchParams.set("limit", "10");

    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      next: { revalidate: 300 },
    });

    if (!res.ok) {
      return NextResponse.json({ results: [] });
    }

    const data = (await res.json()) as { results?: ItunesTrack[] };
    const seen = new Set<string>();
    const results: SongSuggestion[] = [];

    for (const item of data.results || []) {
      const artist = item.artistName?.trim();
      const song = item.trackName?.trim();
      if (!artist || !song) continue;

      const dedupeKey = `${artist.toLowerCase()}::${song.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      results.push({
        artist,
        song,
        album: item.collectionName?.trim() || "",
        artwork: item.artworkUrl60 || "",
      });

      if (results.length >= 6) break;
    }

    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ results: [] });
  }
}
