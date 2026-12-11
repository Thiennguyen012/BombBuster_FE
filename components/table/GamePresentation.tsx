"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type {
  CharacterKind,
  PlayerStationModel,
  TableViewModel,
} from "../../lib/tableViewModel";
import { playSound } from "../../lib/soundEffects";
import CharacterArt from "./CharacterArt";

type Phase = "deal" | "character-result" | "setup" | "countdown" | "ready";
const DEAL_INTERVAL = 3000;
const ALL_CHARACTERS: readonly CharacterKind[] = [
  "captain",
  "owl",
  "rabbit",
  "dog",
  "donkey",
];
const characterNames: Record<CharacterKind, string> = {
  captain: "Đội trưởng",
  owl: "Cú mèo",
  rabbit: "Thỏ",
  dog: "Chó",
  donkey: "Lừa",
};

function isSoundEnabled(): boolean {
  try {
    return localStorage.getItem("bombbusters:sfx") !== "off";
  } catch {
    return true;
  }
}

function storageKey(gameId: number, playerId: string) {
  return `bombbusters:character-deal:${gameId}:${playerId}`;
}

function hasSeenDeal(gameId: number, playerId: string) {
  try {
    return sessionStorage.getItem(storageKey(gameId, playerId)) === "done";
  } catch {
    return false;
  }
}

