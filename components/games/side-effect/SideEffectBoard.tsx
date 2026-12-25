"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useGameStore } from "../../../store/gameStore";
import {
  CARD_BACK_IMAGE,
  cardImage,
  cardTitle,
  diseaseName,
  diseaseOf,
  kindOf,
} from "../../../lib/games/side-effect/cards";
import { tableLayout } from "../../../lib/games/side-effect/seatLayout";
import {
  diseaseAction,
  hasAnyTarget,
  isDiseaseTarget,
  isHandTarget,
  isMedicineTarget,
  isPlayerTarget,
} from "../../../lib/games/side-effect/targets";
import { describeLog, seError } from "../../../lib/games/side-effect/text";
import type {
  SEConditionEntry,
  SELogEntry,
  SEView,
} from "../../../lib/games/side-effect/types";
import {
  useSideEffectsGame,
  type SEAction,
} from "../../../lib/games/side-effect/useSideEffectsGame";
import {
  AlertBanner,
  ConfirmLeaveDialog,
  DisconnectPauseOverlay,
} from "../../ui/GameDialogs";
import GameShell from "../../ui/GameShell";
import type { StackMark } from "./Condition";
import { cardBoxAt, flyCard, rectOf, type Box } from "./flights";
import type { HandCardState } from "./Hand";
import { CardZoom, LogDialog, SeatSheet, WinScreen } from "./Overlays";
import { DiscardModal, PenaltyModal } from "./PenaltyModal";
import { parseMarks, type SeatHandlers } from "./Seat";
import SeRules from "./SeRules";
import {
  SideEffectsTable,
  seatOrder,
  type SeatTargets,
} from "./SideEffectsTable";
import { TurnControls } from "./TurnHud";
import "./se.css";

export const SE_TITLE = "Phòng Khám Loạn";

export default function SideEffectBoard() {
  const game = useSideEffectsGame();
  if (!game.view) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-slate-300">
        Đang tải bàn chơi...
      </div>
    );
  }
  return <Board game={game} view={game.view} />;
}

type Game = ReturnType<typeof useSideEffectsGame>;

/** Giờ server ước lượng (bù lệch đồng hồ) + hỏi lại state khi có mốc quá hạn. */
function useServerClock(view: SEView, fetchGameState: () => Promise<void>) {
  const [serverNow, setServerNow] = useState(view.serverNow);
  const anchor = useRef({ server: view.serverNow, local: 0 });
  useEffect(() => {
    anchor.current = { server: view.serverNow, local: Date.now() };
  }, [view.serverNow]);
  useEffect(() => {
    const timer = setInterval(
      () =>
        setServerNow(
          anchor.current.server + (Date.now() - anchor.current.local),
        ),
      250,
    );
    return () => clearInterval(timer);
  }, []);
  const next = view.phaseDeadline;
  const overdue = next !== null && serverNow >= next + 150;
  // Server xử lý hết giờ khi có người hỏi state: quá hạn thì hỏi lại mỗi giây.
  useEffect(() => {
    if (!overdue || view.finished) return;
    void fetchGameState();
    const timer = setInterval(() => void fetchGameState(), 1000);
    return () => clearInterval(timer);
  }, [overdue, view.finished, fetchGameState]);
  return serverNow;
}

