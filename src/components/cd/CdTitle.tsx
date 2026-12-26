"use client";

import { useLayoutEffect, useRef } from "react";
import { ALBUMS } from "./albums";

interface CdTitleProps {
  /** Plaats in ALBUMS. */
  index: number;
  /** Pas als de home in beeld is, anders speelt de eerste keer ongezien af. */
  show: boolean;
  live: boolean;
}

const TURN_MS = 620;
const STEP_MS = 28;
/** Elke letter is de voorkant van een blokje; zo staat hij `deg` graden gekanteld. */
const face = (deg: number) =>
  `perspective(6em) translateZ(-0.42em) rotateX(${deg}deg) translateZ(0.42em)`;

/** Vooruit bladeren rolt omhoog (1), terug omlaag (-1). */
export function turnDirection(before: number | null, index: number) {
  const ahead = before === null ? 1 : (index - before + ALBUMS.length) % ALBUMS.length;
  return ahead <= ALBUMS.length / 2 ? 1 : -1;
}

/** Losse letters, precies waar ze in de gewone tekst staan (dus met behoud van spatiëring). */
function letters(text: HTMLElement, box: HTMLElement, { id, title }: (typeof ALBUMS)[number]) {
  const node = text.firstChild!;
  const origin = text.getBoundingClientRect();
  const range = document.createRange();
  return [...title].flatMap((ch, i) => {
    if (ch === " ") return [];
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    const el = document.createElement("span");
    el.textContent = ch;
    const left = `${range.getBoundingClientRect().left - origin.left}px`;
    el.style.left = left;
    // Elke letter draagt zijn stukje van de golf, zodat de kleur er van bij het begin is
    const tint = document.createElement("span");
    tint.className = "cd-title-wave";
    tint.dataset.tape = id;
    tint.textContent = ch;
    tint.style.setProperty("--at", left);
    el.append(tint);
    box.append(el);
    return el;
  });
}

/** De grote titel: letters kantelen één voor één om, zoals een case die over zijn rand rolt. */
export function CdTitle({ index, show, live }: CdTitleProps) {
  const textRef = useRef<HTMLSpanElement>(null);
  const boxRef = useRef<HTMLSpanElement>(null);
  const waveRef = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);
  const { id, title, color } = ALBUMS[index];

  useLayoutEffect(() => {
    const text = textRef.current;
    const box = boxRef.current;
    const wave = waveRef.current;
    const before = shown.current;
    if (!show || !text || !box || before === index) return;
    shown.current = index;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const dir = turnDirection(before, index);
    const ink = getComputedStyle(text).color;
    const timing = (i: number, wait = 0): KeyframeAnimationOptions => ({
      duration: TURN_MS,
      delay: wait + i * STEP_MS,
      easing: "cubic-bezier(0.5, 0, 0.15, 1)",
      fill: "both",
    });

    if (before !== null) {
      const was = ALBUMS[before];
      text.textContent = was.title;
      letters(text, box, was).forEach((el, i) =>
        el.animate(
          [
            { transform: face(0), color: ink, opacity: 1 },
            { opacity: 1, offset: 0.7 },
            { transform: face(90 * dir), color: was.color, opacity: 0 },
          ],
          timing(i)
        )
      );
      text.textContent = title;
    }
    const turning = letters(text, box, ALBUMS[index]).map((el, i) =>
      el.animate(
        [
          { transform: face(-90 * dir), color, opacity: 0 },
          { color, opacity: 1, offset: 0.3 },
          { color, offset: 0.62 },
          { transform: face(0), color: ink, opacity: 1 },
        ],
        timing(i, before === null ? 120 : 0)
      )
    );
    text.style.opacity = "0";
    if (wave) wave.style.opacity = "0";
    const clear = () => {
      box.replaceChildren();
      text.style.opacity = "";
      if (wave) wave.style.opacity = "";
    };
    turning[turning.length - 1].onfinish = clear;
    return clear;
  }, [index, show, title, color]);

  return (
    <h1 className="cd-title" aria-live={live ? "polite" : "off"}>
      <span ref={textRef}>{title}</span>
      <span ref={waveRef} className="cd-title-wave" data-tape={id} aria-hidden="true">
        {title}
      </span>
      <span ref={boxRef} className="cd-title-turn" aria-hidden="true" />
    </h1>
  );
}
