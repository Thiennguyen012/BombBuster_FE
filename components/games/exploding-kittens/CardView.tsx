"use client";

import React from "react";
import {
  cardImage,
  cardName,
  cardType,
  CARD_HINTS,
} from "../../../lib/games/exploding-kittens/cards";

type Size = "xs" | "sm" | "md" | "lg" | "fluid" | "fluidSm" | "fluidLg";

const SIZE: Record<Size, string> = {
  xs: "w-11 h-[62px] text-[8px]",
  sm: "w-16 h-[90px] text-[9px]",
  md: "w-[88px] h-[123px] text-[11px]",
  lg: "w-28 h-[157px] text-xs",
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
};

/** Mặt lá bài. Có `onClick` thì là nút bấm (a11y: aria-pressed theo selected). */
export function CardView({
  cardId,
  size = "md",
  selected = false,
  glow = false,
  disabled = false,
  onClick,
  className = "",
}: CardViewProps) {
  const type = cardType(cardId);
  const image = cardImage(cardId);
  const label = cardName(type);
  const classes = `relative shrink-0 select-none overflow-hidden rounded-lg border-2 bg-slate-800 bg-cover bg-center shadow-lg transition-transform ${SIZE[size]} ${
    selected
      ? "border-amber-300 ring-2 ring-amber-300 shadow-[0_0_22px_6px_rgba(251,191,36,.75)]"
      : glow
        ? "border-emerald-300 ring-2 ring-emerald-300/70"
        : "border-slate-900/80"
  } ${onClick && !disabled ? "cursor-pointer hover:border-amber-300 hover:shadow-[0_0_20px_5px_rgba(251,191,36,.6)]" : ""} ${disabled ? "opacity-50 grayscale" : ""} ${className}`;
  const body = (
    <>
      <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1 py-0.5 text-center font-extrabold leading-tight text-white">
        {label}
      </span>
    </>
  );
  const style = image ? { backgroundImage: `url("${image}")` } : undefined;
  if (!onClick) {
    return (
      <div
        className={classes}
        style={style}
        title={`${label}: ${CARD_HINTS[type] ?? ""}`}
      >
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={classes}
      style={style}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={label}
      title={`${label}: ${CARD_HINTS[type] ?? ""}`}
    >
      {body}
    </button>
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
