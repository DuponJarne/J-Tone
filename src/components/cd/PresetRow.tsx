"use client";

import { CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { SavedPreset } from "@/types/tone";
import { BurnedDisc } from "./BurnedDisc";
import { paintTray } from "./covers";
import "./burned.css";

/** Zoveel doosjes passen er op één rij zonder dat ze klein worden. */
const SHOWN = 5;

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
  const shown = presets.slice(0, SHOWN);

  useEffect(() => {
    if (!image) void loadTray().then(setImage);
  }, [image]);

  return (
    <section
      className="border-t border-ink/[0.08] pt-7"
      aria-labelledby="your-cds"
      style={{ "--tray": image ?? "none" } as CSSProperties}
    >
      <div className="flex min-h-10 items-center justify-between gap-4">
        <h3 id="your-cds" className="font-display text-base font-bold tracking-tight text-ink">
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
          <p className="text-sm text-ink-muted">Save a tone and its CD lands here</p>
        )}
      </div>

      <div ref={rowRef} className="cases" onPointerLeave={() => setAt(null)}>
        {Array.from({ length: SHOWN }, (_, i) => {
          const preset = shown[i];
          if (!preset) return <div key={i} className="case" data-empty="" aria-hidden="true" />;
          return (
            <button
              key={preset.id}
              type="button"
              className="case"
              aria-label={`Open settings for ${preset.song}, ${preset.artist}`}
              onClick={() => onLoad(preset)}
              onPointerEnter={(e) => e.pointerType === "mouse" && setAt(i)}
              onFocus={(e) => e.currentTarget.matches(":focus-visible") && setAt(i)}
              onBlur={() => setAt(null)}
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
        {at !== null && shown[at] && (
          <Pointer key={shown[at].id} row={rowRef} index={at} song={shown[at].song} />
        )}
      </div>
    </section>
  );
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
    const left = index >= 2;
    const dir = left ? -1 : 1;
    const x = target.offsetLeft + target.offsetWidth * (left ? 0.16 : 0.95);
    const y = target.offsetTop + target.offsetHeight * 0.08;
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
