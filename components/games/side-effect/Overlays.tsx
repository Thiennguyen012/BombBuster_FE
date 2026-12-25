"use client";

import React from "react";
import { cardImage, cardTitle } from "../../../lib/games/side-effect/cards";
import type { Size } from "../../../lib/games/side-effect/seatLayout";
import type {
  SEConditionEntry,
  SELogEntry,
  SEPlayer,
} from "../../../lib/games/side-effect/types";
import { GameModal } from "../../ui/GameDialogs";
import { Condition, type StackMark } from "./Condition";
import type { Box } from "./flights";
import { SeatPanel, type SeatHandlers } from "./Seat";

/** Phóng to lá trong Thể Trạng (khoảng 1.6 lần, đủ đọc chữ); có Thuốc đè thì hiện cả 2 lá. */
export function CardZoom({ cards, box }: { cards: string[]; box: Box }) {
  const w = Math.max(150, Math.min(200, (box.width / cards.length) * 1.6));
  const h = w / 0.6;
  const totalW = cards.length * w + (cards.length - 1) * 10 + 20;
  const vw = typeof window === "undefined" ? 1280 : window.innerWidth;
  const vh = typeof window === "undefined" ? 720 : window.innerHeight;
  const right = box.left + box.width + 12;
  const left =
    right + totalW <= vw ? right : Math.max(8, box.left - 12 - totalW);
  const top = Math.min(
    vh - h - 28,
    Math.max(8, box.top + box.height / 2 - h / 2),
  );
  return (
    <div className="se-zoom" style={{ left, top }} role="tooltip">
      {cards.map((id) => (
        <figure key={id}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh */}
          <img
            src={cardImage(id)}
            alt={cardTitle(id)}
            style={{ width: w, height: h }}
          />
          <figcaption>{cardTitle(id)}</figcaption>
        </figure>
      ))}
    </div>
  );
}

const CONFETTI_COLORS = [
  "#fbbf24",
  "#34d399",
  "#60a5fa",
  "#f472b6",
  "#a78bfa",
  "#f87171",
];

export function WinScreen({
  title,
  winner,
  winnerName,
  onView,
  onBack,
}: {
  title: string;
  winner: SEPlayer | null;
  winnerName: string;
  onView: () => void;
  onBack: () => void;
}) {
  return (
    <div className="se-win" role="dialog" aria-modal="true" aria-label={title}>
      <div className="se-confetti" aria-hidden="true">
        {Array.from({ length: 48 }, (_, i) => (
          <i
            key={i}
            style={{
              left: `${(i * 37) % 100}%`,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i % 12) * 0.18}s`,
              animationDuration: `${2.6 + (i % 5) * 0.35}s`,
              transform: `rotate(${(i * 47) % 360}deg)`,
            }}
          />
        ))}
      </div>
      <div className="se-win-panel">
        <h2>{title}</h2>
        {winner && (
          <>
            <p className="se-win-sub">Thể Trạng của {winnerName}</p>
            <Condition
              entries={winner.condition}
              card={{ w: 70, h: 70 / 0.6 }}
              marks={{}}
              medicineTarget={false}
              label={`Thể Trạng của ${winnerName}`}
            />
          </>
        )}
        <div className="gu-actions">
          <button type="button" className="gu-secondary" onClick={onView}>
            Xem bàn
          </button>
          <button
            type="button"
            className="gu-primary"
            autoFocus
            onClick={onBack}
          >
            Về phòng chờ
          </button>
        </div>
      </div>
    </div>
  );
}

/** Điện thoại: chi tiết Thể Trạng một người (lá lớn, chọn mục tiêu được ở đây). */
export function SeatSheet({
  player,
  name,
  isTurn,
  card,
  marks,
  medicineTarget,
  giveTarget,
  handlers,
  onClose,
}: {
  player: SEPlayer;
  name: string;
  isTurn: boolean;
  card: Size;
  marks: Record<string, StackMark>;
  medicineTarget: boolean;
  giveTarget: boolean;
  handlers: SeatHandlers;
  onClose: () => void;
}) {
  const pick = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <GameModal title={`Thể Trạng của ${name}`} wide>
      <SeatPanel
        player={player}
        name={name}
        isTurn={isTurn}
        giveTarget={giveTarget}
        onGive={pick(() => handlers.onGive(player.id))}
        style={{ position: "relative", margin: "0 auto 10px" }}
      />
      <div className="se-sheet-row">
        <Condition
          entries={player.condition}
          card={card}
          marks={marks}
          medicineTarget={medicineTarget}
          label={`Thể Trạng của ${name}`}
          onPick={(entry: SEConditionEntry) =>
            pick(() => handlers.onPickStack(player.id, entry))()
          }
          onPickMedicine={(entry: SEConditionEntry) =>
            pick(() => handlers.onPickMedicine(player.id, entry))()
          }
        />
      </div>
      <div className="gu-actions">
        <button
          type="button"
          className="gu-primary"
          autoFocus
          onClick={onClose}
        >
          Đóng
        </button>
      </div>
    </GameModal>
  );
}

export function LogDialog({
  log,
  describe,
  onClose,
}: {
  log: SELogEntry[];
  describe: (e: SELogEntry) => string;
  onClose: () => void;
}) {
  return (
    <GameModal title="Nhật ký ván" wide>
      <ol className="se-log" data-testid="se-log">
        {[...log].reverse().map((e) => (
          <li key={e.seq}>{describe(e)}</li>
        ))}
      </ol>
      <div className="gu-actions">
        <button
          type="button"
          className="gu-primary"
          autoFocus
          onClick={onClose}
        >
          Đóng
        </button>
      </div>
    </GameModal>
  );
}
