import type { AlbumId } from "./albums";

/** Alle artwork wordt getekend op een vierkant; de disc snijdt daar een cirkel uit. */
const S = 1024;
const C = S / 2;
const TAU = Math.PI * 2;

type Ctx = CanvasRenderingContext2D;

function sheet(w = S, h = S): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext("2d")!];
}

function fill(g: Ctx, color: string) {
  g.fillStyle = color;
  g.fillRect(0, 0, S, S);
}

function dot(g: Ctx, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

function arc(g: Ctx, r: number, from: number, to: number, w: number, color: string) {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.beginPath();
  g.arc(C, C, r, from, to);
  g.stroke();
}

/** Kleine lettertjes langs de rand, zoals op een echte persing. */
function rimText(g: Ctx, font: string, text: string, color: string, start: number, r = 482) {
  g.save();
  g.font = `600 17px ${font}`;
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let a = start;
  for (const ch of text) {
    const step = (g.measureText(ch).width + 1.2) / r;
    a += step / 2;
    g.save();
    g.translate(C + Math.cos(a) * r, C + Math.sin(a) * r);
    g.rotate(a + Math.PI / 2);
    g.fillText(ch, 0, 0);
    g.restore();
    a += step / 2;
  }
  g.restore();
}

function title(g: Ctx, font: string, text: string, y: number, size: number, color: string) {
  g.font = `800 ${size}px ${font}`;
  g.letterSpacing = `${-size * 0.045}px`;
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, C, y);
  g.letterSpacing = "0px";
}

