"use client";

import React, { useEffect, useState } from "react";
import "../../../components/voice.css";
import SideEffectBoard from "../../../components/games/side-effect/SideEffectBoard";
import { useGameStore } from "../../../store/gameStore";
import {
  MOCK_IDS,
  MOCK_NAMES,
  MOCK_SCENARIOS,
  mockFollowUp,
  mockReduce,
  mockView,
} from "../../../lib/games/side-effect/mock";
import type { SEView } from "../../../lib/games/side-effect/types";

/** Trang xem thử: ?mock=2|4|6|8 chọn số người, ?s= chọn tình huống; action chạy trên mock. */
export default function SePreview() {
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState({ n: 4, s: "main" });
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const n = Math.min(
      8,
      Math.max(2, Number(params.get("mock") ?? params.get("n")) || 4),
    );
    const s = params.get("s") ?? "main";
    const state = mockView(n, s);
    sessionStorage.clear();
    const current = () => useGameStore.getState().genericState as SEView;
    useGameStore.setState({
      playerId: "p1",
      gameType: "side-effect",
      screen: "game",
      genericState: state,
      version: 5,
      error: null,
      room: {
        roomId: 1,
        code: "A3F9",
        hostId: "p1",
        gameType: "side-effect",
        players: MOCK_IDS.slice(0, n).map((id, i) => ({
          id,
          nickname: MOCK_NAMES[i],
          avatar: null,
          ready: true,
        })),
        gameId: 9,
      } as never,
      performGameAction: async (action) => {
        useGameStore.setState({
          genericState: mockReduce(current(), action as never),
        });
      },
      fetchGameState: async () => undefined,
      fetchRoom: async () => undefined,
      returnToRoom: () => undefined,
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInfo({ n, s });
    setReady(true);
    const timer = window.setTimeout(() => {
      const next = mockFollowUp(s, current());
      if (next) useGameStore.setState({ genericState: next });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);
  if (!ready) return null;
  return (
    <main className="flex w-full flex-1 flex-col">
      <SideEffectBoard />
      <nav
        className="fixed bottom-1 left-1 z-[99] flex gap-1 text-[10px] opacity-60 hover:opacity-100 phone:hidden"
        aria-label="Tình huống mẫu"
      >
        {[2, 4, 6, 8].map((n) => (
          <a
            key={n}
            className={`rounded px-1.5 py-0.5 ${n === info.n ? "bg-teal-700" : "bg-slate-800"}`}
            href={`?mock=${n}&s=${info.s}`}
          >
            {n}
          </a>
        ))}
        {MOCK_SCENARIOS.map((s) => (
          <a
            key={s}
            className={`rounded px-1.5 py-0.5 ${s === info.s ? "bg-teal-700" : "bg-slate-800"}`}
            href={`?mock=${info.n}&s=${s}`}
          >
            {s}
          </a>
        ))}
      </nav>
    </main>
  );
}
