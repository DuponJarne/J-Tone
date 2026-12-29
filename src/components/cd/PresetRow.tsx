"use client";

import { CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { SavedPreset } from "@/types/tone";
import { BurnedDisc } from "./BurnedDisc";
import { paintTray } from "./covers";
import "./burned.css";

/** Zoveel doosjes staan er naast elkaar zonder dat ze klein worden. */
const SHOWN = 5;

/** Genoeg om de rij en allebei de bochten te vullen */
const LOOP_MIN = 7;
/** Seconden om één plaats op te schuiven */
const STEP = 6;
/** Op een gsm veeg je zelf door de rij */
const LOOPS = "(min-width: 768px) and (prefers-reduced-motion: no-preference)";

let tray: Promise<string> | null = null;
let trayUrl: string | null = null;

/** Het binnenwerk van de doosjes, één keer getekend en buiten de hoofdthread ingepakt. */
const loadTray = () =>
  (tray ??= new Promise<string>((done) => {
    const small = document.createElement("canvas");
    small.width = 445;
    small.height = 390;
    const g = small.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(paintTray("#e5281c"), 0, 0, small.width, small.height);
    small.toBlob((blob) => {
      if (blob) done((trayUrl = `url(${URL.createObjectURL(blob)})`));
    });
  }));

// Al klaarzetten, zodat een wissel naar deze pagina er niet op hoeft te wachten
if (typeof window !== "undefined") {
  if ("requestIdleCallback" in window) window.requestIdleCallback(() => void loadTray());
  else setTimeout(() => void loadTray(), 1500);
}

interface PresetRowProps {
  presets: SavedPreset[];
  onLoad: (preset: SavedPreset) => void;
  onAll: () => void;
}

/** Je laatst bewaarde CD's in hun doosje. Net als op de home schuift de CD eruit als je erop staat. */
export function PresetRow({ presets, onLoad, onAll }: PresetRowProps) {
  const [image, setImage] = useState(trayUrl);
  const [at, setAt] = useState<number | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const wide = useMedia(LOOPS);
  const loop = wide && presets.length >= SHOWN;
  // Met weinig CD's komt dezelfde nog eens langs; nooit twee keer tegelijk in beeld
  const rounds = loop && presets.length < LOOP_MIN ? 2 : 1;
  const shown = loop ? Array.from({ length: rounds }, () => presets).flat() : presets.slice(0, SHOWN);
  const { still, hold, go } = useCarousel(rowRef, loop ? shown.length : 0);
  const leave = () => {
    setAt(null);
    go();
  };

  useEffect(() => {
    if (!image) void loadTray().then(setImage);
  }, [image]);

  return (
    <section
      className="border-t border-ink/[0.08] pt-7"
      aria-labelledby="your-cds"
      style={{ "--tray": image ?? "none" } as CSSProperties}
    >
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4">
        <h3 id="your-cds" className="mk">
          Your CDs
        </h3>
        {presets.length > 0 ? (
          <button type="button" onClick={onAll} className="cases-all">
            All saved presets
            <span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>
        ) : (
          <p className="mk-hint">Save a tone and its CD lands here</p>
        )}
      </div>

      <div
        ref={rowRef}
        className="cases"
        data-loop={loop ? "" : undefined}
        onPointerEnter={(e) => e.pointerType === "mouse" && hold()}
        onPointerLeave={leave}
      >
        {Array.from({ length: Math.max(SHOWN, shown.length) }, (_, i) => {
          const preset = shown[i];
          if (!preset) return <div key={i} className="case" data-empty="" aria-hidden="true" />;
          return (
            <button
              key={`${preset.id}-${Math.floor(i / presets.length)}`}
              type="button"
              className="case"
              aria-label={`Open settings for ${preset.song}, ${preset.artist}`}
              onClick={() => onLoad(preset)}
              onPointerEnter={(e) => e.pointerType === "mouse" && setAt(i)}
              onFocus={(e) => {
                if (!e.currentTarget.matches(":focus-visible")) return;
                hold();
                setAt(i);
              }}
              onBlur={leave}
              data-on={at === i ? "" : undefined}
            >
              <span className="case-spine">
                <span>{preset.song}</span>
              </span>
              <span className="case-disc">
                <BurnedDisc artist={preset.artist} song={preset.song} />
              </span>
              <span className="case-lid" />
            </button>
          );
        })}
        {at !== null && still && shown[at] && (
          <Pointer key={at} row={rowRef} index={at} song={shown[at].song} />
        )}
      </div>
    </section>
  );
}

function useMedia(query: string) {
  const [match, setMatch] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatch(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return match;
}

/**
 * Waar een doosje staat na `s` pixels: over de voorkant naar rechts, daar een bocht naar achter,
 * en links via dezelfde bocht weer naar voren. Voorbij de bocht zie je het niet meer.
 */
function place(s: number, front: number, radius: number) {
  const past = s < 0 ? s : Math.max(0, s - front);
  const turn = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, past / radius));
  const x = (past < 0 ? 0 : Math.min(s, front)) + radius * Math.sin(turn);
  const z = -radius * (1 - Math.cos(turn));
  return `translate3d(${x.toFixed(2)}px, 0, ${z.toFixed(2)}px) rotateY(${((turn * 180) / Math.PI).toFixed(2)}deg)`;
}

