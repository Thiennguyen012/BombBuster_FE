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
          {finished ? "Xem kết quả" : "Xem tiếp ván đấu"}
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

type WinOverlayProps = {
  /** Người vừa bị loại cuối cùng (để kể lại vì sao thắng). */
  lastOut: { name: string; left: boolean } | null;
  onContinue: () => void;
};

/** Màn hình người sống sót cuối cùng: cúp vàng, rồi bấm OK để xem bảng xếp hạng. */
export function WinOverlay({ lastOut, onContinue }: WinOverlayProps) {
  return (
    <div
      className="ek-boom-overlay ek-win-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ek-win-title"
      data-testid="ek-win"
    >
      <div className="ek-boom-stage">
        <svg className="ek-boom-burst" viewBox="0 0 200 200" aria-hidden="true">
          <polygon points={BURST} fill="#ca8a04" />
          <polygon
            points={BURST}
            fill="#facc15"
            transform="rotate(6 100 100) scale(0.72) translate(39 39)"
          />
        </svg>
        <div className="ek-win-card" aria-hidden="true">
          <span className="ek-win-card-head">Chiến thắng</span>
          <svg viewBox="0 0 64 64" className="ek-win-trophy">
            <path
              d="M20 10h24v14a12 12 0 0 1-24 0V10Z"
              fill="#facc15"
              stroke="#a16207"
              strokeWidth="2.5"
            />
            <path
              d="M20 14h-7a7 7 0 0 0 9 10M44 14h7a7 7 0 0 1-9 10"
              fill="none"
              stroke="#a16207"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M29 35h6v8h-6zM22 46h20v6H22z"
              fill="#eab308"
              stroke="#a16207"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path
              d="m32 15 2 4 4.5.6-3.3 3 .9 4.4-4.1-2.2-4.1 2.2.9-4.4-3.3-3 4.5-.6z"
              fill="#fff7d1"
            />
          </svg>
        </div>
      </div>
      <h2 id="ek-win-title" className="ek-boom-title ek-win-title">
        BẠN THẮNG!
      </h2>
      <p className="ek-boom-sub">
        {lastOut
          ? `${lastOut.name} ${lastOut.left ? "đã rời bàn" : "đã bị con mèo"} · bạn là người sống sót cuối cùng!`
          : "Bạn là người sống sót cuối cùng!"}
      </p>
      <div className="ek-boom-actions">
        <button
          type="button"
          className="ek-boom-primary"
          autoFocus
          onClick={onContinue}
        >
          OK
        </button>
      </div>
    </div>
  );
}
