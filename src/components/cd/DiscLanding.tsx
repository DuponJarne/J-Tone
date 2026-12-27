"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { writeTitle } from "./pen";
import { Roll, ROLL_MS, rollTo } from "./rollOut";
import { keepStage } from "./stagePool";

/** Eén omwenteling van de reuze-CD, zoals `cd-drift` in disc.css. */
export const DRIFT_MS = 120000;

/** Het trage draaien van de reuze-CD verdergaan laten vanaf een stand in graden. */
export function setDrift(spin: Element, angle: number) {
  const drift = driftOf(spin);
  if (!drift) return;
  drift.currentTime = (((angle % 360) + 360) % 360) * (DRIFT_MS / 360);
  drift.play();
}
export const driftOf = (spin: Element) => spin.getAnimations().find((a) => "animationName" in a);

interface DiscLandingProps {
  roll: Roll;
  onDone: () => void;
}

/**
 * De CD van de home rolt naar rechtsonder en wordt de reuze-CD van de pagina. De rij
 * klapt in, de hoek rechtsonder in, terwijl de pagina van links binnenschuift. Klikken slaat over.
 */
export function DiscLanding({ roll, onDone }: DiscLandingProps) {
  const cb = useRef(onDone);
  useEffect(() => {
    cb.current = onDone;
  });

  useLayoutEffect(() => {
    const chassis = document.querySelector<HTMLElement>(".jt-studio-chassis");
    const backdrop = chassis?.querySelector<HTMLElement>(":scope > .cd-backdrop");
    const view = backdrop?.querySelector<HTMLElement>(".cd-backdrop-view");
    const disc = view?.querySelector<HTMLElement>(".cd-disc");
    const spin = disc?.querySelector<HTMLElement>(".cd-disc-spin");
    const sheet = chassis?.querySelector<HTMLElement>(":scope > .cd-page");
    const done = () => {
      roll.layer.remove();
      cb.current();
    };
    if (!chassis || !backdrop || !view || !disc || !spin || !sheet) {
      keepStage(roll.stage);
      return done();
    }

    const skip = new AbortController();
    window.addEventListener("pointerdown", done, { signal: skip.signal });
    window.addEventListener("keydown", (e) => e.key === "Escape" && done(), { signal: skip.signal });

    // De CD mag tijdens het rollen ook achter de navigatiebalk komen
    view.dataset.landing = "";
    roll.stage.follow(view);
    if (roll.photo) view.prepend(roll.photo);
    const box = disc.getBoundingClientRect();
    const slot = { x: box.left + box.width / 2, y: box.top + box.height / 2, r: box.width / 2 };
    // Zelfde baan en zelfde klok als de kopie erboven, dus die kan ongemerkt weg
    const { moves: rolling, rest } = rollTo(disc, spin, slot, roll.began);
    rolling[0].onfinish = done;

    const fade = { duration: 900, fill: "both", easing: "ease-in-out" } as const;
    const settle = { duration: 800, fill: "both", easing: "ease-in-out" } as const;
    const bar = chassis.querySelector(":scope > .jt-nav");
    const tabs = chassis.querySelector(":scope > nav");
    const dim = [
      disc.animate([{ opacity: 1 }, {}], settle),
      view.animate([{ opacity: 0 }, { opacity: 1 }], { ...settle, pseudoElement: "::after" }),
    ];
    dim.forEach((m) => (m.startTime = roll.began + ROLL_MS - settle.duration));
    const moves = [
      sheet.animate([{ transform: `translateX(${-window.innerWidth}px)` }, { transform: "none" }], {
        duration: 1000,
        fill: "both",
        easing: "cubic-bezier(0.6, 0, 0.2, 1)",
      }),
      backdrop.animate([{ backgroundColor: roll.homeBg }, {}], fade),
      ...(roll.photo ? [roll.photo.animate([{}, { opacity: 0 }], fade)] : []),
      ...(bar ? [bar.animate([{ backgroundColor: "transparent" }, {}], fade)] : []),
      ...(tabs ? [tabs.animate([{ backgroundColor: roll.homeBg }, {}], fade)] : []),
      ...writeTitle(chassis, 750),
    ];
    moves.forEach((m) => m.pause());

    // Pas schuiven als de frames weer vlot lopen, anders valt het begin weg
    const held = performance.now();
    let last = held;
    let smooth = 0;
    let raf = 0;
    const wait = (now: number) => {
      smooth = now - last < 30 ? smooth + 1 : 0;
      last = now;
      if (smooth < 3 && now - held < 400) {
        raf = requestAnimationFrame(wait);
        return;
      }
      roll.layer.remove();
      roll.stage.fold();
      moves.forEach((m) => m.play());
    };
    raf = requestAnimationFrame(wait);

    return () => {
      skip.abort();
      cancelAnimationFrame(raf);
      rolling[0].onfinish = null;
      setDrift(spin, rest);
      [...rolling, ...dim, ...moves].forEach((m) => m.cancel());
      roll.photo?.remove();
      keepStage(roll.stage);
      delete view.dataset.landing;
    };
  }, [roll]);

  // Vangt de klik waarmee je overslaat, anders druk je blind op iets van de pagina eronder
  return <div className="cd-landing" aria-hidden="true" />;
}
