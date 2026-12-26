import type { AlbumId } from "./albums";
import { Disc2D } from "./Disc2D";

/**
 * De kleur en de reuze-CD achter een toolpagina. Blijft staan bij een wissel: DiscRoll draait
 * de CD een halve slag, waarna de volgende bovenligt.
 */
export function Backdrop({ album }: { album: AlbumId }) {
  return (
    <div className="cd-backdrop" aria-hidden="true">
      <div className="cd-backdrop-view">
        <Disc2D album={album} />
      </div>
    </div>
  );
}
