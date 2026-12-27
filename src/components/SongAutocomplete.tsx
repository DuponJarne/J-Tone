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
  label?: string;
  placeholder?: string;
  emptyText?: string;
  onSelect: (artist: string, song: string) => void;
}

export function SongAutocomplete({
  label = "Track Lookup",
  placeholder = "Search any song or artist (e.g. Sultans of Swing, Slow Dancing in a Burning Room)...",
  emptyText = "No tracks found — enter Artist and Song manually below.",
  onSelect,
}: SongAutocompleteProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SongSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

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
    // Leeg: anders zoekt hij de keuze meteen opnieuw op en klapt de lijst weer open
    setQuery("");
    setIsOpen(false);
  }

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor="song-search-input"
        className="mb-1.5 block tabular-nums text-xs font-medium text-ink-muted"
      >
        {label}
      </label>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-dim" />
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
          placeholder={placeholder}
          autoComplete="off"
          className="jt-input w-full rounded-lg py-3 pr-10 pl-10 text-sm"
        />

        {isSearching ? (
          <Loader2 className="absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 animate-spin text-accent-bright" />
        ) : query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
              setIsOpen(false);
            }}
            aria-label="Clear search"
            className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-ink-dim transition-colors hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {isOpen && (
        <div
          style={{ transformOrigin: "top center" }}
          className="jt-panel absolute z-30 mt-2 w-full overflow-hidden rounded-xl shadow-[0_24px_48px_-16px_rgba(0,0,0,0.9)]"
        >
          {results.length === 0 ? (
            <div className="px-4 py-3 text-xs text-ink-muted">
              {emptyText}
            </div>
          ) : (
            <ul className="divide-y divide-ink/[0.06]">
              {results.map((item) => (
                <li key={`${item.artist}-${item.song}`}>
                  <button
                    type="button"
                    onClick={() => handlePick(item)}
                    className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors duration-150 hover:bg-accent-bright/[0.08]"
                  >
                    {item.artwork ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.artwork}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded-md object-cover ring-1 ring-ink/12"
                      />
                    ) : (
                      <div className="jt-well flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-ink-dim">
                        <Music className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-ink">
                        {item.song}
                      </div>
                      <div className="truncate text-xs text-ink-muted">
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
