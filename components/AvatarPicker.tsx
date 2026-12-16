"use client";

import React, { useEffect } from "react";
import { AVATARS, avatarName, avatarUrl } from "../lib/avatars";

/** Mặt avatar: ảnh đã chọn, hoặc chữ cái đầu của tên nếu chưa chọn. */
export function AvatarFace({
  avatar,
  nickname,
}: {
  avatar?: string | null;
  nickname: string;
}) {
  const url = avatarUrl(avatar);
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        title={avatarName(avatar) ?? undefined}
        draggable={false}
        className="avatar-face-img h-full w-full rounded-full object-cover"
      />
    );
  }
  return <>{(nickname.trim()[0] ?? "?").toUpperCase()}</>;
}

/** Hộp chọn avatar có sẵn; chọn xong là lưu và đóng. */
export default function AvatarPicker({
  current,
  nickname,
  onPick,
  onClose,
}: {
  current?: string | null;
  nickname: string;
  onPick: (avatar: string | null) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const option = (
    id: string | null,
    label: string,
    content: React.ReactNode,
  ) => {
    const selected = (current ?? null) === id;
    return (
      <button
        key={id ?? "__initial"}
        type="button"
        role="radio"
        aria-checked={selected}
        aria-label={label}
        title={label}
        data-testid={`avatar-option-${id ?? "initial"}`}
        onClick={() => onPick(id)}
        className="avatar-choice group flex min-w-0 flex-col items-center gap-1 cursor-pointer"
      >
        <span
          className={`avatar-option flex aspect-square w-full items-center justify-center overflow-hidden rounded-full border-2 bg-slate-700 text-lg font-extrabold text-white transition-transform group-hover:scale-105 ${
            selected
              ? "border-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.35)]"
              : "border-transparent"
          }`}
        >
          {content}
        </span>
        <span
          className={`avatar-caption w-full text-center text-[11px] font-bold leading-tight line-clamp-2 ${
            selected ? "text-amber-300" : "text-slate-300"
          }`}
        >
          {label}
        </span>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-picker-title"
      data-testid="avatar-picker"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="avatar-picker-panel flex max-h-full w-full max-w-md flex-col gap-4 rounded-2xl border-2 border-amber-400/80 bg-[#0d1824] p-5 shadow-2xl">
        <h3
          id="avatar-picker-title"
          className="text-center text-xl font-extrabold text-white"
        >
          Chọn avatar
        </h3>
        <div
          className="avatar-grid grid min-h-0 grid-cols-5 gap-3 overflow-y-auto p-1"
          role="radiogroup"
          aria-label="Avatar"
        >
          {option(null, "Chữ cái", (nickname.trim()[0] ?? "?").toUpperCase())}
          {AVATARS.map((a) =>
            option(
              a.id,
              a.name,
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl(a.id) ?? ""}
                alt=""
                loading="lazy"
                draggable={false}
                className="h-full w-full object-cover"
              />,
            ),
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] rounded-xl border border-slate-600 bg-slate-800/80 px-4 text-sm font-bold text-white hover:bg-slate-700 cursor-pointer"
        >
          Đóng
        </button>
      </div>
    </div>
  );
}
