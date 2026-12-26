"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { X } from "lucide-react";
import type { Album } from "./albums";
import type { Pt } from "./cdStage";

export type PartsAt = (at: Pt[] | null) => void;

interface InsideProps {
  album: Album;
  onOpen: () => void;
  onClose: () => void;
  onFocusPart: (i: number) => void;
}

const HEADS = ["What it's for", "How it works", "Good to know"];

/** Uitleg bij het opengeschoven doosje, elk blokje met een lijntje naar zijn onderdeel. */
export const Inside = forwardRef<PartsAt, InsideProps>(function Inside(
  { album, onOpen, onClose, onFocusPart },
  ref
) {
  const root = useRef<HTMLElement>(null);
  const lines = useRef<Array<SVGPathElement | null>>([]);
  const dots = useRef<Array<SVGCircleElement | null>>([]);
  const texts = useRef<Array<HTMLDivElement | null>>([]);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => closeRef.current?.focus({ preventScroll: true }), []);

  // Elke frame vanuit de 3D-scène, dus rechtstreeks naar de DOM
  useImperativeHandle(ref, () => (at) => {
    const el = root.current;
    if (!el) return;
    if (!at) return el.removeAttribute("data-on");
    at.forEach((p, i) => {
      const box = texts.current[i]?.getBoundingClientRect();
      if (!box) return;
      const x = box.left + 5;
      const y = box.top - 14;
      const bend = Math.max(p.y + 14, y - 26);
      lines.current[i]?.setAttribute("d", `M${p.x} ${p.y}V${bend}L${x} ${y}`);
      dots.current[i]?.setAttribute("transform", `translate(${p.x} ${p.y})`);
    });
    el.setAttribute("data-on", "");
  });

  return (
    <section ref={root} className="cd-inside" aria-label={`Inside ${album.title}`}>
      <svg aria-hidden="true">
        {HEADS.map((head, i) => (
          <g key={head}>
            <path ref={(el) => void (lines.current[i] = el)} pathLength={1} />
            <circle ref={(el) => void (dots.current[i] = el)} r={5} />
          </g>
        ))}
      </svg>
      <div className="cd-inside-grid">
        {HEADS.map((head, i) => (
          <div
            key={head}
            ref={(el) => void (texts.current[i] = el)}
            className="cd-inside-text"
            style={{ animationDelay: `${900 + i * 110}ms` }}
            onPointerEnter={() => onFocusPart(i)}
            onPointerLeave={() => onFocusPart(-1)}
          >
            <h2>{head}</h2>
            <p>{album.inside[i]}</p>
          </div>
        ))}
        <div className="cd-inside-text cd-actions" style={{ animationDelay: "1230ms" }}>
          <button
            type="button"
            className="cd-open"
            style={{ backgroundColor: album.color, color: album.onColor }}
            onClick={onOpen}
          >
            Open {album.title}
          </button>
          <button ref={closeRef} type="button" className="cd-step" onClick={onClose} aria-label="Close the case">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
    </section>
  );
});
