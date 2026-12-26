"use client";

import { CSSProperties, useEffect, useState } from "react";
import { findCover, knownCover, songKey } from "@/lib/covers";
import "./disc.css";
import "./burned.css";

interface BurnedDiscProps {
  artist: string;
  song: string;
}

const INKS = ["#14151a", "#14151a", "#1c3fae", "#b3201a"];

/** Zelfde song, zelfde stift en zelfde scheve hand. */
function hand(key: string) {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { ink: INKS[h % INKS.length], tilt: ((h >> 4) % 7) - 3 };
}

/** Lange titels over twee regels, zo gelijk mogelijk verdeeld. */
function twoLines(title: string) {
  const words = title.split(/\s+/);
  if (title.length <= 13 || words.length < 2) return [title];
  let best = [title];
  let width = Infinity;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const w = Math.max(pair[0].length, pair[1].length);
    if (w < width) [best, width] = [pair, w];
  }
  return best;
}

/** Een zelfgebrande CD: albumhoes erop gedrukt als die er is, titel in stift. */
export function BurnedDisc({ artist, song }: BurnedDiscProps) {
  const [cover, setCover] = useState<string | null>(() => knownCover({ artist, song }));

  useEffect(() => {
    let gone = false;
    setCover(knownCover({ artist, song }));
    void findCover({ artist, song }).then((url) => {
      if (!gone) setCover(url);
    });
    return () => {
      gone = true;
    };
  }, [artist, song]);

  const { ink, tilt } = hand(songKey({ artist, song }));
  // "Song (Live / Remastered)" past niet op een CD
  const short = song.replace(/\s*[([].*$/, "").trim() || song;
  const lines = twoLines(short.length > 34 ? `${short.slice(0, 32).trim()}…` : short);
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(lines.length > 1 ? 10 : 14, 122 / longest);

  return (
    <div
      className="cd-disc cdr"
      data-cover={cover ? "" : undefined}
      style={{ "--marker": ink, "--tilt": `${tilt}deg`, "--size": `${size}cqw` } as CSSProperties}
      aria-hidden="true"
    >
      <div className="cdr-face">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" draggable={false} onError={() => setCover(null)} />
        ) : (
          <span className="cdr-artist">{artist.length > 22 ? `${artist.slice(0, 20)}…` : artist}</span>
        )}
        <span className="cdr-title">
          {lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </span>
      </div>
      <div className="cd-disc-hub" />
      <div className="cd-disc-sheen" />
    </div>
  );
}
