"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useGameStore } from "../store/gameStore";
import type { MissionSummary, RoomPlayer } from "../types/game";
import { getGame } from "../lib/games/registry";
import { inviteLink } from "../lib/games/catalog";
import VoiceIndicator, { VoiceAvatar } from "./VoiceIndicator";
import { AlertBanner } from "./ui/GameDialogs";
import RoomSettingsPanel, { LockIcon } from "./RoomSettingsPanel";
import EditableNickname from "./EditableNickname";
import AvatarPicker, { AvatarFace } from "./AvatarPicker";
import { AVATARS } from "../lib/avatars";
import "./waiting-room.css";

const FALLBACK_MISSIONS: MissionSummary[] = [
  {
    id: "mission-1",
    shortLabel: "1",
    title: "Lesson 1: How to cut a wire?",
    tier: "novice",
    implemented: true,
    blueCount: 32,
    redCount: 0,
    yellowCount: 0,
    equipmentCount: 0,
    specialRules: [],
    minPlayers: 2,
    maxPlayers: 5,
  },
  ...Array.from({ length: 7 }, (_, i) => ({
    id: `mission-${i + 2}`,
    shortLabel: String(i + 2),
    title: `Mission ${i + 2}`,
    tier: "standard",
    implemented: false,
    blueCount: 48,
    redCount: 0,
    yellowCount: 0,
    equipmentCount: 0,
    specialRules: [],
    minPlayers: 2,
    maxPlayers: 5,
  })),
  {
    id: "sandbox",
    shortLabel: "S",
    title: "Sandbox",
    tier: "sandbox",
    implemented: true,
    blueCount: 48,
    redCount: 1,
    yellowCount: 2,
    equipmentCount: "players",
    specialRules: [],
    minPlayers: 2,
    maxPlayers: 5,
  },
];

const AVATAR_COLORS = [
  "bg-amber-400 text-slate-950",
  "bg-orange-400 text-slate-950",
  "bg-emerald-500 text-slate-950",
  "bg-sky-400 text-slate-950",
  "bg-violet-400 text-slate-950",
];

function tierLabel(tier: string): string {
  switch (tier) {
    case "sandbox":
      return "Thử nghiệm";
    case "novice":
      return "Tập sự";
    default:
      return "Tiêu chuẩn";
  }
}

function missionRuleLines(mission: MissionSummary): string[] {
  if (mission.specialRules.length > 0) {
    return mission.specialRules;
  }
  if (mission.tier === "sandbox") {
    return [
      "Dùng để thử nghiệm luật cơ bản.",
      "Không có luật đặc biệt.",
      "Số thẻ thiết bị bằng số người chơi.",
    ];
  }
  if (!mission.implemented) {
    return ["Nhiệm vụ này đang được hoàn thiện dữ liệu."];
  }
  return [
    "Không có luật đặc biệt.",
    mission.equipmentCount === "players"
      ? "Số thẻ thiết bị bằng số người chơi."
      : mission.equipmentCount === 0
        ? "Không sử dụng thẻ thiết bị."
        : `Sử dụng ${mission.equipmentCount} thẻ thiết bị.`,
  ];
}

function WireMiniIcon({ kind }: { kind: "blue" | "red" | "yellow" | "equip" }) {
  if (kind === "equip") {
    return (
      <div
        className="w-8 h-10 rounded-md bg-orange-400 border-2 border-slate-800 shadow-sm"
        aria-hidden="true"
      />
    );
  }
  return (
    <div
      className="w-6 h-10 rounded-md bg-slate-800 border-2 border-slate-700 flex items-center justify-center shadow-sm"
      aria-hidden="true"
    >
      {kind === "blue" && <span className="w-1 h-4 rounded-full bg-sky-400" />}
      {kind === "red" && (
        <span className="w-3.5 h-3.5 rounded-full bg-red-500" />
      )}
      {kind === "yellow" && (
        <span className="w-3.5 h-3.5 rounded-xs bg-amber-400" />
      )}
    </div>
  );
}

