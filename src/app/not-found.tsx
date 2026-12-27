import type { Metadata } from "next";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import "@/components/cd/disc.css";
import "@/components/cd/marker.css";
import "@/components/cd/lost.css";

export const metadata: Metadata = { title: "Page not found | J-Tone" };

/** Krassen op de CD, in een vlak van 200 bij 200. */
const SCRATCHES = [
  "M22 74 96 34",
  "M30 86 74 60",
  "M128 22C140 48 158 66 184 78",
  "M140 20C150 40 164 54 180 62",
  "M18 128 60 150",
  "M112 186 172 138",
  "M126 184 158 160",
  "M150 100 190 108",
];

export default function NotFound() {
  return (
    <div className="jt-studio-chassis lost" data-tape="song-to-amp">
      <div className="lost-theme">
        <ThemeToggle />
      </div>
      <main>
        <div className="cd-disc" aria-hidden="true">
          <div className="lost-spin">
            <span className="lost-title">this one skips</span>
            <svg viewBox="0 0 200 200">
              {SCRATCHES.map((d) => (
                <path key={d} d={d} />
              ))}
            </svg>
          </div>
          <div className="cd-disc-hub" />
          <div className="cd-disc-sheen" />
        </div>
        <div>
          <h1 className="mk mk-big">Nothing on this track</h1>
          <p>There is no page at this address. The other CDs still play fine.</p>
          <Link href="/" className="jt-btn-primary jt-btn-press">
            Back to all CDs
          </Link>
        </div>
      </main>
    </div>
  );
}
