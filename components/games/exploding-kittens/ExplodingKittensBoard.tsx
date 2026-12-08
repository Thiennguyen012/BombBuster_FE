"use client";

import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useGameStore } from "../../../store/gameStore";
import type { DisconnectedPlayer } from "../../../types/game";
import {
  cardName,
  cardType,
  NAMEABLE_TYPES,
  SOLO_PLAYABLE,
  sortHand,
} from "../../../lib/games/exploding-kittens/cards";
import {
  describeLog,
  ekError,
} from "../../../lib/games/exploding-kittens/text";
import type {
  EKPendingAction,
  EKPlayer,
  EKView,
} from "../../../lib/games/exploding-kittens/types";

/** Lá của một hành động vừa xong, còn nằm lại ở ô hành động trước khi bay xuống chồng bỏ. */
type Linger = {
  action: EKPendingAction;
  chain: { by: string; cardId: string }[];
};
/** Thời gian lá nằm lại ở ô hành động sau khi mọi người đã đồng ý. */
const LINGER_MS = 3000;
/** Lá Favor: thời gian nằm lại sau khi người bị chọn đã đưa bài. */
const FAVOR_GIVEN_MS = 1200;
import { CardBack, CardView, CardZoomLayer } from "./CardView";
import {
  AlertBanner,
  ConfirmLeaveDialog,
  DisconnectPauseOverlay,
  GameModal,
} from "../../ui/GameDialogs";
import GameShell, { SidePanel } from "../../ui/GameShell";
import ExplosionOverlay from "./ExplosionOverlay";
import EkRules from "./EkRules";
import DrawAnimation from "./DrawAnimation";
import KittenAlert from "./KittenAlert";
import "./ek.css";

const MAX_COMBO = 3;

/** Đồng hồ đếm ngược theo giờ server (bù lệch đồng hồ client) + kích hoạt tick khi quá hạn. */
function usePhaseClock(view: EKView, fetchGameState: () => Promise<void>) {
  // Ước lượng giờ server = giờ server ở lần nhận view gần nhất + thời gian đã trôi qua tại client.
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
      200,
    );
    return () => clearInterval(timer);
  }, []);
  const deadline = view.phaseDeadline;
  const remaining =
    deadline === null ? null : Math.max(0, deadline - serverNow);
  const overdue = deadline !== null && serverNow >= deadline + 150;
  // Server xử lý timeout khi có người hỏi state: quá hạn thì hỏi lại mỗi giây tới khi phase đổi.
  useEffect(() => {
    if (!overdue || view.phase === "GAME_OVER") return;
    void fetchGameState();
    const timer = setInterval(() => void fetchGameState(), 1000);
    return () => clearInterval(timer);
  }, [overdue, view.phase, fetchGameState]);
  return { remaining };
}

function TimerBar({
  remaining,
  total,
}: {
  remaining: number | null;
  total: number;
}) {
  if (remaining === null) return null;
  const pct = Math.max(0, Math.min(100, (remaining / total) * 100));
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-slate-700"
      role="progressbar"
      aria-valuenow={Math.ceil(remaining / 1000)}
      aria-valuemin={0}
      aria-label="Thời gian còn lại"
    >
      <div
        className={`h-full transition-[width] duration-200 ${pct < 30 ? "bg-red-500" : "bg-amber-400"}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function Modal({
  title,
  children,
  tone = "amber",
}: {
  title: string;
  children: React.ReactNode;
  tone?: "amber" | "red" | "emerald";
}) {
  return (
    <GameModal title={title} tone={tone}>
      {children}
    </GameModal>
  );
}

function PlacementPrompt({
  pileSize,
  remaining,
  total,
  onPlace,
}: {
  pileSize: number;
  remaining: number | null;
  total: number;
  onPlace: (position: number) => void;
}) {
  const [position, setPosition] = useState(0);
  const label =
    position === 0
      ? "Trên cùng (người sau rút ngay!)"
      : position === pileSize
        ? "Dưới cùng"
        : `Sâu ${position} lá`;
  return (
    <Modal title="Nhét Exploding Kitten trở lại chồng bài" tone="emerald">
      <p className="mb-3 text-sm text-slate-300">
        Chồng bài còn {pileSize} lá. Chỉ bạn biết vị trí này.
      </p>
      <input
        type="range"
        min={0}
        max={pileSize}
        value={position}
        onChange={(event) => setPosition(Number(event.target.value))}
        className="w-full accent-amber-400"
        aria-label="Vị trí đặt Exploding Kitten"
      />
      <p className="mt-2 font-bold text-amber-300">{label}</p>
      <div className="mt-4 flex justify-center gap-2">
        <button
          type="button"
          className="rounded-lg bg-slate-700 px-3 py-2 text-sm font-bold hover:bg-slate-600"
          onClick={() => setPosition(0)}
        >
          Trên cùng
        </button>
        <button
          type="button"
          className="rounded-lg bg-slate-700 px-3 py-2 text-sm font-bold hover:bg-slate-600"
          onClick={() => setPosition(pileSize)}
        >
          Dưới cùng
        </button>
        <button
          type="button"
          className="rounded-lg bg-slate-700 px-3 py-2 text-sm font-bold hover:bg-slate-600"
          onClick={() => onPlace(Math.floor(Math.random() * (pileSize + 1)))}
        >
          Ngẫu nhiên
        </button>
      </div>
      <button
        type="button"
        className="mt-4 w-full rounded-xl bg-emerald-500 px-4 py-3 font-black text-slate-950 hover:brightness-110"
        onClick={() => onPlace(position)}
      >
        ĐẶT Ở ĐÂY
      </button>
      <div className="mt-3">
        <TimerBar remaining={remaining} total={total} />
      </div>
    </Modal>
  );
}

const SEAT_COLORS = ["#2dd4bf", "#fbbf24", "#818cf8", "#f472b6", "#fb923c"];
const seatColor = (seat: number) => SEAT_COLORS[seat % SEAT_COLORS.length];

function Avatar({
  name,
  seat,
  size = 28,
}: {
  name: string;
  seat: number;
  size?: number;
}) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-black text-slate-950"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.45,
        backgroundColor: seatColor(seat),
      }}
      aria-hidden="true"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** Lá vừa được đánh bay từ tay (hoặc ghế người đánh) vào ô hành động. */
function SlotCard({
  cardId,
  by,
  you,
  transform,
  z,
}: {
  cardId: string;
  by: string;
  you: string;
  transform: string;
  z: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== "function") return;
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const origin = document.querySelector(
      by === you ? '[data-ek="hand"]' : `[data-testid="ek-seat-${by}"]`,
    );
    if (!origin || reduced) return;
    const from = origin.getBoundingClientRect();
    const to = el.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const animation = el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(0.6) ${transform}` },
        { transform },
      ],
      { duration: 520, easing: "cubic-bezier(.2,.8,.3,1)" },
    );
    return () => animation.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={ref}
      className="absolute inset-0"
      style={{ transform, zIndex: z }}
      data-slot-card={cardId}
    >
      <CardView cardId={cardId} size="fluidLg" />
    </div>
  );
}

/**
 * Ô "Hành động hiện tại" cạnh chồng rút / chồng bỏ: lá vừa đánh nằm ở đây, mỗi Nope đè lên
 * (nằm ngang, chồng lên lá trước). Người đang được hỏi bấm Đồng ý hoặc đánh Nope; hết vòng
 * không ai Nope thì hiệu ứng được áp dụng.
 */
