"use client";

import React, { memo } from "react";
import {
  CARD_BACK_IMAGE,
  cardImage,
  diseaseName,
} from "../../../lib/games/side-effect/cards";
import {
  fanLayout,
  SEAT_GAP,
  SIDE_PANEL_H,
  seatUnit,
  type SeatPos,
  type Size,
} from "../../../lib/games/side-effect/seatLayout";
import type {
  SEConditionEntry,
  SEPlayer,
} from "../../../lib/games/side-effect/types";
import PlayerFace from "../../PlayerFace";
import { VoiceAvatar } from "../../VoiceIndicator";
import { Condition, type StackMark, type ZoomHandler } from "./Condition";
import { TimerRing } from "./TurnHud";

/** Đồng hồ hiện trong khung tên người đang phải thao tác. */
export type SeatTimer = {
  remaining: number | null;
  total: number;
  /** Số lá đã đánh trong lượt (null: không hiện, vd. đang xử lý hình phạt). */
  played: number | null;
};

function PanelTimer({ timer, size }: { timer: SeatTimer; size: number }) {
  return (
    <span className="se-panel-timer" data-testid="se-panel-timer">
      <TimerRing remaining={timer.remaining} total={timer.total} size={size} />
      {timer.played !== null && (
        <small data-testid="se-played">{timer.played}/2 lá</small>
      )}
    </span>
  );
}

export type SeatHandlers = {
  onPickStack: (playerId: string, entry: SEConditionEntry) => void;
  onPickMedicine: (playerId: string, entry: SEConditionEntry) => void;
  onGive: (playerId: string) => void;
  onOpen: (playerId: string) => void;
  onZoom: ZoomHandler;
  dropProps: (onDrop: () => void) => React.HTMLAttributes<HTMLElement>;
};

/** "DIS_A:target,DIS_B:symptom" → bản đồ cách tô sáng (chuỗi để memo so sánh nhanh). */
export function parseMarks(key: string): Record<string, StackMark> {
  const out: Record<string, StackMark> = {};
  for (const part of key.split(",")) {
    if (!part) continue;
    const [id, mark] = part.split(":");
    out[id] = mark as StackMark;
  }
  return out;
}

function badges(player: SEPlayer): { text: string; tone: string }[] {
  const out: { text: string; tone: string }[] = [];
  if (player.status !== "ALIVE") return [{ text: "Đã rời bàn", tone: "muted" }];
  if (player.skipTurns > 0)
    out.push({ text: `Nghỉ ${player.skipTurns} lượt`, tone: "warn" });
  if (player.noPlayTurns > 0) out.push({ text: "Cấm đánh bài", tone: "warn" });
  if (player.noDrawTurns > 0) out.push({ text: "Cấm rút bài", tone: "warn" });
  return out;
}

/** Panel thông tin của một ghế: luôn nằm thẳng để dễ đọc. */
export function SeatPanel({
  player,
  name,
  isTurn,
  giveTarget,
  onGive,
  dropProps,
  style,
  compact = false,
  side = false,
  timer = null,
}: {
  player: SEPlayer;
  name: string;
  isTurn: boolean;
  giveTarget: boolean;
  onGive?: () => void;
  dropProps?: SeatHandlers["dropProps"];
  style?: React.CSSProperties;
  compact?: boolean;
  /** Panel gọn của ghế hai bên: tên, số lá, huy hiệu xếp dọc. */
  side?: boolean;
  timer?: SeatTimer | null;
}) {
  const sus = player.susceptible.map(diseaseName).join(", ");
  return (
    <div
      className={`se-panel ${isTurn ? "is-turn" : ""} ${giveTarget ? "is-target" : ""} ${compact ? "is-compact" : ""} ${side ? "is-side" : ""}`}
      style={style}
      data-fly-id={`seat:${player.id}`}
      {...(giveTarget && onGive ? dropProps?.(onGive) : {})}
    >
      <div className="se-panel-head">
        <VoiceAvatar playerId={player.id} className="se-avatar">
          <PlayerFace playerId={player.id} name={name} />
        </VoiceAvatar>
        <span className="se-panel-name">
          <b>{name}</b>
          <small>{player.handCount} lá trên tay</small>
        </span>
        {timer && !(giveTarget && onGive) && (
          <PanelTimer timer={timer} size={compact || side ? 26 : 30} />
        )}
        {giveTarget && onGive && (
          <button
            type="button"
            className="se-give"
            onClick={onGive}
            aria-label={`Nhét bệnh cho ${name}`}
          >
            Nhét bệnh
          </button>
        )}
      </div>
      <div className="se-badges">
        {badges(player).map((b) => (
          <span key={b.text} className={`se-badge is-${b.tone}`}>
            {b.text}
          </span>
        ))}
        {sus && (
          <span className="se-badge is-sus" title={`Dễ nhiễm: ${sus}`}>
            Dễ nhiễm: {sus}
          </span>
        )}
      </div>
    </div>
  );
}

