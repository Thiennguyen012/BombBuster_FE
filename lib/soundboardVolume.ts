const KEY = "bombbusters:soundboard-volume";
const EVENT = "bombbusters:soundboard-volume-change";
export const DEFAULT_SOUNDBOARD_VOLUME = 40;
let fallback = DEFAULT_SOUNDBOARD_VOLUME;

export function getSoundboardVolume(): number {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === null || saved.trim() === "") return DEFAULT_SOUNDBOARD_VOLUME;
    const value = Number(saved);
    return Number.isFinite(value) && value >= 0 && value <= 100
      ? value
      : DEFAULT_SOUNDBOARD_VOLUME;
  } catch {
    return fallback;
  }
}

export function setSoundboardVolume(value: number): void {
  if (!Number.isFinite(value)) return;
  fallback = Math.max(0, Math.min(100, value));
  try {
    localStorage.setItem(KEY, String(fallback));
  } catch {
    /* Keep the setting for this session. */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeSoundboardVolume(callback: () => void): () => void {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
