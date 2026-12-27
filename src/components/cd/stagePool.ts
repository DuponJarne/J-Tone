import type { CdStage } from "./cdStage";

/*
 * Het 3D-podium opbouwen duurt al snel een halve seconde. Daarom ligt er één klaar terwijl je op
 * een toolpagina zit: dat van je vorige bezoek aan de home, of een nieuw als je daar niet was.
 */
let spare: CdStage | null = null;
/** Klapt nog in op de achtergrond van een pagina en komt daarna terug. */
let lent = false;
let making: Promise<void> | null = null;

export const displayFont = () =>
  getComputedStyle(document.documentElement).getPropertyValue("--font-display") || "sans-serif";

/** Zet er alvast één klaar, zonder de pagina te laten haperen. */
export function prepareStage() {
  if (spare || making || lent) return;
  making = (async () => {
    try {
      const font = displayFont();
      const [{ CdStage }] = await Promise.all([
        import("./cdStage"),
        document.fonts.load(`800 40px ${font}`).catch(() => null),
      ]);
      const stage = new CdStage({ font });
      await stage.warm();
      keepStage(stage);
    } catch {
      // Lukt het hier niet, dan probeert de home het zelf
    }
    making = null;
  })();
}

/** Het podium dat klaarligt, als het nog bruikbaar is. */
export async function takeStage() {
  await making;
  const stage = spare;
  spare = null;
  if (stage?.lost) {
    stage.dispose();
    return null;
  }
  return stage;
}

export const lendStage = () => void (lent = true);

export function keepStage(stage: CdStage) {
  lent = false;
  stage.park();
  if (spare && spare !== stage) spare.dispose();
  spare = stage;
}
