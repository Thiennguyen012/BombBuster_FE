import React from "react";
import BombLogo from "./BombLogo";

/** Mèo Nổ: đầu mèo có ngòi nổ đang cháy. */
function KittenLogo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 84 90" aria-hidden="true">
      <path
        d="M42 32c0-13 5-20 14-21"
        fill="none"
        stroke="#8a7a6c"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path d="m62 3 2 6 6 1-5 4 1 6-5-3-5 3 1-6-4-4 6-1z" fill="#fb923c" />
      <path
        d="M13 54 16 22l17 13q9-4 18 0l17-13 3 32q2 32-29 32T13 54Z"
        fill="#c2412d"
      />
      <path d="m21 32 1-5 5 4zM63 32l-1-5-5 4z" fill="#7d2618" />
      <ellipse cx="31" cy="57" rx="5" ry="6" fill="#fff" />
      <ellipse cx="53" cy="57" rx="5" ry="6" fill="#fff" />
      <circle cx="32" cy="58" r="2.6" fill="#1a0f0b" />
      <circle cx="54" cy="58" r="2.6" fill="#1a0f0b" />
      <path d="m39 67 3 3 3-3z" fill="#1a0f0b" />
      <path
        d="M34 74q4 4 8 0q4 4 8 0"
        fill="none"
        stroke="#1a0f0b"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Chưa biết game (trang chủ): xúc xắc. */
function DiceLogo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 84 90" aria-hidden="true">
      <rect x="12" y="15" width="60" height="60" rx="14" fill="#1d2c37" />
      <rect
        x="12"
        y="15"
        width="60"
        height="60"
        rx="14"
        fill="none"
        stroke="#3a5262"
        strokeWidth="3"
      />
      {[
        [28, 31],
        [56, 31],
        [42, 45],
        [28, 59],
        [56, 59],
      ].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="5" fill="#ffb11c" />
      ))}
    </svg>
  );
}

/** Icon đặc trưng của game cho màn chờ (khôi phục phòng). */
export default function GameLoadingIcon({
  game,
  className,
}: {
  game?: string;
  className?: string;
}) {
  if (game === "exploding-kittens") return <KittenLogo className={className} />;
  if (game === "bombbusters") return <BombLogo className={className} />;
  return <DiceLogo className={className} />;
}
