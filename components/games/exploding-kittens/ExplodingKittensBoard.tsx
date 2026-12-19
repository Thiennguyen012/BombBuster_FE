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
/** Hết ván: bàn đứng yên chừng này trước khi hiện màn thắng / bảng xếp hạng. */
const END_PAUSE_MS = 3000;
// Tay bài nhiều hơn số này thì xếp thành "vô lăng": mọi lá nằm cách đều trên một vòng tròn,
// lá xa đỉnh chìm xuống dưới mép dưới (bị cắt); kéo/vuốt ngang để xoay phía đó lên.
const FAN_MAX = 12;
// Phần lộ của mỗi lá ở đỉnh vòng (đơn vị --ch).
const WHEEL_GAP = 0.45;
// Kéo tới kịch đầu thì lá cuối dừng ở góc này (rad) cho cung hai bên cân đối.
const WHEEL_EDGE = 0.6;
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
import ExplosionOverlay, { WinOverlay } from "./ExplosionOverlay";
import EkRules from "./EkRules";
import DrawAnimation from "./DrawAnimation";
import KittenAlert, {
  drawnKitten,
  EXPLODE_DELAY_SELF_MS,
  EXPLODE_FX_MS,
} from "./KittenAlert";
import { DefusePrompt, KittenPlacement } from "./DefuseScreens";
import { RingTimer } from "./Fuse";
import { TargetArrows } from "./TargetArrows";
import { PeekModal } from "./PeekModal";
import { NamePicker } from "./NamePicker";
import { IconCards, IconCheck, IconDefuse, IconPlay, IconX } from "./icons";
import PlayerFace from "../../PlayerFace";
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

// Tông dịu cùng độ sáng: phân biệt được người chơi mà không tranh chỗ với màu nhấn cam.
const SEAT_COLORS = ["#7fb8ad", "#c9b27a", "#9aa0cf", "#c79bb4", "#b9a08c"];
const seatColor = (seat: number) => SEAT_COLORS[seat % SEAT_COLORS.length];

