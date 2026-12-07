"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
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
  phaseLabel,
} from "../../../lib/games/exploding-kittens/text";
import type {
  EKPlayer,
  EKView,
} from "../../../lib/games/exploding-kittens/types";
import { CardBack, CardView } from "./CardView";
import {
  AlertBanner,
  ConfirmLeaveDialog,
  DisconnectPauseOverlay,
  GameModal,
} from "../../ui/GameDialogs";
import GameShell, { SidePanel } from "../../ui/GameShell";
import EkRules from "./EkRules";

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
    <Modal title="Nhét Mèo nổ trở lại chồng bài" tone="emerald">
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
        aria-label="Vị trí đặt Mèo nổ"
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

function FavorPrompt({
  hand,
  askerName,
  remaining,
  total,
  onGive,
}: {
  hand: string[];
  askerName: string;
  remaining: number | null;
  total: number;
  onGive: (cardId: string) => void;
}) {
  const [pick, setPick] = useState<string | null>(null);
  return (
    <Modal title={`${askerName} nhờ bạn đưa 1 lá`}>
      <div className="flex flex-wrap justify-center gap-2 pb-3 pt-3">
        {sortHand(hand).map((id) => (
          <CardView
            key={id}
            cardId={id}
            size="sm"
            selected={pick === id}
            onClick={() => setPick(id)}
          />
        ))}
      </div>
      <button
        type="button"
        disabled={!pick}
        className="w-full rounded-xl bg-amber-400 px-4 py-3 font-black text-slate-950 hover:brightness-110 disabled:opacity-40"
        onClick={() => pick && onGive(pick)}
      >
        ĐƯA LÁ NÀY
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

function OpponentSeat({
  player,
  name,
  isTurn,
  isNext,
  turnsLeft,
  selectable,
  chosen,
  onPick,
}: {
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
      className={`flex min-w-[clamp(150px,calc(var(--c,96px)*1.9),200px)] flex-col items-center gap-1.5 rounded-2xl border bg-[#0a1f1a]/80 px-3 py-2 text-center ${
        dead
          ? "border-slate-700 opacity-60"
          : isTurn
            ? "border-amber-400 shadow-[0_0_18px_rgba(251,191,36,.35)]"
            : isNext
              ? "border-sky-400/70"
              : "border-emerald-900/80"
      } ${chosen ? "ring-2 ring-emerald-400" : ""} ${selectable ? "cursor-pointer hover:border-emerald-400" : ""}`}
      data-testid={`ek-seat-${player.id}`}
    >
      <span className="flex max-w-[200px] items-center gap-2">
        <Avatar name={name} seat={player.seat} size={40} />
        <span className="min-w-0 text-left">
          <span className="block truncate text-base font-extrabold text-white">
            {dead ? "💀 " : ""}
            {name}
          </span>
          {!dead && (
            <span className="block text-xs text-slate-400">
              {player.handCount} lá trên tay
            </span>
          )}
        </span>
      </span>
      {!dead && (
        <div
          className="flex space-x-[calc(var(--c,96px)*-0.38)] pt-1"
          aria-hidden="true"
        >
          {Array.from({ length: Math.min(player.handCount, 7) }).map(
            (_, index) => (
              <CardBack key={index} size="fluidSm" />
            ),
          )}
        </div>
      )}
      <span
        className={`rounded-full px-3 py-1 text-xs font-black ${
          dead
            ? "bg-red-950 text-red-300"
            : isTurn
              ? "bg-amber-400 text-slate-950"
              : isNext
                ? "bg-sky-400/20 text-sky-200"
                : "bg-slate-800 text-slate-300"
        }`}
      >
        {chip}
      </span>
    </Tag>
  );
}

/** Vòng đếm ngược tròn dùng trong khối "Lượt của ...". */
function TimerRing({
  remaining,
  total,
}: {
  remaining: number | null;
  total: number;
}) {
  const pct =
    remaining === null ? 0 : Math.max(0, Math.min(1, remaining / total));
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  return (
    <span
      className="relative grid h-14 w-14 shrink-0 place-items-center"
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
      <span className="relative font-mono text-sm font-black text-white">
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
  const [targetId, setTargetId] = useState<string | null>(null);
  const [named, setNamed] = useState("");
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const { remaining } = usePhaseClock(view, fetchGameState);

  const nameOf = (id: string | null | undefined) =>
    id ? (nicknames[id] ?? "Người chơi") : "Ai đó";
  const me = view.players.find((p) => p.id === view.you);
  const alive = me?.status === "ALIVE";
  const paused = disconnected.length > 0 && !view.finished;
  const hand = useMemo(() => sortHand(view.hand), [view.hand]);
  const sel = selected.filter((id) => view.hand.includes(id));
  const myTurn =
    view.phase === "TURN_ACTION" && view.turn.playerId === view.you && alive;
  const pending = view.pending;
  const action = pending?.action;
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
    const timer = setTimeout(
      () =>
        setToasts((current) =>
          current.filter((t) => !items.some((i) => i.id === t.id)),
        ),
      5000,
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noticeKey]);

  // Không có Không! thì không cần chờ: tự bỏ qua để cửa sổ đóng sớm.
  const autoPassed = useRef("");
  useEffect(() => {
    if (view.phase !== "REACTION_WINDOW" || !action || !alive) return;
    if ((pending?.passes ?? []).includes(view.you) || myNope) return;
    const key = `${version}`;
    if (autoPassed.current === key) return;
    autoPassed.current = key;
    void perform({ type: "PASS_REACTION", chainLength: chain.length });
  }, [
    view.phase,
    action,
    alive,
    pending?.passes,
    myNope,
    version,
    chain.length,
    view.you,
    perform,
  ]);

  // ---- chọn bài / mục tiêu
  const selTypes = Array.from(new Set(sel.map(cardType)));
  const single = sel.length === 1 ? selTypes[0] : null;
  const isCombo =
    sel.length >= 2 && selTypes.length === 1 && view.options.combosEnabled;
  const needsTarget = single === "FAVOR" || isCombo;
  const targetable = others.filter(
    (p) => p.status === "ALIVE" && p.handCount > 0,
  );
  const target = targetable.find((p) => p.id === targetId) ?? null;
  const needsName = isCombo && sel.length === 3;
  const canPlay =
    myTurn &&
    ((single !== null &&
      SOLO_PLAYABLE.includes(single) &&
      (single !== "FAVOR" || !!target)) ||
      (isCombo && !!target && (!needsName || !!named)));

  const toggle = (id: string) => {
    clearError();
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
    setTargetId(null);
    setNamed("");
  };
  const play = () => {
    if (!canPlay) return;
    if (isCombo) {
      void perform({
        type: "PLAY_COMBO",
        cardIds: sel,
        targetPlayerId: target?.id,
        ...(needsName ? { namedCardType: named } : {}),
      });
    } else {
      void perform({
        type: "PLAY_CARD",
        cardId: sel[0],
        ...(single === "FAVOR" ? { targetPlayerId: target?.id } : {}),
      });
    }
    resetSelection();
  };

  const turnPlayer = view.players.find((p) => p.id === view.turn.playerId);
  const banner = view.finished
    ? "Ván đấu kết thúc"
    : myTurn
      ? `Lượt của bạn${view.turn.turnsRemaining > 1 ? ` — còn ${view.turn.turnsRemaining} lượt` : ""}`
      : `${phaseLabel(view.phase)} · ${nameOf(turnPlayer?.id)}`;
  const phaseTotal =
    view.phase === "REACTION_WINDOW"
      ? view.options.nopeWindowMs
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
  const discardTop = view.discardPile[view.discardPile.length - 1];
  const chainOdd = chain.length % 2 === 1;
  const iPassed = (pending?.passes ?? []).includes(view.you);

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
  const renderSeat = (player: EKPlayer) => (
    <OpponentSeat
      key={player.id}
      player={player}
      name={nameOf(player.id)}
      isTurn={view.turn.playerId === player.id && !view.finished}
      isNext={nextId === player.id && !view.finished}
      turnsLeft={view.turn.turnsRemaining}
      selectable={
        myTurn &&
        needsTarget &&
        player.status === "ALIVE" &&
        player.handCount > 0
      }
      chosen={targetId === player.id}
      onPick={() => setTargetId(player.id)}
    />
  );
  const turnHint = view.finished
    ? "Ván đấu đã kết thúc."
    : myTurn
      ? view.turn.underAttack
        ? `Bị Attack · còn ${view.turn.turnsRemaining} lượt · đánh tùy ý rồi rút 1 lá`
        : "Đánh tùy ý rồi rút 1 lá để kết thúc lượt"
      : view.phase === "AWAITING_DEFUSE"
        ? `${nameOf(pending?.defuse?.player)} rút trúng Mèo nổ và đang cân nhắc...`
        : view.phase === "AWAITING_KITTEN_PLACEMENT"
          ? `${nameOf(pending?.placement?.player)} đang bí mật nhét Mèo nổ lại...`
          : view.phase === "AWAITING_FAVOR_CHOICE"
            ? `${nameOf(pending?.favor?.from)} đang chọn lá để đưa cho ${nameOf(pending?.favor?.to)}...`
            : "Chờ người chơi hành động. Bạn vẫn đánh KHÔNG! được khi có người ra bài.";

  return (
    <GameShell
      testId="ek-board"
      title="Exploding Kitten"
      icon="💣"
      subtitle={`Phòng #${roomCode} · ${view.players.length} người · ${
        view.options.fastVariant ? "Chơi nhanh" : "Biến thể thường"
      }`}
      rules={<EkRules />}
      onLeave={view.finished ? undefined : () => setConfirmLeave(true)}
      sidebar={
        <>
          {view.peek && (
            <SidePanel title="See the Future" badge="Chỉ bạn thấy">
              <p className="mb-2 text-[11px] text-slate-400">
                🔮 3 lá trên cùng (chỉ bạn thấy, lá đầu là lá sắp rút)
              </p>
              <div className="flex justify-center gap-2">
                {view.peek.map((id, index) => (
                  <div
                    key={`${id}-${index}`}
                    className="flex flex-col items-center gap-1"
                  >
                    <CardView cardId={id} size="sm" />
                    <span className="text-[10px] font-bold text-slate-400">
                      #{index + 1}
                    </span>
                  </div>
                ))}
              </div>
              {view.peek.some((id) => cardType(id) === "EXPLODING_KITTEN") && (
                <p className="mt-2 text-[11px] font-bold text-orange-400">
                  Có Mèo nổ trong 3 lá này!
                </p>
              )}
            </SidePanel>
          )}
          <SidePanel
            title="Nhật ký ván"
            ariaLabel="Nhật ký ván đấu"
            className="flex min-h-0 flex-1 flex-col"
          >
            <ol className="max-h-[320px] flex-1 space-y-2.5 overflow-y-auto pr-1 text-sm text-slate-200 [scrollbar-width:thin] [scrollbar-color:#35576d_transparent] lg:max-h-none">
              {[...view.log]
                .reverse()
                .slice(0, 24)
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
        <AlertBanner
          className="mb-3"
          message={ekError(error)}
          onClose={clearError}
          autoDismissMs={5000}
        />
      )}

      {/* Bàn chơi */}
      <section
        style={
          {
            "--c": "clamp(40px, min(6vw, calc((100dvh - 540px) / 3.6)), 112px)",
          } as React.CSSProperties
        }
        className="relative flex min-h-0 flex-1 flex-col justify-between gap-3 overflow-y-auto rounded-3xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border border-emerald-950 bg-[radial-gradient(ellipse_at_center,#0f3d2e_0%,#082219_80%)] p-4 shadow-inner"
        aria-label="Bàn chơi"
      >
        {seats.top.length > 0 && (
          <div
            className="flex flex-wrap justify-center gap-3"
            aria-label="Đối thủ phía trên"
          >
            {seats.top.map(renderSeat)}
          </div>
        )}

        <div className="grid flex-1 items-center gap-4 md:grid-cols-[200px_minmax(0,1fr)_200px]">
          <div className="flex flex-wrap justify-center gap-3 md:flex-col md:items-start md:self-center">
            {seats.left.map(renderSeat)}
          </div>

          <div className="flex flex-col items-center gap-6">
            <div className="flex items-start justify-center gap-14">
              <div className="flex flex-col items-center gap-1.5">
                <CardBack
                  size="fluid"
                  className="shadow-[3px_3px_0_#7f1d1d,6px_6px_0_#450a0a]"
                >
                  <span className="absolute bottom-1 rounded bg-black/70 px-1.5 text-sm font-black">
                    {view.drawCount}
                  </span>
                </CardBack>
                <span className="text-sm font-bold text-slate-200">
                  Chồng rút · {view.drawCount} lá
                </span>
                <span className="text-xs font-bold text-orange-400">
                  Còn {view.kittensLeft} Mèo Nổ · {odds}% nổ
                </span>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                {discardTop ? (
                  <CardView cardId={discardTop} size="fluid" />
                ) : (
                  <div className="flex h-[calc(var(--c,96px)*1.4)] w-[var(--c,96px)] items-center justify-center rounded-lg border-2 border-dashed border-emerald-800 text-xs text-emerald-200/70">
                    Trống
                  </div>
                )}
                <span className="text-sm font-bold text-slate-200">
                  Chồng bỏ ({view.discardPile.length})
                </span>
                {lastPlay && (
                  <span className="text-[11px] text-slate-400">
                    {nameOf(lastPlay.by as string | undefined)} vừa đánh{" "}
                    {cardName(String(lastPlay.card))}
                  </span>
                )}
              </div>
            </div>

            {view.phase === "REACTION_WINDOW" && action ? (
              <div
                className="flex w-full max-w-lg flex-col items-center gap-3 rounded-2xl border border-slate-700 bg-black/40 p-4"
                data-testid="ek-reaction"
              >
                <p className="text-sm font-bold text-white">
                  {nameOf(action.by)} đánh{" "}
                  <span className="text-amber-300">
                    {action.kind === "COMBO"
                      ? `${action.cardIds.length}× ${cardName(action.card)}`
                      : cardName(action.card)}
                  </span>
                  {action.target ? ` lên ${nameOf(action.target)}` : ""}
                  {action.named ? ` (gọi "${cardName(action.named)}")` : ""}
                </p>
                <div className="flex gap-1">
                  {action.cardIds.map((id) => (
                    <CardView key={id} cardId={id} size="sm" />
                  ))}
                </div>
                {chain.length > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-1 text-xs">
                    {chain.map((nope, index) => (
                      <span
                        key={`${nope.cardId}-${index}`}
                        className="rounded-full bg-red-600 px-2 py-0.5 font-black"
                      >
                        {nameOf(nope.by)}: KHÔNG!
                      </span>
                    ))}
                  </div>
                )}
                <p
                  className={`text-sm font-black ${chainOdd ? "text-red-400" : "text-emerald-300"}`}
                >
                  {chainOdd
                    ? "Hành động sẽ bị HUỶ"
                    : "Hành động sẽ được thực hiện"}
                </p>
                <div className="w-full">
                  <TimerBar remaining={remaining} total={phaseTotal} />
                </div>
                {alive && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!myNope}
                      onClick={() =>
                        myNope &&
                        void perform({
                          type: "PLAY_NOPE",
                          cardId: myNope,
                          chainLength: chain.length,
                        })
                      }
                      className="rounded-xl bg-red-600 px-6 py-2.5 text-lg font-black shadow-lg hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      KHÔNG!
                    </button>
                    <button
                      type="button"
                      disabled={iPassed}
                      onClick={() =>
                        void perform({
                          type: "PASS_REACTION",
                          chainLength: chain.length,
                        })
                      }
                      className="rounded-xl bg-slate-700 px-4 py-2.5 font-bold hover:bg-slate-600 disabled:opacity-40"
                    >
                      {iPassed ? "Đã bỏ qua" : "Bỏ qua"}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div
                className={`flex w-full max-w-md items-center gap-4 rounded-2xl border px-5 py-4 ${
                  myTurn
                    ? "border-amber-500/70 bg-amber-950/30"
                    : "border-slate-700 bg-black/30"
                }`}
              >
                {!view.finished && (
                  <TimerRing remaining={remaining} total={phaseTotal} />
                )}
                <div className="min-w-0">
                  <p
                    className={`text-lg font-black uppercase ${myTurn ? "text-amber-300" : "text-white"}`}
                    data-testid="ek-banner"
                  >
                    {banner}
                  </p>
                  <p className="text-sm text-slate-300">{turnHint}</p>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-3 md:flex-col md:items-end md:self-center">
            {seats.right.map(renderSeat)}
          </div>
        </div>

        {/* Bản thân + tay bài */}
        <div aria-label="Bài trên tay" role="region">
          {alive ? (
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center gap-2">
                  <Avatar
                    name={nameOf(view.you)}
                    seat={me?.seat ?? 0}
                    size={30}
                  />
                  <span className="text-sm font-black">
                    {nameOf(view.you)} (bạn)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {hand.length} lá trên tay
                  </span>
                  {defuseCount > 0 && (
                    <span className="text-[11px] font-bold text-emerald-400">
                      {defuseCount} Defuse sẵn sàng
                    </span>
                  )}
                </div>
                <div
                  className="flex min-h-[calc(var(--c,96px)*1.4+56px)] items-end justify-center px-4 pb-2 pt-8"
                  data-testid="ek-hand"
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
                    const shift =
                      hoverIndex === null || isHover
                        ? 0
                        : index < hoverIndex
                          ? -overlap
                          : overlap;
                    const lift = isHover ? -0.32 : isSel ? -0.23 : 0;
                    return (
                      // Khung ngoài đứng yên để bắt chuột (không nhấp nháy khi lá bật lên);
                      // hiệu ứng dịch chuyển nằm ở lớp trong.
                      <div
                        key={id}
                        className="shrink-0"
                        onMouseEnter={() => setHoverIndex(index)}
                        onMouseLeave={() => setHoverIndex(null)}
                        onFocus={() => setHoverIndex(index)}
                        onBlur={() => setHoverIndex(null)}
                        style={{
                          marginLeft:
                            index === 0
                              ? 0
                              : `calc(var(--c, 96px) * ${-overlap})`,
                          zIndex: isHover ? 50 : isSel ? 30 : index,
                        }}
                      >
                        <div
                          className="transition-transform duration-150"
                          style={{
                            transform: `translateX(calc(var(--c, 96px) * ${shift})) translateY(calc(var(--c, 96px) * ${
                              lift + (isHover ? 0 : Math.abs(offset) * 0.035)
                            })) rotate(${isHover ? 0 : offset * 2.5}deg) scale(${isHover ? 1.12 : 1})`,
                          }}
                        >
                          <CardView
                            cardId={id}
                            size="fluid"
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

              <div className="flex w-full flex-col gap-3 sm:w-[260px]">
                {sel.length > 0 && single === null && !isCombo && (
                  <p className="text-xs text-slate-400">
                    Chọn các lá giống nhau để đánh combo.
                  </p>
                )}
                {sel.length > 0 && (
                  <p className="text-xs text-slate-300">
                    Đã chọn {sel.length} lá
                    {isCombo ? " giống nhau" : ""}
                  </p>
                )}
                {myTurn && needsTarget && (
                  <span className="text-xs text-emerald-300">
                    {target
                      ? `Mục tiêu: ${nameOf(target.id)}`
                      : "Chọn một đối thủ trên bàn"}
                  </span>
                )}
                {myTurn && needsName && (
                  <select
                    value={named}
                    onChange={(event) => setNamed(event.target.value)}
                    className="rounded-lg border border-slate-600 bg-slate-800 px-2 py-2 text-sm"
                    aria-label="Gọi tên lá muốn lấy"
                  >
                    <option value="">Gọi tên 1 lá...</option>
                    {NAMEABLE_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {cardName(type)}
                      </option>
                    ))}
                  </select>
                )}
                {myTurn && (
                  <>
                    <button
                      type="button"
                      disabled={!canPlay}
                      onClick={play}
                      className="rounded-xl border-2 border-amber-400 bg-amber-400/10 px-4 py-3 text-base font-black text-amber-200 hover:bg-amber-400/20 disabled:opacity-30"
                    >
                      {isCombo
                        ? sel.length === 3
                          ? "ĐÁNH BỘ BA"
                          : "ĐÁNH ĐÔI"
                        : single
                          ? `ĐÁNH ${cardName(single).toUpperCase()}`
                          : "ĐÁNH BÀI"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetSelection();
                        void perform({ type: "DRAW" });
                      }}
                      className="rounded-xl bg-orange-400 px-4 py-4 text-xl font-black text-slate-950 shadow-lg hover:brightness-110"
                    >
                      RÚT BÀI
                    </button>
                  </>
                )}
                {sel.length > 0 && (
                  <button
                    type="button"
                    onClick={resetSelection}
                    className="rounded-xl border border-slate-600 px-3 py-2 text-sm font-bold text-slate-300 hover:bg-slate-800"
                  >
                    Bỏ chọn
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="py-6 text-center font-bold text-slate-300">
              💀 Bạn đã nổ — hãy ngồi xem các đối thủ tranh tài.
            </p>
          )}
        </div>
      </section>

      {/* Toast nhận/mất bài */}
      <div className="pointer-events-none fixed bottom-24 left-1/2 z-30 flex -translate-x-1/2 flex-col gap-1">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className="rounded-lg bg-black/85 px-4 py-2 text-sm font-bold text-amber-200 shadow-lg"
          >
            {toast.text}
          </div>
        ))}
      </div>

      {/* Hộp thoại theo phase */}
      {view.phase === "AWAITING_DEFUSE" &&
        pending?.defuse?.player === view.you && (
          <Modal title="💥 Bạn rút trúng Mèo nổ!" tone="red">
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
                DÙNG GỠ MÌN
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
      {view.phase === "AWAITING_FAVOR_CHOICE" &&
        pending?.favor?.from === view.you && (
          <FavorPrompt
            hand={view.hand}
            askerName={nameOf(pending.favor.to)}
            remaining={remaining}
            total={phaseTotal}
            onGive={(cardId) =>
              void perform({ type: "GIVE_FAVOR_CARD", cardId })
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

      {view.finished && (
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
