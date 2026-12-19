"use client";

import { useEffect, useRef, useState } from "react";
import { animate, createSpring, createTimeline, stagger } from "animejs";
import {
  ArrowUpRight,
  AudioWaveform,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Grid3X3,
  Music,
  Play,
  Repeat2,
  SlidersHorizontal,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { TapeGearArt } from "@/components/DeckIcons";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SavedPreset } from "@/types/tone";

export type StudioTool =
  | "home"
  | "song-to-amp"
  | "tuner"
  | "chord-recognizer"
  | "fretboard"
  | "jam"
  | "looper";

interface InteractiveHomeProps {
  presets: SavedPreset[];
  onNavigate: (tool: StudioTool) => void;
  onOpenPreset: (preset: SavedPreset) => void;
}

interface CassetteTapeDef {
  id: Exclude<StudioTool, "home">;
  code: string;
  length: string;
  bias: string;
  title: string;
  labelTitle: string;
  labelSubtitle: string;
  description: string;
  specs: Array<{ track: string; text: string }>;
  // Typografische tape-kleuren (allemaal passend bij zwart / amber / rood)
  stickerBg: string;
  stickerText: string;
  stickerSubText: string;
  stripeColor: string;
  spineAccent: string;
  glowRgba: string;
  icon: typeof SlidersHorizontal;
}

const CASSETTE_TAPES: CassetteTapeDef[] = [
  {
    id: "song-to-amp",
    code: "JT-01",
    length: "C-60",
    bias: "TYPE II · CHROME",
    title: "Tone Match",
    labelTitle: "TONE MATCH",
    labelSubtitle: "MUSTANG LT25 · AI TONE ENGINE",
    description:
      "Search any track and instantly get exact Fender Mustang LT25 amp models, EQ knobs, effect slots, and Squier Stratocaster pickup settings.",
    specs: [
      { track: "A1", text: "All 20 exact Mustang LT25 amp models" },
      { track: "A2", text: "5-way Squier Strat pickup compensation" },
      { track: "A3", text: "Stomp, Mod, Delay & Reverb real parameters" },
      { track: "A4", text: "AI tone refinement & Supabase cloud sync" },
    ],
    stickerBg: "bg-gradient-to-r from-[#dc2626] via-[#b91c1c] to-[#991b1b]",
    stickerText: "text-white",
    stickerSubText: "text-red-100/80",
    stripeColor: "bg-white",
    spineAccent: "#EF4444",
    glowRgba: "rgba(220, 38, 38, 0.24)",
    icon: SlidersHorizontal,
  },
  {
    id: "tuner",
    code: "JT-02",
    length: "C-45",
    bias: "TYPE IV · METAL",
    title: "Tuner",
    labelTitle: "TUNER 440",
    labelSubtitle: "CHROMATIC PITCH · ±4 CENTS LOCK",
    description:
      "Plug in via mic or USB audio interface for razor-sharp pitch detection, exact Hz readout, cents needle, and 6 playable reference strings.",
    specs: [
      { track: "A1", text: "Autocorrelation pitch engine (65–1200 Hz)" },
      { track: "A2", text: "Green lock-in indicator within ±4 cents" },
      { track: "A3", text: "Playable E2 · A2 · D3 · G3 · B3 · E4 tones" },
      { track: "A4", text: "Zero-latency Web Audio input selector" },
    ],
    stickerBg: "bg-gradient-to-r from-[#132a24] via-[#0f241f] to-[#0a1916]",
    stickerText: "text-emerald-300",
    stickerSubText: "text-emerald-200/65",
    stripeColor: "bg-emerald-400",
    spineAccent: "#10B981",
    glowRgba: "rgba(16, 185, 129, 0.16)",
    icon: AudioWaveform,
  },
  {
    id: "chord-recognizer",
    code: "JT-03",
    length: "C-60",
    bias: "TYPE II · HIGH BIAS",
    title: "Chord Finder",
    labelTitle: "CHORD FINDER",
    labelSubtitle: "8192-PT FFT · 12-NOTE CHROMA",
    description:
      "Strum live into your browser and watch an 8192-point FFT analyzer identify major, minor, 7th, sus, and power chords in real time.",
    specs: [
      { track: "A1", text: "Live 12-note chroma energy spectrum" },
      { track: "A2", text: "Major, Minor, 7, Maj7, m7, Sus2, Sus4 & 5" },
      { track: "A3", text: "Match confidence score & active note readout" },
      { track: "A4", text: "Automatic recently-played chord history" },
    ],
    stickerBg: "bg-gradient-to-r from-[#10233b] via-[#0c1b2e] to-[#08121f]",
    stickerText: "text-sky-300",
    stickerSubText: "text-sky-200/65",
    stripeColor: "bg-sky-400",
    spineAccent: "#38BDF8",
    glowRgba: "rgba(56, 189, 248, 0.18)",
    icon: Music,
  },
  {
    id: "fretboard",
    code: "JT-04",
    length: "C-90",
    bias: "TYPE II · GOLD",
    title: "Fretboard",
    labelTitle: "FRETBOARD",
    labelSubtitle: "12 SCALES · 12 CHORDS · 11 TUNINGS",
    description:
      "Explore every scale, mode, and chord across 15 frets with alternate tunings, instant Notes/Intervals switching, and clickable guitar audio.",
    specs: [
      { track: "A1", text: "12 scales including Pentatonic, Blues & Modes" },
      { track: "A2", text: "12 chord formulas with root highlighting" },
      { track: "A3", text: "11 tunings: Standard, Drop D, Open G & DADGAD" },
      { track: "A4", text: "Click any fret or play the full scale aloud" },
    ],
    stickerBg: "bg-gradient-to-r from-[#38260e] via-[#2b1d0a] to-[#1a1206]",
    stickerText: "text-amber-200",
    stickerSubText: "text-amber-200/65",
    stripeColor: "bg-amber-400",
    spineAccent: "#F59E0B",
    glowRgba: "rgba(245, 158, 11, 0.18)",
    icon: Grid3X3,
  },
  {
    id: "jam",
    code: "JT-05",
    length: "C-90",
    bias: "TYPE I · STUDIO TAPE",
    title: "Backing",
    labelTitle: "BACKING",
    labelSubtitle: "LIVE GROOVES · 12 KEYS · SOLO SCALES",
    description:
      "Choose a key and style — jam over live synthesized drums, bass, and chords with bar tracking, Tap Tempo, and one-click Fretboard scales.",
    specs: [
      { track: "A1", text: "12-Bar Blues, Classic Rock, Funk, Pop & Jazz" },
      { track: "A2", text: "Instant transposition across all 12 keys" },
      { track: "A3", text: "Independent Drums, Bass & Chords toggles" },
      { track: "A4", text: "One-click jump to matching Fretboard scales" },
    ],
    stickerBg: "bg-gradient-to-r from-[#f4f1ec] via-[#e9e4dc] to-[#dcd4c9]",
    stickerText: "text-[#0c0d10]",
    stickerSubText: "text-[#0c0d10]/70",
    stripeColor: "bg-[#d6cec1]",
    spineAccent: "#F4F1EC",
    glowRgba: "rgba(244, 241, 236, 0.13)",
    icon: Disc3,
  },
  {
    id: "looper",
    code: "JT-06",
    length: "C-60",
    bias: "TYPE II · 4-TRACK",
    title: "Looper",
    labelTitle: "LOOPER 4-TRK",
    labelSubtitle: "LIVE LOOPS · OVERDUB · RIFF VAULT",
    description:
      "Record a rhythm progression via LT25 USB or mic, stack up to 4 sample-locked tape tracks live, auto-detect chords, and archive your riffs.",
    specs: [
      { track: "A1", text: "4 synchronized tape lanes with waveforms & mute/solo" },
      { track: "A2", text: "Hands-free 2/4/8-bar loops with 1-bar count-in" },
      { track: "A3", text: "Spacebar transport & adjustable latency trim" },
      { track: "A4", text: "Local Riff Vault archive + instant .WAV export" },
    ],
    stickerBg: "bg-gradient-to-r from-[#2e104d] via-[#220c3b] to-[#160726]",
    stickerText: "text-purple-200",
    stickerSubText: "text-purple-200/65",
    stripeColor: "bg-purple-400",
    spineAccent: "#9333EA",
    glowRgba: "rgba(168, 85, 247, 0.2)",
    icon: Repeat2,
  },
];

