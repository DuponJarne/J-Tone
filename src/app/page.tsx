"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  AudioWaveform,
  Bookmark,
  Disc3,
  Grid3X3,
  Loader2,
  Music,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { CheatSheet } from "@/components/CheatSheet";
import { ChordRecognizer } from "@/components/ChordRecognizer";
import { FretboardExplorer } from "@/components/FretboardExplorer";
import { InteractiveHome, StudioTool } from "@/components/InteractiveHome";
import { JamProgressions } from "@/components/JamProgressions";
import { KineticHeading } from "@/components/KineticHeading";
import { LockScreen } from "@/components/LockScreen";
import { SavedPresets } from "@/components/SavedPresets";
import { SongAutocomplete } from "@/components/SongAutocomplete";
import { deletePreset, loadPresets, savePreset } from "@/lib/storage";
import {
  AmpKnobs,
  PICKUP_AUTO,
  PICKUP_OPTIONS,
  SavedPreset,
  ToneSettings,
} from "@/types/tone";

type ActiveTool = StudioTool;

export default function HomePage() {
  const [authState, setAuthState] = useState<"checking" | "locked" | "unlocked">(
    "checking"
  );
  const [activeTool, setActiveTool] = useState<ActiveTool>("home");
  const [activeTab, setActiveTab] = useState<"generator" | "presets">("generator");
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
        const res = await fetch("/api/presets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tone: toneWithKnobs, notes }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Save failed.");
        if (data.preset) {
          setPresets((prev) => [data.preset as SavedPreset, ...prev]);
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
      label: "Song To Amp",
      mobileLabel: "Amp",
      icon: SlidersHorizontal,
    },
    {
      id: "tuner",
      label: "Chromatic Tuner",
      mobileLabel: "Tuner",
      icon: AudioWaveform,
    },
    {
      id: "chord-recognizer",
      label: "Chord Recognizer",
      mobileLabel: "Chords",
      icon: Music,
    },
    {
      id: "fretboard",
      label: "Fretboard Explorer",
      mobileLabel: "Fretboard",
      icon: Grid3X3,
    },
    {
      id: "jam",
      label: "Jam & Backing",
      mobileLabel: "Jam",
      icon: Disc3,
    },
  ];

  function selectTool(tool: ActiveTool) {
    setActiveTool(tool);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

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
          <div className="grid grid-cols-5">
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
    <div className="min-h-screen w-full bg-[#050608] text-slate-100">
      {/* Strakke sticky top-navbar (exact dezelfde stijl als op Home!) */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#050608]/80 backdrop-blur-xl">
        <div className="relative flex h-16 w-full items-center justify-between px-3 sm:px-6">
          <button
            type="button"
            onClick={() => selectTool("home")}
            className="flex cursor-pointer items-center"
          >
            <BrandLogo className="h-8 w-8 shrink-0" frameless />
            <span className="-ml-0.5 mt-1.5 text-2xl leading-none font-black tracking-[0.12em] text-white uppercase">
              <span className="text-red-500">-</span>Tone
            </span>
          </button>

          <nav className="hidden items-center gap-1 md:absolute md:left-1/2 md:flex md:-translate-x-1/2">
            {navItems.map((item) => {
              const isActive = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTool(item.id)}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                    isActive
                      ? "bg-red-800 text-white shadow-[0_0_16px_rgba(153,27,27,0.4)]"
                      : "text-slate-400 hover:bg-white/[0.06] hover:text-red-300"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Hoofdinhoud (extra ruimte onderaan op mobiel voor de bottom tab bar) */}
      <main className="px-4 pt-8 pb-28 sm:px-8 sm:pt-10 md:pb-16">
        <div className="mx-auto max-w-5xl">
          {activeTool === "song-to-amp" ? (
            <>
              {/* Open studio header + inline underline tabs */}
              <header className="mb-8 flex flex-col gap-5 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <KineticHeading
                    text="Song To Amp"
                    className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
                  />
                  <p className="mt-1 text-sm text-slate-400">
                    Fender Mustang LT25 settings dialed for your Squier Stratocaster
                  </p>
                </div>

                <div className="flex items-center gap-6">
                  <button
                    type="button"
                    onClick={() => setActiveTab("generator")}
                    className={`relative inline-flex cursor-pointer items-center gap-2 pb-1 text-sm font-semibold transition-colors duration-150 ${
                      activeTab === "generator"
                        ? "text-white"
                        : "text-slate-500 hover:text-slate-200"
                    }`}
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                    <span>Tone Generator</span>
                    {activeTab === "generator" && (
                      <span className="absolute right-0 -bottom-[21px] left-0 h-[2px] bg-red-600" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("presets")}
                    className={`relative inline-flex cursor-pointer items-center gap-2 pb-1 text-sm font-semibold transition-colors duration-150 ${
                      activeTab === "presets"
                        ? "text-white"
                        : "text-slate-500 hover:text-slate-200"
                    }`}
                  >
                    <Bookmark className="h-4 w-4" />
                    <span>Saved Presets</span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {presets.length}
                    </span>
                    {activeTab === "presets" && (
                      <span className="absolute right-0 -bottom-[21px] left-0 h-[2px] bg-red-600" />
                    )}
                  </button>
                </div>
              </header>

              {activeTab === "generator" ? (
                <div className="space-y-10">
                  {/* Open studio input console (no heavy outer box) */}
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
                          className="mb-2 block text-xs font-medium text-slate-400"
                        >
                          Artist
                        </label>
                        <input
                          id="artist-input"
                          type="text"
                          value={artist}
                          onChange={(e) => setArtist(e.target.value)}
                          placeholder="e.g. Dire Straits, John Mayer, Metallica..."
                          className="w-full rounded-lg border border-white/[0.09] bg-white/[0.03] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 transition-[border-color,background-color] duration-150 focus:border-red-500/70 focus:bg-white/[0.045] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="song-input"
                          className="mb-2 block text-xs font-medium text-slate-400"
                        >
                          Song
                        </label>
                        <input
                          id="song-input"
                          type="text"
                          value={song}
                          onChange={(e) => setSong(e.target.value)}
                          placeholder="e.g. Sultans of Swing, Under the Bridge..."
                          className="w-full rounded-lg border border-white/[0.09] bg-white/[0.03] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 transition-[border-color,background-color] duration-150 focus:border-red-500/70 focus:bg-white/[0.045] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="pickup-select"
                          className="mb-2 block text-xs font-medium text-slate-400"
                        >
                          Pickup position (5-way switch)
                        </label>
                        <select
                          id="pickup-select"
                          value={pickupChoice}
                          onChange={(e) => setPickupChoice(e.target.value)}
                          className="w-full rounded-lg border border-white/[0.09] bg-[#0b0d12] px-3.5 py-2.5 text-sm text-white transition-[border-color] duration-150 focus:border-red-500/70 focus:outline-none"
                        >
                          {PICKUP_OPTIONS.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </div>

                      <label className="flex h-[42px] cursor-pointer items-center gap-2.5 rounded-lg border border-white/[0.09] bg-white/[0.02] px-3.5 text-sm text-slate-300 transition-colors duration-150 hover:border-white/[0.16] hover:text-white">
                        <input
                          type="checkbox"
                          checked={isHss}
                          onChange={(e) => setIsHss(e.target.checked)}
                          className="h-4 w-4 rounded accent-red-700"
                        />
                        <span>Bridge Humbucker (HSS)</span>
                      </label>
                    </div>

                    <div>
                      <label
                        htmlFor="extra-instructions-input"
                        className="mb-2 block text-xs font-medium text-slate-400"
                      >
                        Extra instructions (optional)
                      </label>
                      <input
                        id="extra-instructions-input"
                        type="text"
                        value={extraInstructions}
                        onChange={(e) => setExtraInstructions(e.target.value)}
                        placeholder="e.g. Solo tone only, live version, warmer for low bedroom volume..."
                        className="w-full rounded-lg border border-white/[0.09] bg-white/[0.03] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 transition-[border-color,background-color] duration-150 focus:border-red-500/70 focus:bg-white/[0.045] focus:outline-none"
                      />
                    </div>

                    {error && (
                      <p className="text-sm font-medium text-red-400">{error}</p>
                    )}

                    <div className="pt-1">
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-red-800 px-6 py-3 text-sm font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-red-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                      >
                        {isLoading ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Analyzing tone for Mustang LT25...</span>
                          </>
                        ) : (
                          <>
                            <Zap className="h-4 w-4" />
                            <span>Generate LT25 Settings</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>

                  {/* Amp Cheat Sheet */}
                  {currentTone && (
                    <div className="border-t border-white/[0.08] pt-8">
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
              <header className="mb-8 border-b border-white/[0.08] pb-5">
                <KineticHeading
                  text="Chromatic Tuner"
                  className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
                />
                <p className="mt-1 text-sm text-slate-400">
                  Real-time pitch detection in Hz, cents meter, and reference strings
                </p>
              </header>

              <ChordRecognizer key="tuner" mode="tuner" />
            </>
          ) : activeTool === "chord-recognizer" ? (
            <>
              <header className="mb-8 border-b border-white/[0.08] pb-5">
                <KineticHeading
                  text="Chord Recognizer"
                  className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
                />
                <p className="mt-1 text-sm text-slate-400">
                  Live chord detection and 12-note chroma spectrum via microphone or audio interface
                </p>
              </header>

              <ChordRecognizer key="chords" mode="chords" />
            </>
          ) : activeTool === "fretboard" ? (
            <>
              <header className="mb-8 border-b border-white/[0.08] pb-5">
                <KineticHeading
                  text="Fretboard Explorer"
                  className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
                />
                <p className="mt-1 text-sm text-slate-400">
                  Every scale and chord across the neck with alternate tunings, intervals, and plucked audio
                </p>
              </header>

              <FretboardExplorer
                key={`fb-${fretboardPreset.nonce}`}
                initialRoot={fretboardPreset.root}
                initialScaleId={fretboardPreset.scaleId}
              />
            </>
          ) : (
            <>
              <header className="mb-8 border-b border-white/[0.08] pb-5">
                <KineticHeading
                  text="Jam & Backing"
                  className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
                />
                <p className="mt-1 text-sm text-slate-400">
                  Studio-sampled backing band with live chord switches and matching solo scales
                </p>
              </header>

              <JamProgressions
                onOpenScaleOnFretboard={(root, scaleId) => {
                  setFretboardPreset((prev) => ({
                    root,
                    scaleId,
                    nonce: prev.nonce + 1,
                  }));
                  setActiveTool("fretboard");
                }}
              />
            </>
          )}

          <footer className="mt-12 border-t border-white/[0.06] pt-6 text-center font-mono text-[11px] text-slate-500">
            © {new Date().getFullYear()} J-Tone · Built by Jarne Dupoon
          </footer>
        </div>
      </main>

      {/* Mobiele Bottom Tab Bar (iPhone-stijl, vast onderaan) */}
      <nav
        aria-label="Main navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800/90 bg-[#0d1016]/95 backdrop-blur-lg md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTool === item.id;
            return (
              <button
                key={`mobile-${item.id}`}
                type="button"
                onClick={() => selectTool(item.id)}
                className={`relative flex cursor-pointer flex-col items-center justify-center gap-1 py-2.5 transition ${
                  isActive ? "text-red-400" : "text-slate-400 active:text-slate-200"
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 right-3 left-3 h-0.5 rounded-full bg-red-500" />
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
