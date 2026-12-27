import { DRIFT_MS, driftOf } from "./DiscLanding";

/** Graden per milliseconde als niemand eraan zit. */
const DRIFT = 360 / DRIFT_MS;
const FASTEST = 1.2;
/** Hoe traag een losgelaten CD uitdraait. */
const COAST_MS = 900;
const BUSY = "button, a, input, select, textarea, label, svg, canvas, img, [role]:not([role='status'])";

/** Alleen lege plekken tellen: tekst kun je blijven selecteren en knoppen blijven knoppen. */
function isFree(target: EventTarget | null) {
  if (!(target instanceof Element) || target.closest(BUSY)) return false;
  if (!["auto", "default", "grab"].includes(getComputedStyle(target).cursor)) return false;
  return ![...target.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
}

/**
 * De reuze-CD op de achtergrond vastpakken en eraan draaien. Hij ligt onder de pagina, dus we
 * luisteren op de pagina zelf. Losgelaten draait hij uit tot zijn gewone trage tempo.
 */
export function scratchable(chassis: HTMLElement) {
  const off = new AbortController();
  let held: { id: number; cx: number; cy: number; radius: number; last: number } | null = null;
  let trail: { t: number; a: number }[] = [];
  let angle = 0;
  let raf = 0;

  const parts = () => {
    const backdrop = chassis.querySelector<HTMLElement>(":scope > .cd-backdrop");
    const disc = backdrop?.querySelector<HTMLElement>(".cd-disc");
    const spin = disc?.querySelector<HTMLElement>(".cd-disc-spin");
    const drift = spin && driftOf(spin);
    // Tijdens een paginawissel is de CD van de overgang
    const taken =
      chassis.querySelector(":scope > .cd-page[data-rolling]") || backdrop?.querySelector("[data-landing]");
    return backdrop && disc && drift && !taken ? { backdrop, disc, drift } : null;
  };
  const show = (drift: Animation) => {
    drift.currentTime = ((((angle % 360) + 360) % 360) / 360) * DRIFT_MS;
  };
  const over = (e: PointerEvent, disc: HTMLElement) => {
    const box = disc.getBoundingClientRect();
    const radius = box.width / 2;
    const cx = box.left + radius;
    const cy = box.top + radius;
    const r = Math.hypot(e.clientX - cx, e.clientY - cy);
    return r < radius && r > radius * 0.13 ? { cx, cy, radius } : null;
  };
  const bearing = (e: PointerEvent, c: { cx: number; cy: number }) =>
    (Math.atan2(e.clientY - c.cy, e.clientX - c.cx) * 180) / Math.PI;

  const letGo = () => {
    if (!held) return;
    held = null;
    delete chassis.dataset.held;
    const now = performance.now();
    const recent = trail.filter((p) => now - p.t < 90);
    const first = recent[0];
    const last = recent[recent.length - 1];
    // Hield je hem even stil, dan is er geen vaart meer
    let speed = first && last && last.t - first.t > 8 ? (last.a - first.a) / (last.t - first.t) : 0;
    speed = Math.max(-FASTEST, Math.min(FASTEST, speed));

    let before = now;
    const coast = (t: number) => {
      const p = parts();
      if (!p) return;
      const dt = Math.max(0, Math.min(50, t - before));
      before = t;
      speed = DRIFT + (speed - DRIFT) * Math.exp(-dt / COAST_MS);
      angle += speed * dt;
      show(p.drift);
      if (Math.abs(speed - DRIFT) < 0.002) p.drift.play();
      else raf = requestAnimationFrame(coast);
    };
    raf = requestAnimationFrame(coast);
  };

  const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) =>
    chassis.addEventListener(type, fn, { signal: off.signal });

  on("pointerdown", (e) => {
    if (held || e.button !== 0 || !isFree(e.target)) return;
    const p = parts();
    const spot = p && over(e, p.disc);
    if (!p || !spot) return;
    cancelAnimationFrame(raf);
    p.drift.pause();
    angle = (Number(p.drift.currentTime ?? 0) / DRIFT_MS) * 360;
    held = { id: e.pointerId, ...spot, last: bearing(e, spot) };
    trail = [{ t: performance.now(), a: angle }];
    chassis.dataset.held = "";
  });
  // Op het venster, zodat je ook buiten de pagina kunt loslaten
  window.addEventListener(
    "pointermove",
    (e) => {
      if (!held) {
        if (e.pointerType !== "mouse" || e.buttons) return;
        const p = chassis.contains(e.target as Node) && isFree(e.target) ? parts() : null;
        chassis.toggleAttribute("data-grab", !!p && !!over(e, p.disc));
        return;
      }
      if (e.pointerId !== held.id) return;
      const p = parts();
      if (!p) return letGo();
      const next = bearing(e, held);
      const turn = ((next - held.last + 540) % 360) - 180;
      held.last = next;
      // Vlak bij het midden springt de hoek alle kanten op
      if (Math.hypot(e.clientX - held.cx, e.clientY - held.cy) < held.radius * 0.08) return;
      angle += turn;
      trail.push({ t: performance.now(), a: angle });
      if (trail.length > 12) trail.shift();
      show(p.drift);
    },
    { signal: off.signal }
  );
  for (const type of ["pointerup", "pointercancel"] as const)
    window.addEventListener(type, (e) => e.pointerId === held?.id && letGo(), { signal: off.signal });

  return () => {
    off.abort();
    cancelAnimationFrame(raf);
    delete chassis.dataset.held;
    chassis.removeAttribute("data-grab");
  };
}
