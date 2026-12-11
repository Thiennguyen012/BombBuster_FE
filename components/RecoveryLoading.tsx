import React from "react";
import GameLoadingIcon from "./GameLoadingIcon";
import "./recovery.css";

export default function RecoveryLoading({
  connecting,
  game,
}: {
  connecting: boolean;
  /** slug game (bombbusters, exploding-kittens…); không có thì hiện icon chung. */
  game?: string;
}) {
  return (
    <main className="recovery-screen" data-game={game}>
      <div className="recovery-card" role="status" aria-live="polite">
        <div className="recovery-animation" aria-hidden="true">
          <span className="recovery-ring" />
          <GameLoadingIcon game={game} className="recovery-bomb" />
        </div>
        <h1>
          {connecting
            ? "Đang kết nối lại vào ván chơi"
            : "Đang khôi phục phòng"}
        </h1>
        <p>
          Vui lòng đợi trong giây lát
          <span className="recovery-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </p>
      </div>
    </main>
  );
}
