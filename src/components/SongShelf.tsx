"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { BurnedDisc } from "@/components/cd/BurnedDisc";
import type { SongPick } from "@/components/SongJam";

interface SongShelfProps {
  songs: SongPick[];
  recordedIds?: Set<string>;
  picked: SongPick | null;
  onPick: (pick: SongPick) => void;
}

const FOLD = { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Je CD's op één rij, of uitgeklapt met een zoekbalk erboven. */
export function SongShelf({ songs, recordedIds, picked, onPick }: SongShelfProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tooMany, setTooMany] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const fold = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  /** Hoe hoog de dichte rij was, om van en naar te bewegen */
  const rowHeight = useRef(0);
  const move = useRef<Animation | null>(null);

  // Past alles op één rij, dan valt er niets uit te klappen
  useEffect(() => {
    const el = list.current;
    if (!el || open) return;
    const measure = () => setTooMany(el.scrollWidth > el.clientWidth + 1);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [open, songs.length]);

  useLayoutEffect(() => {
    const el = fold.current;
    if (!open || !el || calm()) return;
    move.current = el.animate([{ height: `${rowHeight.current}px` }, { height: `${el.offsetHeight}px` }], FOLD);
    return () => move.current?.cancel();
  }, [open]);

  const toggle = () => {
    const el = fold.current;
    if (!el) return;
    if (!open) {
      rowHeight.current = el.offsetHeight;
      return setOpen(true);
    }
    const close = () => {
      setOpen(false);
      setQuery("");
    };
    // Onderaan dichtgeklapt: breng de rij terug in beeld
    if (root.current && root.current.getBoundingClientRect().top < 80) {
      root.current.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
    }
    // De knop onderaan verdwijnt; het toetsenbord gaat verder op die bovenaan
    root.current?.querySelector<HTMLElement>(".song-fold")?.focus({ preventScroll: true });
    if (calm()) return close();
    move.current = el.animate([{ height: `${el.offsetHeight}px` }, { height: `${rowHeight.current}px` }], {
      ...FOLD,
      fill: "forwards",
    });
    move.current.onfinish = close;
  };

  const term = query.trim().toLowerCase();
  const shown = songs.filter((s) => `${s.artist} ${s.song}`.toLowerCase().includes(term));

  const button = (
    <button type="button" className="song-fold" aria-expanded={open} aria-controls="song-discs" onClick={toggle}>
      {open ? "Show less" : `Show all ${songs.length}`}
      <span>
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </span>
    </button>
  );

  return (
    <div ref={root} className="song-shelf">
      <div className="flex min-h-10 items-center justify-between gap-4">
        <h2 className="mk">Your CDs</h2>
        {(open || tooMany) && button}
      </div>
      <div ref={fold} className="song-shelf-fold" data-open={open || undefined}>
        {open && (
          <label className="relative block pb-3">
            <span className="sr-only">Search your CDs</span>
            <Search
              className="pointer-events-none absolute top-[22px] left-3.5 h-4 w-4 -translate-y-1/2 text-ink-dim"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your CDs by song or artist"
              className="jt-input h-11 w-full rounded-lg pr-4 pl-10 text-base sm:text-sm"
            />
          </label>
        )}
        <ul ref={list} id="song-discs" className="song-discs" aria-label="Your songs">
          {shown.map((s) => {
            const key = `${s.artist}::${s.song}`.toLowerCase().trim();
            const hasRec = recordedIds?.has(key) ?? false;
            return (
              <li key={key}>
                <button
                  type="button"
                  aria-pressed={picked?.artist === s.artist && picked.song === s.song}
                  aria-label={`${s.song}, ${s.artist}${hasRec ? " (recording ready)" : ""}`}
                  onClick={() => onPick(s)}
                  className="relative"
                >
                  <BurnedDisc artist={s.artist} song={s.song} />
                  {hasRec && (
                    <span
                      title="Your split recording is ready"
                      className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0b0a09]"
                    />
                  )}
                  <span>{s.song}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {shown.length === 0 && (
          <p className="pb-3 text-sm text-ink-muted" role="status">
            None of your CDs match that.
          </p>
        )}
      </div>
      {open && <div className="flex justify-center">{button}</div>}
    </div>
  );
}