const PAINT: Record<AlbumId, (g: Ctx, font: string) => void> = {
  // De disc is de gain-knop van je amp.
  "song-to-amp": (g, font) => {
    fill(g, "#e5281c");
    const a0 = Math.PI * 0.75;
    const sweep = Math.PI * 1.5;
    for (let i = 0; i <= 50; i++) {
      const a = a0 + (sweep * i) / 50;
      const big = i % 5 === 0;
      g.strokeStyle = big ? "#fff" : "rgba(255,255,255,.55)";
      g.lineWidth = big ? 7 : 3;
      g.beginPath();
      g.moveTo(C + Math.cos(a) * 366, C + Math.sin(a) * 366);
      g.lineTo(C + Math.cos(a) * (big ? 398 : 384), C + Math.sin(a) * (big ? 398 : 384));
      g.stroke();
      if (big) {
        g.font = `800 44px ${font}`;
        g.fillStyle = "#fff";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(i / 5), C + Math.cos(a) * 436, C + Math.sin(a) * 436);
      }
    }
    dot(g, C, C, 340, "#120505");
    for (let i = 0; i < 72; i++) {
      const a = (TAU * i) / 72;
      g.strokeStyle = i % 2 ? "#2a0d0b" : "#050101";
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(C + Math.cos(a) * 296, C + Math.sin(a) * 296);
      g.lineTo(C + Math.cos(a) * 340, C + Math.sin(a) * 340);
      g.stroke();
    }
    const p = a0 + sweep * 0.72;
    g.strokeStyle = "#fff";
    g.lineWidth = 22;
    g.beginPath();
    g.moveTo(C + Math.cos(p) * 205, C + Math.sin(p) * 205);
    g.lineTo(C + Math.cos(p) * 338, C + Math.sin(p) * 338);
    g.stroke();
    title(g, font, "Tone Match", C + 252, 62, "#fff");
  },

  // Twee toonhoogtes die bijna gelijk zijn: zweving, als moiré.
  tuner: (g, font) => {
    fill(g, "#04130d");
    g.lineWidth = 7;
    for (const [dx, color] of [
      [-17, "#19e698"],
      [17, "#0c8f5c"],
    ] as const) {
      g.strokeStyle = color;
      g.globalCompositeOperation = "lighter";
      for (let r = 20; r < 800; r += 15) {
        g.beginPath();
        g.arc(C + dx, C, r, 0, TAU);
        g.stroke();
      }
    }
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#12b877";
    g.fillRect(0, 700, S, 150);
    title(g, font, "Tuner", 778, 138, "#03150d");
  },

  // Drie noten die samen één klank worden.
  "chord-recognizer": (g, font) => {
    fill(g, "#2f6bff");
    g.globalCompositeOperation = "screen";
    const R = 285;
    [
      [-90, "#ff3d6e"],
      [30, "#19d3ff"],
      [150, "#3b2bff"],
    ].forEach(([deg, color]) => {
      const a = ((deg as number) * Math.PI) / 180;
      dot(g, C + Math.cos(a) * 190, C + Math.sin(a) * 190, R, color as string);
    });
    g.globalCompositeOperation = "source-over";
    title(g, font, "Chord", 262, 128, "#fff");
    title(g, font, "Finder", 762, 128, "#fff");
  },

  // Fretvakken met hun echte 12-TET-breedte en de inlays. Bewust geen snaren.
  fretboard: (g, font) => {
    fill(g, "#ffab0a");
    const shades = ["#ffab0a", "#ff9100", "#ffc23d", "#f57c00"];
    const pos = (n: number) => 1 - Math.pow(2, -n / 12);
    const span = pos(13);
    for (let n = 1; n <= 13; n++) {
      const x0 = (pos(n - 1) / span) * S;
      const x1 = (pos(n) / span) * S;
      g.fillStyle = shades[n % 4];
      g.fillRect(x0, 0, x1 - x0 + 1, S);
      g.fillStyle = "#1a1000";
      g.fillRect(x1 - 4, 0, 8, S);
      const mid = (x0 + x1) / 2;
      const r = Math.min(40, (x1 - x0) * 0.36);
      if ([3, 5, 7, 9].includes(n)) dot(g, mid, 300, r, "#1a1000");
      if (n === 12) {
        dot(g, mid, 240, r, "#1a1000");
        dot(g, mid, 360, r, "#1a1000");
      }
    }
    g.fillStyle = "#1a1000";
    g.fillRect(0, 690, S, 150);
    title(g, font, "Fretboard", 768, 118, "#ffab0a");
  },

  // Een ronde step-sequencer: kick, snare, hats.
  jam: (g, font) => {
    fill(g, "#ece7dc");
    const rows: Array<[number, number, string, number[]]> = [
      [430, 70, "#0c0c0c", [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0]],
      [340, 78, "#e5281c", [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1]],
      [246, 78, "#0c0c0c", [1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0]],
    ];
    const step = TAU / 16;
    for (const [r, w, color, hits] of rows)
      hits.forEach((on, i) => {
        const a = -Math.PI / 2 + i * step;
        arc(g, r, a + 0.03, a + step - 0.03, on ? w : 5, on ? color : "rgba(12,12,12,.35)");
      });
    g.save();
    g.translate(C, C);
    g.fillStyle = "#ece7dc";
    g.fillRect(-250, 180, 500, 118);
    g.restore();
    title(g, font, "Backing", C + 240, 112, "#0c0c0c");
  },

  // Vier opgenomen sporen, elk een golfvorm in een lus.
  looper: (g, font) => {
    fill(g, "#8a45ff");
    const tracks: Array<[number, string, number, number]> = [
      [438, "#ffffff", 0.0, 1.0],
      [364, "#ffb3f1", 0.1, 0.86],
      [292, "#1c0540", 0.22, 0.74],
      [222, "#d9ff5c", 0.4, 0.6],
    ];
    tracks.forEach(([r, color, from, len], t) => {
      const n = Math.round(r * 0.52);
      g.strokeStyle = color;
      g.lineWidth = 6;
      g.lineCap = "round";
      for (let i = 0; i < n * len; i++) {
        const a = -Math.PI / 2 + TAU * (from + i / n);
        const h =
          5 + 23 * Math.abs(Math.sin(i * 0.19 + t * 2) * Math.cos(i * 0.057 * (t + 1)));
        g.beginPath();
        g.moveTo(C + Math.cos(a) * (r - h), C + Math.sin(a) * (r - h));
        g.lineTo(C + Math.cos(a) * (r + h), C + Math.sin(a) * (r + h));
        g.stroke();
      }
    });
    g.fillStyle = "#1c0540";
    g.fillRect(0, 676, S, 138);
    title(g, font, "Looper", 748, 128, "#fff");
  },

  // De kwintencirkel zelf, met de akkoorden van G bovenaan verlicht.
  fifths: (g, font) => {
    fill(g, "#4a0a28");
    const keys = ["G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F", "C"];
    const step = TAU / 12;
    keys.forEach((key, i) => {
      const a = -Math.PI / 2 + i * step;
      const near = i === 0 || i === 1 || i === 11;
      const gap = 0.02;
      arc(g, 396, a - step / 2 + gap, a + step / 2 - gap, 142, i === 0 ? "#fff" : near ? "#ff5c9d" : "#8c1d50");
      arc(g, 268, a - step / 2 + gap * 1.4, a + step / 2 - gap * 1.4, 96, near ? "#ff9cc4" : "#6b1239");
      g.save();
      g.translate(C + Math.cos(a) * 396, C + Math.sin(a) * 396);
      g.rotate(a + Math.PI / 2);
      g.font = `800 78px ${font}`;
      g.fillStyle = near ? "#22000f" : "#ffd3e4";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(key, 0, 4);
      g.restore();
    });
    g.fillStyle = "#22000f";
    g.fillRect(0, 690, S, 138);
    title(g, font, "Fifths", 762, 128, "#ff5c9d");
  },
  // Een riff als putjes op de disc: hoe hoger de noot, hoe dichter bij de rand.
  ear: (g, font) => {
    fill(g, "#1fd3e8");
    for (let r = 214; r <= 454; r += 40) arc(g, r, 0, TAU, 2, "rgba(0,24,28,.28)");
    const line = [0, 2, 4, 3, 5, 6, 4, 2, 3, 1];
    const step = TAU / line.length;
    g.lineCap = "round";
    line.forEach((lane, i) => {
      const a = -Math.PI / 2 + i * step;
      arc(g, 214 + lane * 40, a + 0.1, a + step - 0.12, 32, i % 5 === 4 ? "#fff" : "#00272d");
    });
    g.lineCap = "butt";
    g.fillStyle = "#00272d";
    g.fillRect(0, 676, S, 152);
    title(g, font, "Ear", 756, 158, "#1fd3e8");
  },
};

