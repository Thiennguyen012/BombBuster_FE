"use client";

import React from "react";
import { useGameStore } from "../store/gameStore";

export default function GameResult() {
  const { gameState, room, leaveRoom, isHost, startGame, isLoading } =
    useGameStore();

  const isWon = gameState?.status === "won";
  const players = gameState?.players || [];
  const roomPlayers = room?.players || [];

  // Determine current captain index and next captain
  const currentCaptainIdx = players.findIndex((p) => p.isCaptain);
  const nextCaptainIdx =
    currentCaptainIdx !== -1 ? (currentCaptainIdx + 1) % players.length : 0;
  const nextCaptainId = players[nextCaptainIdx]?.id;
  const nextCaptainName =
    roomPlayers.find((p) => p.id === nextCaptainId)?.nickname || "Đồng đội";

  const dial = gameState?.board.dial;

  return (
    <div className="flex flex-col items-center justify-center min-h-[85vh] px-4 py-8 max-w-lg mx-auto w-full text-center">
      <div className="w-full bg-slate-900/90 backdrop-blur-md rounded-2xl border border-slate-800 p-8 shadow-2xl space-y-6">
        {/* Result Icon & Title */}
        <div>
          <div
            className={`inline-flex items-center justify-center w-24 h-24 rounded-full mb-4 shadow-xl text-5xl border ${
              isWon
                ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/40 shadow-emerald-500/20"
                : "bg-red-500/20 text-red-500 border-red-500/40 shadow-red-500/20 animate-pulse"
            }`}
          >
            {isWon ? "🏆" : "💥"}
          </div>
          <h1
            className={`text-3xl sm:text-4xl font-black uppercase tracking-tight ${
              isWon ? "text-emerald-400" : "text-red-500"
            }`}
          >
            {isWon ? "GỠ BOM THÀNH CÔNG!" : "BOM ĐÃ PHÁT NỔ!"}
          </h1>
          <p className="text-slate-400 text-sm mt-2">
            {isWon
              ? "Tất cả các ngòi nổ đã được vô hiệu hóa an toàn. Đội đặc vụ xuất sắc hoàn thành nhiệm vụ!"
              : "Ngòi nổ đã chạm mốc đầu lâu trước khi kịp gỡ xong dây. Rất tiếc!"}
          </p>
        </div>

        {/* Detonator Dial Final State */}
        {dial && (
          <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/60 text-xs text-slate-300">
            <span className="font-bold uppercase tracking-wider text-slate-400 block mb-1">
              Vị trí ngòi nổ cuối cùng
            </span>
            <span className="text-lg font-mono font-bold text-red-400">
              {dial.index} / {dial.skullIndex}{" "}
              {isWon ? "🛡️ (An toàn)" : "💀 (Nổ)"}
            </span>
          </div>
        )}

        {/* Next Captain Info */}
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-300 text-sm">
          <span className="font-bold uppercase tracking-wider block text-xs text-amber-400 mb-1">
            Luân chuyển vai trò
          </span>
          Đội trưởng (Captain) cho nhiệm vụ tiếp theo:{" "}
          <strong className="text-white text-base">⭐ {nextCaptainName}</strong>
        </div>

        {/* Actions */}
        <div className="space-y-3 pt-2">
          {isHost && (
            <button
              onClick={() => void startGame()}
              disabled={isLoading}
              className="w-full py-3.5 px-4 rounded-xl font-bold text-white bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 shadow-lg shadow-amber-600/30 active:scale-[0.98] transition-all cursor-pointer"
            >
              {isLoading ? "Đang xử lý..." : "🔄 Chơi lại nhiệm vụ này"}
            </button>
          )}

          <button
            onClick={() => void leaveRoom()}
            className="w-full py-3.5 px-4 rounded-xl font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 active:scale-[0.98] transition-all cursor-pointer"
          >
            ← Thoát ra sảnh chính (Lobby)
          </button>
        </div>
      </div>
    </div>
  );
}
