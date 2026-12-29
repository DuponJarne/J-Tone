"use client";

import { RefObject, useEffect, useRef } from "react";
import type { AlbumId } from "./albums";
import { Disc2D } from "./Disc2D";
import { writeTitle } from "./pen";
import { DRIFT_MS, driftOf, setDrift } from "./DiscLanding";

/** Eén rustige omwenteling van de CD in de kop. */
export const TURN_MS = 14000;
/** Stand van die CD, `ahead` ms vanaf nu. */
const angleIn = (ahead: number) =>
  ((((document.timeline.currentTime as number) + ahead) % TURN_MS) / TURN_MS) * 360;

interface DiscRollProps {
  from: AlbumId;
  to: AlbumId;
  /** De kop en inhoud van de pagina, zonder de navigatiebalk. */
  page: RefObject<HTMLDivElement | null>;
  onSwap: () => void;
  onDone: () => void;
}

/** Stilstaande kopie van de pagina, zodat de oude nog weg kan rollen terwijl de nieuwe er al is. */
export function snapshot(sheet: HTMLElement) {
  const copy = sheet.cloneNode(true) as HTMLElement;
  // Wat je koos en wat er getekend is, zit niet in de HTML zelf
  const selects = copy.querySelectorAll("select");
  sheet.querySelectorAll("select").forEach((s, i) => (selects[i].value = s.value));
  const canvases = copy.querySelectorAll("canvas");
  sheet.querySelectorAll("canvas").forEach((c, i) => {
    if (c.width && c.height) canvases[i].getContext("2d")?.drawImage(c, 0, 0);
  });
  // De rondgaande doosjes blijven in de kopie staan waar ze net waren
  const loop = ".cases[data-loop] > .case";
  const cases = copy.querySelectorAll<HTMLElement>(loop);
  sheet.querySelectorAll(loop).forEach((c, i) => {
    const { transform, visibility } = getComputedStyle(c);
    Object.assign(cases[i].style, { transform, visibility });
  });
  copy.style.top = `${sheet.getBoundingClientRect().top}px`;
  return copy;
}

/**
 * De reuze-CD staat met zijn midden op de onderrand: je ziet alleen de bovenste helft.
 * De oude bedrukking blijft op die helft liggen, de nieuwe komt eronder. Een halve slag
 * rechtsom en de nieuwe ligt boven, zonder dat je ziet waar ze wisselen.
 */
function halfTurn(sheet: HTMLElement) {
  const spin = sheet.parentElement?.querySelector<HTMLElement>(":scope > .cd-backdrop .cd-disc-spin");
  const canvas = spin?.querySelector("canvas");
  if (!spin || !canvas) return null;
  const drift = driftOf(spin);
  const angle = ((Number(drift?.currentTime ?? 0) % DRIFT_MS) / DRIFT_MS) * 360;

  const old = canvas.cloneNode() as HTMLCanvasElement;
  old.getContext("2d")?.drawImage(canvas, 0, 0);
  // De disc begint op zijn kop, zodat de nieuwe bedrukking rechtop landt; de oude draaien we
  // zoveel terug dat je daar niets van ziet
  old.style.transform = `rotate(${angle - 180}deg)`;
  const cover = document.createElement("div");
  cover.className = "cd-disc-old";
  cover.append(old);
  spin.append(cover);
  setDrift(spin, 180);
  drift?.pause();

  return {
    spin,
    done: () => {
      cover.remove();
      setDrift(spin, 0);
    },
  };
}

/**
 * Eén beweging van links naar rechts: de CD rolt met zijn pagina rechts het beeld uit,
 * de volgende rolt op dezelfde hoogte van links binnen. Ze blijven even groot.
 * De reuze-CD op de achtergrond blijft staan en draait door naar de volgende.
 */
