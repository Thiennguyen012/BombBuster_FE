"use client";

import React, { useState } from "react";
import GameStage, { type StageMode } from "./GameStage";
import GamePresentation from "./GamePresentation";
import {
  toTableViewModel,
  type TableTileModel,
} from "../../lib/tableViewModel";
import type { GameProjection, ProjectedSlot, SlotRef } from "../../types/game";

function fixture(
  count: number,
  otherTurn: boolean,
  setup: boolean,
  used: boolean,
  viewerCaptain: boolean,
): GameProjection {
  const own: ProjectedSlot[] = [
    1,
    "yellow",
    2,
    3,
    3,
    4,
    5,
    5,
    7,
    8,
    9,
    10,
    "red",
    12,
  ].map((value, slotIndex) => ({
    slotIndex,
    state:
      slotIndex === 5 ||
      slotIndex === 11 ||
      (count === 3 && viewerCaptain && slotIndex === 0)
        ? "cut"
        : slotIndex === 10
          ? "info"
          : "hidden",
    color: value === "red" ? "red" : value === "yellow" ? "yellow" : "blue",
    value,
    sortKey:
      value === "red"
        ? 10.5
        : value === "yellow"
          ? 1.1
          : typeof value === "number"
            ? value
            : undefined,
  }));
  const hidden = (index: number): ProjectedSlot[] =>
    Array.from(
      {
        length:
          count === 2 || (count === 3 && !viewerCaptain && index === 1)
            ? 24
            : 12,
      },
      (_, slotIndex) => {
        if (
          slotIndex === 6 &&
          ((count === 2 && index === 1) ||
            (count === 4 && index === 2) ||
            (count === 5 && (index === 2 || index === 3)))
        )
          return { slotIndex, state: "info", infoToken: 8 };
        if (count === 3 && !viewerCaptain && index === 1 && slotIndex === 1)
          return {
            slotIndex,
            state: "cut",
            color: "yellow",
            value: "yellow",
            sortKey: 4.1,
          };
        if (count === 3 && !viewerCaptain && index === 1 && slotIndex === 13)
          return {
            slotIndex,
            state: "revealedRed",
            color: "red",
            value: "red",
            sortKey: 5.5,
          };
        if (count === 5 && index === 4)
          return {
            slotIndex,
            state: "cut",
            color: "blue",
            value: (slotIndex % 12) + 1,
          };
        if (slotIndex === 3) return { slotIndex, state: "info", infoToken: 7 };
        if (
          slotIndex === 1 ||
          slotIndex === 8 ||
          ((count === 2 || (count === 3 && !viewerCaptain && index === 1)) &&
            slotIndex === 18)
        )
          return { slotIndex, state: "cut", color: "blue", value: 4 };
        return { slotIndex, state: "hidden" };
      },
    );
  const split = (slots: ProjectedSlot[], midpoint: number) => [
    slots.slice(0, midpoint).map((s, slotIndex) => ({ ...s, slotIndex })),
    slots.slice(midpoint).map((s, slotIndex) => ({ ...s, slotIndex })),
  ];
  const secondOwn: ProjectedSlot[] = [
    1, 2, 4, 4, 5, 6, 6, 6, 7, 9, 10, 11, 12,
  ].map((value, slotIndex) => ({
    slotIndex,
    state:
      slotIndex === 5 || (count === 3 && viewerCaptain && slotIndex === 12)
        ? "cut"
        : "hidden",
    color: "blue",
    value,
  }));
  return {
    status: setup ? "setup" : "playing",
    activePlayerId: otherTurn ? "2" : "1",
    players: Array.from({ length: count }, (_, index) => ({
      id: String(index + 1),
      isCaptain: count === 3 ? index === (viewerCaptain ? 0 : 1) : index === 0,
      personalEquipmentUsed: used && (index === 0 || index === count - 1),
      stands:
        index === 0
          ? count === 2 || (count === 3 && viewerCaptain)
            ? [own.slice(0, 13), secondOwn]
            : [own]
          : count === 2 || (count === 3 && !viewerCaptain && index === 1)
            ? split(hidden(index), 12)
            : [hidden(index)],
    })),
    board: {
      markers: [
        { color: "yellow", position: 1, known: true },
        { color: "red", position: 1, known: true },
        { color: "red", position: 5, known: true },
        { color: "yellow", position: 5, known: true },
        { color: "yellow", position: 8, known: false },
        { color: "red", position: 11, known: false },
      ],
      validation: [3, 9],
      equipment: [
        { id: "a", unlockValue: 3, status: "locked" },
        { id: "b", unlockValue: 5, status: "used" },
        { id: "c", unlockValue: 1, status: "unlocked" },
      ],
      dial: { index: 5 - count, skullIndex: 5 },
    },
    legalActions: otherTurn
      ? {}
      : setup
        ? {
            placeInitialInfo: [
              { standIndex: 0, slotIndex: 0 },
              { standIndex: 0, slotIndex: 2 },
            ],
          }
        : {
            dualClaims: [1, "yellow", 2, 3, 5, 7, 8, 9, 10, 12],
            soloClaims: [5],
            doubleDetector: !used,
            revealRed: false,
          },
  };
}

