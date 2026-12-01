import React from "react";
import BombLogo from "./BombLogo";
import "./recovery.css";

export default function RecoveryLoading({
  connecting,
}: {
  connecting: boolean;
}) {
  return (
    <main className="recovery-screen">
      <div className="recovery-card" role="status" aria-live="polite">
        <div className="recovery-animation" aria-hidden="true">
          <span className="recovery-ring" />
          <BombLogo className="recovery-bomb" />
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
