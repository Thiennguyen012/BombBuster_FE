"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const MUSIC_URL = "/audio/game-theme.mp3";
const DEFAULT_VOLUME = 30;
const FADE_MS = 2500;
const MUSIC_KEY = "bombbusters:music";
const VOLUME_KEY = "bombbusters:music-volume";

export default function GameMusic({ active }: { active: boolean }) {
  const [enabled, setEnabled] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [volume, setVolume] = useState(DEFAULT_VOLUME);
  const enabledRef = useRef(true);
  const volumeRef = useRef(DEFAULT_VOLUME);
  const fadeProgressRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const startRef = useRef<((force?: boolean) => void) | null>(null);
  const pauseRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!active) return;
    try {
      enabledRef.current = localStorage.getItem(MUSIC_KEY) !== "off";
      const saved = localStorage.getItem(VOLUME_KEY);
      const parsed =
        saved === null || saved.trim() === "" ? NaN : Number(saved);
      volumeRef.current =
        Number.isFinite(parsed) && parsed >= 0 && parsed <= 100
          ? parsed
          : DEFAULT_VOLUME;
    } catch {
      enabledRef.current = true;
    }
    setEnabled(enabledRef.current);
    setVolume(volumeRef.current);
    const audio = new Audio(MUSIC_URL);
    audioRef.current = audio;
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0;
    let disposed = false;
    let attempting = false;
    let attemptId = 0;
    let fade: ReturnType<typeof setInterval> | undefined;

    const stopFade = () => {
      if (fade !== undefined) clearInterval(fade);
      fade = undefined;
    };
    const pause = () => {
      stopFade();
      audio.pause();
    };
    const start = (force = false) => {
      if (
        disposed ||
        !enabledRef.current ||
        (!force && attempting) ||
        (!audio.paused && !attempting)
      )
        return;
      const currentAttempt = ++attemptId;
      attempting = true;
      audio.volume = 0;
      fadeProgressRef.current = 0;
      let playback: Promise<void>;
      try {
        playback = audio.play();
      } catch {
        attempting = false;
        setBlocked(true);
        return;
      }
      if (!playback || typeof playback.then !== "function") {
        attempting = false;
        setBlocked(true);
        return;
      }
      void playback
        .then(() => {
          if (currentAttempt !== attemptId) return;
          if (disposed || !enabledRef.current) {
            audio.pause();
            return;
          }
          setBlocked(false);
          const started = performance.now();
          stopFade();
          fade = setInterval(() => {
            fadeProgressRef.current = Math.min(
              1,
              (performance.now() - started) / FADE_MS,
            );
            audio.volume = (volumeRef.current / 100) * fadeProgressRef.current;
            if (fadeProgressRef.current >= 1) stopFade();
          }, 50);
        })
        .catch(() => {
          if (currentAttempt === attemptId && !disposed && enabledRef.current)
            setBlocked(true);
        })
        .finally(() => {
          if (currentAttempt === attemptId) attempting = false;
        });
    };
    startRef.current = start;
    pauseRef.current = pause;
    const unlock = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest(".music-control")
      )
        return;
      start(true);
    };
    document.addEventListener("pointerdown", unlock);
    document.addEventListener("keydown", unlock);
    start();
    return () => {
      disposed = true;
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
      pause();
      audio.currentTime = 0;
      audioRef.current = null;
      startRef.current = null;
      pauseRef.current = null;
    };
  }, [active]);

  if (!active) return null;
  return (
    <>
      {blocked &&
        enabled &&
        typeof document !== "undefined" &&
        createPortal(
          <button
            type="button"
            className="intro-music-unlock"
            onClick={() => startRef.current?.(true)}
          >
            ♪ Bật nhạc nền
          </button>,
          document.body,
        )}
      <button
        type="button"
        className="music-control"
        aria-label={enabled && !blocked ? "Tắt nhạc nền" : "Bật nhạc nền"}
        aria-pressed={enabled && !blocked}
        onClick={() => {
          if (blocked && enabledRef.current) {
            startRef.current?.();
            return;
          }
          const next = !enabledRef.current;
          enabledRef.current = next;
          setEnabled(next);
          setBlocked(false);
          try {
            localStorage.setItem(MUSIC_KEY, next ? "on" : "off");
          } catch {
            /* Session setting still applies. */
          }
          if (next) startRef.current?.();
          else pauseRef.current?.();
        }}
      >
        <span aria-hidden="true">♫</span>
        <span>
          {blocked && enabled
            ? "Bật nhạc"
            : enabled
              ? "Nhạc: Bật"
              : "Nhạc: Tắt"}
        </span>
      </button>
      <label className="music-volume-control">
        <span>
          Âm lượng nhạc <output>{volume}%</output>
        </span>
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          value={volume}
          aria-label="Âm lượng nhạc"
          aria-valuetext={`${volume}%`}
          onChange={(event) => {
            const next = Number(event.currentTarget.value);
            volumeRef.current = next;
            setVolume(next);
            if (audioRef.current && !audioRef.current.paused) {
              audioRef.current.volume = (next / 100) * fadeProgressRef.current;
            }
            try {
              localStorage.setItem(VOLUME_KEY, String(next));
            } catch {
              /* Session setting still applies. */
            }
          }}
        />
      </label>
    </>
  );
}