export function paintAlbum(id: AlbumId, font: string) {
  const [canvas, g] = sheet();
  PAINT[id](g, font);
  const light = id === "jam" || id === "fretboard" || id === "ear";
  rimText(
    g,
    font,
    "J-Tone Records. Made for one Strat and one Mustang LT25. Play loud.",
    light ? "rgba(0,0,0,.75)" : "rgba(255,255,255,.8)",
    Math.PI * 0.08,
  );
  return canvas;
}

export function paintSpine(text: string, bg: string, ink: string, font: string) {
  const [canvas, g] = sheet(1024, 64);
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 64);
  g.fillStyle = ink;
  g.textBaseline = "middle";
  g.font = `800 42px ${font}`;
  g.fillText(text, 30, 35);
  g.textAlign = "right";
  g.fillText("J-Tone", 994, 35);
  return canvas;
}

/**
 * Het binnenwerk van een case: getint, half doorschijnend plastic met een uitsparing
 * voor de disc en een geribbelde strip naast de rug. 800 px = 1 eenheid in de 3D-scène.
 */
export function paintTray(color: string) {
  const w = 1112;
  const h = 976;
  const [canvas, g] = sheet(w, h);
  const cx = w / 2 + 44;
  const cy = h / 2;
  const deep = (part: number, alpha: number) => {
    const n = parseInt(color.slice(1), 16);
    const [r, gr, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c * part));
    return `rgba(${r},${gr},${b},${alpha})`;
  };

  g.beginPath();
  g.roundRect(0, 0, w, h, 14);
  g.clip();
  const base = g.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, deep(0.95, 0.66));
  base.addColorStop(0.5, deep(0.7, 0.6));
  base.addColorStop(1, deep(0.46, 0.7));
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);

  // Uitsparing: schaduw van de disc valt naar rechtsonder, de rand vangt linksonder licht
  const well = g.createRadialGradient(cx + 8, cy + 12, 440, cx + 8, cy + 12, 520);
  well.addColorStop(0, "rgba(0,0,0,.72)");
  well.addColorStop(0.55, "rgba(0,0,0,.4)");
  well.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = well;
  g.fillRect(100, 0, w - 100, h);
  dot(g, cx, cy, 440, "rgba(0,0,0,.35)");
  g.lineWidth = 3;
  const lip = g.createLinearGradient(cx - 490, cy - 490, cx + 490, cy + 490);
  lip.addColorStop(0, "rgba(0,0,0,.55)");
  lip.addColorStop(0.5, "rgba(255,255,255,.08)");
  lip.addColorStop(1, "rgba(255,255,255,.55)");
  g.strokeStyle = lip;
  g.beginPath();
  g.arc(cx, cy, 487, 0, TAU);
  g.stroke();

  // Bodem van de uitsparing: ringen, vingeruitsparingen en de klem in het midden
  g.strokeStyle = deep(1, 0.3);
  g.lineWidth = 2;
  for (const r of [150, 168, 300, 432]) {
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.stroke();
  }
  for (const a of [0.25, 0.75, 1.25, 1.75]) {
    const x = cx + Math.cos(a * Math.PI) * 487;
    const y = cy + Math.sin(a * Math.PI) * 487;
    dot(g, x, y, 74, "rgba(0,0,0,.28)");
    g.strokeStyle = "rgba(255,255,255,.28)";
    g.beginPath();
    g.arc(x, y, 74, 0, TAU);
    g.stroke();
  }
  dot(g, cx, cy, 104, deep(0.6, 0.8));
  for (let i = 0; i < 12; i++) {
    const a = (TAU * i) / 12;
    g.strokeStyle = "rgba(0,0,0,.6)";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24);
    g.lineTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
    g.stroke();
  }
  g.lineWidth = 3;
  g.strokeStyle = "rgba(255,255,255,.35)";
  g.beginPath();
  g.arc(cx, cy, 62, 0, TAU);
  g.stroke();

  // Geribbelde strip langs het scharnier
  g.fillStyle = deep(0.2, 0.75);
  g.fillRect(0, 0, 84, h);
  for (let y = 26; y < h - 24; y += 13) {
    g.fillStyle = deep(1, 0.75);
    g.fillRect(24, y, 38, 4);
    g.fillStyle = "rgba(0,0,0,.45)";
    g.fillRect(24, y + 4, 38, 4);
  }
  g.fillStyle = "rgba(255,255,255,.22)";
  g.fillRect(84, 0, 2, h);
  return canvas;
}

