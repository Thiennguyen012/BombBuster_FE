"use client";

import { useVoicePresence } from "../store/voicePresence";

export default function VoiceIndicator({
  playerId,
  nickname,
}: {
  playerId: string;
  nickname: string;
}) {
  const presence = useVoicePresence((state) => state.players[playerId]);
  if (!presence || presence.state === "off") return null;
  const label =
    presence.state === "speaking"
      ? "đang nói"
      : presence.state === "muted"
        ? "đã tắt mic"
        : "đang kết nối voice";
  return (
    <span
      className={`voice-indicator voice-indicator-${presence.state}`}
      role="img"
      aria-label={`${nickname}: ${label}`}
      title={label}
    >
      {presence.state === "speaking" ? (
        <span aria-hidden="true">▮▮▮</span>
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
          {presence.state === "muted" && <path d="M3 3l18 18" />}
        </svg>
      )}
    </span>
  );
}
