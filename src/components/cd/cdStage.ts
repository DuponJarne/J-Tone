import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createTimeline } from "animejs";
import { ALBUMS } from "./albums";
import { touchdown } from "./rollOut";
import { albumArt, paintDebut, paintShade, paintSpine, paintTray } from "./covers";

/*
 * Schaal: 1 eenheid = 100 mm. Een jewel case is 142 x 125 x 10 mm, een CD 120 mm.
 */
const CASE_W = 1.42;
const CASE_H = 1.25;
const CASE_D = 0.1;
const DISC_R = 0.6;
/** Zijde van de kartonnen hoes uit de intro. */
const SLEEVE = 1.26;
/** Het getinte binnenwerk ligt net boven de bodem van de case. */
const TRAY_Z = -0.036;
const COUNT = ALBUMS.length * 2;
const CAM_Z = 6.2;
/** Seconden tot de laatste case na het binnenkomen stilhangt. */
const ENTER_S = 3;
/** Seconden waarin de kop van de ketting het hele pad aflegt. */
const CHAIN_S = 1.9;
/**
 * Hoe een case onderweg gekanteld staat, per plaats van links (-4) naar rechtsonder (6):
 * [rol, draai, knik]. Onderaan ligt hij op zijn rug, in het midden richt hij zich op,
 * links staat hij op zijn rand.
 */
const TUMBLE: Array<[number, number, number]> = [
  [-0.5, 1.25, -0.1],
  [-0.5, 1.15, -0.2],
  [-0.4, 0.85, -0.3],
  [-0.08, 0.7, 0.1],
  [0.3, 0.75, 0.36],
  [0.6, 0.7, 0.36],
  [0.95, 0.65, 0.3],
  [1.5, 0.5, 0],
  [1.8, 0.5, 0],
  [2.05, 0.6, 0],
  [2.2, 0.7, 0],
];
const Z = new THREE.Vector3(0, 0, 1);
const tumbleQ = new THREE.Quaternion();
const rollQ = new THREE.Quaternion();
const tumbleE = new THREE.Euler();
const Y = new THREE.Vector3(0, 1, 0);
const insideP = new THREE.Vector3();
const insideQ = new THREE.Quaternion();
function tumble(at: number) {
  const i = THREE.MathUtils.clamp(at + 4, 0, TUMBLE.length - 1);
  const a = TUMBLE[Math.floor(i)];
  const b = TUMBLE[Math.ceil(i)];
  const [roll, yaw, pitch] = a.map((v, n) => THREE.MathUtils.lerp(v, b[n], i % 1));
  tumbleQ.setFromEuler(tumbleE.set(pitch, yaw, 0));
  return tumbleQ.premultiply(rollQ.setFromAxisAngle(Z, roll));
}

export type Pt = { x: number; y: number };

export interface StageCallbacks {
  onActive: (album: number) => void;
  /**
   * Elke frame: de CD waar je op staat (muis, anders de voorste) met de punten in
   * schermpixels waar een label links of rechts aan vast kan. `null` zolang er niets stil in beeld staat.
   */
  onPoint: (at: { slot: number; album: number; left: Pt; right: Pt } | null) => void;
  onOpen: (album: number) => void;
  /** De camera is net door het gat van de disc gegaan. */
  onThrough: () => void;
  onIntroDone: () => void;
  /** Opengeschoven doosje: onderkant van deksel, boekje en CD in schermpixels. */
  onParts: (at: Pt[] | null) => void;
  /** Er is naast of op het opengeschoven doosje geklikt. */
  onLeaveInside: () => void;
}

const SILENT: StageCallbacks = {
  onActive() {},
  onPoint() {},
  onOpen() {},
  onThrough() {},
  onIntroDone() {},
  onParts() {},
  onLeaveInside() {},
};

const damp = (a: number, b: number, rate: number, dt: number) =>
  a + (b - a) * (1 - Math.exp(-rate * dt));
const mod = (n: number, m: number) => ((n % m) + m) % m;

/* ---------- Materialen ---------- */

function discMaterial(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    uniforms: { map: { value: map }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vP; varying vec3 vW; varying vec3 vN; varying vec3 vT; varying vec3 vR;
      void main() {
        vUv = uv; vP = position;
        vec2 d = normalize(position.xy);
        vN = mat3(modelMatrix) * vec3(0., 0., 1.);
        vT = mat3(modelMatrix) * vec3(-d.y, d.x, 0.);
        vR = mat3(modelMatrix) * vec3(d, 0.);
        vec4 w = modelMatrix * vec4(position, 1.);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float uFade;
      varying vec2 vUv; varying vec3 vP; varying vec3 vW; varying vec3 vN; varying vec3 vT; varying vec3 vR;
      vec3 rainbow(float x) {
        return clamp(1. - 3.2 * abs(fract(x + vec3(0., .67, .34)) - .5), 0., 1.);
      }
      void main() {
        float r = length(vP.xy);
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
        vec3 T = normalize(vT), R = normalize(vR);
        // Anisotrope strepen: de groef van een CD loopt rond, dus licht waaiert radiaal uit.
        vec3 bow = vec3(0.); float streak = 0.;
        vec3 L[3];
        L[0] = normalize(vec3(-.5, .9, .8)); L[1] = normalize(vec3(.9, .2, .6)); L[2] = normalize(vec3(-.2, -.8, .9));
        for (int i = 0; i < 3; i++) {
          vec3 H = L[i] + V;
          float across = dot(T, H), along = dot(R, H);
          float band = exp(-across * across * 26.);
          streak += band * .34;
          bow += rainbow(abs(along) * 1.9 + .1) * band;
        }
        vec3 art = texture2D(map, vUv).rgb;
        float px0 = fwidth(r);
        // Fijne groeven en een heldere lak: de druk blijft leesbaar, het licht loopt eroverheen
        float groove = .5 + .5 * sin(r * 620.);
        float fine = 1. - smoothstep(.0012, .004, px0);
        vec3 face = art * (.88 + streak * .34 - groove * .05 * fine) + bow * .17 + streak * .1;
        face += .16 * pow(1. - abs(dot(N, V)), 3.);
        vec3 data = vec3(.2, .21, .24) + streak * .3 + bow * .8 + .22 * pow(1. - abs(dot(N, V)), 2.);
        vec3 col = gl_FrontFacing ? face : data;
        float a = 1.;
        float px = fwidth(r);
        // Spiegelband en doorzichtig hart
        float mirror = smoothstep(.232 + px, .232, r);
        col = mix(col, vec3(.5, .52, .56) + bow * .5 + streak * .4, mirror);
        float clear = smoothstep(.19 + px, .19, r);
        float ring = smoothstep(.006 + px, .0, abs(r - .165)) + smoothstep(.007 + px, .0, abs(r - .083));
        col = mix(col, vec3(.72, .76, .82) + streak * .5, clear);
        a = mix(a, clamp(.2 + ring * .5 + streak * .2, 0., 1.), clear);
        float rim = smoothstep(.590 - px, .592, r);
        col = mix(col, vec3(.85, .88, .92), rim * .75);
        a *= smoothstep(${DISC_R}, ${DISC_R} - px * 1.5, r);
        gl_FragColor = vec4(col, a * uFade);
      }`,
  });
}

/**
 * Helder polystyreen zonder dure transmission-pass: alleen de reflectie wordt
 * opgeteld, en de dekking volgt fresnel zodat randen oplichten en vlakken open blijven.
 */
function plasticMaterial(env: THREE.Texture) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x000000,
    roughness: 0.07,
    metalness: 0,
    ior: 1.85,
    envMap: env,
    envMapIntensity: 1,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  });
  const fade = { value: 1 };
  mat.userData.fade = fade;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFade = fade;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uFade;")
      .replace(
        "#include <premultiplied_alpha_fragment>",
        /* glsl */ `
        float fres = pow(1. - abs(dot(normalize(vViewPosition), normalize(normal))), 2.4);
        gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.)) * mix(.2, 1., smoothstep(0., .5, fres)) + vec3(.62, .68, .76) * fres * .4;
        gl_FragColor.rgb += vec3(.035, .037, .042);
        gl_FragColor.a = .1 + fres * .3;
        gl_FragColor *= uFade;`,
      );
  };
  mat.customProgramCacheKey = () => "jt-plastic";
  return mat;
}

/** Getint binnenwerk: laat door wat erachter hangt, maar kleurt het en vangt zelf licht. */
function trayMaterial(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: map }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main() {
        vUv = uv;
        vN = mat3(modelMatrix) * normal;
        vec4 w = modelMatrix * vec4(position, 1.);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float uFade;
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main() {
        vec4 t = texture2D(map, vUv);
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
        float edge = pow(1. - abs(dot(N, V)), 2.);
        // Eén zachte lichtbaan die meeschuift als de case draait
        vec3 H = normalize(normalize(vec3(-.45, .7, .9)) + V);
        float sheen = pow(max(dot(N, H), 0.), 26.);
        vec3 col = t.rgb * (1.05 + edge * .9 + sheen * .7) + sheen * .1;
        gl_FragColor = vec4(col, min(1., t.a + edge * .12) * uFade);
      }`,
  });
}

