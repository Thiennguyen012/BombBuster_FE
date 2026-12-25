"use client";

import React from "react";

/** Đồng hồ vòng tròn đếm ngược. */
export function TimerRing({
  remaining,
  total,
  size = 44,
}: {
  remaining: number | null;
  total: number;
  size?: number;
}) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const frac =
    remaining === null ? 0 : Math.max(0, Math.min(1, remaining / total));
  const urgent = remaining !== null && remaining <= 5;
  return (
    <span
      className={`se-ring ${urgent ? "is-urgent" : ""} ${size < 34 ? "is-small" : ""}`}
      style={{ width: size, height: size }}
      role="timer"
      aria-label={
        remaining === null ? "Không giới hạn" : `Còn ${remaining} giây`
      }
    >
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="se-ring-bg" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          className="se-ring-fg"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
        />
      </svg>
      <b>{remaining ?? "–"}</b>
    </span>
  );
}

/**
 * Nút điều khiển lượt: chỉ có "Kết thúc lượt". Màn lớn đặt ở góc dưới phải, ngay bên trái cụm nút
 * gọi thoại; điện thoại đặt cạnh chồng bài. Đồng hồ nằm ở khung tên; bỏ chọn lá bằng cách bấm lại
 * lá đó hoặc Esc.
 */
export function TurnControls({
  canEnd,
  compact,
  onEnd,
}: {
  canEnd: boolean;
  compact: boolean;
  onEnd: () => void;
}) {
  if (!canEnd) return null;
  return (
    <div
      className={`se-controls ${compact ? "is-compact" : ""}`}
      data-testid="se-controls"
    >
      <button type="button" className="se-btn se-btn-go" onClick={onEnd}>
        Kết thúc lượt
      </button>
    </div>
  );
}