export default function TablePreview() {
  const [count, setCount] = useState(4);
  const [otherTurn, setOtherTurn] = useState(false);
  const [setup, setSetup] = useState(false);
  const [introId, setIntroId] = useState<number | null>(null);
  const [used, setUsed] = useState(false);
  const [viewerCaptain, setViewerCaptain] = useState(false);
  const [result, setResult] = useState<"won" | "lost" | null>(null);
  const [lastLife, setLastLife] = useState(false);
  const [mode, setMode] = useState<StageMode>("dual");
  const [target, setTarget] = useState<SlotRef | null>(null);
  const [ownWire, setOwnWire] = useState<SlotRef | null>(null);
  const [detectorSlots, setDetectorSlots] = useState<SlotRef[]>([]);
  const [claim, setClaim] = useState<number | string | null>(null);
  const projection = fixture(count, otherTurn, setup, used, viewerCaptain);
  if (result) projection.status = result;
  if (lastLife)
    projection.board.dial.index = projection.board.dial.skullIndex - 1;
  const names = ["Bạn", "An", "Bình", "Chi", "Dũng"]
    .slice(0, count)
    .map((nickname, i) => ({ id: String(i + 1), nickname }));
  const model = toTableViewModel(projection, "1", names, {
    target,
    ownWire,
    detectorSlots,
    claim,
  });
  const select = (slot: TableTileModel) => {
    if (otherTurn || slot.isCut) return;
    const ref = {
      playerId: slot.playerId,
      standIndex: slot.standIndex,
      slotIndex: slot.slotIndex,
    };
    if (setup) {
      if (slot.isInitialInfoOption) setOwnWire(ref);
      return;
    }
    if (slot.isViewer) setOwnWire(ref);
    else {
      setTarget(ref);
      if (mode === "detector")
        setDetectorSlots((current) => [...current.slice(-1), ref]);
    }
  };
  return (
    <>
      <GamePresentation
        key={introId ?? "preview"}
        gameId={introId}
        playerId="1"
        model={model}
        order={projection.players.map((player) => player.id)}
      >
        {(overlay) => (
          <GameStage
            model={model}
            overlay={overlay}
            mode={mode}
            selectedClaim={claim}
            showClaims={setup ? !!ownWire : mode === "solo" || !!target}
            canConfirm={
              setup
                ? !!ownWire
                : claim !== null && (mode === "solo" || !!target)
            }
            onTile={select}
            onMode={(next) => {
              setMode(next);
              setTarget(null);
              setClaim(null);
              setDetectorSlots([]);
            }}
            onDismissClaims={() => {
              setMode("dual");
              setTarget(null);
              setOwnWire(null);
              setClaim(null);
              setDetectorSlots([]);
            }}
            onClaim={setClaim}
            onConfirm={() => {
              if (setup) setSetup(false);
              setOwnWire(null);
              setTarget(null);
              setClaim(null);
            }}
            onReveal={() => {}}
            onExit={() => setResult(null)}
          />
        )}
      </GamePresentation>
      <div className="preview-controls" aria-label="Điều khiển xem thử">
        <button
          type="button"
          data-testid="preview-last-life"
          aria-label="Xem trạng thái một mạng"
          className={lastLife ? "active" : ""}
          onClick={() => setLastLife((value) => !value)}
        >
          1♥
        </button>
        <button
          type="button"
          data-testid="preview-result"
          aria-label="Xem kết quả"
          className={result ? "active" : ""}
          onClick={() =>
            setResult((value) =>
              value === null ? "lost" : value === "lost" ? "won" : null,
            )
          }
        >
          ✦
        </button>
        <button
          type="button"
          data-testid="preview-captain"
          aria-label="Đổi vị trí Captain"
          className={viewerCaptain ? "active" : ""}
          onClick={() => setViewerCaptain((value) => !value)}
        >
          ★
        </button>
        <button
          type="button"
          data-testid="preview-intro"
          aria-label="Xem chia nhân vật"
          onClick={() => {
            setSetup(true);
            setIntroId(Date.now());
            setOwnWire(null);
          }}
        >
          ▶
        </button>
        {[2, 3, 4, 5].map((n) => (
          <button
            type="button"
            data-testid={`preview-${n}`}
            aria-label={`${n} người chơi`}
            className={count === n ? "active" : ""}
            onClick={() => {
              setCount(n);
              setTarget(null);
            }}
            key={n}
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          data-testid="preview-used"
          aria-label="Đổi trạng thái nhân vật"
          className={used ? "active" : ""}
          onClick={() => setUsed((value) => !value)}
        >
          ◐
        </button>
        <button
          type="button"
          data-testid="preview-setup"
          aria-label="Xem bước đặt Info token"
          className={setup ? "active" : ""}
          onClick={() => {
            setSetup((value) => !value);
            setOwnWire(null);
            setTarget(null);
          }}
        >
          ⚑
        </button>
        <button
          type="button"
          data-testid="preview-turn"
          aria-label="Đổi lượt"
          className={otherTurn ? "active" : ""}
          onClick={() => setOtherTurn((value) => !value)}
        >
          ↻
        </button>
      </div>
    </>
  );
}
