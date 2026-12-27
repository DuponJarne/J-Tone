"use client";

import { CSSProperties, useEffect, useState } from "react";
import "./marker.css";

const LINE_MS = 3200;

/** Wat de stift schrijft terwijl de AI nadenkt, in plaats van een draaiend wieltje. */
export const WAITING = {
  tone: ["turning the knobs...", "trying a few pickups...", "setting the reverb...", "one more tweak..."],
  chords: ["writing down the chords...", "counting the bars...", "checking the chorus...", "still writing..."],
  take: ["reading back your take...", "counting the good notes...", "writing you a note..."],
};

/** Schrijft telkens een regel, trekt er een streep onder en begint aan de volgende. */
export function Scribble({ lines, label }: { lines: string[]; label: string }) {
  const [at, setAt] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setAt((n) => n + 1), LINE_MS);
    return () => window.clearInterval(timer);
  }, []);

  const line = lines[at % lines.length];
  return (
    <span className="scribble" role="status">
      <span className="sr-only">{label}</span>
      <span key={at} className="mk" aria-hidden="true" style={{ "--line": `${LINE_MS}ms` } as CSSProperties}>
        {[...line].map((letter, i) => (
          <i key={i} style={{ animationDelay: `${i * 42}ms` }}>
            {letter}
          </i>
        ))}
        <svg
          viewBox="0 0 200 14"
          preserveAspectRatio="none"
          style={{ animationDelay: `${line.length * 42 + 120}ms` }}
        >
          <path d="M3 8C40 3 90 3 196 5 130 6 82 8 48 12" />
        </svg>
      </span>
    </span>
  );
}
