"use client";

import { RefObject, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { createTimeline } from "animejs";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BrandLogo, DiscO } from "@/components/BrandLogo";
import { ALBUMS, AlbumId } from "@/components/cd/albums";
import { Callout, PointAt } from "@/components/cd/Callout";
import { CdNotes } from "@/components/cd/CdNotes";
import { CdTitle } from "@/components/cd/CdTitle";
import { Inside, PartsAt } from "@/components/cd/Inside";
import { Backdrop } from "@/components/cd/Backdrop";
import { Disc2D } from "@/components/cd/Disc2D";
import type { CdStage } from "@/components/cd/cdStage";
import { displayFont, keepStage, takeStage } from "@/components/cd/stagePool";
import { Roll, rollOut } from "@/components/cd/rollOut";
import { clearPage, Departure } from "@/components/cd/leavePage";
import { ThemeToggle } from "@/components/ThemeToggle";
import "./cd/home.css";

export type StudioTool =
  | "home"
  | "song-to-amp"
  | "tuner"
  | "chord-recognizer"
  | "fretboard"
  | "jam"
  | "looper"
  | "fifths"
  | "ear";

interface InteractiveHomeProps {
  /** `roll`: de CD die al over het scherm rolt, op weg naar zijn plek op de pagina. */
  onNavigate: (tool: StudioTool, roll?: Roll) => void;
  /** Hiermee opent de tabbalk op gsm een CD met dezelfde animatie. */
  opener?: RefObject<((tool: StudioTool) => void) | null>;
  /** De pagina waar je vandaan komt: ze schuift weg en haar CD buitelt in zijn doosje. */
  arrival?: Departure | null;
}

/** Overleven het wisselen van pagina, niet een herlaad: de intro speelt één keer per bezoek. */
let introPlayed = false;
let lastAlbum = 0;

/** Op een traag netwerk begint de intro gewoon zonder het plaatje. */
function loadImage(src: string, patience = 6000) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    window.setTimeout(() => resolve(null), patience);
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Wacht tot de frames weer vlot lopen, uiterlijk `most` ms: anders valt het begin van een beweging weg. */
function calmFrames(most: number) {
  return new Promise<void>((resolve) => {
    const began = performance.now();
    let last = began;
    let smooth = 0;
    const look = (now: number) => {
      smooth = now - last < 30 ? smooth + 1 : 0;
      last = now;
      if (smooth < 3 && now - began < most) requestAnimationFrame(look);
      else resolve();
    };
    requestAnimationFrame(look);
  });
}