/** Kích thước khu bàn (theo dõi bằng ResizeObserver). */
function useSize(ref: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ width: 1280, height: 680 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width > 0 && height > 0) {
        setSize((s) =>
          Math.abs(s.width - width) < 1 && Math.abs(s.height - height) < 1
            ? s
            : { width, height },
        );
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

const subscribeHover = (cb: () => void) => {
  const mq = window.matchMedia?.("(hover: none)");
  mq?.addEventListener?.("change", cb);
  return () => mq?.removeEventListener?.("change", cb);
};
/** Màn cảm ứng không có hover: chạm lần 1 phóng to, lần 2 chọn. */
const useTouch = () =>
  useSyncExternalStore(
    subscribeHover,
    () => !!window.matchMedia?.("(hover: none)").matches,
    () => false,
  );

const PENALTY_SECONDS: Record<string, number> = {
  REVEAL_HAND_TAKE_1: 20,
  STEAL_RANDOM_3: 10,
  DISCARD_3_OR_HAND: 5,
};

/** Loại log không cần toast (đã thấy trên thanh lượt). */
const QUIET_LOG = new Set(["TURN", "END_TURN"]);

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Board({ game, view }: { game: Game; view: SEView }) {
  const {
    send,
    names,
    roomCode,
    disconnected,
    error,
    clearError,
    fetchGameState,
    fetchRoom,
    returnToRoom,
    leaveRoom,
  } = game;
  const tableRef = useRef<HTMLDivElement | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const size = useSize(tableRef);
  const touch = useTouch();
  const serverNow = useServerClock(view, fetchGameState);

  const [selected, setSelected] = useState<string | null>(null);
  // Chẩn Đoán Sai: đã chọn Bệnh Lý trong Thể Trạng, chờ chọn Bệnh Lý trên tay.
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const [zoom, setZoom] = useState<{ cards: string[]; box: Box } | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [resultSeen, setResultSeen] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const lastSeq = view.log.at(-1)?.seq ?? 0;
  const [seenSeq, setSeenSeq] = useState(lastSeq);

  const nameOf = useCallback(
    (id: string | null | undefined) =>
      id ? (id === view.you ? "Bạn" : (names[id] ?? "Người chơi")) : "",
    [names, view.you],
  );
  const order = useMemo(() => seatOrder(view), [view]);
  const layout = useMemo(
    () => tableLayout(order.length, size),
    [order.length, size],
  );
  const paused = disconnected.length > 0 && !view.finished;
  const myTurn = view.turn.playerId === view.you && !view.finished;
  const canPlay =
    myTurn &&
    !paused &&
    view.phase === "MAIN" &&
    view.turn.played < 2 &&
    !view.turn.blocked;
  const pending = view.pending;
  const remaining =
    view.phaseDeadline === null
      ? null
      : Math.max(0, Math.ceil((view.phaseDeadline - serverNow) / 1000));
  const ringTotal = Math.max(
    remaining ?? 0,
    view.phase === "RESOLVE_PENALTY" && pending
      ? (PENALTY_SECONDS[pending.type] ?? 20)
      : view.phase === "DISCARD_EXCESS"
        ? 15
        : view.options.turnSeconds || 60,
  );

  // Lá đã chọn không còn trên tay hoặc hết quyền đánh: bỏ chọn.
  const activeSelected =
    selected && canPlay && view.hand.includes(selected) ? selected : null;
  const activeSwap =
    activeSelected && kindOf(activeSelected) === "MISDIAGNOSIS"
      ? swapFrom
      : null;
  const kind = activeSelected ? kindOf(activeSelected) : null;
  const key = activeSelected ? diseaseOf(activeSelected) : null;
  const shownHidden = hidden && view.hand.includes(hidden) ? hidden : null;

  // Thông báo: log mới và thông báo riêng (nhận / mất lá) hiện thành toast ở góc.
  if (lastSeq !== seenSeq) {
    setSeenSeq(lastSeq);
    const lower = (id: string | null | undefined) =>
      id === view.you ? "bạn" : nameOf(id);
    const fresh = [
      ...view.log
        .filter((e) => e.seq > seenSeq && !QUIET_LOG.has(e.type))
        .map((e) => ({
          id: e.seq * 10,
          text: capitalize(describeLog(e, lower)),
        })),
      ...view.notices.map((n, i) => ({
        id: lastSeq * 10 + 1 + i,
        text:
          n.type === "RECEIVED"
            ? `Bạn nhận ${n.cardIds.length} lá từ ${nameOf(n.from)}: ${n.cardIds.map(cardTitle).join(", ")}`
            : `${nameOf(n.to)} lấy của bạn ${n.cardIds.length} lá: ${n.cardIds.map(cardTitle).join(", ")}`,
      })),
    ];
    if (fresh.length) setToasts((t) => [...t, ...fresh].slice(-4));
  }
  useEffect(() => {
    if (!toasts.length) return;
    const timer = setTimeout(() => setToasts((t) => t.slice(1)), 4500);
    return () => clearTimeout(timer);
  }, [toasts]);
  // Lá đang bay mà server từ chối: hiện lại sau một lúc.
  useEffect(() => {
    if (!hidden) return;
    const timer = setTimeout(() => setHidden(null), 1600);
    return () => clearTimeout(timer);
  }, [hidden, error]);

  // ---- Hoạt ảnh -------------------------------------------------------------------------
  const rects = useRef(new Map<string, Box>());
  const prev = useRef({ seq: lastSeq, view });

  const flyBetween = useCallback(
    (
      src: string,
      fromId: string,
      toId: string,
      { delay = 0, useOld = false }: { delay?: number; useOld?: boolean } = {},
    ) => {
      const root = tableRef.current;
      if (!root) return;
      const find = (id: string) =>
        rectOf(root.querySelector(`[data-fly-id="${id}"]`));
      const from = useOld ? (rects.current.get(fromId) ?? null) : find(fromId);
      const to = find(toId);
      if (!from || !to) return;
      const sizeOf = (id: string): [number, number] =>
        id === "hand"
          ? [layout.card.hand.w, layout.card.hand.h]
          : id.startsWith("pile")
            ? [layout.card.pile.w, layout.card.pile.h]
            : [layout.card.cond.w, layout.card.cond.h];
      const fromBox = fromId.startsWith("hand:")
        ? from
        : cardBoxAt(from, ...sizeOf(fromId));
      flyCard(layerRef.current, src, fromBox, cardBoxAt(to, ...sizeOf(toId)), {
        delay,
      });
    },
    [layout],
  );

  useLayoutEffect(() => {
    const before = prev.current;
    prev.current = { seq: lastSeq, view };
    if (lastSeq <= before.seq) return;
    const fresh = view.log.filter((e) => e.seq > before.seq);
    if (fresh.length > 12) return;
    const at = (id: unknown) =>
      id === view.you ? "hand" : `seat:${String(id)}`;
    let delay = 0;
    const backs = (count: number, from: string, to: string) => {
      for (let i = 0; i < count; i++) {
        flyBetween(CARD_BACK_IMAGE, from, to, { delay });
        delay += 110;
      }
    };
    for (const e of fresh as SELogEntry[]) {
      const mine = e.player === view.you;
      switch (e.type) {
        case "TURN":
          backs(Number(e.drew ?? 0), "pile:draw", at(e.player));
          break;
        case "STEAL":
        case "TAKE":
          backs(Number(e.count ?? 0), at(e.target), at(e.player));
          break;
        case "GIVE":
          if (!mine)
            flyBetween(
              cardImage(`DIS_${e.disease}_01`),
              at(e.player),
              at(e.target),
              { delay },
            );
          break;
        case "MEDICINE": {
          if (mine) break;
          const owner = view.players.find(
            (p) => p.id === (e.target ?? e.player),
          );
          const entry = owner?.condition.find((c) => c.key === e.disease);
          flyBetween(
            cardImage(`MED_${e.disease}_01`),
            at(e.player),
            entry ? `stack:${entry.cardId}` : at(e.target ?? e.player),
            { delay },
          );
          break;
        }
        case "THERAPY":
        case "SYMPTOM":
        case "RESISTANCE":
        case "MISDIAGNOSIS":
          if (!mine)
            flyBetween(
              cardImage(`${e.type}_01`),
              at(e.player),
              e.target ? at(e.target) : "pile:discard",
              { delay },
            );
          break;
        case "MEDICINES_LOST": {
          const victim = before.view.players.find((p) => p.id === e.player);
          for (const c of victim?.condition ?? []) {
            if (!c.medicine) continue;
            flyBetween(
              cardImage(c.medicine),
              `med:${c.medicine}`,
              "pile:discard",
              { delay, useOld: true },
            );
            delay += 120;
          }
          break;
        }
        case "TREMORS":
          if (mine && !e.inTime && tableRef.current) {
            const el = tableRef.current;
            el.classList.add("is-shaking");
            window.setTimeout(() => el.classList.remove("is-shaking"), 650);
          }
          break;
      }
    }
  }, [lastSeq, view, flyBetween]);

  // Ghi lại vị trí mọi phần tử bay được (sau hiệu ứng log, để lần sau còn vị trí cũ).
  useLayoutEffect(() => {
    const map = new Map<string, Box>();
    tableRef.current?.querySelectorAll("[data-fly-id]").forEach((el) => {
      const box = rectOf(el);
      if (box) map.set(el.getAttribute("data-fly-id")!, box);
    });
    rects.current = map;
  });

  // ---- Đánh bài -----------------------------------------------------------------------
  const act = (payload: SEAction, flight?: { card: string; to: string }) => {
    setSelected(null);
    setSwapFrom(null);
    setZoom(null);
    if (flight) {
      flyBetween(cardImage(flight.card), `hand:${flight.card}`, flight.to);
      setHidden(flight.card);
    }
    void send(payload);
  };

  const ownerOf = (id: string) => view.players.find((p) => p.id === id)!;
  const handlerImpl = {
    onPickStack: (pid: string, entry: SEConditionEntry) => {
      const owner = ownerOf(pid);
      if (
        !activeSelected ||
        !isDiseaseTarget(view, activeSelected, owner, entry, activeSwap)
      )
        return;
      if (kind === "MISDIAGNOSIS") {
        setSwapFrom(entry.cardId);
        return;
      }
      const action = diseaseAction(view, activeSelected, owner, entry);
      if (action)
        act(action, { card: activeSelected, to: `stack:${entry.cardId}` });
    },
    onPickMedicine: (pid: string, entry: SEConditionEntry) => {
      const owner = ownerOf(pid);
      if (
        !activeSelected ||
        !entry.medicine ||
        !isMedicineTarget(view, activeSelected, owner)
      )
        return;
      act(
        {
          type: "PLAY_RESISTANCE",
          cardId: activeSelected,
          targetId: pid,
          medicineCardId: entry.medicine,
        },
        { card: activeSelected, to: `med:${entry.medicine}` },
      );
    },
    onGive: (pid: string) => {
      if (
        !activeSelected ||
        !isPlayerTarget(view, activeSelected, ownerOf(pid))
      )
        return;
      act(
        { type: "GIVE_DISEASE", cardId: activeSelected, targetId: pid },
        { card: activeSelected, to: `seat:${pid}` },
      );
    },
    onOpen: (pid: string) => setSheet(pid),
    onZoom: (cards: string[] | null, el?: HTMLElement) => {
      const box = el ? rectOf(el) : null;
      setZoom(cards && box ? { cards, box } : null);
    },
  };
  // Callback ổn định cho các ghế (memo), luôn gọi bản mới nhất.
  const latest = useRef(handlerImpl);
  useLayoutEffect(() => {
    latest.current = handlerImpl;
  });
  const handlers = useMemo<SeatHandlers>(
    () => ({
      onPickStack: (pid, entry) => latest.current.onPickStack(pid, entry),
      onPickMedicine: (pid, entry) => latest.current.onPickMedicine(pid, entry),
      onGive: (pid) => latest.current.onGive(pid),
      onOpen: (pid) => latest.current.onOpen(pid),
      onZoom: (cards, el) => latest.current.onZoom(cards, el),
      dropProps: (onDrop) => ({
        onDragOver: (e: React.DragEvent) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
        },
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          onDrop();
        },
      }),
    }),
    [],
  );

  const onHandPick = (cardId: string) => {
    if (
      activeSelected &&
      activeSwap &&
      isHandTarget(view, activeSelected, activeSwap, cardId)
    ) {
      act(
        {
          type: "PLAY_MISDIAGNOSIS",
          cardId: activeSelected,
          conditionCardId: activeSwap,
          handDiseaseCardId: cardId,
        },
        { card: activeSelected, to: `stack:${activeSwap}` },
      );
      return;
    }
    if (!canPlay) return;
    setSwapFrom(null);
    setSelected(activeSelected === cardId ? null : cardId);
  };
  const onDragPick = (cardId: string) => {
    if (!canPlay) return;
    setSwapFrom(null);
    setSelected(cardId);
  };

  // ---- Tô sáng mục tiêu ----------------------------------------------------------------
  const targets: Record<string, SeatTargets> = {};
  for (const p of view.players) {
    const marks = p.condition
      .map((entry): [string, StackMark] => {
        if (activeSwap === entry.cardId && p.id === view.you) {
          return [entry.cardId, "swap"];
        }
        if (!isDiseaseTarget(view, activeSelected, p, entry, activeSwap)) {
          return [entry.cardId, null];
        }
        return [entry.cardId, kind === "SYMPTOM" ? "symptom" : "target"];
      })
      .filter(([, m]) => m)
      .map(([id, m]) => `${id}:${m}`)
      .join(",");
    targets[p.id] = {
      marks,
      medicine: isMedicineTarget(view, activeSelected, p),
      give: isPlayerTarget(view, activeSelected, p),
    };
  }

  const handCards: HandCardState[] = view.hand.map((id) => {
    const target = isHandTarget(view, activeSelected, activeSwap, id);
    const playable = canPlay && hasAnyTarget(view, id);
    return {
      id,
      selectable: target || (playable && !activeSwap),
      dim: activeSwap ? !target && id !== activeSelected : canPlay && !playable,
      target,
      selected: id === activeSelected,
    };
  });

  const baseNote = view.finished
    ? null
    : myTurn && view.turn.blocked
      ? "Bất Lực: lượt này không được đánh bài"
      : myTurn && view.turn.played >= 2
        ? "Đã đánh 2/2 lá"
        : !myTurn
          ? "Chưa tới lượt bạn · chỉ xem"
          : null;

  // Đang chọn lá: nhắc mục tiêu ngay trên tay bài (không còn khung gợi ý giữa bàn).
  const pickHint = (() => {
    if (!activeSelected) return null;
    switch (kind) {
      case "MEDICINE":
        return `Chọn ${diseaseName(key)} chưa điều trị của bạn`;
      case "DISEASE":
        return `Chọn người đang dễ nhiễm ${diseaseName(key)}`;
      case "THERAPY":
        return "Chọn Bệnh Lý của bạn để loại bỏ (trừ Chứng Run)";
      case "SYMPTOM":
        return "Chọn Bệnh Lý chưa điều trị của người khác";
      case "MISDIAGNOSIS":
        return activeSwap
          ? "Chọn Bệnh Lý trên tay để đổi vào"
          : "Chọn Bệnh Lý chưa điều trị của bạn để đổi ra";
      case "RESISTANCE":
        return "Chọn lá Thuốc của người khác để loại bỏ";
      default:
        return null;
    }
  })();
  // Điện thoại: không hiện gợi ý chọn mục tiêu (viền sáng là đủ), đỡ rối mắt.
  const handNote = layout.compact ? baseNote : (pickHint ?? baseNote);

  // Người đang phải thao tác: đồng hồ hiện trong khung tên của họ.
  const actorId = view.finished
    ? null
    : pending
      ? pending.type === "DISCARD_3_OR_HAND"
        ? pending.victim
        : pending.attacker
      : view.turn.playerId;
  const timer = {
    remaining: paused ? null : remaining,
    total: ringTotal,
    played: pending ? null : view.turn.played,
  };

  const sheetPlayer = view.players.find((p) => p.id === sheet) ?? null;
  const winner = view.players.find((p) => p.id === view.winnerId) ?? null;

  const controls = (
    <TurnControls
      canEnd={myTurn && view.phase === "MAIN" && !paused}
      compact={layout.compact}
      onEnd={() => act({ type: "END_TURN" })}
    />
  );

  return (
    <GameShell
      testId="se-board"
      title={SE_TITLE}
      subtitle={`Phòng #${roomCode} · ${view.players.length} người`}
      rules={<SeRules />}
      onLeave={view.finished ? undefined : () => setConfirmLeave(true)}
    >
      {error && (
        <div className="fixed left-16 right-4 top-3 z-[90] mx-auto max-w-xl">
          <AlertBanner
            message={seError(error)}
            onClose={clearError}
            autoDismissMs={5000}
          />
        </div>
      )}

      <div
        className="se-table-wrap"
        onKeyDown={(e) => {
          if (e.key === "Escape" && (selected || swapFrom)) {
            setSelected(null);
            setSwapFrom(null);
          }
        }}
      >
        <SideEffectsTable
          tableRef={tableRef}
          layout={layout}
          view={view}
          order={order}
          nameOf={nameOf}
          targets={targets}
          handlers={handlers}
          hand={handCards}
          hidden={shownHidden}
          handNote={handNote}
          touch={touch}
          controls={controls}
          actorId={actorId}
          timer={timer}
          onHandPick={onHandPick}
          onDragPick={onDragPick}
        />
      </div>
      <div ref={layerRef} className="se-fly-layer" aria-hidden="true" />

      {zoom && <CardZoom cards={zoom.cards} box={zoom.box} />}

      {toasts.length > 0 && (
        <div className="se-toasts" role="status">
          {toasts.map((t) => (
            <p key={t.id}>{t.text}</p>
          ))}
        </div>
      )}

      {pending && !paused && (
        <PenaltyModal
          key={`${pending.type}-${pending.victim}-${lastSeq}`}
          pending={pending}
          you={view.you}
          hand={view.hand}
          victimName={nameOf(pending.victim)}
          remaining={remaining}
          onTake={(cardId) => void send({ type: "RESOLVE_TAKE", cardId })}
          onSteal={(count) => void send({ type: "RESOLVE_STEAL", count })}
          onTremors={(cardIds) =>
            void send({ type: "RESOLVE_TREMORS", cardIds })
          }
        />
      )}

      {view.phase === "DISCARD_EXCESS" && myTurn && !paused && (
        <DiscardModal
          key={view.hand.join(",")}
          hand={view.hand}
          remaining={remaining}
          onDiscard={(cardIds) => void send({ type: "DISCARD", cardIds })}
        />
      )}

      {sheetPlayer && layout.compact && (
        <SeatSheet
          player={sheetPlayer}
          name={nameOf(sheetPlayer.id)}
          isTurn={view.turn.playerId === sheetPlayer.id && !view.finished}
          card={{ w: 66, h: 110 }}
          marks={parseMarks(targets[sheetPlayer.id]?.marks ?? "")}
          medicineTarget={!!targets[sheetPlayer.id]?.medicine}
          giveTarget={!!targets[sheetPlayer.id]?.give}
          handlers={handlers}
          onClose={() => setSheet(null)}
        />
      )}

      {/* Nút Nhật ký ngay cạnh nút Cài đặt (cùng kiểu nút như các game khác). */}
      <button
        type="button"
        className="audio-settings-trigger se-log-btn"
        aria-label="Nhật ký ván"
        title="Nhật ký ván"
        aria-expanded={showLog}
        onClick={() => setShowLog(true)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M5 7h14M5 12h14M5 17h9"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      </button>
      {showLog && (
        <LogDialog
          log={view.log}
          describe={(e) => describeLog(e, nameOf)}
          onClose={() => setShowLog(false)}
        />
      )}

      {confirmLeave && !view.finished && (
        <ConfirmLeaveDialog
          message="Bạn bị loại khỏi ván này và rời phòng. Thể Trạng vào chồng bỏ, bài trên tay xáo vào chồng rút. Những người còn lại chơi tiếp."
          onCancel={() => setConfirmLeave(false)}
          onConfirm={async () => {
            await leaveRoom();
            return useGameStore.getState().screen === "lobby";
          }}
        />
      )}

      {paused && (
        <DisconnectPauseOverlay
          key={disconnected
            .map((p) => `${p.playerId}:${p.reconnectDeadline}`)
            .join("|")}
          variant="page"
          disconnectedPlayers={disconnected}
          onTimeoutReached={() => void fetchRoom()}
        />
      )}

      {view.finished && !resultSeen && (
        <WinScreen
          title={
            view.winnerId === view.you
              ? "Bạn đã khỏi bệnh!"
              : view.winnerId
                ? `${nameOf(view.winnerId)} khỏi bệnh và thắng`
                : "Ván kết thúc"
          }
          winner={winner}
          winnerName={nameOf(view.winnerId)}
          onView={() => setResultSeen(true)}
          onBack={() => returnToRoom()}
        />
      )}
      {view.finished && resultSeen && (
        <button
          type="button"
          className="se-btn se-btn-go se-back"
          onClick={() => returnToRoom()}
        >
          Về phòng chờ
        </button>
      )}
    </GameShell>
  );
}
