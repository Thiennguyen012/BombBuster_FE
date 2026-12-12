"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { positionClaim } from "../../lib/claimPosition";
import type {
  PlayerStationModel,
  StandModel,
  TableTileModel,
  TableViewModel,
} from "../../lib/tableViewModel";
import type {
  BoardMarker,
  BoardProjection,
  EquipmentSlot as Equipment,
  GameProjection,
  MissionSummary,
} from "../../types/game";
import CharacterArt from "./CharacterArt";
import GameSounds from "./GameSounds";
import GameMusic from "./GameMusic";
import AudioSettings from "./AudioSettings";
import SoundboardVolume from "./SoundboardVolume";
import VoiceIndicator from "../VoiceIndicator";
import "./stage.css";

export type StageMode = "dual" | "detector" | "solo";

interface StageProps {
  model: TableViewModel;
  mission?: MissionSummary;
  pendingCut?: GameProjection["pendingCut"];
  pendingActorName?: string;
  pendingTargetName?: string;
  onRevealPending?: () => void;
  /** Máy dò kép: đồng đội phải chọn 1 trong 2 dây trước khi tiết lộ. */
  needsRevealChoice?: boolean;
  revealChoice?: { standIndex: number; slotIndex: number } | null;
  onRevealChoice?: (slot: { standIndex: number; slotIndex: number }) => void;
  overlay?: React.ReactNode;
  musicReady?: boolean;
  lossPhase?: "target" | "all" | "result";
  turnTransition?: GameProjection["turnTransition"];
  mode: StageMode;
  selectedClaim: number | string | null;
  showClaims: boolean;
  canConfirm: boolean;
  busy?: boolean;
  outcome?: "success" | "wrong" | "exploded" | null;
  hasError?: boolean;
  onTile: (slot: TableTileModel) => void;
  onMode: (mode: StageMode) => void;
  onClaim: (value: number | string) => void;
  onConfirm: () => void;
  onReveal: () => void;
  onEquipment?: (id: string) => void;
  onExit?: () => void;
  onLeaveRoom?: () => Promise<boolean>;
  onClearError?: () => void;
  onDismissClaims?: () => void;
}

function Icon({
  name,
}: {
  name: "cut" | "solo" | "red" | "rotate" | "exit" | "flag";
}) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className="stage-icon"
      {...common}
    >
      {name === "cut" && (
        <>
          <circle cx="9" cy="24" r="4" />
          <circle cx="23" cy="24" r="4" />
          <path d="M11.7 20.8 25 5M20.3 20.8 7 5" />
        </>
      )}
      {name === "solo" && (
        <>
          <circle cx="16" cy="16" r="10" />
          <circle cx="16" cy="16" r="3" />
        </>
      )}
      {name === "red" && (
        <>
          <rect x="10" y="4" width="12" height="24" rx="3" />
          <path d="M16 9v14" />
        </>
      )}
      {name === "rotate" && (
        <>
          <rect x="9" y="6" width="14" height="20" rx="3" />
          <path d="M4 13a14 14 0 0 1 4-8M4 5v8h7M28 19a14 14 0 0 1-4 8M28 27v-8h-7" />
        </>
      )}
      {name === "exit" && (
        <>
          <path d="M17 6H7v20h10M14 16h13m-5-5 5 5-5 5" />
        </>
      )}
      {name === "flag" && (
        <>
          <path d="M9 5h14v13l-7 6-7-6z" />
          <path d="M16 25v3m-3-3 3 3 3-3" />
        </>
      )}
    </svg>
  );
}

export function FlagToken({ value }: { value: number | string }) {
  return (
    <span
      className="flag-token"
      data-testid="info-token"
      aria-label={value === "yellow" ? "Thông tin vàng" : `Thông tin ${value}`}
    >
      {value === "yellow" ? <i /> : value}
    </span>
  );
}

function visibleWireKey(slot: TableTileModel): string | null {
  if (!slot.isViewer && !slot.isCut) {
    return typeof slot.infoToken === "number" ? `blue:${slot.infoToken}` : null;
  }
  if (slot.color === "blue" && typeof slot.value === "number")
    return `blue:${slot.value}`;
  if (
    (slot.color === "red" || slot.color === "yellow") &&
    typeof slot.sortKey === "number"
  ) {
    return `${slot.color}:${slot.sortKey.toFixed(1)}`;
  }
  return null;
}

export function WireTile({
  slot,
  onClick,
  onWireHover,
}: {
  slot: TableTileModel;
  onClick: () => void;
  onWireHover?: (key: string | null) => void;
}) {
  if (slot.isCut)
    return (
      <span
        className="wire-empty"
        data-testid={`slot-${slot.playerId}-${slot.standIndex}-${slot.slotIndex}`}
      />
    );
  const showFace = slot.isViewer || slot.isPublicFace;
  const specialValue =
    (slot.color === "red" || slot.color === "yellow") &&
    typeof slot.sortKey === "number"
      ? slot.sortKey.toFixed(1)
      : null;
  const selected =
    slot.isSelectedTarget || slot.isSelectedDetector || slot.isSelectedOwnWire;
  const label = slot.isDetectorChoice
    ? `Chọn dây của bạn, ô ${slot.slotIndex + 1}, để hoàn tất Máy dò kép`
    : slot.isViewer
      ? slot.isInitialInfoOption
        ? `Chọn dây của bạn, ô ${slot.slotIndex + 1}, để đặt Info token`
        : `Dây của bạn, ô ${slot.slotIndex + 1}`
      : `Dây đồng đội, ô ${slot.slotIndex + 1}${slot.isPublicFace ? ", đã lật" : ""}`;
  return (
    <button
      type="button"
      className={`wire-tile ${showFace ? "wire-face" : "wire-back"} ${slot.isPublicFace && !slot.isViewer ? "wire-public-face" : ""} ${slot.isMatchingClaim ? "wire-candidate" : ""} ${slot.isInitialInfoOption ? "wire-setup-option" : ""} ${slot.isDetectorChoice ? "wire-detector-choice" : ""} ${selected ? "wire-selected" : ""} ${slot.isPendingCut ? "wire-pending-cut" : ""}`}
      onClick={onClick}
      onMouseEnter={() => onWireHover?.(visibleWireKey(slot))}
      onMouseLeave={() => onWireHover?.(null)}
      onFocus={() => onWireHover?.(visibleWireKey(slot))}
      onBlur={() => onWireHover?.(null)}
      aria-label={label}
      title={label}
      data-testid={`wire-${slot.playerId}-${slot.standIndex}-${slot.slotIndex}`}
      data-selected-target={slot.isSelectedTarget || undefined}
    >
      {slot.infoToken !== undefined && <FlagToken value={slot.infoToken} />}
      {showFace && (slot.color === "blue" || specialValue !== null) && (
        <>
          <b
            className={`wire-number wire-number-top ${specialValue ? "wire-number-special" : ""}`}
          >
            {specialValue ?? slot.value}
          </b>
          <span className={`wire-line wire-line-${slot.color}`} />
          <b
            className={`wire-number wire-number-bottom ${specialValue ? "wire-number-special" : ""}`}
          >
            {specialValue ?? slot.value}
          </b>
        </>
      )}
      {showFace && slot.color === "yellow" && <span className="wire-yellow" />}
      {showFace && slot.color === "red" && <span className="wire-red" />}
      {!showFace && <span className="wire-back-art" aria-hidden="true" />}
    </button>
  );
}

