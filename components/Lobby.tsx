"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useGameStore } from "../store/gameStore";
import BombLogo from "./BombLogo";
import CatLogo from "./CatLogo";
import { DEFAULT_GAME, getGame } from "../lib/games/registry";
import { INVITE_PARAM, inviteCodeFrom } from "../lib/games/catalog";
import CreateRoomPasswordDialog from "./CreateRoomPasswordDialog";
import "./lobby.css";

const CODE_LENGTH = 6;

/** Sảnh của một game: nhập tên rồi tạo phòng game này, hoặc vào phòng bằng mã. */
export default function Lobby({
  gameSlug = DEFAULT_GAME.slug,
}: {
  gameSlug?: string;
}) {
  const {
    nickname,
    setNickname,
    createRoom,
    joinRoom,
    isLoading,
    error,
    clearError,
    passwordRoomCode,
  } = useGameStore();
  const game = getGame(gameSlug);
  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [codeFocused, setCodeFocused] = useState(false);
  const [codeCaret, setCodeCaret] = useState(0);
  const [clickedCodeCell, setClickedCodeCell] = useState<number | null>(null);
  const [joinAttempted, setJoinAttempted] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [roomPassword, setRoomPassword] = useState("");
  /** Đang hiện hộp hỏi mật khẩu khi tạo phòng. */
  const [askPassword, setAskPassword] = useState(false);
  const passwordInput = useRef<HTMLInputElement | null>(null);
  /** Mã phòng lấy từ link mời (?room=…), điền sẵn vào ô mã. */
  const [invitedCode, setInvitedCode] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement | null>(null);

  // Mở từ link mời: điền sẵn mã phòng, bỏ tham số khỏi thanh địa chỉ, đưa con trỏ vào ô tên.
  useEffect(() => {
    const code = inviteCodeFrom(window.location.search);
    if (!code) return;
    // Xoá tham số trong timer: nếu effect bị huỷ (Strict Mode chạy hai lần) thì lần sau vẫn đọc được mã.
    const timer = setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.delete(INVITE_PARAM);
      window.history.replaceState(window.history.state, "", url.toString());
      setRoomCodeInput(code);
      setCodeCaret(code.length);
      setInvitedCode(code);
      if (!nameInput.current?.value.trim()) nameInput.current?.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  const displayedError = localError || error;
  const isRoomMissing =
    joinAttempted &&
    (error === "ROOM_NOT_FOUND" || error === "Không tìm thấy phòng");
  const validName = nickname.trim().length > 0;
  /** Phòng đang nhập đã báo cần mật khẩu: hiện ô mật khẩu. */
  const needsPassword =
    roomCodeInput.length === CODE_LENGTH && passwordRoomCode === roomCodeInput;

  // Server vừa báo phòng có khóa: đưa con trỏ vào ô mật khẩu.
  useEffect(() => {
    if (!needsPassword) return;
    const timer = setTimeout(() => passwordInput.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [needsPassword, error]);

  const clearFeedback = () => {
    clearError();
    setLocalError(null);
    setJoinAttempted(false);
  };
  // Bấm TẠO PHÒNG: hỏi mật khẩu trước (có thể bỏ qua) rồi mới tạo.
  const handleCreateRoom = (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    if (!validName || isLoading) return;
    setAskPassword(true);
  };
  const doCreateRoom = async (password?: string) => {
    setAskPassword(false);
    try {
      if (password) {
        await createRoom(nickname.trim(), game.slug, password);
      } else {
        await createRoom(nickname.trim(), game.slug);
      }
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
      if (needsPassword) {
        await joinRoom(roomCodeInput, nickname.trim(), roomPassword.trim());
      } else {
        await joinRoom(roomCodeInput, nickname.trim());
      }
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
      <Link href="/" className="lobby-back">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        Tất cả game
      </Link>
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
              ref={nameInput}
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
                // Dán nguyên link mời (…?room=ABC123) vào ô mã: tự lấy mã phòng. Cách vào phòng từ
                // app đã cài trên iPhone, vì iOS luôn mở link bằng Safari chứ không mở app.
                onPaste={(event) => {
                  const text = event.clipboardData.getData("text");
                  const query = text.indexOf("?");
                  const code =
                    query >= 0 ? inviteCodeFrom(text.slice(query)) : null;
                  if (!code) return;
                  event.preventDefault();
                  setClickedCodeCell(null);
                  setRoomCodeInput(code);
                  setCodeCaret(code.length);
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
          {needsPassword && (
            <form onSubmit={handleJoinRoom}>
              <label className="lobby-name lobby-password">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="5" y="11" width="14" height="10" rx="2" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
                <span className="lobby-sr-only">Mật khẩu phòng</span>
                <input
                  ref={passwordInput}
                  type="password"
                  value={roomPassword}
                  onChange={(event) => {
                    setRoomPassword(event.target.value);
                    clearError();
                    setLocalError(null);
                  }}
                  placeholder="Mật khẩu phòng"
                  autoComplete="off"
                  maxLength={32}
                  data-testid="lobby-room-password"
                />
              </label>
            </form>
          )}
          {isLoading && (
            <p className="lobby-hint" role="status">
              Đang xử lý...
            </p>
          )}
          {!validName && roomCodeInput.length === CODE_LENGTH && !isLoading && (
            <p className="lobby-hint" role="status">
              {invitedCode === roomCodeInput
                ? `Bạn được mời vào phòng ${invitedCode}. Nhập tên của bạn rồi bấm VÀO.`
                : "Nhập tên của bạn để vào phòng."}
            </p>
          )}
          {validName &&
            invitedCode &&
            invitedCode === roomCodeInput &&
            !isLoading &&
            !displayedError && (
              <p
                className="lobby-hint"
                role="status"
                data-testid="lobby-invite"
              >
                Bạn được mời vào phòng {invitedCode}. Bấm VÀO để tham gia.
              </p>
            )}
          {displayedError && (
            <p id="lobby-error" className="lobby-error" role="alert">
              {isRoomMissing ? "Không tìm thấy phòng" : displayedError}
            </p>
          )}
        </div>
      </div>
      {askPassword && (
        <CreateRoomPasswordDialog
          onConfirm={(password) => void doCreateRoom(password)}
          onSkip={() => void doCreateRoom()}
          onCancel={() => setAskPassword(false)}
        />
      )}
    </div>
  );
}
