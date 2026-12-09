"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Music, Search, X } from "lucide-react";

interface SongSuggestion {
  artist: string;
  song: string;
  album: string;
  artwork: string;
}

interface SongAutocompleteProps {
  onSelect: (artist: string, song: string) => void;
}

export function SongAutocomplete({ onSelect }: SongAutocompleteProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SongSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sluit dropdown bij klik buiten het zoekveld
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Debounced zoeken via /api/search-songs
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setIsOpen(false);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    setIsSearching(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search-songs?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        const data = (await res.json()) as { results?: SongSuggestion[] };
        setResults(data.results || []);
        setIsOpen(true);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setResults([]);
        }
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handlePick(item: SongSuggestion) {
    onSelect(item.artist, item.song);
    setQuery(`${item.artist} — ${item.song}`);
    setIsOpen(false);
  }

  return (
    <div ref={containerRef} className="relative mb-4">
      <label
        htmlFor="song-search-input"
        className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-red-400 uppercase"
      >
        <Search className="h-3.5 w-3.5" />
        Search official song or artist (auto-fill)
      </label>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id="song-search-input"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            if (results.length > 0) setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setIsOpen(false);
          }}
          placeholder="Type e.g. 'let it be beatles' or 'sultans of swing' and pick from the list..."
          autoComplete="off"
          className="w-full rounded-lg border border-red-500/40 bg-[#0b0e14] py-2.5 pr-10 pl-10 text-sm text-white placeholder-slate-500 focus:border-red-400 focus:outline-none"
        />

        {isSearching ? (
          <Loader2 className="absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 animate-spin text-red-400" />
        ) : query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
              setIsOpen(false);
            }}
            aria-label="Clear search"
            className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-slate-500 hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {isOpen && (
        <div className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-slate-700 bg-[#141923] shadow-2xl">
          {results.length === 0 ? (
            <div className="px-4 py-3 text-xs text-slate-400">
              No songs found — you can still type Artist and Song manually below.
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {results.map((item) => (
                <li key={`${item.artist}-${item.song}`}>
                  <button
                    type="button"
                    onClick={() => handlePick(item)}
                    className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-red-500/10"
                  >
                    {item.artwork ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.artwork}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded-md object-cover ring-1 ring-slate-700"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-800 text-slate-400">
                        <Music className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-white">
                        {item.song}
                      </div>
                      <div className="truncate text-xs text-slate-400">
                        {item.artist}
                        {item.album ? ` · ${item.album}` : ""}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
