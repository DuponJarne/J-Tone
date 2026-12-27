"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  AudioWaveform,
  Bookmark,
  CircleDot,
  Ear,
  Disc3,
  Grid3X3,
  Loader2,
  Music,
  Repeat2,
  SlidersHorizontal,
} from "lucide-react";
import { BrandLogo, DiscO } from "@/components/BrandLogo";
import { CheatSheet } from "@/components/CheatSheet";
import { ChordRecognizer } from "@/components/ChordRecognizer";
import { FourTrackLooper } from "@/components/FourTrackLooper";
import { EarTrainer } from "@/components/EarTrainer";
import { startSync } from "@/lib/cloudSync";
import { FifthsWheel } from "@/components/FifthsWheel";
import { FretboardExplorer } from "@/components/FretboardExplorer";
import { InteractiveHome, StudioTool } from "@/components/InteractiveHome";
import { JamProgressions } from "@/components/JamProgressions";
import { LockScreen } from "@/components/LockScreen";
import { SavedPresets } from "@/components/SavedPresets";
import { ALBUMS } from "@/components/cd/albums";
import { BurnJob, Burner } from "@/components/cd/Burner";
import { Backdrop } from "@/components/cd/Backdrop";
import { CdHeader } from "@/components/cd/CdHeader";
import { pressDisc } from "@/components/cd/Disc2D";
import { PresetRow } from "@/components/cd/PresetRow";
import { DiscLanding } from "@/components/cd/DiscLanding";
import type { Roll } from "@/components/cd/rollOut";
import { prepareStage } from "@/components/cd/stagePool";
import { drawPick } from "@/components/cd/pen";
import { Scribble, WAITING } from "@/components/cd/Scribble";
import { Departure, leavePage } from "@/components/cd/leavePage";
import { DiscRoll } from "@/components/cd/DiscRoll";
import { ThemeToggle } from "@/components/ThemeToggle";
import { deletePreset, loadPresets, savePreset } from "@/lib/storage";
import {
  AmpKnobs,
  PICKUP_AUTO,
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
  fifths: "/circle-of-fifths",
  ear: "/ear-training",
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
    case "/circle-of-fifths":
      return "fifths";
    case "/ear-training":
      return "ear";
    default:
      return "home";
  }
}