/** Quạt lá úp của đối thủ, xoè theo cung như tay bài của bạn (tối đa vẽ 8 lá), kèm số lá. */
export function OpponentHand({
  count,
  card,
  width,
  height,
  counterRotate = 0,
}: {
  count: number;
  card: Size;
  width: number;
  height: number;
  /** Xoay ngược số đếm để luôn đọc thẳng. */
  counterRotate?: number;
}) {
  const fan = fanLayout(Math.min(count, 8), card.w, null);
  return (
    <span className="se-opp-hand" style={{ width, height }} aria-hidden="true">
      {fan.map((f, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- mặt sau lá bài
        <img
          key={i}
          src={CARD_BACK_IMAGE}
          alt=""
          draggable={false}
          style={{
            width: card.w,
            height: card.h,
            marginLeft: -card.w / 2,
            transform: `translateX(${f.x}px) rotate(${f.rotate}deg)`,
          }}
        />
      ))}
      <span
        className="se-opp-count"
        style={{ transform: `rotate(${counterRotate}deg)` }}
      >
        {count}
      </span>
    </span>
  );
}

type SeatProps = {
  player: SEPlayer;
  name: string;
  pos: SeatPos;
  panel: { x: number; y: number; scale: number };
  /** Kích thước panel chưa thu nhỏ. */
  panelSize: Size;
  card: Size;
  isTurn: boolean;
  marksKey: string;
  medicineTarget: boolean;
  giveTarget: boolean;
  handlers: SeatHandlers;
  /** Chỉ ghế đang phải thao tác có đồng hồ (ghế khác null để memo không vẽ lại). */
  timer: SeatTimer | null;
};

/**
 * Ghế đối thủ trên màn lớn: dựng giống khu của bạn (panel + Thể Trạng ở hàng trước, quạt bài úp
 * sát mép bàn) rồi xoay cả cụm về phía người đó ngồi.
 */
export const Seat = memo(function Seat({
  player,
  name,
  pos,
  panel,
  panelSize,
  card,
  isTurn,
  marksKey,
  medicineTarget,
  giveTarget,
  handlers,
  timer,
}: SeatProps) {
  const k = panel.scale / pos.scale;
  const side = Math.abs(pos.rotation) === 90;
  const g = seatUnit(card, panelSize, k, side);
  const marks = parseMarks(marksKey);
  // Panel luôn nằm ngang cho dễ đọc: xoay ngược lại góc của ghế. Ghế hai bên dùng panel gọn
  // (rộng bằng chiều sâu hàng Thể Trạng).
  const panelTurn = -pos.rotation;
  const panelBox = side
    ? { width: g.rowH / k, height: panelSize.h * SIDE_PANEL_H }
    : {};
  return (
    <section
      className={`se-seat ${isTurn ? "is-turn" : ""} ${giveTarget ? "is-target" : ""}`}
      data-testid={`se-player-${player.id}`}
      aria-label={name}
    >
      <div
        className="se-seat-rot"
        style={{
          left: pos.x,
          top: pos.y,
          width: g.w,
          height: g.h,
          // pos là điểm trục (giữa hàng Thể Trạng): xoay và thu nhỏ quanh điểm đó.
          transformOrigin: `${g.axis}px ${g.h / 2}px`,
          transform: `translate(${-g.axis}px, ${-g.h / 2}px) rotate(${pos.rotation}deg) scale(${pos.scale})`,
        }}
      >
        <div
          className="se-seat-panel"
          style={{ left: 0, top: 0, width: g.pw, height: g.rowH }}
        >
          <SeatPanel
            player={player}
            name={name}
            isTurn={isTurn}
            giveTarget={giveTarget}
            onGive={() => handlers.onGive(player.id)}
            dropProps={handlers.dropProps}
            side={side}
            timer={timer}
            style={{
              ...panelBox,
              left: "50%",
              top: "50%",
              transform: `translate(-50%, -50%) rotate(${panelTurn}deg) scale(${k})`,
            }}
          />
        </div>
        <div
          className="se-seat-cond"
          style={{
            position: "absolute",
            left: g.pw + SEAT_GAP,
            top: (g.rowH - g.stackH) / 2,
            // Đủ chỗ 4 lá: các lá canh giữa, thẳng hàng với quạt bài úp phía sau.
            width: g.rowW,
          }}
          {...(giveTarget
            ? handlers.dropProps(() => handlers.onGive(player.id))
            : {})}
        >
          <Condition
            entries={player.condition}
            card={card}
            marks={marks}
            medicineTarget={medicineTarget}
            counterRotate={-pos.rotation}
            label={`Thể Trạng của ${name}`}
            onPick={(entry) => handlers.onPickStack(player.id, entry)}
            onPickMedicine={(entry) =>
              handlers.onPickMedicine(player.id, entry)
            }
            onZoom={handlers.onZoom}
            dropProps={handlers.dropProps}
          />
        </div>
        <div
          className="se-seat-fan"
          style={{
            left: g.pw + SEAT_GAP,
            top: g.rowH + SEAT_GAP,
            width: g.rowW,
          }}
        >
          <OpponentHand
            count={player.handCount}
            card={g.back}
            width={g.rowW}
            height={g.fanH}
            counterRotate={-pos.rotation}
          />
        </div>
      </div>
    </section>
  );
});

