"use client";

import { PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Search, Trash2 } from "lucide-react";
import { BurnedDisc } from "@/components/cd/BurnedDisc";
import { SavedPreset } from "@/types/tone";

interface SavedPresetsProps {
  presets: SavedPreset[];
  onLoad: (preset: SavedPreset) => void;
  onDelete: (id: string) => void;
}

const PER_PAGE = 4;
const SINGLE = "(max-width: 639px)";

/** Op een gsm zie je één blad tegelijk, anders een opengeslagen mapje. */
function useSinglePage() {
  const [single, setSingle] = useState(() => window.matchMedia(SINGLE).matches);
  useEffect(() => {
    const mq = window.matchMedia(SINGLE);
    const update = () => setSingle(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return single;
}

export function SavedPresets({ presets, onLoad, onDelete }: SavedPresetsProps) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState(0);
  // Het blad dat nu omslaat
  const [turn, setTurn] = useState<{ from: number; to: number } | null>(null);
  const leafRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const single = useSinglePage();

  const term = query.trim().toLowerCase();
  const filtered = presets.filter((p) =>
    [p.artist, p.song, p.amp_model, p.strat_setup.pickup_label, p.notes]
      .join(" ")
      .toLowerCase()
      .includes(term)
  );

  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const views = single ? pages : Math.ceil(pages / 2);
  // Na wissen of zoeken kan het laatste blad weg zijn
  const at = Math.min(view, views - 1);
  const firstOf = (v: number) => v * PER_PAGE * (single ? 1 : 2);
  const visible = filtered.slice(firstOf(at), firstOf(at + 1));
  const selected = visible.find((p) => p.id === selectedId) ?? visible[0];

  const go = (to: number) => {
    if (to < 0 || to >= views || to === at) return;
    setView(to);
    setTurn(
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ? null : { from: at, to }
    );
  };

  useLayoutEffect(() => {
    const leaf = leafRef.current;
    if (!turn || !leaf) return;
    const flat = { transform: "rotateY(0deg)" };
    const over = { transform: "rotateY(-180deg)" };
    const flip = leaf.animate(turn.to > turn.from ? [flat, over] : [over, flat], {
      duration: 720,
      easing: "cubic-bezier(0.45, 0.05, 0.25, 1)",
      fill: "both",
    });
    flip.onfinish = () => setTurn(null);
    return () => {
      flip.onfinish = null;
      flip.cancel();
    };
  }, [turn]);

  const page = (n: number, side: "left" | "right", loose = false) => (
    <div className="wallet-page" data-side={side} aria-hidden={loose || undefined}>
      {Array.from({ length: PER_PAGE }, (_, i) => {
        const preset = filtered[n * PER_PAGE + i];
        if (!preset) return <div key={i} className="pocket" />;
        const disc = (
          <span className="pocket-disc">
            <BurnedDisc artist={preset.artist} song={preset.song} />
          </span>
        );
        if (loose) {
          return (
            <div key={i} className="pocket">
              {disc}
            </div>
          );
        }
        return (
          <button
            key={i}
            type="button"
            className="pocket"
            aria-pressed={preset.id === selected?.id}
            aria-label={`${preset.song}, ${preset.artist}`}
            onClick={() => {
              if (!swiped.current) setSelectedId(preset.id);
            }}
            onDoubleClick={() => onLoad(preset)}
          >
            {disc}
          </button>
        );
      })}
    </div>
  );

  // Onder het omslaande blad ligt links nog de lage en rechts al de hoge kant
  const low = turn ? Math.min(turn.from, turn.to) : at;
  const high = turn ? Math.max(turn.from, turn.to) : at;

  const onPointerDown = (e: PointerEvent) => {
    swipe.current = { x: e.clientX, y: e.clientY };
    swiped.current = false;
  };
  const onPointerUp = (e: PointerEvent) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(e.clientY - start.y)) return;
    swiped.current = true;
    go(at + (dx < 0 ? 1 : -1));
  };

  return (
    <div className="space-y-5">
      {presets.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-dim" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setView(0);
              setTurn(null);
            }}
            aria-label="Search your CDs"
            placeholder="Search by artist, song, amp model or pickup"
            className="jt-input w-full rounded-lg py-2.5 pr-4 pl-10 text-sm"
          />
        </div>
      )}

      <div className="wallet" data-single={single ? "" : undefined}>
        <div>
          <div
            className="wallet-book"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={() => (swipe.current = null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") go(at + 1);
              if (e.key === "ArrowLeft") go(at - 1);
            }}
          >
            {single ? (
              page(high, "right")
            ) : (
              <>
                {page(low * 2, "left")}
                {page(high * 2 + 1, "right")}
              </>
            )}
            {turn && (
              <div ref={leafRef} className="wallet-leaf">
                {page(single ? low : low * 2 + 1, "right", true)}
                {single ? (
                  <div className="wallet-page" data-side="left" />
                ) : (
                  page(high * 2, "left", true)
                )}
              </div>
            )}
          </div>

          {views > 1 && (
            <div className="wallet-turn">
              <button type="button" onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous page">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <span aria-live="polite">
                {at + 1} of {views}
              </span>
              <button
                type="button"
                onClick={() => go(at + 1)}
                disabled={at === views - 1}
                aria-label="Next page"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>

        {selected ? (
          <section className="wallet-info" aria-label="Selected CD">
            <h2 className="mk mk-big">{selected.song}</h2>
            <p className="mt-1 text-sm text-ink-muted">{selected.artist}</p>
            <dl>
              <dt>Amp</dt>
              <dd>{selected.amp_model}</dd>
              <dt>Pickup</dt>
              <dd>
                Position {selected.strat_setup.pickup_position}, {selected.is_hss ? "HSS" : "SSS"}
              </dd>
              {(
                [
                  ["Gain", selected.knobs.gain ?? 5],
                  ["Volume", selected.knobs.volume ?? 6],
                  ["Treble", selected.knobs.treble ?? 5.5],
                  ["Middle", selected.knobs.middle ?? 5.5],
                  ["Bass", selected.knobs.bass ?? 5.5],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="contents">
                  <dt>{label}</dt>
                  <dd>{value.toFixed(1)}</dd>
                </div>
              ))}
              <dt>Saved</dt>
              <dd>{selected.saved_at?.slice(0, 10)}</dd>
            </dl>
            {selected.notes && <p className="mb-4 text-sm text-ink-muted">{selected.notes}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onLoad(selected)}
                className="jt-btn-primary jt-btn-press inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold"
              >
                Open settings
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(selected.id)}
                aria-label={`Delete ${selected.song}`}
                className="jt-btn-press inline-flex cursor-pointer items-center rounded-lg border border-ink/12 px-3 text-ink-muted hover:border-accent/50 hover:text-[#f87171]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </section>
        ) : (
          <p className="wallet-info text-sm text-ink-muted">
            {presets.length === 0
              ? "Your CD case is empty. Dial in a song and press Save Preset to burn the first one."
              : "No CD matches that search."}
          </p>
        )}
      </div>
    </div>
  );
}
