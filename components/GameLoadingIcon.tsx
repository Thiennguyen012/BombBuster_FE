import React from "react";
import BombLogo from "./BombLogo";
import CatLogo from "./CatLogo";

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
  if (game === "exploding-kittens")
    return <CatLogo className={`${className ?? ""} recovery-cat`} />;
  if (game === "bombbusters") return <BombLogo className={className} />;
  return <DiceLogo className={className} />;
}
