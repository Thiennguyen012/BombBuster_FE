"use client";

import { useEffect } from "react";
import { ApiError, recordRoomActivity } from "./api";
import { useGameStore } from "../store/gameStore";

const THROTTLE_MS = 10_000;

export function useRoomActivity(roomCode: string | null, token: string | null) {
  useEffect(() => {
    if (!roomCode || !token) return;
    let lastSent = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const send = () => {
      timer = null;
      lastSent = Date.now();
      void recordRoomActivity(roomCode, token).catch((error: unknown) => {
        const current = useGameStore.getState();
        if (
          !stopped &&
          current.token === token &&
          current.roomCode === roomCode &&
          error instanceof ApiError &&
          error.code === "ROOM_EXPIRED"
        ) {
          current.resetRoom(
            "Phòng đã bị giải tán do không hoạt động trong một thời gian",
          );
        }
      });
    };
    const onInteraction = () => {
      if (document.visibilityState === "hidden") return;
      const elapsed = Date.now() - lastSent;
      if (lastSent === 0 || elapsed >= THROTTLE_MS) {
        if (timer) clearTimeout(timer);
        send();
      } else if (!timer) {
        timer = setTimeout(send, THROTTLE_MS - elapsed);
      }
    };
    window.addEventListener("pointerdown", onInteraction, { passive: true });
    window.addEventListener("keydown", onInteraction);
    window.addEventListener("wheel", onInteraction, { passive: true });
    window.addEventListener("touchmove", onInteraction, { passive: true });
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("pointerdown", onInteraction);
      window.removeEventListener("keydown", onInteraction);
      window.removeEventListener("wheel", onInteraction);
      window.removeEventListener("touchmove", onInteraction);
    };
  }, [roomCode, token]);
}
