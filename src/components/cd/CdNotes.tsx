"use client";

import { ReactNode, useLayoutEffect, useRef } from "react";
import { turnDirection } from "./CdTitle";

interface CdNotesProps {
  /** Plaats in ALBUMS. */
  index: number;
  show: boolean;
  children: ReactNode;
}

/** De rijen die meedraaien; de pijltjes blijven staan, daar klik je op. */
const ROWS = "p, .cd-open";

/**
 * Tekst en knop bij de titel. Elke rij is een blok dat omrolt: de vorige kant draait
 * weg terwijl de nieuwe tevoorschijn komt.
 */
export function CdNotes({ index, show, children }: CdNotesProps) {
  const ref = useRef<HTMLDivElement>(null);
  const pastRef = useRef<HTMLDivElement>(null);
  const shown = useRef<number | null>(null);
  const copy = useRef<Node[]>([]);

  // Houdt bij hoe het er nu uitziet, zodat de vorige kant er nog is als de inhoud al wisselde
  useLayoutEffect(() => {
    const now = ref.current;
    const past = pastRef.current;
    if (!now || !past) return;
    const before = shown.current;
    const old = copy.current;
    copy.current = [...now.children].map((el) => el.cloneNode(true));
    if (!show || before === index) return;
    shown.current = index;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const dir = turnDirection(before, index);
    const roll = (el: HTMLElement, i: number, leaving: boolean) => {
      const depth = el.offsetHeight / 2;
      const face = (deg: number) =>
        `perspective(700px) translateZ(${-depth}px) rotateX(${deg}deg) translateZ(${depth}px)`;
      return el.animate(
        leaving
          ? [
              { transform: face(0), opacity: 1 },
              { opacity: 1, offset: 0.7 },
              { transform: face(90 * dir), opacity: 0 },
            ]
          : [
              { transform: face(-90 * dir), opacity: 0 },
              { opacity: 1, offset: 0.3 },
              { transform: face(0), opacity: 1 },
            ],
        {
          duration: 620,
          delay: (before === null ? 220 : 90) + i * 80,
          easing: "cubic-bezier(0.5, 0, 0.15, 1)",
          fill: leaving ? "both" : "backwards",
        }
      );
    };
    const rows = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>(ROWS)];

    if (before !== null) past.replaceChildren(...old);
    rows(past).forEach((el, i) => roll(el, i, true));
    const turning = rows(now).map((el, i) => roll(el, i, false));
    turning[turning.length - 1].onfinish = () => past.replaceChildren();
    return () => {
      turning.forEach((a) => a.cancel());
      past.replaceChildren();
    };
  }, [index, show]);

  return (
    <div className="cd-notes">
      <div ref={ref}>{children}</div>
      <div ref={pastRef} className="cd-notes-past" aria-hidden="true" inert />
    </div>
  );
}
