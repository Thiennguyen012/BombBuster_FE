"use client";

import React, { useEffect, useState } from "react";
import { GameModal, GameSettings } from "./GameDialogs";

/**
 * Khung bàn chơi chung cho mọi game: nút cài đặt ở góc trên trái (trong panel có "Luật chơi" và
 * "Rời phòng", giống Bomb Buster), khu bàn chơi bên trái và cột phụ (nhật ký, thông tin riêng) bên phải.
 * Game chỉ cần truyền nội dung; hộp xác nhận rời phòng do game quyết định (qua `onLeave`).
 */
export default function GameShell({
  title,
  subtitle,
  rules,
  onLeave,
  sidebar,
  children,
  testId,
}: {
  title: string;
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
  // Khi đang chơi, trang ngoài không cuộn (màn >= md): bàn chơi luôn vừa khít màn hình.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("gu-lock-scroll");
    return () => root.classList.remove("gu-lock-scroll");
  }, []);
  return (
    <div
      className="relative mx-auto flex w-full max-w-[2000px] flex-1 flex-col gap-3 px-3 py-1 text-white md:h-[calc(100dvh-3.5rem)] md:max-h-[calc(100dvh-3.5rem)] md:min-h-0 md:flex-none md:overflow-hidden"
      data-testid={testId}
    >
      <h1 className="sr-only">{title}</h1>
      {/* Cài đặt ở góc trên trái như Bomb Buster; Luật chơi và Rời phòng nằm trong panel. */}
      <GameSettings onLeave={onLeave}>
        {subtitle && <p className="px-1 text-xs text-slate-400">{subtitle}</p>}
        {rules && (
          <button
            type="button"
            data-testid="settings-rules"
            className="rounded-xl border border-slate-600 bg-slate-800/80 px-3 py-2 text-left text-sm font-bold hover:border-amber-400 hover:text-amber-300"
            onClick={() => setShowRules(true)}
          >
            📖 Luật chơi
          </button>
        )}
      </GameSettings>

      <div
        className={`grid flex-1 gap-3 md:min-h-0 md:grid-rows-[minmax(0,1fr)] ${sidebar ? "md:grid-cols-[minmax(0,1fr)_260px] xl:grid-cols-[minmax(0,1fr)_340px]" : ""}`}
      >
        <main className="flex min-h-[560px] min-w-0 flex-col md:min-h-0">
          {children}
        </main>
        {sidebar && (
          <aside className="flex min-h-0 min-w-0 flex-col gap-3 pb-[84px] md:overflow-hidden md:pb-[100px]">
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
