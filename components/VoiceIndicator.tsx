"use client";

import { useVoicePresence } from "../store/voicePresence";
import { useSoundboard } from "../store/soundboard";
import type { ReactNode } from "react";

export function VoiceAvatar({
  playerId,
  className,
  children,
}: {
  playerId: string;
  className: string;
  children: ReactNode;
}) {
  const speaking = useVoicePresence(
    (state) => state.players[playerId]?.state === "speaking",
  );
  const playingSound = useSoundboard((state) =>
    state.playingPlayerIds.includes(playerId),
  );
  return (
    <span
      className={`${className} ${speaking || playingSound ? "voice-avatar-speaking" : ""}`}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

export default function VoiceIndicator({
  playerId,
  nickname,
}: {
  playerId: string;
  nickname: string;
}) {
  const presence = useVoicePresence((state) => state.players[playerId]);
  const playingSound = useSoundboard((state) =>
    state.playingPlayerIds.includes(playerId),
  );
  const voiceState = playingSound ? "speaking" : (presence?.state ?? "off");
  const label =
    voiceState === "speaking"
      ? playingSound
        ? "đang phát soundboard"
        : "đang nói"
      : voiceState === "muted"
        ? "đã tắt mic"
        : voiceState === "listening"
          ? "đang kết nối voice"
          : "chưa tham gia voice";
  return (
    <span
      className={`voice-indicator voice-indicator-${voiceState}`}
      role="img"
      aria-label={`${nickname}: ${label}`}
      title={label}
    >
      {voiceState === "speaking" ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M6 10v4M10 6v12M14 4v16M18 9v6" />
        </svg>
      ) : (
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
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
          {voiceState === "muted" && <path d="M3 3l18 18" />}
        </svg>
      )}
    </span>
  );
}
