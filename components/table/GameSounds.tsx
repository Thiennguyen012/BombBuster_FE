"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { playSound, type SoundEffect } from "../../lib/soundEffects";

const KEY = "bombbusters:sfx";
const EVENT = "bombbusters:sfx-change";
let fallbackEnabled = true;

function enabled() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return fallbackEnabled;
  }
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(EVENT, callback);
  };
}

export default function GameSounds({
  outcome,
  status,
}: {
  outcome?: "success" | "wrong" | "exploded" | null;
  status: "setup" | "playing" | "won" | "lost";
}) {
  const soundEnabled = useSyncExternalStore(subscribe, enabled, () => true);
  const lastOutcome = useRef<SoundEffect | null | undefined>(null);
  const lastStatus = useRef(status);

  useEffect(() => {
    const ended =
      (status === "won" || status === "lost") && status !== lastStatus.current;
    if (ended && soundEnabled)
      playSound(status === "won" ? "missionWon" : "missionLost");
    else if (
      status !== "won" &&
      status !== "lost" &&
      outcome &&
      outcome !== lastOutcome.current &&
      soundEnabled
    )
      playSound(outcome);
    lastOutcome.current = outcome;
    lastStatus.current = status;
  }, [outcome, soundEnabled, status]);

  useEffect(() => {
    if (!soundEnabled) return;
    const click = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest(".game-stage button:not(:disabled)");
      if (button && !button.classList.contains("sound-control"))
        playSound("click");
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [soundEnabled]);

  return (
    <button
      type="button"
      className="sound-control"
      data-testid="sound-control"
      aria-label={
        soundEnabled ? "Tắt hiệu ứng âm thanh" : "Bật hiệu ứng âm thanh"
      }
      aria-pressed={soundEnabled}
      onClick={() => {
        const next = !soundEnabled;
        fallbackEnabled = next;
        try {
          localStorage.setItem(KEY, next ? "on" : "off");
        } catch {
          // The setting still works for this session.
        }
        window.dispatchEvent(new Event(EVENT));
        if (next) playSound("click");
      }}
    >
      <span aria-hidden="true">{soundEnabled ? "🔊" : "🔇"}</span>
      <span>{soundEnabled ? "Âm thanh bật" : "Âm thanh tắt"}</span>
    </button>
  );
}
