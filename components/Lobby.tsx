"use client";

import React, { useEffect, useState } from "react";
import { useGameStore } from "../store/gameStore";
import BombLogo from "./BombLogo";
import CatLogo from "./CatLogo";
import { DEFAULT_GAME, GAMES, getGame } from "../lib/games/registry";
import "./lobby.css";

const CODE_LENGTH = 6;

export default function Lobby() {
  const {
    nickname,
    setNickname,
    createRoom,
    joinRoom,
    isLoading,
    error,
    clearError,
  } = useGameStore();
  const [gameSlug, setGameSlug] = useState(DEFAULT_GAME.slug);
  const game = getGame(gameSlug);
  // Tên tab trình duyệt theo game đang chọn ở sảnh.
  useEffect(() => {
    document.title = game.title;
  }, [game.title]);
  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [codeFocused, setCodeFocused] = useState(false);
  const [codeCaret, setCodeCaret] = useState(0);
  const [clickedCodeCell, setClickedCodeCell] = useState<number | null>(null);
  const [joinAttempted, setJoinAttempted] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const displayedError = localError || error;
  const isRoomMissing =
    joinAttempted &&
    (error === "ROOM_NOT_FOUND" || error === "Không tìm thấy phòng");
  const validName = nickname.trim().length > 0;

  const clearFeedback = () => {
    clearError();
    setLocalError(null);
    setJoinAttempted(false);
  };
  const handleCreateRoom = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    if (!validName || isLoading) return;
    try {
      await createRoom(nickname.trim(), game.slug);
    } catch {
      /* The store reports the error. */
    }
  };
  const handleJoinRoom = async (event: React.FormEvent) => {
    event.preventDefault();
    clearError();
    setLocalError(null);
    setJoinAttempted(true);
    if (!validName || roomCodeInput.length !== CODE_LENGTH || isLoading) return;
    try {
      await joinRoom(roomCodeInput, nickname.trim());
    } catch {
      /* The store reports the error. */
    }
  };

  return (
    <div className={`lobby-page lobby-theme-${game.slug}`}>
      <div
        className="lobby-decoration lobby-decoration-top"
        aria-hidden="true"
      />
      <div
        className="lobby-decoration lobby-decoration-bottom"
        aria-hidden="true"
      />
      <div className="lobby-content">
        <header className="lobby-header">
          {game.slug === DEFAULT_GAME.slug ? (
            <BombLogo className="lobby-bomb" />
          ) : game.slug === "exploding-kittens" ? (
            <CatLogo className="lobby-cat" />
          ) : (
            <span className="lobby-emoji" aria-hidden="true">
              {game.emoji}
            </span>
          )}
          <h1>{game.title.toUpperCase()}</h1>
        </header>
        <div className="lobby-card">
          <label className="lobby-name">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="7" r="4" />
              <path d="M4 21c0-4 3.5-7 8-7s8 3 8 7" />
            </svg>
            <span className="lobby-sr-only">Tên của bạn</span>
            <input
              value={nickname}
              onChange={(event) => {
                setNickname(event.target.value);
                clearFeedback();
              }}
              placeholder="Tên của bạn"
              autoComplete="nickname"
              maxLength={20}
            />
          </label>
          <div
            className="lobby-games"
            role="radiogroup"
            aria-label="Chọn trò chơi khi tạo phòng"
          >
            {GAMES.map((item) => (
              <button
                key={item.slug}
                type="button"
                role="radio"
                aria-checked={item.slug === game.slug}
                className={`lobby-game ${item.slug === game.slug ? "lobby-game-active" : ""}`}
                onClick={() => setGameSlug(item.slug)}
                title={item.tagline}
              >
                <span aria-hidden="true">{item.emoji}</span> {item.title}
              </button>
            ))}
          </div>
          <form onSubmit={handleCreateRoom}>
            <button
              className="lobby-create"
              type="submit"
              aria-label="Tạo phòng mới"
              disabled={!validName || isLoading}
            >
              {isLoading ? (
                "ĐANG XỬ LÝ..."
              ) : (
                <>
                  <span aria-hidden="true">＋</span> TẠO PHÒNG
                </>
              )}
            </button>
          </form>
          <div className="lobby-divider">
            <span />
            hoặc
            <span />
          </div>
          <form className="lobby-join-form" onSubmit={handleJoinRoom}>
            <div
              className={`lobby-code ${codeFocused ? "lobby-code-focused" : ""} ${isRoomMissing ? "lobby-code-error" : ""}`}
            >
              <div className="lobby-code-cells" aria-hidden="true">
                {Array.from({ length: CODE_LENGTH }, (_, index) => (
                  <span
                    key={index}
                    className={
                      codeFocused &&
                      index ===
                        (clickedCodeCell ??
                          Math.min(codeCaret, CODE_LENGTH - 1))
                        ? `lobby-code-caret ${roomCodeInput[index] ? (clickedCodeCell !== null || codeCaret === CODE_LENGTH ? "lobby-code-caret-after" : "lobby-code-caret-before") : ""}`
                        : undefined
                    }
                  >
                    {roomCodeInput[index] || ""}
                  </span>
                ))}
              </div>
              <label className="lobby-sr-only" htmlFor="lobby-room-code">
                Mã phòng (6 ký tự)
              </label>
              <input
                id="lobby-room-code"
                aria-describedby={displayedError ? "lobby-error" : undefined}
                value={roomCodeInput}
                onChange={(event) => {
                  setClickedCodeCell(null);
                  const input = event.target;
                  const cursor = input.selectionStart ?? input.value.length;
                  const normalize = (value: string) =>
                    value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, "")
                      .slice(0, CODE_LENGTH);
                  const value = normalize(input.value);
                  const nextCaret = normalize(
                    input.value.slice(0, cursor),
                  ).length;
                  setRoomCodeInput(value);
                  setCodeCaret(nextCaret);
                  requestAnimationFrame(() => {
                    if (document.activeElement === input) {
                      input.setSelectionRange(nextCaret, nextCaret);
                      setCodeCaret(nextCaret);
                    }
                  });
                  clearFeedback();
                }}
                onFocus={() => setCodeFocused(true)}
                onBlur={() => {
                  setCodeFocused(false);
                  setClickedCodeCell(null);
                }}
                onKeyDown={(event) => {
                  if (
                    (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
                    !event.shiftKey &&
                    !event.ctrlKey &&
                    !event.metaKey &&
                    !event.altKey
                  ) {
                    event.preventDefault();
                    const current =
                      clickedCodeCell ?? Math.min(codeCaret, CODE_LENGTH - 1);
                    const next = Math.max(
                      0,
                      Math.min(
                        CODE_LENGTH - 1,
                        current + (event.key === "ArrowLeft" ? -1 : 1),
                      ),
                    );
                    const position = Math.min(
                      roomCodeInput.length,
                      next + (roomCodeInput[next] ? 1 : 0),
                    );
                    event.currentTarget.setSelectionRange(position, position);
                    setCodeCaret(position);
                    setClickedCodeCell(roomCodeInput[next] ? next : null);
                    return;
                  }
                  setClickedCodeCell(null);
                }}
                onSelect={(event) =>
                  setCodeCaret(event.currentTarget.selectionStart ?? 0)
                }
                onClick={(event) => {
                  const input = event.currentTarget;
                  const bounds = input.getBoundingClientRect();
                  if (!bounds.width) return;
                  const clicked = Math.min(
                    CODE_LENGTH - 1,
                    Math.max(
                      0,
                      Math.floor(
                        ((event.clientX - bounds.left) / bounds.width) *
                          CODE_LENGTH,
                      ),
                    ),
                  );
                  const position = Math.min(
                    roomCodeInput.length,
                    clicked + (roomCodeInput[clicked] ? 1 : 0),
                  );
                  input.setSelectionRange(position, position);
                  setCodeCaret(position);
                  setClickedCodeCell(roomCodeInput[clicked] ? clicked : null);
                }}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={CODE_LENGTH}
              />
            </div>
            <button
              className="lobby-join"
              aria-label="Tham gia phòng"
              type="submit"
              disabled={
                !validName || roomCodeInput.length !== CODE_LENGTH || isLoading
              }
            >
              VÀO <span aria-hidden="true">→</span>
            </button>
          </form>
          {isLoading && (
            <p className="lobby-hint" role="status">
              Đang xử lý...
            </p>
          )}
          {!validName && roomCodeInput.length === CODE_LENGTH && !isLoading && (
            <p className="lobby-hint" role="status">
              Nhập tên của bạn để vào phòng.
            </p>
          )}
          {displayedError && (
            <p id="lobby-error" className="lobby-error" role="alert">
              {isRoomMissing ? "Không tìm thấy phòng" : displayedError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