/** Ghế đối thủ trên điện thoại: một ô gồm tên và hàng lá mini; chạm để mở chi tiết. */
/**
 * Ô đối thủ trên điện thoại: tên, số lá, đồng hồ, hàng lá Thể Trạng thu nhỏ. Đang chọn lá thì
 * lá là mục tiêu có viền mảnh (chạm để đánh), lá còn lại tối đi; chạm chỗ khác để xem lá thật.
 */
export const MiniSeat = memo(function MiniSeat({
  player,
  name,
  box,
  mini,
  isTurn,
  picking,
  marksKey,
  medicineTarget,
  giveTarget,
  handlers,
  timer,
}: {
  player: SEPlayer;
  name: string;
  box: { x: number; y: number; w: number; h: number };
  mini: Size;
  isTurn: boolean;
  /** Bạn đang chọn một lá trên tay. */
  picking: boolean;
  marksKey: string;
  medicineTarget: boolean;
  giveTarget: boolean;
  handlers: SeatHandlers;
  timer: SeatTimer | null;
}) {
  const extra = badges(player).map((b) => b.text);
  const marks = parseMarks(marksKey);
  const open = () =>
    giveTarget ? handlers.onGive(player.id) : handlers.onOpen(player.id);
  return (
    <section
      className={`se-mini ${isTurn ? "is-turn" : ""} ${picking ? "is-picking" : ""} ${giveTarget ? "is-give" : ""}`}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      data-testid={`se-player-${player.id}`}
      data-fly-id={`seat:${player.id}`}
      aria-label={name}
    >
      <button
        type="button"
        className="se-mini-head"
        onClick={open}
        aria-label={
          giveTarget ? `Nhét bệnh cho ${name}` : `Xem Thể Trạng của ${name}`
        }
      >
        <VoiceAvatar playerId={player.id} className="se-avatar se-avatar-sm">
          <PlayerFace playerId={player.id} name={name} />
        </VoiceAvatar>
        <b>{name}</b>
        <small>{player.handCount} lá</small>
        {giveTarget && <em className="se-mini-give">Nhét bệnh</em>}
        {timer && (
          <TimerRing
            remaining={timer.remaining}
            total={timer.total}
            size={22}
          />
        )}
      </button>
      <span className="se-mini-row">
        {player.condition.map((c) => {
          const mark = marks[c.cardId] ?? null;
          const medTarget = medicineTarget && !!c.medicine;
          const hit = mark === "target" || mark === "symptom" || medTarget;
          const label = `${diseaseName(c.key)}${c.medicine ? " (đã điều trị)" : ""}`;
          return (
            <button
              key={c.cardId}
              type="button"
              className={`se-mini-card ${c.medicine ? "is-treated" : ""} ${mark ? `is-${mark}` : ""} ${medTarget ? "is-med-target" : ""} ${hit ? "is-hit" : ""}`}
              style={{ width: mini.w, height: mini.h }}
              data-card-id={c.cardId}
              data-fly-id={`stack:${c.cardId}`}
              aria-label={hit ? `Chọn ${label}` : label}
              onClick={() => {
                if (mark === "target" || mark === "symptom")
                  handlers.onPickStack(player.id, c);
                else if (medTarget) handlers.onPickMedicine(player.id, c);
                else open();
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh */}
              <img src={cardImage(c.cardId)} alt="" draggable={false} />
              {c.medicine && (
                // eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh
                <img
                  className="se-mini-med"
                  src={cardImage(c.medicine)}
                  alt=""
                  data-fly-id={`med:${c.medicine}`}
                  draggable={false}
                />
              )}
            </button>
          );
        })}
        {player.condition.length === 0 && (
          <span className="se-mini-healthy">Khỏe mạnh</span>
        )}
      </span>
      {extra.length > 0 && (
        <span className="se-mini-flags">{extra.join(" · ")}</span>
      )}
    </section>
  );
});
