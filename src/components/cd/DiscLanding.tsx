"use client";

import { writeTitle } from "./pen";
import { useEffect, useLayoutEffect, useRef } from "react";

/** Straal waarop de 3D-disc van de home stil hangt; hier neemt de CD van de pagina het over. */
export const heldRadius = (w: number, h: number) => Math.min(w * 0.5, h * 0.38);
/** Hoe snel hij op dat moment draait, in graden per seconde. */
export const HELD_SPEED = 309;

const ROLL_MS = 1350;
/** Eén omwenteling van de reuze-CD, zoals `cd-drift` in disc.css. */
export const DRIFT_MS = 120000;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.4 ? 0.5 * (t / 0.4) ** 2.4 : 1 - 0.5 * ((1 - t) / 0.6) ** 3.6);

/** Het trage draaien van de reuze-CD verdergaan laten vanaf een stand in graden. */
export function setDrift(spin: Element, angle: number) {
  const drift = driftOf(spin);
  if (!drift) return;
  drift.currentTime = (((angle % 360) + 360) % 360) * (DRIFT_MS / 360);
  drift.play();
}
export const driftOf = (spin: Element) => spin.getAnimations().find((a) => "animationName" in a);

interface DiscLandingProps {
  /** Stand van de disc in graden, zodat hij doordraait waar de 3D-disc stopte. */
  angle: number;
  onDone: () => void;
}

/**
 * De CD die uit het doosje kwam rolt naar rechtsonder en wordt de reuze-CD van de pagina.
 * Het is die CD zelf die beweegt; de inhoud verschijnt eroverheen. Klikken slaat over.
 */
export function DiscLanding({ angle, onDone }: DiscLandingProps) {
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
    if (!chassis || !backdrop || !view || !disc || !spin) return cb.current();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return cb.current();

    const skip = new AbortController();
    const stop = () => cb.current();
    window.addEventListener("pointerdown", stop, { signal: skip.signal });
    window.addEventListener("keydown", (e) => e.key === "Escape" && stop(), { signal: skip.signal });

    // De CD mag tijdens het rollen ook achter de navigatiebalk komen
    view.dataset.landing = "";
    const slot = disc.getBoundingClientRect();
    const dx = window.innerWidth / 2 - (slot.left + slot.width / 2);
    const dy = window.innerHeight / 2 - (slot.top + slot.height / 2);
    const small = heldRadius(window.innerWidth, window.innerHeight) / (slot.width / 2);

    // Eerst naar rechts, dan steeds meer naar beneden
    const path = Array.from({ length: 31 }, (_, i) => {
      const k = ease(i / 30);
      return {
        transform: `translate(${lerp(dx, 0, k)}px, ${lerp(dy, 0, k ** 1.7)}px) scale(${lerp(small, 1, k)})`,
      };
    });
    const homeBg = getComputedStyle(document.body).backgroundColor;
    const fade = { duration: 520, delay: 560, fill: "both", easing: "ease-out" } as const;
    const moves = [
      disc.animate(path, { duration: ROLL_MS, fill: "both" }),
      disc.animate([{ opacity: 1 }, {}], { duration: 800, delay: ROLL_MS - 800, fill: "both" }),
      view.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 800,
        delay: ROLL_MS - 800,
        fill: "both",
        pseudoElement: "::after",
      }),
      backdrop.animate([{ backgroundColor: homeBg }, {}], { duration: 900, fill: "both", easing: "ease-in-out" }),
      ...[...chassis.querySelectorAll(":scope > .jt-nav, :scope > nav, .cd-head, main")].map((el) =>
        el.animate([{ opacity: 0 }, { opacity: 1 }], fade)
      ),
      ...writeTitle(chassis, 600),
    ];
    moves.forEach((m) => m.pause());

    // Zolang de pagina nog tekent blijft de CD op zijn plek doordraaien
    const held = performance.now();
    let turning = spin.animate(
      [{ transform: `rotate(${angle}deg)` }, { transform: `rotate(${angle + HELD_SPEED * 5}deg)` }],
      { duration: 5000, fill: "both" }
    );
    let rest = angle;
    let raf = 0;

    const roll = () => {
      const from = angle + (Number(turning.currentTime ?? 0) / 1000) * HELD_SPEED;
      const seconds = ROLL_MS / 1000;
      // Landt rechtop, met minstens een halve slag onderweg
      const turn = 180 + ((((180 - from) % 360) + 360) % 360);
      rest = from + turn;
      // Neemt de draaisnelheid over en remt af tot het trage tempo van de achtergrond
      const steps = Array.from({ length: 31 }, (_, i) => {
        const t = i / 30;
        const a =
          (t ** 3 - 2 * t ** 2 + t) * HELD_SPEED * seconds +
          (3 * t ** 2 - 2 * t ** 3) * turn +
          (t ** 3 - t ** 2) * (360 / (DRIFT_MS / 1000)) * seconds;
        return { transform: `rotate(${from + a}deg)` };
      });
      const slowing = spin.animate(steps, { duration: ROLL_MS, fill: "both" });
      turning.cancel();
      turning = slowing;
      moves.forEach((m) => m.play());
      moves[0].onfinish = () => cb.current();
    };

    // Pas rollen als de frames weer vlot lopen (of na uiterlijk 0,7 s), anders valt het begin weg
    let last = held;
    let smooth = 0;
    const wait = (now: number) => {
      smooth = now - last < 30 ? smooth + 1 : 0;
      last = now;
      if (smooth < 4 && now - held < 700) raf = requestAnimationFrame(wait);
      else roll();
    };
    raf = requestAnimationFrame(wait);

    return () => {
      skip.abort();
      cancelAnimationFrame(raf);
      moves[0].onfinish = null;
      setDrift(spin, rest);
      [...moves, turning].forEach((m) => m.cancel());
      delete view.dataset.landing;
    };
  }, [angle]);

  // Vangt de klik waarmee je overslaat, anders druk je blind op iets van de pagina eronder
  return <div className="cd-landing" aria-hidden="true" />;
}
