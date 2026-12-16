import { create } from "zustand";
import {
  ActionPayload,
  ActionType,
  DisconnectedPlayer,
  GameProjection,
  GenericActionBody,
  GenericGameView,
  MissionSummary,
  RoomDetails,
  RoomPlayer,
  SlotRef,
} from "../types/game";
import * as api from "../lib/api";
import { createEcho } from "../lib/echo";
import {
  clearTabSession,
  readSessions,
  removeSession,
  saveSession,
  rememberGameType,
  renameActiveSession,
  selectSession,
} from "../lib/savedSessions";

/** Lỗi khi vào phòng bằng mã: hiện câu dễ hiểu thay cho mã lỗi của server. */
const JOIN_ERRORS: Record<string, string> = {
  GAME_ALREADY_STARTED: "Phòng đang chơi, vui lòng thử lại sau!",
  ROOM_FULL: "Phòng đã đủ người, vui lòng thử lại sau!",
  INVALID_NICKNAME: "Tên không hợp lệ.",
  ROOM_FULL_BASE: "Phòng đang chơi bản gốc (tối đa 4 người).",
  ROOM_PASSWORD_REQUIRED: "Phòng đã khóa. Nhập mật khẩu để vào.",
  ROOM_PASSWORD_WRONG: "Sai mật khẩu phòng.",
};
/** Lỗi vào phòng do phòng có mật khẩu: sảnh hiện thêm ô nhập mật khẩu. */
const PASSWORD_ERRORS = new Set([
  "ROOM_PASSWORD_REQUIRED",
  "ROOM_PASSWORD_WRONG",
]);

/** Lỗi khi chủ phòng đổi luật / bắt đầu ván. */
const ROOM_ERRORS: Record<string, string> = {
  RULESET_REQUIRES_EXT_5_6: "Phòng có 5–6 người nên chỉ chơi được bản mở rộng.",
  RULESET_EXT_NEEDS_3: "Bản mở rộng cần ít nhất 3 người chơi.",
  INVALID_PLAYER_COUNT: "Số người chơi chưa phù hợp với trò chơi này.",
  INVALID_ROOM_PASSWORD: "Mật khẩu phòng cần từ 4 đến 32 ký tự.",
  HOST_ONLY: "Chỉ chủ phòng mới làm được việc này.",
  INVALID_NICKNAME: "Tên cần từ 1 đến 20 ký tự.",
  GAME_IN_PROGRESS: "Ván đang chơi, chưa đổi được.",
  INVALID_AVATAR: "Avatar không hợp lệ.",
};
const roomError = (message: string) => ROOM_ERRORS[message] ?? message;

const realtimeChannels = new WeakMap<object, Set<string>>();
const FALLBACK_POLL_MS = 1500;
const CONNECTED_POLL_MS = 5000;
const EXPIRED_ROOM_MESSAGE =
  "Phòng đã bị giải tán do không hoạt động trong một thời gian";
let pendingRestore: Promise<void> | null = null;

async function withRoomLock<T>(
  work: () => Promise<T>,
  restore: () => Promise<void>,
): Promise<T | null> {
  const guarded = async () => {
    if (readSessions().length) {
      await restore();
      return null;
    }
    return work();
  };
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request("bombbusters:room-session", guarded);
  }
  return guarded();
}

export type ScreenType = "lobby" | "room" | "game" | "result";

/** Game không phải Bomb Busters dùng chung hạ tầng phòng, nhưng state riêng. */
export const DEFAULT_GAME_TYPE = "bombbusters";
const isGenericGame = (gameType?: string | null) =>
  !!gameType && gameType !== DEFAULT_GAME_TYPE;

export type ActionOutcomeType = "success" | "wrong" | "exploded" | null;

interface GameStoreState {
  // Session
  token: string | null;
  playerId: string | null;
  nickname: string;
  roomId: number | null;
  roomCode: string | null;
  screen: ScreenType;
  recoveryStatus:
    "checking" | "connecting" | "ready" | "offline" | "server-error";
  roomNotice: { code: string | null; message: string } | null;

  // Room
  gameType: string;
  room: RoomDetails | null;
  missions: MissionSummary[];
  selectedMission: string;
  isHost: boolean;

  // Game
  gameId: number | null;
  version: number;
  gameState: GameProjection | null;
  /** Projection của game không phải Bomb Busters (xem lib/games/<slug>). */
  genericState: GenericGameView | null;
  lastDialIndex: number;

  // Action UI interaction
  selectedAction: ActionType | null;
  selectedTarget: SlotRef | null;
  selectedOwnWire: SlotRef | null;
  selectedClaim: number | string | null;
  selectedDetectorSlots: SlotRef[];

  // Action feedback
  actionOutcome: ActionOutcomeType;
  actionMessage: string | null;
  isLoading: boolean;
  error: string | null;
  /** Mã phòng vừa từ chối vì cần mật khẩu: sảnh hiện ô mật khẩu cho đúng phòng đó. */
  passwordRoomCode: string | null;

