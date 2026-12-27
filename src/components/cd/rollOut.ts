import type { AlbumId } from "./albums";
import type { CdStage } from "./cdStage";
import { lendStage } from "./stagePool";

export const ROLL_MS = 1600;

type Slot = { x: number; y: number; r: number };

/** De CD die van de home naar zijn plek op de toolpagina rolt. */
export interface Roll {
  /** Rolt boven alles door terwijl React de pagina eronder opbouwt. */
  layer: HTMLElement;
  /** Starttijd op de documentklok, zodat de CD van de pagina er exact op aansluit. */
  began: number;
  /** De gitaarfoto van de home; die lost op in de kleur van de pagina. */
  photo: HTMLElement | null;
  /** De rij CD's; die klapt in terwijl de pagina binnenkomt. */
  stage: CdStage;
  homeBg: string;
}

/** Waar de CD de grond raakt, rechtop en in schermpixels. */
export function touchdown(w: number, h: number) {
  const phone = w < 768;
  const r = phone ? Math.min(w * 0.4, h * 0.24) : Math.min(h * 0.25, w * 0.2);
  const ground = h - (phone ? 64 : 14);
  return { x: w * (phone ? 0.64 : 0.66), y: ground - r, r, ground };
}

/** De plek van de reuze-CD, zoals `.cd-backdrop .cd-disc` in disc.css. */
const slotFor = (w: number, h: number): Slot => ({
  x: w * 0.91,
  y: h,
  r: Math.min(1400, Math.max(860, w * 0.74)) / 2,
});

/**
 * Over de grond naar rechts en naar je toe: de CD groeit en de grond zakt onder je weg.
 * Na de val stuitert hij nog twee keer. Hij draait precies zo ver als hij rolt.
 */
function path(w: number, h: number, slot: Slot) {
  const start = touchdown(w, h);
  const last = 96;
  const steps = [];
  let turn = 0;
  let before = start.x;
  for (let i = 0; i <= last; i++) {
    const t = i / last;
    // Vertrekt met de vaart van de val, die ook al naar rechts ging
    const k = 0.9 * (t ** 3 - 2 * t ** 2 + t) + 3 * t ** 2 - 2 * t ** 3;
    const near = k ** 1.3;
    const r = start.r + (slot.r - start.r) * near;
    const x = start.x + (slot.x - start.x) * k;
    const floor = start.ground + (slot.y + slot.r - start.ground) * near;
    const hop = (from: number, to: number, high: number) => {
      const s = (t - from) / (to - from);
      return s > 0 && s < 1 ? 4 * high * h * s * (1 - s) : 0;
    };
    turn += ((x - before) / r) * (180 / Math.PI);
    before = x;
    steps.push({ x, y: floor - r - hop(0, 0.2, 0.06) - hop(0.2, 0.31, 0.014), r, turn });
  }
  return steps;
}

/** De rolbeweging op een disc die op `slot` ligt. */
export function rollTo(disc: Element, spin: Element, slot: Slot, began: number) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const steps = path(w, h, slot);
  const timing = { duration: ROLL_MS, fill: "both" } as const;
  const moves = [
    disc.animate(
      steps.map((s) => ({
        transform: `translate(${s.x - slot.x}px, ${s.y - slot.y}px) scale(${s.r / slot.r})`,
      })),
      timing
    ),
    spin.animate(steps.map((s) => ({ transform: `rotate(${s.turn}deg)` })), timing),
  ];
  moves.forEach((m) => (m.startTime = began));
  return { moves, rest: steps.at(-1)!.turn };
}

/**
 * Neemt de neergekomen 3D-CD over met een platte kopie. Die beweegt op de compositor,
 * dus hij rolt door terwijl de pagina wordt opgebouwd.
 */
export function rollOut(album: AlbumId, print: HTMLElement, stage: CdStage): Roll {
  const slot = slotFor(window.innerWidth, window.innerHeight);
  const layer = document.createElement("div");
  layer.className = "cd-roll cd-roll-out";
  layer.dataset.tape = album;
  layer.ariaHidden = "true";
  const holder = document.createElement("div");
  Object.assign(holder.style, {
    left: `${slot.x - slot.r}px`,
    top: `${slot.y - slot.r}px`,
    width: `${slot.r * 2}px`,
  });
  const disc = print.cloneNode(true) as HTMLElement;
  disc.querySelector("canvas")!.getContext("2d")?.drawImage(print.querySelector("canvas")!, 0, 0);
  holder.append(disc);
  layer.append(holder);

  const strat = document.querySelector<HTMLElement>(".cd-home > .cd-strat");
  const photo = strat?.cloneNode() as HTMLImageElement | undefined;
  if (photo) photo.decoding = "sync";

  lendStage();
  document.body.append(layer);
  const began = document.timeline.currentTime as number;
  const { moves } = rollTo(holder, disc.querySelector(".cd-disc-spin")!, slot, began);
  moves[0].onfinish = () => layer.remove();
  return { layer, began, photo: photo ?? null, stage, homeBg: getComputedStyle(document.body).backgroundColor };
}