function Deal({
  players,
  revealed,
  audioBlocked,
  onEnableAudio,
}: {
  players: PlayerStationModel[];
  revealed: number;
  audioBlocked: boolean;
  onEnableAudio: () => void;
}) {
  const active = players[Math.min(revealed, players.length - 1)];
  if (!active) return null;

  // Build the 5-card final window centered on active.characterKind, preceded by 2 spin cycles of the 5 cards.
  const others = ALL_CHARACTERS.filter((kind) => kind !== active.characterKind);
  const finalWindow: CharacterKind[] = [
    others[0],
    others[1],
    active.characterKind,
    others[2],
    others[3],
  ];
  const spinPrefix: CharacterKind[] = [...ALL_CHARACTERS, ...ALL_CHARACTERS];

  return (
    <div
      className="deal-screen"
      data-testid="character-deal"
      role="status"
      aria-label="Đang chia nhân vật"
    >
      <h1>Chia nhân vật</h1>
      {audioBlocked && (
        <button
          type="button"
          className="spin-audio-unlock"
          aria-label="Bật âm thanh"
          title="Trình duyệt đang chặn tự phát âm thanh. Bấm để nghe tiếng vòng quay chia nhân vật."
          onClick={onEnableAudio}
        >
          🔊 Bật âm thanh
        </button>
      )}
      <div className="deal-reel">
        <div className="deal-focus-frame" aria-hidden="true" />
        <div
          key={Math.min(revealed, players.length - 1)}
          className="deal-reel-strip"
          aria-hidden="true"
        >
          {spinPrefix.map((kind, index) => (
            <span className="deal-reel-card" key={`spin-${index}-${kind}`}>
              <CharacterArt kind={kind} />
            </span>
          ))}
          {finalWindow.map((kind, index) => (
            <span
              className={
                index === 2
                  ? "deal-reel-card deal-reel-winner"
                  : "deal-reel-card"
              }
              key={`final-${kind}`}
              data-testid="deal-reel-card"
            >
              <CharacterArt kind={kind} />
            </span>
          ))}
        </div>
      </div>
      <div className="deal-players">
        {players.map((player, index) => (
          <div
            className={`deal-player ${index === revealed ? "deal-player-active" : ""} ${index > revealed ? "deal-player-pending" : ""}`}
            key={player.id}
          >
            <div className="deal-player-name">
              {index < revealed ? (
                <span className="deal-avatar">
                  <CharacterArt kind={player.characterKind} />
                </span>
              ) : (
                <span className="deal-avatar deal-question">?</span>
              )}
              {player.isViewer ? "Bạn" : player.nickname}
              {player.isCaptain && index < revealed && (
                <span className="deal-star">★</span>
              )}
            </div>
            {index < revealed ? (
              <span className="deal-player-card">
                <CharacterArt kind={player.characterKind} />
              </span>
            ) : (
              <span className="deal-card-back">?</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function CharacterResult({
  player,
  onContinue,
}: {
  player: PlayerStationModel;
  onContinue: () => void;
}) {
  return (
    <div
      className="character-result"
      role="dialog"
      aria-modal="true"
      aria-label="Nhân vật của bạn"
      data-testid="character-result"
    >
      <div className="character-result-panel">
        <h1>Nhân vật của bạn là</h1>
        <div className="character-result-art">
          <CharacterArt kind={player.characterKind} />
        </div>
        <strong>{characterNames[player.characterKind]}</strong>
        <p className="character-result-hint">
          Nhấn Xác nhận để vào bước đặt Info token.
        </p>
        <button type="button" autoFocus onClick={onContinue}>
          Xác nhận
        </button>
      </div>
    </div>
  );
}

const RING_RADIUS = 116;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function Countdown({ number }: { number: number }) {
  return (
    <div
      className="countdown-overlay"
      role="status"
      aria-label={`Bắt đầu sau ${number}`}
      data-testid="start-countdown"
    >
      <div className="countdown-ring" key={number}>
        <svg className="countdown-svg" viewBox="0 0 260 260" aria-hidden="true">
          <circle
            className="countdown-track"
            cx="130"
            cy="130"
            r={RING_RADIUS}
          />
          <circle
            className="countdown-progress"
            cx="130"
            cy="130"
            r={RING_RADIUS}
            style={{
              strokeDasharray: RING_CIRCUMFERENCE,
              ["--ring-circumference" as string]: RING_CIRCUMFERENCE,
            }}
          />
        </svg>
        <span className="countdown-number">{number}</span>
      </div>
    </div>
  );
}

export default function GamePresentation({
  gameId,
  playerId,
  model,
  order,
  children,
}: {
  gameId: number | null;
  playerId: string;
  model: TableViewModel;
  order: string[];
  children: (overlay: React.ReactNode, musicReady: boolean) => React.ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>(() =>
    model.status === "setup"
      ? gameId && !hasSeenDeal(gameId, playerId)
        ? "deal"
        : "setup"
      : "ready",
  );
  const [revealed, setRevealed] = useState(0);
  const [spinBlocked, setSpinBlocked] = useState(false);
  const playSpin = useRef<(() => void) | null>(null);
  const [number, setNumber] = useState(3);
  const status = useRef(model.status);
  useEffect(() => {
    status.current = model.status;
  }, [model.status]);
  const stations = [model.viewer, ...model.teammates].filter(
    (p): p is PlayerStationModel => p !== null,
  );
  const players = order
    .map((id) => stations.find((p) => p.id === id))
    .filter((p): p is PlayerStationModel => !!p);
  const captain = players.findIndex((p) => p.isCaptain);
  const ordered =
    captain < 0
      ? players
      : [...players.slice(captain), ...players.slice(0, captain)];

  const finishIntro = useCallback(() => {
    if (gameId) {
      try {
        sessionStorage.setItem(storageKey(gameId, playerId), "done");
      } catch {
        /* Storage may be unavailable. */
      }
    }
    setPhase(status.current === "playing" ? "countdown" : "setup");
  }, [gameId, playerId]);

  useEffect(() => {
    if (phase !== "deal") return;
    const timers = Array.from({ length: order.length }, (_, index) =>
      setTimeout(() => setRevealed(index + 1), (index + 1) * DEAL_INTERVAL),
    );
    timers.push(
      setTimeout(
        () => setPhase("character-result"),
        order.length * DEAL_INTERVAL + 400,
      ),
    );
    return () => timers.forEach(clearTimeout);
  }, [phase, order.length]);

  useEffect(() => {
    if (phase !== "deal" || revealed >= order.length) return;
    const audio = new Audio("/audio/character-spin.mp3");
    audio.volume = 0.5;
    const started = Date.now();
    let disposed = false;
    const play = () => {
      if (disposed || !isSoundEnabled() || !audio.paused) return;
      try {
        const elapsed = (Date.now() - started) / 1000;
        if (elapsed >= DEAL_INTERVAL / 1000) return;
        if (elapsed > 0) audio.currentTime = elapsed;
        void audio
          .play()
          .then(() => {
            if (!disposed) setSpinBlocked(false);
          })
          .catch((error: unknown) => {
            if (
              !disposed &&
              error instanceof DOMException &&
              error.name === "NotAllowedError"
            )
              setSpinBlocked(true);
          });
      } catch {
        // Playback can be blocked until the player interacts with the page.
      }
    };
    playSpin.current = play;
    const update = () => {
      if (isSoundEnabled()) play();
      else audio.pause();
    };
    document.addEventListener("pointerdown", play);
    document.addEventListener("keydown", play);
    window.addEventListener("bombbusters:sfx-change", update);
    window.addEventListener("storage", update);
    play();
    return () => {
      disposed = true;
      playSpin.current = null;
      document.removeEventListener("pointerdown", play);
      document.removeEventListener("keydown", play);
      window.removeEventListener("bombbusters:sfx-change", update);
      window.removeEventListener("storage", update);
      audio.pause();
    };
  }, [phase, revealed, order.length]);

  useEffect(() => {
    if (phase !== "setup" || model.status !== "playing") return;
    const timer = setTimeout(() => {
      setNumber(3);
      setPhase("countdown");
    }, 0);
    return () => clearTimeout(timer);
  }, [phase, model.status]);

  useEffect(() => {
    if (phase !== "countdown") return;
    if (isSoundEnabled()) playSound("countdownTick");
    const timers = [
      setTimeout(() => {
        setNumber(2);
        if (isSoundEnabled()) playSound("countdownTick");
      }, 1000),
      setTimeout(() => {
        setNumber(1);
        if (isSoundEnabled()) playSound("countdownTick");
      }, 2000),
      setTimeout(() => {
        if (isSoundEnabled()) playSound("countdownGo");
        setPhase("ready");
      }, 3000),
    ];
    return () => timers.forEach(clearTimeout);
  }, [phase]);

  const finished = model.status === "won" || model.status === "lost";
  const overlay =
    !finished && phase === "deal" ? (
      <Deal
        players={ordered}
        revealed={revealed}
        audioBlocked={spinBlocked}
        onEnableAudio={() => playSpin.current?.()}
      />
    ) : !finished && phase === "character-result" && model.viewer ? (
      <CharacterResult player={model.viewer} onContinue={finishIntro} />
    ) : !finished &&
      (phase === "countdown" ||
        (phase === "setup" && model.status === "playing")) ? (
      <Countdown number={number} />
    ) : null;
  return (
    <>{children(overlay, phase !== "deal" && phase !== "character-result")}</>
  );
}