export default function WaitingRoom() {
  const {
    roomCode,
    room,
    missions,
    isHost,
    selectedMission,
    fetchMissions,
    selectRoomMission,
    toggleReady,
    startGame,
    kickPlayer,
    transferHost,
    renameSelf,
    setAvatar,
    leaveRoom,
    disbandRoom,
    isLoading,
    error,
    clearError,
    playerId,
    gameType,
  } = useGameStore();
  const gameModule = getGame(gameType);
  const GamePanel = gameModule.RoomPanel;
  const roomMax =
    gameModule.roomMaxPlayers?.(
      (room?.options ?? {}) as Record<string, unknown>,
    ) ?? gameModule.maxPlayers;

  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  /** Link mời đang hiện trong hộp chia sẻ (máy tính); null là hộp đang đóng. */
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  /** Tab của cột cài đặt: luật của game hoặc cài đặt phòng (khóa mật khẩu). */
  const [settingsTab, setSettingsTab] = useState<"game" | "room">("game");
  const roomLocked = room?.locked ?? false;
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [showDisbandConfirm, setShowDisbandConfirm] = useState(false);
  const [openMenuPlayerId, setOpenMenuPlayerId] = useState<string | null>(null);
  const [pendingPlayerAction, setPendingPlayerAction] = useState<{
    type: "kick" | "transfer";
    player: RoomPlayer;
  } | null>(null);

  useEffect(() => {
    if (!openMenuPlayerId) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-player-menu]")
      ) {
        return;
      }
      setOpenMenuPlayerId(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenuPlayerId(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuPlayerId]);

  useEffect(() => {
    if (missions.length === 0) {
      void fetchMissions();
    }
  }, [missions.length, fetchMissions]);

  const players = room?.players ?? [];
  const playerCount = players.length;
  const readyCount = players.filter((p) => p.ready).length;
  const me = players.find((p) => p.id === playerId);
  const myReady = !!me?.ready;
  const gameInProgress = !!room?.gameId;
  const allReady = playerCount >= 2 && readyCount === playerCount;

  const missionList = missions.length > 0 ? missions : FALLBACK_MISSIONS;
  const activeMissionId = room?.selectedMission ?? selectedMission;
  const activeMission = useMemo(
    () =>
      missionList.find((m) => m.id === activeMissionId) ??
      missionList[missionList.length - 1],
    [missionList, activeMissionId],
  );

  const equipmentDisplayCount =
    activeMission.equipmentCount === "players"
      ? Math.max(playerCount, 2)
      : Number(activeMission.equipmentCount) || 0;

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable
    }
  };

  // Chia sẻ link mời: điện thoại mở bảng chia sẻ của máy (Zalo, Messenger…),
  // máy tính mở hộp hiện link kèm nút sao chép.
  const handleShareLink = async () => {
    if (!roomCode) return;
    const url = inviteLink(gameType, roomCode, window.location.origin);
    const touch = window.matchMedia?.("(pointer: coarse)").matches;
    if (touch && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Vào phòng ${gameModule.title}`,
          text: `Vào phòng ${gameModule.title} của mình, mã ${roomCode}:`,
          url,
        });
        return;
      } catch (err) {
        // Người dùng đóng bảng chia sẻ thì thôi; lỗi khác thì mở hộp link.
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    setLinkCopied(false);
    setShareUrl(url);
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable: người dùng vẫn chọn link trong ô để tự sao chép.
    }
  };

  // Esc đóng hộp chia sẻ.
  useEffect(() => {
    if (!shareUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShareUrl(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shareUrl]);

  const handleDisbandConfirm = async () => {
    setShowDisbandConfirm(false);
    clearError();
    try {
      await disbandRoom();
    } catch {
      // Handled in store
    }
  };

  const handlePlayerActionConfirm = async () => {
    if (!pendingPlayerAction) return;
    const { type, player } = pendingPlayerAction;
    setPendingPlayerAction(null);
    clearError();
    if (type === "kick") {
      await kickPlayer(player.id);
    } else {
      await transferHost(player.id);
    }
  };

  const emptySlots = Math.max(0, 5 - playerCount);
  const formattedCode = (roomCode ?? "------").split("").join(" ");

  return (
    <div className="wr-root flex flex-col justify-between min-h-[88vh] w-full max-w-5xl mx-auto px-4 py-4 sm:py-6 gap-5">
      {/* Top Bar: Room Code + Copy */}
      <div className="wr-topbar flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div
            className="wr-code px-4 py-2 rounded-xl bg-[#0b1520] border border-slate-800/90 shadow-inner"
            aria-label={`Mã phòng ${roomCode ?? ""}`}
          >
            <span
              className="text-xl sm:text-2xl font-black tracking-[0.2em] font-mono text-amber-400"
              data-testid="room-code"
            >
              {formattedCode}
            </span>
            {roomLocked && (
              <span
                className="wr-code-lock ml-2 inline-flex text-amber-300 align-middle"
                title="Phòng đã khóa bằng mật khẩu"
                data-testid="room-locked-badge"
              >
                <LockIcon />
                <span className="sr-only">Phòng đã khóa</span>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleCopyCode}
            title="Sao chép mã phòng"
            aria-label="Sao chép mã phòng"
            className={`wr-copy min-w-[44px] min-h-[44px] px-3 rounded-xl border transition-all flex items-center justify-center cursor-pointer ${
              copied
                ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                : "bg-[#142231] border-slate-700/80 text-slate-300 hover:text-white hover:bg-[#1b2d40]"
            }`}
          >
            {copied ? (
              <span className="text-sm font-bold">✓</span>
            ) : (
              <svg
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleShareLink()}
            title="Chia sẻ link mời vào phòng"
            aria-label="Chia sẻ link mời vào phòng"
            data-testid="share-room-link"
            className="wr-copy min-w-[44px] min-h-[44px] px-3 rounded-xl border transition-all flex items-center justify-center cursor-pointer bg-[#142231] border-slate-700/80 text-slate-300 hover:text-white hover:bg-[#1b2d40]"
          >
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
              <polyline points="16 6 12 2 8 6" />
              <line x1="12" y1="2" x2="12" y2="15" />
            </svg>
          </button>
        </div>

        <span className="wr-hint text-xs text-slate-400 hidden sm:inline">
          Gửi link hoặc mã phòng để mời đồng đội ({gameModule.minPlayers}–
          {roomMax} người)
        </span>
      </div>

      {/* Error Banner */}
      {error && (
        <AlertBanner message={error} onClose={clearError} className="w-full" />
      )}

      {/* Main Two-Column Area */}
      <div className="wr-grid grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1 items-stretch">
        {/* Left Panel: Players List */}
        <section className="wr-panel bg-[#0d1926] border border-slate-800/90 rounded-2xl p-5 flex flex-col justify-between shadow-2xl">
          <div>
            <div className="wr-panel-head flex items-center justify-between mb-4">
              <h2 className="text-base font-extrabold text-white tracking-tight">
                Người chơi{" "}
                <span className="text-amber-400" data-testid="player-count">
                  {playerCount}/{roomMax}
                </span>
              </h2>
            </div>

            <div className="wr-players space-y-2.5">
              {players.map((p, idx) => {
                const isMe = p.id === playerId;
                const isRoomHost = p.id === room?.hostId;
                const avatarClass = AVATAR_COLORS[idx % AVATAR_COLORS.length];
                const face = (
                  <VoiceAvatar
                    playerId={p.id}
                    className={`wr-avatar w-10 h-10 rounded-full flex items-center justify-center font-extrabold text-base shrink-0 overflow-hidden ${avatarClass}`}
                  >
                    <AvatarFace avatar={p.avatar} nickname={p.nickname} />
                  </VoiceAvatar>
                );

                return (
                  <div
                    key={p.id}
                    className={`wr-player flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border transition-all ${
                      isMe
                        ? "bg-[#152536] border-amber-400/90 shadow-[0_0_0_1px_rgba(251,191,36,0.25)]"
                        : "bg-[#142231] border-slate-800/80"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {isMe && AVATARS.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setAvatarPickerOpen(true)}
                          title="Đổi avatar"
                          aria-label="Đổi avatar"
                          data-testid="avatar-trigger"
                          className="wr-avatar-btn relative shrink-0 rounded-full cursor-pointer"
                        >
                          {face}
                          <span
                            className="wr-avatar-edit absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#152536] bg-amber-400 text-slate-950"
                            aria-hidden="true"
                          >
                            <svg
                              className="h-2 w-2"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="3"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                            </svg>
                          </span>
                        </button>
                      ) : (
                        face
                      )}
                      <div className="min-w-0">
                        {isMe ? (
                          <EditableNickname
                            nickname={p.nickname}
                            disabled={gameInProgress}
                            onRename={renameSelf}
                          />
                        ) : (
                          <div className="font-bold text-white truncate">
                            {p.nickname}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 text-xs mt-0.5">
                          {isRoomHost ? (
                            <span className="text-amber-400 font-semibold flex items-center gap-1">
                              <span aria-hidden="true">♛</span> Chủ phòng
                            </span>
                          ) : (
                            <span className="text-slate-400">Người chơi</span>
                          )}
                          {isMe && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-slate-950">
                              Bạn
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <VoiceIndicator playerId={p.id} nickname={p.nickname} />
                      <span
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center ${
                          p.ready ? "text-emerald-400" : "text-slate-600"
                        }`}
                        role="img"
                        aria-label={`${p.nickname}: ${p.ready ? "Sẵn sàng" : "Chưa sẵn sàng"}`}
                        title={p.ready ? "Sẵn sàng" : "Chưa sẵn sàng"}
                        data-testid={`player-ready-${p.id}`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          className="h-7 w-7"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <circle cx="12" cy="12" r="9" />
                          <path d="m8 12 2.7 2.7L16.5 9" />
                        </svg>
                      </span>
                      {isHost && !isMe && !gameInProgress && (
                        <div className="relative" data-player-menu>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuPlayerId((prev) =>
                                prev === p.id ? null : p.id,
                              )
                            }
                            aria-haspopup="menu"
                            aria-expanded={openMenuPlayerId === p.id}
                            aria-label={`Tùy chọn cho ${p.nickname}`}
                            title={`Tùy chọn cho ${p.nickname}`}
                            className="w-8 h-8 rounded-lg border border-slate-700/80 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <svg
                              className="w-4 h-4"
                              viewBox="0 0 24 24"
                              fill="currentColor"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="5" r="2" />
                              <circle cx="12" cy="12" r="2" />
                              <circle cx="12" cy="19" r="2" />
                            </svg>
                          </button>

                          {openMenuPlayerId === p.id && (
                            <div
                              role="menu"
                              aria-label={`Hành động với ${p.nickname}`}
                              className="absolute right-0 mt-1.5 w-48 rounded-xl bg-[#0d1824] border border-slate-700/90 shadow-2xl py-1.5 z-30"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuPlayerId(null);
                                  setPendingPlayerAction({
                                    type: "transfer",
                                    player: p,
                                  });
                                }}
                                className="w-full px-3.5 py-2 text-left text-sm font-semibold text-amber-300 hover:bg-slate-800/90 flex items-center gap-2 transition-colors cursor-pointer"
                              >
                                <span aria-hidden="true">♛</span> Trao quyền
                                host
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuPlayerId(null);
                                  setPendingPlayerAction({
                                    type: "kick",
                                    player: p,
                                  });
                                }}
                                className="w-full px-3.5 py-2 text-left text-sm font-semibold text-red-400 hover:bg-red-950/60 flex items-center gap-2 transition-colors cursor-pointer"
                              >
                                <span aria-hidden="true">✕</span> Kick khỏi
                                phòng
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {Array.from({ length: emptySlots }).map((_, idx) => (
                <div
                  key={`empty-${idx}`}
                  className="wr-empty flex items-center gap-3 px-3.5 py-3.5 rounded-xl border border-dashed border-slate-700/80 bg-[#0b1520]/60 text-slate-500"
                >
                  <span
                    className="w-9 h-9 rounded-full bg-slate-800/80 flex items-center justify-center text-slate-500 font-bold"
                    aria-hidden="true"
                  >
                    +
                  </span>
                  <span className="text-sm italic">Đang chờ người chơi...</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Cột phải: tab Cài đặt game (nhiệm vụ Bomb Busters / luật của game khác) và tab Cài đặt phòng */}
        <div className="wr-side flex flex-col min-h-0">
          <div
            className="wr-tabs flex gap-1 rounded-t-2xl bg-[#0d1926] border border-slate-800/90 border-b-slate-700/70 p-1.5 shadow-2xl"
            role="tablist"
            aria-label="Cài đặt"
          >
            {(
              [
                ["game", "Cài đặt game"],
                ["room", "Cài đặt phòng"],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                id={`wr-tab-${tab}`}
                aria-selected={settingsTab === tab}
                aria-controls={`wr-tabpanel-${tab}`}
                data-testid={`settings-tab-${tab}`}
                onClick={() => setSettingsTab(tab)}
                className={`wr-tab flex-1 inline-flex items-center justify-center gap-1.5 min-h-[36px] rounded-lg px-3 text-sm font-extrabold transition-colors cursor-pointer ${
                  settingsTab === tab
                    ? "bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20"
                    : "text-slate-300 hover:text-white hover:bg-[#162433]"
                }`}
              >
                {label}
                {tab === "room" && roomLocked && (
                  <LockIcon className="w-3.5 h-3.5" />
                )}
              </button>
            ))}
          </div>
          {/* Hai tab chồng lên nhau trong cùng một ô lưới (chỉ ẩn tab không chọn) nên khung
              luôn cao bằng tab dài hơn: chuyển tab không làm panel co giãn. */}
          <div className="wr-tabpanels grid flex-1 min-h-0">
            <div
              id="wr-tabpanel-room"
              role="tabpanel"
              aria-labelledby="wr-tab-room"
              aria-hidden={settingsTab !== "room"}
              inert={settingsTab !== "room"}
              data-testid="settings-pane-room"
              className={`wr-tabpane ${settingsTab === "room" ? "" : "invisible"}`}
            >
              <RoomSettingsPanel />
            </div>
            <div
              id="wr-tabpanel-game"
              role="tabpanel"
              aria-labelledby="wr-tab-game"
              aria-hidden={settingsTab !== "game"}
              inert={settingsTab !== "game"}
              data-testid="settings-pane-game"
              className={`wr-tabpane ${settingsTab === "game" ? "" : "invisible"}`}
            >
              {GamePanel ? (
                <GamePanel />
              ) : (
                <section className="wr-panel wr-mission bg-[#0d1926] border border-slate-800/90 rounded-2xl p-5 flex flex-col shadow-2xl">
                  <div className="wr-panel-head flex items-center justify-between gap-2 mb-3.5">
                    <h2 className="text-base font-extrabold text-white tracking-tight">
                      Nhiệm vụ
                    </h2>
                    {!isHost && (
                      <span className="text-xs text-slate-400 flex items-center gap-1">
                        <span aria-hidden="true">🔒</span> Chỉ chủ phòng chọn
                      </span>
                    )}
                  </div>

                  {/* Mission Number Strip */}
                  <div
                    className="wr-strip flex flex-wrap items-center gap-1.5 mb-4"
                    role="radiogroup"
                    aria-label="Chọn nhiệm vụ"
                  >
                    {missionList.map((mission) => {
                      const isSelected = mission.id === activeMission.id;
                      const disabled = !isHost || !mission.implemented;
                      return (
                        <button
                          key={mission.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          disabled={disabled}
                          title={
                            !mission.implemented
                              ? `${mission.title} (Chưa mở khóa)`
                              : mission.title
                          }
                          onClick={() => void selectRoomMission(mission.id)}
                          className={`wr-mbtn min-w-[36px] h-9 px-2.5 rounded-lg text-sm font-extrabold transition-all ${
                            isSelected
                              ? "bg-amber-400 text-slate-950 shadow-md shadow-amber-500/25"
                              : mission.implemented
                                ? isHost
                                  ? "bg-[#1a2b3d] text-slate-200 hover:bg-[#24394f] cursor-pointer"
                                  : "bg-[#162433] text-slate-400 cursor-default"
                                : "bg-[#111c28] text-slate-600 cursor-not-allowed opacity-60"
                          }`}
                        >
                          {mission.shortLabel}
                        </button>
                      );
                    })}
                  </div>

                  {/* Mission Detail Board Card */}
                  <div className="wr-mcard flex-1 rounded-2xl bg-[#cfdbe4] text-slate-900 overflow-hidden flex flex-col shadow-inner border border-slate-300/60">
                    {/* Orange Header */}
                    <div className="wr-mhead bg-[#f28a26] px-4 py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-full bg-slate-800 text-white font-black text-sm flex items-center justify-center shrink-0">
                          {activeMission.shortLabel}
                        </span>
                        <h3
                          className="text-lg font-extrabold text-white truncate"
                          data-testid="mission-title"
                        >
                          {activeMission.title}
                        </h3>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-slate-900/85 text-white text-xs font-bold shrink-0">
                        {tierLabel(activeMission.tier)}
                      </span>
                    </div>

                    {/* Body */}
                    <div className="wr-mbody p-4 flex-1 flex flex-col justify-between gap-4">
                      {/* 4 Stat Tiles */}
                      <div className="grid grid-cols-4 gap-2.5">
                        <div className="wr-tile bg-white rounded-xl py-3 px-2 flex flex-col items-center justify-center gap-1.5 shadow-xs border border-slate-200/90">
                          <WireMiniIcon kind="blue" />
                          <span className="text-sm font-black text-slate-900">
                            ×{activeMission.blueCount}
                          </span>
                        </div>
                        <div className="wr-tile bg-white rounded-xl py-3 px-2 flex flex-col items-center justify-center gap-1.5 shadow-xs border border-slate-200/90">
                          <WireMiniIcon kind="red" />
                          <span className="text-sm font-black text-slate-900">
                            ×{activeMission.redCount}
                          </span>
                        </div>
                        <div className="wr-tile bg-white rounded-xl py-3 px-2 flex flex-col items-center justify-center gap-1.5 shadow-xs border border-slate-200/90">
                          <WireMiniIcon kind="yellow" />
                          <span className="text-sm font-black text-slate-900">
                            ×{activeMission.yellowCount}
                          </span>
                        </div>
                        <div className="wr-tile bg-white rounded-xl py-3 px-2 flex flex-col items-center justify-center gap-1.5 shadow-xs border border-slate-200/90">
                          <WireMiniIcon kind="equip" />
                          <span className="text-sm font-black text-slate-900">
                            ×{equipmentDisplayCount}
                          </span>
                        </div>
                      </div>

                      {/* Special Rules */}
                      <div className="flex-1 flex flex-col">
                        <span className="text-xs font-extrabold text-slate-700 mb-1.5">
                          Luật đặc biệt
                        </span>
                        <div className="wr-rules bg-white rounded-xl p-3.5 text-sm text-slate-700 space-y-1 flex-1 border border-slate-200/90 shadow-xs">
                          {missionRuleLines(activeMission).map((line, idx) => (
                            <p key={idx}>{line}</p>
                          ))}
                        </div>
                      </div>

                      {/* Footer Meta */}
                      <div className="wr-mfoot flex items-center gap-4 text-xs font-bold text-slate-700">
                        <span>
                          {activeMission.minPlayers}–{activeMission.maxPlayers}{" "}
                          người
                        </span>
                        <span>~30 phút</span>
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Floating Pill Dock */}
      <div className="wr-dockwrap flex justify-center pt-1">
        <div
          className="wr-dock inline-flex flex-wrap items-center justify-center gap-2.5 rounded-full bg-[#0b1520]/95 border border-slate-800/90 px-3 py-2 shadow-[0_12px_36px_rgba(0,0,0,0.55)]"
          data-testid="bottom-dock"
        >
          {/* Left Icon Button: Disband (Host) or Leave (Guest) */}
          {isHost ? (
            <button
              type="button"
              disabled={gameInProgress}
              onClick={() => setShowDisbandConfirm(true)}
              aria-label="Giải tán phòng"
              title={
                gameInProgress
                  ? "Không thể giải tán khi đang chơi"
                  : "Giải tán phòng"
              }
              className={`w-11 h-11 rounded-full border-2 flex items-center justify-center transition-all shrink-0 ${
                gameInProgress
                  ? "border-slate-700 text-slate-500 bg-slate-900/50 cursor-not-allowed opacity-50"
                  : "border-red-500/80 text-red-400 hover:bg-red-950/60 hover:text-red-300 cursor-pointer"
              }`}
            >
              <svg
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6" />
                <path d="M14 11v6" />
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void leaveRoom()}
              aria-label="Rời phòng"
              title="Rời phòng"
              className="w-11 h-11 rounded-full border-2 border-slate-600/80 bg-[#0d1926] text-slate-300 hover:bg-slate-800 hover:text-white flex items-center justify-center transition-all shrink-0 cursor-pointer"
            >
              <svg
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
          )}

          {/* Player Ready Avatars */}
          <div
            className="flex items-center gap-1.5 px-1"
            aria-label={`${readyCount}/${playerCount} người chơi sẵn sàng`}
            data-testid="ready-count"
          >
            {players.map((p, idx) => {
              const avatarClass = AVATAR_COLORS[idx % AVATAR_COLORS.length];
              return (
                <div
                  key={p.id}
                  title={`${p.nickname}: ${p.ready ? "Sẵn sàng" : "Chưa sẵn sàng"}`}
                  className="relative"
                >
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-extrabold transition-opacity overflow-hidden ${avatarClass} ${
                      p.ready ? "opacity-100" : "opacity-35"
                    }`}
                  >
                    <AvatarFace avatar={p.avatar} nickname={p.nickname} />
                  </span>
                  {p.ready && (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-500 text-white border-2 border-[#0b1520] flex items-center justify-center text-[9px] font-black leading-none"
                      aria-hidden="true"
                    >
                      ✓
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right Action Controls */}
          {isHost && allReady ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void toggleReady(false)}
                aria-label="Hủy sẵn sàng"
                title="Hủy sẵn sàng"
                className="w-11 h-11 rounded-full border-2 border-slate-500/80 bg-[#0d1926] hover:bg-slate-800 text-slate-200 flex items-center justify-center transition-all shrink-0 cursor-pointer disabled:opacity-60"
              >
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="9 14 4 9 9 4" />
                  <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                </svg>
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void startGame().catch(() => {})}
                className="min-h-[44px] px-6 py-2.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 active:scale-[0.98] text-slate-950 font-black text-sm tracking-wider uppercase shadow-lg shadow-orange-500/30 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
              >
                <span aria-hidden="true">▶</span>
                {isLoading ? "ĐANG VÀO..." : "VÀO GAME"}
              </button>
            </div>
          ) : myReady ? (
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void toggleReady(false)}
              className="min-h-[44px] px-6 py-2.5 rounded-full border-2 border-slate-500/80 bg-[#0d1926] hover:bg-slate-800 text-white font-extrabold text-sm tracking-wider uppercase flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="9 14 4 9 9 4" />
                <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
              </svg>
              HỦY
            </button>
          ) : (
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void toggleReady(true)}
              className="min-h-[44px] px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-white font-extrabold text-sm tracking-wider uppercase shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              <span
                className="w-5 h-5 rounded-full bg-white text-emerald-600 flex items-center justify-center text-xs font-black"
                aria-hidden="true"
              >
                ✓
              </span>
              SẴN SÀNG
            </button>
          )}
        </div>
      </div>

      {avatarPickerOpen && (
        <AvatarPicker
          current={players.find((p) => p.id === playerId)?.avatar}
          nickname={players.find((p) => p.id === playerId)?.nickname ?? ""}
          onPick={(avatar) => {
            setAvatarPickerOpen(false);
            void setAvatar(avatar);
          }}
          onClose={() => setAvatarPickerOpen(false)}
        />
      )}

      {/* Hộp chia sẻ link mời (máy tính) */}
      {shareUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-modal-title"
          data-testid="share-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShareUrl(null);
          }}
        >
          <div className="wr-share-panel w-full max-w-md rounded-2xl bg-[#0d1824] border-2 border-amber-400/80 p-6 shadow-2xl space-y-4">
            <div className="space-y-1.5 text-center">
              <h3
                id="share-modal-title"
                className="text-xl font-extrabold text-white"
              >
                Mời bạn bè vào phòng
              </h3>
              <p className="text-sm text-slate-300">
                Sao chép link này gửi cho bạn bè. Mở link là vào thẳng phòng{" "}
                <b className="text-amber-300 tracking-widest">{roomCode}</b>.
              </p>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label="Link mời vào phòng"
                data-testid="share-url"
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 min-h-[44px] px-3 rounded-xl bg-[#0b1520] border border-slate-700 text-slate-200 text-sm font-mono outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => void handleCopyShareUrl()}
                data-testid="copy-share-url"
                className={`min-h-[44px] px-4 rounded-xl font-bold text-sm transition-colors cursor-pointer whitespace-nowrap ${
                  linkCopied
                    ? "bg-emerald-500/20 border border-emerald-500/60 text-emerald-300"
                    : "bg-amber-400 hover:bg-amber-300 text-slate-950"
                }`}
              >
                {linkCopied ? "✓ Đã sao chép" : "Sao chép"}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShareUrl(null)}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-600 bg-slate-800/80 hover:bg-slate-700 text-white font-bold text-sm transition-colors cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Disband Confirmation Modal */}
      {showDisbandConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="disband-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#0d1824] border-2 border-red-500/80 p-6 shadow-2xl text-center space-y-4">
            <div className="space-y-1.5">
              <h3
                id="disband-modal-title"
                className="text-xl font-extrabold text-white"
              >
                Giải tán phòng?
              </h3>
              <p className="text-sm text-slate-300">
                Mọi người chơi sẽ bị đưa ra khỏi phòng.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDisbandConfirm(false)}
                className="min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-600 bg-slate-800/80 hover:bg-slate-700 text-white font-bold text-sm transition-colors cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void handleDisbandConfirm()}
                className="min-h-[44px] py-2.5 px-4 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                Giải tán
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kick / Transfer Host Confirmation Modal */}
      {pendingPlayerAction && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="player-action-modal-title"
        >
          <div
            className={`w-full max-w-sm rounded-2xl bg-[#0d1824] border-2 p-6 shadow-2xl text-center space-y-4 ${
              pendingPlayerAction.type === "kick"
                ? "border-red-500/80"
                : "border-amber-400/80"
            }`}
          >
            <div className="space-y-1.5">
              <h3
                id="player-action-modal-title"
                className="text-xl font-extrabold text-white"
              >
                {pendingPlayerAction.type === "kick"
                  ? `Kick ${pendingPlayerAction.player.nickname}?`
                  : `Trao quyền chủ phòng?`}
              </h3>
              <p className="text-sm text-slate-300">
                {pendingPlayerAction.type === "kick"
                  ? `${pendingPlayerAction.player.nickname} sẽ bị đưa ra khỏi phòng.`
                  : `${pendingPlayerAction.player.nickname} sẽ trở thành chủ phòng mới.`}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingPlayerAction(null)}
                className="min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-600 bg-slate-800/80 hover:bg-slate-700 text-white font-bold text-sm transition-colors cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void handlePlayerActionConfirm()}
                className={`min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-sm transition-colors cursor-pointer disabled:opacity-60 ${
                  pendingPlayerAction.type === "kick"
                    ? "bg-red-500 hover:bg-red-600 text-white"
                    : "bg-amber-400 hover:bg-amber-300 text-slate-950"
                }`}
              >
                {pendingPlayerAction.type === "kick" ? "Kick" : "Trao quyền"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