export function DiscRoll({ from, to, page, onSwap, onDone }: DiscRollProps) {
  const ghostRef = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const oldRef = useRef<HTMLDivElement>(null);
  const newRef = useRef<HTMLDivElement>(null);
  const oldSpin = useRef<HTMLDivElement>(null);
  const newSpin = useRef<HTMLDivElement>(null);
  const cb = useRef({ onSwap, onDone });
  useEffect(() => {
    cb.current = { onSwap, onDone };
  });

  useEffect(() => {
    let gone = false;
    let raf = 0;
    let follow: (() => void) | null = null;
    let big: ReturnType<typeof halfTurn> = null;
    const running: Animation[] = [];
    const run = (el: Element, a: string, b: string, options: KeyframeAnimationOptions) => {
      const anim = el.animate([{ transform: a }, { transform: b }], { fill: "both", ...options });
      running.push(anim);
      return anim;
    };
    const sheet = page.current;
    const ghost = ghostRef.current;

    const begin = () => {
      const oldDisc = oldRef.current;
      const newDisc = newRef.current;
      const slot = () => sheet?.querySelector(".cd-head-disc")?.getBoundingClientRect();
      const start = slot();
      if (
        !sheet || !ghost || !oldDisc || !newDisc || !start ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        cb.current.onSwap();
        cb.current.onDone();
        return;
      }
      const w = window.innerWidth;
      const size = start.width;
      oldDisc.style.width = newDisc.style.width = `${size}px`;
      const at = (left: number, top: number) => `translate(${left}px, ${top}px)`;
      // Echt rollen: de afgelegde weg bepaalt hoe ver de CD draait
      const rolled = (distance: number) => (distance / (size / 2)) * (180 / Math.PI);

      const angle = angleIn(0);
      oldDisc.style.transform = at(start.left, start.top);
      newDisc.style.transform = `translateX(${-2 * w}px)`;
      oldSpin.current!.style.transform = `rotate(${angle}deg)`;
      ghost.replaceChildren(snapshot(sheet));
      big = halfTurn(sheet);
      sheet.dataset.rolling = "";
      sheet.style.transform = `translateX(${-w}px)`;
      cb.current.onSwap();

      const roll = () => {
        // Scroll je al terwijl de CD nog rolt, dan rolt hij met de pagina mee
        const from = window.scrollY;
        follow = () => {
          if (stage.current) stage.current.style.transform = `translateY(${from - window.scrollY}px)`;
        };
        window.addEventListener("scroll", follow, { passive: true });
        sheet.style.transform = "";
        const end = slot() ?? start;
        // Alles deelt dezelfde tijd en curve, dus oud en nieuw schuiven als één strook
        const timing = { duration: 1100, easing: "cubic-bezier(0.6, 0, 0.2, 1)" };
        run(ghost, "none", `translateX(${w}px)`, timing);
        if (big)
          run(big.spin, "rotate(180deg)", "rotate(360deg)", {
            duration: 1700,
            easing: "cubic-bezier(0.5, 0, 0.15, 1)",
          });
        run(sheet, `translateX(${-w}px)`, "none", timing);
        run(oldDisc, at(start.left, start.top), at(w, start.top), timing);
        run(oldSpin.current!, `rotate(${angle}deg)`, `rotate(${angle + rolled(w - start.left)}deg)`, timing);
        // De pagina staat er al; de CD rolt rustig na en komt een seconde later aan
        const arrive = { duration: 2100, easing: "cubic-bezier(0.3, 0.3, 0.65, 1)" };
        const rest = angleIn(arrive.duration);
        // De titel wordt pas geschreven als hij rechts van de CD staat, zodat ze niet over elkaar lopen
        running.push(...writeTitle(sheet, 850));
        sheet.querySelectorAll(".cd-head-text > p").forEach((el) =>
          running.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 340, delay: 1100, fill: "backwards" }))
        );
        run(newSpin.current!, `rotate(${rest - rolled(end.left + size)}deg)`, `rotate(${rest}deg)`, arrive);
        run(newDisc, at(-size, end.top), at(end.left, end.top), arrive).onfinish = () => !gone && cb.current.onDone();
      };

      // Pas vertrekken als de nieuwe pagina getekend is, anders valt het begin weg
      const swapped = performance.now();
      let last = swapped;
      let smooth = 0;
      const wait = (now: number) => {
        smooth = now - last < 30 ? smooth + 1 : 0;
        last = now;
        if (smooth < 3 && now - swapped < 600) raf = requestAnimationFrame(wait);
        else roll();
      };
      raf = requestAnimationFrame(wait);
    };
    raf = requestAnimationFrame(begin);

    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      if (follow) window.removeEventListener("scroll", follow);
      running.forEach((a) => a.cancel());
      big?.done();
      ghost?.replaceChildren();
      if (!sheet) return;
      sheet.style.transform = "";
      delete sheet.dataset.rolling;
    };
  }, [page]);

  return (
    <>
      <div ref={ghostRef} className="cd-ghost" data-tape={from} aria-hidden="true" inert />
      <div ref={stage} className="cd-roll" aria-hidden="true">
        <div ref={oldRef}>
          <Disc2D ref={oldSpin} album={from} />
        </div>
        <div ref={newRef}>
          <Disc2D ref={newSpin} album={to} />
        </div>
      </div>
    </>
  );
}
