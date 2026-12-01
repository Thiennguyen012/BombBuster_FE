"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_SOUNDBOARD_VOLUME,
  getSoundboardVolume,
  setSoundboardVolume,
  subscribeSoundboardVolume,
} from "../../lib/soundboardVolume";

export default function SoundboardVolume() {
  const volume = useSyncExternalStore(
    subscribeSoundboardVolume,
    getSoundboardVolume,
    () => DEFAULT_SOUNDBOARD_VOLUME,
  );
  return (
    <label className="music-volume-control">
      <span>
        Âm lượng soundboard <output>{volume}%</output>
      </span>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        value={volume}
        aria-label="Âm lượng soundboard"
        aria-valuetext={`${volume}%`}
        onChange={(event) =>
          setSoundboardVolume(Number(event.currentTarget.value))
        }
      />
    </label>
  );
}