  // Realtime & timers
  echoInstance: ReturnType<typeof createEcho> | null;
  pollingTimer: NodeJS.Timeout | null;

  // Methods
  setNickname: (name: string) => void;
  setSelectedMission: (mission: string) => void;
  selectTarget: (target: SlotRef | null) => void;
  selectOwnWire: (slot: SlotRef | null) => void;
  selectClaim: (claim: number | string | null) => void;
  toggleDetectorSlot: (slot: SlotRef) => void;
  clearActionSelection: () => void;
  clearError: () => void;
  clearRoomNotice: () => void;

  /** Tạo phòng; có `password` thì phòng bị khóa ngay khi tạo. */
  createRoom: (
    nickname: string,
    gameType?: string,
    password?: string,
  ) => Promise<void>;
  setRoomOptions: (options: Record<string, unknown>) => Promise<void>;
  /** Chủ phòng khóa phòng bằng mật khẩu (null = mở khóa). Trả về true nếu lưu được. */
  setRoomPassword: (password: string | null) => Promise<boolean>;
  /** Đổi tên của mình trong phòng chờ. Trả về true nếu đổi được. */
  renameSelf: (nickname: string) => Promise<boolean>;
  /** Chọn avatar có sẵn cho mình (null = avatar chữ cái). */
  setAvatar: (avatar: string | null) => Promise<boolean>;
  performGameAction: (action: GenericActionBody) => Promise<void>;
  joinRoom: (
    code: string,
    nickname: string,
    password?: string,
  ) => Promise<void>;
  fetchMissions: () => Promise<void>;
  selectRoomMission: (mission: string) => Promise<void>;
  toggleReady: (ready: boolean) => Promise<void>;
  kickPlayer: (targetPlayerId: string) => Promise<void>;
  transferHost: (targetPlayerId: string) => Promise<void>;
  startGame: () => Promise<void>;
  fetchRoom: () => Promise<void>;
  fetchGameState: () => Promise<void>;
  performAction: (
    payload: Partial<ActionPayload> & { type: ActionType },
  ) => Promise<void>;
  leaveRoom: () => Promise<void>;
  disbandRoom: () => Promise<void>;
  resetRoom: (message?: string) => void;
  returnToRoom: (message?: string) => void;
  startPolling: (type: "room" | "game", intervalMs?: number) => void;
  stopPolling: () => void;
  initRealtime: () => void;
  restoreSession: () => Promise<void>;
  discardSavedSession: () => void;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  token: null,
  playerId: null,
  nickname: "",
  roomId: null,
  roomCode: null,
  screen: "lobby",
  // "ready" khi chưa biết có phiên lưu hay không: HTML prerender hiện trang thật thay vì
  // màn "Đang khôi phục phòng"; restoreSession chỉ chuyển sang "checking" khi có phiên lưu.
  recoveryStatus: "ready",
  roomNotice: null,

  gameType: DEFAULT_GAME_TYPE,
  room: null,
  missions: [],
  selectedMission: "sandbox",
  isHost: false,

  gameId: null,
  version: 0,
  gameState: null,
  genericState: null,
  lastDialIndex: 0,

  selectedAction: null,
  selectedTarget: null,
  selectedOwnWire: null,
  selectedClaim: null,
  selectedDetectorSlots: [],

  actionOutcome: null,
  actionMessage: null,
  isLoading: false,
  error: null,
  passwordRoomCode: null,

  echoInstance: null,
  pollingTimer: null,

  setNickname: (nickname) => set({ nickname }),
  setSelectedMission: (selectedMission) => set({ selectedMission }),
  selectTarget: (selectedTarget) => set({ selectedTarget }),
  selectOwnWire: (selectedOwnWire) => set({ selectedOwnWire }),
  selectClaim: (selectedClaim) => set({ selectedClaim }),
  toggleDetectorSlot: (slot) => {
    const current = get().selectedDetectorSlots;
    const exists = current.some(
      (s) =>
        s.playerId === slot.playerId &&
        s.standIndex === slot.standIndex &&
        s.slotIndex === slot.slotIndex,
    );
    if (exists) {
      set({
        selectedDetectorSlots: current.filter(
          (s) =>
            !(
              s.playerId === slot.playerId &&
              s.standIndex === slot.standIndex &&
              s.slotIndex === slot.slotIndex
            ),
        ),
      });
    } else {
      if (current.length >= 2) {
        set({ selectedDetectorSlots: [current[1], slot] });
      } else {
        set({ selectedDetectorSlots: [...current, slot] });
      }
    }
  },
  clearActionSelection: () =>
    set({
      selectedTarget: null,
      selectedOwnWire: null,
      selectedClaim: null,
      selectedDetectorSlots: [],
      error: null,
    }),
  clearError: () => set({ error: null }),
  clearRoomNotice: () => set({ roomNotice: null }),

