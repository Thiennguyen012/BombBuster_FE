"use client";

import React, { useState } from "react";
import {
  cardColor,
  cardImage,
  cardTitle,
} from "../../../lib/games/side-effect/cards";
import {
  fanLayout,
  HAND_SHOW,
  type Rect,
  type Size,
} from "../../../lib/games/side-effect/seatLayout";
import { cardDescription } from "./SeCard";

export type HandCardState = {
  id: string;
  /** Bấm được (chọn để đánh hoặc là mục tiêu bước 2 của Chẩn Đoán Sai). */
  selectable: boolean;
  /** Không có mục tiêu hợp lệ: làm mờ 40%. */
  dim: boolean;
  /** Mục tiêu bước 2 của Chẩn Đoán Sai. */
  target: boolean;
  selected: boolean;
};

/**
 * Tay bài xoè quạt ở cạnh dưới: góc xoè tối đa 40°, lá đè nhau 55% chiều rộng.
 * Chuột: rê để nhô lá lên; điện thoại: chạm lần 1 phóng to, chạm lần 2 chọn.
 */
export function Hand({
  cards,
  zone,
  card,
  compact,
  touch,
  hidden,
  note,
  onPick,
  onDragPick,
}: {
  cards: HandCardState[];
  zone: Rect;
  card: Size;
  compact: boolean;
  touch: boolean;
  /** Lá đang bay đi (đã đánh, chờ server): ẩn khỏi tay. */
  hidden: string | null;
  note: string | null;
  onPick: (id: string) => void;
  onDragPick: (id: string) => void;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const visible = cards.filter((c) => c.id !== hidden);
  const hoverIndex =
    hovered !== null && hovered < visible.length ? hovered : null;
  // Điện thoại: quạt hẹp, vừa bề ngang khu giữa.
  const fan = compact
    ? fanLayout(visible.length, card.w, null, zone.w, 14)
    : fanLayout(visible.length, card.w, hoverIndex);
  const activePeek = peek && visible.some((c) => c.id === peek) ? peek : null;
  // Lá nhô lên khi hover/chọn; phần dưới lá chìm dưới mép màn hình.
  const lift = compact ? 12 : 28;
  const sink = compact ? card.h * (1 - HAND_SHOW) : card.h * 0.2;
  // Điện thoại: ảnh phóng to phải vừa khoảng trống phía trên tay bài.
  const peekH = compact ? Math.max(120, Math.min(250, zone.y - 52)) : undefined;

  const click = (c: HandCardState) => {
    if (touch && peek !== c.id && !c.selected) {
      setPeek(c.id);
      return;
    }
    setPeek(null);
    if (c.selectable) onPick(c.id);
  };

  return (
    <div
      className={`se-hand ${compact ? "is-compact" : ""}`}
      style={{ left: zone.x, top: zone.y, width: zone.w, height: zone.h }}
      data-testid="se-hand"
      data-fly-id="hand"
      aria-label="Bài trên tay"
      role="group"
      onPointerLeave={() => setHovered(null)}
    >
      {note && (
        <p className={`se-hand-note ${compact ? "is-compact" : ""}`}>{note}</p>
      )}
      {visible.map((c, i) => {
        const up = c.selected || i === hoverIndex || c.id === activePeek;
        const title = cardTitle(c.id);
        const transform = [
          `translateX(${fan[i].x}px)`,
          up ? `translateY(${-lift}px)` : "",
          up ? "rotate(0deg)" : `rotate(${fan[i].rotate}deg)`,
          i === hoverIndex && !compact ? "scale(1.12)" : "",
        ].join(" ");
        return (
          <button
            key={c.id}
            type="button"
            className={`se-hand-card ${c.selected ? "is-selected" : ""} ${c.dim ? "is-dim" : ""} ${c.target ? "is-target" : ""} ${up ? "is-up" : ""}`}
            style={
              {
                width: card.w,
                height: card.h,
                marginLeft: -card.w / 2,
                bottom: -sink,
                transform,
                zIndex: up ? 60 : 10 + i,
                "--se-glow": cardColor(c.id),
              } as React.CSSProperties
            }
            data-card-id={c.id}
            data-hand-card={c.id}
            data-fly-id={`hand:${c.id}`}
            aria-label={title}
            title={cardDescription(c.id)}
            aria-disabled={!c.selectable || undefined}
            aria-pressed={c.selected}
            draggable={!touch && c.selectable && !c.target}
            onDragStart={(e) => {
              e.dataTransfer.setData("text/plain", c.id);
              e.dataTransfer.effectAllowed = "move";
              onDragPick(c.id);
            }}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setHovered(i);
            }}
            onFocus={() => setHovered(i)}
            onBlur={() => setHovered(null)}
            onClick={() => click(c)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh */}
            <img src={cardImage(c.id)} alt={title} draggable={false} />
          </button>
        );
      })}
      {visible.length === 0 && (
        <p className="se-hand-empty">Không có lá nào trên tay.</p>
      )}
      {activePeek && (
        <div
          className="se-peek"
          role="dialog"
          aria-label={cardTitle(activePeek)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh */}
          <img
            src={cardImage(activePeek)}
            alt={cardTitle(activePeek)}
            style={peekH ? { height: peekH } : undefined}
          />
          <p>
            {visible.find((c) => c.id === activePeek)?.selectable
              ? "Chạm lá lần nữa để chọn"
              : "Lá này chưa đánh được"}
          </p>
          <button
            type="button"
            className="se-peek-close"
            onClick={() => setPeek(null)}
            aria-label="Đóng phóng to"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
