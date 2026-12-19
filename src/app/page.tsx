"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  AudioWaveform,
  Bookmark,
  Disc3,
  Grid3X3,
  Loader2,
  Music,
  Repeat2,
  SlidersHorizontal,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { CheatSheet } from "@/components/CheatSheet";
import { ChordRecognizer } from "@/components/ChordRecognizer";
import { FourTrackLooper } from "@/components/FourTrackLooper";
import { FretboardExplorer } from "@/components/FretboardExplorer";
import { InteractiveHome, StudioTool } from "@/components/InteractiveHome";
import { JamProgressions } from "@/components/JamProgressions";
import { LockScreen } from "@/components/LockScreen";
import { SavedPresets } from "@/components/SavedPresets";
import { SongAutocomplete } from "@/components/SongAutocomplete";
import { StudioDeckHeader } from "@/components/StudioDeckHeader";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  SlotRect,
  TapeSwapTransition,
} from "@/components/TapeSwapTransition";
import { deletePreset, loadPresets, savePreset } from "@/lib/storage";
import {
  AmpKnobs,
  PICKUP_AUTO,
  PICKUP_OPTIONS,
  SavedPreset,
  ToneSettings,
} from "@/types/tone";

type ActiveTool = StudioTool;

const TOOL_TO_PATH: Record<ActiveTool, string> = {
  home: "/",
  "song-to-amp": "/tone-match",
  tuner: "/tuner",
  "chord-recognizer": "/chords",
  fretboard: "/fretboard",
  jam: "/backing",
  looper: "/looper",
};

function pathToTool(pathname: string): ActiveTool {
  const clean = pathname.replace(/\/+$/, "") || "/";
  switch (clean) {
    case "/tone-match":
    case "/song-to-amp":
      return "song-to-amp";
    case "/tuner":
      return "tuner";
    case "/chords":
      return "chord-recognizer";
    case "/fretboard":
      return "fretboard";
    case "/backing":
    case "/jam":
      return "jam";
    case "/looper":
      return "looper";
    default:
      return "home";
  }
}

