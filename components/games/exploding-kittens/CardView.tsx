"use client";

import React, { useEffect, useState } from "react";
import {
  cardImage,
  cardName,
  cardType,
  CARD_HINTS,
} from "../../../lib/games/exploding-kittens/cards";

type Size = "xs" | "sm" | "md" | "lg" | "xl" | "fluid" | "fluidSm" | "fluidLg";

const SIZE: Record<Size, string> = {
  xs: "w-11 h-[62px] text-[8px]",
  sm: "w-16 h-[90px] text-[9px]",
  md: "w-[88px] h-[123px] text-[11px]",
  lg: "w-28 h-[157px] text-xs",
  xl: "w-[min(44vw,190px)] h-[min(61.6vw,266px)] text-sm",
  // Cỡ co giãn theo biến --c do bàn chơi đặt theo kích thước màn hình.
  fluid:
    "w-[var(--c,96px)] h-[calc(var(--c,96px)*1.4)] text-[length:calc(var(--c,96px)*0.11)]",
  fluidLg:
    "w-[calc(var(--c,96px)*1.2)] h-[calc(var(--c,96px)*1.68)] text-[length:calc(var(--c,96px)*0.13)]",
  fluidSm:
    "w-[calc(var(--c,96px)*0.66)] h-[calc(var(--c,96px)*0.92)] text-[length:calc(var(--c,96px)*0.08)]",
};

type CardViewProps = {
  cardId: string;
  size?: Size;
  selected?: boolean;
  glow?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  zoomable?: boolean;
};

/** Mở bản phóng to của một lá (lớp CardZoomLayer lắng nghe sự kiện này). */
export const ZOOM_EVENT = "ek-zoom-card";
export function zoomCard(cardId: string) {
  window.dispatchEvent(new CustomEvent(ZOOM_EVENT, { detail: cardId }));
}

/**
 * Mặt lá bài. Có `onClick` thì là nút bấm (a11y: aria-pressed theo selected).
 * Góc trên phải có nút 👁 để xem bản phóng to (tắt bằng `zoomable={false}`).
 */
export function CardView({
  cardId,
  size = "md",
  selected = false,
  glow = false,
  disabled = false,
  onClick,
  className = "",
  zoomable = true,
}: CardViewProps) {
  const type = cardType(cardId);
  const image = cardImage(cardId);
  const label = cardName(type);
  const face = `relative block h-full w-full select-none overflow-hidden rounded-lg border-2 bg-slate-800 bg-cover bg-center shadow-lg transition-transform ${
    selected
      ? "border-amber-300 ring-2 ring-amber-300 shadow-[0_0_22px_6px_rgba(251,191,36,.75)]"
      : glow
        ? "border-emerald-300 ring-2 ring-emerald-300/70"
        : "border-slate-900/80"
  } ${onClick && !disabled ? "cursor-pointer hover:border-amber-300 hover:shadow-[0_0_20px_5px_rgba(251,191,36,.6)]" : ""} ${disabled ? "opacity-50 grayscale" : ""}`;
  const body = (
    <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1 py-0.5 text-center font-extrabold leading-tight text-white">
      {label}
    </span>
  );
  const style = image ? { backgroundImage: `url("${image}")` } : undefined;
  const title = `${label}: ${CARD_HINTS[type] ?? ""}`;
  return (
    <div className={`group relative shrink-0 ${SIZE[size]} ${className}`}>
      {onClick ? (
        <button
          type="button"
          className={face}
          style={style}
          onClick={onClick}
          disabled={disabled}
          aria-pressed={selected}
          aria-label={label}
          title={title}
        >
          {body}
        </button>
      ) : (
        <div className={face} style={style} title={title}>
          {body}
        </div>
      )}
      {zoomable && (
        <button
          type="button"
          aria-label={`Phóng to ${label}`}
          title="Xem phóng to"
          data-testid="ek-zoom"
          onClick={(event) => {
            event.stopPropagation();
            zoomCard(cardId);
          }}
          className="absolute right-1 top-1 z-10 grid h-[max(20px,22%)] w-[max(20px,22%)] max-h-7 max-w-7 place-items-center rounded-full bg-black/70 text-[11px] leading-none text-white opacity-0 shadow transition hover:bg-amber-400 hover:text-slate-950 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          👁
        </button>
      )}
    </div>
  );
}

/** Lớp xem lá phóng to: nền đen, bấm ra ngoài lá (hoặc Esc) để tắt. */
export function CardZoomLayer() {
  const [cardId, setCardId] = useState<string | null>(null);
  useEffect(() => {
    const open = (event: Event) =>
      setCardId((event as CustomEvent<string>).detail);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCardId(null);
    };
    window.addEventListener(ZOOM_EVENT, open);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(ZOOM_EVENT, open);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  if (!cardId) return null;
  const type = cardType(cardId);
  const image = cardImage(cardId);
  return (
    <div
      className="fixed inset-0 z-[200] grid place-items-center bg-black/90 p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Xem lá ${cardName(type)}`}
      data-testid="ek-zoom-layer"
      onClick={() => setCardId(null)}
    >
      <div
        className="ek-zoom-in flex flex-col items-center gap-3"
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="aspect-[5/7] w-[min(80vw,calc(80dvh*5/7),420px)] rounded-2xl border-4 border-slate-900 bg-slate-800 bg-cover bg-center shadow-[0_0_60px_rgba(251,191,36,.25)]"
          style={image ? { backgroundImage: `url("${image}")` } : undefined}
        />
        <p className="text-xl font-black text-white">{cardName(type)}</p>
        {CARD_HINTS[type] && (
          <p className="max-w-sm text-center text-sm text-slate-300">
            {CARD_HINTS[type]}
          </p>
        )}
      </div>
    </div>
  );
}

/** Mặt sau lá bài (chồng rút / bài úp của đối thủ). */
export function CardBack({
  size = "md",
  className = "",
  children,
}: {
  size?: Size;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center rounded-lg border-2 border-slate-950 bg-gradient-to-br from-orange-500 via-red-600 to-red-900 shadow-lg ${SIZE[size]} ${className}`}
      aria-hidden="true"
    >
      <span className="text-2xl opacity-90">🐱</span>
      {children}
    </div>
  );
}
