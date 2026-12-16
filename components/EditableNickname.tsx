"use client";

import React, { useState } from "react";

/** Khớp RoomController::NICKNAME_MAX và ô tên ở sảnh. */
export const NICKNAME_MAX = 20;

/**
 * Tên của chính mình trong phòng chờ: nhấn vào tên để sửa, Enter để lưu, Esc (hoặc bấm ra ngoài) để huỷ.
 */
export default function EditableNickname({
  nickname,
  disabled = false,
  onRename,
}: {
  nickname: string;
  disabled?: boolean;
  onRename: (nickname: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(nickname);
  const [saving, setSaving] = useState(false);

  const start = () => {
    if (disabled) return;
    setDraft(nickname);
    setEditing(true);
  };

  const submit = async () => {
    const name = draft.trim();
    if (!name || name === nickname) {
      setEditing(false);
      return;
    }
    setSaving(true);
    const ok = await onRename(name);
    setSaving(false);
    if (ok) setEditing(false);
  };

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        maxLength={NICKNAME_MAX}
        disabled={saving}
        aria-label="Tên mới của bạn"
        data-testid="rename-input"
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void submit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            setEditing(false);
          }
        }}
        onBlur={() => {
          if (!saving) setEditing(false);
        }}
        className="wr-rename-input w-full max-w-[200px] rounded-md border border-amber-400 bg-[#0b1520] h-6 px-2 py-0 font-bold text-white outline-none"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={start}
      disabled={disabled}
      title={disabled ? undefined : "Nhấn để đổi tên"}
      aria-label={`${nickname}, nhấn để đổi tên`}
      data-testid="rename-trigger"
      className="wr-rename group flex max-w-full items-center gap-1.5 font-bold text-white enabled:cursor-pointer disabled:cursor-default"
    >
      <span className="truncate">{nickname}</span>
      {!disabled && (
        <svg
          className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-amber-300"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      )}
    </button>
  );
}