function ActionSlot({
  view,
  nameOf,
  myNope,
  onNope,
  onPass,
  linger,
  flying,
  onLanded,
  waitingFavor,
}: {
  view: EKView;
  nameOf: (id: string | null | undefined) => string;
  myNope: string | undefined;
  onNope: () => void;
  onPass: () => void;
  linger: Linger | null;
  flying: boolean;
  onLanded: () => void;
  /** Người đang phải chọn lá đưa cho Favor (lá Favor còn nằm lại tới khi xong). */
  waitingFavor: string | null;
}) {
  const pending = view.pending;
  const live =
    view.phase === "REACTION_WINDOW" ? (pending?.action ?? null) : null;
  // Hành động đang chờ đồng ý, hoặc hành động vừa xong còn nằm lại vài giây.
  const action = live ?? linger?.action ?? null;
  const chain = live ? (pending?.nopeChain ?? []) : (linger?.chain ?? []);
  const done = !live && !!linger;
  const responder = live ? (pending?.responder ?? null) : null;
  const cancelled = chain.length % 2 === 1;
  const mine = action?.by === view.you;
  const myTurnToAct = !!live && responder === view.you;
  // Hết thời gian nằm lại: cả cụm lá bay xuống chồng bỏ rồi mới rời ô.
  const flyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!flying) return;
    const el = flyRef.current;
    const target =
      document.querySelector('[data-ek="discard-top"]') ??
      document.querySelector('[data-testid="ek-discard"]');
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el || !target || typeof el.animate !== "function" || reduced) {
      onLanded();
      return;
    }
    const from = el.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const animation = el.animate(
      [
        { transform: "none" },
        { transform: "translateY(-6%) scale(1.04)", offset: 0.2 },
        { transform: `translate(${dx}px, ${dy}px) rotate(10deg) scale(0.96)` },
      ],
      { duration: 650, easing: "cubic-bezier(.45,0,.2,1)", fill: "forwards" },
    );
    animation.onfinish = () => onLanded();
    return () => animation.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flying]);
  const cards = action?.cardIds ?? [];
  const mid = (cards.length - 1) / 2;
  return (
    <div
      className="flex w-[calc(var(--c,96px)*2)] flex-col items-center gap-1.5"
      data-ek="action-slot"
      data-testid="ek-action-slot"
    >
      <div
        className={`relative h-[calc(var(--c,96px)*1.68)] w-[calc(var(--c,96px)*1.2)] rounded-lg border-2 ${
          action
            ? cancelled
              ? "border-red-500/80 shadow-[0_0_22px_rgba(239,68,68,.45)]"
              : "border-amber-400/80 shadow-[0_0_22px_rgba(251,191,36,.4)]"
            : "border-dashed border-emerald-800"
        }`}
      >
        {!action && (
          <span className="absolute inset-0 flex items-center justify-center px-1 text-center text-xs text-emerald-200/70">
            Hành động
          </span>
        )}
        <div ref={flyRef} className="absolute inset-0" style={{ zIndex: 5 }}>
          {action &&
            cards.map((id, index) => (
              <SlotCard
                key={id}
                cardId={id}
                by={action.by}
                you={view.you}
                z={index}
                transform={`translateX(calc(var(--c, 96px) * ${(index - mid) * 0.3})) rotate(${(index - mid) * 4}deg)`}
              />
            ))}
          {action &&
            chain.map((nope, index) => (
              <SlotCard
                key={nope.cardId}
                cardId={nope.cardId}
                by={nope.by}
                you={view.you}
                z={20 + index}
                transform={`translate(calc(var(--c, 96px) * ${0.1 + index * 0.08}), calc(var(--c, 96px) * ${0.12 + index * 0.1})) rotate(${index % 2 === 0 ? 90 : 84}deg) scale(0.78)`}
              />
            ))}
        </div>
      </div>
      {action ? (
        <div
          className="flex w-full flex-col items-center gap-1 text-center"
          data-testid="ek-reaction"
        >
          <p className="text-[11px] font-black uppercase tracking-wide text-amber-300">
            {mine ? "BẠN" : nameOf(action.by).toUpperCase()} ĐÁNH{" "}
            {(action.kind === "COMBO"
              ? `${action.cardIds.length}× ${cardName(action.card)}`
              : cardName(action.card)
            ).toUpperCase()}
            {action.target ? ` → ${nameOf(action.target)}` : ""}
          </p>
          {done && waitingFavor ? (
            <p
              className="text-[11px] text-slate-300"
              data-testid="ek-reaction-done"
            >
              Chờ {nameOf(waitingFavor)} đưa bài…
            </p>
          ) : done ? (
            <p
              className={`text-[11px] font-bold ${cancelled ? "text-red-300" : "text-emerald-300"}`}
              data-testid="ek-reaction-done"
            >
              {cancelled ? "✕ Đã bị Nope" : "✔ Đã áp dụng"}
            </p>
          ) : myTurnToAct ? (
            <div className="flex gap-2">
              {myNope && (
                <button
                  type="button"
                  onClick={onNope}
                  aria-label="NOPE!"
                  title="Nope"
                  className="grid h-11 w-11 place-items-center rounded-xl bg-red-600 text-white shadow-lg hover:brightness-110"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-6 w-6"
                    aria-hidden="true"
                  >
                    <path
                      d="M6 6l12 12M18 6L6 18"
                      stroke="currentColor"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              )}
              <button
                type="button"
                onClick={onPass}
                aria-label="Đồng ý"
                title="Đồng ý"
                className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-500 text-white shadow-lg hover:brightness-110"
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
                  <path
                    d="M5 12.5l4.5 4.5L19 7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-slate-400">
              {responder ? `Chờ ${nameOf(responder)}…` : "Đang áp dụng…"}
            </p>
          )}
        </div>
      ) : (
        <span className="text-sm font-bold text-slate-200">
          Hành động hiện tại
        </span>
      )}
    </div>
  );
}

type Side = "top" | "left" | "right";

/**
 * Bài úp của đối thủ kiểu UNO: một hàng thẳng, các lá chồng nhẹ lên nhau (mỗi lá thật một lá,
 * tối đa 24). Phía trên: hàng nằm ngang; trái/phải: cả hàng nghiêng vào bàn.
 */
function BackFan({ count, side }: { count: number; side: Side }) {
  const n = Math.min(count, 24);
  if (n <= 0) return null;
  const step =
    n > 1
      ? Math.min(
          side === "top" ? 0.46 : 0.3,
          (side === "top" ? 3.2 : 1.8) / (n - 1),
        )
      : 0;
  const w = 0.66 + (n - 1) * step; // đơn vị --c
  const h = 0.92;
  const tilt = side === "top" ? 0 : side === "left" ? 90 : -90;
  const rad = (Math.abs(tilt) * Math.PI) / 180;
  const boxW = w * Math.cos(rad) + h * Math.sin(rad);
  const boxH = w * Math.sin(rad) + h * Math.cos(rad);
  const dim = (units: number) => `calc(var(--c, 96px) * ${units})`;
  return (
    <div
      className="relative shrink-0"
      style={
        {
          // Bài úp của đối thủ dùng cỡ riêng (--co), to hơn cỡ chung của bàn.
          "--c": "var(--co)",
          width: dim(boxW),
          height: dim(boxH),
        } as React.CSSProperties
      }
      aria-hidden="true"
      data-testid="ek-back-fan"
    >
      <div
        className="absolute left-1/2 top-1/2"
        style={{
          width: dim(w),
          height: dim(h),
          transform: `translate(-50%, -50%) rotate(${tilt}deg)`,
        }}
      >
        {Array.from({ length: n }).map((_, index) => (
          <div
            key={index}
            className="absolute top-0"
            style={{ left: dim(index * step), zIndex: index }}
          >
            <CardBack size="fluidSm" />
          </div>
        ))}
      </div>
    </div>
  );
}