function studioEnvironment(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  const add = (
    w: number,
    h: number,
    pos: [number, number, number],
    power: number,
    tint = 0xffffff,
  ) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(tint).multiplyScalar(power),
        side: THREE.DoubleSide,
      }),
    );
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  room.background = new THREE.Color(0x07080a);
  add(1.2, 12, [-7, 2, 3], 16);
  add(0.5, 12, [-4.5, 1, 7], 9);
  add(9, 1, [0, 8, 2], 14);
  add(1.4, 9, [8, 0, -2], 12, 0xdfe8ff);
  add(6, 0.6, [2, -7, 4], 6);
  add(4, 4, [5, 6, 7], 1.6);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.01);
  pmrem.dispose();
  room.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return target;
}

/* ---------- Geometrie ---------- */

function caseGeometry() {
  const clean = (g: THREE.BufferGeometry) => {
    const out = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(out.attributes))
      if (name !== "position" && name !== "normal") out.deleteAttribute(name);
    return out;
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, r = 0.006) =>
    clean(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z));
  const w2 = CASE_W / 2;
  const h2 = CASE_H / 2;
  const cx = 0.055; // disc zit iets rechts van de rug

  const back: THREE.BufferGeometry[] = [
    box(CASE_W, CASE_H, 0.014, 0, 0, -CASE_D / 2),
    box(CASE_W, 0.014, CASE_D * 0.7, 0, h2 - 0.007, -0.015),
    box(CASE_W, 0.014, CASE_D * 0.7, 0, -h2 + 0.007, -0.015),
    box(0.014, CASE_H, CASE_D * 0.7, w2 - 0.007, 0, -0.015),
    // scharnierlijst naast de rug
    box(0.02, CASE_H - 0.04, 0.05, -w2 + 0.125, 0, -0.012),
    clean(new THREE.TorusGeometry(0.618, 0.011, 8, 96).translate(cx, 0, -0.022)),
  ];
  // vingeruitsparingen in de vier hoeken
  for (const [sx, sy] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])
    back.push(
      clean(
        new THREE.TorusGeometry(0.1, 0.017, 8, 28, Math.PI * 1.15)
          .rotateZ(Math.atan2(sy, sx) - Math.PI * 0.575)
          .translate(cx + sx * 0.455, sy * 0.455, -0.015),
      ),
    );
  // rozet die de disc vasthoudt
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    back.push(
      clean(
        new RoundedBoxGeometry(0.045, 0.014, 0.03, 1, 0.004)
          .translate(0.045, 0, 0)
          .rotateZ(a)
          .translate(cx, 0, 0.002),
      ),
    );
  }

  // De buitenranden vangen het licht: twaalf dunne staafjes rond de case
  const edges: THREE.BufferGeometry[] = [];
  const t = 0.007;
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      edges.push(
        clean(new THREE.BoxGeometry(CASE_W, t, t).translate(0, a * h2, (b * CASE_D) / 2)),
        clean(new THREE.BoxGeometry(t, CASE_H, t).translate(a * w2, 0, (b * CASE_D) / 2)),
        clean(new THREE.BoxGeometry(t, t, CASE_D).translate(a * w2, b * h2, 0)),
      );

  const front = [
    box(CASE_W, CASE_H, 0.014, 0, 0, CASE_D / 2),
    box(CASE_W - 0.12, 0.012, CASE_D * 0.55, 0.06, h2 + 0.002, 0.018),
    box(CASE_W - 0.12, 0.012, CASE_D * 0.55, 0.06, -h2 - 0.002, 0.018),
    // de twee lipjes waar het boekje achter klemt
    box(0.12, 0.035, 0.01, 0.25, h2 - 0.03, CASE_D / 2 - 0.014, 0.004),
    box(0.12, 0.035, 0.01, 0.25, -h2 + 0.03, CASE_D / 2 - 0.014, 0.004),
  ];
  const merge = (list: THREE.BufferGeometry[]) => {
    const g = mergeGeometries(list)!;
    list.forEach((x) => x.dispose());
    return g;
  };
  return { back: merge(back), front: merge(front), edges: merge(edges), discX: cx };
}

/** Eén kant van de kartonnen hoes; de voorkant heeft rechts een uitsparing voor je duim. */
function sleeveBoard(notch: boolean) {
  const h = SLEEVE / 2;
  const r = 0.012;
  const s = new THREE.Shape();
  s.moveTo(-h, -h);
  s.lineTo(h - r, -h);
  s.quadraticCurveTo(h, -h, h, -h + r);
  if (notch) {
    s.lineTo(h, -0.125);
    s.absarc(h, 0, 0.125, -Math.PI / 2, Math.PI / 2, true);
  }
  s.lineTo(h, h - r);
  s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h, h);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false, curveSegments: 40 });
  // Van maten naar 0-1, zodat de druk het hele vlak vult
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / SLEEVE + 0.5, uv.getY(i) / SLEEVE + 0.5);
  return g;
}

/* ---------- Het podium ---------- */

interface CaseUnit {
  album: number;
  slot: number;
  root: THREE.Group;
  back: THREE.Mesh;
  tray: THREE.Mesh;
  front: THREE.Mesh;
  disc: THREE.Mesh;
  spine: THREE.Mesh;
  edges: THREE.Mesh;
  hit: THREE.Mesh;
  hover: number;
  offset: number;
}

