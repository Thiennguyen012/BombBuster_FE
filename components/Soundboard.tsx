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
  acquireSoundboardAudio,
  markSoundboardAudioBlocked,
  releaseSoundboardAudio,
  unlockSoundboardAudio,
} from "../lib/soundboardAudio";
import {
  getSoundboard,
  queueSoundboard,
  type SoundboardItem,
} from "../lib/api";
import { useGameStore } from "../store/gameStore";
import { useSoundboard } from "../store/soundboard";
import SoundboardVolume from "./table/SoundboardVolume";

const ALLOWED = new Set([
  "alert",
  "approved",
  "bonk",
  "bruhh",
  "faaah",
  "huh",
  "okay",
  "oi-doi-oi",
  "sayonara",
  "suuuuuuuuuuuuu",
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
  const queue = useRef(new Map<number, SoundboardItem>());
  const attempted = useRef(new Set<number>());
  const offset = useRef(0);
  const playing = useRef(
    new Map<
      string,
      {
        id: number;
        senderId: string;
        audio: HTMLAudioElement;
        started: boolean;
      }
    >(),
  );
  const latest = useRef(new Map<string, number>());
  const localClips = useRef(new Set<string>());
  const localSequence = useRef(0);
  const playLocalRef = useRef<(clipId: string, duration: number) => void>(
    () => {},
  );
  const blockedRef = useRef(false);
  const tickRef = useRef<() => void>(() => {});
  const volume = useSyncExternalStore(
    subscribeSoundboardVolume,
    getSoundboardVolume,
    () => DEFAULT_SOUNDBOARD_VOLUME,
  );

  useEffect(() => {
    for (const entry of playing.current.values())
      entry.audio.volume = volume / 100;
  }, [volume]);

  const merge = useCallback((items: SoundboardItem[], serverTime: number) => {
    offset.current = serverTime - Date.now();
    for (const item of items) {
      if (
        ALLOWED.has(item.clipId) &&
        !(
          item.senderId === useGameStore.getState().playerId &&
          localClips.current.has(item.clipId)
        )
      )
        queue.current.set(item.id, item);
    }
    tickRef.current();
  }, []);

  useEffect(() => {
    if (!roomCode || !roomId || !playerId || !token) return;
    let active = true;
    let subscribed = false;
    let lastRefresh = 0;
    let inFlight = false;
    const activePlayers = playing.current;
    queue.current.clear();
    attempted.current.clear();
    latest.current.clear();
    localClips.current.clear();
    blockedRef.current = false;
    const refresh = async () => {
      // Không gửi chồng request: server chậm thì polling chờ chứ không dồn hàng đợi.
      if (inFlight) return;
      inFlight = true;
      try {
        const result = await getSoundboard(roomCode, token);
        if (!active) return;
        lastRefresh = Date.now();
        setClips(result.clips);
        merge(result.items, result.serverTime);
      } catch {
        /* Retry on the next poll. */
      } finally {
        inFlight = false;
      }
    };
    const updatePlaying = () => {
      useSoundboard
        .getState()
        .setPlayingPlayerIds([
          ...new Set(
            [...playing.current.values()]
              .filter((entry) => entry.started)
              .map((entry) => entry.senderId),
          ),
        ]);
    };
    const playItem = (next: SoundboardItem, now: number) => {
      const key = next.senderId + ":" + next.clipId;
      const previous = playing.current.get(key)?.audio;
      if (previous) releaseSoundboardAudio(previous);
      const player = acquireSoundboardAudio(
        `/audio/soundboard/${next.clipId}.mp3`,
      );
      player.volume = getSoundboardVolume() / 100;
      player.preload = "auto";
      playing.current.set(key, {
        id: next.id,
        senderId: next.senderId,
        audio: player,
        started: false,
      });
      updatePlaying();
      const rejected = () => {
        if (!active || playing.current.get(key)?.id !== next.id) return;
        playing.current.delete(key);
        attempted.current.delete(next.id);
        markSoundboardAudioBlocked(player);
        // Trình duyệt chặn tự phát: chờ lần chạm / bấm phím kế tiếp ở bất kỳ đâu rồi phát tiếp
        // (không hiện hộp yêu cầu, xem listener bên dưới).
        blockedRef.current = true;
        updatePlaying();
      };
      try {
        const position = Math.max(0, (now - next.startsAt) / 1000);
        if (position > 0) player.currentTime = position;
        void player
          .play()
          .then(() => {
            const entry = playing.current.get(key);
            if (!active || entry?.id !== next.id) {
              // Thẻ có thể đã được trả về bể và cấp cho tiếng khác: chỉ dừng khi không ai dùng.
              const inUse = [...playing.current.values()].some(
                (other) => other.audio === player,
              );
              if (!inUse) releaseSoundboardAudio(player);
              return;
            }
            entry.started = true;
            updatePlaying();
          })
          .catch(rejected);
      } catch {
        rejected();
      }
    };
    playLocalRef.current = (clipId, duration) => {
      localClips.current.add(clipId);
      for (const [id, item] of queue.current) {
        if (item.senderId === playerId && item.clipId === clipId) {
          queue.current.delete(id);
          attempted.current.delete(id);
        }
      }
      const now = Date.now() + offset.current;
      const item: SoundboardItem = {
        id: --localSequence.current,
        gameId: null,
        senderId: playerId,
        clipId,
        startsAt: now,
        endsAt: now + duration,
      };
      queue.current.set(item.id, item);
      attempted.current.add(item.id);
      blockedRef.current = false;
      playItem(item, now);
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
        const key = item.senderId + ":" + item.clipId;
        const current = playing.current.get(key);
        if (current?.id === item.id) {
          releaseSoundboardAudio(current.audio);
          playing.current.delete(key);
          updatePlaying();
        }
      }
      if (blockedRef.current) return;
      for (const next of items) {
        if (
          next.startsAt > now ||
          next.endsAt <= now ||
          attempted.current.has(next.id)
        )
          continue;
        const key = next.senderId + ":" + next.clipId;
        if (
          (next.id > 0 && (latest.current.get(key) ?? 0) > next.id) ||
          items.some(
            (item) =>
              item.senderId === next.senderId &&
              item.clipId === next.clipId &&
              item.id > next.id &&
              item.startsAt <= now &&
              item.endsAt > now,
          )
        ) {
          attempted.current.add(next.id);
          continue;
        }
        attempted.current.add(next.id);
        if (next.id > 0) latest.current.set(key, next.id);
        playItem(next, now);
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
    // Có realtime: chỉ đồng bộ dự phòng mỗi 5s. Mất realtime: 1,5s (đủ nhanh cho soundboard
    // mà không tràn server dev một tiến trình khi mở nhiều tab).
    const poll = setInterval(() => {
      const every = subscribed ? 5000 : 1500;
      if (Date.now() - lastRefresh >= every) void refresh();
    }, 400);
    const scheduler = setInterval(tick, 100);
    // Mỗi lần người chơi chạm / bấm phím: mở khoá âm thanh (Safari trên iPhone cần thao tác của
    // người dùng) và phát tiếp các tiếng đang bị chặn.
    const onGesture = () => {
      unlockSoundboardAudio();
      if (blockedRef.current) {
        blockedRef.current = false;
        tick();
      }
    };
    const gestures = ["pointerdown", "touchend", "keydown"] as const;
    for (const type of gestures)
      window.addEventListener(type, onGesture, { capture: true });
    return () => {
      active = false;
      clearInterval(poll);
      clearInterval(scheduler);
      for (const type of gestures)
        window.removeEventListener(type, onGesture, { capture: true });
      client?.disconnect();
      for (const entry of activePlayers.values())
        releaseSoundboardAudio(entry.audio);
      activePlayers.clear();
      tickRef.current = () => {};
      playLocalRef.current = () => {};
      useSoundboard.getState().setPlayingPlayerIds([]);
    };
  }, [roomCode, roomId, playerId, token, merge]);

  const send = async (clipId: string) => {
    if (!roomCode || !token) return;
    playLocalRef.current(clipId, clips[clipId]?.durationMs ?? 5000);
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
          <p>Các âm thanh có thể phát cùng lúc. Nhấn lại để phát từ đầu.</p>
          <SoundboardVolume />
          <div className="soundboard-list">
            {Object.entries(clips)
              .filter(([id]) => ALLOWED.has(id))
              .map(([id, clip]) => (
                <button type="button" key={id} onClick={() => void send(id)}>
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
