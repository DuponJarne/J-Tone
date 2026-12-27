import type { AlbumId } from "./albums";
import { DRIFT_MS, driftOf } from "./DiscLanding";
import { snapshot } from "./DiscRoll";

/** Wat er van een toolpagina overblijft terwijl de home er al onder ligt. */
export interface Departure {
  album: AlbumId;
  /** De reuze-CD rechtsonder: midden, straal, stand in graden en dekking. */
  disc: { x: number; y: number; r: number; angle: number; opacity: number };
  /** Kleur en CD, achter de 3D. */
  behind: HTMLElement;
  /** De inhoud, ervoor. */
  page: HTMLElement;
  bar: string;
}

const layer = (album: AlbumId, content: Element) => {
  const el = document.createElement("div");
  el.className = "cd-ghost cd-leave";
  el.dataset.tape = album;
  el.inert = true;
  el.append(content);
  return el;
};

/** Neemt een stilstaande kopie van de pagina, net voor de home haar plaats inneemt. */
export function leavePage(album: AlbumId): Departure | null {
  const chassis = document.querySelector<HTMLElement>(".jt-studio-chassis");
  const backdrop = chassis?.querySelector<HTMLElement>(":scope > .cd-backdrop");
  const disc = backdrop?.querySelector<HTMLElement>(".cd-disc");
  const spin = disc?.querySelector<HTMLElement>(".cd-disc-spin");
  const print = spin?.querySelector("canvas");
  const sheet = chassis?.querySelector<HTMLElement>(":scope > .cd-page");
  if (!chassis || !backdrop || !disc || !spin || !print || !sheet) return null;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;

  const box = disc.getBoundingClientRect();
  const angle = ((Number(driftOf(spin)?.currentTime ?? 0) % DRIFT_MS) / DRIFT_MS) * 360;
  const opacity = Number(getComputedStyle(disc).opacity);

  const back = backdrop.cloneNode(true) as HTMLElement;
  // Ga je terug terwijl de CD nog rolt, dan staat de vorige home hier nog in
  back.querySelectorAll(".cd-strat, .cd-canvas").forEach((el) => el.remove());
  const flat = back.querySelector<HTMLElement>(".cd-disc")!;
  const turned = flat.querySelector<HTMLElement>(".cd-disc-spin")!;
  flat.style.opacity = `${opacity}`;
  turned.style.animation = "none";
  turned.style.transform = `rotate(${angle}deg)`;
  turned.querySelector("canvas")!.getContext("2d")?.drawImage(print, 0, 0);

  const nav = chassis.querySelector(":scope > .jt-nav");
  return {
    album,
    disc: { x: box.left + box.width / 2, y: box.top + box.height / 2, r: box.width / 2, angle, opacity },
    behind: layer(album, back),
    page: layer(album, snapshot(sheet)),
    bar: nav ? getComputedStyle(nav).backgroundColor : "transparent",
  };
}

/** Schuift de oude pagina naar rechts weg, zoals bij elke wissel, terwijl haar kleur oplost. */
export function clearPage({ behind, page, bar }: Departure) {
  const slide = { duration: 1000, easing: "cubic-bezier(0.6, 0, 0.2, 1)", fill: "both" } as const;
  const fade = { duration: 800, easing: "ease-in-out", fill: "both" } as const;
  const strip = document.createElement("div");
  strip.className = "cd-leave-bar";
  behind.append(strip);
  const back = behind.querySelector(".cd-backdrop")!;
  const tabs = document.querySelector(".cd-home ~ nav");
  const moves = [
    page.firstElementChild!.animate(
      [{ transform: "none" }, { transform: `translateX(${window.innerWidth}px)` }],
      slide
    ),
    back.animate([{}, { backgroundColor: "transparent" }], fade),
    back
      .querySelector(".cd-backdrop-view")!
      .animate([{ opacity: 1 }, { opacity: 0 }], { ...fade, pseudoElement: "::after" }),
    strip.animate([{ backgroundColor: bar }, { backgroundColor: "transparent" }], fade),
  ];
  // De balk onderaan op gsm is die van de home zelf
  tabs?.animate([{ backgroundColor: bar }, {}], fade);
  return () => {
    moves.forEach((m) => m.cancel());
    strip.remove();
    behind.remove();
    page.remove();
  };
}
