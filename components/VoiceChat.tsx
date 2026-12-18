"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Room,
  RoomEvent,
  Track,
  type RemoteTrack,
  type RemoteParticipant,
} from "livekit-client";
import { ApiError, getVoiceSession, sendVoicePresence } from "../lib/api";
import { useGameStore } from "../store/gameStore";
import { useVoicePresence, type VoiceState } from "../store/voicePresence";
import { useSoundboard } from "../store/soundboard";
import "./voice.css";

export default function VoiceChat() {
  const { roomCode, roomId, playerId, token } = useGameStore();
  const playingSound = useSoundboard(
    (state) => !!playerId && state.playingPlayerIds.includes(playerId),
  );
  const [status, setStatus] = useState<
    "off" | "connecting" | "on" | "reconnecting"
  >("off");
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");
  const [audioBlocked, setAudioBlocked] = useState(false);
  const voiceRoom = useRef<Room | null>(null);
  const audioElements = useRef(new Map<RemoteTrack, HTMLMediaElement[]>());
  const presenceTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const generation = useRef(0);
  const deafenedRef = useRef(false);

  const cleanup = useCallback(() => {
    generation.current++;
    if (presenceTimer.current) clearInterval(presenceTimer.current);
    presenceTimer.current = null;
    const instance = voiceRoom.current;
    voiceRoom.current = null;
    if (instance) {
      instance.removeAllListeners();
      void instance.disconnect();
    }
    for (const elements of audioElements.current.values())
      for (const element of elements) element.remove();
    audioElements.current.clear();
    if (roomCode && token && playerId) {
      useVoicePresence.getState().update(playerId, "off");
      if (instance)
        void sendVoicePresence(roomCode, token, "off").catch(() => {});
    }
    deafenedRef.current = false;
    setStatus("off");
    setMuted(false);
    setDeafened(false);
    setCount(0);
    setAudioBlocked(false);
  }, [roomCode, token, playerId]);
  useEffect(() => () => cleanup(), [cleanup, roomId]);
  // Trình duyệt chặn phát âm thanh voice: lần chạm / bấm phím kế tiếp ở bất kỳ đâu sẽ bật lại.
  useEffect(() => {
    if (!audioBlocked) return;
    const resume = () => {
      void voiceRoom.current
        ?.startAudio()
        .then(() => setAudioBlocked(false))
        .catch(() => {});
    };
    const gestures = ["pointerdown", "touchend", "keydown"] as const;
    for (const type of gestures)
      window.addEventListener(type, resume, { capture: true });
    return () => {
      for (const type of gestures)
        window.removeEventListener(type, resume, { capture: true });
    };
  }, [audioBlocked]);

  const join = async () => {
    if (
      !roomCode ||
      !roomId ||
      !playerId ||
      !token ||
      status !== "off" ||
      voiceRoom.current
    )
      return;
    const attempt = ++generation.current;
    setError("");
    setStatus("connecting");
    let instance: Room | null = null;
    try {
      const session = await getVoiceSession(roomCode, token);
      if (generation.current !== attempt) return;
      instance = new Room({
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      voiceRoom.current = instance;
      const active = () =>
        generation.current === attempt && voiceRoom.current === instance;
      const updateCount = () => {
        if (active() && instance)
          setCount(instance.remoteParticipants.size + 1);
      };
      instance.on(RoomEvent.ParticipantConnected, updateCount);
      instance.on(
        RoomEvent.ParticipantDisconnected,
        (participant: RemoteParticipant) => {
          if (!active()) return;
          useVoicePresence.getState().update(participant.identity, "off");
          updateCount();
        },
      );
      instance.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (!active() || track.kind !== Track.Kind.Audio) return;
        const element = track.attach();
        element.muted = deafenedRef.current;
        element.setAttribute("playsinline", "");
        document.body.appendChild(element);
        audioElements.current.set(track, [element]);
        void element.play().catch(() => {
          if (active()) setAudioBlocked(true);
        });
      });
      instance.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        for (const element of track.detach()) element.remove();
        audioElements.current.delete(track);
      });
      instance.on(RoomEvent.Reconnecting, () => {
        if (active()) setStatus("reconnecting");
      });
      instance.on(RoomEvent.Reconnected, () => {
        if (active()) {
          setStatus("on");
          updateCount();
        }
      });
      instance.on(RoomEvent.Disconnected, () => {
        if (!active()) return;
        cleanup();
        setError("Mất kết nối phòng thoại. Hãy vào lại voice.");
      });
      await instance.connect(session.url, session.token);
      if (!active()) {
        void instance.disconnect();
        return;
      }
      await instance.localParticipant.setMicrophoneEnabled(true);
      if (!active()) {
        void instance.disconnect();
        return;
      }
      updateCount();
      setStatus("on");
      let last: VoiceState = "off",
        lastSent = 0;
      const updatePresence = () => {
        if (!active() || !instance) return;
        const self = instance.localParticipant;
        const state: VoiceState = !self.isMicrophoneEnabled
          ? "muted"
          : self.isSpeaking
            ? "speaking"
            : "listening";
        const now = Date.now();
        if (
          (state !== last && now - lastSent >= 1500) ||
          now - lastSent >= 5000
        ) {
          last = state;
          lastSent = now;
          useVoicePresence.getState().update(playerId, state);
          void sendVoicePresence(roomCode, token, state).catch(() => {});
        }
      };
      updatePresence();
      presenceTimer.current = setInterval(updatePresence, 500);
    } catch (cause) {
      if (generation.current !== attempt) {
        if (instance) void instance.disconnect();
        return;
      }
      cleanup();
      setError(
        cause instanceof ApiError && cause.code === "VOICE_NOT_CONFIGURED"
          ? "Phòng thoại chưa được cấu hình trên server."
          : cause instanceof DOMException && cause.name === "NotAllowedError"
            ? "Bạn chưa cấp quyền microphone."
            : "Không thể kết nối phòng thoại. Hãy kiểm tra mạng và thử lại.",
      );
    }
  };
  if (!roomCode || !token || !roomId || !playerId) return null;
  return (
    <section className="voice-panel" aria-label="Trò chuyện bằng giọng nói">
      <div className="voice-controls">
        {status === "off" ? (
          <button
            className={`comms-button ${playingSound ? "soundboard-speaking" : ""}`}
            type="button"
            aria-label="Vào voice"
            title="Vào voice"
            onClick={() => void join()}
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
              <rect x="9" y="3" width="6" height="12" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6" />
            </svg>
          </button>
        ) : (
          <button
            className={`comms-button ${muted ? "comms-muted" : "voice-on"} ${playingSound ? "soundboard-speaking" : ""}`}
            type="button"
            aria-label={muted ? "Bật mic" : "Tắt mic"}
            title={muted ? "Bật mic" : "Tắt mic"}
            disabled={status !== "on"}
            aria-pressed={muted}
            onClick={() => {
              const next = !muted;
              void voiceRoom.current?.localParticipant
                .setMicrophoneEnabled(!next)
                .then(() => setMuted(next))
                .catch(() => setError("Không thể thay đổi microphone."));
            }}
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
              <rect x="9" y="3" width="6" height="12" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6" />
              {muted && <path d="M3 3l18 18" />}
            </svg>
          </button>
        )}
        <button
          type="button"
          className={`comms-button ${deafened ? "comms-muted" : ""}`}
          aria-label={deafened ? "Bật tai nghe" : "Tắt tai nghe"}
          title={deafened ? "Bật tai nghe" : "Tắt tai nghe"}
          aria-pressed={deafened}
          onClick={() => {
            const next = !deafened;
            deafenedRef.current = next;
            setDeafened(next);
            for (const elements of audioElements.current.values())
              for (const element of elements) element.muted = next;
          }}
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
            <path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H4zm13 0h3v5h-3z" />
            {deafened && <path d="M3 3l18 18" />}
          </svg>
        </button>
      </div>
      {status !== "off" && (
        <div className="voice-detail" data-status={status}>
          <span role="status">
            {status === "connecting"
              ? "Đang kết nối voice..."
              : status === "reconnecting"
                ? "Đang kết nối lại voice..."
                : `Voice · ${count} người`}
          </span>
          <button type="button" onClick={cleanup}>
            Rời voice
          </button>
        </div>
      )}
      {audioBlocked && (
        <button
          type="button"
          onClick={() => {
            void voiceRoom.current
              ?.startAudio()
              .then(() => setAudioBlocked(false))
              .catch(() => {});
          }}
        >
          Bật âm thanh voice
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