function PendingWirePreview({
  slot,
  selected,
  onPick,
}: {
  slot: TableTileModel;
  selected?: boolean;
  onPick?: () => void;
}) {
  const value =
    slot.color === "blue"
      ? slot.value
      : typeof slot.sortKey === "number"
        ? slot.sortKey.toFixed(1)
        : undefined;

  const Tag = onPick ? "button" : "span";
  return (
    <Tag
      {...(onPick
        ? {
            type: "button" as const,
            onClick: onPick,
            "aria-pressed": !!selected,
          }
        : {})}
      className={`wire-face pending-dock-wire${onPick ? " pending-dock-pick" : ""}${selected ? " is-picked" : ""}`}
      data-testid="pending-dock-wire"
      aria-label={
        onPick
          ? `Chọn dây này để tiết lộ${value !== undefined ? `: ${value}` : ""}`
          : `Dây của bạn được chọn${value !== undefined ? `: ${value}` : ""}`
      }
    >
      {value !== undefined && (
        <b className="wire-number wire-number-top">{value}</b>
      )}
      {slot.color && <span className={`wire-line wire-line-${slot.color}`} />}
      {value !== undefined && (
        <b className="wire-number wire-number-bottom">{value}</b>
      )}
      {slot.color === "yellow" && <span className="wire-yellow" />}
      {slot.color === "red" && <span className="wire-red" />}
    </Tag>
  );
}

