"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  HardDriveUpload,
  Loader2,
  Plug,
  Radio,
  RefreshCw,
  ShieldAlert,
  Undo2,
  Unplug,
  Usb,
} from "lucide-react";
import {
  buildLt25PresetJson,
  formatLt25PresetName,
} from "@/lib/lt25PresetBuilder";
import {
  AmpSlotSummary,
  getGrantedLt25Devices,
  isWebHidSupported,
  Lt25Session,
  requestLt25Device,
} from "@/lib/lt25Protocol";
import type { AmpKnobs, ToneSettings } from "@/types/tone";

interface Lt25AmpConnectProps {
  tone: ToneSettings;
  knobs: AmpKnobs;
}

const BACKUP_STORAGE_KEY = "jtone_lt25_slot_backups_v1";

interface SlotBackupRecord {
  slot: number;
  previousName: string;
  backedUpAt: string;
  rawJson: string;
}

function storeLocalSlotBackup(record: SlotBackupRecord): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(BACKUP_STORAGE_KEY);
    const list: SlotBackupRecord[] = raw ? JSON.parse(raw) : [];
    list.unshift(record);
    window.localStorage.setItem(
      BACKUP_STORAGE_KEY,
      JSON.stringify(list.slice(0, 30))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function downloadJsonFile(filename: string, json: string): void {
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function Lt25AmpConnect({ tone, knobs }: Lt25AmpConnectProps) {
  const [supported, setSupported] = useState<boolean>(true);
  const [connecting, setConnecting] = useState(false);
  const [connected, setConnected] = useState(false);
  const [firmware, setFirmware] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Live audition state
  const [isPushing, setIsPushing] = useState(false);
  const [isAuditioning, setIsAuditioning] = useState(false);

  // Save-to-slot drawer state
  const [showSlotDrawer, setShowSlotDrawer] = useState(false);
  const [slots, setSlots] = useState<AmpSlotSummary[]>([]);
  const [scanningSlots, setScanningSlots] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [selectedSlot, setSelectedSlot] = useState<number>(60);
  const [presetName, setPresetName] = useState<string>(
    formatLt25PresetName(tone.song || tone.amp_model).trim()
  );
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [isSavingSlot, setIsSavingSlot] = useState(false);
  const [lastBackup, setLastBackup] = useState<SlotBackupRecord | null>(null);

  const sessionRef = useRef<Lt25Session | null>(null);

  useEffect(() => {
    setSupported(isWebHidSupported());
  }, []);

  // Keep default 16-char amp display name synced when a new song is generated
  useEffect(() => {
    setPresetName(formatLt25PresetName(tone.song || tone.amp_model).trim());
    setConfirmOverwrite(false);
  }, [tone.song, tone.amp_model]);

  // Clean up USB session on unmount
  useEffect(() => {
    return () => {
      sessionRef.current?.close().catch(() => {});
      sessionRef.current = null;
    };
  }, []);

  const handleDisconnect = useCallback(async () => {
    const s = sessionRef.current;
    sessionRef.current = null;
    setConnected(false);
    setIsAuditioning(false);
    setShowSlotDrawer(false);
    setFirmware("");
    setSlots([]);
    setConfirmOverwrite(false);
    if (s) {
      await s.close().catch(() => {});
    }
  }, []);

  const handleConnect = async () => {
    setError(null);
    setStatusMessage(null);
    setConnecting(true);

    try {
      // Try previously granted device first, otherwise open browser HID picker
      const granted = await getGrantedLt25Devices();
      const device = granted[0] ?? (await requestLt25Device());
      if (!device) {
        setConnecting(false);
        return; // User cancelled picker
      }

      const session = await Lt25Session.open(device);
      sessionRef.current = session;
      session.onDisconnect(() => {
        sessionRef.current = null;
        setConnected(false);
        setIsAuditioning(false);
        setShowSlotDrawer(false);
        setError("Mustang LT25 disconnected.");
      });

      const fw = await session.firmwareVersion().catch(() => "");
      setFirmware(fw);
      setConnected(true);
      setStatusMessage("Connected to Fender Mustang LT25 over USB.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to connect to Mustang LT25."
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleAuditionLive = async () => {
    const session = sessionRef.current;
    if (!session) return;
    setError(null);
    setStatusMessage(null);
    setIsPushing(true);

    try {
      const json = buildLt25PresetJson(tone, knobs, presetName);
      await session.audition(json);
      setIsAuditioning(true);
      setStatusMessage(
        `Live on amp: ${tone.amp_model} (temporary audition — no saved slots modified).`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not send live tone to amp."
      );
    } finally {
      setIsPushing(false);
    }
  };

  const handleExitAudition = async () => {
    const session = sessionRef.current;
    if (!session) return;
    setError(null);
    setIsPushing(true);
    try {
      await session.exitAudition();
      setIsAuditioning(false);
      setStatusMessage("Exited live audition. Amp returned to your preset.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not exit audition mode."
      );
    } finally {
      setIsPushing(false);
    }
  };

  const scanAmpSlots = useCallback(async () => {
    const session = sessionRef.current;
    if (!session || scanningSlots) return;
    setError(null);
    setScanningSlots(true);
    setScanProgress(0);
    try {
      const list = await session.scanAllSlots((loaded) =>
        setScanProgress(loaded)
      );
      setSlots(list);
      // Automatically pre-select the first empty slot if available
      const firstEmpty = list.find((s) => s.isEmpty);
      if (firstEmpty) {
        setSelectedSlot(firstEmpty.slot);
      }
      setConfirmOverwrite(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to read preset slots."
      );
    } finally {
      setScanningSlots(false);
    }
  }, [scanningSlots]);

  const handleToggleSlotDrawer = () => {
    const next = !showSlotDrawer;
    setShowSlotDrawer(next);
    setConfirmOverwrite(false);
    if (next && slots.length === 0 && !scanningSlots) {
      void scanAmpSlots();
    }
  };

  const currentSlotInfo = slots.find((s) => s.slot === selectedSlot);
  const slotIsOccupied = currentSlotInfo ? !currentSlotInfo.isEmpty : true;

  const handleSaveToAmpSlot = async () => {
    const session = sessionRef.current;
    if (!session) return;

    // Require explicit confirmation before overwriting any non-empty slot
    if (slotIsOccupied && !confirmOverwrite) {
      setConfirmOverwrite(true);
      return;
    }

    setError(null);
    setStatusMessage(null);
    setIsSavingSlot(true);

    try {
      // Back up the existing slot data right before overwriting
      let existingJson = currentSlotInfo?.rawJson ?? "";
      let existingName = currentSlotInfo?.name ?? `SLOT_${selectedSlot}`;
      if (!existingJson) {
        const fetched = await session.getPreset(selectedSlot);
        existingJson = fetched.json;
      }

      if (slotIsOccupied && existingJson) {
        const backup: SlotBackupRecord = {
          slot: selectedSlot,
          previousName: existingName,
          backedUpAt: new Date().toISOString(),
          rawJson: existingJson,
        };
        storeLocalSlotBackup(backup);
        setLastBackup(backup);
      }

      const presetJson = buildLt25PresetJson(tone, knobs, presetName);
      await session.savePreset(selectedSlot, presetJson, true);
      setIsAuditioning(false);
      setConfirmOverwrite(false);

      const savedLabel = formatLt25PresetName(presetName).trim();
      setSlots((prev) =>
        prev.map((item) =>
          item.slot === selectedSlot
            ? {
                ...item,
                name: savedLabel,
                isEmpty: false,
                rawJson: presetJson,
              }
            : item
        )
      );
      setStatusMessage(
        `Saved "${savedLabel}" to Mustang LT25 slot #${String(selectedSlot).padStart(2, "0")} and loaded it.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save preset to amp slot."
      );
    } finally {
      setIsSavingSlot(false);
    }
  };

  const firstEmptySlot = slots.find((s) => s.isEmpty);

  return (
    <section className="jt-sheet-reveal py-6">
      <div>
        {/* Top bar: status + Connect / Push buttons */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                connected
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                  : "border-[#f5f1ea]/10 bg-[#080706] text-[#9e968c]"
              }`}
            >
              <Usb className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-sm font-semibold text-[#f5f1ea]">
                  Mustang LT25 Direct USB
                </h3>
                {connected && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    CONNECTED{firmware ? ` · FW ${firmware}` : ""}
                  </span>
                )}
                {isAuditioning && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#ef4444]/35 bg-[#ef4444]/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#fecaca]">
                    LIVE AUDITION
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#9e968c]">
                {!supported
                  ? "Use Chrome or Edge on desktop to send tones directly over Micro-USB."
                  : connected
                    ? "Test this tone live without touching your saved presets, or write it to any slot."
                    : "Connect via Micro-USB data cable (close Fender Tone Desktop first)."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!connected ? (
              <button
                type="button"
                onClick={handleConnect}
                disabled={!supported || connecting}
                className="jt-btn-press inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/12 px-3.5 py-2 text-xs font-semibold text-[#fecaca] hover:border-[#ef4444]/70 hover:bg-[#ef4444]/20 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {connecting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Connecting...</span>
                  </>
                ) : (
                  <>
                    <Plug className="h-3.5 w-3.5" />
                    <span>Connect LT25</span>
                  </>
                )}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleAuditionLive}
                  disabled={isPushing || isSavingSlot}
                  className="jt-btn-primary jt-btn-press inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPushing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Radio className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {isAuditioning ? "Update Live Tone" : "Audition Live"}
                  </span>
                </button>

                {isAuditioning && (
                  <button
                    type="button"
                    onClick={handleExitAudition}
                    disabled={isPushing}
                    title="Exit audition and return to your amp's previous preset"
                    className="jt-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#f5f1ea]/12 bg-[#080706]/80 px-3 py-2 text-xs font-semibold text-[#f5f1ea] hover:border-[#f5f1ea]/25 disabled:opacity-50"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Exit Audition</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleSlotDrawer}
                  disabled={isSavingSlot}
                  className={`jt-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                    showSlotDrawer
                      ? "border-[#ef4444]/50 bg-[#ef4444]/15 text-[#f5f1ea]"
                      : "border-[#f5f1ea]/12 bg-[#080706]/80 text-[#c9c2b8] hover:border-[#f5f1ea]/25 hover:text-[#f5f1ea]"
                  }`}
                >
                  <HardDriveUpload className="h-3.5 w-3.5" />
                  <span>Save to Slot...</span>
                </button>

                <button
                  type="button"
                  onClick={handleDisconnect}
                  title="Disconnect LT25"
                  className="jt-btn-press inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#f5f1ea]/10 bg-transparent px-2.5 py-2 text-xs text-[#9e968c] hover:border-[#f5f1ea]/25 hover:text-[#f5f1ea]"
                >
                  <Unplug className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Status / Error Feedback */}
        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-950/40 px-3 py-2 text-xs text-red-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {statusMessage && !error && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-950/25 px-3 py-2 text-xs text-emerald-200">
            <span className="inline-flex items-center gap-2">
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              {statusMessage}
            </span>
            {lastBackup && (
              <button
                type="button"
                onClick={() =>
                  downloadJsonFile(
                    `lt25-slot-${String(lastBackup.slot).padStart(2, "0")}-${lastBackup.previousName.replace(/\s+/g, "_")}.json`,
                    lastBackup.rawJson
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20"
              >
                <Download className="h-3 w-3" />
                <span>
                  Download Slot #{String(lastBackup.slot).padStart(2, "0")}{" "}
                  Backup
                </span>
              </button>
            )}
          </div>
        )}

        {/* Safe Save-to-Slot Drawer */}
        {connected && showSlotDrawer && (
          <div className="mt-4 space-y-4 border-t border-white/[0.08] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">
                Choose Target Slot on Your LT25 (1–60)
              </span>
              <div className="flex items-center gap-2">
                {firstEmptySlot && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSlot(firstEmptySlot.slot);
                      setConfirmOverwrite(false);
                    }}
                    className="cursor-pointer rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                  >
                    Pick Empty Slot (#
                    {String(firstEmptySlot.slot).padStart(2, "0")})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void scanAmpSlots()}
                  disabled={scanningSlots}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-white/[0.2] hover:text-white disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${scanningSlots ? "animate-spin" : ""}`}
                  />
                  <span>
                    {scanningSlots
                      ? `Reading ${scanProgress}/60...`
                      : "Refresh Slots"}
                  </span>
                </button>
              </div>
            </div>

            {scanningSlots && slots.length === 0 ? (
              <div className="space-y-2 py-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Reading your amp&apos;s 60 preset slots...</span>
                  <span className="font-mono">{scanProgress} / 60</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full bg-red-600 transition-[width] duration-150"
                    style={{ width: `${(scanProgress / 60) * 100}%` }}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  {/* Slot Dropdown */}
                  <div className="sm:col-span-7">
                    <label
                      htmlFor="lt25-slot-select"
                      className="mb-1.5 block text-[11px] font-medium text-slate-400"
                    >
                      Target Amp Slot
                    </label>
                    <select
                      id="lt25-slot-select"
                      value={selectedSlot}
                      onChange={(e) => {
                        setSelectedSlot(Number(e.target.value));
                        setConfirmOverwrite(false);
                      }}
                      className="w-full rounded-lg border border-white/[0.1] bg-[#0e1015] px-3 py-2 font-mono text-xs text-white focus:border-red-500/70 focus:outline-none"
                    >
                      {(slots.length > 0
                        ? slots
                        : Array.from({ length: 60 }, (_, i) => ({
                            slot: i + 1,
                            name: "Not scanned yet",
                            isEmpty: false,
                            rawJson: "",
                          }))
                      ).map((item) => (
                        <option key={item.slot} value={item.slot}>
                          #{String(item.slot).padStart(2, "0")} —{" "}
                          {item.isEmpty ? "EMPTY (safe)" : item.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 16-char Amp Display Name */}
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="lt25-preset-name"
                      className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400"
                    >
                      <span>Amp Display Name</span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {presetName.slice(0, 16).length}/16
                      </span>
                    </label>
                    <input
                      id="lt25-preset-name"
                      type="text"
                      maxLength={16}
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="SONG NAME"
                      className="w-full rounded-lg border border-white/[0.1] bg-[#0e1015] px-3 py-2 font-mono text-xs uppercase text-white placeholder-slate-500 focus:border-red-500/70 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Overwrite Protection Warning */}
                {slotIsOccupied && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <div>
                      <p className="font-semibold text-amber-100">
                        Slot #{String(selectedSlot).padStart(2, "0")} currently
                        holds &ldquo;{currentSlotInfo?.name ?? "a preset"}
                        &rdquo;
                      </p>
                      <p className="mt-0.5 text-amber-200/80">
                        {confirmOverwrite
                          ? "Click Confirm Overwrite to write this tone. Your previous preset will be backed up locally first."
                          : "Choose an EMPTY slot to avoid overwriting, or confirm below (a backup will be saved automatically)."}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {confirmOverwrite && (
                    <button
                      type="button"
                      onClick={() => setConfirmOverwrite(false)}
                      className="cursor-pointer rounded-lg border border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveToAmpSlot}
                    disabled={isSavingSlot || scanningSlots}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-[transform,background-color] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
                      confirmOverwrite
                        ? "bg-amber-600 hover:bg-amber-500"
                        : "bg-red-800 hover:bg-red-700"
                    }`}
                  >
                    {isSavingSlot ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Writing to Amp...</span>
                      </>
                    ) : confirmOverwrite ? (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5" />
                        <span>
                          Confirm Overwrite Slot #
                          {String(selectedSlot).padStart(2, "0")}
                        </span>
                      </>
                    ) : (
                      <>
                        <HardDriveUpload className="h-3.5 w-3.5" />
                        <span>
                          Save to Slot #{String(selectedSlot).padStart(2, "0")}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