function OpponentSeat({
  player,
  name,
  isTurn,
  isNext,
  turnsLeft,
  selectable,
  chosen,
  onPick,
  side,
  thinking,
}: {
  side: Side;
  /** Số giây còn lại nếu người này đang phải quyết định (đồng ý/Nope, đưa bài...). */
  thinking: number | null;
  player: EKPlayer;
  name: string;
  isTurn: boolean;
  isNext: boolean;
  turnsLeft: number;
  selectable: boolean;
  chosen: boolean;
  onPick: () => void;
}) {
  const dead = player.status !== "ALIVE";
  const Tag = selectable ? "button" : "div";
  const chip = dead
    ? player.status === "LEFT"
      ? "Đã rời bàn"
      : "Đã nổ"
    : thinking !== null
      ? `Đang suy nghĩ… ${thinking}s`
      : isTurn
        ? `Đang chơi${turnsLeft > 1 ? ` ×${turnsLeft}` : ""}`
        : isNext
          ? "Kế tiếp"
          : "Đang chờ";
  return (
    <Tag
      {...(selectable
        ? { type: "button" as const, onClick: onPick, "aria-pressed": chosen }
        : {})}
      className={`flex flex-col items-center gap-2 rounded-3xl p-2 text-center transition ${
        dead ? "opacity-50" : ""
      } ${chosen ? "ring-2 ring-emerald-400" : ""} ${
        selectable
          ? "cursor-pointer ring-2 ring-emerald-400/60 hover:bg-emerald-400/10"
          : ""
      }`}
      data-testid={`ek-seat-${player.id}`}
    >
      {/* Viên thông tin kiểu UNO: avatar + tên + số lá, sáng viền khi tới lượt */}
      <span
        className={`flex max-w-[220px] items-center gap-2 rounded-full border bg-black/55 py-1 pl-1 pr-3 ${
          dead
            ? "border-slate-700"
            : thinking !== null
              ? "animate-pulse border-fuchsia-400 shadow-[0_0_18px_rgba(232,121,249,.55)]"
              : isTurn
                ? "border-amber-400 shadow-[0_0_18px_rgba(251,191,36,.55)]"
                : isNext
                  ? "border-sky-400/70"
                  : "border-emerald-900/80"
        }`}
      >
        <Avatar name={name} seat={player.seat} size={36} />
        <span className="min-w-0 text-left">
          <span className="block truncate text-sm font-extrabold leading-tight text-white">
            {dead ? "💀 " : ""}
            {name}
          </span>
          <span
            className={`block text-[11px] font-bold leading-tight ${
              dead
                ? "text-red-300"
                : thinking !== null
                  ? "text-fuchsia-300"
                  : isTurn
                    ? "text-amber-300"
                    : isNext
                      ? "text-sky-300"
                      : "text-slate-400"
            }`}
            data-testid={thinking !== null ? "ek-thinking" : undefined}
          >
            {chip}
          </span>
        </span>
        {!dead && (
          <span
            className="ml-1 grid h-7 min-w-7 place-items-center rounded-full bg-slate-100 px-1 text-sm font-black text-slate-900"
            title={`${player.handCount} lá trên tay`}
          >
            {player.handCount}
          </span>
        )}
      </span>
      {!dead && <BackFan count={player.handCount} side={side} />}
    </Tag>
  );
}

/** Vòng đếm ngược tròn dùng trong khối "Lượt của ...". */
function TimerRing({
  remaining,
  total,
  small = false,
}: {
  remaining: number | null;
  total: number;
  small?: boolean;
}) {
  const pct =
    remaining === null ? 0 : Math.max(0, Math.min(1, remaining / total));
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  return (
    <span
      className={`relative grid shrink-0 place-items-center ${small ? "h-10 w-10" : "h-14 w-14"}`}
      role="timer"
      aria-label="Thời gian còn lại"
    >
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90">
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke="#3f2d12"
          strokeWidth="4"
        />
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke={pct < 0.3 ? "#ef4444" : "#fbbf24"}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - pct)}
        />
      </svg>
      <span
        className={`relative font-mono font-black text-white ${small ? "text-[11px]" : "text-sm"}`}
      >
        {remaining === null ? "–" : `${Math.ceil(remaining / 1000)}s`}
      </span>
    </span>
  );
}

/** Chia đối thủ ra các cạnh bàn (trái / trên / phải) theo số người. */
function seatLayout<T>(others: T[]): { left: T[]; top: T[]; right: T[] } {
  switch (others.length) {
    case 0:
      return { left: [], top: [], right: [] };
    case 1:
      return { left: [], top: others, right: [] };
    case 2:
      return { left: [others[0]], top: [], right: [others[1]] };
    case 3:
      return { left: [others[0]], top: [others[1]], right: [others[2]] };
    default:
      return {
        left: [others[0]],
        top: others.slice(1, -1),
        right: [others[others.length - 1]],
      };
  }
}

export default function ExplodingKittensBoard() {
  const view = useGameStore((state) => state.genericState) as EKView | null;
  const room = useGameStore((state) => state.room);
  const error = useGameStore((state) => state.error);
  const version = useGameStore((state) => state.version);
  const clearError = useGameStore((state) => state.clearError);
  const perform = useGameStore((state) => state.performGameAction);
  const fetchGameState = useGameStore((state) => state.fetchGameState);
  const returnToRoom = useGameStore((state) => state.returnToRoom);
  const leaveRoom = useGameStore((state) => state.leaveRoom);
  const fetchRoom = useGameStore((state) => state.fetchRoom);
  // Người đã rời phòng không còn trong room.players; giữ lại tên để log/bảng xếp hạng vẫn đọc được.
  const [knownNames, setKnownNames] = useState<Record<string, string>>({});
  const roomPlayers = room?.players ?? [];
  if (roomPlayers.some((p) => knownNames[p.id] !== p.nickname)) {
    setKnownNames({
      ...knownNames,
      ...Object.fromEntries(roomPlayers.map((p) => [p.id, p.nickname])),
    });
  }

  if (!view || view.gameType !== "exploding-kittens") {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-slate-300">
        Đang tải bàn chơi...
      </div>
    );
  }
  return (
    <Table
      view={view}
      nicknames={knownNames}
      roomCode={room?.code ?? ""}
      disconnected={room?.disconnectedPlayers ?? NO_DISCONNECTED}
      fetchRoom={fetchRoom}
      error={error}
      version={version}
      clearError={clearError}
      perform={perform}
      fetchGameState={fetchGameState}
      returnToRoom={returnToRoom}
      leaveRoom={leaveRoom}
    />
  );
}

const NO_DISCONNECTED: DisconnectedPlayer[] = [];

type TableProps = {
  view: EKView;
  roomCode: string;
  disconnected: DisconnectedPlayer[];
  fetchRoom: () => Promise<void>;
  nicknames: Record<string, string>;
  error: string | null;
  version: number;
  clearError: () => void;
  perform: (
    action: { type: string } & Record<string, unknown>,
  ) => Promise<void>;
  fetchGameState: () => Promise<void>;
  returnToRoom: (message?: string) => void;
  leaveRoom: () => Promise<void>;
};

