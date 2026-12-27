import { useEffect, useRef } from "react";
import type { AlbumId } from "./albums";
import { Disc2D } from "./Disc2D";
import { scratchable } from "./scratch";

/**
 * De kleur en de reuze-CD achter een toolpagina. Blijft staan bij een wissel: DiscRoll draait
 * de CD een halve slag, waarna de volgende bovenligt. Je kunt hem vastpakken en eraan draaien.
 */
export function Backdrop({ album }: { album: AlbumId }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => scratchable(ref.current!.parentElement!), []);

  return (
    <div ref={ref} className="cd-backdrop" aria-hidden="true">
      <div className="cd-backdrop-view">
        <Disc2D album={album} />
      </div>
    </div>
  );
}