  createRoom: async (nickname, gameType = DEFAULT_GAME_TYPE, password) => {
    set({ isLoading: true, error: null });
    try {
      const res = await withRoomLock(async () => {
        const created = await api.createRoom(nickname, gameType, password);
        saveSession({
          token: created.token,
          playerId: created.playerId,
          nickname,
          roomId: created.roomId,
          roomCode: created.code,
          gameType,
        });
        return created;
      }, get().restoreSession);
      if (!res) {
        set({ isLoading: false });
        return;
      }
      set({
        token: res.token,
        playerId: res.playerId,
        nickname,
        roomId: res.roomId,
        roomCode: res.code,
        gameType,
        screen: "room",
        isHost: true,
        roomNotice: null,
        isLoading: false,
      });
      get().initRealtime();
      get().startPolling("room");
      await get().fetchRoom();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? roomError(err.message) : "Không thể tạo phòng";
      set({ error: msg, isLoading: false });
      throw err;
    }
  },

  joinRoom: async (code, nickname, password) => {
    set({ isLoading: true, error: null });
    try {
      const res = await withRoomLock(async () => {
        const joined = await api.joinRoom(code, nickname, password);
        saveSession({
          token: joined.token,
          playerId: joined.playerId,
          nickname,
          roomId: joined.roomId,
          roomCode: joined.code,
        });
        return joined;
      }, get().restoreSession);
      if (!res) {
        set({ isLoading: false });
        return;
      }
      set({
        token: res.token,
        playerId: res.playerId,
        nickname,
        roomId: res.roomId,
        roomCode: res.code,
        screen: "room",
        isHost: false,
        roomNotice: null,
        isLoading: false,
        passwordRoomCode: null,
      });
      get().initRealtime();
      get().startPolling("room");
      await get().fetchRoom();
    } catch (err: unknown) {
      const msg =
        err instanceof api.ApiError && JOIN_ERRORS[err.code]
          ? JOIN_ERRORS[err.code]
          : err instanceof Error
            ? err.message
            : "Không thể vào phòng";
      set({
        error: msg,
        isLoading: false,
        ...(err instanceof api.ApiError && PASSWORD_ERRORS.has(err.code)
          ? { passwordRoomCode: code.toUpperCase() }
          : {}),
      });
      throw err;
    }
  },

  fetchRoom: async () => {
    const { roomCode, token, playerId } = get();
    if (!roomCode || !token) return;
    try {
      const room = await api.getRoom(roomCode, token);
      if (get().token !== token || get().roomCode !== roomCode) return;
      const isHost = room.hostId === playerId;
      rememberGameType(room.gameType ?? DEFAULT_GAME_TYPE);
      set({
        room,
        isHost,
        gameType: room.gameType ?? DEFAULT_GAME_TYPE,
        ...(room.selectedMission
          ? { selectedMission: room.selectedMission }
          : {}),
      });

      if (
        room.gameCancelledReason === "PLAYER_DISCONNECT_TIMEOUT" &&
        get().screen === "game"
      ) {
        get().returnToRoom(
          "Ván đấu đã bị hủy do có người chơi mất kết nối quá 90 giây.",
        );
        return;
      }

      if (!room.gameId && get().screen === "game") {
        // Phòng không còn ván đang chạy: có thể ván vừa KẾT THÚC (người thắng chưa kịp nhận
        // state cuối) chứ không phải bị huỷ. Tải state trước: ván xong thì sang màn kết quả
        // (thắng / xếp hạng); chỉ khi vẫn ở màn chơi (ván thật sự bị huỷ) mới đưa về phòng.
        await get().fetchGameState();
        if (get().screen !== "game" || get().roomCode !== roomCode) return;
        get().returnToRoom(
          "Ván đấu đã bị hủy do có người chơi rời phòng hoặc mất kết nối.",
        );
        return;
      }

      if (room.gameId && get().screen === "room") {
        set({
          gameId: room.gameId,
          gameState: null,
          genericState: null,
          actionOutcome: null,
          actionMessage: null,
          version: 0,
          screen: "game",
        });
        get().stopPolling();
        get().startPolling("game");
        get().initRealtime();
        await get().fetchGameState();
      }
    } catch (err: unknown) {
      // Background poll failure should not break UI
      if (get().token !== token || get().roomCode !== roomCode) return;
      if (
        err instanceof api.ApiError &&
        [401, 403, 404, 410].includes(err.status)
      ) {
        get().resetRoom(
          err.code === "ROOM_EXPIRED"
            ? EXPIRED_ROOM_MESSAGE
            : "Phòng đã giải tán hoặc bạn không còn trong phòng.",
        );
      } else console.warn("fetchRoom warning:", err);
    }
  },

  fetchMissions: async () => {
    try {
      const res = await api.getMissions();
      if (Array.isArray(res.missions)) {
        set({ missions: res.missions });
      }
    } catch {
      // Fallback handled in UI
    }
  },