function Table({
  view,
  roomCode,
  nicknames,
  disconnected,
  fetchRoom,
  error,
  version,
  clearError,
  perform,
  fetchGameState,
  returnToRoom,
  leaveRoom,
}: TableProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [named, setNamed] = useState("");
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  // Đã bấm ĐÁNH lá cần mục tiêu: chờ bấm vào đối thủ trên bàn.
  const [picking, setPicking] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);
  const { remaining } = usePhaseClock(view, fetchGameState);
  // Phát hiệu ứng xáo khi có mục log SHUFFLED mới (không phát lại lúc mở trang).
  const lastShuffle =
    [...view.log].reverse().find((entry) => entry.type === "SHUFFLED")?.seq ??
    0;
  const seenShuffle = useRef<number | null>(null);
  const [shuffleKey, setShuffleKey] = useState(0);
  useEffect(() => {
    if (seenShuffle.current === null) {
      seenShuffle.current = lastShuffle;
      return;
    }
    if (lastShuffle <= seenShuffle.current) return;
    seenShuffle.current = lastShuffle;
    setShuffleKey(lastShuffle);
    const done = setTimeout(() => setShuffleKey(0), 1300);
    return () => clearTimeout(done);
  }, [lastShuffle]);
  const gameId = useGameStore((state) => state.room?.gameId ?? null);

  const nameOf = (id: string | null | undefined) =>
    id ? (nicknames[id] ?? "Người chơi") : "Ai đó";
  const me = view.players.find((p) => p.id === view.you);
  const alive = me?.status === "ALIVE";
  const paused = disconnected.length > 0 && !view.finished;
  const hand = useMemo(() => sortHand(view.hand), [view.hand]);
  // Lá mới xuất hiện trong tay (so với lần render trước) được bật vào.
  const prevHand = useRef<string[] | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  // Lá vừa rút đang bay tới tay: ẩn tại chỗ cho tới khi hiệu ứng hạ cánh.
  const [hiding, setHiding] = useState<string[]>([]);
  useEffect(() => {
    const before = prevHand.current;
    prevHand.current = view.hand;
    if (before === null) return;
    const added = view.hand.filter((id) => !before.includes(id));
    if (added.length === 0) return;
    setFresh(added);
    // Không huỷ timer khi tay bài đổi tiếp: nếu không, lớp animation sẽ kẹt lại và chặn hover.
    setTimeout(() => setFresh([]), 900);
  }, [view.hand]);
  const sel = selected.filter((id) => view.hand.includes(id));
  const myTurn =
    view.phase === "TURN_ACTION" && view.turn.playerId === view.you && alive;
  const pending = view.pending;
  const responder = pending?.responder ?? null;
  const chain = pending?.nopeChain ?? [];
  const myNope = view.hand.find((id) => cardType(id) === "NOPE");

  // Người đối diện xếp theo thứ tự ghế tính từ mình.
  const others = useMemo(() => {
    const mySeat = me?.seat ?? 0;
    const count = view.players.length;
    return view.players
      .filter((p) => p.id !== view.you)
      .sort(
        (a, b) =>
          ((a.seat - mySeat + count) % count) -
          ((b.seat - mySeat + count) % count),
      );
  }, [view.players, view.you, me?.seat]);

  // Toast cho thông báo riêng (nhận / mất bài) mỗi khi state đổi.
  const noticeKey = `${version}:${view.notices.length}`;
  const lastNotice = useRef("");
  const toastTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = toastTimers.current;
    return () => {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    };
  }, []);
  useEffect(() => {
    if (view.notices.length === 0 || lastNotice.current === noticeKey) return;
    lastNotice.current = noticeKey;
    const items = view.notices.map((notice, index) => ({
      id: version * 10 + index,
      text:
        notice.type === "RECEIVED"
          ? `Bạn nhận "${cardName(notice.cardId)}" từ ${nameOf(notice.from)}`
          : `${nameOf(notice.to)} đã lấy "${cardName(notice.cardId)}" của bạn`,
    }));
    setToasts((current) => [...current, ...items].slice(-4));
    // Hẹn giờ xoá không gắn với lần chạy effect: state đổi phiên bản trong 5 giây
    // (rất thường xuyên) không được huỷ việc xoá, nếu không toast sẽ kẹt lại mãi.
    const timer = setTimeout(() => {
      toastTimers.current.delete(timer);
      setToasts((current) =>
        current.filter((t) => !items.some((i) => i.id === t.id)),
      );
    }, 5000);
    toastTimers.current.add(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noticeKey]);

  // Thông báo "LƯỢT CỦA BẠN" khoảng 2 giây mỗi khi tới lượt mình (như Bomb Buster).
  const [turnBanner, setTurnBanner] = useState(false);
  // Theo người giữ lượt, không theo phase: đánh bài -> chờ đồng ý -> quay lại vẫn là cùng một lượt.
  const ownsTurn = view.turn.playerId === view.you && alive && !view.finished;
  // Mỗi lượt có một mục log TURN riêng; lưu mốc đã thông báo vào sessionStorage để
  // tải lại trang giữa lượt không thông báo lại.
  const turnSeq =
    [...view.log].reverse().find((entry) => entry.type === "TURN")?.seq ?? 0;
  const turnKey = `${gameId ?? roomCode}:${turnSeq}`;
  useEffect(() => {
    if (!ownsTurn || paused) {
      const reset = setTimeout(() => setTurnBanner(false), 0);
      return () => clearTimeout(reset);
    }
    const storageKey = "ek-turn-announced";
    let announced: string | null = null;
    try {
      announced = sessionStorage.getItem(storageKey);
    } catch {
      // sessionStorage có thể bị chặn: khi đó chỉ không nhớ được qua reload.
    }
    if (announced === turnKey) return;
    const show = setTimeout(() => {
      try {
        sessionStorage.setItem(storageKey, turnKey);
      } catch {
        // bỏ qua
      }
      setTurnBanner(true);
    }, 0);
    const hide = setTimeout(() => setTurnBanner(false), 1900);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [ownsTurn, paused, turnKey]);

  // Màn hình "BÙM!" khi chính mình nổ. Đã bấm "Xem tiếp" thì nhớ trong sessionStorage
  // để tải lại trang không hiện lại; nổ ngay trước mắt thì đợi hiệu ứng rút bài lật xong.
  const exploded = me?.status === "EXPLODED" && !!me.killedBy;
  const boomKey = `ek-boom-seen:${gameId ?? roomCode}:${view.you}`;
  const [boom, setBoom] = useState(false);
  const explodedAtMount = useRef(exploded);
  useEffect(() => {
    if (!exploded) return;
    try {
      if (sessionStorage.getItem(boomKey)) return;
    } catch {
      // sessionStorage bị chặn: vẫn hiện.
    }
    const show = setTimeout(
      () => setBoom(true),
      explodedAtMount.current ? 0 : 1100,
    );
    return () => clearTimeout(show);
  }, [exploded, boomKey]);
  const closeBoom = () => {
    try {
      sessionStorage.setItem(boomKey, "1");
    } catch {
      // bỏ qua
    }
    setBoom(false);
    setBoomClosed(true);
  };
  // Bảng kết quả cuối ván chỉ hiện sau khi người vừa nổ đã đóng màn hình "BÙM!".
  const [boomClosed, setBoomClosed] = useState(false);
  const boomSeen = useMemo(() => {
    try {
      return !!sessionStorage.getItem(boomKey);
    } catch {
      return false;
    }
    // boomClosed: đọc lại sau khi vừa đóng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boomKey, boomClosed]);
  const showResults = view.finished && (!exploded || boomClosed || boomSeen);

  // Hành động vừa xong (mọi người đã đồng ý / bị Nope): lá nằm lại ở ô hành động LINGER_MS
  // rồi bay xuống chồng bỏ. Chỉ là hiển thị: ván vẫn chạy tiếp bình thường.
  const liveAction =
    view.phase === "REACTION_WINDOW" ? (pending?.action ?? null) : null;
  const liveKey = liveAction
    ? `${liveAction.by}:${liveAction.cardIds.join(",")}:${chain.length}`
    : "";
  const [linger, setLinger] = useState<Linger | null>(null);
  const [lingerFlying, setLingerFlying] = useState(false);
  // Cập nhật ngay trong lần render (không qua effect): nếu để trễ một nhịp, ô hành động
  // trống một khung hình, các lá bị gỡ ra rồi gắn lại và hiệu ứng bay vào chạy lại.
  const [tracked, setTracked] = useState<{
    key: string;
    live: Linger | null;
  }>({
    key: liveKey,
    live: liveAction ? { action: liveAction, chain } : null,
  });
  if (tracked.key !== liveKey) {
    const previous = tracked.live;
    setTracked({
      key: liveKey,
      live: liveAction ? { action: liveAction, chain } : null,
    });
    setLingerFlying(false);
    // Có hành động mới thì lá cũ vào chồng bỏ ngay để nhường ô.
    setLinger(liveAction ? null : previous);
  }
  // Favor: lá nằm lại cho tới khi người bị chọn đưa bài xong, rồi mới xuống chồng bỏ.
  const waitingFavor =
    !!linger &&
    linger.action.kind === "CARD" &&
    linger.action.card === "FAVOR" &&
    view.phase === "AWAITING_FAVOR_CHOICE"
      ? (pending?.favor?.from ?? null)
      : null;
  const favorWaited = useRef(false);
  useEffect(() => {
    favorWaited.current = false;
  }, [linger]);
  useEffect(() => {
    if (!linger) return;
    if (waitingFavor) {
      favorWaited.current = true;
      return;
    }
    // Sau khi đưa bài: chờ hiệu ứng chuyển bài chạy xong rồi bay xuống chồng bỏ.
    const fly = setTimeout(
      () => setLingerFlying(true),
      favorWaited.current ? FAVOR_GIVEN_MS : LINGER_MS,
    );
    return () => clearTimeout(fly);
  }, [linger, waitingFavor]);
  const lingerIds = useMemo(
    () =>
      linger
        ? [...linger.action.cardIds, ...linger.chain.map((n) => n.cardId)]
        : [],
    [linger],
  );
  // Chồng bỏ chưa hiện các lá còn nằm ở ô hành động.
  const discardShown = useMemo(
    () => view.discardPile.filter((id) => !lingerIds.includes(id)),
    [view.discardPile, lingerIds],
  );
  // Xem chồng bỏ: tuỳ chọn gộp các lá cùng loại thành một ô kèm số lượng (x1, x2...).
  const [groupDiscard, setGroupDiscard] = useState(false);
  const discardGroups = useMemo(() => {
    const groups = new Map<
      string,
      { type: string; cardId: string; count: number }
    >();
    // Duyệt từ lá mới nhất: nhóm xếp theo lần xuất hiện gần nhất.
    for (const id of [...discardShown].reverse()) {
      const type = cardType(id);
      const group = groups.get(type);
      if (group) group.count++;
      else groups.set(type, { type, cardId: id, count: 1 });
    }
    return [...groups.values()];
  }, [discardShown]);

  // Mỗi phiên bản state chỉ gửi 1 phản ứng (chống bấm 2 lần).
  const reactedAt = useRef(-1);
  const react = (payload: { type: string } & Record<string, unknown>) => {
    if (reactedAt.current === version) return;
    reactedAt.current = version;
    void perform(payload);
  };
  const reactionTurn =
    view.phase === "REACTION_WINDOW" && responder === view.you && alive;

  // ---- chọn bài / mục tiêu
  const selTypes = Array.from(new Set(sel.map(cardType)));
  const single = sel.length === 1 ? selTypes[0] : null;
  const isCombo =
    sel.length >= 2 && selTypes.length === 1 && view.options.combosEnabled;
  const needsTarget = single === "FAVOR" || isCombo;
  const needsName = isCombo && sel.length === 3;
  const canPlay =
    myTurn && ((single !== null && SOLO_PLAYABLE.includes(single)) || isCombo);
  const giveTo =
    view.phase === "AWAITING_FAVOR_CHOICE" &&
    pending?.favor?.from === view.you &&
    alive
      ? pending.favor.to
      : null;

  const selIdx = hand
    .map((id, i) => (sel.includes(id) ? i : -1))
    .filter((i) => i >= 0);
  const popoverIndex = selIdx.length
    ? selIdx[Math.floor((selIdx.length - 1) / 2)]
    : -1;

  const toggle = (id: string) => {
    clearError();
    if (giveTo) {
      void perform({ type: "GIVE_FAVOR_CARD", cardId: id });
      return;
    }
    setPicking(false);
    setSelected((current) => {
      const valid = current.filter((c) => view.hand.includes(c));
      if (valid.includes(id)) return valid.filter((c) => c !== id);
      const sameType = valid.every((c) => cardType(c) === cardType(id));
      if (!sameType) return [id];
      return valid.length >= MAX_COMBO ? valid : [...valid, id];
    });
  };
  const resetSelection = () => {
    setSelected([]);
    setNamed("");
    setPicking(false);
  };
  const cancelButton = (
    <button
      type="button"
      onClick={resetSelection}
      aria-label="Bỏ chọn"
      title="Bỏ chọn"
      className="grid h-9 w-9 place-items-center rounded-lg border border-slate-600 text-base font-black text-slate-300 hover:bg-slate-800 hover:text-white"
    >
      ✕
    </button>
  );

  const play = (pickedId?: string) => {
    if (!canPlay || (needsName && !named)) return;
    if (needsTarget && !pickedId) {
      setPicking(true);
      return;
    }
    if (isCombo) {
      void perform({
        type: "PLAY_COMBO",
        cardIds: sel,
        targetPlayerId: pickedId,
        ...(needsName ? { namedCardType: named } : {}),
      });
    } else {
      void perform({
        type: "PLAY_CARD",
        cardId: sel[0],
        ...(single === "FAVOR" ? { targetPlayerId: pickedId } : {}),
      });
    }
    resetSelection();
  };

  const turnPlayer = view.players.find((p) => p.id === view.turn.playerId);
  const banner = view.finished
    ? "Ván đấu kết thúc"
    : ownsTurn
      ? `Lượt của bạn${view.turn.turnsRemaining > 1 ? ` — còn ${view.turn.turnsRemaining} lượt` : ""}`
      : `Lượt của ${nameOf(turnPlayer?.id)}`;
  // Ai đang phải quyết định ngoài bước chơi bình thường (đồng ý/Nope, đưa bài, gỡ mìn, nhét mèo):
  // đồng hồ đếm ngược hiện ngay trên tên người đó thay vì ở góc.
  const thinkingId =
    view.phase === "REACTION_WINDOW"
      ? responder
      : view.phase === "AWAITING_FAVOR_CHOICE"
        ? (pending?.favor?.from ?? null)
        : view.phase === "AWAITING_DEFUSE"
          ? (pending?.defuse?.player ?? null)
          : view.phase === "AWAITING_KITTEN_PLACEMENT"
            ? (pending?.placement?.player ?? null)
            : null;
  const thinkingSecs =
    thinkingId && remaining !== null ? Math.ceil(remaining / 1000) : null;
  const phaseTotal =
    view.phase === "REACTION_WINDOW"
      ? (view.options.reactionTurnMs ?? 10000)
      : view.phase === "AWAITING_FAVOR_CHOICE"
        ? view.options.favorTimeoutMs
        : view.phase === "AWAITING_DEFUSE"
          ? view.options.defuseTimeoutMs
          : view.phase === "AWAITING_KITTEN_PLACEMENT"
            ? view.options.placementTimeoutMs
            : view.options.turnTimeoutMs;
  const odds =
    view.drawCount > 0
      ? Math.round((view.kittensLeft / view.drawCount) * 100)
      : 0;
  const discardTop = discardShown[discardShown.length - 1];

  const alivePlayers = view.players.filter((p) => p.status === "ALIVE");
  const nextId = (() => {
    const count = view.players.length;
    const cur = view.players.find((p) => p.id === view.turn.playerId);
    if (!cur || alivePlayers.length < 2) return null;
    for (let i = 1; i <= count; i++) {
      const cand = view.players.find((p) => p.seat === (cur.seat + i) % count);
      if (cand && cand.status === "ALIVE") return cand.id;
    }
    return null;
  })();
  const lastPlay = [...view.log]
    .reverse()
    .find((entry) => entry.type === "PLAY_CARD" || entry.type === "PLAY_COMBO");
  const seats = seatLayout(others);
  const defuseCount = view.hand.filter(
    (id) => cardType(id) === "DEFUSE",
  ).length;
  const seatOf = (id: string | null | undefined) =>
    view.players.find((p) => p.id === id)?.seat ?? 0;
  const renderSeat = (player: EKPlayer, side: Side) => (
    <OpponentSeat
      side={side}
      key={player.id}
      player={player}
      name={nameOf(player.id)}
      isTurn={view.turn.playerId === player.id && !view.finished}
      isNext={nextId === player.id && !view.finished}
      turnsLeft={view.turn.turnsRemaining}
      thinking={thinkingId === player.id ? thinkingSecs : null}
      selectable={
        myTurn && picking && player.status === "ALIVE" && player.handCount > 0
      }
      chosen={false}
      onPick={() => play(player.id)}
    />
  );
  const turnHint = view.finished
    ? "Ván đấu đã kết thúc."
    : myTurn
      ? view.turn.underAttack
        ? `Bị Attack · còn ${view.turn.turnsRemaining} lượt · đánh tùy ý rồi rút 1 lá`
        : "Đánh tùy ý rồi rút 1 lá để kết thúc lượt"
      : giveTo
        ? `Chọn 1 lá bài trên tay để đưa cho ${nameOf(giveTo)}`
        : view.phase === "AWAITING_DEFUSE"
          ? `${nameOf(pending?.defuse?.player)} rút trúng Exploding Kitten và đang cân nhắc...`
          : view.phase === "AWAITING_KITTEN_PLACEMENT"
            ? `${nameOf(pending?.placement?.player)} đang bí mật nhét Exploding Kitten lại...`
            : view.phase === "AWAITING_FAVOR_CHOICE"
              ? `${nameOf(pending?.favor?.from)} đang chọn lá để đưa cho ${nameOf(pending?.favor?.to)}...`
              : "Chờ người chơi hành động. Bạn vẫn đánh NOPE! được khi có người ra bài.";

  return (
    <GameShell
      testId="ek-board"
      title="Exploding Kitten"
      subtitle={`Phòng #${roomCode} · ${view.players.length} người · ${
        view.options.fastVariant ? "Chơi nhanh" : "Biến thể thường"
      }`}
      rules={<EkRules />}
      onLeave={view.finished ? undefined : () => setConfirmLeave(true)}
      sidebar={
        <>
          {/* Ô See the Future cố định chiều cao (kể cả khi trống) để bố cục không nhảy. */}
          <SidePanel
            title="See the Future"
            badge="Chỉ bạn thấy"
            className="shrink-0"
          >
            <div className="flex h-[150px] flex-col" data-testid="ek-peek">
              {view.peek ? (
                <>
                  <div className="flex justify-center gap-2">
                    {view.peek.map((id, index) => (
                      <div
                        key={`${id}-${index}`}
                        className="flex flex-col items-center gap-0.5"
                      >
                        {/* Cột phụ hẹp hơn ở màn vừa: lá nhỏ; màn rộng: lá to. */}
                        <CardView cardId={id} size="sm" className="xl:hidden" />
                        <CardView
                          cardId={id}
                          size="md"
                          className="hidden xl:block"
                        />
                        <span className="text-[10px] font-bold text-slate-400">
                          #{index + 1}
                        </span>
                      </div>
                    ))}
                  </div>
                  {view.peek.some(
                    (id) => cardType(id) === "EXPLODING_KITTEN",
                  ) && (
                    <p className="mt-1 text-center text-[11px] font-bold text-orange-400">
                      Có Exploding Kitten trong 3 lá này!
                    </p>
                  )}
                </>
              ) : (
                <p className="m-auto text-center text-xs text-slate-500">
                  🔮 Đánh See the Future để xem 3 lá trên cùng chồng rút (#1 là
                  lá sắp rút).
                </p>
              )}
            </div>
          </SidePanel>
          <SidePanel
            title="Nhật ký ván"
            ariaLabel="Nhật ký ván đấu"
            className="flex min-h-0 flex-1 flex-col"
          >
            <ol className="max-h-[320px] min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1 text-sm text-slate-200 [scrollbar-width:thin] [scrollbar-color:#35576d_transparent] md:max-h-none">
              {[...view.log]
                .reverse()
                .slice(0, 20)
                .map((entry) => (
                  <li
                    key={entry.seq}
                    className="flex items-start gap-2 leading-snug"
                  >
                    <span
                      className="mt-1 h-2 w-2 shrink-0 rounded-full"
                      style={{
                        backgroundColor: seatColor(
                          seatOf(entry.by as string | undefined),
                        ),
                      }}
                      aria-hidden="true"
                    />
                    <span>{describeLog(entry, nameOf)}</span>
                  </li>
                ))}
            </ol>
          </SidePanel>
        </>
      }
    >
      {error && (
        // Nổi trên bàn (không chiếm chỗ) để bàn chơi không bị đẩy xuống khi có lỗi.
        <div className="fixed left-16 right-4 top-3 z-[90] mx-auto max-w-xl">
          <AlertBanner
            message={ekError(error)}
            onClose={clearError}
            autoDismissMs={5000}
          />
        </div>
      )}

      {/* Bàn chơi. Cỡ lá tính theo kích thước thật của khu bàn chơi (container query):
          --u là đơn vị gốc; tổng chiều cao ≈ hàng đối thủ trên (0.83u+76) + 3 chồng giữa
          (1.85u+96) + tay bài (2.21u+64) + lề/khoảng cách (~56px) = 4.9u + 292px. */}
      <div className="flex min-h-0 flex-1 flex-col [container-type:size]">
        <section
          style={
            {
              "--u":
                "clamp(44px, min(7cqw, calc((100cqh - 292px) / 4.9)), 150px)",
              // Cỡ gốc của bàn (bài úp đối thủ dùng --co).
              "--c": "calc(var(--u) * 0.72)",
              // Bài úp trên tay đối thủ.
              "--co": "calc(var(--u) * 0.9)",
              // 3 chồng giữa bàn.
              "--cp": "calc(var(--u) * 1.1)",
              // Tay bài của mình to nhất.
              "--ch": "calc(var(--u) * 1.3)",
            } as React.CSSProperties
          }
          className="relative flex min-h-0 flex-1 flex-col justify-between gap-3 overflow-y-auto rounded-3xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border border-emerald-950 bg-[radial-gradient(ellipse_at_center,#0f3d2e_0%,#082219_80%)] p-4 shadow-inner"
          aria-label="Bàn chơi"
        >
          {/* Lượt của ai + đếm ngược, góc trên phải như Bomb Buster */}
          <div
            className={`absolute right-3 top-3 z-20 flex max-w-[min(300px,60%)] items-center gap-2 rounded-2xl border bg-[#0c1823]/95 py-1.5 pl-2 pr-3 ${
              myTurn
                ? "border-amber-400 shadow-[0_0_14px_rgba(251,191,36,.35)]"
                : "border-slate-600"
            }`}
            title={turnHint}
            aria-live="polite"
          >
            {!view.finished && view.phase === "TURN_ACTION" && (
              <TimerRing remaining={remaining} total={phaseTotal} small />
            )}
            <p
              className={`min-w-0 truncate text-sm font-black ${ownsTurn ? "text-amber-300" : "text-white"}`}
              data-testid="ek-banner"
            >
              {banner}
            </p>
          </div>
          {seats.top.length > 0 ? (
            // Cao cố định (viên tên + bài úp): đối thủ hết bài / nổ không làm khu giữa xê dịch.
            <div
              className="flex h-[calc(var(--co,120px)*0.92+76px)] shrink-0 flex-wrap items-start justify-center gap-3"
              aria-label="Đối thủ phía trên"
            >
              {seats.top.map((p) => renderSeat(p, "top"))}
            </div>
          ) : (
            // Không ai ngồi phía trên: đệm bằng chiều cao tay bài để khu giữa nằm đúng tâm bàn
            // (co lại trước tiên khi màn hình thấp).
            <div
              aria-hidden="true"
              className="min-h-0 shrink basis-[calc(var(--ch,96px)*1.7+64px)]"
            />
          )}

          {/* Hàng duy nhất cao đúng bằng khu giữa: cột đối thủ hai bên dài ra/ngắn lại theo số lá
            cũng không đổi kích thước khu này, nên 3 ô ở giữa luôn đứng yên. */}
          <div className="grid min-h-0 flex-1 content-center items-center gap-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]">
            <div className="flex flex-wrap justify-center gap-3 md:flex-col md:items-start md:self-center">
              {seats.left.map((p) => renderSeat(p, "left"))}
            </div>

            <div
              // Hạ cả cụm 3 ô xuống một chút (theo cỡ lá): phần chữ/nút chừa sẵn bên dưới
              // làm các lá trông lệch lên trên. Chỉ dịch hình, không đổi bố cục xung quanh.
              className="relative z-10 flex translate-y-[calc(var(--cp,96px)*0.4)] flex-col items-center gap-6"
            >
              {/* Chiều cao cố định (lá + phần chữ/nút cao nhất bên dưới): chữ dưới các ô
                xuất hiện/biến mất khi đánh bài không làm cả hàng (đang căn giữa) nhảy lên xuống. */}
              <div
                className="grid h-[calc(var(--c,96px)*1.68+96px)] grid-cols-3 items-start justify-items-center gap-2 lg:gap-4"
                style={{ "--c": "var(--cp)" } as React.CSSProperties}
              >
                <div
                  className="flex w-[calc(var(--c,96px)*2)] flex-col items-center gap-1.5 text-center"
                  data-ek="draw-pile"
                >
                  <div data-ek="pile-top" className="relative">
                    {/* Hiệu ứng xáo: các lá úp tách sang hai bên rồi đan lại vào chồng. */}
                    {shuffleKey > 0 && (
                      <div
                        key={shuffleKey}
                        className="pointer-events-none absolute inset-0 z-10"
                        aria-hidden="true"
                        data-testid="ek-shuffle-fx"
                      >
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                          <div
                            key={i}
                            className={`absolute inset-0 ${i % 2 === 0 ? "ek-riffle-l" : "ek-riffle-r"}`}
                            style={{ animationDelay: `${i * 70}ms` }}
                          >
                            <CardBack size="fluidLg" />
                          </div>
                        ))}
                      </div>
                    )}
                    <CardBack
                      size="fluidLg"
                      className="shadow-[3px_3px_0_#7f1d1d,6px_6px_0_#450a0a]"
                    >
                      <span className="absolute bottom-1 rounded bg-black/70 px-1.5 text-sm font-black">
                        {view.drawCount}
                      </span>
                    </CardBack>
                  </div>
                  <span className="text-sm font-bold text-slate-200">
                    Chồng rút · {view.drawCount} lá
                  </span>
                  <span className="text-xs font-bold text-orange-400">
                    Còn {view.kittensLeft} Exploding Kitten · {odds}% nổ
                  </span>
                </div>
                <ActionSlot
                  view={view}
                  nameOf={nameOf}
                  myNope={myNope}
                  onNope={() =>
                    myNope &&
                    react({
                      type: "PLAY_NOPE",
                      cardId: myNope,
                      chainLength: chain.length,
                    })
                  }
                  onPass={() =>
                    react({
                      type: "PASS_REACTION",
                      chainLength: chain.length,
                    })
                  }
                  linger={linger}
                  flying={lingerFlying}
                  waitingFavor={waitingFavor}
                  onLanded={() => {
                    setLinger(null);
                    setLingerFlying(false);
                  }}
                />
                <button
                  type="button"
                  disabled={discardShown.length === 0}
                  onClick={() => setShowDiscard(true)}
                  aria-label="Xem chồng bỏ"
                  data-testid="ek-discard"
                  className="flex w-[calc(var(--c,96px)*2)] cursor-pointer flex-col items-center gap-1.5 rounded-xl text-center transition hover:bg-white/5 disabled:cursor-default"
                >
                  {discardTop ? (
                    <div data-ek="discard-top">
                      <CardView cardId={discardTop} size="fluidLg" />
                    </div>
                  ) : (
                    <div className="flex h-[calc(var(--c,96px)*1.68)] w-[calc(var(--c,96px)*1.2)] items-center justify-center rounded-lg border-2 border-dashed border-emerald-800 text-xs text-emerald-200/70">
                      Trống
                    </div>
                  )}
                  <span className="text-sm font-bold text-slate-200">
                    Chồng bỏ ({discardShown.length})
                  </span>
                  {lastPlay && (
                    <span className="text-[11px] text-slate-400">
                      {nameOf(lastPlay.by as string | undefined)} vừa đánh{" "}
                      {cardName(String(lastPlay.card))}
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-3 md:flex-col md:items-end md:self-center">
              {seats.right.map((p) => renderSeat(p, "right"))}
            </div>
          </div>

          {/* Bản thân + tay bài */}
          <div aria-label="Bài trên tay" role="region">
            {alive ? (
              <div className="relative flex flex-col items-center gap-3">
                <div
                  className="flex items-center gap-2 self-start rounded-full border border-emerald-900/80 bg-black/55 py-1 pl-1 pr-3 sm:absolute sm:bottom-3 sm:left-2 sm:z-20"
                  data-testid="ek-self"
                >
                  <Avatar
                    name={nameOf(view.you)}
                    seat={me?.seat ?? 0}
                    size={32}
                  />
                  <span className="max-w-[120px] truncate text-sm font-black">
                    {nameOf(view.you)}
                  </span>
                  {thinkingId === view.you && thinkingSecs !== null && (
                    <span
                      className="animate-pulse rounded-full bg-fuchsia-500/20 px-2 py-0.5 text-xs font-black text-fuchsia-300"
                      data-testid="ek-thinking"
                    >
                      Đang suy nghĩ… {thinkingSecs}s
                    </span>
                  )}
                  <span
                    className="flex items-center gap-1 text-sm font-black text-slate-200"
                    title={`${hand.length} lá trên tay`}
                    aria-label={`${hand.length} lá trên tay`}
                  >
                    🃏 {hand.length}
                  </span>
                  <span
                    className={`flex items-center gap-1 text-sm font-black ${defuseCount > 0 ? "text-emerald-400" : "text-slate-500"}`}
                    title={`${defuseCount} Defuse`}
                    aria-label={`${defuseCount} Defuse`}
                  >
                    🔧 {defuseCount}
                  </span>
                </div>
                <div className="min-w-0 w-full">
                  <div
                    // Phần đệm trong suốt phía trên (chỗ cho nút đánh/bỏ chọn) không bắt chuột,
                    // để không che nút ✓/✕ của ô hành động ngay phía trên; chỉ các lá mới bắt chuột.
                    className="pointer-events-none flex min-h-[calc(var(--ch,96px)*1.7+64px)] items-end justify-center px-4 pb-[calc(var(--ch,96px)*0.3)] pt-16"
                    data-testid="ek-hand"
                    data-ek="hand"
                    style={{ "--c": "var(--ch)" } as React.CSSProperties}
                  >
                    {hand.map((id, index) => {
                      const mid = (hand.length - 1) / 2;
                      const offset = index - mid;
                      // Hệ số theo --c (độ rộng lá bài) để quạt bài co giãn theo màn hình.
                      const overlap =
                        hand.length > 8 ? 0.55 : hand.length > 5 ? 0.43 : 0.29;
                      const isHover = hoverIndex === index;
                      const isSel = sel.includes(id);
                      // Lá đang trỏ vào bật lên, các lá hai bên dạt ra đúng bằng phần bị che.
                      // Các lá kề bên dạt ra nhiều nhất rồi giảm dần theo khoảng cách (quạt không bị vỡ).
                      const falloff =
                        hoverIndex === null
                          ? 0
                          : ([0, 0.8, 0.45, 0.2][
                              Math.abs(index - hoverIndex)
                            ] ?? 0);
                      const shift =
                        hoverIndex === null || isHover
                          ? 0
                          : (index < hoverIndex ? -overlap : overlap) * falloff;
                      const lift = isHover ? -0.32 : isSel ? -0.23 : 0;
                      return (
                        // Khung ngoài đứng yên để bắt chuột (không nhấp nháy khi lá bật lên);
                        // hiệu ứng dịch chuyển nằm ở lớp trong.
                        <div
                          key={id}
                          data-card-id={id}
                          className="pointer-events-auto relative shrink-0"
                          onMouseEnter={() => setHoverIndex(index)}
                          onMouseLeave={() => setHoverIndex(null)}
                          onFocus={() => setHoverIndex(index)}
                          onBlur={() => setHoverIndex(null)}
                          style={{
                            marginLeft:
                              index === 0
                                ? 0
                                : `calc(var(--ch, 96px) * ${-overlap})`,
                            // Lá đã chọn giữ thứ tự chồng tự nhiên (chỉ nhô lên) để không che lá nằm giữa.
                            zIndex: isHover ? 50 : index,
                          }}
                        >
                          {(myTurn || reactionTurn) &&
                            index === popoverIndex && (
                              <div
                                className="absolute left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-400/60 bg-slate-950/95 px-2.5 py-2 shadow-xl"
                                style={{
                                  bottom: "calc(100% + var(--ch, 96px) * 0.4)",
                                }}
                                data-testid="ek-card-actions"
                              >
                                {reactionTurn ? (
                                  <div className="flex items-center gap-2">
                                    {single === "NOPE" ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          resetSelection();
                                          react({
                                            type: "PLAY_NOPE",
                                            cardId: sel[0],
                                            chainLength: chain.length,
                                          });
                                        }}
                                        aria-label="Đánh Nope"
                                        title="Đánh Nope"
                                        className="grid h-9 w-9 place-items-center rounded-lg bg-red-600 text-lg font-black text-white hover:brightness-110"
                                      >
                                        ▶
                                      </button>
                                    ) : (
                                      <span className="text-xs text-slate-300">
                                        Lúc này chỉ đánh được Nope
                                      </span>
                                    )}
                                    {cancelButton}
                                  </div>
                                ) : picking ? (
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-emerald-300">
                                      Chọn một đối thủ trên bàn
                                    </span>
                                    {cancelButton}
                                  </div>
                                ) : canPlay ? (
                                  <>
                                    {needsName && (
                                      <select
                                        value={named}
                                        onChange={(event) =>
                                          setNamed(event.target.value)
                                        }
                                        className="rounded-lg border border-slate-600 bg-slate-800 px-2 py-1 text-xs"
                                        aria-label="Gọi tên lá muốn lấy"
                                      >
                                        <option value="">
                                          Gọi tên 1 lá...
                                        </option>
                                        {NAMEABLE_TYPES.map((type) => (
                                          <option key={type} value={type}>
                                            {cardName(type)}
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={needsName && !named}
                                        onClick={() => play()}
                                        aria-label={
                                          isCombo
                                            ? sel.length === 3
                                              ? "Đánh bộ ba"
                                              : "Đánh đôi"
                                            : `Đánh ${cardName(single ?? "")}`
                                        }
                                        title="Đánh"
                                        className="grid h-9 w-9 place-items-center rounded-lg bg-amber-400 text-lg font-black text-slate-950 hover:brightness-110 disabled:opacity-40"
                                      >
                                        ▶
                                      </button>
                                      {cancelButton}
                                    </div>
                                  </>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-slate-300">
                                      {sel.length > 1
                                        ? "Chọn các lá giống nhau để đánh combo"
                                        : "Lá này không đánh được lúc này"}
                                    </span>
                                    {cancelButton}
                                  </div>
                                )}
                              </div>
                            )}
                          <div
                            className={`transition-transform duration-150 ${fresh.includes(id) ? "ek-card-new" : ""}`}
                            style={{
                              transform: `translateX(calc(var(--ch, 96px) * ${shift})) translateY(calc(var(--ch, 96px) * ${
                                lift +
                                (isHover
                                  ? 0
                                  : Math.min(Math.abs(offset), 6) * 0.03)
                              })) rotate(${isHover ? 0 : offset * 2.5}deg) scale(${isHover ? 1.12 : 1})`,
                            }}
                          >
                            <CardView
                              cardId={id}
                              size="fluid"
                              className={hiding.includes(id) ? "opacity-0" : ""}
                              selected={isSel}
                              glow={
                                view.phase === "REACTION_WINDOW" &&
                                cardType(id) === "NOPE"
                              }
                              onClick={() => toggle(id)}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {hand.length === 0 && (
                      <p className="text-sm text-slate-400">Bạn hết bài.</p>
                    )}
                  </div>
                </div>

                <div className="flex w-full flex-col gap-2 sm:absolute sm:bottom-3 sm:right-2 sm:w-[180px]">
                  {/* Toast nhận/mất bài: nằm ngay trên nút Rút bài, cột neo đáy nên mọc lên trên. */}
                  {toasts.length > 0 && (
                    <div
                      className="pointer-events-none flex flex-col gap-1"
                      data-testid="ek-toasts"
                    >
                      {toasts.map((toast) => (
                        <div
                          key={toast.id}
                          role="status"
                          className="rounded-lg bg-black/85 px-3 py-2 text-xs font-bold text-amber-200 shadow-lg"
                        >
                          {toast.text}
                        </div>
                      ))}
                    </div>
                  )}
                  {giveTo && (
                    <span
                      className="text-sm font-black text-amber-300"
                      data-testid="ek-give-hint"
                    >
                      Chọn 1 lá bài trên tay để đưa cho {nameOf(giveTo)}
                    </span>
                  )}
                  {myTurn && (
                    <button
                      type="button"
                      onClick={() => {
                        resetSelection();
                        void perform({ type: "DRAW" });
                      }}
                      className="rounded-xl bg-orange-400 px-4 py-3 text-lg font-black text-slate-950 shadow-lg hover:brightness-110"
                    >
                      RÚT BÀI
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p className="flex min-h-[calc(var(--ch,96px)*1.7+64px)] items-center justify-center text-center font-bold text-slate-300">
                💀 Bạn đã nổ — hãy ngồi xem các đối thủ tranh tài.
              </p>
            )}
          </div>
        </section>
      </div>

      {showDiscard && (
        <GameModal title={`Chồng bỏ (${discardShown.length})`} wide>
          <div className="mt-1 flex items-center justify-between gap-3">
            <p className="text-xs text-slate-400">
              {groupDiscard
                ? "Mỗi loại lá một ô, số trên đầu là số lá đó trong chồng bỏ."
                : "Lá mới nhất ở đầu tiên."}
            </p>
            <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs font-bold text-slate-200">
              <input
                type="checkbox"
                className="h-4 w-4 accent-amber-400"
                checked={groupDiscard}
                onChange={(event) => setGroupDiscard(event.target.checked)}
              />
              Gộp lá giống nhau
            </label>
          </div>
          <div
            className="ek-scroll mt-3 flex max-h-[60vh] flex-wrap justify-center gap-2 overflow-y-auto p-1 pt-3"
            data-testid="ek-discard-list"
          >
            {groupDiscard
              ? discardGroups.map((group) => (
                  <div
                    key={group.type}
                    className="relative"
                    data-testid="ek-discard-group"
                  >
                    <span className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 rounded-full border border-amber-300 bg-slate-950 px-2 text-xs font-black text-amber-300 shadow">
                      x{group.count}
                    </span>
                    <CardView cardId={group.cardId} size="md" />
                  </div>
                ))
              : [...discardShown]
                  .reverse()
                  .map((id) => <CardView key={id} cardId={id} size="md" />)}
          </div>
          <div className="gu-actions">
            <button
              type="button"
              className="gu-primary"
              autoFocus
              onClick={() => setShowDiscard(false)}
            >
              Đóng
            </button>
          </div>
        </GameModal>
      )}

      {turnBanner && (
        <div
          className="ek-turn-overlay"
          role="status"
          data-testid="ek-turn-banner"
        >
          <div className="ek-turn-banner">
            <Avatar name={nameOf(view.you)} seat={me?.seat ?? 0} size={110} />
            <strong>LƯỢT CỦA BẠN</strong>
          </div>
        </div>
      )}

      {boom && me?.killedBy && (
        <ExplosionOverlay
          kittenId={me.killedBy}
          placement={me.placement}
          totalPlayers={view.players.length}
          nextName={view.finished ? null : nameOf(view.turn.playerId)}
          onContinue={closeBoom}
          finished={view.finished}
          onLeave={() => {
            closeBoom();
            if (view.finished) void leaveRoom();
            else setConfirmLeave(true);
          }}
        />
      )}

      <KittenAlert view={view} nameOf={nameOf} />

      <CardZoomLayer />

      <DrawAnimation
        view={view}
        onHide={(id) => setHiding((c) => [...c, id])}
        onShow={(id) => setHiding((c) => c.filter((x) => x !== id))}
      />

      {/* Hộp thoại theo phase */}
      {view.phase === "AWAITING_DEFUSE" &&
        pending?.defuse?.player === view.you && (
          <Modal title="💥 Bạn rút trúng Exploding Kitten!" tone="red">
            <div className="mb-3 flex justify-center">
              <CardView cardId="EXPLODING_KITTEN_01" size="lg" />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="flex-1 rounded-xl bg-emerald-500 px-4 py-3 font-black text-slate-950 hover:brightness-110"
                onClick={() => {
                  const defuse = view.hand.find(
                    (id) => cardType(id) === "DEFUSE",
                  );
                  if (defuse)
                    void perform({ type: "USE_DEFUSE", cardId: defuse });
                }}
              >
                DÙNG DEFUSE
              </button>
              <button
                type="button"
                className="rounded-xl bg-red-700 px-4 py-3 font-bold hover:bg-red-600"
                onClick={() => void perform({ type: "USE_DEFUSE" })}
              >
                Chấp nhận nổ
              </button>
            </div>
            <div className="mt-3">
              <TimerBar remaining={remaining} total={phaseTotal} />
            </div>
          </Modal>
        )}
      {view.phase === "AWAITING_KITTEN_PLACEMENT" &&
        pending?.placement?.player === view.you && (
          <PlacementPrompt
            pileSize={pending.placement.pileSize}
            remaining={remaining}
            total={phaseTotal}
            onPlace={(position) =>
              void perform({ type: "PLACE_KITTEN", position })
            }
          />
        )}

      {confirmLeave && !view.finished && (
        <ConfirmLeaveDialog
          message={
            alive
              ? "Bạn sẽ bị loại khỏi ván này (bài trên tay bị bỏ) và rời phòng. Những người còn lại chơi tiếp."
              : "Bạn sẽ rời phòng. Những người còn lại chơi tiếp."
          }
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

      {showResults && (
        <Modal
          title={
            view.winnerId === view.you
              ? "🏆 Bạn là người sống sót cuối cùng!"
              : `🏆 ${nameOf(view.winnerId)} thắng!`
          }
          tone={view.winnerId === view.you ? "emerald" : "amber"}
        >
          <ol className="mb-4 space-y-1 text-left">
            {[...view.players]
              .sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99))
              .map((player) => (
                <li
                  key={player.id}
                  className="flex items-center justify-between rounded-lg bg-slate-800/80 px-3 py-2"
                >
                  <span className="font-bold">
                    #{player.placement ?? "-"} {nameOf(player.id)}
                    {player.id === view.you ? " (bạn)" : ""}
                  </span>
                  <span className="text-xs text-slate-400">
                    {player.status === "ALIVE"
                      ? "Sống sót"
                      : player.status === "LEFT"
                        ? "Đã rời bàn"
                        : "Đã nổ 💥"}
                  </span>
                </li>
              ))}
          </ol>
          <div className="gu-actions">
            <button
              type="button"
              className="gu-primary"
              onClick={() => returnToRoom()}
            >
              VỀ PHÒNG CHỜ
            </button>
            <button type="button" onClick={() => void leaveRoom()}>
              Rời phòng
            </button>
          </div>
        </Modal>
      )}
    </GameShell>
  );
}
