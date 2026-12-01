"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  DEFAULT_SOUNDBOARD_VOLUME,
  getSoundboardVolume,
  subscribeSoundboardVolume,
} from "../lib/soundboardVolume";
import { createEcho } from "../lib/echo";
import {
  getSoundboard,
  queueSoundboard,
  type SoundboardItem,
} from "../lib/api";
import { useGameStore } from "../store/gameStore";
import { useSoundboard } from "../store/soundboard";
import SoundboardVolume from "./table/SoundboardVolume";

const ALLOWED = new Set([
  "ayonima-laugh",
  "cat-laugh",
  "indian-song",
  "vibe-boom-sound",
  "what-the-dog-doing",
]);

export default function Soundboard() {
  const { roomCode, roomId, playerId, token } = useGameStore();
  const [open, setOpen] = useState(false);
  const [clips, setClips] = useState<
    Record<string, { label: string; durationMs: number }>
  >({});
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const queue = useRef(new Map<number, SoundboardItem>());
  const attempted = useRef(new Set<number>());
  const offset = useRef(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const current = useRef<number | null>(null);
  const blockedRef = useRef(false);
  const tickRef = useRef<() => void>(() => {});
  const volume = useSyncExternalStore(
    subscribeSoundboardVolume,
    getSoundboardVolume,
    () => DEFAULT_SOUNDBOARD_VOLUME,
  );

  useEffect(() => {
    if (audio.current) audio.current.volume = volume / 100;
  }, [volume]);

  const merge = useCallback((items: SoundboardItem[], serverTime: number) => {
    offset.current = serverTime - Date.now();
    for (const item of items) {
      if (ALLOWED.has(item.clipId)) queue.current.set(item.id, item);
    }
    tickRef.current();
  }, []);

  useEffect(() => {
    if (!roomCode || !roomId || !playerId || !token) return;
    let active = true;
    let subscribed = false;
    let lastRefresh = 0;
    queue.current.clear();
    attempted.current.clear();
    blockedRef.current = false;
    const refresh = async () => {
      try {
        const result = await getSoundboard(roomCode, token);
        if (!active) return;
        lastRefresh = Date.now();
        setClips(result.clips);
        merge(result.items, result.serverTime);
      } catch {
        /* Retry on the next poll. */
      }
    };
    const tick = () => {
      if (!active) return;
      const now = Date.now() + offset.current;
      const items = [...queue.current.values()].sort(
        (a, b) => a.startsAt - b.startsAt || a.id - b.id,
      );
      for (const item of items) {
        if (item.endsAt > now) continue;
        queue.current.delete(item.id);
        attempted.current.delete(item.id);
        if (current.current === item.id) {
          audio.current?.pause();
          audio.current = null;
          current.current = null;
          useSoundboard.getState().setPlayingPlayerId(null);
        }
      }
      if (current.current !== null || blockedRef.current) return;
      const next = items.find(
        (item) =>
          item.startsAt <= now &&
          item.endsAt > now &&
          !attempted.current.has(item.id),
      );
      if (!next) return;
      attempted.current.add(next.id);
      const player = new Audio(`/audio/soundboard/${next.clipId}.mp3`);
      player.volume = getSoundboardVolume() / 100;
      player.preload = "auto";
      audio.current = player;
      current.current = next.id;
      try {
        const position = Math.max(0, (now - next.startsAt) / 1000);
        if (position > 0) player.currentTime = position;
        void player
          .play()
          .then(() => {
            if (!active || current.current !== next.id) {
              player.pause();
              return;
            }
            useSoundboard.getState().setPlayingPlayerId(next.senderId);
          })
          .catch(() => {
            if (!active || current.current !== next.id) return;
            current.current = null;
            audio.current = null;
            attempted.current.delete(next.id);
            blockedRef.current = true;
            setBlocked(true);
            useSoundboard.getState().setPlayingPlayerId(null);
          });
      } catch {
        current.current = null;
        audio.current = null;
        attempted.current.delete(next.id);
        blockedRef.current = true;
        setBlocked(true);
      }
    };
    tickRef.current = tick;
    const client = createEcho(token);
    client
      ?.private(`rooms.${roomId}.players.${playerId}`)
      .listen(
        ".soundboard.queued",
        (event: {
          roomId: number;
          item: SoundboardItem;
          serverTime: number;
        }) => {
          if (active && event.roomId === roomId)
            merge([event.item], event.serverTime);
        },
      )
      .subscribed(() => {
        subscribed = true;
        void refresh();
      });
    client?.connector.onConnectionChange((state) => {
      if (state !== "connected") subscribed = false;
    });
    void refresh();
    const poll = setInterval(() => {
      if (!subscribed || Date.now() - lastRefresh >= 5000) void refresh();
    }, 900);
    const scheduler = setInterval(tick, 100);
    return () => {
      active = false;
      clearInterval(poll);
      clearInterval(scheduler);
      client?.disconnect();
      audio.current?.pause();
      audio.current = null;
      current.current = null;
      tickRef.current = () => {};
      useSoundboard.getState().setPlayingPlayerId(null);
    };
  }, [roomCode, roomId, playerId, token, merge]);

  const send = async (clipId: string) => {
    if (!roomCode || !token || sending) return;
    setSending(clipId);
    setError("");
    try {
      const result = await queueSoundboard(
        roomCode,
        clipId,
        token,
        useGameStore.getState().gameId,
      );
      merge([result.item], result.serverTime);
    } catch {
      setError("Không thể thêm âm thanh. Hãy thử lại.");
    } finally {
      setSending(null);
    }
  };

  return (
    <div className="soundboard-wrap">
      <button
        className={`comms-button ${open ? "comms-active" : ""}`}
        type="button"
        aria-label={open ? "Đóng soundboard" : "Mở soundboard"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 9v6h4l5 4V5L8 9H4zM16 9a5 5 0 0 1 0 6M19 6a9 9 0 0 1 0 12" />
        </svg>
      </button>
      {blocked && (
        <button
          className="soundboard-unlock"
          type="button"
          onClick={() => {
            blockedRef.current = false;
            setBlocked(false);
            tickRef.current();
          }}
        >
          Bật âm thanh soundboard
        </button>
      )}
      {open && (
        <section className="soundboard-panel" aria-label="Soundboard">
          <header>
            <strong>Soundboard</strong>
            <button
              type="button"
              aria-label="Đóng soundboard"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>
          <p>Âm thanh sẽ phát lần lượt trong phòng.</p>
          <SoundboardVolume />
          <div className="soundboard-list">
            {Object.entries(clips)
              .filter(([id]) => ALLOWED.has(id))
              .map(([id, clip]) => (
                <button
                  type="button"
                  key={id}
                  disabled={sending !== null}
                  onClick={() => void send(id)}
                >
                  <span>▶</span>
                  {clip.label}
                </button>
              ))}
          </div>
          {error && (
            <p className="soundboard-error" role="alert">
              {error}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
