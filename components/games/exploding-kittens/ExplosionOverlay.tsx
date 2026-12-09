"use client";

import React from "react";
import { CardView } from "./CardView";

type ExplosionOverlayProps = {
  /** Lá Exploding Kitten người chơi đã rút. */
  kittenId: string;
  placement: number | null;
  totalPlayers: number;
  /** Tên người được chuyển lượt (null nếu ván đã kết thúc). */
  nextName: string | null;
  onContinue: () => void;
  /** Ván đã kết thúc: nút chính chuyển sang xem bảng kết quả. */
  finished?: boolean;
  onLeave: () => void;
};

// Các tia của vụ nổ: điểm xen kẽ xa/gần tâm.
const BURST = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2;
  const r = i % 2 === 0 ? (i % 4 === 0 ? 98 : 84) : 46;
  return `${(100 + Math.cos(angle) * r).toFixed(1)},${(100 + Math.sin(angle) * r).toFixed(1)}`;
}).join(" ");

/** Màn hình khi chính mình rút trúng Exploding Kitten mà không còn Defuse. */
export default function ExplosionOverlay({
  kittenId,
  placement,
  totalPlayers,
  nextName,
  onContinue,
  finished = false,
  onLeave,
}: ExplosionOverlayProps) {
  return (
    <div
      className="ek-boom-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ek-boom-title"
      data-testid="ek-boom"
    >
      <div className="ek-boom-stage">
        <svg className="ek-boom-burst" viewBox="0 0 200 200" aria-hidden="true">
          <polygon points={BURST} fill="#f97316" />
          <polygon
            points={BURST}
            fill="#fbbf24"
            transform="rotate(6 100 100) scale(0.72) translate(39 39)"
          />
        </svg>
        <div className="ek-boom-card">
          <CardView cardId={kittenId} size="xl" zoomable={false} />
        </div>
      </div>
      <h2 id="ek-boom-title" className="ek-boom-title">
        BÙM!
      </h2>
      <p className="ek-boom-sub">Bạn đã bị con mèo!</p>
      <div className="ek-boom-chips">
        {placement !== null && (
          <span>
            Hạng {placement} / {totalPlayers}
          </span>
        )}
        {nextName && (
          <span className="ek-boom-next">Lượt chuyển sang {nextName}</span>
        )}
      </div>
      <div className="ek-boom-actions">
        <button
          type="button"
          className="ek-boom-primary"
          autoFocus
          onClick={onContinue}
        >
          {finished ? "Xem kết quả" : "Xem tiếp (khán giả)"}
        </button>
        {/* Hết ván: chỉ đi tiếp tới bảng xếp hạng (từ đó về phòng chờ), không thoát ở đây. */}
        {!finished && (
          <button type="button" onClick={onLeave}>
            Rời phòng
          </button>
        )}
      </div>
    </div>
  );
}
