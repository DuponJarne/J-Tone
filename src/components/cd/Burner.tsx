"use client";

import { useEffect, useRef, useState } from "react";
import { BurnedDisc } from "./BurnedDisc";

export interface BurnJob {
  artist: string;
  song: string;
  /** Bestond de preset al, dan gaat het sneller. */
  again: boolean;
  /** Of het bewaren echt gelukt is. */
  saved: Promise<boolean>;
  nonce: number;
}

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * De CD branden: hij draait op, de laser loopt van binnen naar buiten en laat de
 * bedrukking achter, dan komt de titel erop en gaat hij het mapje in.
 */
export function Burner({ job, onDone }: { job: BurnJob; onDone: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"burning" | "saved" | "failed">("burning");
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let gone = false;
    const running: Animation[] = [];
    const get = (sel: string) => box.querySelector<HTMLElement>(sel)!;
    const play = (el: HTMLElement, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
      const a = el.animate(frames, { fill: "both", ...opts });
      running.push(a);
      return a.finished.catch(() => null);
    };
    const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

    void (async () => {
      const quiet = still();
      const ms = job.again ? 1100 : 2300;
      const burn = quiet
        ? null
        : [
            play(box, [{ transform: "translateY(120%)" }, { transform: "none" }], {
              duration: 480,
              easing: "cubic-bezier(0.23, 1, 0.32, 1)",
            }),
            play(
              get(".burn-spin"),
              // Hele toeren, zodat de titel daarna recht staat
              [{ transform: "rotate(0deg)" }, { transform: `rotate(${job.again ? 1080 : 2160}deg)` }],
              { duration: ms + 700, easing: "cubic-bezier(0.35, 0.1, 0.25, 1)" }
            ),
            play(get(".burn-print"), [{ "--burn": "19%" }, { "--burn": "51%" }] as Keyframe[], {
              duration: ms,
              delay: 250,
              easing: "linear",
            }),
            play(get(".burn-laser"), [{ left: "69%" }, { left: "100%" }], {
              duration: ms,
              delay: 250,
              easing: "linear",
            }),
          ];
      if (!quiet) get(".cdr-title").style.visibility = "hidden";
      const [ok] = await Promise.all([job.saved, ...(burn ?? [])]);
      if (gone) return;
      if (!ok) {
        setStatus("failed");
        // De mislukte CD valt weg, zodat de knop weer vrij is
        if (!quiet) {
          void play(
            get(".burn-disc"),
            [{ transform: "none" }, { transform: "translateY(160%) rotate(35deg)" }],
            { duration: 520, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" }
          );
        }
        await wait(4200);
        if (!gone) done.current();
        return;
      }
      setStatus("saved");
      if (quiet) {
        await wait(1600);
        if (!gone) done.current();
        return;
      }

      const title = get(".cdr-title");
      title.style.visibility = "";
      await play(
        title,
        [{ clipPath: "inset(-20% 100% -20% 0)" }, { clipPath: "inset(-20% -5% -20% 0)" }],
        { duration: 520, easing: "linear" }
      );
      await wait(420);
      if (gone) return;

      // Naar de tab met het mapje, ook als die net boven het scherm staat
      const tab = document.querySelector("[data-saved-tab]")?.getBoundingClientRect();
      const from = get(".burn-disc").getBoundingClientRect();
      const dx = tab ? tab.left + tab.width / 2 - (from.left + from.width / 2) : 0;
      const dy = tab ? Math.max(-120, tab.top) - (from.top + from.height / 2) : 0;
      get(".burn-text").style.opacity = "0";
      const away = play(
        get(".burn-disc"),
        [
          { transform: "none", opacity: 1 },
          { opacity: 1, offset: 0.8 },
          { transform: `translate(${dx}px, ${dy}px) scale(0.12)`, opacity: 0 },
        ],
        { duration: 700, easing: "cubic-bezier(0.5, 0, 0.3, 1)" }
      );
      await away;
      if (!gone) done.current();
    })();

    return () => {
      gone = true;
      running.forEach((a) => a.cancel());
    };
  }, [job]);

  return (
    <div className="burn" ref={boxRef} data-status={status}>
      <div className="burn-disc">
        <div className="burn-spin">
          <div className="burn-blank" />
          <div className="burn-print">
            <BurnedDisc artist={job.artist} song={job.song} />
          </div>
        </div>
        <i className="burn-laser" />
      </div>
      <p className="burn-text" role="status">
        {status === "failed"
          ? "This one didn't save. Try again."
          : status === "saved"
            ? "In your CD case"
            : `Burning ${job.song}`}
      </p>
    </div>
  );
}