/** Sterk genoeg om te zien, onregelmatig genoeg om niet getekend te lijken. */
function wear(g: Ctx) {
  // Randen en hoeken zijn wit gesleten, waar het karton door de druk komt
  g.save();
  g.lineCap = "round";
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < 90; i++) {
      // Meer slijtage naar de hoeken toe
      const near = Math.random() ** 2.4 * (S / 2);
      const x = Math.random() < 0.5 ? near : S - near;
      g.strokeStyle = `rgba(240,232,216,${0.1 + Math.random() * 0.4})`;
      g.lineWidth = 0.8 + Math.random() * 2.4 * (1 - near / S);
      g.beginPath();
      g.moveTo(x, Math.random() * 3);
      g.lineTo(x + 6 + Math.random() * 26, Math.random() * 3);
      g.stroke();
    }
    g.translate(S, 0);
    g.rotate(Math.PI / 2);
  }
  // Lichte kringen waar de disc jarenlang tegen het karton drukte
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * TAU;
    arc(
      g,
      486 + Math.random() * 7,
      a,
      a + 0.01 + Math.random() * 0.05,
      0.6 + Math.random() * 1.4,
      `rgba(240,232,216,${Math.random() * 0.2})`,
    );
  }
  g.restore();
}

/** Zachte schaduw: donker aan de rand van de hoes, weg naar rechts, boven en onder. */
export function paintShade() {
  const [canvas, g] = sheet(128, 256);
  const across = g.createLinearGradient(0, 0, 128, 0);
  across.addColorStop(0, "rgba(0,0,0,.75)");
  across.addColorStop(0.45, "rgba(0,0,0,.6)");
  across.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = across;
  g.fillRect(0, 0, 128, 256);
  return canvas;
}

const STICKER = { x: 826, y: 190, r: 118 };

