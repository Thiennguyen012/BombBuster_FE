"use client";

import React, { useEffect, useState } from "react";
import CatanBoard from "../../../components/games/catan/CatanBoard";
import { useGameStore } from "../../../store/gameStore";
import { AVATARS } from "../../../lib/avatars";
import type { CatanView } from "../../../lib/games/catan/types";
import fixture from "../../../tests/unit/fixtures/catanView.json";
import fixtureExt from "../../../tests/unit/fixtures/catanViewExt.json";

const names = ["Bình", "An", "Chi", "Dũng", "Hà", "Khoa"];

/** Các tình huống dựng từ view thật (fixture sinh bởi PlayerView bên BE). */
function scenario(name: string): CatanView {
  const now = Date.now();
  // ?s=ext: bàn mở rộng 6 người, bạn đang ở lượt phụ (P2) của lượt đôi.
  const source = name === "ext" ? fixtureExt : fixture;
  const base = {
    ...structuredClone(source as unknown as CatanView),
    serverNow: now,
    phaseDeadline: now + 45000,
  };
  // Vài lần chơi lá phát triển để xem khung "Lá phát triển đã chơi".
  // Danh hiệu mẫu để xem icon trên thẻ người chơi.
  base.awards = { longestRoute: "p2", largestArmy: "p3" };
  base.log = [
    ...base.log,
    { seq: 9001, type: "PLAY_DEV", player: "p2", card: "KNIGHT" },
    // Công trình vừa xây trong lượt này (có quầng sáng trên bản đồ).
    { seq: 9004, type: "BUILD", player: "p1", piece: "ROAD", at: "E22" },
    { seq: 9005, type: "BUILD", player: "p1", piece: "SETTLEMENT", at: "V20" },
    { seq: 9002, type: "PLAY_DEV", player: "p1", card: "ROAD_BUILDING" },
    {
      seq: 9003,
      type: "PLAY_DEV",
      player: "p3",
      card: "INVENTION",
      gains: { WOOL: 1, ORE: 1 },
    },
  ];
  switch (name) {
    case "rollOrder":
      return {
        ...base,
        phase: "ROLL_ORDER",
        turn: { ...base.turn, dice: null },
        orderRoll: {
          round: 1,
          contenders: ["p1", "p2", "p3"],
          rolls: { p2: [4, 5] },
          history: [],
        },
        log: [
          ...base.log,
          {
            seq: 8000,
            type: "ORDER_ROLL",
            player: "p2",
            dice: [4, 5],
            total: 9,
            round: 1,
          },
        ],
        legal: {
          discard: 0,
          tradeWith: [],
          rollOrder: true,
        },
      };
    case "setup":
      return {
        ...base,
        phase: "SETUP_SETTLEMENT",
        turn: { ...base.turn, dice: null },
        legal: {
          discard: 0,
          tradeWith: [],
          setupVertices: base.board.vertices
            .map((v) => v.id)
            .filter((id) => !base.buildings[id])
            .slice(0, 20),
        },
      };
    case "discard":
      return {
        ...base,
        phase: "DISCARD",
        turn: { ...base.turn, dice: [3, 4] },
        me: base.me
          ? {
              ...base.me,
              hand: { BRICK: 2, WOOD: 3, WOOL: 2, WHEAT: 2, ORE: 0 },
            }
          : base.me,
        legal: {
          discard: 4,
          tradeWith: [],
        },
      };
    case "robber":
      return {
        ...base,
        phase: "MOVE_ROBBER",
        turn: { ...base.turn, dice: [3, 4] },
        legal: {
          discard: 0,
          tradeWith: [],
          robberHexes: base.board.hexes
            .map((h) => h.id)
            .filter((id) => id !== base.board.robberHex),
        },
      };
    case "steal":
      return {
        ...base,
        phase: "STEAL",
        turn: { ...base.turn, dice: [3, 4] },
        board: { ...base.board, robberHex: "H4" },
        stealCandidates: ["p2", "p3"],
        legal: { discard: 0, tradeWith: [], stealFrom: ["p2", "p3"] },
      };
    case "offer":
      return {
        ...base,
        trade: {
          id: "T1",
          from: "p1",
          to: "p2",
          status: "OPEN",
          expiresAt: null,
          fromCards: { BRICK: 1 },
          toCards: { WOOL: 1 },
          fromReady: false,
          toReady: true,
          rev: 2,
          chat: [
            {
              seq: 1,
              player: "p2",
              text: "Đổi 1 Len lấy 1 Gạch nhé?",
              at: now - 5000,
            },
          ],
        },
      };
    case "end":
      return {
        ...base,
        phase: "GAME_OVER",
        finished: true,
        winnerId: "p1",
        legal: null,
        ranking: [
          { playerId: "p1", vp: 10, vpCards: 1, status: "ACTIVE", order: 0 },
          { playerId: "p2", vp: 7, vpCards: 0, status: "ACTIVE", order: 1 },
          { playerId: "p3", vp: 4, vpCards: 0, status: "ACTIVE", order: 2 },
        ],
      };
    default:
      return base;
  }
}

