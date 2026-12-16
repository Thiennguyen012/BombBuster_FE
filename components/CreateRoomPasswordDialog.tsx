"use client";

import React, { useEffect, useState } from "react";
import { ROOM_PASSWORD_MAX, ROOM_PASSWORD_MIN } from "./RoomSettingsPanel";

/**
 * Hỏi mật khẩu khi tạo phòng ở sảnh. "OK" chỉ bấm được khi mật khẩu đủ 4–32 ký tự;
 * "Không đặt" tạo phòng mở như bình thường. Esc hoặc bấm ra ngoài để quay lại sảnh.
 */
export default function CreateRoomPasswordDialog({
  onConfirm,
  onSkip,
  onCancel,
}: {
  onConfirm: (password: string) => void;
  onSkip: () => void;
  onCancel: () => void;
}) {
  const [password, setPassword] = useState("");
  const trimmed = password.trim();
  const valid =
    trimmed.length >= ROOM_PASSWORD_MIN && trimmed.length <= ROOM_PASSWORD_MAX;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div
      className="lobby-dialog-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Mật khẩu phòng"
      data-testid="create-password-dialog"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <form
        className="lobby-card lobby-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onConfirm(trimmed);
        }}
      >
        <label className="lobby-name">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <span className="lobby-sr-only">Mật khẩu phòng</span>
          <input
            autoFocus
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Nhập mật khẩu phòng"
            autoComplete="new-password"
            maxLength={ROOM_PASSWORD_MAX}
            data-testid="create-password-input"
          />
        </label>
        <div className="lobby-dialog-actions">
          <button
            type="submit"
            className="lobby-dialog-ok"
            disabled={!valid}
            data-testid="create-password-ok"
          >
            OK
          </button>
          <button
            type="button"
            className="lobby-dialog-skip"
            onClick={onSkip}
            data-testid="create-password-skip"
          >
            Không đặt
          </button>
        </div>
      </form>
    </div>
  );
}
