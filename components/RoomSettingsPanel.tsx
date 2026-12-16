"use client";

import React, { useState } from "react";
import { useGameStore } from "../store/gameStore";

/** Độ dài mật khẩu phòng, khớp RoomController::PASSWORD_MIN/MAX ở backend. */
export const ROOM_PASSWORD_MIN = 4;
export const ROOM_PASSWORD_MAX = 32;

export function LockIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

/**
 * Tab "Cài đặt phòng" trong phòng chờ: chủ phòng khóa phòng bằng mật khẩu.
 * Khóa chỉ chặn người vào mới; người đang ở trong phòng không bị ảnh hưởng.
 */
export default function RoomSettingsPanel() {
  const { room, isHost, setRoomPassword } = useGameStore();
  const locked = room?.locked ?? false;
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const trimmed = password.trim();
  const validPassword =
    trimmed.length >= ROOM_PASSWORD_MIN && trimmed.length <= ROOM_PASSWORD_MAX;

  const save = async (next: string | null) => {
    setSaving(true);
    setNotice(null);
    const ok = await setRoomPassword(next);
    setSaving(false);
    if (!ok) return;
    setPassword("");
    setShowPassword(false);
    setNotice(
      next === null
        ? "Đã mở khóa phòng."
        : locked
          ? "Đã đổi mật khẩu phòng."
          : "Đã khóa phòng.",
    );
  };

  return (
    <section
      className="wr-panel wr-room-settings flex flex-col gap-4 rounded-2xl border border-slate-800/90 bg-[#0d1926] p-5 shadow-2xl"
      data-testid="room-settings-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-extrabold text-white">Khóa phòng</h2>
        {!isHost && (
          <span className="text-xs text-slate-400">
            Chỉ chủ phòng chỉnh được
          </span>
        )}
      </div>

      <div
        className={`wr-lock-status flex items-start gap-3 rounded-xl border px-4 py-3 ${
          locked
            ? "border-amber-400/60 bg-amber-400/10 text-amber-200"
            : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
        }`}
        data-testid="room-lock-status"
        role="status"
      >
        <span className="mt-0.5 shrink-0">
          {locked ? (
            <LockIcon className="w-5 h-5" />
          ) : (
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="5" y="11" width="14" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 7.75-1.4" />
            </svg>
          )}
        </span>
        <div className="text-sm leading-snug">
          <p className="font-bold">
            {locked ? "Phòng đang khóa" : "Phòng đang mở"}
          </p>
          <p className="text-xs opacity-80">
            {locked
              ? "Người mới phải nhập đúng mật khẩu mới vào được."
              : "Ai có mã phòng hoặc link mời đều vào được."}
          </p>
        </div>
      </div>

      {isHost && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (validPassword && !saving) void save(trimmed);
          }}
        >
          <label
            htmlFor="room-password"
            className="text-sm font-bold text-slate-200"
          >
            {locked ? "Đổi mật khẩu" : "Đặt mật khẩu để khóa phòng"}
          </label>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <input
                id="room-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setNotice(null);
                }}
                placeholder={`${ROOM_PASSWORD_MIN}–${ROOM_PASSWORD_MAX} ký tự`}
                maxLength={ROOM_PASSWORD_MAX}
                autoComplete="new-password"
                data-testid="room-password-input"
                className="w-full min-h-[40px] rounded-lg border border-slate-600 bg-slate-800 pl-3 pr-12 text-sm text-white outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                className="absolute inset-y-0 right-0 px-3 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                {showPassword ? "Ẩn" : "Hiện"}
              </button>
            </div>
            <button
              type="submit"
              disabled={!validPassword || saving}
              data-testid="room-lock-submit"
              className="min-h-[40px] shrink-0 rounded-lg bg-amber-400 px-4 text-sm font-extrabold text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {locked ? "Đổi" : "Khóa phòng"}
            </button>
          </div>
          {trimmed.length > 0 && trimmed.length < ROOM_PASSWORD_MIN && (
            <p className="text-xs text-slate-400">
              Mật khẩu cần ít nhất {ROOM_PASSWORD_MIN} ký tự.
            </p>
          )}
          {locked && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void save(null)}
              data-testid="room-unlock"
              className="self-start min-h-[36px] rounded-lg border border-slate-600 bg-slate-800/80 px-3 text-sm font-bold text-white hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
            >
              Mở khóa phòng
            </button>
          )}
          {notice && (
            <p className="text-xs font-bold text-emerald-300" role="status">
              {notice}
            </p>
          )}
        </form>
      )}

      <p className="text-xs text-slate-500 leading-relaxed">
        Khóa phòng chỉ chặn người vào mới, người đang ở trong phòng vẫn ở lại.
        Nhớ gửi mật khẩu kèm link mời cho bạn bè. Mật khẩu được lưu mã hóa nên
        không xem lại được, quên thì đặt mật khẩu mới.
      </p>
    </section>
  );
}