/** Laat de doosjes rondgaan. De browser doet dat buiten de hoofdthread, dus het blijft vloeiend. */
function useCarousel(row: React.RefObject<HTMLDivElement | null>, count: number) {
  const moves = useRef<Animation[]>([]);
  const speed = useRef(1);
  const ramp = useRef(0);
  const [still, setStill] = useState(count === 0);

  useLayoutEffect(() => {
    const el = row.current;
    if (!el || !count) {
      setStill(true);
      return;
    }
    setStill(speed.current === 0);
    let width = 0;
    const build = () => {
      const cases = [...el.querySelectorAll<HTMLElement>(".case")];
      const box = cases[0].offsetWidth;
      if (el.clientWidth === width || !box) return;
      width = el.clientWidth;
      const pitch = box + parseFloat(getComputedStyle(el).columnGap);
      const front = pitch * (SHOWN - 1);
      const radius = box * 0.6;
      const bend = (radius * Math.PI) / 2;
      const all = pitch * count;
      // Vanaf links achter: bocht, voorkant, bocht, en de rest van de tijd uit beeld
      const curve = Array.from({ length: 13 }, (_, i) => (bend * i) / 12);
      const stops = [...curve.map((c) => c - bend), ...curve.map((c) => front + c)];
      const path = stops.map((s) => ({ offset: (s + bend) / all, transform: place(s, front, radius) }));
      const gone = (front + 2 * bend) / all;
      const time = Number(moves.current[0]?.currentTime ?? 0);
      moves.current.forEach((m) => m.cancel());
      moves.current = cases.flatMap((c, i) => {
        const timing = {
          duration: count * STEP * 1000,
          iterations: Infinity,
          // De nieuwste CD begint links vooraan
          delay: -((i * pitch + bend) / all) * count * STEP * 1000,
        };
        return [
          c.animate([...path, { offset: 1, transform: path[path.length - 1].transform }], timing),
          // Apart, want hiermee erbij zou de beweging wel op de hoofdthread lopen
          c.animate(
            [
              { offset: 0, visibility: "visible" },
              { offset: gone, visibility: "visible", easing: "step-start" },
              { offset: 1, visibility: "hidden" },
            ],
            timing
          ),
        ];
      });
      moves.current.forEach((m) => {
        m.currentTime = time;
        m.playbackRate = speed.current;
      });
    };
    build();
    const watch = new ResizeObserver(build);
    watch.observe(el);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(ramp.current);
      moves.current.forEach((m) => m.cancel());
      moves.current = [];
    };
  }, [row, count]);

  /** Rustig uitrollen of weer op gang komen, in plaats van plots stilstaan. */
  const glide = (to: number) => {
    if (!count) return;
    cancelAnimationFrame(ramp.current);
    setStill(false);
    const from = speed.current;
    const began = performance.now();
    const ms = to ? 700 : 260;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - began) / ms));
      speed.current = from + (to - from) * t;
      moves.current.forEach((m) => (m.playbackRate = speed.current));
      if (t < 1) ramp.current = requestAnimationFrame(tick);
      else setStill(to === 0);
    };
    ramp.current = requestAnimationFrame(tick);
  };
  return { still, hold: () => glide(0), go: () => glide(1) };
}

/** Hetzelfde lijntje met label als bij de CD's op de home. */
function Pointer({
  row,
  index,
  song,
}: {
  row: React.RefObject<HTMLDivElement | null>;
  index: number;
  song: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    const box = text.current;
    const target = row.current?.children[index] as HTMLElement | undefined;
    if (!el || !box || !target) return;
    // Rechts staat de knop naar alle presets, dus vanaf de middelste CD wijst het naar links
    const from = row.current!.getBoundingClientRect();
    const at = target.getBoundingClientRect();
    const left = at.left + at.width / 2 - from.left > from.width * 0.4;
    const dir = left ? -1 : 1;
    const x = at.left - from.left + row.current!.scrollLeft + at.width * (left ? 0.16 : 0.95);
    const y = at.top - from.top + at.height * 0.08;
    const label = (box.firstElementChild as HTMLElement).offsetHeight;
    const mid = y - 62;
    const end = x + dir * 74;
    el.dataset.side = left ? "left" : "right";
    el.querySelector("path")!.setAttribute("d", `M${x} ${y}L${x + dir * 36} ${mid}H${end}`);
    el.querySelector("circle")!.setAttribute("transform", `translate(${x} ${y})`);
    el.querySelector("rect")!.setAttribute("transform", `translate(${end} ${mid})`);
    box.style.transform = `translate(${Math.round(left ? end - box.offsetWidth : end)}px, ${Math.round(mid - label / 2)}px)`;
    // Eerst de verborgen beginstand laten vastleggen, dan pas tekenen
    void el.offsetWidth;
    el.setAttribute("data-on", "");
  }, [row, index]);

  return (
    <div ref={root} className="cd-callout" aria-hidden="true">
      <svg>
        <path pathLength={1} />
        <circle r={5} />
        <rect x={-5} y={-5} width={10} height={10} />
      </svg>
      <div ref={text} className="cd-callout-text">
        <b>Open settings</b>
        <span>{song}</span>
      </div>
    </div>
  );
}
