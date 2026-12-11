import React from "react";

/**
 * Đồng hồ đếm ngược dạng dây cháy: phần dây còn lại ngắn dần, đốm lửa nằm ở đầu dây.
 * Dùng chung cho khối lượt chơi, màn gỡ bom và banner rút trúng Mèo Nổ.
 */
export function FuseTimer({
  remaining,
  total,
  className = "",
  showSeconds = true,
}: {
  remaining: number | null;
  total: number;
  className?: string;
  showSeconds?: boolean;
}) {
  const pct =
    remaining === null || total <= 0
      ? 0
      : Math.max(0, Math.min(1, remaining / total));
  const low = pct < 0.3;
  const secs =
    remaining === null ? null : Math.max(0, Math.ceil(remaining / 1000));
  return (
    <span
      className={`ek-fuse ${low ? "ek-fuse-low" : ""} ${className}`}
      role="timer"
      aria-label="Thời gian còn lại"
    >
      <span className="ek-fuse-track">
        <span className="ek-fuse-rope" style={{ width: `${pct * 100}%` }} />
        {remaining !== null && pct > 0 && (
          <span className="ek-fuse-spark" style={{ left: `${pct * 100}%` }} />
        )}
      </span>
      {showSeconds && (
        <span className="ek-fuse-secs">{secs === null ? "–" : `${secs}s`}</span>
      )}
    </span>
  );
}

/**
 * Đồng hồ đếm ngược dạng vòng tròn: số giây ở giữa, viền vòng ngắn dần theo thời gian còn lại.
 * Dùng cho khối "Lượt của …" trên bàn chơi.
 */
export function RingTimer({
  remaining,
  total,
  className = "",
}: {
  remaining: number | null;
  total: number;
  className?: string;
}) {
  const pct =
    remaining === null || total <= 0
      ? 0
      : Math.max(0, Math.min(1, remaining / total));
  const low = pct < 0.3;
  const secs =
    remaining === null ? null : Math.max(0, Math.ceil(remaining / 1000));
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <span
      className={`ek-ring ${low ? "ek-ring-low" : ""} ${className}`}
      role="timer"
      aria-label="Thời gian còn lại"
    >
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle className="ek-ring-track" cx="18" cy="18" r={r} />
        <circle
          className="ek-ring-bar"
          cx="18"
          cy="18"
          r={r}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
        />
      </svg>
      <span className="ek-ring-secs">{secs === null ? "–" : secs}</span>
    </span>
  );
}
