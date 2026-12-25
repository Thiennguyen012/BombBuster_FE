"use client";

import { useCallback, useState } from "react";
import { useGameStore } from "../../../store/gameStore";
import type { DisconnectedPlayer } from "../../../types/game";
import type { SEView } from "./types";

export type SEAction = { type: string } & Record<string, unknown>;

const NO_DISCONNECTED: DisconnectedPlayer[] = [];

/**
 * State của bàn Phòng Khám Loạn: `view` là projection của người đang xem (SideEffectEngine::view),
 * `send(action)` gửi action lên server.
 */
export function useSideEffectsGame() {
  const raw = useGameStore((state) => state.genericState) as SEView | null;
  const room = useGameStore((state) => state.room);
  const error = useGameStore((state) => state.error);
  const clearError = useGameStore((state) => state.clearError);
  const perform = useGameStore((state) => state.performGameAction);
  const fetchGameState = useGameStore((state) => state.fetchGameState);
  const returnToRoom = useGameStore((state) => state.returnToRoom);
  const leaveRoom = useGameStore((state) => state.leaveRoom);
  const fetchRoom = useGameStore((state) => state.fetchRoom);

  // Người đã rời phòng không còn trong room.players; giữ lại tên để log vẫn đọc được.
  const [names, setNames] = useState<Record<string, string>>({});
  const roomPlayers = room?.players ?? [];
  if (roomPlayers.some((p) => names[p.id] !== p.nickname)) {
    setNames({
      ...names,
      ...Object.fromEntries(roomPlayers.map((p) => [p.id, p.nickname])),
    });
  }

  const send = useCallback((action: SEAction) => perform(action), [perform]);

  const view = raw && raw.gameType === "side-effect" ? raw : null;
  return {
    view,
    send,
    names,
    roomCode: room?.code ?? "",
    disconnected: room?.disconnectedPlayers ?? NO_DISCONNECTED,
    error,
    clearError,
    fetchGameState,
    fetchRoom,
    returnToRoom,
    leaveRoom,
  };
}
