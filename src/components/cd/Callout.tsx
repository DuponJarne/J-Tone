"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";
import { ALBUMS } from "./albums";
import type { StageCallbacks } from "./cdStage";

export type PointAt = StageCallbacks["onPoint"];

const RISE = 52;
const REACH = 74;
const EDGE = 16;
/** Onder de navigatiebalk blijven. */
const TOP = 84;

/**
 * Wijst met een lijntje naar de CD waar je op staat. De 3D-scène roept hem elke
 * frame aan, daarom gaat alles rechtstreeks naar de DOM en niet via state.
 */
export const Callout = forwardRef<PointAt>(function Callout(_, ref) {
  const root = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const line = useRef<SVGPathElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const knob = useRef<SVGRectElement>(null);
  const now = useRef({ slot: -1, side: "right", w: 0, h: 0 });

  useImperativeHandle(ref, () => (at) => {
    const el = root.current;
    const box = text.current;
    if (!el || !box) return;
    const s = now.current;
    if (!at) {
      if (s.slot >= 0) el.removeAttribute("data-on");
      s.slot = -1;
      return;
    }
    const width = el.clientWidth;
    const fresh = at.slot !== s.slot;
    if (fresh) {
      s.slot = at.slot;
      el.removeAttribute("data-on");
      box.children[0].textContent = ALBUMS[at.album].note;
      box.children[1].textContent = ALBUMS[at.album].title;
      s.w = box.offsetWidth;
      s.h = (box.children[0] as HTMLElement).offsetHeight;
      // Rechts als het past, anders links; op een smal scherm recht erboven
      const need = REACH + s.w + EDGE;
      s.side =
        at.right.x + need < width ? "right" : at.left.x - need > 0 ? "left" : "above";
      el.dataset.side = s.side;
    }

    const from = s.side === "left" ? at.left : at.right;
    let path: string;
    let x: number;
    let y: number;
    let end: { x: number; y: number };
    if (s.side === "above") {
      x = Math.max(EDGE, Math.min(width - EDGE - s.w, from.x - s.w / 2));
      y = Math.max(TOP, from.y - RISE - box.offsetHeight);
      end = { x: from.x, y: y + s.h };
      path = `M${from.x} ${from.y}V${end.y}`;
    } else {
      const dir = s.side === "right" ? 1 : -1;
      const mid = Math.max(TOP + s.h / 2, from.y - RISE);
      end = { x: from.x + dir * REACH, y: mid };
      x = s.side === "right" ? end.x : end.x - s.w;
      y = mid - s.h / 2;
      path = `M${from.x} ${from.y}L${from.x + dir * 36} ${mid}H${end.x}`;
    }
    line.current!.setAttribute("d", path);
    dot.current!.setAttribute("transform", `translate(${from.x} ${from.y})`);
    knob.current!.setAttribute("transform", `translate(${end.x} ${end.y})`);
    box.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;

    if (fresh) {
      // Eerst de verborgen beginstand laten vastleggen, dan pas tekenen
      void el.offsetWidth;
      el.setAttribute("data-on", "");
    }
  });

  return (
    <div ref={root} className="cd-callout cd-ui" aria-hidden="true">
      <svg>
        <path ref={line} pathLength={1} />
        <circle ref={dot} r={5} />
        <rect ref={knob} x={-5} y={-5} width={10} height={10} />
      </svg>
      <div ref={text} className="cd-callout-text">
        <b />
        <span />
      </div>
    </div>
  );
});