export class CdStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.01, 40);
  private wave = new THREE.Group();
  private units: CaseUnit[] = [];
  private debut = new THREE.Group();
  private discX = 0;
  private discGeo!: THREE.BufferGeometry;
  private env!: THREE.Texture;
  private debutDisc: THREE.Mesh | null = null;
  private debutShade!: THREE.MeshBasicMaterial;
  private trash: Array<{ dispose: () => void }> = [];
  private timelines: Array<{ pause: () => unknown }> = [];

  private pos = 0;
  private target = 0;
  /** `age`: seconden sinds de stoet binnenkomt. `fold`: hoe ver de rij dichtgeklapt is. */
  private train = { age: ENTER_S, others: 1, fold: 0 };
  private active = -1;
  private pointer = { x: 0, y: 0, inside: false };
  private tilt = { x: 0, y: 0 };
  private drag: { id: number; x: number; from: number; v: number; t: number; moved: boolean; touch: boolean } | null = null;
  private hovered: CaseUnit | null = null;
  private opening: { unit: CaseUnit; k: number } | null = null;
  /** De CD die los door het beeld buitelt, in of uit zijn doosje. `peek`: hij stak al uit door de muis. */
  private loose: { unit: CaseUnit; over: boolean; peek?: boolean; pose: () => void } | null = null;
  private live = false;
  private touched = false;
  private nextDrift = 0;
  private wheelLock = 0;
  private raf = 0;
  private last = 0;
  private portrait = false;
  private ray = new THREE.Raycaster();
  private ro: ResizeObserver;
  private abort = new AbortController();
  private skipIntro: (() => void) | null = null;
  private skipOpening: (() => void) | null = null;
  private booklet = new THREE.Group();
  private bookletFace!: THREE.MeshBasicMaterial;
  private rims: THREE.Mesh[] = [];
  private bookletArt = new Map<number, THREE.Texture>();
  /** Het doosje dat opengeschoven is; `out` is hoe ver de lagen uit elkaar staan. */
  private inside: {
    unit: CaseUnit;
    v: { come: number; turn: number; out: number; spin: number };
    push: number[];
    focus: number;
    closing: boolean;
    timeline: { pause: () => unknown } | null;
  } | null = null;

  readonly canvas = document.createElement("canvas");
  /** De browser heeft de tekening weggegooid, bijvoorbeeld omdat het geheugen op was. */
  lost = false;
  private cb: StageCallbacks = SILENT;
  private still = false;
  private font: string;

  constructor(opts: {
    font: string;
    /** Alleen voor de intro: wat er op de hoes gedrukt staat. */
    sleeve?: { logo: HTMLImageElement | null; photo: HTMLImageElement | null };
  }) {
    this.font = opts.font;
    this.canvas.className = "cd-canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setClearColor(0x000000, 0);
    // Nakijken of een shader klopt laat de browser wachten; dat hoeft alleen tijdens het bouwen
    this.renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
    this.camera.position.z = CAM_Z;
    this.scene.add(this.wave, this.debut);
    this.build();
    if (opts.sleeve) this.buildDebut(opts.sleeve);
    this.wave.visible = this.debut.visible = false;
    this.scene.traverse((o) => (o.frustumCulled = false));
    this.ro = new ResizeObserver(() => this.resize());
    this.listen();
  }

  /** Shaders en texturen naar de GPU, zodat geen enkele beweging met een hapering begint. */
  async warm(wait = true) {
    this.units.forEach((u) => (u.root.position.z = -8));
    const all = [this.wave, this.debut, this.debutDisc].filter((o) => o !== null);
    all.forEach((o) => (o.visible = true));
    if (wait) await this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
    all.forEach((o) => (o.visible = false));
    this.renderer.clear();
  }

  /** Op de home zetten, met `start` vooraan. */
  mount(host: HTMLElement, cb: StageCallbacks, opts: { still: boolean; start: number }) {
    this.cb = cb;
    this.still = opts.still;
    this.reset(opts.start);
    host.append(this.canvas);
    this.ro.observe(this.canvas);
    this.resize();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
  }

  /** De rij verhuist mee naar de achtergrond van de toolpagina, waar ze nog moet inklappen. */
  follow(view: HTMLElement) {
    this.cb = SILENT;
    // Vaste maat: de schuifbalk van de pagina mag het beeld niet verspringen
    const { width, height } = this.renderer.getSize(new THREE.Vector2());
    Object.assign(this.canvas.style, { width: `${width}px`, height: `${height}px` });
    view.prepend(this.canvas);
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
    this.renderer.render(this.scene, this.camera);
  }

  /** De rij klapt op haar eigen hoogte dicht, van links naar rechts het beeld uit. */
  fold() {
    this.timelines.push(createTimeline().add(this.train, { fold: 1, duration: 950, ease: "inOut(1.6)" }, 0));
  }

  /** Waar een case dan staat: wie links van de vouw zit, schuift er als een harmonica tegenaan. */
  private folded(d: number) {
    if (!this.train.fold) return d;
    const edge = -6 + 18 * this.train.fold;
    return d + (0.93 * Math.log1p(Math.exp((edge - d) * 2.2))) / 2.2;
  }

  /** Van het scherm, maar klaar om opnieuw te gebruiken. */
  park() {
    cancelAnimationFrame(this.raf);
    this.timelines.forEach((t) => t.pause());
    this.ro.disconnect();
    this.canvas.remove();
    this.canvas.style.width = this.canvas.style.height = "";
    this.cb = SILENT;
  }

  /** Alles terug zoals na het bouwen: een geopende CD ligt nog los en doorzichtig. */
  private reset(start: number) {
    this.timelines.forEach((t) => t.pause());
    this.timelines = [];
    this.pos = this.target = start;
    this.train = { age: ENTER_S, others: 1, fold: 0 };
    this.active = -1;
    this.pointer = { x: 0, y: 0, inside: false };
    this.tilt = { x: 0, y: 0 };
    this.drag = this.hovered = this.opening = this.inside = null;
    this.loose = null;
    this.live = this.touched = false;
    this.nextDrift = this.wheelLock = this.last = 0;
    this.skipIntro = this.skipOpening = null;
    this.canvas.style.cursor = "grab";
    this.booklet.removeFromParent();
    this.booklet.traverse((o) => {
      if (o instanceof THREE.Mesh) [o.material].flat().forEach((m) => (m.opacity = 1));
    });
    this.rims.forEach((r) => r.removeFromParent());
    this.wave.visible = this.debut.visible = false;
    if (this.debutDisc) this.debutDisc.visible = false;
    for (const u of this.units) {
      this.wave.add(u.root);
      u.root.add(u.disc);
      u.root.scale.setScalar(1);
      u.disc.scale.setScalar(1);
      u.disc.position.set(this.discX, 0, 0.004);
      u.disc.rotation.set(0, 0, 0);
      u.back.position.z = u.front.position.z = u.spine.position.z = 0;
      u.front.position.y = 0;
      u.tray.position.z = TRAY_Z;
      u.hover = 0;
      this.fade(u, 1);
      u.disc.visible = true;
      (u.disc.material as THREE.Material).depthTest = true;
    }
    this.renderer.clear();
  }

  private keep<T extends { dispose: () => void }>(x: T) {
    this.trash.push(x);
    return x;
  }

  /** `lit`: voor standaardmaterialen; de disc-shader rekent zelf direct in sRGB. */
  private texture(canvas: HTMLCanvasElement, lit = false) {
    const t = this.keep(new THREE.CanvasTexture(canvas));
    if (lit) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return t;
  }

  private build() {
    const env = this.keep(studioEnvironment(this.renderer));
    const geo = caseGeometry();
    this.keep(geo.back);
    this.keep(geo.front);
    this.keep(geo.edges);
    const discGeo = this.keep(new THREE.RingGeometry(0.075, DISC_R, 128, 1));
    const trayGeo = this.keep(new THREE.PlaneGeometry(1.39, 1.22));
    const spineGeo = this.keep(new THREE.PlaneGeometry(CASE_H - 0.05, CASE_D * 0.72));
    const hitGeo = this.keep(new THREE.BoxGeometry(CASE_W, CASE_H, CASE_D));
    const hitMat = this.keep(new THREE.MeshBasicMaterial({ visible: false }));
    const { font } = this;

    const art = ALBUMS.map((a) => ({
      disc: this.texture(albumArt(a.id, font)),
      tray: this.texture(paintTray(a.color)),
      spine: this.texture(paintSpine(a.title, a.color, a.onColor, font), true),
    }));

    for (let slot = 0; slot < COUNT; slot++) {
      const album = slot % ALBUMS.length;
      const root = new THREE.Group();
      const back = new THREE.Mesh(geo.back, this.keep(plasticMaterial(env.texture)));
      const tray = new THREE.Mesh(trayGeo, this.keep(trayMaterial(art[album].tray)));
      tray.position.z = TRAY_Z;
      const front = new THREE.Mesh(geo.front, this.keep(plasticMaterial(env.texture)));
      const disc = new THREE.Mesh(discGeo, this.keep(discMaterial(art[album].disc)));
      disc.position.set(geo.discX, 0, 0.004);
      const spine = new THREE.Mesh(
        spineGeo,
        this.keep(
          new THREE.MeshBasicMaterial({
            map: art[album].spine,
            transparent: true,
            side: THREE.DoubleSide,
          }),
        ),
      );
      spine.rotation.set(0, -Math.PI / 2, 0);
      spine.rotateZ(-Math.PI / 2);
      spine.position.set(-CASE_W / 2 + 0.004, 0, 0);
      const edges = new THREE.Mesh(
        geo.edges,
        this.keep(new THREE.MeshBasicMaterial({ color: 0xe4ebf3, transparent: true, depthWrite: false })),
      );
      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.userData.slot = slot;
      root.add(back, tray, spine, disc, front, edges, hit);
      this.wave.add(root);
      this.units.push({ album, slot, root, back, tray, front, disc, spine, edges, hit, hover: 0, offset: 0 });
    }

    // Boekje: een kaft met wat losse blaadjes erachter, pas zichtbaar als een doosje opengaat
    const paper = this.keep(new THREE.MeshBasicMaterial({ color: 0xe9e7e1, transparent: true }));
    const shade = this.keep(
      new THREE.MeshBasicMaterial({ color: 0xbdbbb5, transparent: true, side: THREE.DoubleSide }),
    );
    this.bookletFace = this.keep(new THREE.MeshBasicMaterial({ transparent: true }));
    const cover = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.2, 1.2, 0.01)), [
      paper, paper, paper, paper, this.bookletFace, paper,
    ]);
    const leaf = this.keep(new THREE.PlaneGeometry(1.19, 1.19).translate(0.595, 0, 0));
    this.booklet.add(cover);
    [0.045, 0.1].forEach((angle, i) => {
      const sheet = new THREE.Mesh(leaf, i ? shade : paper);
      sheet.position.set(-0.6, 0, -0.008);
      sheet.rotation.y = angle;
      this.booklet.add(sheet);
    });
    // Losse randen, want de rand van het gesloten doosje klopt niet meer als het open is
    for (let i = 0; i < 2; i++) {
      const rim = new THREE.Mesh(
        geo.edges,
        this.keep(new THREE.MeshBasicMaterial({ color: 0xe4ebf3, transparent: true, depthWrite: false })),
      );
      rim.scale.z = i ? 0.6 : 0.2;
      this.rims.push(rim);
    }

    this.discX = geo.discX;
    this.discGeo = discGeo;
    this.env = env.texture;
  }

  /** Titelplaat: een kartonnen hoes met de disc er los in. */
  private buildDebut({ logo, photo }: { logo: HTMLImageElement | null; photo: HTMLImageElement | null }) {
    const { font, discGeo, env: envMap } = this;
    const paint = paintDebut(logo, photo, font);
    const print = this.texture(paint.cover, true);
    const face = this.keep(
      new THREE.MeshPhysicalMaterial({
        map: print,
        // De druk blijft ook buiten het licht leesbaar
        emissive: 0xffffff,
        emissiveMap: print,
        emissiveIntensity: 0.72,
        envMapIntensity: 0.42,
        roughness: 0.6,
        clearcoat: 0.7,
        clearcoatRoughness: 0.16,
        bumpMap: this.texture(paint.relief),
        bumpScale: 1.6,
        envMap,
      }),
    );
    const card = this.keep(
      new THREE.MeshStandardMaterial({ color: 0xcfc4b0, roughness: 0.95, envMap }),
    );
    const inner = this.keep(
      new THREE.MeshStandardMaterial({ color: 0x4a0c09, roughness: 0.9, envMap }),
    );
    const sleeveFront = new THREE.Mesh(this.keep(sleeveBoard(true)), [face, card]);
    sleeveFront.position.z = 0.01;
    const sleeveBack = new THREE.Mesh(this.keep(sleeveBoard(false)), [inner, card]);
    sleeveBack.position.z = -0.022;
    // De dichte vouw links, waar voor- en achterkant één stuk karton zijn
    const fold = new THREE.Mesh(
      this.keep(new THREE.CylinderGeometry(0.022, 0.022, SLEEVE - 0.02, 12, 1, false, Math.PI, Math.PI)),
      inner,
    );
    fold.position.x = -SLEEVE / 2;
    fold.scale.x = 0.5;
    // Schaduw die de hoes op de disc werpt terwijl die eruit schuift
    this.debutShade = this.keep(
      new THREE.MeshBasicMaterial({
        map: this.texture(paintShade()),
        color: 0x000000,
        transparent: true,
        depthWrite: false,
      }),
    );
    const shadow = new THREE.Mesh(
      this.keep(new THREE.PlaneGeometry(0.34, SLEEVE)),
      this.debutShade,
    );
    shadow.position.set(SLEEVE / 2 + 0.03, 0, 0.006);
    shadow.renderOrder = 1000;
    this.debut.add(sleeveFront, sleeveBack, fold, shadow);
    this.debutDisc = new THREE.Mesh(discGeo, this.keep(discMaterial(this.texture(paint.disc))));
    this.debutDisc.renderOrder = 999;
    this.scene.add(this.debutDisc);
    this.debutDisc.visible = false;
  }

  private resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.portrait = w / h < 0.85;
    this.camera.updateProjectionMatrix();
  }

  /** Waar een case hangt, `d` albums van het midden. Het pad loopt van linksvoor naar rechtsachter. */
  private place(d: number, g: THREE.Object3D) {
    const near = Math.exp(-d * d * 1.1);
    if (this.portrait) {
      g.position.set(
        d * 0.3 + Math.sin(d * 0.7) * 0.1 + 0.02,
        0.4 - d * 0.42 + near * 0.05,
        -0.7 - d * 0.42 + near * 0.55,
      );
      g.rotation.set(0.3 - near * 0.18, 0.62 - near * 0.3, -0.2 - d * 0.07 + near * 0.1);
    } else {
      // Links komt de stoet op je af, rechts verdwijnt hij de hoek in
      const y = d > 0 ? -d * 0.13 - d * d * 0.008 : -d * d * 0.012;
      g.position.set(
        d * 0.62 + Math.tanh(d * 1.4) * 0.26 + 0.08,
        0.24 + y,
        -0.45 - (d > 0 ? d * 0.34 : d * 0.24) + near * 0.95,
      );
      g.rotation.set(0.2 - near * 0.1, 0.86 - near * 0.44, -0.24 - d * 0.13 + near * 0.12);
    }
  }

  /**
   * Binnenkomst: een ketting die uit de hoek rechtsonder schuin omhoog trekt. Elke case
   * staat anders gekanteld: rechtsonder bijna op zijn zij, onderweg steeds rechter, links
   * op zijn kant als een bladzijde. Na de kop draait elke case door naar zijn ruststand.
   */
  private arrange(u: CaseUnit, d: number) {
    const { root } = u;
    const { age } = this.train;
    if (age >= ENTER_S) {
      const lean = THREE.MathUtils.clamp(this.target - this.pos, -1.5, 1.5);
      this.place(d, root);
      root.rotateY(-lean * 0.08);
      root.rotateZ(-lean * 0.04);
      return;
    }
    const step = THREE.MathUtils.smoothstep;
    const x = Math.min(1, age / CHAIN_S);
    const head = 5.6 - 15 * (1 - (1 - x) ** 1.35);
    // Hoeveel plaatsen deze case nog achter de kop hangt; 0 zodra hij op zijn plek ligt
    const k = Math.log1p(Math.exp((head - d) * 1.9)) / 1.9;
    const curl = step(head, -4.2, -0.8);
    const at = d + k;
    // Wanneer de kop hier voorbijkomt; vanaf dan ontspant de case, van rechts naar links
    const passed = CHAIN_S * (1 - (1 - Math.min(1, Math.max(0, (5.6 - d) / 15))) ** (1 / 1.35));
    const twist = 1 - step(age - passed, 0.45, 1.65);

    this.place(at, root);
    // Onderweg loopt het pad steiler dan in rust: van de hoek onder naar links boven
    if (!this.portrait) root.position.y -= at * 0.23 * twist;
    root.position.x += k * 0.1 * curl;
    root.position.y -= (k * 0.52 + (1 - step(age, 0, 0.35)) * 1.5) * curl;
    root.position.z += k * (0.09 * curl + 0.03 * (1 - curl));

    // Op het smalle scherm zie je minder plaatsen, dus draait elke plaats verder door
    root.quaternion.slerp(tumble(at * (this.portrait ? 1.7 : 1)), twist);
    root.rotateX(-Math.min(k * 0.2, 0.8) * curl);
    root.rotateZ(Math.min(k * 0.5, 2) * curl);
  }

  private fade(u: CaseUnit, v: number, discToo = true) {
    u.root.visible = v > 0.004;
    (u.back.material as THREE.Material).userData.fade.value = v;
    (u.front.material as THREE.Material).userData.fade.value = v;
    (u.tray.material as THREE.ShaderMaterial).uniforms.uFade.value = v;
    (u.spine.material as THREE.MeshBasicMaterial).opacity = v;
    (u.edges.material as THREE.MeshBasicMaterial).opacity = v * 0.62;
    if (discToo) (u.disc.material as THREE.ShaderMaterial).uniforms.uFade.value = v;
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;

    if (this.live && !this.touched && !this.still && !this.hovered && now > this.nextDrift) {
      if (this.nextDrift) this.target += 1;
      this.nextDrift = now + 3600;
    }
    this.pos = this.still ? this.target : damp(this.pos, this.target, this.drag ? 22 : 6, dt);

    const calm = this.still || (this.opening && !this.inside) ? 0 : 1;
    this.tilt.x = damp(this.tilt.x, this.pointer.y * 0.05 * calm, 4, dt);
    this.tilt.y = damp(this.tilt.y, this.pointer.x * 0.08 * calm, 4, dt);
    this.wave.rotation.set(this.tilt.x, this.tilt.y, 0);

    if (this.wave.visible) {
      this.pick();
      for (const u of this.units) {
        const d = mod(u.slot - this.pos + COUNT / 2, COUNT) - COUNT / 2;
        u.offset = d;
        u.hover = damp(u.hover, u === this.hovered || (this.loose?.unit === u && this.loose.peek) ? 1 : 0, 10, dt);
        if (this.opening?.unit === u && !this.loose) continue;
        const at = this.folded(d);
        this.arrange(u, at);
        // Bij hover komt de disc een stukje uit de case
        u.disc.position.y = u.hover * 0.17;
        u.disc.rotation.z = -at * 0.55 + u.hover * 0.35;
        // Aan de uiteinden lost de stoet op, behalve terwijl hij binnenkomt
        const edge = THREE.MathUtils.smoothstep(COUNT / 2 - Math.abs(d), 0.15, 1.3);
        const entering = 1 - THREE.MathUtils.smoothstep(this.train.age / ENTER_S, 0.55, 1);
        this.fade(u, Math.max(edge, entering) * this.train.others);
        if (this.loose?.unit === u) this.loose.pose();
      }
      // Van achter naar voor tekenen; binnen een case: bak, rug, disc, deksel
      this.units
        .map((u) => ({ u, z: u.root.position.z }))
        .sort((a, b) => a.z - b.z)
        .forEach(({ u }, i) => {
          const o = (this.opening?.unit === u && !this.loose ? COUNT : i) * 5;
          if (this.inside?.unit === u) this.booklet.children.forEach((m) => (m.renderOrder = o + 2.5));
          u.back.renderOrder = o;
          u.tray.renderOrder = o + 0.5;
          u.spine.renderOrder = o + 1;
          u.disc.renderOrder = this.loose?.unit === u && this.loose.over ? COUNT * 5 + 9 : o + 2;
          u.front.renderOrder = o + 3;
          u.edges.renderOrder = o + 4;
        });
    }

    if (this.inside) this.poseInside(this.inside, dt);

    const album = mod(Math.round(this.pos), ALBUMS.length);
    if (album !== this.active) {
      this.active = album;
      this.cb.onActive(album);
    }
    this.renderer.render(this.scene, this.camera);
    this.point();
  };

  private point() {
    const resting = Math.abs(this.pos - this.target) < 0.06 && this.train.age >= ENTER_S;
    const u = !this.live || this.opening || this.drag?.moved
      ? null
      : this.hovered ?? (resting ? this.units[mod(Math.round(this.pos), COUNT)] : null);
    if (!u) return this.cb.onPoint(null);
    // Alleen van de voorste zie je de hoeken; bij de rest steekt de disc erboven uit
    const front = Math.abs(u.offset) < 0.5;
    const corner = (side: number): Pt => {
      const local = front
        ? new THREE.Vector3(side * (CASE_W / 2 - 0.09), CASE_H / 2 - 0.09, CASE_D / 2)
        : new THREE.Vector3(-0.08, u.disc.position.y + DISC_R * 0.86, 0);
      const p = u.root.localToWorld(local).project(this.camera);
      return {
        x: ((p.x + 1) / 2) * this.canvas.clientWidth,
        y: ((1 - p.y) / 2) * this.canvas.clientHeight,
      };
    };
    this.cb.onPoint({ slot: u.slot, album: u.album, left: corner(-1), right: corner(1) });
  }

  /* ---------- Invoer ---------- */

  private pick() {
    if (!this.live || this.opening || this.drag?.moved || !this.pointer.inside) {
      this.setHover(null);
      return;
    }
    this.setHover(this.at(this.pointer.x, this.pointer.y));
  }

  private at(x: number, y: number) {
    this.ray.setFromCamera(new THREE.Vector2(x, -y), this.camera);
    const hits = this.ray.intersectObjects(
      this.units.filter((u) => u.root.visible && Math.abs(u.offset) < 5).map((u) => u.hit),
    );
    return hits.length ? this.units[hits[0].object.userData.slot] : null;
  }

  private setHover(u: CaseUnit | null) {
    if (u === this.hovered) return;
    this.hovered = u;
    this.canvas.style.cursor = u ? "pointer" : "grab";
  }

  private track(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    this.pointer.inside = e.pointerType !== "touch";
  }

  private listen() {
    const o = { signal: this.abort.signal };
    const c = this.canvas;
    c.addEventListener("webglcontextlost", () => (this.lost = true), o);
    c.addEventListener("pointermove", (e) => {
      this.track(e);
      const g = this.drag;
      if (!g || g.id !== e.pointerId) return;
      const dx = e.clientX - g.x;
      if (!g.moved && Math.abs(dx) < 7) return;
      if (!g.moved) {
        g.moved = true;
        c.setPointerCapture(e.pointerId);
        c.style.cursor = "grabbing";
      }
      const next = g.from - dx / (this.portrait ? 95 : 170);
      const t = performance.now();
      g.v = damp(g.v, (next - this.target) / Math.max(0.004, (t - g.t) / 1000), 12, 0.05);
      g.t = t;
      this.target = next;
    }, o);
    c.addEventListener("pointerdown", (e) => {
      if (this.skipIntro) return this.skipIntro();
      if (this.inside && !this.inside.closing) return this.cb.onLeaveInside();
      if (!this.live || this.opening || e.button !== 0) return;
      this.track(e);
      this.touched = true;
      this.drag = { id: e.pointerId, x: e.clientX, from: this.target, v: 0, t: performance.now(), moved: false, touch: e.pointerType === "touch" };
    }, o);
    const release = (e: PointerEvent, cancelled: boolean) => {
      const g = this.drag;
      if (!g || g.id !== e.pointerId) return;
      this.drag = null;
      c.style.cursor = "grab";
      if (g.moved || cancelled) {
        const idle = performance.now() - g.t > 80;
        this.target = Math.round(this.target + (idle ? 0 : THREE.MathUtils.clamp(g.v * 0.22, -3, 3)));
        return;
      }
      const u = this.at(this.pointer.x, this.pointer.y);
      if (!u) return;
      // Met een muis zegt het label al wat je opent; op touch kies je eerst.
      if (g.touch && Math.abs(u.offset) > 0.5) this.target += Math.round(u.offset);
      else this.cb.onOpen(u.album);
    };
    c.addEventListener("pointerup", (e) => release(e, false), o);
    c.addEventListener("pointercancel", (e) => release(e, true), o);
    c.addEventListener("pointerleave", () => (this.pointer.inside = false), o);
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (!this.live || this.opening) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 6 || performance.now() < this.wheelLock) return;
      this.wheelLock = performance.now() + 170;
      this.step(Math.sign(delta));
    }, { passive: false, ...o });
  }

  step(n: number) {
    if (!this.live || this.opening) return;
    this.touched = true;
    this.target = Math.round(this.target) + n;
  }

  /* ---------- Choreografie ---------- */

  enter(delay = 0) {
    this.wave.visible = true;
    if (this.still) {
      this.live = true;
      return;
    }
    this.train.age = 0;
    this.timelines.push(
      createTimeline({ onComplete: () => (this.nextDrift = performance.now() + 2400) })
        .add(this.train, { age: ENTER_S, duration: ENTER_S * 1000, ease: "linear" }, delay)
        .call(() => (this.live = true), delay + CHAIN_S * 1000),
    );
  }

  /**
   * Terug van een pagina: haar reuze-CD (`from`, in schermpixels) buitelt rechtsonder tot hij
   * klein genoeg is en landt in zijn doosje, ergens in de stoet die dan net binnenschiet.
   */
  arrive(from: { x: number; y: number; r: number; angle: number; opacity: number }, shoot: () => void) {
    const unit = this.units[mod(Math.round(this.pos), COUNT)];
    const { root, disc } = unit;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const big = this.world(from.x, from.y, from.r);
    const r = Math.min(h * 0.17, w * 0.24);
    const corner = this.world(w - r * 1.5, h - r * 1.9 - (w < 768 ? 76 : 0), r);
    const home = new THREE.Vector3(this.discX, 0, 0.004);
    // Recht als hij landt, langs de kortste weg
    const twist = from.angle > 180 ? from.angle - 360 : from.angle;
    const v = { show: from.opacity * 0.2, shrink: 0, flip: 0, land: 0 };
    const skin = disc.material as THREE.ShaderMaterial;
    const goal = new THREE.Vector3();
    const goalQ = new THREE.Quaternion();
    const turn = new THREE.Quaternion();
    const own = new THREE.Quaternion();

    this.wave.visible = true;
    this.train.age = 0;
    this.loose = {
      unit,
      over: true,
      // Na het schikken van de stoet, want het doosje waar hij in moet beweegt zelf ook
      pose: () => {
        root.updateWorldMatrix(true, false);
        root.getWorldQuaternion(goalQ);
        root.localToWorld(goal.copy(home));
        disc.position.lerpVectors(big, corner, v.shrink).lerp(goal, v.land);
        root.worldToLocal(disc.position);
        turn
          .setFromEuler(tumbleE.set(v.flip * Math.PI * 2, v.flip * Math.PI * 4, 0))
          .multiply(own.setFromAxisAngle(Z, -THREE.MathUtils.degToRad(twist * (1 - v.flip))));
        disc.quaternion.identity().slerp(goalQ, v.land).multiply(turn).premultiply(goalQ.invert());
        skin.uniforms.uFade.value = v.show;
        root.visible = true;
        // Bijna binnen: vanaf nu ligt het deksel er weer overheen
        const over = v.land < 0.85;
        skin.depthTest = !over;
        if (this.loose) this.loose.over = over;
      },
    };
    const land = () => {
      this.skipOpening = null;
      this.loose = null;
      skin.depthTest = true;
      disc.position.copy(home);
      disc.rotation.set(0, 0, 0);
    };
    const SHOOT = 520;
    const tl = createTimeline({ onComplete: land })
      .add(v, { show: 1, duration: 260, ease: "outQuad" }, 0)
      .add(v, { shrink: 1, duration: 900, ease: "inOutCubic" }, 0)
      .add(v, { flip: 1, duration: 1400, ease: "inOutSine" }, 0)
      .call(shoot, SHOOT)
      .add(v, { land: 1, duration: 620, ease: "inOutCubic" }, 780);
    this.timelines.push(tl);
    this.enter(SHOOT);
    this.skipOpening = () => {
      this.timelines.forEach((t) => t.pause());
      this.train.age = ENTER_S;
      this.live = true;
      this.nextDrift = performance.now() + 2400;
      land();
      shoot();
    };
  }

  /** Afstand tot de camera waarop de disc een straal van `r` pixels heeft. */
  private reach(r: number) {
    return (DISC_R * this.canvas.clientHeight) / 2 / (Math.tan(THREE.MathUtils.degToRad(15)) * r);
  }

  /** De plek waar een disc op (x, y) staat met straal `r`, alles in schermpixels. */
  private world(x: number, y: number, r: number) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const far = this.reach(r);
    const half = Math.tan(THREE.MathUtils.degToRad(15)) * far;
    return new THREE.Vector3(((x / w) * 2 - 1) * half * (w / h), (1 - (y / h) * 2) * half, CAM_Z - far);
  }

  intro() {
    const s = this.debut;
    const d = this.debutDisc;
    if (!d) return this.enter();
    const fit = this.portrait ? 1.05 : 1.75;
    s.visible = d.visible = true;
    s.scale.setScalar(fit);
    d.scale.setScalar(fit);
    // Eén set waarden; de disc zit in de hoes tot `out` begint te lopen
    const v = { rise: 0, turn: 0.75, out: 0, fly: 0, flip: 0, roll: 0 };
    let through = false;
    const outX = this.portrait ? 1.3 : 2.15;

    const pass = () => {
      if (through) return;
      through = true;
      s.visible = false;
      this.cb.onThrough();
      this.enter(1450);
    };
    const pose = () => {
      const back = 1 - v.fly;
      s.position.set((this.portrait ? -0.5 : -0.75) * v.out * back, (1 - v.rise) * -0.6, 0);
      s.rotation.set(0, -v.turn, 0);
      const c = Math.cos(v.turn);
      const sn = Math.sin(v.turn);
      d.position.set(
        (s.position.x + v.out * outX * c) * back,
        s.position.y * back + Math.sin(v.fly * Math.PI) * 0.18,
        v.out * outX * sn + v.fly * (CAM_Z + 0.12 - v.out * outX * sn),
      );
      d.rotation.set(0, -v.turn * back + v.flip * Math.PI * 2, 0);
      d.rotateZ(-v.roll);
      this.debutShade.opacity = 1 - THREE.MathUtils.smoothstep(v.out, 0.45, 0.9);
      // Helemaal uit de hoes: vanaf nu altijd ervoor, nooit er dwars doorheen
      (d.material as THREE.ShaderMaterial).depthTest = v.out < 0.985;
      // Zodra de disc het beeld vult, wisselt alles erachter
      if (CAM_Z - d.position.z < 0.75) pass();
    };
    const finish = () => {
      this.skipIntro = null;
      d.visible = false;
      pass();
      this.cb.onIntroDone();
    };
    pose();
    const tl = createTimeline({ onUpdate: pose, onComplete: finish })
      .add(v, { rise: 1, turn: 0.32, duration: 1000, ease: "outExpo" }, 0)
      .add(v, { out: 1, duration: 620, ease: "inOutCubic" }, 780)
      .add(v, { roll: 5.2, duration: 1750, ease: "inQuad" }, 780)
      .add(v, { fly: 1, duration: 1050, ease: "inCubic" }, 1430)
      .add(v, { flip: 1, duration: 900, ease: "inOutSine" }, 1330);
    this.timelines.push(tl);
    this.skipIntro = () => {
      tl.pause();
      finish();
    };
  }

  skip() {
    this.skipIntro?.();
  }

  /** Een klik terwijl een CD opengaat: meteen naar de pagina. */
  skipOpen() {
    this.skipOpening?.();
  }

  /** Doosje naar voren halen en in lagen uit elkaar schuiven: deksel, boekje, CD, bak. */
  unpack(album: number) {
    if (this.opening || !this.live) return false;
    const unit = this.units
      .filter((u) => u.album === album)
      .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset))[0];
    this.setHover(null);
    this.canvas.style.cursor = "default";
    this.opening = { unit, k: 0 };
    this.touched = true;
    this.target = Math.round(this.target);

    let art = this.bookletArt.get(album);
    if (!art) {
      art = this.texture(albumArt(ALBUMS[album].id, this.font), true);
      this.bookletArt.set(album, art);
    }
    this.bookletFace.map = art;
    this.bookletFace.needsUpdate = true;
    unit.root.add(this.booklet, ...this.rims);

    const v = { come: 0, turn: 0, out: 0, spin: 0 };
    const state = { unit, v, push: [0, 0, 0], focus: -1, closing: false, timeline: null };
    this.inside = state;
    if (this.still) {
      Object.assign(v, { come: 1, turn: 1, out: 1 });
      this.train.others = 0;
      return true;
    }
    this.run(
      createTimeline()
        .add(this.train, { others: 0, duration: 380, ease: "outQuad" }, 0)
        .add(v, { come: 1, duration: 950, ease: "outExpo" }, 0)
        .add(v, { turn: 1, duration: 1150, ease: "inOutSine" }, 0)
        .add(v, { out: 1, duration: 1150, ease: "inOutQuart" }, 620),
    );
    return true;
  }

  private run(timeline: { pause: () => unknown }) {
    if (!this.inside) return;
    this.inside.timeline?.pause();
    this.inside.timeline = timeline;
    this.timelines.push(timeline);
  }

  /** Alles schuift weer in elkaar en het doosje gaat terug in de stoet. */
  pack(done?: () => void) {
    const s = this.inside;
    if (!s || s.closing) return;
    s.closing = true;
    const finish = () => {
      this.booklet.removeFromParent();
      this.rims.forEach((r) => r.removeFromParent());
      s.unit.back.position.z = s.unit.front.position.z = s.unit.spine.position.z = 0;
      s.unit.tray.position.z = TRAY_Z;
      s.unit.disc.position.z = 0.004;
      this.inside = this.opening = null;
      this.train.others = 1;
      this.canvas.style.cursor = "grab";
      this.cb.onParts(null);
      done?.();
    };
    if (this.still) return finish();
    this.run(
      createTimeline({ onComplete: finish })
        .add(s.v, { out: 0, duration: 520, ease: "inOutCubic" }, 0)
        .add(s.v, { spin: Math.round(s.v.spin / (Math.PI * 2)) * Math.PI * 2, duration: 520, ease: "inOutCubic" }, 0)
        .add(s.v, { turn: 0, come: 0, duration: 780, ease: "inOutCubic" }, 260)
        .add(this.train, { others: 1, duration: 480, ease: "outQuad" }, 620),
    );
  }

  /** Muis op een uitleg: dat onderdeel komt wat naar voren. */
  focusPart(i: number) {
    if (this.inside) this.inside.focus = i;
  }

  private poseInside(s: NonNullable<CdStage["inside"]>, dt: number) {
    const { unit: u, v } = s;
    const { root } = u;
    this.arrange(u, mod(u.slot - this.pos + COUNT / 2, COUNT) - COUNT / 2);
    if (v.out > 0.9 && !s.closing && !this.still) v.spin += dt * 0.45;

    // Breed: de lagen lopen van linksvoor naar rechtsachter. Smal: ze liggen boven elkaar.
    const tall = this.portrait;
    const far = tall ? 9 : Math.max(5.7, 9.6 / this.camera.aspect);
    const gap = tall ? 0.56 : 1.12;
    root.position.lerp(insideP.set(tall ? 0 : 0.3, tall ? 0.86 : 0.36, CAM_Z - far), v.come);
    root.quaternion
      .slerp(insideQ.setFromEuler(tumbleE.set(tall ? -0.98 : 0.1, tall ? 0 : -0.92, tall ? 0.3 : 0)), v.come)
      .premultiply(rollQ.setFromAxisAngle(Y, v.turn * Math.PI * 2));

    s.push = s.push.map((p, i) => damp(p, s.focus === i ? 0.1 : 0, 10, dt));
    const y = s.push.map((p) => p * v.out);
    u.front.position.set(0, y[0], 1.5 * gap * v.out);
    this.booklet.position.set(0.055, y[1], 0.03 + (0.62 * gap - 0.03) * v.out);
    u.disc.position.set(0.055, y[2], 0.004 - 0.5 * gap * v.out);
    u.disc.rotation.z = -u.offset * 0.55 - v.spin;
    u.back.position.z = u.spine.position.z = -1.5 * gap * v.out;
    u.tray.position.z = u.back.position.z + TRAY_Z;
    this.rims[0].position.set(0, y[0], CASE_D / 2 + 1.5 * gap * v.out);
    this.rims[1].position.z = u.back.position.z;

    this.fade(u, 1);
    const apart = Math.min(1, v.out * 5);
    (u.edges.material as THREE.MeshBasicMaterial).opacity = 0.62 * (1 - apart);
    this.rims.forEach((r, i) => {
      (r.material as THREE.MeshBasicMaterial).opacity = 0.62 * apart;
      r.renderOrder = i ? u.back.renderOrder : u.edges.renderOrder;
    });
    // Het boekje verschijnt terwijl je tegen de achterkant kijkt
    this.booklet.visible = v.turn > 0.5;

    if (v.out < 0.82 || s.closing) return this.cb.onParts(null);
    root.updateWorldMatrix(true, true);
    this.cb.onParts(
      [
        { mesh: u.front, low: CASE_H / 2 },
        { mesh: this.booklet, low: 0.6 },
        { mesh: u.disc, low: DISC_R },
      ].map(({ mesh, low }) => {
        const p = mesh.getWorldPosition(insideP);
        p.y -= low * 0.97;
        p.project(this.camera);
        return {
          x: ((p.x + 1) / 2) * this.canvas.clientWidth,
          y: ((1 - p.y) / 2) * this.canvas.clientHeight,
        };
      }),
    );
  }

  /**
   * De CD springt bovenaan uit zijn doosje, dat gewoon in de rij blijft staan, en
   * komt rechts ervan neer op `touchdown`. Daar neemt rollOut het over.
   */
  open(album: number, covered: (landed?: boolean) => void) {
    const parts = this.inside;
    if (parts && parts.unit.album !== album) {
      // Eerst dit doosje dicht, dan het andere open; ook dat mag je overslaan
      this.skipOpening = () => {
        this.skipOpening = null;
        parts.timeline?.pause();
        covered();
      };
      return this.pack(() => this.open(album, covered));
    }
    if (this.opening && !parts) return;
    // Nog in de intro, of de vorige CD zit nog niet in zijn doosje
    if (this.still || this.loose || !this.wave.visible) return covered();
    if (parts?.closing) return;
    const unit =
      parts?.unit ??
      this.units
        .filter((u) => u.album === album)
        .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset))[0];
    // Steekt hij al uit zijn doosje, dan vertrekt hij vanaf daar en zakt hij niet eerst terug
    const peek = unit.hover > 0.05;
    this.setHover(null);
    this.canvas.style.cursor = "default";
    this.opening = { unit, k: 0 };
    this.touched = true;
    // Ligt het doosje al open, dan duikt de CD er rechtstreeks uit
    parts?.timeline?.pause();
    this.inside = null;
    this.cb.onParts(null);

    const { root, disc } = unit;
    // Staat hij niet vooraan, dan schuift de rij eerst door
    const wait = !parts && Math.abs(unit.offset) > 0.5 ? 480 : 0;
    if (!parts) this.target = Math.round(this.pos + unit.offset);
    const spot = touchdown(this.canvas.clientWidth, this.canvas.clientHeight);
    const end = this.world(spot.x, spot.y, spot.r);
    const skin = disc.material as THREE.ShaderMaterial;
    const v = { dip: 0, tip: 0, lift: 0, fly: 0, spin: 0, glass: 1 };
    // Twee keer rond, zodat hij rechtop neerkomt
    const whirl = () => v.spin * Math.PI * 4;
    const flat = new THREE.Quaternion();
    const own = new THREE.Quaternion();
    const from = new THREE.Vector3();
    const fromQ = new THREE.Quaternion();
    let spin0 = 0;
    let free = false;

    // Recht door de bovenkant; schuin gaat hij doordat het doosje zelf naar rechts kantelt
    const slip = () => (disc.position.y += (0.95 - disc.position.y) * v.lift);
    const pose = () => {
      if (parts) {
        this.fade(unit, v.glass, false);
        (unit.edges.material as THREE.Material).opacity = 0;
        this.rims.forEach((r) => ((r.material as THREE.Material).opacity = v.glass * 0.62));
        this.booklet.traverse((o) => {
          if (o instanceof THREE.Mesh) [o.material].flat().forEach((m) => (m.opacity = v.glass));
        });
        root.visible = true;
      } else {
        root.position.y -= v.dip * 0.06 + v.tip * 0.2;
        root.rotateZ(-0.3 * v.tip);
      }
      if (v.fly === 0) {
        if (!parts) {
          slip();
          disc.rotation.z -= whirl();
        }
        return;
      }
      if (!free) {
        free = true;
        if (!parts) slip();
        spin0 = mod(disc.rotation.z + Math.PI, Math.PI * 2) - Math.PI;
        root.updateWorldMatrix(true, false);
        root.getWorldQuaternion(fromQ);
        this.scene.attach(disc);
        if (parts) disc.renderOrder = 999;
        from.copy(disc.position);
      }
      // Een worp: met de vaart van het floepen nog even door, dan steeds sneller naar de grond
      const left = v.fly * (1 - v.fly);
      // Pas voor het deksel langs als hij er helemaal uit is
      const out = !!parts || v.fly > 0.2;
      skin.depthTest = !out;
      if (this.loose) this.loose.over = out;
      disc.position.lerpVectors(from, end, v.fly);
      disc.position.x += (end.x - from.x) * 0.35 * left;
      disc.position.y += (parts ? 1.4 : 2.2) * left;
      disc.quaternion.slerpQuaternions(fromQ, flat, v.fly).multiply(own.setFromAxisAngle(Z, spin0 * (1 - v.fly) - whirl()));
    };
    // Na het schikken van de rij, want het doosje beweegt daar gewoon in mee
    if (!parts) this.loose = { unit, over: false, peek, pose };
    const leap = wait + (peek ? 0 : 210);
    const JUMP = parts ? 60 : leap + 280;
    const tl = createTimeline({
      onUpdate: () => parts && pose(),
      onComplete: () => {
        this.skipOpening = null;
        disc.visible = false;
        covered(true);
      },
    });
    if (parts) tl.add(v, { glass: 0, duration: 340, ease: "outQuad" }, JUMP + 80);
    else {
      // Eerst even door de knieën
      if (!peek)
        tl.add(v, { dip: 1, duration: 170, ease: "outQuad" }, wait + 40)
          .add(v, { dip: 0, duration: 260, ease: "outQuad" }, leap);
      tl.add(v, { tip: 1, duration: 200, ease: "outQuad" }, leap)
        .add(v, { lift: 1, duration: 280, ease: "linear" }, leap)
        .add(v, { tip: 0, duration: 480, ease: "inOutQuad" }, JUMP + 120);
    }
    tl.add(v, { fly: 1, duration: 800, ease: "linear" }, JUMP)
      .add(v, { spin: 1, duration: parts ? 800 : 1080, ease: "out(1.3)" }, parts ? JUMP : leap);
    this.timelines.push(tl);
    this.skipOpening = () => {
      this.skipOpening = null;
      tl.pause();
      covered();
    };
  }

  dispose() {
    this.park();
    this.abort.abort();
    // Opruimen kost honderden ms; niet terwijl de CD naar zijn plek rolt
    window.setTimeout(() => this.release(), 2600);
  }

  private release() {
    this.trash.forEach((t) => t.dispose());
    this.renderer.dispose();
    // Browsers staan maar een handvol WebGL-contexten toe
    if (!this.canvas.isConnected) this.renderer.forceContextLoss();
  }
}