export default function HomePage() {
  const [authState, setAuthState] = useState<"checking" | "locked" | "unlocked">(
    "checking"
  );
  const [activeTool, setActiveTool] = useState<ActiveTool>("home");
  // De CD die je op dit moment naar de volgende pagina brengt
  // Vanuit een preset of toonsoort naar Backing: die staat dan klaar
  const [jamKey, setJamKey] = useState<{ root: number; mode: "major" | "minor" } | null>(null);
  const [jamSong, setJamSong] = useState<{ artist: string; song: string } | null>(null);
  const [pass, setPass] = useState<{
    tool: Exclude<ActiveTool, "home">;
    /** Vanwaar je komt; vanaf de home rolt haar CD (`roll`) naar zijn plek. */
    from: ActiveTool;
    roll?: Roll;
    nonce: number;
  } | null>(null);
  const openCd = useRef<((tool: ActiveTool) => void) | null>(null);
  // De pagina die je net verliet voor de home
  const [arrival, setArrival] = useState<Departure | null>(null);
  const activeRef = useRef(activeTool);
  useEffect(() => {
    activeRef.current = activeTool;
  }, [activeTool]);
  const pageRef = useRef<HTMLDivElement>(null);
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
    startSync();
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
      const tool = pathToTool(window.location.pathname);
      const from = activeRef.current;
      setArrival(tool === "home" && from !== "home" ? leavePage(from) : null);
      setPass(null);
      setActiveTool(tool);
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
          pickupChoice: PICKUP_AUTO,
          isHss: false,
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
          pickupChoice: PICKUP_AUTO,
          isHss: false,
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

  const [burnJob, setBurnJob] = useState<BurnJob | null>(null);

  function handleSaveCurrent() {
    if (!currentTone) return Promise.resolve(false);
    const saved = storeCurrent(currentTone);
    setBurnJob({
      artist: currentTone.artist,
      song: currentTone.song,
      again: Boolean(matchingPreset),
      saved,
      nonce: Date.now(),
    });
    return saved;
  }

  async function storeCurrent(currentTone: ToneSettings): Promise<boolean> {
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
        return false;
      }
      return true;
    }

    try {
      setPresets(savePreset(toneWithKnobs, notes));
      return true;
    } catch {
      setError("Could not save preset.");
      return false;
    }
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

  const openScale = (root: number, scaleId: string) => {
    setFretboardPreset((prev) => ({ root, scaleId, nonce: prev.nonce + 1 }));
    selectTool("fretboard");
  };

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
      mobileLabel: "Frets",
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
    {
      id: "fifths",
      label: "Fifths",
      mobileLabel: "Fifths",
      icon: CircleDot,
    },
    {
      id: "ear",
      label: "Ear",
      mobileLabel: "Ear",
      icon: Ear,
    },
  ];

  const selectTool = useCallback(
    (tool: ActiveTool, how: { roll?: Roll; instant?: boolean } = {}) => {
      if (tool === activeTool && !pass) return;
      const nextPath = TOOL_TO_PATH[tool];
      if (window.location.pathname !== nextPath) {
        window.history.pushState({ tool }, "", nextPath);
      }

      setArrival(tool === "home" && activeTool !== "home" ? leavePage(activeTool) : null);
      const next = { from: activeTool, roll: how.roll, nonce: Date.now() };
      if (activeTool !== "home" && tool !== "home" && tool !== activeTool && !how.instant) {
        // De pagina wisselt pas als de CD de oude het beeld uit heeft gerold
        setPass({ tool, ...next });
        return;
      }
      setPass(tool !== "home" && how.roll ? { tool, ...next } : null);
      setActiveTool(tool);
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    },
    [activeTool, pass]
  );

  // Alle discs alvast bedrukken, zodat een wissel nooit met een lege CD begint
  useEffect(() => {
    if (authState !== "unlocked" || activeTool === "home") return;
    const id = window.setTimeout(() => ALBUMS.forEach((a) => void pressDisc(a.id)), 400);
    // En het 3D-podium, zodat de weg terug naar de home niet hoeft te wachten
    const later = window.setTimeout(prepareStage, 1500);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(later);
    };
  }, [authState, activeTool]);

  // Keyboard shortcuts 1–8 to jump straight between tools
  useEffect(() => {
    if (authState !== "unlocked") return;
    const toolByKey: Record<string, Exclude<ActiveTool, "home">> = {
      "1": "song-to-amp",
      "2": "tuner",
      "3": "chord-recognizer",
      "4": "fretboard",
      "5": "jam",
      "6": "looper",
      "7": "fifths",
      "8": "ear",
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
      selectTool(target, { instant: true });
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
        <InteractiveHome arrival={arrival} opener={openCd} onNavigate={(tool, roll) => selectTool(tool, { roll })} />

        {/* Mobiele Bottom Tab Bar (iPhone 13) */}
        <nav
          aria-label="Main navigation"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800/90 bg-ground backdrop-blur-lg md:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="grid grid-cols-8">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={`home-mobile-${item.id}`}
                  type="button"
                  onClick={() => openCd.current?.(item.id)}
                  className="relative flex cursor-pointer flex-col items-center justify-center gap-1 py-2.5 text-slate-400 transition active:text-red-400"
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-[11px] font-semibold tracking-tight">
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
      className="jt-studio-chassis min-h-screen w-full text-ink"
    >
      {pass &&
        (pass.from === "home" ? pass.roll && (
          <DiscLanding
            key={pass.nonce}
            roll={pass.roll}
            onDone={() => setPass(null)}
          />
        ) : (
          <DiscRoll
            key={pass.nonce}
            from={pass.from}
            to={pass.tool}
            page={pageRef}
            onSwap={() => {
              setActiveTool(pass.tool);
              window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
            }}
            onDone={() => setPass(null)}
          />
        ))}

      {burnJob && (
        <Burner key={burnJob.nonce} job={burnJob} onDone={() => setBurnJob(null)} />
      )}

      <div className="jt-nav sticky top-0 z-40 bg-ground">
        <div className="relative flex h-[72px] items-center justify-between px-[clamp(1.1rem,2.6vw,2.5rem)]">
          <button
            type="button"
            onClick={() => selectTool("home")}
            aria-label="J-Tone, back to all CDs"
            className="cd-brand cursor-pointer"
          >
            <span className="cd-brand-j">
              <BrandLogo className="h-[34px] w-auto" frameless />
            </span>
            <span className="cd-hyphen">-</span>
            <span>
              T<DiscO />
              ne
            </span>
          </button>
          <nav aria-label="Tools" className="cd-nav">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                data-tape={item.id}
                onClick={() => selectTool(item.id)}
                aria-current={(pass?.tool ?? activeTool) === item.id ? "page" : undefined}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <ThemeToggle />
        </div>
      </div>

      <Backdrop album={activeTool} />
      <div
        ref={pageRef}
        className="cd-page"
        onClickCapture={drawPick}
        data-full={(activeTool === "song-to-amp" && (activeTab === "presets" || !!currentTone)) || undefined}
      >
      <CdHeader key={activeTool} tool={activeTool} onBack={() => selectTool("home")}>
        {activeTool === "song-to-amp" && (
                  <div className="jt-well inline-flex self-start rounded-lg p-1 sm:self-auto">
                <button
                  type="button"
                  aria-pressed={activeTab === "generator"}
                  onClick={() => setActiveTab("generator")}
                  className={`jt-btn-press inline-flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                    activeTab === "generator"
                      ? "mk-on"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-accent-bright" />
                  <span>Tone Generator</span>
                </button>

                <button
                  type="button"
                  data-saved-tab=""
                  aria-pressed={activeTab === "presets"}
                  onClick={() => setActiveTab("presets")}
                  className={`jt-btn-press inline-flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                    activeTab === "presets"
                      ? "mk-on"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <Bookmark className="h-3.5 w-3.5 text-accent-bright" />
                  <span>Saved Presets</span>
                  <span className="tabular-nums text-xs text-ink-muted">
                    {presets.length}
                  </span>
                </button>
              </div>
        )}
      </CdHeader>

      <main className="px-4 pt-6 pb-28 sm:px-8 sm:pt-8 md:pb-14">
        <div className="mx-auto max-w-5xl">
          {activeTool === "song-to-amp" ? (
            <>
              {activeTab === "generator" ? (
                <div className="space-y-10">
                  {/* Open studio input console — no outer box */}
                  <form onSubmit={handleGenerate} className="space-y-5">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="artist-input"
                          className="mk mb-2 block"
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
                          className="mk mb-2 block"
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

                    <div>
                      <label
                        htmlFor="extra-instructions-input"
                        className="mk mb-2 block"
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

                    <div className="flex flex-wrap items-center gap-x-6 gap-y-4 pt-1">
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="jt-btn-primary jt-btn-press inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md px-6 py-2.5 text-sm font-semibold tracking-tight disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                      >
                        {isLoading ? "Dialing LT25..." : "Dial LT25 Settings"}
                      </button>
                      {isLoading && <Scribble lines={WAITING.tone} label="Looking up the settings" />}
                    </div>
                  </form>

                  {/* Nog geen nummer: je laatst bewaarde CD's */}
                  {!currentTone && (
                    <PresetRow
                      presets={presets}
                      onLoad={handleLoadPreset}
                      onAll={() => {
                        setActiveTab("presets");
                        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
                      }}
                    />
                  )}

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
                        onJam={() => {
                          setJamKey(null);
                          setJamSong({ artist: currentTone.artist, song: currentTone.song });
                          selectTool("jam");
                        }}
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
              <ChordRecognizer key="tuner" mode="tuner" />
            </>
          ) : activeTool === "chord-recognizer" ? (
            <>
              <ChordRecognizer key="chords" mode="chords" />
            </>
          ) : activeTool === "fretboard" ? (
            <>
              <FretboardExplorer
                key={`fb-${fretboardPreset.nonce}`}
                initialRoot={fretboardPreset.root}
                initialScaleId={fretboardPreset.scaleId}
              />
            </>
          ) : activeTool === "jam" ? (
            <>
              <JamProgressions
                songs={presets}
                startWith={jamSong}
                startKey={jamKey}
                onOpenScaleOnFretboard={openScale}
              />
            </>
          ) : activeTool === "ear" ? (
            <EarTrainer />
          ) : activeTool === "fifths" ? (
            <FifthsWheel
              onOpenScale={openScale}
              onJam={(root, mode) => {
                setJamSong(null);
                setJamKey({ root, mode });
                selectTool("jam");
              }}
            />
          ) : (
            <>
              <FourTrackLooper />
            </>
          )}

          <footer className="mt-12 border-t border-ink/[0.07] pt-6 text-center tabular-nums text-xs text-ink-dim">
            © {new Date().getFullYear()} J-Tone · Built by Jarne Dupon
          </footer>
        </div>
      </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Main navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/[0.08] bg-ground/95 backdrop-blur-lg md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-8">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = (pass?.tool ?? activeTool) === item.id;
            return (
              <button
                key={`mobile-${item.id}`}
                type="button"
                onClick={() => selectTool(item.id)}
                className={`relative flex cursor-pointer flex-col items-center justify-center gap-1 py-2.5 transition-colors ${
                  isActive ? "" : "text-ink-muted active:text-ink"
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
                <span className="text-[11px] font-semibold tracking-tight">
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
