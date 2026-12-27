import type { MouseEvent } from "react";

const HIDDEN = "polygon(-20% -20%, 0% -20%, -40% 120%, -20% 120%)";
const WRITTEN = "polygon(-20% -20%, 170% -20%, 130% 120%, -20% 120%)";

/** Schrijft de titel in de kop letter voor letter, van links naar rechts. */
export function writeTitle(root: ParentNode, delay: number): Animation[] {
  const letters = [...root.querySelectorAll<HTMLElement>(".cd-head h1 i")];
  // Een lange titel mag niet langer op zich laten wachten dan een korte
  const step = Math.min(65, 600 / letters.length);
  return letters.map((el, i) =>
    el.animate([{ clipPath: HIDDEN }, { clipPath: WRITTEN }], {
      duration: 150,
      delay: delay + i * step,
      fill: "backwards",
      easing: "linear",
    })
  );
}

/** Zet je iets aan, dan tekent de stift de cirkel. Bij het laden van een pagina staat hij er al. */
export function drawPick(e: MouseEvent) {
  const button = (e.target as Element).closest<HTMLElement>("button[aria-pressed='false']");
  if (!button) return;
  button.dataset.draw = "";
  setTimeout(() => delete button.dataset.draw, 450);
}
