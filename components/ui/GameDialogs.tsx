"use client";

/**
 * Thành phần giao diện dùng chung cho mọi game: modal, hộp xác nhận rời phòng, banner cảnh báo,
 * menu cài đặt và lớp phủ tạm dừng khi mất kết nối. Bàn chơi của từng game chỉ việc ghép lại.
 */
import React, { useEffect, useState } from "react";
import AudioSettings from "../table/AudioSettings";
import SoundboardVolume from "../table/SoundboardVolume";
import type { DisconnectedPlayer } from "../../types/game";
import "../table/stage.css";
import "./game-ui.css";

export type ModalTone = "neutral" | "amber" | "red" | "emerald";

export function GameModal({
  title,
  icon,
  tone = "neutral",
  wide = false,
  children,
  role = "dialog",
}: {
  title: string;
  icon?: React.ReactNode;
  tone?: ModalTone;
  wide?: boolean;
  children?: React.ReactNode;
  role?: "dialog" | "alertdialog";
}) {
  return (
    <div
      className="gu-overlay"
      role={role}
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`gu-panel ${wide ? "gu-panel-wide" : ""} ${tone === "neutral" ? "" : `gu-panel-${tone}`}`}
      >
        {icon && (
          <span className="gu-icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Hộp "Rời phòng?" giống bàn Bomb Busters; `message` giải thích hậu quả theo luật từng game. */
export function ConfirmLeaveDialog({
  message,
  onCancel,
  onConfirm,
  confirmLabel = "Rời phòng",
}: {
  message: React.ReactNode;
  onCancel: () => void;
  /** Trả true khi đã rời phòng thành công; false/throw để hiện lỗi và cho thử lại. */
  onConfirm: () => Promise<boolean>;
  confirmLabel?: string;
}) {
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (leaving) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [leaving, onCancel]);
  return (
    <GameModal title="Rời phòng chơi?" icon="⎋" role="alertdialog">
      <p>{message}</p>
      {failed && (
        <p className="gu-error" role="alert">
          Không thể rời phòng. Vui lòng thử lại.
        </p>
      )}
      <div className="gu-actions">
        <button type="button" disabled={leaving} autoFocus onClick={onCancel}>
          Ở lại
        </button>
        <button
          type="button"
          className="gu-danger"
          data-testid="leave-confirm"
          disabled={leaving}
          onClick={async () => {
            if (leaving) return;
            setLeaving(true);
            setFailed(false);
            try {
              if (!(await onConfirm())) setFailed(true);
            } catch {
              setFailed(true);
            } finally {
              setLeaving(false);
            }
          }}
        >
          {leaving ? "Đang rời..." : confirmLabel}
        </button>
      </div>
    </GameModal>
  );
}

/** Banner lỗi đỏ có nút đóng (cùng kiểu với phòng chờ); tự tắt sau `autoDismissMs` nếu có. */
export function AlertBanner({
  message,
  onClose,
  autoDismissMs,
  className = "",
}: {
  message: React.ReactNode;
  onClose: () => void;
  autoDismissMs?: number;
  className?: string;
}) {
  useEffect(() => {
    if (!autoDismissMs) return;
    const timer = setTimeout(onClose, autoDismissMs);
    return () => clearTimeout(timer);
  }, [autoDismissMs, message, onClose]);
  return (
    <div role="alert" className={`gu-alert ${className}`}>
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="Đóng thông báo">
        ✕
      </button>
    </div>
  );
}

/**
 * Nút cài đặt ở góc trên bên trái (bánh răng) — giống bàn Bomb Busters: âm lượng soundboard
 * dùng chung + nút "Rời phòng". Phần tử cha phải có `position: relative`.
 */
export function GameSettings({
  onLeave,
  children,
}: {
  onLeave?: () => void;
  /** Cài đặt riêng của game (nhạc, hiệu ứng...). */
  children?: React.ReactNode;
}) {
  return (
    <AudioSettings>
      {children}
      <SoundboardVolume />
      {onLeave && (
        <button
          type="button"
          className="settings-leave"
          data-testid="settings-leave"
          onClick={onLeave}
        >
          ⎋ Rời phòng
        </button>
      )}
    </AudioSettings>
  );
}

function computeRemainingSeconds(players: DisconnectedPlayer[]): number {
  const now = Date.now();
  let minRemaining = Infinity;
  for (const player of players) {
    const deadlineMs = Date.parse(player.reconnectDeadline);
    const remaining = Number.isNaN(deadlineMs)
      ? player.remainingSeconds
      : Math.max(0, Math.ceil((deadlineMs - now) / 1000));
    if (remaining < minRemaining) minRemaining = remaining;
  }
  return minRemaining === Infinity ? 0 : minRemaining;
}

/**
 * Lớp phủ "Tạm dừng ván đấu" khi có người mất kết nối. `variant="stage"` dùng trong khung
 * stage của Bomb Busters (absolute); `variant="page"` phủ toàn trang cho bàn khác.
 */
export function DisconnectPauseOverlay({
  disconnectedPlayers,
  onTimeoutReached,
  variant = "stage",
}: {
  disconnectedPlayers: DisconnectedPlayer[];
  onTimeoutReached: () => void;
  variant?: "stage" | "page";
}) {
  const [secondsLeft, setSecondsLeft] = useState(() =>
    computeRemainingSeconds(disconnectedPlayers),
  );

  useEffect(() => {
    const update = () => {
      const next = computeRemainingSeconds(disconnectedPlayers);
      setSecondsLeft(next);
      if (next <= 0) onTimeoutReached();
    };
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [disconnectedPlayers, onTimeoutReached]);

  const names = disconnectedPlayers.map((p) => p.nickname).join(", ");
  const page = variant === "page";

  return (
    <div
      className={page ? "gu-overlay" : "result-overlay"}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="disconnect-title"
      aria-describedby="disconnect-description"
      data-testid="disconnect-overlay"
    >
      <div className={page ? "gu-panel" : "result-panel"}>
        <span className={page ? "gu-icon" : "result-icon"} aria-hidden="true">
          ⏸
        </span>
        {page ? (
          <h2 id="disconnect-title">Tạm dừng ván đấu</h2>
        ) : (
          <h1 id="disconnect-title">Tạm dừng ván đấu</h1>
        )}
        <p id="disconnect-description">
          <strong>{names}</strong> đang bị mất kết nối. Mọi thao tác trong ván
          chơi tạm thời bị vô hiệu hóa cho tới khi người chơi kết nối lại.
        </p>
        <p
          className="text-2xl font-extrabold text-amber-400 font-mono"
          data-testid="disconnect-countdown"
        >
          Còn lại: {secondsLeft}s
        </p>
        <p className="text-xs text-slate-400">
          Nếu quá 90 giây không kết nối lại, ván đấu sẽ bị hủy và tất cả người
          chơi sẽ trở về phòng chờ.
        </p>
      </div>
    </div>
  );
}
