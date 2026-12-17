"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createEcho } from "../lib/echo";
import { getRoomMessages, sendRoomMessage, type ChatMessage } from "../lib/api";
import { useGameStore } from "../store/gameStore";
import PlayerFace from "./PlayerFace";
import { useVoicePresence, type VoiceState } from "../store/voicePresence";

const QUICK = ["OK", "Đợi chút", "Dùng thiết bị?"];

export default function RoomChat() {
  const { roomCode, roomId, playerId, token, screen } = useGameStore();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [unread, setUnread] = useState(0);
  const openRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const known = useRef(new Set<number>());
  const initialized = useRef(false);

  const merge = useCallback(
    (incoming: ChatMessage[], notify: boolean) => {
      const newMessages = incoming.filter(
        (message) => !known.current.has(message.id),
      );
      if (!newMessages.length) return;
      for (const message of newMessages) known.current.add(message.id);
      if (notify && !openRef.current)
        setUnread(
          (count) =>
            count + newMessages.filter((m) => m.senderId !== playerId).length,
        );
      setMessages((previous) =>
        [...previous, ...newMessages].sort((a, b) => a.id - b.id).slice(-100),
      );
    },
    [playerId],
  );

  useEffect(() => {
    if (!roomCode || !roomId || !playerId || !token) return;
    let active = true;
    known.current.clear();
    initialized.current = false;
    const refresh = async () => {
      try {
        const result = await getRoomMessages(roomCode, token);
        if (!active) return;
        merge(result.messages, initialized.current);
        initialized.current = true;
      } catch {
        /* Retry on the next poll. */
      }
    };
    const client = createEcho(token);
    client
      ?.private(`rooms.${roomId}.players.${playerId}`)
      .listen(
        ".voice.presence",
        (event: { roomId: number; playerId: string; state: VoiceState }) => {
          if (
            active &&
            event.roomId === roomId &&
            ["off", "listening", "muted", "speaking"].includes(event.state)
          )
            useVoicePresence.getState().update(event.playerId, event.state);
        },
      )
      .listen(
        ".chat.message",
        (event: { roomId: number; message: ChatMessage }) => {
          if (active && event.roomId === roomId) merge([event.message], true);
        },
      )
      .subscribed(() => void refresh());
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    const presenceTimer = setInterval(
      () => useVoicePresence.getState().prune(),
      5000,
    );
    return () => {
      active = false;
      clearInterval(timer);
      clearInterval(presenceTimer);
      useVoicePresence.getState().clear();
      client?.disconnect();
    };
  }, [roomCode, roomId, playerId, token, merge]);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView?.({ block: "end" });
  }, [messages, open]);
  const toggle = () => {
    setOpen((previous) => {
      openRef.current = !previous;
      return !previous;
    });
    setUnread(0);
  };
  const send = async (value: string) => {
    const message = value.trim();
    if (!message || sending || !roomCode || !token) return;
    setSending(true);
    setError("");
    try {
      const result = await sendRoomMessage(roomCode, token, message);
      merge([result.message], false);
      setText((current) => (current.trim() === message ? "" : current));
    } catch {
      setError("Không gửi được tin nhắn. Hãy thử lại.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={`comms-button chat-toggle ${open ? "comms-active" : ""}`}
        aria-label={open ? "Đóng chat" : "Mở chat"}
        aria-expanded={open}
        onClick={toggle}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 4h16v13H9l-5 3z" />
        </svg>
        {unread > 0 && (
          <span className="chat-unread">{unread > 99 ? "99+" : unread}</span>
        )}
      </button>
      {open && (
        <section className="chat-panel" aria-label="Chat trong phòng">
          <header>
            <strong>▱ &nbsp; Chat</strong>
            <button type="button" aria-label="Đóng chat" onClick={toggle}>
              ×
            </button>
          </header>
          {(screen === "game" || screen === "result") && (
            <div className="chat-reminder">
              ◇ &nbsp; Không tiết lộ dây trong tay
            </div>
          )}
          <div
            className="chat-messages"
            aria-label="Tin nhắn"
            aria-live="polite"
          >
            {messages.map((message) => (
              <div
                key={message.id}
                className={`chat-message ${message.senderId === playerId ? "chat-own" : ""}`}
              >
                {message.senderId !== playerId && (
                  <span className="chat-avatar">
                    <PlayerFace
                      playerId={message.senderId}
                      name={message.nickname}
                    />
                  </span>
                )}
                <div>
                  {message.senderId !== playerId && (
                    <small>{message.nickname}</small>
                  )}
                  <p>{message.text}</p>
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <div className="chat-quick">
            {QUICK.map((item) => (
              <button
                type="button"
                key={item}
                disabled={sending}
                onClick={() => void send(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <form
            className="chat-compose"
            onSubmit={(event) => {
              event.preventDefault();
              void send(text);
            }}
          >
            <input
              aria-label="Nhập tin nhắn"
              placeholder="Nhập tin nhắn..."
              maxLength={500}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button
              type="submit"
              aria-label="Gửi tin nhắn"
              disabled={!text.trim() || sending}
            >
              ➤
            </button>
          </form>
          {error && (
            <p className="chat-error" role="alert">
              {error}
            </p>
          )}
        </section>
      )}
    </>
  );
}
