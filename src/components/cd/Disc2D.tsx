"use client";

import { forwardRef, useLayoutEffect, useRef } from "react";
import type { AlbumId } from "./albums";
import { albumArt } from "./covers";
import "./disc.css";

const displayFont = () =>
  getComputedStyle(document.documentElement).getPropertyValue("--font-display") || "sans-serif";

/** De bedrukking van een CD, zodra het lettertype er is. */
export async function pressDisc(id: AlbumId) {
  const font = displayFont();
  await document.fonts.load(`800 40px ${font}`).catch(() => null);
  return albumArt(id, font);
}

/**
 * Een platte CD met een echt gat. De ref wijst naar het draaiende deel; de glans
 * staat stil, zoals licht op een echte disc.
 */
export const Disc2D = forwardRef<HTMLDivElement, { album: AlbumId; px?: number }>(
  function Disc2D({ album, px = 1024 }, spinRef) {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useLayoutEffect(() => {
      let gone = false;
      const draw = (art: HTMLCanvasElement) => {
        const canvas = canvasRef.current;
        if (gone || !canvas) return;
        canvas.width = canvas.height = px;
        const ctx = canvas.getContext("2d")!;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(art, 0, 0, px, px);
      };
      // Is het lettertype er al, teken dan meteen: anders is de CD één beeld lang leeg
      const font = displayFont();
      if (document.fonts.check(`800 40px ${font}`)) draw(albumArt(album, font));
      else void pressDisc(album).then(draw);
      return () => {
        gone = true;
      };
    }, [album, px]);

    return (
      <div className="cd-disc" aria-hidden="true">
        <div ref={spinRef} className="cd-disc-spin">
          <canvas ref={canvasRef} />
        </div>
        <div className="cd-disc-hub" />
        <div className="cd-disc-sheen" />
      </div>
    );
  }
);
