"use client";

import React from "react";

export interface InfoTokenProps {
  tokenValue: number | string;
  size?: "sm" | "md";
}

export default function InfoToken({ tokenValue, size = "md" }: InfoTokenProps) {
  const isYellow = tokenValue === "yellow" || tokenValue === "YELLOW";
  const isSmall = size === "sm";

  return (
    <div
      className={`relative inline-flex flex-col items-center justify-center filter drop-shadow-md transition-all duration-300 animate-in fade-in zoom-in-90 ${
        isSmall ? "w-6" : "w-8"
      }`}
    >
      {/* Arrow Pointer Pointing UP into the tile notch */}
      <div
        className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-b-[6px] border-b-slate-900"
        style={{
          filter: "drop-shadow(0 -1px 1px rgba(0,0,0,0.5))",
        }}
      />

      {/* Token Badge */}
      <div
        className={`w-full rounded-sm flex items-center justify-center font-black border text-center shadow-lg ${
          isSmall ? "h-6 text-[10px]" : "h-7 text-xs"
        } ${
          isYellow
            ? "bg-amber-400 text-slate-950 border-amber-200"
            : "bg-slate-950 text-white border-slate-600/80"
        }`}
      >
        {isYellow ? "■" : `#${tokenValue}`}
      </div>
    </div>
  );
}
