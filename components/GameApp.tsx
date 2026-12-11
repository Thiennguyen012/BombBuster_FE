"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useGameStore } from "../store/gameStore";
import { readSessions, savedGameType, STORAGE_KEY } from "../lib/savedSessions";
import { useRoomActivity } from "../lib/useRoomActivity";
import Lobby from "./Lobby";
import WaitingRoom from "./WaitingRoom";
import GameBoard from "./GameBoard";
import { getGame } from "../lib/games/registry";
import { pathOfGame } from "../lib/games/catalog";
import VoiceChat from "./VoiceChat";
import RoomChat from "./RoomChat";
import Soundboard from "./Soundboard";
import RecoveryLoading from "./RecoveryLoading";

/**
 * Toàn bộ trải nghiệm của một game: sảnh (tạo/vào phòng) → phòng chờ → bàn chơi.
 * Dùng cho trang /<đường dẫn game>; `gameSlug` là game của trang (sảnh tạo phòng game này).
 * Vào phòng của game khác (bằng mã) thì tự chuyển sang đường dẫn của game đó.
 */
export default function GameApp({ gameSlug }: { gameSlug: string }) {
  const router = useRouter();
  const {
    screen,
    recoveryStatus,
    restoreSession,
    discardSavedSession,
    token,
    roomCode,
    roomNotice,
    clearRoomNotice,
    resetRoom,
    gameType,
  } = useGameStore();
  const GameTable = getGame(gameType).Board;
  // Đang ở phòng / bàn của game khác với trang hiện tại: chuyển sang đúng đường dẫn.
  useEffect(() => {
    if (screen === "lobby" || gameType === gameSlug) return;
    router.replace(pathOfGame(gameType));
  }, [screen, gameType, gameSlug, router]);
  useRoomActivity(roomCode, token);
  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);
  useEffect(() => {
    const syncSession = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      const saved = readSessions();
      if (token && saved.some((session) => session.token === token)) return;
      if (token) resetRoom();
      if (saved.length) void restoreSession();
    };
    window.addEventListener("storage", syncSession);
    return () => window.removeEventListener("storage", syncSession);
  }, [token, resetRoom, restoreSession]);

  if (recoveryStatus === "checking" || recoveryStatus === "connecting") {
    return (
      <RecoveryLoading
        connecting={recoveryStatus === "connecting"}
        game={savedGameType() ?? gameSlug}
      />
    );
  }
  if (recoveryStatus !== "ready") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-white">
        <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center">
          {(recoveryStatus === "offline" ||
            recoveryStatus === "server-error") && (
            <>
              <p>
                {recoveryStatus === "server-error"
                  ? "Máy chủ đang gặp lỗi khi kiểm tra phòng. Phiên chơi vẫn được lưu; vui lòng thử lại sau."
                  : "Chưa thể kết nối để khôi phục phòng. Phiên chơi vẫn được lưu trên trình duyệt này."}
              </p>
              <div className="mt-5 flex justify-center gap-3">
                <button
                  type="button"
                  className="rounded-lg bg-amber-400 px-4 py-2 font-bold text-slate-950"
                  onClick={() => void restoreSession()}
                >
                  Thử lại
                </button>
                <button
                  type="button"
                  className="rounded-lg bg-slate-700 px-4 py-2"
                  onClick={discardSavedSession}
                >
                  Về trang chủ
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    );
  }

  return (
    <main
      className={`flex-1 w-full flex flex-col justify-between py-6 ${screen === "lobby" ? "" : "phone:py-0"}`}
    >
      {screen === "lobby" && <Lobby gameSlug={gameSlug} />}
      {screen === "room" && (
        <>
          <div
            className={`room-background lobby-theme-${gameType ?? "bombbusters"}`}
            aria-hidden="true"
          >
            <div className="lobby-decoration lobby-decoration-top" />
            <div className="lobby-decoration lobby-decoration-bottom" />
          </div>
          <div className="relative z-10 w-full">
            <WaitingRoom />
          </div>
        </>
      )}
      {(screen === "game" || screen === "result") &&
        (GameTable ? <GameTable /> : <GameBoard />)}
      {(screen === "room" || screen === "game" || screen === "result") && (
        <div
          className={`comms-shell ${screen === "room" ? "comms-room" : "comms-game"}`}
        >
          <VoiceChat />
          <RoomChat />
          <Soundboard />
        </div>
      )}
      {roomNotice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040b11]/85 p-5 backdrop-blur-sm phone:p-3"
          role="dialog"
          aria-modal="true"
          aria-labelledby="closed-title"
          aria-describedby="closed-description"
        >
          <div className="w-full max-w-lg rounded-[30px] border-[3px] border-[#293b46] bg-[#091722] px-8 py-9 text-center text-white shadow-2xl phone:max-w-sm phone:rounded-2xl phone:border-2 phone:px-6 phone:py-5">
            {roomNotice.code && (
              <span className="rounded-full bg-[#122635] px-4 py-1 text-sm font-black tracking-[.3em] text-slate-400 phone:px-3 phone:py-0.5 phone:text-xs">
                {roomNotice.code}
              </span>
            )}
            <svg
              viewBox="0 0 120 130"
              aria-hidden="true"
              className="mx-auto mt-5 h-32 w-32 phone:mt-2 phone:h-16 phone:w-16"
            >
              <circle cx="55" cy="78" r="43" fill="#2b3c47" />
              <circle cx="40" cy="62" r="9" fill="#50616a" />
              <path
                d="M39 79q7 7 14 0m10 0q7 7 14 0M51 95q5 4 10 0"
                fill="none"
                stroke="#cbd5dc"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <rect
                x="45"
                y="28"
                width="23"
                height="13"
                rx="3"
                fill="#687780"
              />
              <path
                d="M58 29q0-17 18-19"
                fill="none"
                stroke="#9aa9b0"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <circle cx="80" cy="10" r="6" fill="#687780" />
              <text x="91" y="38" fill="#ffb11b" fontSize="23" fontWeight="900">
                z
              </text>
            </svg>
            <h1
              id="closed-title"
              className="mt-4 text-3xl font-black phone:mt-2 phone:text-xl"
            >
              Phòng đã đóng
            </h1>
            <p
              id="closed-description"
              className="mt-3 text-base font-bold text-slate-400 phone:mt-1 phone:text-sm"
            >
              {roomNotice.message}
            </p>
            <button
              type="button"
              autoFocus
              onClick={clearRoomNotice}
              className="mt-8 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-10 py-4 text-base font-black text-slate-950 hover:brightness-110 phone:mt-4 phone:px-7 phone:py-2.5 phone:text-sm"
            >
              ⌂ &nbsp; VỀ TRANG CHỦ
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
