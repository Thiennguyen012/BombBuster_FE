"use client";

import React, { useState } from "react";
import { BoardProjection } from "../../types/game";
import DetonatorDial from "./DetonatorDial";

export interface CentralBoardProps {
  board: BoardProjection;
  missionTitle?: string;
  onEquipmentClick?: (eqId: string) => void;
}

export default function CentralBoard({
  board,
  missionTitle = "Sandbox",
  onEquipmentClick,
}: CentralBoardProps) {
  const [showMissionModal, setShowMissionModal] = useState(false);

  const { markers, validation, equipment, dial } = board;

  // Always 5 equipment slots
  const equipmentSlots = Array.from(
    { length: 5 },
    (_, i) => equipment[i] || null,
  );

  return (
    <>
      {/* THE PHYSICAL BOARD */}
      <div className="relative w-full max-w-[620px] rounded-3xl bg-[#d4e6eb] border-[6px] border-[#253644] p-3 sm:p-4 shadow-[0_20px_50px_rgba(0,0,0,0.8)] select-none">
        {/* Subtle printed board texture and screw rivets in 4 corners */}
        <div className="absolute top-2 left-2 w-2 h-2 rounded-full bg-[#1e293b] border border-slate-400 opacity-60" />
        <div className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#1e293b] border border-slate-400 opacity-60" />
        <div className="absolute bottom-2 left-2 w-2 h-2 rounded-full bg-[#1e293b] border border-slate-400 opacity-60" />
        <div className="absolute bottom-2 right-2 w-2 h-2 rounded-full bg-[#1e293b] border border-slate-400 opacity-60" />

        {/* 1. TOP ROW: 5 EQUIPMENT SLOTS */}
        <div className="grid grid-cols-5 gap-2 sm:gap-2.5 mb-3 bg-[#b9d2da] p-2 rounded-2xl border border-[#9bbec8]">
          {equipmentSlots.map((eq, idx) => {
            if (!eq) {
              // Empty slot (faint screwdriver watermark)
              return (
                <div
                  key={idx}
                  className="h-16 sm:h-20 rounded-xl border border-dashed border-[#8baab4] bg-[#a8c6cf]/40 flex flex-col items-center justify-center opacity-40"
                >
                  <span className="text-base select-none">🪛</span>
                  <span className="text-[9px] uppercase font-bold text-slate-600">
                    Trống
                  </span>
                </div>
              );
            }

            const isUnlocked = eq.status === "unlocked";
            const isUsed = eq.status === "used";

            return (
              <div
                key={idx}
                className="relative h-16 sm:h-20 rounded-xl bg-[#1e2b37] border-2 border-[#16212c] p-1 flex flex-col justify-between overflow-hidden shadow-inner"
              >
                {/* Background Slot Indication (Green check behind card when card slides up) */}
                <div className="absolute inset-0 flex items-center justify-center bg-emerald-950/40">
                  <span className="text-xl font-black text-emerald-400 opacity-80">
                    ✓
                  </span>
                </div>

                {/* Sliding Orange Equipment Card */}
                <button
                  type="button"
                  onClick={() => isUnlocked && onEquipmentClick?.(eq.id)}
                  disabled={!isUnlocked}
                  style={{
                    transform: isUnlocked
                      ? "translateY(-10px)"
                      : "translateY(0)",
                  }}
                  className={`relative w-full h-full rounded-lg p-1 flex flex-col justify-between transition-all duration-300 ${
                    isUsed
                      ? "bg-slate-700/80 border border-slate-600 text-slate-400 opacity-60 line-through cursor-not-allowed"
                      : isUnlocked
                        ? "bg-gradient-to-br from-amber-500 to-amber-600 border-2 border-amber-300 text-slate-950 shadow-lg shadow-amber-500/50 cursor-pointer animate-pulse"
                        : "bg-[#e57e25] border border-[#d36916] text-white cursor-default"
                  }`}
                >
                  {/* Top: Required unlock number */}
                  <div className="flex items-center justify-between w-full">
                    <span className="text-[9px] sm:text-[10px] font-black font-mono px-1 rounded bg-black/30">
                      #{eq.unlockValue}
                    </span>
                    {isUsed ? (
                      <span className="text-red-400 text-xs font-black">✗</span>
                    ) : isUnlocked ? (
                      <span className="text-emerald-950 text-xs font-black">
                        ✓
                      </span>
                    ) : null}
                  </div>

                  {/* Center: Card Name */}
                  <div className="text-center">
                    <span className="block text-[9px] sm:text-[10px] font-black uppercase tracking-tight truncate">
                      {eq.id}
                    </span>
                  </div>

                  {/* Status Indicator */}
                  <div className="text-[8px] text-center font-bold uppercase opacity-80">
                    {isUsed ? "Đã dùng" : isUnlocked ? "DÙNG NGAY" : "Khóa"}
                  </div>
                </button>
              </div>
            );
          })}
        </div>

        {/* 2. MIDDLE ROW: NUMBERS 1–12 TRACK WITH MARKERS & VALIDATION STAMPS */}
        <div className="mb-3 bg-white/70 p-2 sm:p-2.5 rounded-2xl border-2 border-[#a4c5ce] shadow-sm">
          <div className="flex items-center justify-between mb-1 px-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
              HÀNG SỐ 1–12 & VALIDATION
            </span>
            <span className="text-[10px] font-bold text-slate-500">
              {validation.length}/12 vị trí an toàn
            </span>
          </div>

          <div className="grid grid-cols-12 gap-1 sm:gap-1.5">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((num) => {
              const isValidated = validation.includes(num);
              const marker = markers.find((m) => m.position === num);

              return (
                <div
                  key={num}
                  className="relative h-12 sm:h-14 rounded-lg bg-[#e8f1f4] border border-[#b4d2db] flex flex-col items-center justify-between p-1 transition-all"
                >
                  {/* Number Label */}
                  <span className="text-xs sm:text-sm font-black font-mono text-slate-800">
                    {num}
                  </span>

                  {/* Marker Peg (Red or Yellow) */}
                  <div className="min-h-[14px] flex items-center justify-center">
                    {marker && (
                      <div
                        title={`Marker ${marker.color} (${marker.known ? "chắc chắn" : "có thể"})`}
                        className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[8px] font-black shadow-md border ${
                          marker.color === "red"
                            ? "bg-red-500 text-white border-red-300"
                            : "bg-amber-400 text-slate-950 border-amber-200"
                        }`}
                      >
                        {marker.known ? "!" : "?"}
                      </div>
                    )}
                  </div>

                  {/* Green Round Validation Token Stamp */}
                  {isValidated && (
                    <div className="absolute inset-0.5 rounded-md bg-emerald-500/90 border-2 border-emerald-300 flex items-center justify-center text-white font-black text-sm shadow-md animate-in zoom-in-75 duration-200">
                      ✓
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 3. BOTTOM ROW: MISSION CARD + TOKEN SUPPLY + DETONATOR DIAL */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 items-center bg-[#b9d2da] p-2 sm:p-3 rounded-2xl border border-[#9bbec8]">
          {/* Mission Card (Tilted, Clickable) */}
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => setShowMissionModal(true)}
              className="relative p-2 w-28 sm:w-32 h-20 sm:h-24 rounded-xl bg-white border-2 border-slate-400 shadow-md transform -rotate-3 hover:rotate-0 hover:scale-105 transition-all text-left flex flex-col justify-between cursor-pointer"
            >
              <div>
                <span className="text-[8px] uppercase font-black text-amber-600 block">
                  MISSION CARD
                </span>
                <span className="text-[10px] font-black text-slate-900 block truncate">
                  {missionTitle}
                </span>
              </div>
              <div className="text-[8px] text-slate-500 italic line-clamp-2">
                Chạm để xem chi tiết luật đặc biệt...
              </div>
              <span className="text-[8px] font-bold text-blue-600 underline">
                🔍 Phóng to
              </span>
            </button>
          </div>

          {/* Tokens Supply Tray (Decorative & Informative) */}
          <div className="flex flex-col items-center justify-center text-center p-2 rounded-xl bg-[#a6c4cc] border border-[#8eb4be] h-full">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-700 mb-1">
              Khay Token
            </span>
            <div className="flex items-center gap-1.5 text-base">
              <span title="Info Tokens">🏴</span>
              <span title="Validation Tokens">🟢</span>
              <span title="Wire Cutters">✂️</span>
            </div>
            <span className="text-[8px] text-slate-600 mt-1 font-semibold">
              Gỡ an toàn 12/12 số để thắng
            </span>
          </div>

          {/* Detonator Dial SVG */}
          <div className="flex items-center justify-center">
            <DetonatorDial dial={dial} size={110} />
          </div>
        </div>
      </div>

      {/* Mission Card Detailed Popover Modal */}
      {showMissionModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border-2 border-amber-500 rounded-2xl max-w-md w-full p-6 shadow-2xl text-white space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="text-xs uppercase font-bold text-amber-400">
                  Thẻ Nhiệm Vụ
                </span>
                <h3 className="text-xl font-black text-white">
                  {missionTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMissionModal(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="text-sm text-slate-300 space-y-2">
              <p>
                <strong>Quy tắc chung:</strong> Suy luận và cắt toàn bộ dây
                xanh/vàng trước khi ngòi nổ chạm ô Đầu lâu.
              </p>
              <p>
                <strong>Lưu ý:</strong> Cắt phải dây Đỏ sẽ khiến bom nổ ngay lập
                tức.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowMissionModal(false)}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 font-bold text-slate-950 transition-all cursor-pointer"
            >
              Đã hiểu, quay lại bàn chơi
            </button>
          </div>
        </div>
      )}
    </>
  );
}