export default function HomePage() {
  const [authState, setAuthState] = useState<"checking" | "locked" | "unlocked">(
    "checking"
  );
  const [activeTool, setActiveTool] = useState<ActiveTool>("home");
  const [swapState, setSwapState] = useState<{
    fromTool: Exclude<ActiveTool, "home">;
    toTool: Exclude<ActiveTool, "home">;
    fromNavRect: SlotRect | null;
    toNavRect: SlotRect | null;
    nonce: number;
  } | null>(null);
  const navBtnRefs = useRef<
    Partial<Record<Exclude<ActiveTool, "home">, HTMLButtonElement | null>>
  >({});
  const cheatSheetRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<"generator" | "presets">("generator");

  const scrollToCheatSheet = useCallback(() => {
    if (typeof window === "undefined") return;
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        cheatSheetRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 60);
    });
  }, []);
  const [fretboardPreset, setFretboardPreset] = useState<{
    root: number;
    scaleId: string;
    nonce: number;
  }>({ root: 9, scaleId: "minor-pentatonic", nonce: 0 });

  // Formulier-velden
  const [artist, setArtist] = useState("");
  const [song, setSong] = useState("");
  const [pickupChoice, setPickupChoice] = useState<string>(PICKUP_AUTO);
  const [isHss, setIsHss] = useState(false);
  const [extraInstructions, setExtraInstructions] = useState("");

  // Status & resultaat
  const [isLoading, setIsLoading] = useState(false);
  const [isRefining, setIsRefining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [currentTone, setCurrentTone] = useState<ToneSettings | null>(null);
  const [knobs, setKnobs] = useState<AmpKnobs>({
    gain: 5,
    volume: 6,
    treble: 5.5,
    middle: 5.5,
    bass: 5.5,
  });
  const [notes, setNotes] = useState("");
  const [presets, setPresets] = useState<SavedPreset[]>([]);
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");

  function fetchUserPresets() {
    fetch("/api/presets")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.storage === "supabase" && Array.isArray(data.presets)) {
          setStorageMode("supabase");
          setPresets(data.presets);
        } else {
          setStorageMode("local");
          setPresets(loadPresets());
        }
      })
      .catch(() => {
        setStorageMode("local");
        setPresets(loadPresets());
      });
  }

  // Sync initial URL pathname on mount & handle browser Back/Forward buttons
  useEffect(() => {
    if (typeof window === "undefined") return;
    const initial = pathToTool(window.location.pathname);
    if (initial !== "home") {
      setActiveTool(initial);
    }

    const onPopState = () => {
      setSwapState(null);
      setActiveTool(pathToTool(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    fetch("/api/auth")
      .then((res) => res.json())
      .then((data) => {
        if (data?.authenticated) {
          setAuthState("unlocked");
          fetchUserPresets();
        } else {
          setAuthState("locked");
        }
      })
      .catch(() => {
        setAuthState("unlocked");
        fetchUserPresets();
      });
  }, []);

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!artist.trim() || !song.trim()) {
      setError("Please enter both an artist and a song.");
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch("/api/tone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          artist: artist.trim(),
          song: song.trim(),
          pickupChoice,
          isHss,
          feedback: extraInstructions.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not generate settings.");
      }

      const tone = data as ToneSettings;
      setCurrentTone(tone);
      setKnobs({ ...tone.knobs });
      setNotes("");
      scrollToCheatSheet();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setIsLoading(false);
    }
  }

  function handleKnobChange(key: keyof AmpKnobs, value: number) {
    setKnobs((prev) => ({ ...prev, [key]: value }));
  }

  async function handleRefineWithAi(feedback: string) {
    if (!currentTone) return;
    setError(null);
    setIsRefining(true);
    try {
      const res = await fetch("/api/tone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          artist: currentTone.artist,
          song: currentTone.song,
          pickupChoice,
          isHss,
          feedback,
          previousSettings: { ...currentTone, knobs },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not refine settings.");
      }

      const refined = data as ToneSettings;
      setCurrentTone(refined);
      setKnobs({ ...refined.knobs });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refine settings.");
    } finally {
      setIsRefining(false);
    }
  }

  async function handleSaveCurrent() {
    if (!currentTone) return;
    const toneWithKnobs: ToneSettings = { ...currentTone, knobs };

    if (storageMode === "supabase") {
      try {
        if (matchingPreset) {
          await fetch(`/api/presets?id=${encodeURIComponent(matchingPreset.id)}`, {
            method: "DELETE",
          });
        }
        const res = await fetch("/api/presets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tone: toneWithKnobs, notes }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Save failed.");
        if (data.preset) {
          setPresets((prev) => [
            data.preset as SavedPreset,
            ...prev.filter((p) => p.id !== matchingPreset?.id),
          ]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save preset.");
      }
      return;
    }

    const updated = savePreset(toneWithKnobs, notes);
    setPresets(updated);
  }

  const matchingPreset = currentTone
    ? presets.find(
        (p) =>
          p.artist.toLowerCase() === currentTone.artist.toLowerCase() &&
          p.song.toLowerCase() === currentTone.song.toLowerCase()
      )
    : undefined;

  async function handleToggleFavorite() {
    if (!currentTone) return;
    if (matchingPreset) {
      await handleDeletePreset(matchingPreset.id);
    } else {
      await handleSaveCurrent();
    }
  }

  function handleLoadPreset(preset: SavedPreset) {
    setCurrentTone(preset);
    setKnobs({
      gain: preset.knobs.gain ?? 5.0,
      volume: preset.knobs.volume ?? 6.0,
      treble: preset.knobs.treble ?? 5.5,
      middle: preset.knobs.middle ?? 5.5,
      bass: preset.knobs.bass ?? 5.5,
    });
    setNotes(preset.notes || "");
    setArtist(preset.artist);
    setSong(preset.song);
    setIsHss(preset.is_hss);
    setActiveTool("song-to-amp");
    setActiveTab("generator");
    if (typeof window !== "undefined" && window.location.pathname !== "/tone-match") {
      window.history.pushState({ tool: "song-to-amp" }, "", "/tone-match");
    }
    scrollToCheatSheet();
  }

  async function handleDeletePreset(id: string) {
    if (storageMode === "supabase") {
      try {
        const res = await fetch(`/api/presets?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        if (!res.ok) throw new Error("Delete failed.");
        setPresets((prev) => prev.filter((p) => p.id !== id));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not delete preset.");
      }
      return;
    }

    setPresets(deletePreset(id));
  }

  const navItems: Array<{
    id: Exclude<ActiveTool, "home">;
    label: string;
    mobileLabel: string;
    icon: typeof SlidersHorizontal;
  }> = [
    {
      id: "song-to-amp",
      label: "Tone Match",
      mobileLabel: "Tone",
      icon: SlidersHorizontal,
    },
    {
      id: "tuner",
      label: "Tuner",
      mobileLabel: "Tuner",
      icon: AudioWaveform,
    },
    {
      id: "chord-recognizer",
      label: "Chord Finder",
      mobileLabel: "Chords",
      icon: Music,
    },
    {
      id: "fretboard",
      label: "Fretboard",
      mobileLabel: "Fretboard",
      icon: Grid3X3,
    },
    {
      id: "jam",
      label: "Backing",
      mobileLabel: "Backing",
      icon: Disc3,
    },
    {
      id: "looper",
      label: "Looper",
      mobileLabel: "Looper",
      icon: Repeat2,
    },
  ];

  const measureNavRect = (
    tool: Exclude<ActiveTool, "home">
  ): SlotRect | null => {
    const el = navBtnRefs.current[tool];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  };

  const selectTool = useCallback(
    (tool: ActiveTool) => {
      if (tool === activeTool) return;

      if (typeof window !== "undefined") {
        const nextPath = TOOL_TO_PATH[tool];
        if (window.location.pathname !== nextPath) {
          window.history.pushState({ tool }, "", nextPath);
        }
      }

      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // Switch page IMMEDIATELY (zero freeze!), while sliding new full-width cassette into the deck
      if (activeTool !== "home" && tool !== "home" && !reducedMotion) {
        const fromRect = measureNavRect(activeTool);
        const toRect = measureNavRect(tool);
        setSwapState({
          fromTool: activeTool,
          toTool: tool,
          fromNavRect: fromRect,
          toNavRect: toRect,
          nonce: Date.now(),
        });
        setActiveTool(tool);
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
        }
        return;
      }

      setSwapState(null);
      setActiveTool(tool);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      }
    },
    [activeTool]
  );

  const handleSwapComplete = useCallback(() => {
    setSwapState(null);
  }, []);

  // Keyboard shortcuts 1–5 to jump straight between studio cassettes
  useEffect(() => {
    if (authState !== "unlocked") return;
    const toolByKey: Record<string, Exclude<ActiveTool, "home">> = {
      "1": "song-to-amp",
      "2": "tuner",
      "3": "chord-recognizer",
      "4": "fretboard",
      "5": "jam",
      "6": "looper",
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = toolByKey[e.key];
      if (!target) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      selectTool(target);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [authState, selectTool]);

  if (authState === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-red-500" />
      </div>
    );
  }

  if (authState === "locked") {
    return (
      <LockScreen
        onUnlocked={() => {
          setAuthState("unlocked");
          fetchUserPresets();
        }}
      />
    );
  }

  // Full-bleed Home stage (geen zijbalk of container-box op Home!)
  if (activeTool === "home") {
    return (
      <>
        <InteractiveHome
          presets={presets}
          onNavigate={(tool) => selectTool(tool)}
          onOpenPreset={handleLoadPreset}
        />

        {/* Mobiele Bottom Tab Bar (iPhone 13) */}
        <nav
          aria-label="Main navigation"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800/90 bg-[#0d1016]/95 backdrop-blur-lg md:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="grid grid-cols-6">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={`home-mobile-${item.id}`}
                  type="button"
                  onClick={() => selectTool(item.id)}
                  className="relative flex cursor-pointer flex-col items-center justify-center gap-1 py-2.5 text-slate-400 transition active:text-red-400"
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-[10px] font-semibold tracking-tight">
                    {item.mobileLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </>
    );
  }

  return (
    <div
      data-tape={activeTool}
      className="jt-studio-chassis min-h-screen w-full text-[#f5f1ea]"
    >
      {swapState && (
        <TapeSwapTransition
          key={swapState.nonce}
          fromTool={swapState.fromTool}
          toTool={swapState.toTool}
          fromNavRect={swapState.fromNavRect}
          toNavRect={swapState.toNavRect}
          onComplete={handleSwapComplete}
        />
      )}

      {/* Anodized studio console navbar */}
      <header className="sticky top-0 z-40 border-b border-[#f5f1ea]/[0.08] bg-[#0b0a09]/88 backdrop-blur-xl">
        <div className="relative mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-8">
          <button
            type="button"
            onClick={() => selectTool("home")}
            className="flex shrink-0 cursor-pointer items-end whitespace-nowrap transition-opacity hover:opacity-90"
          >
            <BrandLogo className="h-[34px] w-auto shrink-0" frameless />
            <span className="font-display -ml-1.5 mb-[1px] text-[27px] leading-none font-black tracking-[0.04em] text-[#f5f1ea] uppercase">
              <span className="text-[#d92d20]">-</span>Tone
            </span>
          </button>

          <div className="flex items-center gap-1">
            <nav className="hidden items-center gap-1 md:flex">
              {navItems.map((item) => {
                const isActive = activeTool === item.id;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      navBtnRefs.current[item.id] = el;
                    }}
                    type="button"
                    onClick={() => selectTool(item.id)}
                    className={`relative flex h-16 cursor-pointer items-center px-3.5 text-[13px] font-bold whitespace-nowrap transition-colors duration-150 focus:outline-none ${
                      isActive
                        ? "text-[#f5f1ea]"
                        : "text-[#989087] hover:text-[#f5f1ea]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {isActive && (
                      <span
                        className="absolute inset-x-0 bottom-0 h-[2px]"
                        style={{ backgroundColor: "var(--accent-bright)" }}
                      />
                    )}
                  </button>
                );
              })}
            </nav>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main studio workspace */}
      <main className="px-4 pt-5 pb-28 sm:px-8 sm:pt-6 md:pb-14">
        <div className="mx-auto max-w-5xl">
          {activeTool === "song-to-amp" ? (
            <>
              <StudioDeckHeader
                tool="song-to-amp"
                title="Tone Match"
                subtitle="Fender Mustang LT25 settings dialed for your Squier Stratocaster"
                onEject={() => selectTool("home")}
                isSwapping={Boolean(swapState)}
                rightSlot={
                  <div className="jt-well inline-flex self-start rounded-lg p-1 sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setActiveTab("generator")}
                      className={`jt-btn-press inline-flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                        activeTab === "generator"
                          ? "bg-[#1d1a16] text-[#f5f1ea] shadow-sm ring-1 ring-[#f5f1ea]/10"
                          : "text-[#9e968c] hover:text-[#f5f1ea]"
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[#ef4444]" />
                      <span>Tone Generator</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab("presets")}
                      className={`jt-btn-press inline-flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                        activeTab === "presets"
                          ? "bg-[#1d1a16] text-[#f5f1ea] shadow-sm ring-1 ring-[#f5f1ea]/10"
                          : "text-[#9e968c] hover:text-[#f5f1ea]"
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5 text-[#ef4444]" />
                      <span>Saved Presets</span>
                      <span className="font-mono text-[11px] text-[#9e968c] tabular-nums">
                        {presets.length}
                      </span>
                    </button>
                  </div>
                }
              />

              {activeTab === "generator" ? (
                <div className="space-y-10">
                  {/* Open studio input console — no outer box */}
                  <form onSubmit={handleGenerate} className="space-y-5">
                    <SongAutocomplete
                      onSelect={(pickedArtist, pickedSong) => {
                        setArtist(pickedArtist);
                        setSong(pickedSong);
                      }}
                    />

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="artist-input"
                          className="mb-1.5 block font-mono text-[11px] font-medium tracking-[0.12em] text-[#9e968c] uppercase"
                        >
                          Artist
                        </label>
                        <input
                          id="artist-input"
                          type="text"
                          value={artist}
                          onChange={(e) => setArtist(e.target.value)}
                          placeholder="e.g. Dire Straits, John Mayer, Metallica..."
                          className="jt-input w-full rounded-lg px-3.5 py-2.5 text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="song-input"
                          className="mb-1.5 block font-mono text-[11px] font-medium tracking-[0.12em] text-[#9e968c] uppercase"
                        >
                          Song
                        </label>
                        <input
                          id="song-input"
                          type="text"
                          value={song}
                          onChange={(e) => setSong(e.target.value)}
                          placeholder="e.g. Sultans of Swing, Under the Bridge..."
                          className="jt-input w-full rounded-lg px-3.5 py-2.5 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="pickup-select"
                          className="mb-1.5 block font-mono text-[11px] font-medium tracking-[0.12em] text-[#9e968c] uppercase"
                        >
                          Pickup Position (5-Way Switch)
                        </label>
                        <select
                          id="pickup-select"
                          value={pickupChoice}
                          onChange={(e) => setPickupChoice(e.target.value)}
                          className="jt-input w-full rounded-lg px-3.5 py-2.5 text-sm"
                        >
                          {PICKUP_OPTIONS.map((option) => (
                            <option key={option} value={option} className="bg-[#12100e]">
                              {option}
                            </option>
                          ))}
                        </select>
                      </div>

                      <label className="jt-well flex h-[42px] cursor-pointer items-center gap-2.5 rounded-lg px-3.5 text-xs font-medium text-[#c9c2b8] transition-colors duration-150 hover:border-[#f5f1ea]/20 hover:text-[#f5f1ea]">
                        <input
                          type="checkbox"
                          checked={isHss}
                          onChange={(e) => setIsHss(e.target.checked)}
                          className="h-4 w-4 rounded accent-[#d92d20]"
                        />
                        <span>Bridge Humbucker (HSS)</span>
                      </label>
                    </div>

                    <div>
                      <label
                        htmlFor="extra-instructions-input"
                        className="mb-1.5 block font-mono text-[11px] font-medium tracking-[0.12em] text-[#9e968c] uppercase"
                      >
                        Extra Instructions (Optional)
                      </label>
                      <input
                        id="extra-instructions-input"
                        type="text"
                        value={extraInstructions}
                        onChange={(e) => setExtraInstructions(e.target.value)}
                        placeholder="e.g. Solo tone only, live version, warmer for low bedroom volume..."
                        className="jt-input w-full rounded-lg px-3.5 py-2.5 text-sm"
                      />
                    </div>

                    {error && (
                      <p className="text-sm font-medium text-[#f87171]">{error}</p>
                    )}

                    <div className="pt-1">
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="jt-btn-primary jt-btn-press inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md px-6 py-2.5 text-sm font-semibold tracking-tight disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                      >
                        {isLoading ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Dialing LT25...</span>
                          </>
                        ) : (
                          <span>Dial LT25 Settings</span>
                        )}
                      </button>
                    </div>
                  </form>

                  {/* Amp Cheat Sheet */}
                  {currentTone && (
                    <div ref={cheatSheetRef} className="scroll-mt-24">
                      <CheatSheet
                        tone={currentTone}
                        knobs={knobs}
                        notes={notes}
                        isFavorited={Boolean(matchingPreset)}
                        isRefining={isRefining}
                        onKnobChange={handleKnobChange}
                        onNotesChange={setNotes}
                        onSave={handleSaveCurrent}
                        onToggleFavorite={handleToggleFavorite}
                        onRefineWithAi={handleRefineWithAi}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <SavedPresets
                  presets={presets}
                  onLoad={handleLoadPreset}
                  onDelete={handleDeletePreset}
                />
              )}
            </>
          ) : activeTool === "tuner" ? (
            <>
              <StudioDeckHeader
                tool="tuner"
                title="Tuner"
                subtitle="Real-time pitch detection in Hz, cents meter, and reference strings"
                onEject={() => selectTool("home")}
                isSwapping={Boolean(swapState)}
              />

              <ChordRecognizer key="tuner" mode="tuner" />
            </>
          ) : activeTool === "chord-recognizer" ? (
            <>
              <StudioDeckHeader
                tool="chord-recognizer"
                title="Chord Finder"
                subtitle="Live chord detection and 12-note chroma spectrum via microphone or audio interface"
                onEject={() => selectTool("home")}
                isSwapping={Boolean(swapState)}
              />

              <ChordRecognizer key="chords" mode="chords" />
            </>
          ) : activeTool === "fretboard" ? (
            <>
              <StudioDeckHeader
                tool="fretboard"
                title="Fretboard"
                subtitle="Every scale and chord across the neck with alternate tunings, intervals, and plucked audio"
                onEject={() => selectTool("home")}
                isSwapping={Boolean(swapState)}
              />

              <FretboardExplorer
                key={`fb-${fretboardPreset.nonce}`}
                initialRoot={fretboardPreset.root}
                initialScaleId={fretboardPreset.scaleId}
              />
            </>
          ) : activeTool === "jam" ? (
            <>
              <StudioDeckHeader
                tool="jam"
                title="Backing"
                subtitle="Studio-sampled backing band with live chord switches and matching solo scales"
                onEject={() => selectTool("home")}
                isSwapping={Boolean(swapState)}
              />

              <JamProgressions
                onOpenScaleOnFretboard={(root, scaleId) => {
                  setFretboardPreset((prev) => ({
                    root,
                    scaleId,
                    nonce: prev.nonce + 1,
                  }));
                  selectTool("fretboard");
                }}
              />
            </>
          ) : (
            <>
              <StudioDeckHeader
                tool="looper"
                title="Looper"
                subtitle="4-track live tape looper & Riff Vault — record via LT25 USB or mic, overdub in sync, and archive your riffs"
                onEject={() => selectTool("home")}
                isSwapping={Boolean(swapState)}
              />

              <FourTrackLooper />
            </>
          )}

          <footer className="mt-12 border-t border-[#f5f1ea]/[0.07] pt-6 text-center font-mono text-[11px] text-[#6f685f]">
            © {new Date().getFullYear()} J-Tone · Built by Jarne Dupon
          </footer>
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Main navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#f5f1ea]/[0.08] bg-[#0b0a09]/95 backdrop-blur-lg md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-6">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTool === item.id;
            return (
              <button
                key={`mobile-${item.id}`}
                type="button"
                onClick={() => selectTool(item.id)}
                className={`relative flex cursor-pointer flex-col items-center justify-center gap-1 py-2.5 transition-colors ${
                  isActive ? "" : "text-[#9e968c] active:text-[#f5f1ea]"
                }`}
                style={isActive ? { color: "var(--accent-bright)" } : undefined}
              >
                {isActive && (
                  <span
                    className="absolute top-0 right-3 left-3 h-0.5 rounded-full"
                    style={{ backgroundColor: "var(--accent-bright)" }}
                  />
                )}
                <Icon className="h-5 w-5" />
                <span className="text-[10px] font-semibold tracking-tight">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