  selectRoomMission: async (mission) => {
    const { roomCode, token, isHost } = get();
    if (!roomCode || !token || !isHost) return;
    set({ selectedMission: mission, error: null });
    try {
      const room = await api.selectMission(roomCode, mission, token);
      set({
        room,
        selectedMission: room.selectedMission ?? mission,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Không thể chọn nhiệm vụ này";
      set({ error: msg });
    }
  },

  toggleReady: async (ready) => {
    const { roomCode, token } = get();
    if (!roomCode || !token) return;
    set({ error: null });
    try {
      const room = await api.setReady(roomCode, ready, token);
      set({
        room,
        isHost: room.hostId === get().playerId,
        ...(room.selectedMission
          ? { selectedMission: room.selectedMission }
          : {}),
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Không thể cập nhật trạng thái sẵn sàng";
      set({ error: msg });
    }
  },

  kickPlayer: async (targetPlayerId) => {
    const { roomCode, token, isHost } = get();
    if (!roomCode || !token || !isHost) return;
    set({ error: null });
    try {
      const room = await api.kickPlayer(roomCode, targetPlayerId, token);
      set({
        room,
        isHost: room.hostId === get().playerId,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof api.ApiError && err.code === "GAME_IN_PROGRESS"
          ? "Không thể kick người chơi khi trận đấu đang diễn ra."
          : err instanceof Error
            ? err.message
            : "Không thể kick người chơi.";
      set({ error: msg });
    }
  },

  transferHost: async (targetPlayerId) => {
    const { roomCode, token, isHost } = get();
    if (!roomCode || !token || !isHost) return;
    set({ error: null });
    try {
      const room = await api.transferHost(roomCode, targetPlayerId, token);
      set({
        room,
        isHost: room.hostId === get().playerId,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof api.ApiError && err.code === "GAME_IN_PROGRESS"
          ? "Không thể chuyển quyền chủ phòng khi trận đấu đang diễn ra."
          : err instanceof Error
            ? err.message
            : "Không thể chuyển quyền chủ phòng.";
      set({ error: msg });
    }
  },

  startGame: async () => {
    const { roomCode, token, selectedMission, isHost, gameType } = get();
    if (!roomCode || !token || !isHost) return;
    set({ isLoading: true, error: null });
    try {
      const res = await api.startGame(
        roomCode,
        isGenericGame(gameType) ? undefined : selectedMission,
        token,
      );
      set({
        gameId: res.gameId,
        gameState: null,
        genericState: null,
        actionOutcome: null,
        actionMessage: null,
        version: res.version,
        screen: "game",
        isLoading: false,
      });
      get().stopPolling();
      get().startPolling("game");
      get().initRealtime();
      await get().fetchGameState();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? roomError(err.message)
          : "Không thể bắt đầu trò chơi";
      set({ error: msg, isLoading: false });
      throw err;
    }
  },

  fetchGameState: async () => {
    const { gameId, token } = get();
    if (!gameId || !token) return;
    try {
      const res = await api.getGameState(gameId, token);
      if (get().gameId !== gameId || res.version < get().version) return;
      if (isGenericGame(res.gameType)) {
        const view = res.state as unknown as GenericGameView;
        set({
          gameType: res.gameType,
          version: res.version,
          genericState: view,
          screen: view.finished ? "result" : "game",
        });
        return;
      }
      const prevState = get().gameState;
      const newDial = res.state.board.dial.index;

      let outcome: ActionOutcomeType = null;
      let actionMsg: string | null = null;

      if (res.state.status === "lost") {
        outcome = "exploded";
        actionMsg = "Bom đã phát nổ!";
      } else if (res.state.status === "won") {
        outcome = "success";
        actionMsg = "Gỡ bom thành công! Chiến thắng!";
      } else if (
        prevState?.status === "playing" &&
        res.state.status === "playing" &&
        newDial > prevState.board.dial.index
      ) {
        outcome = "wrong";
        actionMsg = "Cắt sai dây! Ngòi nổ đã tiến thêm 1 bước!";
      }

      const nextScreen =
        res.state.status === "won" || res.state.status === "lost"
          ? "result"
          : "game";

      set({
        version: res.version,
        gameState: res.state,
        lastDialIndex: newDial,
        screen: nextScreen,
        ...(outcome
          ? { actionOutcome: outcome, actionMessage: actionMsg }
          : {}),
      });
    } catch (err: unknown) {
      if (get().gameId !== gameId || get().token !== token) return;
      if (err instanceof api.ApiError && err.code === "ROOM_EXPIRED") {
        get().resetRoom(EXPIRED_ROOM_MESSAGE);
      } else if (err instanceof api.ApiError && err.status === 404) {
        if (err.code === "GAME_CANCELLED_DISCONNECT") {
          get().returnToRoom(
            "Ván đấu đã bị hủy do có người chơi mất kết nối quá 90 giây.",
          );
        } else {
          get().returnToRoom(
            "Ván đấu đã bị hủy do có người chơi rời phòng hoặc mất kết nối.",
          );
        }
      } else console.warn("fetchGameState warning:", err);
    }
  },

  performAction: async (actionData) => {
    const { gameId, version, token, room } = get();
    if (!gameId || !token) return;
    if ((room?.disconnectedPlayers?.length ?? 0) > 0) {
      set({ error: "Ván đấu đang tạm dừng do có người chơi mất kết nối." });
      return;
    }
    set({ isLoading: true, error: null });

    const idempotencyKey =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : "act-" +
          Date.now() +
          "-" +
          Math.random().toString(36).substring(2, 9);

    const payload: ActionPayload = {
      type: actionData.type,
      version,
      idempotencyKey,
      claim: actionData.claim,
      target: actionData.target,
      ownWire: actionData.ownWire,
      slots: actionData.slots,
    };

    try {
      const prevDial = get().gameState?.board.dial.index ?? 0;
      const res = await api.sendGameAction(gameId, payload, token);
      if (get().gameId !== gameId) return;
      if (res.version < get().version) {
        set({
          isLoading: false,
          selectedTarget: null,
          selectedOwnWire: null,
          selectedClaim: null,
          selectedDetectorSlots: [],
        });
        return;
      }
      const newDial = res.state.board.dial.index;

      let outcome: ActionOutcomeType = "success";
      let actionMsg = "Hành động thành công!";

      if (res.state.status === "lost") {
        outcome = "exploded";
        actionMsg = "Ngòi nổ chạm đầu lâu! Bom đã nổ!";
      } else if (res.state.status === "won") {
        outcome = "success";
        actionMsg = "Toàn bộ dây đã an toàn! Gỡ bom thành công!";
      } else if (newDial > prevDial) {
        outcome = "wrong";
        actionMsg = "Cắt sai dây! Ngòi nổ đã tiến 1 nấc!";
      }

      const nextScreen =
        res.state.status === "won" || res.state.status === "lost"
          ? "result"
          : "game";

      set({
        version: res.version,
        gameState: res.state,
        lastDialIndex: newDial,
        screen: nextScreen,
        selectedTarget: null,
        selectedOwnWire: null,
        selectedClaim: null,
        selectedDetectorSlots: [],
        actionOutcome:
          res.state.pendingCut || actionData.type === "PLACE_INITIAL_INFO"
            ? null
            : outcome,
        actionMessage:
          res.state.pendingCut || actionData.type === "PLACE_INITIAL_INFO"
            ? null
            : actionMsg,
        isLoading: false,
      });
    } catch (err: unknown) {
      if (err instanceof api.ApiError && err.code === "ROOM_EXPIRED") {
        get().resetRoom(EXPIRED_ROOM_MESSAGE);
        return;
      }
      if (
        err instanceof api.ApiError &&
        err.code === "GAME_CANCELLED_DISCONNECT"
      ) {
        set({ isLoading: false });
        get().returnToRoom(
          "Ván đấu đã bị hủy do có người chơi mất kết nối quá 90 giây.",
        );
        return;
      }
      if (err instanceof api.ApiError && err.code === "GAME_NOT_FOUND") {
        set({ isLoading: false });
        get().returnToRoom(
          "Ván đấu đã bị hủy do có người chơi rời phòng hoặc mất kết nối.",
        );
        return;
      }
      if (err instanceof api.ApiError && err.code === "PLAYER_DISCONNECTED") {
        set({
          error: "Ván đấu đang tạm dừng do có người chơi mất kết nối.",
          isLoading: false,
        });
        void get().fetchRoom();
        return;
      }
      const msg = err instanceof Error ? err.message : "Hành động thất bại";
      set({ error: msg, isLoading: false });
      // If version conflict, refresh game state
      if (err instanceof api.ApiError && err.code === "VERSION_CONFLICT") {
        await get().fetchGameState();
      }
      throw err;
    }
  },

  setRoomOptions: async (options) => {
    const { roomCode, token, isHost } = get();
    if (!roomCode || !token || !isHost) return;
    set({ error: null });
    try {
      const room = await api.setRoomOptions(roomCode, options, token);
      if (get().roomCode === roomCode) set({ room });
    } catch (err: unknown) {
      set({
        error:
          err instanceof Error
            ? roomError(err.message)
            : "Không thể lưu tùy chọn",
      });
    }
  },

  setAvatar: async (avatar) => {
    const { roomCode, token } = get();
    if (!roomCode || !token) return false;
    set({ error: null });
    try {
      const room = await api.setPlayerAvatar(roomCode, avatar, token);
      if (get().roomCode === roomCode) set({ room });
      return true;
    } catch (err: unknown) {
      set({
        error:
          err instanceof Error
            ? roomError(err.message)
            : "Không thể đổi avatar",
      });
      return false;
    }
  },

  renameSelf: async (nickname) => {
    const { roomCode, token } = get();
    const name = nickname.trim();
    if (!roomCode || !token || !name) return false;
    set({ error: null });
    try {
      const room = await api.renamePlayer(roomCode, name, token);
      renameActiveSession(name);
      if (get().roomCode === roomCode) set({ room, nickname: name });
      return true;
    } catch (err: unknown) {
      set({
        error:
          err instanceof Error ? roomError(err.message) : "Không thể đổi tên",
      });
      return false;
    }
  },

  setRoomPassword: async (password) => {
    const { roomCode, token, isHost } = get();
    if (!roomCode || !token || !isHost) return false;
    set({ error: null });
    try {
      const room = await api.setRoomPassword(roomCode, password, token);
      if (get().roomCode === roomCode) set({ room });
      return true;
    } catch (err: unknown) {
      set({
        error:
          err instanceof Error
            ? roomError(err.message)
            : "Không thể lưu mật khẩu phòng",
      });
      return false;
    }
  },

  /**
   * Gửi action cho game dùng chung. Xung đột phiên bản/phase là chuyện bình thường
   * khi nhiều người thao tác cùng lúc (vd. Nope), nên chỉ đồng bộ lại state.
   */
  performGameAction: async (action) => {
    const { gameId, version, token, room } = get();
    if (!gameId || !token) return;
    if ((room?.disconnectedPlayers?.length ?? 0) > 0) {
      set({ error: "Ván đấu đang tạm dừng do có người chơi mất kết nối." });
      return;
    }
    set({ error: null });
    const idempotencyKey =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : "act-" +
          Date.now() +
          "-" +
          Math.random().toString(36).substring(2, 9);
    try {
      const res = await api.sendRawGameAction(
        gameId,
        { ...action, version, idempotencyKey },
        token,
      );
      if (get().gameId !== gameId || res.version < get().version) return;
      const view = res.state as GenericGameView;
      set({
        version: res.version,
        genericState: view,
        screen: view.finished ? "result" : "game",
      });
    } catch (err: unknown) {
      if (get().gameId !== gameId) return;
      if (err instanceof api.ApiError) {
        if (err.code === "ROOM_EXPIRED") {
          get().resetRoom(EXPIRED_ROOM_MESSAGE);
          return;
        }
        if (
          err.code === "GAME_CANCELLED_DISCONNECT" ||
          err.code === "GAME_NOT_FOUND"
        ) {
          get().returnToRoom(
            "Ván đấu đã bị hủy do có người chơi rời phòng hoặc mất kết nối.",
          );
          return;
        }
        if (err.code === "PLAYER_DISCONNECTED") {
          set({ error: "Ván đấu đang tạm dừng do có người chơi mất kết nối." });
          void get().fetchRoom();
          return;
        }
        // Đua với timeout / bấm 2 lần: chỉ cần tải lại state, không báo lỗi.
        if (
          ["VERSION_CONFLICT", "STALE_REACTION", "NOT_YOUR_REACTION"].includes(
            err.code,
          )
        ) {
          await get().fetchGameState();
          return;
        }
        set({ error: err.code });
        await get().fetchGameState();
        return;
      }
      set({ error: "Hành động thất bại" });
    }
  },

  leaveRoom: async () => {
    const { roomCode, token } = get();
    if (!roomCode || !token) return;
    try {
      await api.leaveRoom(roomCode, token);
      get().resetRoom();
    } catch (err) {
      if (err instanceof api.ApiError && [401, 403, 404].includes(err.status))
        get().resetRoom();
      else set({ error: "Không thể rời phòng. Vui lòng thử lại." });
    }
  },

  disbandRoom: async () => {
    const { roomCode, token, isHost } = get();
    if (!roomCode || !token || !isHost) return;
    set({ isLoading: true, error: null });
    try {
      await api.disbandRoom(roomCode, token);
      get().resetRoom();
    } catch (err) {
      set({ isLoading: false });
      if (err instanceof api.ApiError) {
        if ([401, 404].includes(err.status)) {
          get().resetRoom();
          return;
        }
        if (err.code === "GAME_IN_PROGRESS" || err.status === 409) {
          set({ error: "Không thể giải tán phòng khi trận đấu đang diễn ra!" });
          return;
        }
        if (err.code === "HOST_ONLY" || err.status === 403) {
          set({ error: "Chỉ chủ phòng mới có thể giải tán phòng." });
          return;
        }
      }
      set({ error: "Không thể giải tán phòng. Vui lòng thử lại." });
    }
  },

  returnToRoom: (message) => {
    if (!get().roomCode || !get().token) return;
    set({
      screen: "room",
      gameId: null,
      gameState: null,
      genericState: null,
      version: 0,
      selectedTarget: null,
      selectedOwnWire: null,
      selectedClaim: null,
      selectedDetectorSlots: [],
      actionOutcome: null,
      actionMessage: null,
      isLoading: false,
      error: message ?? null,
    });
    get().startPolling("room");
    void get().fetchRoom();
  },

  resetRoom: (message) => {
    const current = get();
    const session = readSessions().find((item) => item.token === current.token);
    if (session) removeSession(session.id);
    get().stopPolling();
    const { echoInstance } = get();
    set({ echoInstance: null });
    if (echoInstance) {
      echoInstance.disconnect();
    }
    set({
      token: null,
      playerId: null,
      roomId: null,
      roomCode: null,
      room: null,
      isHost: false,
      gameId: null,
      gameState: null,
      genericState: null,
      gameType: DEFAULT_GAME_TYPE,
      screen: "lobby",
      selectedTarget: null,
      selectedOwnWire: null,
      selectedClaim: null,
      selectedDetectorSlots: [],
      error: null,
      roomNotice: message ? { code: current.roomCode, message } : null,
      actionOutcome: null,
      actionMessage: null,
      isLoading: false,
    });
  },

  restoreSession: () => {
    if (pendingRestore) return pendingRestore;
    const sessions = readSessions();
    const session = sessions[sessions.length - 1];
    if (!session) {
      set({ recoveryStatus: "ready" });
      return Promise.resolve();
    }
    selectSession(session.id);
    set({ recoveryStatus: "checking" });
    pendingRestore = (async () => {
      try {
        for (const previous of sessions.slice(0, -1)) {
          try {
            if (previous.token !== session.token)
              await api.leaveRoom(previous.roomCode, previous.token);
            removeSession(previous.id);
          } catch (error) {
            if (
              error instanceof api.ApiError &&
              [401, 403, 404, 410].includes(error.status)
            )
              removeSession(previous.id);
            else throw error;
          }
        }
        let room = await api.getRoom(session.roomCode, session.token);
        if (
          room.roomId !== session.roomId ||
          !room.players.some((player) => player.id === session.playerId)
        )
          throw new api.ApiError(
            "Phiên không còn hợp lệ",
            "ROOM_NOT_FOUND",
            404,
          );
        if (room.gameId) set({ recoveryStatus: "connecting" });
        let game = null;
        if (room.gameId) {
          try {
            game = await api.getGameState(room.gameId, session.token);
          } catch (error) {
            if (!(error instanceof api.ApiError) || error.status !== 404)
              throw error;
            room = await api.getRoom(session.roomCode, session.token);
            if (room.gameId) throw error;
          }
        }
        if (game) {
          try {
            sessionStorage.setItem(
              `bombbusters:character-deal:${room.gameId}:${session.playerId}`,
              "done",
            );
          } catch {
            /* Storage may be unavailable. */
          }
        }
        rememberGameType(room.gameType ?? DEFAULT_GAME_TYPE);
        const generic = !!game && isGenericGame(game.gameType);
        const genericView = generic
          ? (game!.state as unknown as GenericGameView)
          : null;
        set({
          token: session.token,
          playerId: session.playerId,
          nickname: session.nickname,
          roomId: room.roomId,
          roomCode: room.code,
          room,
          gameType: room.gameType ?? DEFAULT_GAME_TYPE,
          isHost: room.hostId === session.playerId,
          gameId: room.gameId,
          version: game?.version ?? 0,
          gameState: generic ? null : (game?.state ?? null),
          genericState: genericView,
          lastDialIndex: generic ? 0 : (game?.state.board.dial.index ?? 0),
          screen: !game
            ? "room"
            : genericView
              ? genericView.finished
                ? "result"
                : "game"
              : game.state.status === "won" || game.state.status === "lost"
                ? "result"
                : "game",
          recoveryStatus: "ready",
          roomNotice: null,
          error: null,
        });
        get().startPolling(game ? "game" : "room");
        get().initRealtime();
      } catch (error) {
        if (
          error instanceof api.ApiError &&
          [401, 403, 404, 410].includes(error.status)
        ) {
          removeSession(session.id);
          set({
            recoveryStatus: "ready",
            roomNotice: {
              code: session.roomCode,
              message:
                error.code === "ROOM_EXPIRED"
                  ? EXPIRED_ROOM_MESSAGE
                  : "Phòng đã giải tán hoặc bạn không còn trong phòng.",
            },
          });
        } else if (error instanceof api.ApiError && error.status >= 500) {
          set({ recoveryStatus: "server-error" });
        } else {
          set({ recoveryStatus: "offline" });
        }
      }
    })().finally(() => {
      pendingRestore = null;
    });
    return pendingRestore;
  },

  discardSavedSession: () => {
    clearTabSession();
    set({ recoveryStatus: "ready", error: null });
  },

  startPolling: (type, intervalMs = FALLBACK_POLL_MS) => {
    get().stopPolling();
    // Vòng trước chưa xong thì bỏ lượt này: server chậm không bị dồn request ngày càng dài
    // (khiến action của người chơi tới trễ, sau cả hạn giờ).
    let inFlight = false;
    const timer = setInterval(() => {
      if (inFlight) return;
      inFlight = true;
      const work =
        type === "room"
          ? get().fetchRoom()
          : Promise.all([get().fetchGameState(), get().fetchRoom()]);
      void Promise.resolve(work).finally(() => {
        inFlight = false;
      });
    }, intervalMs);
    set({ pollingTimer: timer });
  },

  stopPolling: () => {
    const { pollingTimer } = get();
    if (pollingTimer) {
      clearInterval(pollingTimer);
      set({ pollingTimer: null });
    }
  },

  initRealtime: () => {
    const { token, roomId, playerId, gameId } = get();
    if (!token || !playerId) return;

    try {
      let echo = get().echoInstance;
      if (!echo) {
        echo = createEcho(token);
        set({ echoInstance: echo });
        if (echo) {
          const connection = echo;
          connection.connector.onConnectionChange((status) => {
            if (get().echoInstance !== connection || status === "connected")
              return;
            const current = get();
            if (current.gameId) current.startPolling("game");
            else if (current.roomId) current.startPolling("room");
          });
        }
      }
      if (!echo) return;
      let channels = realtimeChannels.get(echo);
      if (!channels) {
        channels = new Set<string>();
        realtimeChannels.set(echo, channels);
      }

      // Subscribe to room updates
      const roomChannel = `rooms.${roomId}.players.${playerId}`;
      if (roomId && !channels.has(roomChannel)) {
        channels.add(roomChannel);
        echo
          .private(roomChannel)
          .listen(
            ".room.updated",
            (e: {
              roomId: number;
              hostId?: string;
              gameId?: number | null;
              disbanded?: boolean;
              kicked?: boolean;
              selectedMission?: string;
              gameType?: string;
              options?: Record<string, unknown>;
              locked?: boolean;
              readyCountdownEndsAt?: string | null;
              players?: RoomPlayer[];
              disconnectedPlayers?: DisconnectedPlayer[];
              gameCancelledReason?: string;
            }) => {
              if (e.disbanded && get().roomId === e.roomId) {
                get().resetRoom("Host đã giải tán phòng.");
                return;
              }
              if (e.kicked && get().roomId === e.roomId) {
                get().resetRoom("Bạn đã bị chủ phòng mời ra khỏi phòng.");
                return;
              }
              if (
                e.gameCancelledReason === "PLAYER_LEFT" &&
                get().roomId === e.roomId &&
                get().screen === "game"
              ) {
                get().returnToRoom(
                  "Ván đấu đã bị hủy vì có người chơi rời phòng.",
                );
                return;
              }
              if (
                e.gameCancelledReason === "PLAYER_DISCONNECT_TIMEOUT" &&
                get().roomId === e.roomId &&
                get().screen === "game"
              ) {
                get().returnToRoom(
                  "Ván đấu đã bị hủy do có người chơi mất kết nối quá 90 giây.",
                );
                return;
              }
              if (get().roomId === e.roomId) {
                const currentRoom = get().room;
                if (currentRoom) {
                  const nextHostId = e.hostId ?? currentRoom.hostId;
                  set({
                    isHost: nextHostId === get().playerId,
                    room: {
                      ...currentRoom,
                      hostId: nextHostId,
                      ...(e.players ? { players: e.players } : {}),
                      ...(e.gameType ? { gameType: e.gameType } : {}),
                      ...(e.options ? { options: e.options } : {}),
                      ...(e.locked !== undefined ? { locked: e.locked } : {}),
                      ...(e.selectedMission
                        ? { selectedMission: e.selectedMission }
                        : {}),
                      ...(e.readyCountdownEndsAt !== undefined
                        ? { readyCountdownEndsAt: e.readyCountdownEndsAt }
                        : {}),
                      ...(e.disconnectedPlayers
                        ? { disconnectedPlayers: e.disconnectedPlayers }
                        : {}),
                    },
                    ...(e.selectedMission
                      ? { selectedMission: e.selectedMission }
                      : {}),
                  });
                }
              }
              if (!e.gameId && get().screen === "game")
                void get().fetchGameState();
              if (e.gameId && get().screen === "room") {
                set({
                  gameId: e.gameId,
                  gameState: null,
                  genericState: null,
                  actionOutcome: null,
                  actionMessage: null,
                  version: 0,
                  screen: "game",
                });
                get().stopPolling();
                get().startPolling("game");
                get().initRealtime();
                void get().fetchGameState();
              }
              get().fetchRoom();
            },
          )
          .subscribed(() => {
            if (
              get().echoInstance !== echo ||
              get().gameId ||
              get().roomId !== roomId
            )
              return;
            get().startPolling("room", CONNECTED_POLL_MS);
            void get().fetchRoom();
          });
      }

      // Subscribe to game updates
      const gameChannel = `games.${gameId}.players.${playerId}`;
      if (gameId && !channels.has(gameChannel)) {
        channels.add(gameChannel);
        echo
          .private(gameChannel)
          .listen(
            ".game.updated",
            (e: {
              gameId: number;
              gameType?: string;
              version: number;
              state: GameProjection;
            }) => {
              if (
                get().gameId === gameId &&
                e.gameId === gameId &&
                e.version >= get().version
              ) {
                if (isGenericGame(e.gameType)) {
                  const view = e.state as unknown as GenericGameView;
                  set({
                    gameType: e.gameType,
                    version: e.version,
                    genericState: view,
                    screen: view.finished ? "result" : "game",
                  });
                  return;
                }
                const nextScreen =
                  e.state.status === "won" || e.state.status === "lost"
                    ? "result"
                    : "game";
                set({
                  version: e.version,
                  gameState: e.state,
                  screen: nextScreen,
                });
              }
            },
          )
          .subscribed(() => {
            if (get().echoInstance !== echo || get().gameId !== gameId) return;
            get().startPolling("game", CONNECTED_POLL_MS);
            void get().fetchGameState();
          });
      }
    } catch (e) {
      console.warn("Realtime initialization error:", e);
    }
  },
}));
