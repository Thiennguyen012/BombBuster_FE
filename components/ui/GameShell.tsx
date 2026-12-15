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
  sidebarLabel = "Thông tin ván",
  revealSidebar,
  sidebarPhoneOnly = false,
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
  /** Tên nút mở cột phụ trên điện thoại xoay ngang (cột phụ thành ngăn kéo bên phải). */
  sidebarLabel?: string;
  /** Đổi giá trị (khác rỗng) để tự mở ngăn kéo trên điện thoại, vd. khi có thông tin mới. */
  revealSidebar?: string;
  /** Cột phụ chỉ dùng trên điện thoại (ngăn kéo); màn lớn không có cột này (game tự hiện nội dung đó). */
  sidebarPhoneOnly?: boolean;
  children: React.ReactNode;
  testId?: string;
}) {
  const [showRules, setShowRules] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [revealed, setRevealed] = useState(revealSidebar);
  if (revealed !== revealSidebar) {
    setRevealed(revealSidebar);
    if (revealSidebar) setDrawerOpen(true);
  }
  // Khi đang chơi, trang ngoài không cuộn (màn >= md): bàn chơi luôn vừa khít màn hình.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("gu-lock-scroll");
    return () => root.classList.remove("gu-lock-scroll");
  }, []);
  return (
    <div
      className="relative mx-auto flex w-full max-w-[2000px] flex-1 flex-col gap-3 px-3 py-1 text-white md:h-[calc(100dvh-3.5rem)] md:max-h-[calc(100dvh-3.5rem)] md:min-h-0 md:flex-none md:overflow-hidden phone:h-[var(--app-h,100dvh)] phone:max-h-[var(--app-h,100dvh)] phone:min-h-0 phone:flex-none phone:gap-0 phone:overflow-hidden phone:py-1 phone:pr-[max(4px,env(safe-area-inset-right))] phone:pl-[max(4px,env(safe-area-inset-left))]"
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
        className={`grid flex-1 gap-3 md:min-h-0 md:grid-rows-[minmax(0,1fr)] phone:min-h-0 phone:grid-cols-1 phone:grid-rows-[minmax(0,1fr)] ${sidebar && !sidebarPhoneOnly ? "md:grid-cols-[minmax(0,1fr)_260px] xl:grid-cols-[minmax(0,1fr)_340px]" : ""}`}
      >
        <main className="flex min-h-[560px] min-w-0 flex-col md:min-h-0 phone:min-h-0">
          {children}
        </main>
        {sidebar && (
          // Điện thoại xoay ngang: cột phụ thành ngăn kéo trượt từ cạnh phải.
          <aside
            className={`${sidebarPhoneOnly ? "hidden phone:flex" : "flex"} min-h-0 min-w-0 flex-col gap-3 pb-[84px] md:overflow-hidden md:pb-[100px] phone:fixed phone:inset-y-0 phone:right-0 phone:z-[96] phone:w-[min(320px,85vw)] phone:gap-2 phone:overflow-y-auto phone:bg-[#06121b] phone:p-2 phone:pr-[max(8px,env(safe-area-inset-right))] phone:shadow-[-12px_0_30px_#000a] phone:transition-transform ${drawerOpen ? "" : "phone:translate-x-full phone:shadow-none"}`}
            data-testid="game-sidebar"
          >
            <button
              type="button"
              className="hidden self-end rounded-lg border border-slate-600 px-3 py-1 text-xs font-bold text-slate-200 phone:block"
              onClick={() => setDrawerOpen(false)}
            >
              Đóng ✕
            </button>
            {sidebar}
          </aside>
        )}
        {sidebar && (
          <button
            type="button"
            aria-label={sidebarLabel}
            title={sidebarLabel}
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((open) => !open)}
            className="hidden phone:fixed phone:left-[calc(max(6px,env(safe-area-inset-left))+40px)] phone:top-[max(6px,env(safe-area-inset-top))] phone:z-[46] phone:grid phone:h-[34px] phone:w-[34px] phone:place-items-center phone:rounded-[10px] phone:border phone:border-[#355971] phone:bg-[#0c1823] phone:text-slate-100 phone:shadow-[0_5px_20px_#0007]"
            data-testid="game-sidebar-toggle"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
              <path
                d="M5 7h14M5 12h14M5 17h9"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          </button>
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
        <h2 className="text-sm font-semibold text-white">{title}</h2>
        {badge && <span className="text-xs text-slate-500">{badge}</span>}
      </div>
      {children}
    </section>
  );
}
