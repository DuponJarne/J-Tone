import { SavedPreset, ToneSettings } from "@/types/tone";

const STORAGE_KEY = "song_to_amp_lt25_presets_v1";

export function loadPresets(): SavedPreset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedPreset[]) : [];
  } catch {
    return [];
  }
}

export function savePreset(tone: ToneSettings, notes: string): SavedPreset[] {
  const presets = loadPresets();
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const savedAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;

  const existingIndex = presets.findIndex(
    (p) =>
      p.artist.toLowerCase() === tone.artist.toLowerCase() &&
      p.song.toLowerCase() === tone.song.toLowerCase()
  );

  const newRecord: SavedPreset = {
    ...tone,
    id:
      existingIndex >= 0
        ? presets[existingIndex].id
        : typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    saved_at: savedAt,
    notes: notes.trim(),
  };

  const remaining =
    existingIndex >= 0
      ? presets.filter((_, idx) => idx !== existingIndex)
      : presets;
  const updated = [newRecord, ...remaining];
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function deletePreset(id: string): SavedPreset[] {
  const updated = loadPresets().filter((preset) => preset.id !== id);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}