function TapeReelSpool({ spinning }: { spinning: boolean }) {
  return (
    <div
      className={`jt-cassette-reel relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-slate-500/80 bg-[#0b0d12] sm:h-9 sm:w-9 ${
        spinning ? "animate-reel-spin" : ""
      }`}
    >
      {/* 6 reel teeth */}
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <span
          key={deg}
          className="jt-cassette-reel-tooth absolute h-2 w-[2px] bg-slate-200/90"
          style={{ transform: `rotate(${deg}deg) translateY(-7px)` }}
        />
      ))}
      <span className="jt-cassette-reel-hub h-3.5 w-3.5 rounded-full border border-slate-400/70 bg-[#1a202c]" />
    </div>
  );
}

interface TapeFlightOrigin {
  left: number;
  top: number;
  width: number;
  height: number;
  fromRack: boolean;
}

export function InteractiveHome({
  presets,
  onNavigate,
  onOpenPreset,
}: InteractiveHomeProps) {
  const [pageScrollProgress, setPageScrollProgress] = useState(0);
  const [mouseTilt, setMouseTilt] = useState({ rx: 0, ry: 0, mx: 50, my: 50 });
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingState, setLoadingState] = useState<{
    tape: CassetteTapeDef;
    origin: TapeFlightOrigin;
  } | null>(null);
  const [deckLocked, setDeckLocked] = useState(false);

  const heroTrackRef = useRef<HTMLDivElement>(null);
  const heroTextRef = useRef<HTMLDivElement>(null);
  const linerNotesRef = useRef<HTMLDivElement>(null);
  const cassetteShellRefs = useRef<Array<HTMLDivElement | null>>([]);
  const overlayBackdropRef = useRef<HTMLDivElement>(null);
  const deckBezelRef = useRef<HTMLDivElement>(null);
  const deckSlotMouthRef = useRef<HTMLDivElement>(null);
  const insertingTapeRef = useRef<HTMLDivElement>(null);
  const lastWheelAtRef = useRef<number>(0);

  const activeTape = CASSETTE_TAPES[activeIndex];
  const recentPresets = presets.slice(0, 3);

  const stepTape = (delta: number) => {
    setActiveIndex(
      (prev) => (prev + delta + CASSETTE_TAPES.length) % CASSETTE_TAPES.length
    );
  };

  // 1. Anime.js v4 Hero entrance animation
  useEffect(() => {
    const el = heroTextRef.current;
    if (!el) return;
    const chars = el.querySelectorAll(".jt-hero-char");
    const reveals = el.querySelectorAll(".jt-hero-reveal");

    animate(chars, {
      translateY: [72, 0],
      opacity: [0, 1],
      delay: stagger(55, { start: 100 }),
      duration: 950,
      ease: "outExpo",
    });

    animate(reveals, {
      translateY: [24, 0],
      opacity: [0, 1],
      delay: stagger(90, { start: 380 }),
      duration: 800,
      ease: "outExpo",
    });
  }, []);

  // 2. Scroll progress bar + Arrow key flipping through the 3D Cassette Stack
  useEffect(() => {
    const onScroll = () => {
      const totalScrollable = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      setPageScrollProgress(
        Math.max(0, Math.min(1, window.scrollY / totalScrollable))
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % CASSETTE_TAPES.length);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex(
          (prev) => (prev - 1 + CASSETTE_TAPES.length) % CASSETTE_TAPES.length
        );
      }
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // 3. Anime.js v4 spring physics: 3D stacked crate cascade as you flip through tapes
  useEffect(() => {
    const spring = createSpring({ stiffness: 210, damping: 22 });
    const count = CASSETTE_TAPES.length;

    cassetteShellRefs.current.forEach((shellEl, idx) => {
      if (!shellEl) return;
      const rel = (idx - activeIndex + count) % count;
      const translateY =
        rel === 0
          ? 0
          : rel === 1
            ? -36
            : rel === 2
              ? -68
              : rel === 3
                ? -96
                : rel === 4
                  ? -120
                  : -140;
      const translateX = rel * 8;
      const scale = Math.max(0.79, 1 - rel * 0.042);
      const rotate = rel * 0.65;

      shellEl.style.zIndex = String(30 - rel * 4);

      animate(shellEl, {
        translateY,
        translateX,
        scale,
        rotate,
        opacity: 1,
        duration: 540,
        ease: spring,
      });
    });

    const notesEl = linerNotesRef.current;
    if (notesEl) {
      const items = notesEl.querySelectorAll(".jt-note-anim");
      animate(items, {
        translateY: [14, 0],
        opacity: [0, 1],
        delay: stagger(38),
        duration: 480,
        ease: "outExpo",
      });
    }
  }, [activeIndex]);

  // 4. Anime.js v4 Timeline: Echte FLIP-vlucht vanuit het rack-slot -> recht het cassettedeck in!
  useEffect(() => {
    if (!loadingState) return;
    setDeckLocked(false);

    const backdrop = overlayBackdropRef.current;
    const deck = deckBezelRef.current;
    const slotMouth = deckSlotMouthRef.current;
    const tapeEl = insertingTapeRef.current;
    if (!backdrop || !deck || !slotMouth || !tapeEl) return;

    const { origin, tape } = loadingState;
    const slotRect = slotMouth.getBoundingClientRect();
    const tapeRect = tapeEl.getBoundingClientRect();

    // Exacte doelpositie rekening houdend met transform-origin: center + schaling
    const targetScale = Math.min(1, Math.max(0.58, (slotRect.width * 0.9) / origin.width));
    const scaledHeight = tapeRect.height * targetScale;
    const visualTopOffset = (tapeRect.height - scaledHeight) / 2;
    const visualBottomOffset = (tapeRect.height + scaledHeight) / 2;

    const dxToDeckCenter =
      slotRect.left + slotRect.width / 2 - (origin.left + origin.width / 2);
    const dyAboveSlot = slotRect.top - 12 - (origin.top + visualBottomOffset);
    const dyInsideSlot = slotRect.top + 14 - (origin.top + visualTopOffset);

    const tl = createTimeline({
      defaults: { ease: "outExpo" },
    });

    // Backdrop wordt subtiel donkerder zodat je het lege doosje in het rack nog echt ziet!
    tl.add(backdrop, {
      opacity: [0, 1],
      duration: 240,
      ease: "outQuad",
    }).add(
      deck,
      {
        translateY: [120, 0],
        opacity: [0, 1],
        duration: 320,
        ease: createSpring({ stiffness: 210, damping: 20 }),
      },
      0
    );

    if (origin.fromRack) {
      // FASE 1: Trek de echte cassette eerst verder naar links UIT zijn acryl doosje!
      tl.add(
        tapeEl,
        {
          translateX: [0, -72],
          translateY: [0, -10],
          rotate: [-1.1, -3.5],
          scale: [1, 1.03],
          duration: 230,
          ease: "outCubic",
        },
        0
      )
        // FASE 2: Zweef in een vloeiende boog vanuit het rek naar precies boven de deck-gleuf
        .add(
          tapeEl,
          {
            translateX: dxToDeckCenter,
            translateY: dyAboveSlot,
            rotate: 0,
            scale: targetScale,
            duration: 340,
            ease: "inOutCubic",
          },
          210
        )
        // FASE 3: Schuif kaarsrecht naar beneden de metalen deck-gleuf IN (verdwijnt achter de voorplaat!)
        .add(
          tapeEl,
          {
            translateY: dyInsideSlot,
            scale: targetScale * 0.96,
            duration: 280,
            ease: "inCubic",
          },
          550
        );
    } else {
      // Fallback als er vanaf de topbar/hero werd geklikt (rack buiten beeld)
      tl.add(
        tapeEl,
        {
          translateX: [dxToDeckCenter, dxToDeckCenter],
          translateY: [dyAboveSlot - 70, dyAboveSlot],
          scale: [targetScale * 0.94, targetScale],
          opacity: [0, 1],
          duration: 260,
          ease: "outCubic",
        },
        40
      ).add(
        tapeEl,
        {
          translateY: dyInsideSlot,
          scale: targetScale * 0.96,
          duration: 290,
          ease: "inCubic",
        },
        320
      );
    }

    // Fysieke mechanische terugslag op het deck bij vergrendelen
    const lockAt = origin.fromRack ? 790 : 570;
    tl.add(
      deck,
      {
        translateY: [0, 6, 0],
        duration: 190,
        ease: "outQuad",
      },
      lockAt
    );

    const lockTimer = window.setTimeout(() => setDeckLocked(true), lockAt);
    const navTimer = window.setTimeout(() => {
      onNavigate(tape.id);
    }, lockAt + 280);

    return () => {
      window.clearTimeout(lockTimer);
      window.clearTimeout(navTimer);
    };
  }, [loadingState, onNavigate]);

  function launchTape(tool: Exclude<StudioTool, "home">) {
    if (loadingState) return;
    const idx = CASSETTE_TAPES.findIndex((t) => t.id === tool);
    const target = CASSETTE_TAPES[idx];
    if (!target) {
      onNavigate(tool);
      return;
    }

    // Meet de EXACTE schermpositie van het aangeklikte bandje in het rack!
    const shellEl = cassetteShellRefs.current[idx];
    let origin: TapeFlightOrigin = {
      left: Math.max(16, window.innerWidth / 2 - 190),
      top: Math.max(80, window.innerHeight - 360),
      width: Math.min(380, window.innerWidth - 32),
      height: 170,
      fromRack: false,
    };

    if (shellEl) {
      const rect = shellEl.getBoundingClientRect();
      const isVisible =
        rect.width > 100 &&
        rect.bottom > 40 &&
        rect.top < window.innerHeight - 40;
      if (isVisible) {
        origin = {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          fromRack: true,
        };
      }
    }

    setLoadingState({ tape: target, origin });
  }

  function handleHeroMove(e: React.MouseEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const my = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    const ry = ((mx - 50) / 50) * 3.0;
    const rx = ((50 - my) / 50) * 2.5;
    setMouseTilt({ rx, ry, mx, my });
  }

  function handleStackWheel(e: React.WheelEvent<HTMLDivElement>) {
    if (Math.abs(e.deltaY) < 8 && Math.abs(e.deltaX) < 8) return;
    const now = performance.now();
    if (now - lastWheelAtRef.current < 160) return;
    lastWheelAtRef.current = now;
    const dir = e.deltaY + e.deltaX > 0 ? -1 : 1;
    stepTape(dir);
  }

  return (
    <div className="jt-home-shell min-h-screen w-full bg-[#0b0a09] text-[#f5f1ea]">
      {/* Anodized studio sticky topbar */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-[#f5f1ea]/[0.08] bg-[#0b0a09]/85 backdrop-blur-xl">
        <div className="relative mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="flex shrink-0 cursor-pointer items-end whitespace-nowrap transition-opacity hover:opacity-90"
          >
            <BrandLogo className="h-[34px] w-auto shrink-0" frameless />
            <span className="font-display -ml-1.5 mb-[1px] text-[27px] leading-none font-black tracking-[0.04em] text-[#f5f1ea] uppercase">
              <span className="text-[#d92d20]">-</span>Tone
            </span>
          </button>

          <div className="flex items-center gap-1">
            <nav className="hidden items-center gap-1 md:flex">
              {CASSETTE_TAPES.map((tape) => (
                <button
                  key={tape.id}
                  type="button"
                  onClick={() => onNavigate(tape.id)}
                  className="flex h-16 cursor-pointer items-center px-3.5 text-[13px] font-bold whitespace-nowrap text-[#989087] transition-colors duration-150 hover:text-[#f5f1ea]"
                >
                  {tape.title}
                </button>
              ))}
            </nav>
            <ThemeToggle />
          </div>
        </div>

        {/* 2px tube-amber scroll progress hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] origin-left bg-[#d92d20] will-change-transform"
          style={{ transform: `scaleX(${pageScrollProgress})` }}
        />
      </header>

      {/* ================================================================= */}
      {/* UNIFIED OPENING STAGE — RED STRATOCASTER + J-TONE + TAPE RACK     */}
      {/* ================================================================= */}
      <section
        id="tapes"
        ref={heroTrackRef}
        onMouseMove={handleHeroMove}
        onMouseLeave={() => setMouseTilt({ rx: 0, ry: 0, mx: 50, my: 50 })}
        className="relative flex min-h-screen w-full items-center overflow-hidden pt-16 pb-10"
      >
        {/* Volledige Red Stratocaster macro-achtergrond met subtiele muis-parallax */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="relative h-full w-full transition-transform duration-200 ease-out"
            style={{
              transform: `perspective(1600px) rotateX(${mouseTilt.rx.toFixed(
                2
              )}deg) rotateY(${mouseTilt.ry.toFixed(2)}deg) scale(1.08)`,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/red-strat-macro.jpg"
              alt="Candy Apple Red Stratocaster electric guitar"
              className="jt-hero-photo h-full w-full object-cover object-center opacity-80 transition-[filter,opacity] duration-300"
            />
          </div>

          {/* Warme vignetten zodat zowel tekst links als cassettes rechts messcherp blijven */}
          <div className="jt-hero-vignette-v absolute inset-0 bg-gradient-to-t from-[#0b0a09] via-[#0b0a09]/40 to-[#0b0a09]/78" />
          <div className="jt-hero-vignette-h absolute inset-0 bg-gradient-to-r from-[#0b0a09]/92 via-[#0b0a09]/45 to-[#0b0a09]/75" />

          {/* Dynamische ambient gloed achter de cassette-stapel */}
          <div
            className="absolute inset-0 transition-all duration-700"
            style={{
              background: `radial-gradient(620px circle at 72% 50%, ${activeTape.glowRgba}, transparent 65%)`,
            }}
          />

          {/* Subtiele muis-volgende gloed in de kleur van de actieve cassette */}
          <div
            className="absolute inset-0 transition-opacity duration-300"
            style={{
              background: `radial-gradient(190px circle at ${mouseTilt.mx}% ${mouseTilt.my}%, ${activeTape.glowRgba}, transparent 65%)`,
            }}
          />
        </div>

        <div className="relative z-10 mx-auto grid w-full max-w-[1360px] grid-cols-1 items-center gap-12 px-6 py-8 sm:px-12 lg:grid-cols-12 lg:gap-10">
          {/* LINKER KOLOM: Luchtige J-TONE titel + compacte actieve cassette-info */}
          <div ref={heroTextRef} className="flex flex-col justify-center lg:col-span-5">
            <h1 className="jt-hero-title font-display flex flex-wrap overflow-hidden text-[clamp(3.6rem,6.5vw,5.8rem)] leading-[0.88] font-black tracking-[-0.04em] text-[#f5f1ea] uppercase drop-shadow-[0_10px_32px_rgba(0,0,0,0.8)] select-none">
              {"J-TONE".split("").map((char, idx) => (
                <span
                  key={idx}
                  className="jt-hero-char inline-block transition-colors duration-300"
                  style={
                    char === "-"
                      ? {
                          color:
                            activeTape.id === "jam"
                              ? "var(--ink-muted)"
                              : activeTape.spineAccent,
                        }
                      : undefined
                  }
                >
                  {char}
                </span>
              ))}
            </h1>

            {/* Hairline scheiding naar de geselecteerde cassette */}
            <div className="my-5 max-w-sm border-t border-white/[0.12]" />

            <div ref={linerNotesRef}>
              <div
                className="jt-note-anim inline-flex items-center gap-2 font-mono text-[11px] font-bold tracking-[0.2em] uppercase transition-colors duration-300"
                style={{ color: activeTape.spineAccent }}
              >
                <span>{activeTape.code}</span>
                <span className="text-slate-600">·</span>
                <span>{activeTape.length}</span>
                <span className="text-slate-600">·</span>
                <span className="text-slate-400">{activeTape.bias}</span>
              </div>

              <h2 className="jt-note-anim mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">
                {activeTape.title}
              </h2>

              <p className="jt-note-anim mt-2 max-w-sm text-sm leading-relaxed text-slate-300">
                {activeTape.description}
              </p>

              {/* Open CTA + tape-selector teller */}
              <div className="jt-note-anim mt-6 flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => launchTape(activeTape.id)}
                  className="jt-btn-press inline-flex cursor-pointer items-center gap-2.5 rounded-full px-6 py-2.5 text-sm font-extrabold transition-colors duration-300 hover:brightness-110"
                  style={{
                    backgroundColor:
                      activeTape.id === "song-to-amp"
                        ? "#991b1b"
                        : activeTape.id === "tuner"
                          ? "#065f46"
                          : activeTape.id === "chord-recognizer"
                            ? "#075985"
                            : activeTape.id === "fretboard"
                              ? "#92400e"
                              : activeTape.id === "looper"
                                ? "#6b21a8"
                                : "#f4f1ec",
                    color: activeTape.id === "jam" ? "#0c0b0a" : "#ffffff",
                  }}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Load {activeTape.title}</span>
                </button>
                <span className="font-mono text-xs tracking-widest text-slate-400">
                  0{activeIndex + 1} / 0{CASSETTE_TAPES.length}
                </span>
              </div>
            </div>
          </div>

          {/* RECHTER KOLOM: Zwevende, compacte 3D Cassette-Stapel direct over de Stratocaster */}
          <div className="flex flex-col items-center lg:col-span-7 lg:items-end">
            <div className="w-full max-w-[490px]">
              {/* 3D Cassette Stack Stage (geen grote doos eromheen!) */}
              <div
                onWheel={handleStackWheel}
                className="relative mt-28 h-[230px] w-full select-none sm:mt-32 sm:h-[240px]"
              >
                {CASSETTE_TAPES.map((tape, idx) => {
                  const isActive = idx === activeIndex;
                  const Icon = tape.icon;

                  return (
                    <div
                      key={tape.id}
                      ref={(el) => {
                        cassetteShellRefs.current[idx] = el;
                      }}
                      onClick={() => {
                        if (isActive) {
                          launchTape(tape.id);
                        } else {
                          setActiveIndex(idx);
                        }
                      }}
                      className={`jt-cassette-shell absolute inset-x-0 bottom-0 cursor-pointer rounded-xl border border-white/[0.16] bg-[#141720] p-3.5 shadow-[0_22px_55px_rgba(0,0,0,0.8)] will-change-transform sm:p-4 ${
                        loadingState?.tape.id === tape.id &&
                        loadingState.origin.fromRack
                          ? "opacity-0"
                          : ""
                      }`}
                    >
                      {/* 4 kleine cassetteschroefjes */}
                      <span className="absolute top-2 left-2 h-1.5 w-1.5 rounded-full bg-slate-600" />
                      <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-slate-600" />
                      <span className="absolute bottom-2 left-2 h-1.5 w-1.5 rounded-full bg-slate-600" />
                      <span className="absolute right-2 bottom-2 h-1.5 w-1.5 rounded-full bg-slate-600" />

                      {/* Bovenste typografische label-sticker op de cassette */}
                      <div
                        data-sticker={tape.id}
                        className={`jt-tape-sticker relative overflow-hidden rounded-lg px-4 py-3 ${tape.stickerBg}`}
                      >
                        <div
                          className={`absolute right-0 bottom-0 left-0 h-1 ${tape.stripeColor} opacity-80`}
                        />

                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className={tape.stickerText}>
                              <TapeGearArt id={tape.id} size="md" />
                            </span>
                            <div className="min-w-0">
                              <div
                                className={`truncate text-lg font-black tracking-[0.06em] uppercase sm:text-xl ${tape.stickerText}`}
                              >
                                {tape.labelTitle}
                              </div>
                              <div
                                className={`truncate font-mono text-[10px] font-semibold tracking-[0.12em] uppercase ${tape.stickerSubText}`}
                              >
                                {tape.labelSubtitle}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2.5">
                            <span
                              className={`hidden font-mono text-[10px] font-bold sm:inline ${tape.stickerSubText}`}
                            >
                              {tape.length}
                            </span>
                            <Icon className={`h-4 w-4 ${tape.stickerText}`} />
                          </div>
                        </div>
                      </div>

                      {/* Cassette-venster met 2 DRAAIENDE SPOELEN */}
                      <div className="jt-cassette-window mt-3 flex items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#0a0c11] px-4 py-2.5 sm:px-6">
                        <TapeReelSpool spinning={isActive} />

                        <div className="flex flex-1 flex-col items-center">
                          <div className="jt-cassette-ruler flex w-full items-center justify-between border-y border-white/10 py-1 font-mono text-[9px] text-slate-500">
                            <span>100</span>
                            <span>50</span>
                            <span style={{ color: tape.spineAccent }}>
                              PLAY
                            </span>
                            <span>50</span>
                            <span>0</span>
                          </div>
                          <div className="mt-1.5 flex w-full items-center justify-between font-mono text-[10px] text-slate-400">
                            <span>{tape.bias}</span>
                            <span
                              className="inline-flex items-center gap-1 font-bold"
                              style={{ color: tape.spineAccent }}
                            >
                              OPEN <ArrowUpRight className="h-3 w-3" />
                            </span>
                          </div>
                        </div>

                        <TapeReelSpool spinning={isActive} />
                      </div>

                      {/* Onderste trapezium tape-head rand */}
                      <div className="jt-cassette-foot mx-auto mt-2 flex h-3.5 w-3/5 items-center justify-around rounded-t-md border-x border-t border-white/10 bg-[#0d1016]">
                        <span className="jt-cassette-pin h-1.5 w-1.5 rounded-full bg-slate-700" />
                        <span className="jt-cassette-pin h-1 w-8 rounded-full bg-slate-800" />
                        <span className="jt-cassette-pin h-1.5 w-1.5 rounded-full bg-slate-700" />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Compacte 1-lijns blader-balk onder de stapel: ‹  [6 tape-knopjes]  › */}
              <div className="mt-5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => stepTape(-1)}
                  aria-label="Previous cassette"
                  className="jt-stack-arrow jt-btn-press flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/45 text-slate-200 backdrop-blur-md transition hover:border-white/35 hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <div className="jt-stack-pills flex items-center gap-0.5 rounded-full border border-white/12 bg-black/45 p-1 backdrop-blur-md">
                  {CASSETTE_TAPES.map((tape, idx) => {
                    const isSel = idx === activeIndex;
                    const shortLabel =
                      tape.id === "song-to-amp"
                        ? "Tone"
                        : tape.id === "chord-recognizer"
                          ? "Chords"
                          : tape.title;
                    return (
                      <button
                        key={`pill-${tape.id}`}
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        className={`cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-[10px] font-bold tracking-wide transition-all ${
                          isSel
                            ? "text-white shadow-sm"
                            : "text-slate-300 hover:text-white"
                        }`}
                        style={
                          isSel
                            ? {
                                backgroundColor:
                                  tape.id === "song-to-amp"
                                    ? "#991b1b"
                                    : tape.id === "tuner"
                                      ? "#065f46"
                                      : tape.id === "chord-recognizer"
                                        ? "#075985"
                                        : tape.id === "fretboard"
                                          ? "#92400e"
                                          : tape.id === "looper"
                                            ? "#6b21a8"
                                            : "#f4f1ec",
                                color:
                                  tape.id === "jam" ? "#0c0b0a" : "#ffffff",
                              }
                            : undefined
                        }
                      >
                        {shortLabel}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => stepTape(1)}
                  aria-label="Next cassette"
                  className="jt-stack-arrow jt-btn-press flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/45 text-slate-200 backdrop-blur-md transition hover:border-white/35 hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* MINIMAL FOOTER + RECENT CLOUD PRESETS                             */}
      {/* ================================================================= */}
      <footer className="border-t border-white/[0.08] bg-[#050608] px-6 pt-14 pb-28 sm:px-12 lg:pb-16">
        <div className="mx-auto max-w-[1440px]">
          {recentPresets.length > 0 && (
            <div className="mb-12">
              <div className="mb-4 font-mono text-[11px] tracking-[0.22em] text-red-400 uppercase">
                Jump Back Into Your Saved Presets
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {recentPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onOpenPreset(preset)}
                    className="group flex cursor-pointer items-center justify-between border-b border-white/10 py-3.5 text-left transition hover:border-red-500"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="truncate text-sm font-bold text-slate-100 group-hover:text-red-400">
                        {preset.song}
                      </div>
                      <div className="truncate text-xs text-slate-400">
                        {preset.artist} · {preset.amp_model}
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-500 transition group-hover:text-red-400" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div
            className={`flex flex-col items-start justify-between gap-2 font-mono text-[11px] text-slate-500 sm:flex-row sm:items-center ${
              recentPresets.length > 0 ? "border-t border-white/[0.06] pt-6" : ""
            }`}
          >
            <span>© {new Date().getFullYear()} J-Tone · Built by Jarne Dupon</span>
            <a
              href="https://github.com/DuponJarne"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-slate-400 transition hover:text-slate-100"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="h-4 w-4"
              >
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                />
              </svg>
              <span>github.com/DuponJarne</span>
            </a>
          </div>
        </div>
      </footer>

      {/* ================================================================= */}
      {/* CASSETTE DECK INSERT OVERLAY — TREKT DE ECHTE TAPE UIT HET REK!   */}
      {/* ================================================================= */}
      {loadingState && (
        <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
          {/* Subtiele sluier zodat je het lege doosje in het rek nog ziet */}
          <div
            ref={overlayBackdropRef}
            className="jt-deck-overlay-veil absolute inset-0 bg-[#050608]/72 backdrop-blur-[2px]"
          />

          {/* DE VLIEGENDE CASSETTE (start op de EXACTE pixels van de tape in het rek!) */}
          <div
            ref={insertingTapeRef}
            style={{
              left: `${loadingState.origin.left}px`,
              top: `${loadingState.origin.top}px`,
              width: `${loadingState.origin.width}px`,
            }}
            className="jt-cassette-shell fixed z-[55] rounded-xl border border-white/25 bg-[#141720] p-3.5 shadow-[0_28px_80px_rgba(0,0,0,0.95)] will-change-transform sm:p-4"
          >
            <span className="absolute top-2 left-2 h-1.5 w-1.5 rounded-full bg-slate-600" />
            <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-slate-600" />
            <span className="absolute bottom-2 left-2 h-1.5 w-1.5 rounded-full bg-slate-600" />
            <span className="absolute right-2 bottom-2 h-1.5 w-1.5 rounded-full bg-slate-600" />

            {/* Exact dezelfde typografische sticker als in het rek */}
            <div
              data-sticker={loadingState.tape.id}
              className={`jt-tape-sticker relative overflow-hidden rounded-lg px-4 py-3 ${loadingState.tape.stickerBg}`}
            >
              <div
                className={`absolute right-0 bottom-0 left-0 h-1 ${loadingState.tape.stripeColor} opacity-80`}
              />
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={loadingState.tape.stickerText}>
                    <TapeGearArt id={loadingState.tape.id} size="md" />
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`truncate text-lg font-black tracking-[0.06em] uppercase sm:text-xl ${loadingState.tape.stickerText}`}
                    >
                      {loadingState.tape.labelTitle}
                    </div>
                    <div
                      className={`truncate font-mono text-[10px] font-semibold tracking-[0.12em] uppercase ${loadingState.tape.stickerSubText}`}
                    >
                      {loadingState.tape.labelSubtitle}
                    </div>
                  </div>
                </div>
                <span
                  className={`font-mono text-[10px] font-bold ${loadingState.tape.stickerSubText}`}
                >
                  {loadingState.tape.length}
                </span>
              </div>
            </div>

            {/* Spoelvenster met draaiende spoelen */}
            <div className="jt-cassette-window mt-3 flex items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#0a0c11] px-5 py-2.5">
              <TapeReelSpool spinning={true} />
              <div className="flex flex-1 flex-col items-center">
                <div className="jt-cassette-ruler flex w-full items-center justify-between border-y border-white/10 py-1 font-mono text-[9px] text-slate-500">
                  <span>100</span>
                  <span className="text-red-400">LOAD</span>
                  <span>0</span>
                </div>
                <span className="mt-1 font-mono text-[9px] text-slate-400">
                  {loadingState.tape.bias}
                </span>
              </div>
              <TapeReelSpool spinning={true} />
            </div>
          </div>

          {/* HET CASSETTEDECK ONDERAAN (z-[60] voorplaat zodat de tape er FYSIEK achter/in verdwijnt!) */}
          <div className="fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center px-4">
            <div
              ref={deckBezelRef}
              className="w-full max-w-[460px] will-change-transform"
            >
              {/* Bovenrand + gloeiende invoer-gleuf */}
              <div className="jt-deck-bezel rounded-t-2xl border-x border-t border-white/15 bg-gradient-to-b from-[#1e2433] via-[#131721] to-[#0a0c11] px-5 pt-4 pb-6 shadow-[0_-18px_70px_rgba(0,0,0,0.95)]">
                <div
                  ref={deckSlotMouthRef}
                  className="jt-deck-slot-mouth relative mx-auto h-4 w-[88%] rounded-full border border-white/15 bg-black shadow-[inset_0_5px_12px_rgba(0,0,0,1)]"
                >
                  <div
                    className={`absolute inset-x-4 top-0 h-[2px] rounded-full transition-colors duration-300 ${
                      deckLocked
                        ? "bg-emerald-500 shadow-[0_0_10px_#10b981]"
                        : "bg-red-500/90 shadow-[0_0_10px_#ef4444]"
                    }`}
                  />
                </div>

                {/* Massieve metalen voorplaat die de inschuivende tape volledig afdekt */}
                <div className="mt-4 flex items-center justify-between px-2 font-mono text-[11px] uppercase">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full transition-colors ${
                        deckLocked
                          ? "bg-emerald-500"
                          : "animate-pulse bg-red-500"
                      }`}
                    />
                    <span
                      className={
                        deckLocked ? "font-bold text-emerald-400" : "font-semibold text-red-400"
                      }
                    >
                      {deckLocked ? "PLAY · LOADED" : "INSERTING INTO DECK..."}
                    </span>
                  </div>
                  <span className="text-slate-400">
                    J-TONE DECK · {loadingState.tape.code}
                  </span>
                </div>
              </div>

              {/* Extra onder-masker tot helemaal aan de schermrand zodat de tape onderin nooit uitsteekt */}
              <div className="jt-deck-skirt h-24 w-full bg-[#07090d]" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
