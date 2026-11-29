"use client";

import React, { useState } from "react";
import { LegalActions, SlotRef } from "../../types/game";

export interface ActionDockProps {
  status: "setup" | "playing" | "won" | "lost";
  isViewerTurn: boolean;
  legalActions: LegalActions;
  selectedTarget: SlotRef | null;
  selectedOwnWire: SlotRef | null;
  selectedClaim: number | string | null;
  selectedDetectorSlots: SlotRef[];
  onSelectClaim: (claim: number | string | null) => void;
  onClearSelection: () => void;
  onConfirmDualCut: () => void;
  onConfirmDetector: () => void;
  onConfirmSoloCut: (claim: number | string) => void;
  onConfirmRevealRed: () => void;
  onConfirmInitialInfo: () => void;
  isLoading: boolean;
}

export default function ActionDock({
  status,
  isViewerTurn,
  legalActions,
  selectedTarget,
  selectedOwnWire,
  selectedClaim,
  selectedDetectorSlots,
  onSelectClaim,
  onClearSelection,
  onConfirmDualCut,
  onConfirmDetector,
  onConfirmSoloCut,
  onConfirmRevealRed,
  onConfirmInitialInfo,
  isLoading,
}: ActionDockProps) {
  const [mode, setMode] = useState<"dual" | "detector">("dual");
  const isSetup = status === "setup";

  // Web Audio sound toggle
  const [soundEnabled, setSoundEnabled] = useState(false);

  const playClickSound = () => {
    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const ctx = new (
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext
      )();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(300, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } catch {
      // AudioContext fallback
    }
  };

  const handleDualCutSubmit = () => {
    playClickSound();
    onConfirmDualCut();
  };

  const handleDetectorSubmit = () => {
    playClickSound();
    onConfirmDetector();
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-md border-t-2 border-slate-800 p-2 sm:p-3 shadow-[0_-10px_30px_rgba(0,0,0,0.8)]">
      <div className="max-w-4xl mx-auto flex flex-col gap-2">
        {/* Setup Phase Dock */}
        {isSetup && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-2 bg-amber-950/40 rounded-xl border border-amber-500/50">
            <div className="text-center sm:text-left">
              <span className="text-xs uppercase font-black text-amber-400 block">
                KHỞI TẠO VÁN: ĐẶT THẺ GỢI Ý (INFO TOKEN)
              </span>
              <span className="text-xs text-slate-300">
                Hãy nhấp chọn 1 dây XANH trên giá đỡ của bạn, sau đó nhấn xác
                nhận để bắt đầu.
              </span>
            </div>
            <button
              type="button"
              onClick={onConfirmInitialInfo}
              disabled={!selectedOwnWire || isLoading}
              className={`min-h-[44px] min-w-[44px] px-6 py-2.5 rounded-xl font-black text-sm tracking-wide text-slate-950 transition-all ${
                selectedOwnWire
                  ? "bg-amber-400 hover:bg-amber-300 shadow-lg shadow-amber-400/40 cursor-pointer active:scale-95"
                  : "bg-slate-800 text-slate-500 cursor-not-allowed opacity-50"
              }`}
            >
              {isLoading
                ? "Đang gửi..."
                : selectedOwnWire
                  ? `✓ XÁC NHẬN ĐẶT VÀO DÂY #${selectedOwnWire.slotIndex + 1}`
                  : "Chọn 1 dây của bạn"}
            </button>
          </div>
        )}

        {/* Playing Phase: Viewer Turn Controls */}
        {!isSetup && isViewerTurn && (
          <div className="space-y-2">
            {/* Action Bar Modes */}
            <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1">
              <div className="flex items-center gap-2">
                {/* Dual Cut Button Mode */}
                <button
                  type="button"
                  onClick={() => {
                    setMode("dual");
                    onClearSelection();
                  }}
                  className={`min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
                    mode === "dual"
                      ? "bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/40 scale-105"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  ✂️ CẮT DÂY ĐÔI (DUAL CUT)
                </button>

                {/* Double Detector Mode */}
                <button
                  type="button"
                  onClick={() => {
                    setMode("detector");
                    onClearSelection();
                  }}
                  disabled={!legalActions.doubleDetector}
                  className={`min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition-all ${
                    !legalActions.doubleDetector
                      ? "bg-slate-800/50 text-slate-600 cursor-not-allowed"
                      : mode === "detector"
                        ? "bg-blue-600 text-white shadow-lg shadow-blue-500/40 scale-105 cursor-pointer"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
                  }`}
                >
                  🔍 MÁY DÒ KÉP
                </button>

                {/* Solo Cut Action (if available) */}
                {legalActions.soloClaims &&
                  legalActions.soloClaims.length > 0 && (
                    <div className="flex items-center gap-1">
                      {legalActions.soloClaims.map((claim) => (
                        <button
                          key={claim}
                          type="button"
                          onClick={() => onConfirmSoloCut(claim)}
                          disabled={isLoading}
                          className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl text-xs font-black bg-purple-600 hover:bg-purple-500 text-white shadow-md cursor-pointer"
                        >
                          ⚡ CẮT ĐƠN #{claim}
                        </button>
                      ))}
                    </div>
                  )}

                {/* Reveal Red Action (if available) */}
                {legalActions.revealRed && (
                  <button
                    type="button"
                    onClick={onConfirmRevealRed}
                    disabled={isLoading}
                    className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl text-xs font-black bg-red-600 hover:bg-red-500 text-white shadow-md cursor-pointer animate-pulse"
                  >
                    🚨 TIẾT LỘ DÂY ĐỎ
                  </button>
                )}
              </div>

              {/* Sound Toggle */}
              <button
                type="button"
                onClick={() => setSoundEnabled(!soundEnabled)}
                title="Âm thanh hiệu ứng"
                className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold border border-slate-700 cursor-pointer shrink-0"
              >
                {soundEnabled ? "🔊 BẬT" : "🔇 TẮT"}
              </button>
            </div>

            {/* Sub-panel: Dual Cut Step Flow */}
            {mode === "dual" && (
              <div className="p-2 sm:p-3 bg-slate-900 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex-1">
                  <span className="text-[11px] font-bold text-slate-400 block mb-1">
                    1. Chạm chọn 1 dây đồng đội • 2. Chọn số dự đoán:
                  </span>
                  {/* Claim buttons (legal dual claims from server) */}
                  <div className="flex flex-wrap gap-1.5">
                    {legalActions.dualClaims?.map((claim) => (
                      <button
                        key={claim}
                        type="button"
                        onClick={() => onSelectClaim(claim)}
                        className={`min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                          selectedClaim === claim
                            ? "bg-amber-400 text-slate-950 border-amber-200 scale-105 shadow-md"
                            : "bg-slate-800 text-white border-slate-700 hover:bg-slate-700"
                        }`}
                      >
                        {claim === "yellow" ? "VÀNG" : `#${claim}`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Confirm Action Button (Target >= 44x44px) */}
                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleDualCutSubmit}
                    disabled={
                      !selectedTarget || selectedClaim === null || isLoading
                    }
                    className={`min-h-[44px] flex-1 sm:flex-none px-6 py-2.5 rounded-xl font-black text-sm tracking-wide text-slate-950 transition-all ${
                      selectedTarget && selectedClaim !== null
                        ? "bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-110 shadow-lg shadow-amber-400/40 cursor-pointer active:scale-95"
                        : "bg-slate-800 text-slate-500 cursor-not-allowed opacity-50"
                    }`}
                  >
                    {isLoading
                      ? "ĐANG CẮT..."
                      : selectedTarget && selectedClaim !== null
                        ? `✂️ CẮT DÂY ĐÔI (#${selectedClaim})`
                        : "CHỌN DÂY & SỐ"}
                  </button>

                  {(selectedTarget || selectedClaim !== null) && (
                    <button
                      type="button"
                      onClick={onClearSelection}
                      className="min-h-[44px] min-w-[44px] px-3 py-2 text-xs font-bold text-slate-400 hover:text-white rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer"
                    >
                      Hủy
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Sub-panel: Double Detector Step Flow */}
            {mode === "detector" && (
              <div className="p-2 sm:p-3 bg-slate-900 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex-1">
                  <span className="text-[11px] font-bold text-slate-400 block mb-1">
                    Chọn 2 dây của cùng 1 đồng đội (Đã chọn:{" "}
                    {selectedDetectorSlots.length}/2) & số dự đoán:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {legalActions.dualClaims?.map((claim) => (
                      <button
                        key={claim}
                        type="button"
                        onClick={() => onSelectClaim(claim)}
                        className={`min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                          selectedClaim === claim
                            ? "bg-blue-500 text-white border-blue-300 scale-105 shadow-md"
                            : "bg-slate-800 text-white border-slate-700 hover:bg-slate-700"
                        }`}
                      >
                        {claim === "yellow" ? "VÀNG" : `#${claim}`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleDetectorSubmit}
                    disabled={
                      selectedDetectorSlots.length !== 2 ||
                      selectedClaim === null ||
                      isLoading
                    }
                    className={`min-h-[44px] flex-1 sm:flex-none px-6 py-2.5 rounded-xl font-black text-sm tracking-wide text-white transition-all ${
                      selectedDetectorSlots.length === 2 &&
                      selectedClaim !== null
                        ? "bg-blue-600 hover:bg-blue-500 shadow-lg shadow-blue-500/40 cursor-pointer active:scale-95"
                        : "bg-slate-800 text-slate-500 cursor-not-allowed opacity-50"
                    }`}
                  >
                    {isLoading
                      ? "ĐANG QUÉT..."
                      : selectedDetectorSlots.length === 2 &&
                          selectedClaim !== null
                        ? `🔍 QUÉT MÁY DÒ (#${selectedClaim})`
                        : "CHỌN 2 DÂY & SỐ"}
                  </button>

                  <button
                    type="button"
                    onClick={onClearSelection}
                    className="min-h-[44px] min-w-[44px] px-3 py-2 text-xs font-bold text-slate-400 hover:text-white rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Not Viewer Turn indicator */}
        {!isSetup && !isViewerTurn && (
          <div className="text-center py-2 text-xs sm:text-sm text-slate-400 flex items-center justify-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-400 animate-ping" />
            <span>Đang chờ đồng đội thao tác trên bàn cờ...</span>
          </div>
        )}
      </div>
    </div>
  );
}
