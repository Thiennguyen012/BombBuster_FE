"use client";

import React, { useState } from "react";
import { GameModal, GameSettings } from "./GameDialogs";

/**
 * Khung bàn chơi chung cho mọi game: thanh tiêu đề (logo + tên game + thông tin phòng, nút cài đặt /
 * "Luật chơi" / "Rời phòng"), khu bàn chơi bên trái và cột phụ (nhật ký, thông tin riêng) bên phải.
 * Game chỉ cần truyền nội dung; hộp xác nhận rời phòng do game quyết định (qua `onLeave`).
 */
export default function GameShell({
  title,
  icon,
  subtitle,
  rules,
  onLeave,
  sidebar,
  children,
  testId,
}: {
  title: string;
  icon?: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Nội dung hộp "Luật chơi"; bỏ trống thì ẩn nút. */
  rules?: React.ReactNode;
  /** Bấm "Rời phòng" (game tự mở hộp xác nhận); bỏ trống thì ẩn nút. */
  onLeave?: () => void;
  sidebar?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}) {
  const [showRules, setShowRules] = useState(false);
  return (
    <div
      className="mx-auto flex w-full max-w-[2000px] flex-1 flex-col lg:h-[calc(100dvh-3rem)] lg:min-h-0 gap-3 px-3 py-1 text-white"
      data-testid={testId}
    >
      <header className="gu-shell-bar relative flex items-center gap-3 rounded-2xl border border-slate-700/80 bg-[#0c1823] px-4 py-2.5">
        <span
          className="grid h-10 w-10 place-items-center rounded-xl bg-amber-400 text-xl text-slate-950"
          aria-hidden="true"
        >
          {icon ?? "🎲"}
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-black uppercase tracking-wide">
            {title}
          </h1>
          {subtitle && (
            <p className="truncate text-xs text-slate-400">{subtitle}</p>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <GameSettings />
          {rules && (
            <button
              type="button"
              className="rounded-xl border border-slate-600 bg-slate-800/80 px-3.5 py-2 text-sm font-bold hover:border-amber-400 hover:text-amber-300"
              onClick={() => setShowRules(true)}
            >
              Luật chơi
            </button>
          )}
          {onLeave && (
            <button
              type="button"
              data-testid="shell-leave"
              className="rounded-xl border border-red-500/60 bg-red-950/40 px-3.5 py-2 text-sm font-bold text-red-200 hover:bg-red-900/50"
              onClick={onLeave}
            >
              Rời phòng
            </button>
          )}
        </div>
      </header>

      <div
        className={`grid flex-1 gap-3 lg:min-h-0 ${sidebar ? "lg:grid-cols-[minmax(0,1fr)_340px]" : ""}`}
      >
        <main className="flex min-h-[560px] min-w-0 flex-col lg:min-h-0">
          {children}
        </main>
        {sidebar && (
          <aside className="flex min-h-0 min-w-0 flex-col gap-3 lg:overflow-hidden">
            {sidebar}
          </aside>
        )}
      </div>

      {showRules && rules && (
        <GameModal title="Luật chơi" wide>
          <div className="mt-2 max-h-[60vh] overflow-y-auto text-left text-sm text-slate-200">
            {rules}
          </div>
          <div className="gu-actions">
            <button
              type="button"
              className="gu-primary"
              autoFocus
              onClick={() => setShowRules(false)}
            >
              Đã hiểu
            </button>
          </div>
        </GameModal>
      )}
    </div>
  );
}

/** Ô thông tin ở cột phụ (tiêu đề + nhãn phụ bên phải). */
export function SidePanel({
  title,
  badge,
  children,
  className = "",
  ariaLabel,
}: {
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-slate-700/80 bg-[#0c1823] p-4 ${className}`}
      aria-label={ariaLabel ?? title}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-black text-white">{title}</h2>
        {badge && <span className="text-[11px] text-indigo-300">{badge}</span>}
      </div>
      {children}
    </section>
  );
}
