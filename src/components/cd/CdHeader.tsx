"use client";

import { ReactNode, useEffect, useRef } from "react";
import { ChevronLeft } from "lucide-react";
import { ALBUMS, AlbumId } from "./albums";
import { Disc2D } from "./Disc2D";
import { TURN_MS } from "./DiscRoll";
import "./marker.css";

interface CdHeaderProps {
  tool: AlbumId;
  onBack: () => void;
  children?: ReactNode;
}

export function CdHeader({ tool, onBack, children }: CdHeaderProps) {
  const album = ALBUMS.find((a) => a.id === tool)!;
  const title = album.heading ?? album.title;
  const spinRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = spinRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const spin = el.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], {
      duration: TURN_MS,
      iterations: Infinity,
    });
    // Vaste klok, zodat DiscRoll weet hoe de disc staat bij vertrek en bij landing
    spin.startTime = 0;
    return () => spin.cancel();
  }, []);

  return (
    <header className="cd-head px-4 sm:px-8">
      <div className="cd-head-in">
        <div className="cd-head-disc">
          <Disc2D ref={spinRef} album={tool} px={240} />
        </div>
        <div className="cd-head-text">
          {/* Elke letter apart, zodat de stift ze een voor een kan schrijven (pen.ts) */}
          <h1 aria-label={title}>
            {title.split(" ").map((word) => (
              <span key={word} aria-hidden="true">
                {[...word].map((letter, i) => (
                  <i key={i}>{letter}</i>
                ))}
              </span>
            ))}
          </h1>
          <p>{album.description}</p>
        </div>
        {children && <div className="cd-head-slot">{children}</div>}
        <button type="button" onClick={onBack} className="cd-back">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          All CDs
        </button>
      </div>
    </header>
  );
}
