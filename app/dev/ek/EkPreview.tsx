"use client";

import React, { useEffect, useState } from "react";
import "../../../components/voice.css";
import ExplodingKittensBoard from "../../../components/games/exploding-kittens/ExplodingKittensBoard";
import { useGameStore } from "../../../store/gameStore";
import { AVATARS } from "../../../lib/avatars";
import {
  EK_DEFAULT_OPTIONS,
  type EKView,
} from "../../../lib/games/exploding-kittens/types";

const names = ["Thiện", "Hùng", "Lan", "Vy"];
const ids = ["p1", "p2", "p3", "p4"];

function scenario(name: string): EKView {
  const now = Date.now();
  const hand = [
    "DEFUSE_01",
    "NOPE_01",
    "ATTACK_01",
    "SKIP_01",
    "SEE_THE_FUTURE_01",
    "CAT_1_01",
    "CAT_1_02",
    "FAVOR_01",
  ];
  const base: EKView = {
    gameType: "exploding-kittens",
    phase: "TURN_ACTION",
    phaseDeadline: now + 32000,
    serverNow: now,
    options: EK_DEFAULT_OPTIONS,
    you: "p1",
    hand,
    peek: null,
    players: ids.map((id, seat) => ({
      id,
      seat,
      status: "ALIVE" as const,
      handCount: [8, 6, 5, 9][seat],
      graveyardCount: 0,
      killedBy: null,
      placement: null,
    })),
    turn: { playerId: "p1", turnsRemaining: 2, underAttack: true },
    drawCount: 23,
    kittensLeft: 3,
    discardPile: [
      "SKIP_02",
      "NOPE_02",
      "SHUFFLE_01",
      "CAT_2_01",
      "CAT_2_02",
      "FAVOR_02",
      "ATTACK_02",
    ],
    pending: null,
    log: [{ seq: 1, type: "TURN", by: "p1" }],
    notices: [],
    winnerId: null,
    finished: false,
  };
  switch (name) {
    case "nope":
      return {
        ...base,
        phase: "REACTION_WINDOW",
        phaseDeadline: now + 8000,
        hand: hand.filter((id) => id !== "ATTACK_01"),
        pending: {
          action: {
            kind: "CARD",
            card: "ATTACK",
            by: "p1",
            cardIds: ["ATTACK_01"],
            target: null,
            named: null,
          },
          nopeChain: [],
          passes: ["p2"],
          order: ["p2", "p3", "p4"],
          responder: "p3",
        },
      };
    case "react":
      return {
        ...base,
        phase: "REACTION_WINDOW",
        phaseDeadline: now + 8000,
        turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
        pending: {
          action: {
            kind: "CARD",
            card: "ATTACK",
            by: "p2",
            cardIds: ["ATTACK_03"],
            target: null,
            named: null,
          },
          nopeChain: [],
          passes: [],
          order: ["p1", "p3", "p4"],
          responder: "p1",
        },
      };
    case "big":
      return {
        ...base,
        hand: [
          ...hand,
          "SHUFFLE_01",
          "SHUFFLE_02",
          "SKIP_02",
          "CAT_1_03",
          "CAT_2_01",
          "CAT_3_01",
          "CAT_4_01",
          "CAT_5_01",
          "ATTACK_02",
        ],
      };
    case "win":
      return {
        ...base,
        phase: "GAME_OVER",
        finished: true,
        winnerId: "p1",
        players: base.players.map((p) =>
          p.id === "p1"
            ? { ...p, placement: 1 }
            : {
                ...p,
                status: "EXPLODED" as const,
                handCount: 0,
                placement: p.id === "p3" ? 2 : p.id === "p2" ? 3 : 4,
              },
        ),
      };
    case "favor":
      return {
        ...base,
        phase: "REACTION_WINDOW",
        phaseDeadline: now + 8000,
        turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
        pending: {
          action: {
            kind: "CARD",
            card: "FAVOR",
            by: "p2",
            cardIds: ["FAVOR_02"],
            target: "p4",
            named: null,
          },
          nopeChain: [],
          passes: [],
          order: ["p1", "p3", "p4"],
          responder: "p1",
        },
      };
    case "defuse":
      return {
        ...base,
        phase: "AWAITING_DEFUSE",
        phaseDeadline: now + 12000,
        pending: { defuse: { player: "p1" } },
        log: [
          { seq: 1, type: "TURN", by: "p1" },
          { seq: 2, type: "DRAW", by: "p1" },
          {
            seq: 3,
            type: "KITTEN_DRAWN",
            by: "p1",
            kitten: "EXPLODING_KITTEN_02",
          },
        ],
      };
    case "place":
      return {
        ...base,
        phase: "AWAITING_KITTEN_PLACEMENT",
        phaseDeadline: now + 12000,
        hand: hand.filter((id) => id !== "DEFUSE_01"),
        pending: { placement: { player: "p1", pileSize: 23 } },
      };
    case "other":
      return {
        ...base,
        phase: "AWAITING_DEFUSE",
        phaseDeadline: now + 12000,
        turn: { playerId: "p3", turnsRemaining: 1, underAttack: false },
        pending: { defuse: { player: "p3" } },
        log: [
          { seq: 1, type: "TURN", by: "p3" },
          {
            seq: 2,
            type: "KITTEN_DRAWN",
            by: "p3",
            kitten: "EXPLODING_KITTEN_03",
          },
        ],
      };
    case "peek":
      return {
        ...base,
        peek: ["CAT_3_01", "EXPLODING_KITTEN_01", "SKIP_03"],
      };
    case "boom":
      return {
        ...base,
        hand: [],
        turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
        players: base.players.map((p) =>
          p.id === "p1"
            ? {
                ...p,
                status: "EXPLODED" as const,
                handCount: 0,
                killedBy: "EXPLODING_KITTEN_01",
                placement: 4,
              }
            : p,
        ),
      };
    default:
      return base;
  }
}

export default function EkPreview() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const name = params.get("s") ?? "turn";
    // ?n=2|3: bớt người chơi để xem bố cục ghế ít người.
    const count = Math.min(4, Math.max(2, Number(params.get("n")) || 4));
    const state = scenario(name);
    state.players = state.players.slice(0, count);
    sessionStorage.clear();
    useGameStore.setState({
      playerId: "p1",
      gameType: "exploding-kittens",
      screen: "game",
      genericState: state,
      version: 5,
      error: null,
      room: {
        roomId: 1,
        code: "A3F9",
        hostId: "p1",
        gameType: "exploding-kittens",
        players: ids.slice(0, count).map((id, i) => ({
          id,
          nickname: names[i],
          // Avatar mẫu (người thứ 2 để trống để thấy kiểu chữ cái).
          avatar:
            i === 1
              ? null
              : (AVATARS[(i * 5 + 2) % (AVATARS.length || 1)]?.id ?? null),
          ready: true,
        })),
        gameId: 9,
      } as never,
      performGameAction: async () => undefined,
      fetchGameState: async () => undefined,
      fetchRoom: async () => undefined,
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(true);
  }, []);
  if (!ready) return null;
  return (
    <main className="flex w-full flex-1 flex-col justify-between py-6 phone:py-0">
      <ExplodingKittensBoard />
      <div className="comms-shell comms-game">
        {["🎙", "💬", "🔊"].map((icon) => (
          <button key={icon} type="button" className="comms-button">
            {icon}
          </button>
        ))}
      </div>
    </main>
  );
}