function Avatar({
  playerId,
  name,
  seat,
  size = 28,
}: {
  playerId: string;
  name: string;
  seat: number;
  size?: number;
}) {
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold text-[#101a16]"
      style={{
        // --av: bàn chơi trên điện thoại thu nhỏ avatar (xem .ek-table trong ek.css).
        width: `var(--av, ${size}px)`,
        height: `var(--av, ${size}px)`,
        fontSize: `calc(var(--av, ${size}px) * 0.45)`,
        backgroundColor: seatColor(seat),
      }}
      aria-hidden="true"
    >
      {/* Avatar chọn ở phòng chờ; chưa chọn thì chữ cái đầu của tên. */}
      <PlayerFace playerId={playerId} name={name} />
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
      { duration: 480, easing: "cubic-bezier(0.22,1,0.36,1)" },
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
  remaining,
  total,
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
  /** Thời gian còn lại của cửa sổ Đồng ý/Nope, vẽ bằng dây cháy. */
  remaining: number | null;
  total: number;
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
  const reaction = action ? (
    <div
      // Điện thoại: nổi ngay dưới lá trong ô hành động (không đẩy hàng chồng bài xuống).
      className="flex w-full flex-col items-center gap-1 text-center phone:absolute phone:left-1/2 phone:top-[calc(var(--c,96px)*1.68+4px)] phone:z-30 phone:w-[calc(var(--c,96px)*1.75)] phone:-translate-x-1/2"
      data-testid="ek-reaction"
    >
      {/* Điện thoại: chỉ 1 dòng ngắn "Người đánh → mục tiêu" (tên lá đã in trên lá, dòng thứ 2
          sẽ bị bài trên tay che), vừa khoảng giữa nhãn chồng rút / chồng bỏ. */}
      <p
        className="hidden w-full truncate text-[11px] font-medium leading-tight text-slate-200 phone:block"
        aria-hidden
      >
        {mine ? "Bạn" : nameOf(action.by)}
        {action.target ? ` → ${nameOf(action.target)}` : " đánh"}
      </p>
      <p className="text-xs font-medium leading-snug text-slate-200 phone:sr-only">
        {mine ? "Bạn" : nameOf(action.by)} đánh{" "}
        <span className="font-semibold text-white">
          {action.kind === "COMBO"
            ? `${action.cardIds.length}× ${cardName(action.card)}`
            : cardName(action.card)}
        </span>
        {action.target ? ` lên ${nameOf(action.target)}` : ""}
      </p>
      {done && waitingFavor ? (
        // Điện thoại: mọi trạng thái của ô hành động nổi đè lên đáy lá (bài trên tay che phía dưới).
        <p
          className="text-[11px] text-slate-300 phone:absolute phone:bottom-[calc(100%+10px)] phone:left-1/2 phone:max-w-full phone:-translate-x-1/2 phone:truncate phone:whitespace-nowrap phone:rounded-full phone:bg-[#0d1512]/90 phone:px-2 phone:py-0.5 phone:text-[10px] phone:shadow-md phone:shadow-black/50"
          data-testid="ek-reaction-done"
        >
          Chờ {nameOf(waitingFavor)} đưa bài…
        </p>
      ) : done ? (
        <p
          className={`flex items-center gap-1 text-xs font-medium phone:absolute phone:bottom-[calc(100%+10px)] phone:left-1/2 phone:max-w-full phone:-translate-x-1/2 phone:truncate phone:whitespace-nowrap phone:rounded-full phone:bg-[#0d1512]/90 phone:px-2 phone:py-0.5 phone:text-[10px] phone:shadow-md phone:shadow-black/50 ${cancelled ? "text-[#f2777a]" : "text-[#4cc38a]"}`}
          data-testid="ek-reaction-done"
        >
          {cancelled ? <IconX size={14} /> : <IconCheck size={14} />}
          {cancelled ? "Đã bị Nope" : "Đã áp dụng"}
        </p>
      ) : myTurnToAct ? (
        // Điện thoại: bài trên tay che phần dưới ô hành động, nên nút nổi đè lên đáy lá đang chờ.
        <div className="flex gap-2 phone:absolute phone:bottom-[calc(100%+10px)] phone:left-1/2 phone:-translate-x-1/2 phone:gap-1.5 phone:drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
          {myNope && (
            <button
              type="button"
              onClick={onNope}
              aria-label="NOPE!"
              title="Nope"
              className="grid h-11 w-11 place-items-center rounded-[10px] bg-[#e5484d] text-white transition-[filter] duration-150 hover:brightness-110 phone:h-[34px] phone:w-[34px]"
            >
              <IconX size={20} strokeWidth={2} />
            </button>
          )}
          <button
            type="button"
            onClick={onPass}
            aria-label="Đồng ý"
            title="Đồng ý"
            className="grid h-11 w-11 place-items-center rounded-[10px] bg-[#4cc38a] text-[#0b1a13] transition-[filter] duration-150 hover:brightness-110 phone:h-[34px] phone:w-[34px]"
          >
            <IconCheck size={20} strokeWidth={2} />
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-400 phone:absolute phone:bottom-[calc(100%+10px)] phone:left-1/2 phone:max-w-full phone:-translate-x-1/2 phone:truncate phone:whitespace-nowrap phone:rounded-full phone:bg-[#0d1512]/90 phone:px-2 phone:py-0.5 phone:text-[10px] phone:shadow-md phone:shadow-black/50 phone:text-slate-300">
          {responder ? `Chờ ${nameOf(responder)}…` : "Đang áp dụng…"}
        </p>
      )}
    </div>
  ) : null;
  return (
    <div
      className="relative flex w-[calc(var(--c,96px)*2)] flex-col items-center gap-1.5 phone:w-[calc(var(--c,96px)*1.75)] phone:gap-1"
      data-ek="action-slot"
      data-testid="ek-action-slot"
    >
      <div
        className={`relative h-[calc(var(--c,96px)*1.68)] w-[calc(var(--c,96px)*1.2)] rounded-lg border-2 ${
          action
            ? cancelled
              ? "border-[#e5484d]/70"
              : "border-white/25"
            : "border-dashed border-white/15"
        }`}
      >
        {!action && (
          <span className="absolute inset-0 flex items-center justify-center px-1 text-center text-xs text-white/40">
            Hành động
          </span>
        )}
        {/* Đếm ngược thời gian Đồng ý / Nope: vòng nhỏ gắn ở góc ô hành động. */}
        {action &&
          !done &&
          view.phase === "REACTION_WINDOW" &&
          remaining !== null && (
            <RingTimer
              remaining={remaining}
              total={total}
              className="absolute -right-3 -top-3 z-10 rounded-full bg-[#0d1512] shadow-md shadow-black/40"
            />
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
        reaction
      ) : (
        <span className="text-xs font-medium text-slate-400 phone:hidden">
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
      ? `Suy nghĩ… ${thinking}s`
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
      className={`flex flex-col items-center gap-2 rounded-2xl p-2 text-center transition-colors duration-150 phone:gap-1 phone:rounded-2xl phone:p-0.5 ${
        dead ? "opacity-50" : ""
      } ${chosen ? "ring-2 ring-orange-400" : ""} ${
        selectable
          ? "cursor-pointer ring-1 ring-orange-400/50 hover:bg-white/5"
          : ""
      }`}
      data-testid={`ek-seat-${player.id}`}
    >
      {/* Viên thông tin kiểu UNO: avatar + tên + số lá, sáng viền khi tới lượt */}
      <span
        data-ek-anchor={player.id}
        className={`flex max-w-[220px] items-center gap-2 rounded-full border bg-[#0d1512]/85 py-1 pl-1 pr-3 phone:max-w-[180px] phone:gap-1.5 phone:py-0.5 phone:pr-2 ${
          isTurn && !dead ? "border-orange-400/80" : "border-white/10"
        }`}
      >
        <Avatar playerId={player.id} name={name} seat={player.seat} size={36} />
        {/* Dòng trạng thái giữ sẵn bề rộng của chữ dài nhất ("Suy nghĩ… 00s"), để viên tên không
            phình ra/thu lại mỗi lần đổi trạng thái và đẩy các lá ở giữa bàn. */}
        <span className="grid min-w-0 text-left">
          <span className="col-start-1 row-start-1 block truncate text-sm font-semibold leading-tight text-white phone:text-xs">
            {name}
          </span>
          <span
            aria-hidden
            className="invisible col-start-1 row-start-2 block whitespace-nowrap text-xs leading-tight tabular-nums phone:text-[10px]"
          >
            Suy nghĩ… 00s
          </span>
          <span
            className={`col-start-1 row-start-2 block whitespace-nowrap text-xs leading-tight tabular-nums phone:text-[10px] ${
              dead
                ? "text-[#f2777a]"
                : isTurn || thinking !== null
                  ? "text-orange-300"
                  : isNext
                    ? "text-slate-300"
                    : "text-slate-500"
            }`}
            data-testid={thinking !== null ? "ek-thinking" : undefined}
          >
            {chip}
          </span>
        </span>
        {!dead && (
          <span
            className="ml-1 grid h-7 min-w-7 place-items-center rounded-full bg-white/10 px-1.5 text-sm font-medium tabular-nums text-slate-100 phone:ml-0 phone:h-5 phone:min-w-5 phone:text-xs"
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
  const [naming, setNaming] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  // Tay bài quá FAN_MAX lá: chỉ bày một "cửa sổ" FAN_MAX lá, kéo/vuốt ngang để xoay quạt.
  const [fanFocus, setFanFocus] = useState<number | null>(null);
  const [fanDragging, setFanDragging] = useState(false);
  const fanDragged = useRef(false);
  // Số lá mỗi bên đỉnh vô lăng hiển thị được (đo theo khoảng trống thật trên bàn).
  // Bán kính vòng (đơn vị --ch): vừa khoảng trống giữa chip tên và nút Rút bài.
  const [wheelR, setWheelR] = useState(5);
  // Khoảng từ đáy khung tay bài tới mép dưới (trong) của bàn: lá chìm tới đúng mép bàn.
  const [wheelB, setWheelB] = useState(0);
  const fanWheel = useRef(0);

  // Đã bấm ĐÁNH lá cần mục tiêu: chờ bấm vào đối thủ trên bàn.
  const [picking, setPicking] = useState(false);
  const tableRef = useRef<HTMLElement>(null);
  // Thông báo Mèo Nổ (position: fixed) canh giữa theo bàn chơi, không theo cả cửa sổ
  // (trên desktop bàn bị lệch vì có cột bên cạnh).
  useEffect(() => {
    const table = tableRef.current;
    if (!table) return;
    const root = document.documentElement;
    const sync = () => {
      const r = table.getBoundingClientRect();
      root.style.setProperty("--ek-table-cx", `${r.left + r.width / 2}px`);
    };
    sync();
    window.addEventListener("resize", sync);
    const ro =
      typeof ResizeObserver === "function" ? new ResizeObserver(sync) : null;
    ro?.observe(table);
    return () => {
      window.removeEventListener("resize", sync);
      ro?.disconnect();
      root.style.removeProperty("--ek-table-cx");
    };
  }, []);

  // 3 chồng bài nằm đúng tâm dọc của bàn: đo vị trí tự nhiên rồi dịch cả cụm (biến
  // --ek-mid-dy), chặn để phần chữ dưới chồng không chạm tay bài / hàng đối thủ trên.
  const midRef = useRef<HTMLDivElement>(null);
  const midDy = useRef(0);
  const centerKey = `${view.hand.length}|${view.players.length}`;
  useLayoutEffect(() => {
    const table = tableRef.current;
    const mid = midRef.current;
    if (!table || !mid) return;
    let frame = 0;
    const measure = () => {
      const pile = mid.querySelector<HTMLElement>('[data-ek="pile-top"]');
      const grid = pile?.closest<HTMLElement>("[data-ek-mid-grid]");
      if (!pile || !grid) return;
      const cur = midDy.current;
      const tr = table.getBoundingClientRect();
      const p = pile.getBoundingClientRect();
      // Điện thoại: đặt cụm cao hơn tâm bàn một chút cho xa bài trên tay.
      const lift = window.matchMedia?.(
        "(orientation: landscape) and (max-height: 540px)",
      ).matches
        ? 10
        : 0;
      const targetCy = tr.top + table.clientTop + table.clientHeight / 2 - lift;
      let dy = targetCy - (p.top + p.height / 2 - cur);
      const cells = [...grid.children].map((el) => el.getBoundingClientRect());
      const top = Math.min(...cells.map((r) => r.top)) - cur;
      const bottom = Math.max(...cells.map((r) => r.bottom)) - cur;
      const cards = [
        ...table.querySelectorAll<HTMLElement>(
          '[data-ek="hand"] [data-card-id]',
        ),
      ].map((el) => el.getBoundingClientRect().top);
      const hand = table.querySelector<HTMLElement>(
        '[aria-label="Bài trên tay"]',
      );
      const handTop = cards.length
        ? Math.min(...cards)
        : (hand?.getBoundingClientRect().top ?? tr.bottom);
      dy = Math.min(dy, handTop - 6 - bottom);
      const row = table.querySelector<HTMLElement>('[data-ek="top-row"]');
      if (row) dy = Math.max(dy, row.getBoundingClientRect().bottom + 4 - top);
      dy = Math.round(dy);
      if (dy !== cur) {
        midDy.current = dy;
        mid.style.setProperty("--ek-mid-dy", `${dy}px`);
      }
    };
    measure();
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener("resize", schedule);
    const ro =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(schedule)
        : null;
    ro?.observe(table);
    const hand = table.querySelector('[aria-label="Bài trên tay"]');
    if (hand) ro?.observe(hand);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      ro?.disconnect();
    };
  }, [centerKey]);

  const handOverflow = view.hand.length > FAN_MAX;
  useEffect(() => {
    const table = tableRef.current;
    if (!table || !handOverflow) return;
    let frame = 0;
    const measure = () => {
      const hand = table.querySelector<HTMLElement>('[data-ek="hand"]');
      const card = hand?.querySelector<HTMLElement>("[data-card-id]");
      if (!hand || !card) return;
      const r = hand.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      let half = r.width / 2;
      // Chip tên của mình và cột nút Rút bài: chỉ tính khi nằm ngang hàng với tay bài.
      const blockers = [
        table.querySelector<HTMLElement>('[data-ek="self-chip"]'),
        table.querySelector<HTMLElement>('[data-ek="hand-actions"]'),
      ];
      for (const el of blockers) {
        const b = el?.getBoundingClientRect();
        if (!b || b.width === 0 || b.bottom <= r.top || b.top >= r.bottom)
          continue;
        if (b.right <= cx) half = Math.min(half, cx - b.right);
        else if (b.left >= cx) half = Math.min(half, b.left - cx);
      }
      // Vòng thoải (R lớn); lá vươn ra hai bên thì nằm dưới chip tên / nút Rút bài (nổi bên trên).
      const w = card.offsetWidth;
      const tr = table.getBoundingClientRect();
      setWheelB(
        Math.max(
          0,
          Math.round(tr.top + table.clientTop + table.clientHeight - r.bottom),
        ),
      );
      setWheelR(Math.min(9, Math.max(5, (half - 10) / w - 0.6)));
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener("resize", schedule);
    const ro =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(schedule)
        : null;
    ro?.observe(table);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      ro?.disconnect();
    };
  }, [handOverflow]);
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
  const addToasts = (items: { id: number; text: string }[]) => {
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
  };
  useEffect(() => {
    if (view.notices.length === 0 || lastNotice.current === noticeKey) return;
    lastNotice.current = noticeKey;
    addToasts(
      view.notices.map((notice, index) => ({
        id: version * 10 + index,
        text:
          notice.type === "RECEIVED"
            ? `Bạn nhận "${cardName(notice.cardId)}" từ ${nameOf(notice.from)}`
            : `${nameOf(notice.to)} đã lấy "${cardName(notice.cardId)}" của bạn`,
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noticeKey]);

  // Đối thủ đánh lá nhắm vào mình: chỉ báo bằng toast (không vẽ mũi tên).
  const aimedAtMe =
    view.phase === "REACTION_WINDOW" &&
    pending?.action?.target === view.you &&
    pending.action.by !== view.you
      ? pending.action
      : null;
  const aimedKey = aimedAtMe
    ? `${aimedAtMe.by}:${aimedAtMe.cardIds.join(",")}`
    : "";
  const lastAimed = useRef("");
  useEffect(() => {
    if (!aimedAtMe || lastAimed.current === aimedKey) return;
    lastAimed.current = aimedKey;
    const what =
      aimedAtMe.kind === "COMBO"
        ? `bộ ${aimedAtMe.cardIds.length} lá`
        : `"${cardName(aimedAtMe.cardIds[0])}"`;
    addToasts([
      {
        id: version * 10 + 9,
        text: `${nameOf(aimedAtMe.by)} đánh ${what} chọn bạn`,
      },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aimedKey]);

  // Thông báo "Lượt của bạn" khoảng 2 giây mỗi khi tới lượt mình (như Bomb Buster).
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
      explodedAtMount.current ? 0 : EXPLODE_DELAY_SELF_MS + EXPLODE_FX_MS,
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
  // Hết ván: bàn đứng yên END_PAUSE_MS cho mọi người thấy cú nổ cuối, rồi người thắng thấy màn
  // "BẠN THẮNG!" (bấm OK), người nổ cuối thấy màn "BÙM!"; xong mới tới bảng xếp hạng.
  // Vào lại trang khi ván đã xong: không chờ lại.
  const finishedAtMount = useRef(view.finished);
  const [endReady, setEndReady] = useState(view.finished);
  useEffect(() => {
    if (!view.finished || endReady) return;
    const timer = setTimeout(
      () => setEndReady(true),
      finishedAtMount.current ? 0 : END_PAUSE_MS,
    );
    return () => clearTimeout(timer);
  }, [view.finished, endReady]);
  const won = view.finished && view.winnerId === view.you;
  const winKey = `ek-win-seen:${gameId ?? roomCode}:${view.you}`;
  const [winClosed, setWinClosed] = useState(() => {
    try {
      return !!sessionStorage.getItem(winKey);
    } catch {
      return false;
    }
  });
  const closeWin = () => {
    try {
      sessionStorage.setItem(winKey, "1");
    } catch {
      // bỏ qua
    }
    setWinClosed(true);
  };
  const showWin = won && endReady && !winClosed;

  // See the Future: kết quả mới hiện ở giữa màn hình, OK để đóng (nhớ theo tab để tải lại
  // trang không bật lại). Xem lại ở ô See the Future trong cột bên / ngăn kéo.
  const peekId = view.peek?.length
    ? `ek-peek-seen:${gameId ?? roomCode}:${view.peek.join(",")}`
    : null;
  const [closedPeek, setClosedPeek] = useState<string | null>(null);
  const peekSeen = useMemo(() => {
    if (!peekId) return true;
    if (closedPeek === peekId) return true;
    try {
      return !!sessionStorage.getItem(peekId);
    } catch {
      return false;
    }
  }, [peekId, closedPeek]);
  const closePeek = () => {
    if (!peekId) return;
    try {
      sessionStorage.setItem(peekId, "1");
    } catch {
      // bỏ qua
    }
    setClosedPeek(peekId);
  };
  const showResults =
    view.finished &&
    endReady &&
    (!won || winClosed) &&
    (!exploded || boomClosed || boomSeen);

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

  // Mình vừa rút trúng Kitten (còn Defuse) / đang chọn chỗ nhét Kitten lại.
  const defusing =
    view.phase === "AWAITING_DEFUSE" && pending?.defuse?.player === view.you;
  const placing =
    view.phase === "AWAITING_KITTEN_PLACEMENT" &&
    pending?.placement?.player === view.you;
  const myDefuses = view.hand.filter((id) => cardType(id) === "DEFUSE");
  const playDefuse = (cardId?: string) => {
    const id = cardId ?? myDefuses[0];
    if (id) void perform({ type: "USE_DEFUSE", cardId: id });
  };

  const selIdx = hand
    .map((id, i) => (sel.includes(id) ? i : -1))
    .filter((i) => i >= 0);
  const popoverIndex = selIdx.length
    ? selIdx[Math.floor((selIdx.length - 1) / 2)]
    : -1;

  const fanOverflow = hand.length > FAN_MAX;
  const fanLast = Math.max(0, hand.length - 1);
  // Giới hạn xoay: kịch trái/phải thì cung vẫn đầy lá, hai bên cân đối.
  const wheelStep = WHEEL_GAP / wheelR;
  const wheelEdge = Math.floor(WHEEL_EDGE / wheelStep);
  const fanLo = Math.min(wheelEdge, fanLast / 2);
  const fanHi = Math.max(fanLast - wheelEdge, fanLast / 2);
  const clampFan = (n: number) => Math.min(fanHi, Math.max(fanLo, n));
  // Lá đang ở đỉnh vô lăng (có thể lẻ khi đang kéo). Mặc định là giữa tay bài.
  const fanAt = fanOverflow ? clampFan(fanFocus ?? fanLast / 2) : 0;
  const fanOverlap = hand.length > 8 ? 0.55 : hand.length > 5 ? 0.43 : 0.29;
  const shiftFan = (delta: number) =>
    setFanFocus(clampFan(Math.round(fanAt) + delta));

  // Kéo ngang để xoay vô lăng: mỗi bước bằng phần lộ ra của một lá. Nghe trên window
  // để thao tác không đứt khi con trỏ rời khỏi lá đang giữ.
  const startFanDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    fanDragged.current = false;
    // Sự kiện từ portal (vd. hộp gọi tên) vẫn nổi qua cây React: bỏ qua.
    if (!e.currentTarget.contains(e.target as Node)) return;
    if (!fanOverflow || e.button !== 0) return;
    const card = e.currentTarget.querySelector<HTMLElement>("[data-card-id]");
    const step = Math.max(16, (card?.offsetWidth ?? 60) * WHEEL_GAP);
    const x0 = e.clientX;
    const from = fanAt;
    const lo = fanLo;
    const hi = fanHi;
    const pointerId = e.pointerId;
    let at = from;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - x0;
      if (!moved && Math.abs(dx) < 8) return;
      if (!moved) {
        moved = true;
        fanDragged.current = true;
        setFanDragging(true);
        setHoverIndex(null);
      }
      at = Math.min(hi, Math.max(lo, from - dx / step));
      setFanFocus(at);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (moved) {
        setFanDragging(false);
        setFanFocus(Math.round(at));
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const wheelFan = (e: React.WheelEvent) => {
    if (!fanOverflow) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    fanWheel.current += d;
    if (Math.abs(fanWheel.current) < 40) return;
    shiftFan(fanWheel.current > 0 ? 1 : -1);
    fanWheel.current = 0;
  };

  const toggle = (id: string) => {
    clearError();
    if (defusing) {
      if (cardType(id) === "DEFUSE") playDefuse(id);
      return;
    }
    if (placing) return;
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
      className="grid h-9 w-9 place-items-center rounded-lg border border-white/15 text-slate-300 transition-colors duration-150 hover:bg-white/10 hover:text-white"
    >
      <IconX />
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
  // Mũi tên nhắm: chỉ hiện khi lá có mục tiêu đã được đánh (không gợi ý lúc đang chọn).
  const shownAction =
    view.phase === "REACTION_WINDOW"
      ? (pending?.action ?? null)
      : (linger?.action ?? null);
  const banner = view.finished
    ? "Ván đấu kết thúc"
    : ownsTurn
      ? `Lượt của bạn${view.turn.turnsRemaining > 1 ? `, còn ${view.turn.turnsRemaining} lượt` : ""}`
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
  // Điện thoại: không ai ngồi phía trên (2–3 người) thì đối thủ hai bên nằm giữa cạnh
  // trái/phải của cả bàn: lớp bọc absolute căn theo .ek-table (hàng giữa ngắn hơn bàn),
  // phương ngang giữ vị trí tĩnh của cột. Có ghế trên thì sát lên để khỏi đè tay bài.
  const sideMid =
    seats.top.length === 0
      ? " phone:absolute phone:top-1/2 phone:z-20 phone:flex phone:-translate-y-1/2 phone:flex-col phone:gap-2"
      : "";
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
        ? `Bị Attack, còn ${view.turn.turnsRemaining} lượt. Đánh tùy ý rồi rút 1 lá.`
        : "Đánh tùy ý rồi rút 1 lá để kết thúc lượt."
      : giveTo
        ? `Chọn 1 lá bài trên tay để đưa cho ${nameOf(giveTo)}.`
        : view.phase === "AWAITING_DEFUSE"
          ? `${nameOf(pending?.defuse?.player)} rút trúng Mèo Nổ và đang chọn có dùng Defuse không.`
          : view.phase === "AWAITING_KITTEN_PLACEMENT"
            ? `${nameOf(pending?.placement?.player)} đang bí mật đặt Mèo Nổ lại vào chồng rút.`
            : view.phase === "AWAITING_FAVOR_CHOICE"
              ? `${nameOf(pending?.favor?.from)} đang chọn lá để đưa cho ${nameOf(pending?.favor?.to)}.`
              : "Chờ người chơi hành động. Khi có người đánh bài, bạn vẫn đánh được Nope.";

  return (
    <GameShell
      testId="ek-board"
      title="Exploding Kitten"
      subtitle={`Phòng #${roomCode} · ${view.players.length} người · ${
        view.options.fastVariant ? "Chơi nhanh" : "Biến thể thường"
      }`}
      rules={<EkRules />}
      onLeave={view.finished ? undefined : () => setConfirmLeave(true)}
      sidebarLabel="See the Future & nhật ký ván"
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
                        <span className="text-xs tabular-nums text-slate-500">
                          #{index + 1}
                        </span>
                      </div>
                    ))}
                  </div>
                  {view.peek.some(
                    (id) => cardType(id) === "EXPLODING_KITTEN",
                  ) && (
                    <p className="mt-1 text-center text-xs font-medium text-[#f2777a]">
                      Có Mèo Nổ trong 3 lá này
                    </p>
                  )}
                </>
              ) : (
                <p className="m-auto text-center text-xs text-slate-500">
                  Đánh See the Future để xem 3 lá trên cùng chồng rút. Lá #1 là
                  lá rút tiếp theo.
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
          ref={tableRef}
          className="ek-table relative flex min-h-0 flex-1 flex-col justify-between gap-3 overflow-y-auto rounded-3xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border border-white/5 bg-[#0f2a20] p-4 phone:touch-none phone:overflow-hidden phone:overscroll-none phone:gap-1 phone:rounded-2xl phone:p-1.5"
          aria-label="Bàn chơi"
        >
          {/* Chỉ vẽ mũi tên giữa hai đối thủ: lá của mình hoặc nhắm vào mình thì không cần. */}
          {shownAction?.target &&
            shownAction.by !== view.you &&
            shownAction.target !== view.you && (
              <TargetArrows
                table={tableRef}
                from={shownAction.by}
                to={[shownAction.target]}
              />
            )}
          {/* Lượt của ai + đếm ngược: góc trên phải (điện thoại: ngay dưới cụm nút thoại/chat). */}
          <div
            className={`absolute right-3 top-3 z-20 flex max-w-[min(260px,60%)] items-center gap-2.5 rounded-xl border bg-[#0d1512]/90 py-1.5 pl-3 pr-1.5 phone:right-1.5 phone:top-[44px] phone:py-0.5 phone:pl-2.5 phone:max-w-[min(240px,40%)] phone:gap-2 phone:py-1 phone:pr-1 ${
              myTurn ? "border-orange-400/70" : "border-white/10"
            }`}
            title={turnHint}
            aria-live="polite"
          >
            <p
              className={`min-w-0 truncate text-sm font-semibold phone:text-xs ${ownsTurn ? "text-orange-300" : "text-slate-100"}`}
              data-testid="ek-banner"
            >
              {banner}
            </p>
            {!view.finished && view.phase === "TURN_ACTION" && (
              <RingTimer remaining={remaining} total={phaseTotal} />
            )}
          </div>
          {/* Cạnh trên luôn giữ chỗ (cao cố định: viên tên + bài úp) kể cả khi không ai ngồi:
            bố cục bàn giống nhau với mọi số người, đối thủ hết bài / nổ cũng không xê dịch. */}
          <div
            className="flex h-[calc(var(--co,120px)*0.92+76px)] shrink-0 flex-wrap items-start justify-center gap-3 phone:h-[calc(var(--co,120px)*0.92+34px)] phone:gap-2"
            aria-label={seats.top.length > 0 ? "Đối thủ phía trên" : undefined}
            aria-hidden={seats.top.length > 0 ? undefined : true}
            data-ek="top-row"
          >
            {seats.top.map((p) => renderSeat(p, "top"))}
          </div>

          {/* Hàng duy nhất cao đúng bằng khu giữa: cột đối thủ hai bên dài ra/ngắn lại theo số lá
            cũng không đổi kích thước khu này, nên 3 ô ở giữa luôn đứng yên. */}
          <div className="grid min-h-0 flex-1 content-center items-center gap-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)] phone:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] phone:grid-rows-[minmax(0,1fr)] phone:content-start phone:items-center phone:gap-2">
            <div
              className={`flex flex-wrap justify-center gap-3 md:flex-col md:items-start md:self-center phone:flex-col phone:items-start phone:self-start`}
            >
              <div className={`contents phone:items-start${sideMid}`}>
                {seats.left.map((p) => renderSeat(p, "left"))}
              </div>
            </div>

            <div
              ref={midRef}
              // Dịch cả cụm 3 ô cho các lá nằm đúng tâm dọc bàn (đo trong effect phía trên).
              // Chỉ dịch hình, không đổi bố cục xung quanh.
              className="relative z-10 flex translate-y-[var(--ek-mid-dy,0px)] flex-col items-center gap-6 phone:gap-1"
            >
              {/* Chiều cao cố định (lá + phần chữ/nút cao nhất bên dưới): chữ dưới các ô
                xuất hiện/biến mất khi đánh bài không làm cả hàng (đang căn giữa) nhảy lên xuống. */}
              <div
                data-ek-mid-grid
                className="grid h-[calc(var(--c,96px)*1.68+96px)] grid-cols-3 items-start justify-items-center gap-2 lg:gap-4 phone:h-[calc(var(--c,96px)*1.68+20px)] phone:gap-1"
                style={{ "--c": "var(--cp)" } as React.CSSProperties}
              >
                <div
                  className="flex w-[calc(var(--c,96px)*2)] flex-col items-center gap-1.5 text-center phone:w-[calc(var(--c,96px)*1.75)] phone:gap-1"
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
                      <span className="absolute bottom-1 rounded-md bg-black/70 px-1.5 text-sm font-semibold tabular-nums">
                        {view.drawCount}
                      </span>
                    </CardBack>
                  </div>
                  <span className="text-sm font-medium text-slate-200 phone:whitespace-nowrap phone:text-[11px]">
                    Chồng rút · {view.drawCount} lá
                  </span>
                  <span className="text-xs text-[#f2777a] phone:hidden">
                    Còn {view.kittensLeft} Mèo Nổ · {odds}% nổ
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
                  remaining={remaining}
                  total={phaseTotal}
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
                  className="flex w-[calc(var(--c,96px)*2)] cursor-pointer flex-col items-center gap-1.5 rounded-xl text-center transition-colors duration-150 hover:bg-white/5 disabled:cursor-default phone:w-[calc(var(--c,96px)*1.75)] phone:gap-1"
                >
                  {discardTop ? (
                    <div data-ek="discard-top">
                      <CardView cardId={discardTop} size="fluidLg" />
                    </div>
                  ) : (
                    <div className="flex h-[calc(var(--c,96px)*1.68)] w-[calc(var(--c,96px)*1.2)] items-center justify-center rounded-lg border-2 border-dashed border-white/15 text-xs text-white/40">
                      Trống
                    </div>
                  )}
                  <span className="text-sm font-medium text-slate-200 phone:whitespace-nowrap phone:text-[11px]">
                    Chồng bỏ ({discardShown.length})
                  </span>
                  {lastPlay && (
                    <span className="text-xs text-slate-500 phone:hidden">
                      {nameOf(lastPlay.by as string | undefined)} vừa đánh{" "}
                      {cardName(String(lastPlay.card))}
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div
              className={`flex flex-wrap justify-center gap-3 md:flex-col md:items-end md:self-center phone:flex-col phone:items-end phone:self-start`}
            >
              <div className={`contents phone:items-end${sideMid}`}>
                {seats.right.map((p) => renderSeat(p, "right"))}
              </div>
            </div>
          </div>

          {/* Rút trúng Kitten (còn Defuse) / nhét Kitten lại: phủ khu giữa bàn, tay bài vẫn thấy. */}
          {defusing && (
            <DefusePrompt
              kittenId={drawnKitten(view, view.you)}
              defuseCount={myDefuses.length}
              remaining={remaining}
              total={phaseTotal}
              onDefuse={() => playDefuse()}
              onExplode={() => void perform({ type: "USE_DEFUSE" })}
            />
          )}
          {placing && pending?.placement && (
            <KittenPlacement
              kittenId={drawnKitten(view, view.you)}
              pileSize={pending.placement.pileSize}
              remaining={remaining}
              total={phaseTotal}
              onPlace={(position) =>
                void perform({ type: "PLACE_KITTEN", position })
              }
            />
          )}

          {/* Bản thân + tay bài */}
          {/* Lớp trên cụm chồng bài (z-10): bảng Đánh/Huỷ của lá đã chọn không bị chữ chồng bỏ đè. */}
          <div
            aria-label="Bài trên tay"
            role="region"
            className="relative z-20"
          >
            {alive ? (
              <div className="relative flex flex-col items-center gap-3 phone:gap-0">
                <div
                  className="flex items-center gap-2 self-start rounded-full border border-white/10 bg-[#0d1512]/85 py-1 pl-1 pr-3 sm:absolute sm:bottom-3 sm:left-2 sm:z-20 phone:bottom-1 phone:left-0.5 phone:flex-nowrap phone:gap-1.5 phone:whitespace-nowrap phone:py-0.5 phone:pr-2.5"
                  data-testid="ek-self"
                  data-ek-anchor={view.you}
                  data-ek="self-chip"
                >
                  <Avatar
                    playerId={view.you}
                    name={nameOf(view.you)}
                    seat={me?.seat ?? 0}
                    size={32}
                  />
                  <span className="max-w-[120px] truncate text-sm font-semibold phone:max-w-[80px] phone:text-xs">
                    {nameOf(view.you)}
                  </span>
                  <span
                    className="flex items-center gap-1 text-sm font-medium tabular-nums text-slate-200 phone:gap-0.5 phone:text-xs"
                    title={`${hand.length} lá trên tay`}
                    aria-label={`${hand.length} lá trên tay`}
                  >
                    <IconCards size={16} className="text-slate-400" />
                    {hand.length}
                  </span>
                  <span
                    className={`flex items-center gap-1 text-sm font-medium tabular-nums phone:gap-0.5 phone:text-xs ${defuseCount > 0 ? "text-[#4cc38a]" : "text-slate-500"}`}
                    title={`${defuseCount} Defuse`}
                    aria-label={`${defuseCount} Defuse`}
                  >
                    <IconDefuse size={16} />
                    {defuseCount}
                  </span>
                </div>
                <div className="min-w-0 w-full">
                  <div
                    // Phần đệm trong suốt phía trên (chỗ cho nút đánh/bỏ chọn) không bắt chuột,
                    // để không che nút đồng ý/Nope của ô hành động ngay phía trên; chỉ các lá mới bắt chuột.
                    className="pointer-events-none relative flex min-h-[calc(var(--ch,96px)*1.7+64px)] items-end justify-center px-4 pb-[calc(var(--ch,96px)*0.3)] pt-16 phone:min-h-[calc(var(--ch,96px)*1.5)] phone:px-[calc(var(--ch,96px)*2)] phone:pb-0.5 phone:pt-1"
                    data-testid="ek-hand"
                    data-ek="hand"
                    style={
                      {
                        "--c": "var(--ch)",
                        touchAction: fanOverflow ? "pan-y" : undefined,
                      } as React.CSSProperties
                    }
                    data-fan-focus={fanOverflow ? fanAt : undefined}
                    onKeyDown={(e) => {
                      if (!fanOverflow) return;
                      if (e.key === "ArrowLeft") shiftFan(-1);
                      else if (e.key === "ArrowRight") shiftFan(1);
                    }}
                    onPointerDown={startFanDrag}
                    onWheel={wheelFan}
                    onClickCapture={(e) => {
                      // Vừa kéo xoay quạt thì không tính là chạm chọn lá.
                      if (fanDragged.current) {
                        fanDragged.current = false;
                        e.stopPropagation();
                        e.preventDefault();
                      }
                    }}
                  >
                    {(() => {
                      const cards = hand.map((id, index) => {
                        // Vô lăng: góc của lá so với đỉnh; quạt thường: độ lệch so với giữa tay.
                        const theta = (index - fanAt) * wheelStep;
                        const offset = fanOverflow
                          ? 0
                          : index - (hand.length - 1) / 2;
                        // Hệ số theo --c (độ rộng lá bài) để quạt bài co giãn theo màn hình.
                        const overlap = fanOverlap;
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
                            : (index < hoverIndex ? -overlap : overlap) *
                              falloff;
                        const lift = isHover ? -0.32 : isSel ? -0.23 : 0;
                        return (
                          // Khung ngoài đứng yên để bắt chuột (không nhấp nháy khi lá bật lên);
                          // hiệu ứng dịch chuyển nằm ở lớp trong.
                          <div
                            key={id}
                            data-card-id={id}
                            className={
                              fanOverflow
                                ? "pointer-events-auto absolute bottom-[calc(var(--ch,96px)*0.3+var(--wb,0px))] left-1/2 phone:bottom-[calc(2px+var(--wb,0px))]"
                                : "pointer-events-auto relative shrink-0"
                            }
                            onMouseEnter={() => setHoverIndex(index)}
                            onMouseLeave={() => setHoverIndex(null)}
                            onFocus={() => setHoverIndex(index)}
                            onBlur={() => setHoverIndex(null)}
                            style={{
                              ...(fanOverflow
                                ? {
                                    transform: `translateX(-50%) translate(calc(var(--ch, 96px) * ${(wheelR * Math.sin(theta)).toFixed(3)}), calc(var(--ch, 96px) * ${(wheelR * (1 - Math.cos(theta))).toFixed(3)})) rotate(${((theta * 180) / Math.PI).toFixed(2)}deg)`,
                                    transformOrigin: "50% 100%",
                                    // Quay quá nửa vòng thì đã chìm hẳn dưới mép dưới.
                                    visibility:
                                      Math.abs(theta) > 1.75
                                        ? "hidden"
                                        : undefined,
                                    transition: fanDragging
                                      ? "none"
                                      : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                                  }
                                : {
                                    marginLeft:
                                      index === 0
                                        ? 0
                                        : `calc(var(--ch, 96px) * ${-overlap})`,
                                  }),
                              // Lá đã chọn giữ thứ tự chồng tự nhiên (chỉ nhô lên) để không che lá nằm giữa.
                              zIndex: isHover ? 50 : index,
                            }}
                          >
                            {(myTurn || reactionTurn) &&
                              index === popoverIndex && (
                                <div
                                  className="absolute left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2 whitespace-nowrap rounded-xl border border-white/10 bg-[#111916]/95 px-2 py-2 shadow-xl shadow-black/50"
                                  style={{
                                    bottom:
                                      "calc(100% + var(--ch, 96px) * 0.4)",
                                    // Vô lăng: xoay ngược để bảng nút luôn nằm ngang.
                                    ...(fanOverflow && theta !== 0
                                      ? {
                                          transform: `translateX(-50%) rotate(${((-theta * 180) / Math.PI).toFixed(2)}deg)`,
                                          transformOrigin: "50% 100%",
                                        }
                                      : {}),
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
                                          className="grid h-9 w-9 place-items-center rounded-lg bg-[#e5484d] text-white transition-[filter] duration-150 hover:brightness-110"
                                        >
                                          <IconPlay />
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
                                      <span className="text-xs font-medium text-orange-300">
                                        Chọn một đối thủ trên bàn
                                      </span>
                                      {cancelButton}
                                    </div>
                                  ) : canPlay ? (
                                    <>
                                      {needsName && (
                                        <button
                                          type="button"
                                          onClick={() => setNaming(true)}
                                          className={`ek-name-trigger ${named ? "is-set" : ""}`}
                                          aria-label="Gọi tên lá muốn lấy"
                                        >
                                          {named
                                            ? `Gọi: ${cardName(named)}`
                                            : "Gọi tên 1 lá..."}
                                        </button>
                                      )}
                                      {needsName && naming && (
                                        <NamePicker
                                          value={named}
                                          onPick={(type) => {
                                            setNamed(type);
                                            setNaming(false);
                                          }}
                                          onClose={() => setNaming(false)}
                                        />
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
                                          className="grid h-9 w-9 place-items-center rounded-lg bg-orange-400 text-[#1a0f06] transition-[filter] duration-150 hover:brightness-110 disabled:opacity-40"
                                        >
                                          <IconPlay />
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
                                className={
                                  hiding.includes(id) ? "opacity-0" : ""
                                }
                                selected={isSel}
                                glow={
                                  (view.phase === "REACTION_WINDOW" &&
                                    cardType(id) === "NOPE") ||
                                  (defusing && cardType(id) === "DEFUSE")
                                }
                                onClick={() => toggle(id)}
                              />
                            </div>
                          </div>
                        );
                      });
                      // Vô lăng: lớp cắt chạm đúng mép dưới bàn (lá chìm xuống bị cắt, không tạo
                      // vùng cuộn); hai bên lá đi dưới chip tên / nút Rút bài.
                      return fanOverflow ? (
                        <div
                          className="pointer-events-none absolute inset-x-0 z-0 overflow-hidden"
                          style={
                            {
                              top: "-100vh",
                              bottom: -wheelB,
                              "--wb": `${wheelB}px`,
                            } as React.CSSProperties
                          }
                        >
                          {cards}
                        </div>
                      ) : (
                        cards
                      );
                    })()}
                    {hand.length === 0 && (
                      <p className="text-sm text-slate-400">Bạn hết bài.</p>
                    )}
                  </div>
                </div>

                <div
                  data-ek="hand-actions"
                  className="flex w-full flex-col gap-2 sm:absolute sm:bottom-3 sm:right-2 sm:w-[180px] phone:bottom-1 phone:right-0.5 phone:w-[calc(var(--ch,96px)*1.9)] phone:gap-1"
                >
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
                          className="rounded-lg border border-white/10 bg-[#111916]/95 px-3 py-2 text-xs font-medium text-slate-100 shadow-lg shadow-black/40"
                        >
                          {toast.text}
                        </div>
                      ))}
                    </div>
                  )}
                  {(defusing || placing) && (
                    <span
                      className="text-xs text-slate-300"
                      data-testid="ek-hand-locked"
                    >
                      Lượt của bạn kết thúc ngay khi đặt xong Mèo Nổ. Bài trên
                      tay tạm khoá.
                    </span>
                  )}
                  {giveTo && (
                    <span
                      className="text-sm font-medium text-orange-300"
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
                      className="h-12 rounded-[10px] bg-orange-400 px-4 text-base font-semibold text-[#1a0f06] transition-[filter] duration-150 hover:brightness-110 phone:h-10"
                    >
                      Rút bài
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p className="flex min-h-[calc(var(--ch,96px)*1.7+64px)] items-center justify-center text-center font-medium text-slate-300 phone:min-h-[calc(var(--ch,96px)*1.5)] phone:text-sm">
                Bạn đã nổ. Bạn vẫn xem được các đối thủ chơi tiếp.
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
            <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
              <input
                type="checkbox"
                className="h-4 w-4 accent-orange-400"
                checked={groupDiscard}
                onChange={(event) => setGroupDiscard(event.target.checked)}
              />
              Gộp lá giống nhau
            </label>
          </div>
          <div
            className="ek-scroll mt-3 flex max-h-[60vh] flex-wrap justify-center gap-2 overflow-y-auto p-1 pt-3 phone:mt-1 phone:max-h-[calc(100dvh-150px)]"
            data-testid="ek-discard-list"
          >
            {groupDiscard
              ? discardGroups.map((group) => (
                  <div
                    key={group.type}
                    className="relative"
                    data-testid="ek-discard-group"
                  >
                    <span className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 rounded-full border border-white/15 bg-[#111916] px-2 text-xs font-medium tabular-nums text-slate-100">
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
            <Avatar
              playerId={view.you}
              name={nameOf(view.you)}
              seat={me?.seat ?? 0}
              size={110}
            />
            <strong>Lượt của bạn</strong>
          </div>
        </div>
      )}

      {showWin && (
        <WinOverlay
          lastOut={(() => {
            const last = view.players.find((p) => p.placement === 2);
            return last
              ? { name: nameOf(last.id), left: last.status === "LEFT" }
              : null;
          })()}
          onContinue={closeWin}
        />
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

      <KittenAlert
        view={view}
        nameOf={nameOf}
        remaining={remaining}
        total={phaseTotal}
      />

      {view.peek && !peekSeen && !view.finished && (
        <PeekModal cards={view.peek} onClose={closePeek} />
      )}

      <CardZoomLayer />

      <DrawAnimation
        view={view}
        onHide={(id) => setHiding((c) => [...c, id])}
        onShow={(id) => setHiding((c) => c.filter((x) => x !== id))}
      />

      {/* Hộp thoại theo phase */}
      {confirmLeave && !view.finished && (
        <ConfirmLeaveDialog
          message={
            alive
              ? "Bạn bị loại khỏi ván này và rời phòng. Bài trên tay bị bỏ. Những người còn lại chơi tiếp."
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
              ? "Bạn là người sống sót cuối cùng"
              : `${nameOf(view.winnerId)} thắng`
          }
          tone={view.winnerId === view.you ? "emerald" : "amber"}
        >
          <ol className="mb-4 space-y-1 text-left">
            {[...view.players]
              .sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99))
              .map((player) => (
                <li
                  key={player.id}
                  className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2"
                >
                  <span className="font-medium tabular-nums">
                    #{player.placement ?? "-"} {nameOf(player.id)}
                    {player.id === view.you ? " (bạn)" : ""}
                  </span>
                  <span className="text-xs text-slate-400">
                    {player.status === "ALIVE"
                      ? "Sống sót"
                      : player.status === "LEFT"
                        ? "Đã rời bàn"
                        : "Đã nổ"}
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
              Về phòng chờ
            </button>
          </div>
        </Modal>
      )}
    </GameShell>
  );
}