/** De titelplaat: kartonnen hoes met de Strat erop, en een disc als een slagplaat. */
export function paintDebut(
  logo: HTMLImageElement | null,
  photo: HTMLImageElement | null,
  font: string,
) {
  const [cover, g] = sheet();
  if (photo) {
    const side = photo.naturalHeight;
    g.drawImage(photo, side * 0.3, 0, side, side, 0, 0, S, S);
  } else {
    const glow = g.createRadialGradient(C, 430, 40, C, 430, 760);
    glow.addColorStop(0, "#c81d14");
    glow.addColorStop(1, "#3a0403");
    g.fillStyle = glow;
    g.fillRect(0, 0, S, S);
  }
  const shade = g.createLinearGradient(0, 560, 0, S);
  shade.addColorStop(0, "rgba(28,2,2,0)");
  shade.addColorStop(1, "rgba(28,2,2,.85)");
  g.fillStyle = shade;
  g.fillRect(0, 560, S, S - 560);
  title(g, font, "J-Tone", 872, 292, "#f6efe1");
  wear(g);

  // Sticker op de folie, met een schaduwrandje omdat hij erop ligt
  const { x, y, r } = STICKER;
  g.save();
  g.shadowColor = "rgba(0,0,0,.55)";
  g.shadowBlur = 12;
  g.shadowOffsetY = 5;
  dot(g, x, y, r, "#f6efe1");
  g.restore();
  g.save();
  g.translate(x, y);
  g.rotate(-0.16);
  dot(g, 0, 0, r * 0.7, "#0b0202");
  if (logo) g.drawImage(logo, -r * 0.68, -r * 0.7, r * 1.36, r * 1.36);
  g.scale(1.28, 1.28);
  g.translate(-C, -C);
  rimText(g, font, "Plug in and turn it up", "#b3150e", -2.72, 78);
  rimText(g, font, "Play it loud", "#b3150e", 0.95, 78);
  g.restore();

  // Reliëf: kartonkorrel, de afdruk van de disc en de dikte van de sticker
  const [relief, b] = sheet();
  fill(b, "#808080");
  const press = b.createRadialGradient(C, C, 470, C, C, 500);
  press.addColorStop(0, "rgba(168,168,168,1)");
  press.addColorStop(1, "rgba(128,128,128,1)");
  b.fillStyle = press;
  b.beginPath();
  b.arc(C, C, 500, 0, TAU);
  b.fill();
  const grain = b.getImageData(0, 0, S, S);
  for (let i = 0; i < grain.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 9;
    for (let k = 0; k < 3; k++) grain.data[i + k] += n;
  }
  b.putImageData(grain, 0, 0);
  dot(b, x, y, r, "#c4c4c4");

  const [disc, d] = sheet();
  fill(d, "#efe8d8");
  // Drielaagse rand, zoals het plastic van een slagplaat
  arc(d, 505, 0, TAU, 14, "#fffaf0");
  arc(d, 494, 0, TAU, 7, "#15110f");
  for (let i = 0; i < 11; i++) {
    const a = (TAU * i) / 11 + 0.12;
    const sx = C + Math.cos(a) * 456;
    const sy = C + Math.sin(a) * 456;
    dot(d, sx, sy + 3, 19, "rgba(60,45,30,.35)");
    const steel = d.createRadialGradient(sx - 5, sy - 6, 1, sx, sy, 18);
    steel.addColorStop(0, "#fff");
    steel.addColorStop(0.5, "#b9b6b1");
    steel.addColorStop(1, "#6d6963");
    d.fillStyle = steel;
    d.beginPath();
    d.arc(sx, sy, 17, 0, TAU);
    d.fill();
    d.save();
    d.translate(sx, sy);
    d.rotate(i * 1.7);
    d.fillStyle = "#2b2724";
    d.fillRect(-10, -2.2, 20, 4.4);
    d.fillRect(-2.2, -10, 4.4, 20);
    d.restore();
  }
  title(d, font, "J-Tone", C + 262, 190, "#c8170f");
  if (logo) {
    dot(d, C, C - 292, 104, "#0b0202");
    d.drawImage(logo, C - 101, C - 396, 202, 202);
  }
  return { cover, relief, disc };
}

const pressed = new Map<AlbumId, HTMLCanvasElement>();

/** Eén keer getekend en gedeeld door de 3D-scène en de platte discs. */
export function albumArt(id: AlbumId, font: string) {
  let art = pressed.get(id);
  if (!art) pressed.set(id, (art = paintAlbum(id, font)));
  return art;
}