export default function CatanPreview() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const state = scenario(params.get("s") ?? "main");
    useGameStore.setState({
      playerId: "p1",
      gameType: "catan",
      screen: "game",
      genericState: state,
      version: 1,
      error: null,
      room: {
        roomId: 1,
        code: "K7H2",
        hostId: "p1",
        gameType: "catan",
        players: state.order.map((id) => ({
          id,
          nickname: names[Number(id.slice(1)) - 1] ?? id,
          // Avatar mẫu (người thứ 2 để trống để thấy kiểu chữ cái).
          avatar:
            id === "p2"
              ? null
              : (AVATARS[(Number(id.slice(1)) * 3) % (AVATARS.length || 1)]
                  ?.id ?? null),
          ready: true,
        })),
        gameId: 1,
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
      <CatanBoard />
      {/* Chỉ ở trang xem thử: giả một lần tung mới để xem hiệu ứng xúc xắc. */}
      <button
        type="button"
        data-testid="dev-roll"
        className="fixed bottom-3 left-3 z-[200] rounded-lg bg-amber-400 px-3 py-1.5 text-sm font-bold text-slate-900"
        onClick={() => {
          const view = useGameStore.getState().genericState as CatanView;
          const d = () => 1 + Math.floor(Math.random() * 6);
          const dice: [number, number] = [d(), d()];
          const me = view.me
            ? {
                ...view.me,
                hand: {
                  ...view.me.hand,
                  WHEAT: view.me.hand.WHEAT + 1,
                  ORE: view.me.hand.ORE + 2,
                },
              }
            : view.me;
          useGameStore.setState({
            genericState: {
              ...view,
              me,
              log: [
                ...view.log,
                {
                  seq: 9000 + view.turn.number,
                  type: "ROLL",
                  player: view.turn.playerId,
                  dice,
                  total: dice[0] + dice[1],
                },
                {
                  seq: 9500 + view.turn.number,
                  type: "PRODUCE",
                  gains: { p1: { WHEAT: 1, ORE: 2 }, p2: { WOOD: 1 } },
                },
              ],
              turn: {
                ...view.turn,
                number: view.turn.number + 1,
                dice,
              },
            },
          });
        }}
      >
        Tung thử
      </button>
      {/* Giả một người vừa chơi lá phát triển để xem lá bật lên giữa màn hình. */}
      <button
        type="button"
        data-testid="dev-play"
        className="fixed bottom-3 left-28 z-[200] rounded-lg bg-sky-400 px-3 py-1.5 text-sm font-bold text-slate-900"
        onClick={() => {
          const view = useGameStore.getState().genericState as CatanView;
          const cards = ["KNIGHT", "MONOPOLY", "INVENTION", "ROAD_BUILDING"];
          const seq = Math.max(0, ...view.log.map((e) => e.seq)) + 1;
          useGameStore.setState({
            genericState: {
              ...view,
              log: [
                ...view.log,
                {
                  seq,
                  type: "PLAY_DEV",
                  player: "p2",
                  card: cards[seq % cards.length],
                  resource: "WOOL",
                  count: 3,
                  gains: { WOOD: 1, ORE: 1 },
                },
              ],
            },
          });
        }}
      >
        Chơi lá thử
      </button>
      {/* Giả lượt tung chọn người đi trước (cảnh ?s=rollOrder): người chưa tung kế tiếp tung;
          đủ vòng thì chốt người cao nhất (hoà thì tung lại). */}
      <button
        type="button"
        data-testid="dev-order-roll"
        className="fixed bottom-3 left-56 z-[200] rounded-lg bg-emerald-400 px-3 py-1.5 text-sm font-bold text-slate-900"
        onClick={() => {
          const view = useGameStore.getState().genericState as CatanView;
          const order = view.orderRoll;
          if (view.phase !== "ROLL_ORDER" || !order) return;
          const roller = order.contenders.find((id) => !order.rolls[id]);
          if (!roller) return;
          const d = () => 1 + Math.floor(Math.random() * 6);
          const dice: [number, number] = [d(), d()];
          let seq = Math.max(0, ...view.log.map((e) => e.seq)) + 1;
          const rolls = { ...order.rolls, [roller]: dice };
          const log = [
            ...view.log,
            {
              seq,
              type: "ORDER_ROLL",
              player: roller,
              dice,
              total: dice[0] + dice[1],
              round: order.round,
            },
          ];
          const lastOrderRoll = { seq, player: roller, dice };
          const waiting = order.contenders.find((id) => !rolls[id]);
          if (waiting) {
            useGameStore.setState({
              genericState: {
                ...view,
                log,
                lastOrderRoll,
                orderRoll: { ...order, rolls },
                turn: { ...view.turn, playerId: waiting, dice: null },
                legal: { ...view.legal!, rollOrder: waiting === view.you },
              },
            });
            return;
          }
          const total = (id: string) => rolls[id][0] + rolls[id][1];
          const best = Math.max(...order.contenders.map(total));
          const tied = order.contenders.filter((id) => total(id) === best);
          if (tied.length > 1) {
            log.push({
              seq: ++seq,
              type: "ORDER_TIE",
              round: order.round + 1,
              tied,
              best,
            } as never);
            useGameStore.setState({
              genericState: {
                ...view,
                log,
                lastOrderRoll,
                orderRoll: {
                  round: order.round + 1,
                  contenders: tied,
                  rolls: {},
                  history: [...order.history, rolls],
                },
                turn: { ...view.turn, playerId: tied[0], dice: null },
                legal: { ...view.legal!, rollOrder: tied[0] === view.you },
              },
            });
            return;
          }
          log.push({
            seq: ++seq,
            type: "START",
            order: view.order,
            winner: tied[0],
            rolls: [],
          } as never);
          useGameStore.setState({
            genericState: {
              ...view,
              log,
              lastOrderRoll,
              phase: "SETUP_SETTLEMENT",
              orderRoll: null,
              turn: { ...view.turn, playerId: tied[0], dice: null },
              legal: { discard: 0, tradeWith: [], setupVertices: [] },
            },
          });
        }}
      >
        Tung chọn lượt
      </button>
    </main>
  );
}