export function InteractiveHome({
  onNavigate,
  arrival,
  opener,
}: InteractiveHomeProps) {
  const came = useRef(arrival).current;
  // "wait": hoes in beeld, "brand": J-Tone wordt gezet, "ready": alles bruikbaar
  const [phase, setPhase] = useState<"wait" | "brand" | "ready">(
    introPlayed || came ? "ready" : "wait"
  );
  // Titel en uitleg wachten tot de CD in zijn doosje zit
  const [arriving, setArriving] = useState(!!came);
  const behindRef = useRef<HTMLDivElement>(null);
  const overRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!came || !behindRef.current || !overRef.current) return;
    behindRef.current.append(came.behind);
    overRef.current.append(came.page);
    let clear: (() => void) | undefined;
    let gone = false;
    void calmFrames(300).then(() => {
      if (!gone) clear = clearPage(came);
    });
    return () => {
      gone = true;
      clear?.();
      came.behind.remove();
      came.page.remove();
    };
  }, [came]);
  const [active, setActive] = useState(() => {
    if (came) lastAlbum = ALBUMS.findIndex((a) => a.id === came.album);
    return lastAlbum;
  });
  const [opening, setOpening] = useState(false);
  // Even, onzichtbaar: de reuze-CD van de toolpagina, zodat de GPU hem al kent als je opent
  const [warming, setWarming] = useState(false);
  useEffect(() => {
    // Kom je van een pagina, dan kent hij hem al
    if (came) return;
    const on = window.setTimeout(() => setWarming(true), 700);
    const off = window.setTimeout(() => setWarming(false), 2200);
    return () => {
      window.clearTimeout(on);
      window.clearTimeout(off);
    };
  }, [came]);
  // Het doosje op de voorgrond ligt open
  const [inside, setInside] = useState(false);
  // Pas voorlezen als je zelf bladert, niet terwijl de stoet vanzelf doorschuift
  const [stepped, setStepped] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<CdStage | null>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const calloutRef = useRef<PointAt>(null);
  const partsRef = useRef<PartsAt>(null);
  const warmRef = useRef<HTMLDivElement>(null);
  const peekRef = useRef<HTMLButtonElement>(null);

  const open = useCallback(
    (index: number) => {
      const album = ALBUMS[index];
      const stage = stageRef.current;
      lastAlbum = index;
      if (!stage) return onNavigate(album.id);
      setActive(index);
      setInside(false);
      setOpening(true);
      stage.open(index, (landed) => {
        const print = warmRef.current?.querySelector<HTMLElement>(".cd-disc");
        if (!landed || !print) return onNavigate(album.id);
        const roll = rollOut(album.id, print, stage);
        // Eerst moet hij rollen; de pagina opbouwen houdt de rest even op
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            // Net op dat moment met de terugknop vertrokken
            if (stageRef.current !== stage) return roll.layer.remove();
            // De rij verhuist mee en klapt daar pas in
            stageRef.current = null;
            onNavigate(album.id, roll);
          })
        );
      });
    },
    [onNavigate]
  );

  useImperativeHandle(opener, () => (tool: StudioTool) => {
    const index = ALBUMS.findIndex((a) => a.id === tool);
    if (index >= 0) open(index);
  }, [open]);

  const unpack = () => {
    // Zonder 3D blijft de uitleg gewoon leesbaar
    if (stageRef.current && !stageRef.current.unpack(active)) return;
    setInside(true);
  };
  const pack = useCallback(() => {
    stageRef.current?.pack();
    setInside(false);
    peekRef.current?.focus({ preventScroll: true });
  }, []);

  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    let gone = false;
    let brandTl: { pause: () => unknown } | null = null;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const withIntro = !introPlayed && !still && !came;

    const setBrand = () => {
      if (gone) return;
      setPhase("brand");
      const el = brandRef.current;
      if (!el) return;
      // De merknaam in de balk is zelf de grote titel: hij begint in het midden en krimpt terug.
      const r = el.getBoundingClientRect();
      const scale = Math.min((window.innerWidth * 0.8) / r.width, 9);
      const from = {
        x: window.innerWidth / 2 - (r.left + r.width / 2),
        y: window.innerHeight * 0.44 - (r.top + r.height / 2),
      };
      const v = { k: 0 };
      const place = () => {
        const q = 1 - v.k;
        el.style.transform = `translate(${from.x * q}px, ${from.y * q}px) scale(${1 + (scale - 1) * q})`;
      };
      place();
      const glyphs = el.querySelectorAll<HTMLElement>("[data-glyph]");
      brandTl = createTimeline({
        onUpdate: place,
        onComplete: () => {
          el.style.transform = "";
        },
      })
        .add(
          glyphs,
          {
            scale: [2.4, 1],
            opacity: [0, 1],
            duration: 420,
            ease: "outExpo",
            // De J landt eerst, de rest haalt hem steeds sneller in
            delay: (_?: unknown, i = 0) => [0, 110, 180, 235, 280][i] ?? 300,
          },
          0
        )
        .add(v, { k: 1, duration: 750, ease: "inOutQuart" }, 850)
        // Eerst ruimt de naam het midden, dan pas komen titel en CD's
        .call(() => {
          introPlayed = true;
          setPhase("ready");
        }, 1380);
    };

    (async () => {
      try {
        const spare = withIntro ? null : await takeStage();
        const family = displayFont();
        const [{ CdStage }, logo, photo] = await Promise.all([
          import("./cd/cdStage"),
          withIntro ? loadImage("/logo.png?v=2") : null,
          withIntro ? loadImage("/images/red-strat-macro.jpg", 2000) : null,
          document.fonts.load(`800 40px ${family}`).catch(() => null),
        ]);
        const host = hostRef.current;
        if (gone || !host) {
          if (spare) keepStage(spare);
          return;
        }
        // De hoes kost een kwart seconde om te tekenen, dus alleen als de intro ook speelt
        const stage = spare ?? new CdStage({ font: family, sleeve: withIntro ? { logo, photo } : undefined });
        if (!spare) void stage.warm(false);
        stage.mount(
          host,
          {
            onActive: (i) => {
              lastAlbum = i;
              setActive(i);
            },
            onPoint: (at) => calloutRef.current?.(at),
            onOpen: (i) => openRef.current(i),
            onThrough: setBrand,
            onIntroDone: () => {},
            onParts: (at) => partsRef.current?.(at),
            onLeaveInside: pack,
          },
          { still, start: lastAlbum }
        );
        stageRef.current = stage;
        if (withIntro) stage.intro();
        else if (came && !still) {
          introPlayed = true;
          await calmFrames(300);
          if (gone) return;
          stage.arrive(came.disc, () => setArriving(false));
          // De 3D-CD ligt er nu precies op
          came.behind
            .querySelector(".cd-disc")
            ?.animate([{ opacity: came.disc.opacity }, { opacity: 0 }], { duration: 160, delay: 60, fill: "both" });
        } else {
          introPlayed = true;
          setPhase("ready");
          stage.enter();
        }
      } catch (err) {
        // Zonder WebGL blijft de home gewoon bruikbaar via de titels en knoppen
        console.error("CD stage unavailable", err);
        introPlayed = true;
        if (!gone) {
          setPhase("ready");
          setArriving(false);
        }
      }
    })();

    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const stage = stageRef.current;
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        stage?.skip();
        if (!e.repeat) stage?.skipOpen();
      }
      if (e.key === "Escape") pack();
      const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!dir) return;
      e.preventDefault();
      setStepped(true);
      if (stage) stage.step(dir);
      else setActive((i) => (i + dir + ALBUMS.length) % ALBUMS.length);
    };
    window.addEventListener("keydown", onKey);
    // Nog eens klikken terwijl een CD opengaat: animatie overslaan
    const onPress = () => stageRef.current?.skipOpen();
    window.addEventListener("pointerdown", onPress);

    return () => {
      gone = true;
      window.removeEventListener("pointerdown", onPress);
      window.removeEventListener("keydown", onKey);
      brandTl?.pause();
      if (stageRef.current) keepStage(stageRef.current);
      stageRef.current = null;
    };
  }, [pack, came]);

  const step = (n: number) => {
    setStepped(true);
    if (stageRef.current) stageRef.current.step(n);
    else setActive((i) => (i + n + ALBUMS.length) % ALBUMS.length);
  };

  const album = ALBUMS[active];

  return (
    <div className="cd-home" data-phase={phase} data-opening={opening || undefined}
      data-inside={inside || undefined}
      data-arriving={arriving || undefined}
    >
      {/* Laat de GPU glans en gat van de platte disc nu al klaarzetten; anders hapert
          de eerste CD die je opent een halve seconde */}
      <div ref={warmRef} className="cd-warm">
        <Disc2D album={ALBUMS[lastAlbum].id} />
      </div>
      {warming && (
        <div className="cd-warm-page jt-studio-chassis" data-tape={album.id}>
          <Backdrop album={album.id} />
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="cd-strat" src="/images/red-strat-macro.jpg" alt="" fetchPriority="low" />
      <div ref={behindRef} className="contents" />
      <div ref={hostRef} className="contents" />
      <div ref={overRef} className="contents" />

      <header className="cd-top">
        <div ref={brandRef} className="cd-brand" role="img" aria-label="J-Tone">
          <span data-glyph className="cd-brand-j">
            <BrandLogo className="h-[34px] w-auto" frameless />
          </span>
          {["-", "T", "o", "n", "e"].map((ch, i) => (
            <span key={i} data-glyph className={ch === "-" ? "cd-hyphen" : undefined}>
              {ch === "o" ? <DiscO /> : ch}
            </span>
          ))}
        </div>

        <nav className="cd-nav cd-ui" aria-label="Tools">
          {ALBUMS.map((a, i) => (
            <button
              key={a.id}
              type="button"
              onClick={() => open(i)}
              aria-current={i === active || undefined}
            >
              {a.title}
            </button>
          ))}
        </nav>

        <div className="cd-ui cd-side">
          <a
            className="cd-credit"
            href="https://github.com/DuponJarne"
            target="_blank"
            rel="noopener noreferrer"
          >
            Built by Jarne Dupon
          </a>
          <ThemeToggle />
        </div>
      </header>

      <section className="cd-foot cd-ui">
        <CdTitle index={active} show={phase === "ready" && !arriving} live={stepped} />
        <CdNotes index={active} show={phase === "ready" && !arriving}>
          <p>{album.description}</p>
          <button ref={peekRef} type="button" className="cd-peek" onClick={unpack}>
            Look inside
          </button>
          <div className="cd-actions">
            <button
              type="button"
              className="cd-open"
              style={{ backgroundColor: album.color, color: album.onColor }}
              onClick={() => open(active)}
            >
              Open {album.title}
            </button>
            <button type="button" className="cd-step" onClick={() => step(-1)} aria-label="Previous CD">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" className="cd-step" onClick={() => step(1)} aria-label="Next CD">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </CdNotes>
      </section>

      {inside && (
        <Inside
          ref={partsRef}
          album={album}
          onOpen={() => open(active)}
          onClose={pack}
          onFocusPart={(i) => stageRef.current?.focusPart(i)}
        />
      )}

      <Callout ref={calloutRef} />
    </div>
  );
}

export type { AlbumId };