export function StandRail({
  stand,
  onTile,
  onConfirmSetup,
  setupBusy,
  pendingActor,
  pendingClaim,
  hoveredWire,
  onWireHover,
}: {
  stand: StandModel;
  onTile: (slot: TableTileModel) => void;
  onConfirmSetup?: () => void;
  setupBusy?: boolean;
  pendingActor?: PlayerStationModel;
  pendingClaim?: number | string;
  hoveredWire?: string | null;
  onWireHover?: (key: string | null) => void;
}) {
  return (
    <div className="stand-rail" data-testid={`stand-${stand.standIndex}`}>
      <div className="stand-row">
        {stand.slots.map((slot) => (
          <span
            className="slot-cell"
            key={slot.slotIndex}
            data-testid={`cell-${slot.playerId}-${slot.standIndex}-${slot.slotIndex}`}
          >
            <WireTile
              slot={slot}
              onClick={() => onTile(slot)}
              onWireHover={onWireHover}
            />
            {slot.isPendingCut &&
              pendingActor &&
              pendingClaim !== undefined && (
                <span
                  className="pending-wire-label"
                  data-testid="pending-wire-label"
                  aria-label={`${pendingActor.nickname} đoán ${pendingClaim === "yellow" ? "vàng" : pendingClaim}`}
                >
                  <span className="pending-label-avatar">
                    <CharacterArt kind={pendingActor.characterKind} />
                  </span>
                  <strong>
                    {pendingClaim === "yellow" ? (
                      <span className="pending-yellow" />
                    ) : (
                      pendingClaim
                    )}
                  </strong>
                </span>
              )}
            {onConfirmSetup &&
              slot.isViewer &&
              slot.isInitialInfoOption &&
              slot.isSelectedOwnWire && (
                <button
                  type="button"
                  className="setup-slot-control"
                  data-testid="confirm-action"
                  aria-label="Xác nhận đặt Info token"
                  title="Đặt Info token vào dây này"
                  disabled={setupBusy}
                  onClick={onConfirmSetup}
                >
                  <Icon name="flag" />
                </button>
              )}
            {slot.isCut && (
              <span
                className={`cut-position ${hoveredWire !== null && hoveredWire !== undefined && visibleWireKey(slot) === hoveredWire ? "cut-position-matching" : ""}`}
                data-testid={`cut-wire-${slot.playerId}-${slot.standIndex}-${slot.slotIndex}`}
                role="img"
                aria-label={`Dây đã hạ ${slot.color === "blue" ? (slot.value ?? "") : typeof slot.sortKey === "number" ? slot.sortKey.toFixed(1) : ""}`}
                tabIndex={0}
                onMouseEnter={() => onWireHover?.(visibleWireKey(slot))}
                onMouseLeave={() => onWireHover?.(null)}
                onFocus={() => onWireHover?.(visibleWireKey(slot))}
                onBlur={() => onWireHover?.(null)}
              >
                <span className="cut-mini">
                  {(slot.color === "blue" ||
                    (slot.color !== undefined &&
                      typeof slot.sortKey === "number")) && (
                    <>
                      <b
                        className={
                          slot.color !== "blue" ? "cut-mini-special" : ""
                        }
                      >
                        {slot.color === "blue"
                          ? slot.value
                          : slot.sortKey?.toFixed(1)}
                      </b>
                      <i className={`wire-line-${slot.color}`} />
                      <b
                        className={`cut-mini-bottom ${slot.color !== "blue" ? "cut-mini-special" : ""}`}
                      >
                        {slot.color === "blue"
                          ? slot.value
                          : slot.sortKey?.toFixed(1)}
                      </b>
                    </>
                  )}
                  {slot.color === "red" && <span className="mini-red" />}
                  {slot.color === "yellow" && <span className="mini-yellow" />}
                </span>
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Seat({
  station,
  onTile,
  onConfirmSetup,
  setupBusy,
  pendingActor,
  pendingClaim,
  pendingTarget,
  hoveredWire,
  onWireHover,
}: {
  station: PlayerStationModel;
  onTile: (slot: TableTileModel) => void;
  onConfirmSetup?: () => void;
  setupBusy?: boolean;
  pendingActor?: PlayerStationModel;
  pendingClaim?: number | string;
  pendingTarget?: boolean;
  hoveredWire?: string | null;
  onWireHover?: (key: string | null) => void;
}) {
  const [characterOpen, setCharacterOpen] = useState(false);
  return (
    <section
      className={`seat seat-${station.position} ${station.isActiveTurn ? "seat-active" : ""} ${station.stands.length > 1 ? "seat-double" : ""} ${pendingActor?.id === station.id ? "seat-pending-actor" : ""} ${pendingTarget ? "seat-pending-target" : ""}`}
      data-testid={`seat-${station.id}`}
      aria-label={station.nickname}
    >
      <div className={`seat-chip ${characterOpen ? "character-open" : ""}`}>
        <button
          type="button"
          className="seat-identity"
          data-testid={`character-avatar-${station.id}`}
          aria-label={`Nhân vật của ${station.nickname}`}
          aria-expanded={characterOpen}
          onClick={() => setCharacterOpen((open) => !open)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setCharacterOpen(false);
              event.currentTarget.blur();
            }
          }}
        >
          <span
            className={`character-avatar ${station.personalEquipmentUsed ? "character-avatar-used" : ""}`}
          >
            <CharacterArt kind={station.characterKind} />
          </span>
          <span>{station.nickname}</span>
          {station.isCaptain && (
            <span className="captain-star" aria-label="Đội trưởng">
              ★
            </span>
          )}
        </button>
        <VoiceIndicator playerId={station.id} nickname={station.nickname} />
        <CharacterDetails station={station} />
      </div>
      <div className="seat-stands">
        {station.stands.map((stand) => (
          <StandRail
            key={stand.standIndex}
            stand={stand}
            onTile={onTile}
            onConfirmSetup={onConfirmSetup}
            setupBusy={setupBusy}
            pendingActor={pendingActor}
            pendingClaim={pendingClaim}
            hoveredWire={hoveredWire}
            onWireHover={onWireHover}
          />
        ))}
      </div>
    </section>
  );
}

function CharacterDetails({ station }: { station: PlayerStationModel }) {
  return (
    <div
      className="character-popover"
      data-testid={`character-info-${station.id}`}
    >
      <span
        className={`character-popover-art ${station.personalEquipmentUsed ? "character-art-used" : ""}`}
      >
        <CharacterArt kind={station.characterKind} />
      </span>
      <div className="character-copy">
        <strong>Máy dò kép</strong>
        <p>
          Dual Cut: chỉ vào 2 dây của một đồng đội; khớp ít nhất 1 dây là thành
          công.
        </p>
        <span
          className={`character-status ${station.personalEquipmentUsed ? "character-status-used" : ""}`}
        >
          {station.personalEquipmentUsed ? "Đã dùng" : "Sẵn sàng"}
        </span>
      </div>
    </div>
  );
}

function OwnCharacterCard({
  station,
  canUse,
  active,
  busy,
  onUse,
}: {
  station: PlayerStationModel;
  canUse: boolean;
  active: boolean;
  busy: boolean;
  onUse: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className={`own-character ${open ? "character-open" : ""} ${active ? "character-selecting" : ""}`}
      data-testid="own-character"
    >
      <button
        type="button"
        className={`own-character-card ${station.personalEquipmentUsed ? "character-art-used" : ""} ${active ? "character-card-active" : ""}`}
        aria-label={`Nhân vật của bạn, Máy dò kép, ${station.personalEquipmentUsed ? "đã dùng" : active ? "đang chọn" : "sẵn sàng"}`}
        aria-expanded={open}
        title="Máy dò kép"
        data-testid="own-character-card"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
            event.currentTarget.blur();
          }
        }}
      >
        <CharacterArt kind={station.characterKind} />
      </button>
      <button
        type="button"
        className="character-use"
        aria-label={active ? "Hủy chọn Máy dò kép" : "Dùng Máy dò kép"}
        aria-pressed={active}
        title={
          active
            ? "Hủy chọn Máy dò kép"
            : canUse
              ? "Dùng Máy dò kép"
              : "Không thể dùng lúc này"
        }
        data-testid="character-use"
        disabled={busy || (!canUse && !active)}
        onClick={() => {
          onUse();
          setOpen(false);
        }}
      >
        {active ? "HỦY" : "DÙNG"}
      </button>
      {active && (
        <span className="detector-active-indicator" role="status">
          Máy dò kép đang chọn · Chọn 2 dây
        </span>
      )}
    </div>
  );
}

export function Marker({ marker }: { marker: BoardMarker }) {
  return (
    <span
      className={`board-marker ${marker.color === "yellow" ? "marker-yellow" : "marker-red"} ${marker.known ? "" : "marker-unknown"}`}
      data-testid={`marker-${marker.color}-${marker.position}`}
      aria-label={`Marker ${marker.color === "yellow" ? "vàng" : "đỏ"} giữa ${marker.position} và ${marker.position + 1}${marker.known ? "" : ", chưa chắc chắn"}`}
    >
      {!marker.known && "?"}
    </span>
  );
}

export function ValidationToken() {
  return <span className="validation-token" aria-label="Đã xác nhận" />;
}

export function EquipmentSlot({
  equipment,
  onClick,
}: {
  equipment?: Equipment;
  onClick?: (id: string) => void;
}) {
  if (!equipment)
    return (
      <div className="equipment-slot equipment-empty" aria-hidden="true" />
    );
  return (
    <div
      className={`equipment-slot equipment-${equipment.status}`}
      data-testid={`equipment-${equipment.id}`}
    >
      <span className="equipment-check" aria-hidden="true">
        ✓
      </span>
      <button
        type="button"
        className="equipment-card"
        disabled
        aria-label="Thiết bị"
        title="Thiết bị"
        onClick={() => onClick?.(equipment.id)}
      >
        {equipment.unlockValue != null && <b>{equipment.unlockValue}</b>}
        <i />
      </button>
    </div>
  );
}

export function EquipmentRow({
  equipment,
  onEquipment,
}: {
  equipment: Equipment[];
  onEquipment?: (id: string) => void;
}) {
  return (
    <div className="equipment-row">
      {Array.from({ length: 5 }, (_, i) => (
        <EquipmentSlot key={i} equipment={equipment[i]} onClick={onEquipment} />
      ))}
    </div>
  );
}

export function NumberTrack({ board }: { board: BoardProjection }) {
  return (
    <div className="number-track" data-testid="number-track">
      {Array.from({ length: 12 }, (_, i) => (
        <React.Fragment key={i}>
          <span className="number-cell" data-testid={`number-${i + 1}`}>
            {i + 1}
            {board.validation.includes(i + 1) && <ValidationToken />}
          </span>
          {i < 11 && (
            <span className="marker-gap" data-testid={`marker-gap-${i + 1}`}>
              {board.markers
                .filter((marker) => marker.position === i + 1)
                .map((marker, index) => (
                  <Marker key={`${marker.color}-${index}`} marker={marker} />
                ))}
            </span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

export function Dial({
  index,
  skullIndex,
}: {
  index: number;
  skullIndex: number;
}) {
  const count = Math.max(1, skullIndex + 1);
  const circumference = 2 * Math.PI * 48;
  const segmentLength = Math.max(0, circumference / count - 4);
  const segmentCenter = (segment: number) =>
    (segment * 360) / count + (segmentLength / circumference) * 180;
  const angle = segmentCenter(Math.max(0, Math.min(index, skullIndex)));
  const skullAngle = segmentCenter(count - 1);
  return (
    <svg
      className="stage-dial"
      viewBox="0 0 140 140"
      role="img"
      aria-label={`Đồng hồ kích nổ: vị trí ${index} trên ${skullIndex}; ô cuối là đầu lâu`}
      data-testid="dial"
    >
      <circle
        cx="70"
        cy="70"
        r="67"
        fill="#fff"
        stroke="#293a45"
        strokeWidth="5"
      />
      {Array.from({ length: count }, (_, i) => (
        <circle
          key={i}
          cx="70"
          cy="70"
          r="48"
          fill="none"
          stroke={
            i === count - 1
              ? "#222"
              : ["#35b455", "#ffbe24", "#f68b21", "#e53935"][i % 4]
          }
          strokeWidth="24"
          strokeDasharray={`${segmentLength} ${circumference - segmentLength}`}
          transform={`rotate(${(i * 360) / count - 90} 70 70)`}
        />
      ))}
      <g
        className="dial-needle"
        transform={`rotate(${angle} 70 70)`}
        data-testid="dial-needle"
      >
        <path d="M65 70 L70 32 L75 70 Z" fill="#293a45" />
      </g>
      <circle cx="70" cy="70" r="8" fill="#293a45" />
      <g
        transform={`translate(70 70) rotate(${skullAngle}) translate(0 -48) rotate(${-skullAngle})`}
        data-testid="dial-skull"
        aria-hidden="true"
      >
        <path
          d="M-8-1a8 8 0 1 1 16 0c0 2.6-1.2 4.3-3 5.5V8H-5V4.5C-6.8 3.3-8 1.6-8-1Z"
          fill="#fff"
        />
        <circle cx="-3.4" cy="-1" r="1.7" fill="#222" />
        <circle cx="3.4" cy="-1" r="1.7" fill="#222" />
        <path d="M-1 3h2M-2 6v2m4-2v2" stroke="#222" strokeWidth="1.2" />
      </g>
    </svg>
  );
}

export function Board({
  board,
  onEquipment,
  mission,
}: {
  board: BoardProjection;
  onEquipment?: (id: string) => void;
  mission?: MissionSummary;
}) {
  const [missionOpen, setMissionOpen] = useState(false);
  const missionTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!missionOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMissionOpen(false);
        missionTrigger.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [missionOpen]);
  return (
    <section className="center-board" aria-label="Bàn chơi" data-testid="board">
      <EquipmentRow equipment={board.equipment} onEquipment={onEquipment} />
      <NumberTrack board={board} />
      <button
        type="button"
        ref={missionTrigger}
        className="mission-card"
        aria-label="Nhiệm vụ"
        title="Nhiệm vụ"
        data-testid="mission-card"
        onClick={() => setMissionOpen(true)}
      >
        <span />
      </button>
      <div className="token-tray" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <Dial index={board.dial.index} skullIndex={board.dial.skullIndex} />
      {missionOpen && (
        <div
          className="mission-enlarged"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setMissionOpen(false);
              missionTrigger.current?.focus();
            }
          }}
        >
          <section
            className="mission-details"
            role="dialog"
            aria-labelledby="mission-details-title"
          >
            <header>
              <div>
                <small>NHIỆM VỤ</small>
                <h2 id="mission-details-title">
                  {mission?.title ?? "Nội dung nhiệm vụ"}
                </h2>
              </div>
              <button
                type="button"
                className="mission-details-close"
                aria-label="Đóng thẻ nhiệm vụ"
                data-testid="mission-close"
                autoFocus
                onClick={() => {
                  setMissionOpen(false);
                  missionTrigger.current?.focus();
                }}
              >
                ×
              </button>
            </header>
            {mission ? (
              <div className="mission-details-body">
                <div className="mission-details-counts">
                  <span>
                    <i className="mission-wire-blue" /> Xanh{" "}
                    <b>{mission.blueCount}</b>
                  </span>
                  <span>
                    <i className="mission-wire-red" /> Đỏ{" "}
                    <b>{mission.redCount}</b>
                  </span>
                  <span>
                    <i className="mission-wire-yellow" /> Vàng{" "}
                    <b>{mission.yellowCount}</b>
                  </span>
                </div>
                <h3>Luật đặc biệt</h3>
                {mission.specialRules.length > 0 ? (
                  <ul>
                    {mission.specialRules.map((rule, index) => (
                      <li key={`${index}:${rule}`}>{rule}</li>
                    ))}
                  </ul>
                ) : (
                  <p>Không có nội dung luật đặc biệt được cung cấp.</p>
                )}
                <p className="mission-details-equipment">
                  Thiết bị:{" "}
                  {mission.equipmentCount === "players"
                    ? "Bằng số người chơi"
                    : mission.equipmentCount}
                </p>
              </div>
            ) : (
              <div className="mission-details-body">
                <p>Chưa tải được nội dung nhiệm vụ.</p>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

export function ClaimPopover({
  claims,
  selected,
  onClaim,
  onConfirm,
  canConfirm,
  className = "",
  position,
}: {
  claims: Array<number | string>;
  selected: number | string | null;
  onClaim: (value: number | string) => void;
  onConfirm: () => void;
  canConfirm: boolean;
  className?: string;
  position?: { left: number; top: number };
}) {
  return (
    <div
      className={`claim-popover ${className}`}
      data-testid="claim-popover"
      style={
        position ? { ...position, right: "auto", transform: "none" } : undefined
      }
    >
      <div className="claim-grid">
        {[...claims]
          .sort((a, b) => {
            const aValue = a === "yellow" ? Infinity : Number(a);
            const bValue = b === "yellow" ? Infinity : Number(b);
            return aValue - bValue;
          })
          .map((claim) => (
            <button
              type="button"
              key={claim}
              className={`claim-chip ${selected === claim ? "claim-active" : ""}`}
              onClick={() => onClaim(claim)}
              aria-label={claim === "yellow" ? "Vàng" : `Giá trị ${claim}`}
              data-testid={`claim-${claim}`}
            >
              {claim === "yellow" ? <i /> : claim}
            </button>
          ))}
      </div>
      <button
        type="button"
        className="confirm-cut"
        onClick={onConfirm}
        disabled={!canConfirm}
        data-testid="confirm-action"
        aria-label="Cắt"
        title="Cắt"
      >
        CẮT
      </button>
    </div>
  );
}

/** Chiều cao khung thiết kế khi chơi trên điện thoại xoay ngang (màn thường: 900). */
export const PHONE_STAGE_HEIGHT = 650;

export function ActionBar({
  model,
  mode,
  onMode,
  onReveal,
  busy,
}: Pick<StageProps, "model" | "mode" | "onMode" | "onReveal" | "busy">) {
  const legal = model.legalActions;
  if (legal.detectorChoices?.length) {
    return (
      <nav
        className="action-bar detector-choice-bar"
        aria-label="Lựa chọn Máy dò kép"
      >
        <ViewerChip station={model.viewer} />
        <span>Chọn một dây được đánh dấu</span>
      </nav>
    );
  }
  if (model.status === "setup") {
    return (
      <nav
        className="action-bar setup-action-bar"
        aria-label="Đặt Info token ban đầu"
      >
        <ViewerChip station={model.viewer} />
      </nav>
    );
  }
  return (
    <nav className="action-bar" aria-label="Hành động">
      <ViewerChip station={model.viewer} />
      <button
        type="button"
        aria-label="Cắt đôi"
        title="Cắt đôi"
        data-testid="action-dual"
        className={mode === "dual" ? "action-active" : ""}
        onClick={() => onMode("dual")}
        disabled={busy || !legal.dualClaims?.length}
      >
        <Icon name="cut" />
      </button>
      <button
        type="button"
        aria-label="Tự cắt"
        title="Tự cắt"
        data-testid="action-solo"
        className={mode === "solo" ? "action-active" : ""}
        onClick={() => onMode("solo")}
        disabled={busy || !legal.soloClaims?.length}
      >
        <Icon name="solo" />
      </button>
      <button
        type="button"
        aria-label="Lật dây đỏ"
        title="Lật dây đỏ"
        data-testid="action-reveal"
        onClick={onReveal}
        disabled={busy || !legal.revealRed}
      >
        <Icon name="red" />
      </button>
    </nav>
  );
}

function ViewerChip({ station }: { station: PlayerStationModel | null }) {
  return (
    <span
      className="you-chip"
      data-testid="viewer-chip"
      title={station?.nickname}
    >
      <span className="you-turn-dot" aria-hidden="true" />
      {station && (
        <span
          className={`character-avatar ${station.personalEquipmentUsed ? "character-avatar-used" : ""}`}
        >
          <CharacterArt kind={station.characterKind} />
        </span>
      )}
      <span className="you-name">{station?.nickname ?? "Bạn"}</span>
      {station && (
        <VoiceIndicator playerId={station.id} nickname={station.nickname} />
      )}
      {station?.isCaptain && (
        <span className="captain-star" aria-label="Đội trưởng">
          ★
        </span>
      )}
    </span>
  );
}

export function ResultOverlay({
  status,
  onExit,
}: {
  status: "won" | "lost";
  onExit?: () => void;
}) {
  return (
    <div
      className={`result-overlay result-${status}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="result-title"
      aria-describedby="result-description"
      data-testid="result-overlay"
    >
      <div className="result-panel">
        <span className="result-icon" aria-hidden="true">
          {status === "won" ? "✦" : "✹"}
        </span>
        <h1 id="result-title">
          {status === "won" ? "Gỡ bom thành công!" : "Bom đã phát nổ!"}
        </h1>
        <p id="result-description">
          {status === "won"
            ? "Đội của bạn đã hoàn thành nhiệm vụ."
            : "Nhiệm vụ thất bại."}
        </p>
        {onExit && (
          <button type="button" onClick={onExit} autoFocus>
            <Icon name="exit" /> Về phòng chờ
          </button>
        )}
      </div>
    </div>
  );
}

export default function GameStage(props: StageProps) {
  const [hoveredWire, setHoveredWire] = useState<string | null>(null);
  const [showTurnBanner, setShowTurnBanner] = useState(false);
  const announcedTurn = useRef(false);
  const isReadyTurn =
    props.model.status === "playing" &&
    props.model.isViewerTurn &&
    !props.overlay;
  useEffect(() => {
    if (props.model.status !== "playing" || !props.model.isViewerTurn) {
      announcedTurn.current = false;
      const reset = setTimeout(() => setShowTurnBanner(false), 0);
      return () => clearTimeout(reset);
    }
    if (!isReadyTurn) {
      const reset = setTimeout(() => setShowTurnBanner(false), 0);
      return () => clearTimeout(reset);
    }
    if (announcedTurn.current) return;
    const show = setTimeout(() => {
      announcedTurn.current = true;
      setShowTurnBanner(true);
    }, 0);
    const hide = setTimeout(() => setShowTurnBanner(false), 1900);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [isReadyTurn, props.model.status, props.model.isViewerTurn]);
  const [size, setSize] = useState({ width: 1440, height: 900 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [claimPosition, setClaimPosition] = useState<{
    left: number;
    top: number;
  }>();
  const [pendingPaths, setPendingPaths] = useState<string[]>([]);
  const viewerId = props.model.viewer?.id;
  const pendingRole = !props.pendingCut
    ? null
    : props.pendingCut.actorId === viewerId
      ? "actor"
      : props.pendingCut.targets.some((target) => target.playerId === viewerId)
        ? "target"
        : "observer";
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveFailed, setLeaveFailed] = useState(false);
  const { showClaims, onDismissClaims } = props;
  useEffect(() => {
    if (!showClaims || !onDismissClaims) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      if (
        event.target.closest(
          ".claim-popover, .setup-slot-control, .wire-tile, .action-bar, .own-character",
        )
      )
        return;
      onDismissClaims();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismissClaims();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showClaims, onDismissClaims]);
  useEffect(() => {
    if (!confirmLeave || leaving) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirmLeave(false);
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [confirmLeave, leaving]);
  useEffect(() => {
    // Trừ lề an toàn (tai thỏ / camera khi xoay ngang, viewport-fit=cover) mà .stage-viewport
    // đặt làm padding: bàn chơi chỉ nằm trong vùng không bị che.
    const resize = () => {
      const viewport = viewportRef.current;
      const style = viewport ? getComputedStyle(viewport) : null;
      const inset = (value?: string) => parseFloat(value ?? "") || 0;
      setSize({
        width:
          window.innerWidth -
          inset(style?.paddingLeft) -
          inset(style?.paddingRight),
        height:
          window.innerHeight -
          inset(style?.paddingTop) -
          inset(style?.paddingBottom),
      });
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  // Điện thoại xoay ngang: khung thấp hơn (PHONE_STAGE_HEIGHT), rộng theo tỉ lệ màn hình,
  // vừa khít không cuộn; bố cục riêng nằm dưới .game-stage-phone trong stage.css.
  const phone = size.width > size.height && size.height <= 540;
  const mobile = !phone && (size.width < 900 || size.height < 500);
  const stageHeight = phone ? PHONE_STAGE_HEIGHT : 900;
  const scale = phone
    ? size.height / stageHeight
    : mobile
      ? Math.max(0.72, Math.min(size.width / 1440, size.height / 900))
      : Math.min(size.width / 1440, size.height / 900);
  const stageWidth = mobile
    ? 1440
    : phone
      ? size.width / scale
      : Math.max(1440, size.width / scale);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || !props.showClaims || props.mode === "solo") return;
    const wire = stage.querySelector<HTMLElement>(
      '[data-selected-target="true"]',
    );
    const popover = stage.querySelector<HTMLElement>(".claim-popover");
    if (!wire || !popover) return;
    const bounds = stage.getBoundingClientRect();
    const factor = bounds.width / stageWidth;
    if (!factor) return;
    const rect = (element: Element) => {
      const box = element.getBoundingClientRect();
      return {
        left: (box.left - bounds.left) / factor,
        top: (box.top - bounds.top) / factor,
        width: box.width / factor,
        height: box.height / factor,
      };
    };
    const panel = rect(popover);
    if (!panel.width || !panel.height) return;
    // Vật cản: các giá dây, nút cài đặt và cụm nút thoại/chat/âm thanh (nằm ngoài sân
    // khấu, cố định theo màn hình) để bảng chọn số không bị che.
    const comms = Array.from(
      document.querySelectorAll(".comms-shell .comms-button"),
      rect,
    );
    const commsBox = comms.length
      ? (() => {
          const left = Math.min(...comms.map((r) => r.left));
          const top = Math.min(...comms.map((r) => r.top));
          const right = Math.max(...comms.map((r) => r.left + r.width));
          const bottom = Math.max(...comms.map((r) => r.top + r.height));
          return { left, top, width: right - left, height: bottom - top };
        })()
      : null;
    const position = positionClaim(
      rect(wire),
      panel,
      [
        ...Array.from(
          stage.querySelectorAll(".stand-rail, .audio-settings"),
          rect,
        ),
        ...(commsBox ? [commsBox] : []),
      ],
      { width: stageWidth, height: stageHeight },
    );
    setClaimPosition((previous) =>
      previous?.left === position.left && previous.top === position.top
        ? previous
        : position,
    );
  }, [
    props.showClaims,
    props.mode,
    props.model,
    size,
    scale,
    stageWidth,
    stageHeight,
  ]);
  useEffect(() => {
    if (pendingRole !== "observer" || !stageRef.current) return;
    const frame = requestAnimationFrame(() => {
      const stage = stageRef.current;
      const origin = stage?.querySelector<HTMLElement>(
        ".seat-pending-actor .character-avatar",
      );
      if (!stage || !origin) return;
      const stageRect = stage.getBoundingClientRect();
      const factor = stageRect.width / stageWidth;
      if (!factor) return;
      const start = origin.getBoundingClientRect();
      const x1 = (start.left + start.width / 2 - stageRect.left) / factor;
      const y1 = (start.top + start.height / 2 - stageRect.top) / factor;
      const paths = Array.from(
        stage.querySelectorAll<HTMLElement>(".wire-pending-cut"),
        (wire) => {
          const rect = wire.getBoundingClientRect();
          const x2 = (rect.left + rect.width / 2 - stageRect.left) / factor;
          const y2 = (rect.top + rect.height / 2 - stageRect.top) / factor;
          const bend = Math.max(12, Math.min(y1, y2) - 70);
          return `M ${x1} ${y1} C ${x1} ${bend}, ${x2} ${bend}, ${x2} ${y2}`;
        },
      );
      setPendingPaths(paths);
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingRole, props.pendingCut, props.model, size, scale, stageWidth]);
  useEffect(() => {
    if (!mobile || !viewportRef.current) return;
    const viewport = viewportRef.current;
    viewport.scrollLeft = Math.max(
      0,
      (1440 * scale - viewport.clientWidth) / 2,
    );
  }, [mobile, scale]);
  useEffect(() => {
    if (
      !mobile ||
      !viewportRef.current ||
      (!confirmLeave &&
        props.model.status !== "won" &&
        props.model.status !== "lost" &&
        !props.overlay)
    )
      return;
    const viewport = viewportRef.current;
    viewport.scrollLeft = Math.max(
      0,
      (1440 * scale - viewport.clientWidth) / 2,
    );
    viewport.scrollTop = Math.max(0, (900 * scale - viewport.clientHeight) / 2);
  }, [mobile, scale, confirmLeave, props.model.status, props.overlay]);
  const claims =
    props.mode === "solo"
      ? (props.model.legalActions.soloClaims ?? [])
      : (props.model.legalActions.dualClaims ?? []);
  const selectedSeat = props.model.teammates.find((seat) =>
    seat.stands.some((stand) =>
      stand.slots.some((slot) => slot.isSelectedTarget),
    ),
  );
  const stations = [props.model.viewer, ...props.model.teammates];
  const pendingActor =
    stations.find((station) => station?.id === props.pendingCut?.actorId) ??
    undefined;
  const pendingTarget =
    stations.find(
      (station) => station?.id === props.pendingCut?.targets[0]?.playerId,
    ) ?? undefined;
  const pendingOwnWires =
    pendingRole === "target"
      ? (props.model.viewer?.stands
          .flatMap((stand) => stand.slots)
          .filter((slot) => slot.isPendingCut) ?? [])
      : [];
  return (
    <div
      ref={viewportRef}
      className={`stage-viewport ${mobile ? "stage-viewport-mobile" : ""}`}
      data-testid="stage-viewport"
    >
      {mobile && (
        <div className="stage-mobile-hint" aria-hidden="true">
          Vuốt để xem toàn bàn
        </div>
      )}
      <div
        className={mobile ? "stage-mobile-canvas" : "stage-desktop-canvas"}
        style={
          mobile ? { width: 1440 * scale, height: 900 * scale } : undefined
        }
      >
        <div
          ref={stageRef}
          className={`game-stage ${mobile ? "game-stage-mobile" : ""} ${phone ? "game-stage-phone" : ""} ${isReadyTurn ? "game-stage-your-turn" : ""}`}
          data-testid="game-stage"
          style={
            {
              width: stageWidth,
              height: stageHeight,
              // Cho CSS đổi px màn hình (nút thoại cố định) sang đơn vị sân khấu.
              "--stage-scale": scale,
              transform: mobile
                ? `scale(${scale})`
                : `translate(-50%, -50%) scale(${scale})`,
            } as React.CSSProperties
          }
        >
          <div
            inert={confirmLeave}
            aria-hidden={confirmLeave ? true : undefined}
          >
            <AudioSettings>
              <GameSounds
                outcome={props.model.status === "lost" ? null : props.outcome}
                status={
                  props.turnTransition ||
                  (props.model.status === "lost" &&
                    (props.lossPhase ?? "result") !== "result")
                    ? "playing"
                    : props.model.status
                }
                isViewerTurn={
                  props.model.status === "playing" && props.model.isViewerTurn
                }
                turnReady={!props.overlay}
                cutFeedback={props.turnTransition}
              />
              <GameMusic
                active={
                  (props.musicReady ?? true) &&
                  (props.model.status === "setup" ||
                    props.model.status === "playing")
                }
              />
              <SoundboardVolume />
              {props.onLeaveRoom &&
                props.model.status !== "won" &&
                props.model.status !== "lost" && (
                  <button
                    type="button"
                    className="settings-leave"
                    onClick={() => {
                      setLeaveFailed(false);
                      setConfirmLeave(true);
                    }}
                  >
                    <Icon name="exit" /> Rời phòng
                  </button>
                )}
            </AudioSettings>
            <div
              inert={
                !!props.overlay ||
                props.model.status === "won" ||
                props.model.status === "lost"
              }
              aria-hidden={
                props.overlay ||
                props.model.status === "won" ||
                props.model.status === "lost"
                  ? true
                  : undefined
              }
            >
              <div
                className="turn-indicator"
                data-testid="turn-indicator"
                aria-live="polite"
                title={
                  props.model.status === "setup"
                    ? "Đặt Info token"
                    : `Lượt của ${props.model.isViewerTurn ? "bạn" : props.model.activePlayerNickname}`
                }
              >
                {props.turnTransition ? (
                  <strong>Chờ chuyển lượt</strong>
                ) : props.model.status === "setup" ? (
                  <strong>
                    {props.model.legalActions.placeInitialInfo?.length
                      ? "Đặt Info token"
                      : "Chờ đồng đội"}
                  </strong>
                ) : (
                  <>
                    <span>Lượt của</span>{" "}
                    <strong>
                      {props.model.isViewerTurn
                        ? "bạn"
                        : props.model.activePlayerNickname}
                    </strong>
                  </>
                )}
              </div>
              {props.model.teammates.map((station) => (
                <Seat
                  key={station.id}
                  station={station}
                  onTile={props.onTile}
                  pendingActor={pendingActor}
                  pendingClaim={props.pendingCut?.claim}
                  pendingTarget={pendingTarget?.id === station.id}
                  hoveredWire={hoveredWire}
                  onWireHover={setHoveredWire}
                />
              ))}
              <Board
                board={props.model.board}
                onEquipment={props.onEquipment}
                mission={props.mission}
              />
              {props.model.viewer && (
                <Seat
                  station={props.model.viewer}
                  onTile={props.onTile}
                  pendingActor={pendingActor}
                  pendingClaim={props.pendingCut?.claim}
                  pendingTarget={pendingTarget?.id === props.model.viewer.id}
                  hoveredWire={hoveredWire}
                  onWireHover={setHoveredWire}
                  onConfirmSetup={
                    props.model.status === "setup" ? props.onConfirm : undefined
                  }
                  setupBusy={props.busy || !props.canConfirm}
                />
              )}
              {props.model.viewer && (
                <OwnCharacterCard
                  station={props.model.viewer}
                  canUse={
                    !!props.model.legalActions.doubleDetector &&
                    !props.model.viewer.personalEquipmentUsed &&
                    !props.busy
                  }
                  active={props.mode === "detector"}
                  busy={!!props.busy}
                  onUse={() =>
                    props.onMode(
                      props.mode === "detector" ? "dual" : "detector",
                    )
                  }
                />
              )}
              {(!props.pendingCut || pendingRole === "observer") && (
                <div
                  className={
                    pendingRole === "observer"
                      ? "pending-observer-actions"
                      : undefined
                  }
                >
                  <ActionBar
                    model={props.model}
                    mode={props.mode}
                    onMode={props.onMode}
                    onReveal={props.onReveal}
                    busy={props.busy || pendingRole === "observer"}
                  />
                </div>
              )}
              {pendingRole === "observer" && (
                <svg
                  className="pending-path-overlay"
                  viewBox={`0 0 ${stageWidth} ${stageHeight}`}
                  aria-hidden="true"
                  data-testid="pending-observer-path"
                >
                  <defs>
                    <marker
                      id="pending-arrow"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5"
                      markerHeight="5"
                      orient="auto-start-reverse"
                    >
                      <path
                        d="M 0 0 L 10 5 L 0 10"
                        fill="none"
                        stroke="#ffb020"
                        strokeWidth="2"
                      />
                    </marker>
                  </defs>
                  {pendingPaths.map((path, index) => (
                    <path
                      key={index}
                      d={path}
                      markerEnd="url(#pending-arrow)"
                    />
                  ))}
                </svg>
              )}
              {props.pendingCut && pendingRole !== "observer" && (
                <div
                  className={`pending-cut-notice pending-cut-${pendingRole}`}
                  role="status"
                  data-testid="pending-cut-notice"
                  aria-label={`${props.pendingActorName ?? "Người chơi"} chọn dây của ${props.pendingTargetName ?? "đồng đội"}`}
                >
                  {pendingRole === "target" && pendingActor && (
                    <span
                      className="pending-dock-avatar"
                      title={props.pendingActorName ?? pendingActor.nickname}
                    >
                      <CharacterArt kind={pendingActor.characterKind} />
                    </span>
                  )}
                  {pendingRole === "target" && (
                    <span className="pending-dock-arrow" aria-hidden="true">
                      →
                    </span>
                  )}
                  {pendingRole === "actor" && (
                    <span
                      className="pending-dock-claim"
                      aria-label={`Đoán ${props.pendingCut.claim === "yellow" ? "vàng" : props.pendingCut.claim}`}
                    >
                      {props.pendingCut.claim === "yellow" ? (
                        <span className="pending-yellow" />
                      ) : (
                        props.pendingCut.claim
                      )}
                    </span>
                  )}
                  {pendingRole === "target" && (
                    <span className="pending-dock-wires">
                      {pendingOwnWires.map((slot) => (
                        <PendingWirePreview
                          key={`${slot.standIndex}:${slot.slotIndex}`}
                          slot={slot}
                          selected={
                            props.revealChoice?.standIndex ===
                              slot.standIndex &&
                            props.revealChoice?.slotIndex === slot.slotIndex
                          }
                          onPick={
                            props.needsRevealChoice
                              ? () => props.onRevealChoice?.(slot)
                              : undefined
                          }
                        />
                      ))}
                    </span>
                  )}
                  {pendingRole === "actor" && (
                    <>
                      <span className="pending-dock-arrow" aria-hidden="true">
                        →
                      </span>
                      {pendingTarget && (
                        <span
                          className="pending-dock-avatar pending-dock-target"
                          title={
                            props.pendingTargetName ?? pendingTarget.nickname
                          }
                        >
                          <CharacterArt kind={pendingTarget.characterKind} />
                        </span>
                      )}
                    </>
                  )}
                  {props.needsRevealChoice && (
                    <span
                      className="pending-choice-hint"
                      data-testid="pending-choice-hint"
                    >
                      {props.revealChoice
                        ? "Nhấn tiết lộ"
                        : "Chọn 1 dây để tiết lộ"}
                    </span>
                  )}
                  {props.model.legalActions.revealPendingCut ? (
                    <button
                      type="button"
                      className="pending-reveal-button"
                      aria-label="Tiết lộ kết quả"
                      title="Tiết lộ kết quả"
                      disabled={
                        props.busy ||
                        (props.needsRevealChoice && !props.revealChoice)
                      }
                      onClick={props.onRevealPending}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    </button>
                  ) : (
                    <small>Chờ tiết lộ kết quả</small>
                  )}
                </div>
              )}
              {props.showClaims && props.model.status !== "setup" && (
                <ClaimPopover
                  claims={claims}
                  selected={props.selectedClaim}
                  onClaim={props.onClaim}
                  onConfirm={props.onConfirm}
                  canConfirm={props.canConfirm}
                  position={props.mode === "solo" ? undefined : claimPosition}
                  className={
                    props.mode === "solo"
                      ? "claim-solo"
                      : `claim-${selectedSeat?.position ?? "top"}`
                  }
                />
              )}
              {props.outcome && props.model.status !== "lost" && (
                <div
                  className={`stage-flash flash-${props.outcome}`}
                  aria-hidden="true"
                />
              )}
              {props.hasError && (
                <button
                  type="button"
                  className="stage-error"
                  aria-label="Không thể thực hiện, đóng thông báo"
                  title="Không thể thực hiện"
                  data-testid="action-error"
                  onClick={props.onClearError}
                >
                  !
                </button>
              )}
            </div>
            {((props.model.status === "won" && !props.turnTransition) ||
              (props.model.status === "lost" &&
                (props.lossPhase ?? "result") === "result")) && (
              <ResultOverlay
                status={props.model.status}
                onExit={props.onExit}
              />
            )}
            {props.overlay}
            {isReadyTurn && showTurnBanner && (
              <div
                className="turn-banner-overlay"
                role="status"
                data-testid="turn-banner"
              >
                <div className="turn-banner">
                  {props.model.viewer && (
                    <span className="turn-banner-avatar">
                      <CharacterArt kind={props.model.viewer.characterKind} />
                    </span>
                  )}
                  <strong>LƯỢT CỦA BẠN</strong>
                </div>
              </div>
            )}
          </div>
          {confirmLeave && (
            <div
              className="leave-overlay"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="leave-title"
              aria-describedby="leave-description"
            >
              <div className="leave-panel">
                <span className="leave-icon">
                  <Icon name="exit" />
                </span>
                <h2 id="leave-title">Rời phòng chơi?</h2>
                <p id="leave-description">
                  Nếu bạn rời phòng, ván đấu sẽ bị hủy và các người chơi còn lại
                  sẽ trở về phòng chờ.
                </p>
                {leaveFailed && (
                  <p className="leave-error" role="alert">
                    Không thể rời phòng. Vui lòng thử lại.
                  </p>
                )}
                <div className="leave-actions">
                  <button
                    type="button"
                    className="leave-cancel"
                    disabled={leaving}
                    autoFocus
                    onClick={() => setConfirmLeave(false)}
                  >
                    Ở lại
                  </button>
                  <button
                    type="button"
                    className="leave-confirm"
                    disabled={leaving}
                    onClick={async () => {
                      if (!props.onLeaveRoom || leaving) return;
                      setLeaving(true);
                      setLeaveFailed(false);
                      try {
                        if (!(await props.onLeaveRoom())) setLeaveFailed(true);
                      } catch {
                        setLeaveFailed(true);
                      } finally {
                        setLeaving(false);
                      }
                    }}
                  >
                    {leaving ? "Đang rời..." : "Rời phòng"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
