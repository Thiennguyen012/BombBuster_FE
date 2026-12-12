import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import type { GameProjection, RoomDetails } from "../../types/game";
import {
  clearTabSession,
  readSessions,
  saveSession,
} from "../../lib/savedSessions";

vi.mock("../../lib/echo", () => ({ createEcho: () => null }));
vi.mock("../../lib/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lib/api")>();
  return {
    ...original,
    getRoom: vi.fn(),
    getGameState: vi.fn(),
    checkRoomSession: vi.fn(),
    leaveRoom: vi.fn(),
    disbandRoom: vi.fn(),
    joinRoom: vi.fn(),
  };
});

import * as api from "../../lib/api";
import { useGameStore } from "../../store/gameStore";

const session = {
  token: "guest-token",
  playerId: "p1",
  nickname: "An",
  roomId: 7,
  roomCode: "ABCD12",
};
const room: RoomDetails = {
  roomId: 7,
  code: "ABCD12",
  hostId: "p1",
  players: [{ id: "p1", nickname: "An" }],
  gameId: null,
};
const state = {
  status: "playing",
  board: { dial: { index: 1, skullIndex: 5 } },
} as GameProjection;

describe("guest session recovery", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    vi.mocked(api.checkRoomSession).mockResolvedValue({ roomId: 7 });
    useGameStore.setState({
      token: null,
      playerId: null,
      roomId: null,
      roomCode: null,
      gameId: null,
      gameState: null,
      actionOutcome: null,
      actionMessage: null,
      screen: "lobby",
      recoveryStatus: "checking",
      echoInstance: null,
      pollingTimer: null,
    });
  });

  it("does not mistake the initial dial position for an incorrect cut", async () => {
    const setup = {
      ...state,
      status: "setup" as const,
      board: { ...state.board, dial: { index: 3, skullIndex: 5 } },
    };
    useGameStore.setState({
      gameId: 9,
      token: "guest-token",
      version: 0,
      gameState: null,
    });
    vi.mocked(api.getGameState).mockResolvedValue({
      gameId: 9,
      version: 0,
      state: setup,
    });
    await useGameStore.getState().fetchGameState();
    expect(useGameStore.getState().actionOutcome).toBeNull();
    expect(useGameStore.getState().actionMessage).toBeNull();
  });
  afterEach(() => {
    useGameStore.getState().stopPolling();
  });

  it("shows the result instead of kicking out when the room reports the game just finished", async () => {
    useGameStore.setState({
      token: "guest-token",
      playerId: "p1",
      roomId: 7,
      roomCode: "ABCD12",
      gameId: 9,
      version: 10,
      screen: "game",
      error: null,
    });
    vi.mocked(api.getRoom).mockResolvedValue({
      ...room,
      gameType: "exploding-kittens",
      gameId: null,
    } as RoomDetails);
    vi.mocked(api.getGameState).mockResolvedValue({
      gameId: 9,
      gameType: "exploding-kittens",
      version: 11,
      state: { finished: true, winnerId: "p1" },
    } as never);
    await useGameStore.getState().fetchRoom();
    expect(useGameStore.getState()).toMatchObject({
      screen: "result",
      gameId: 9,
      error: null,
    });
  });

  it("shows the Bomb Busters loss when a poll sees the room before the final state", async () => {
    useGameStore.setState({
      token: "guest-token",
      playerId: "p1",
      roomId: 7,
      roomCode: "ABCD12",
      gameId: 9,
      gameType: "bombbusters",
      version: 10,
      gameState: state,
      screen: "game",
      error: null,
    });
    vi.mocked(api.getRoom).mockResolvedValue(room);
    vi.mocked(api.getGameState).mockResolvedValue({
      gameId: 9,
      version: 11,
      state: { ...state, status: "lost" },
    });
    // Polling gọi song song: getRoom (gameId rỗng) về trước state cuối.
    await Promise.all([
      useGameStore.getState().fetchRoom(),
      useGameStore.getState().fetchGameState(),
    ]);
    expect(useGameStore.getState()).toMatchObject({
      screen: "result",
      gameId: 9,
      error: null,
      actionOutcome: "exploded",
    });
  });

  it("still returns to the room when the game was really cancelled", async () => {
    useGameStore.setState({
      token: "guest-token",
      playerId: "p1",
      roomId: 7,
      roomCode: "ABCD12",
      gameId: 9,
      screen: "game",
    });
    vi.mocked(api.getRoom).mockResolvedValue(room);
    vi.mocked(api.getGameState).mockRejectedValue(
      new api.ApiError("GAME_NOT_FOUND", "GAME_NOT_FOUND", 404),
    );
    await useGameStore.getState().fetchRoom();
    expect(useGameStore.getState().screen).toBe("room");
  });

  it("restores a waiting room using the saved guest identity", async () => {
    saveSession(session);
    vi.mocked(api.getRoom).mockResolvedValue(room);
    await useGameStore.getState().restoreSession();
    expect(api.getRoom).toHaveBeenCalledWith("ABCD12", "guest-token");
    expect(useGameStore.getState()).toMatchObject({
      screen: "room",
      playerId: "p1",
      isHost: true,
      roomId: 7,
      recoveryStatus: "ready",
    });
    expect(api.getGameState).not.toHaveBeenCalled();
  });

  it("restores a game from the server after browser session storage is lost", async () => {
    saveSession(session);
    sessionStorage.clear();
    vi.mocked(api.getRoom).mockResolvedValue({ ...room, gameId: 9 });
    vi.mocked(api.getGameState).mockResolvedValue({
      gameId: 9,
      version: 4,
      state,
    });
    await useGameStore.getState().restoreSession();
    expect(useGameStore.getState()).toMatchObject({
      screen: "game",
      gameId: 9,
      version: 4,
      gameState: state,
    });
    expect(sessionStorage.getItem("bombbusters:character-deal:9:p1")).toBe(
      "done",
    );
    expect(localStorage.getItem("bombbusters:sessions:v1")).not.toContain(
      "skullIndex",
    );
  });

  it("keeps the session on a temporary network error and allows retry", async () => {
    saveSession(session);
    vi.mocked(api.getRoom)
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(room);
    await useGameStore.getState().restoreSession();
    expect(useGameStore.getState().recoveryStatus).toBe("offline");
    expect(readSessions()).toHaveLength(1);
    await useGameStore.getState().restoreSession();
    expect(useGameStore.getState().screen).toBe("room");
  });

  it("shows the room-closed notice when the host disbanded the room while offline", async () => {
    saveSession(session);
    vi.mocked(api.getRoom).mockRejectedValueOnce(
      new api.ApiError("missing", "ROOM_NOT_FOUND", 404),
    );
    await useGameStore.getState().restoreSession();
    expect(useGameStore.getState().recoveryStatus).toBe("ready");
    expect(useGameStore.getState().roomNotice).toEqual({
      code: "ABCD12",
      message: "Phòng đã giải tán hoặc bạn không còn trong phòng.",
    });
    expect(readSessions()).toHaveLength(0);
  });

  it("distinguishes a server failure from a network failure and retains the session", async () => {
    saveSession(session);
    vi.mocked(api.getRoom).mockRejectedValueOnce(
      new api.ApiError("database", "DATABASE_ERROR", 500),
    );
    await useGameStore.getState().restoreSession();
    expect(useGameStore.getState().recoveryStatus).toBe("server-error");
    expect(readSessions()).toHaveLength(1);
  });

  it("shows the connecting state while restoring an active game", async () => {
    saveSession(session);
    vi.mocked(api.getRoom).mockResolvedValue({ ...room, gameId: 9 });
    let finish!: (value: {
      gameId: number;
      version: number;
      state: GameProjection;
    }) => void;
    vi.mocked(api.getGameState).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const restoring = useGameStore.getState().restoreSession();
    await waitFor(() =>
      expect(useGameStore.getState().recoveryStatus).toBe("connecting"),
    );
    finish({ gameId: 9, version: 1, state });
    await restoring;
    expect(useGameStore.getState().screen).toBe("game");
  });

  it("removes an expired session and clears the active session when leaving", async () => {
    saveSession(session);
    vi.mocked(api.getRoom).mockRejectedValueOnce(
      new api.ApiError("expired", "UNAUTHENTICATED", 401),
    );
    await useGameStore.getState().restoreSession();
    expect(readSessions()).toHaveLength(0);
    saveSession(session);
    vi.mocked(api.getRoom).mockResolvedValue(room);
    await useGameStore.getState().restoreSession();
    vi.mocked(api.leaveRoom).mockResolvedValue();
    await useGameStore.getState().leaveRoom();
    expect(api.leaveRoom).toHaveBeenCalledWith("ABCD12", "guest-token");
    expect(readSessions()).toHaveLength(0);
  });

  it("keeps the session when leaving fails and clears it after the host disbands", async () => {
    saveSession(session);
    vi.mocked(api.getRoom).mockResolvedValue(room);
    await useGameStore.getState().restoreSession();
    vi.mocked(api.leaveRoom).mockRejectedValueOnce(new TypeError("offline"));
    await useGameStore.getState().leaveRoom();
    expect(readSessions()).toHaveLength(1);
    expect(useGameStore.getState().screen).toBe("room");
    vi.mocked(api.disbandRoom).mockResolvedValue();
    await useGameStore.getState().disbandRoom();
    expect(api.disbandRoom).toHaveBeenCalledWith("ABCD12", "guest-token");
    expect(readSessions()).toHaveLength(0);
    expect(useGameStore.getState().screen).toBe("lobby");
  });

  it("returns to the lobby if polling discovers that the room was disbanded", async () => {
    saveSession(session);
    vi.mocked(api.getRoom)
      .mockResolvedValueOnce(room)
      .mockRejectedValueOnce(
        new api.ApiError("missing", "ROOM_NOT_FOUND", 404),
      );
    await useGameStore.getState().restoreSession();
    await useGameStore.getState().fetchRoom();
    expect(useGameStore.getState().screen).toBe("lobby");
    expect(readSessions()).toHaveLength(0);
  });

  it("removes an inactive room and displays the closure notice", async () => {
    saveSession(session);
    clearTabSession();
    vi.mocked(api.getRoom).mockRejectedValueOnce(
      new api.ApiError("expired", "ROOM_EXPIRED", 410),
    );
    await useGameStore.getState().restoreSession();
    expect(readSessions()).toHaveLength(0);
    expect(useGameStore.getState().recoveryStatus).toBe("ready");
    expect(useGameStore.getState().roomNotice).toEqual({
      code: "ABCD12",
      message: "Phòng đã bị giải tán do không hoạt động trong một thời gian",
    });
  });

  it("keeps saved sessions if checking them fails due to network trouble", async () => {
    saveSession(session);
    clearTabSession();
    vi.mocked(api.getRoom).mockRejectedValueOnce(new TypeError("offline"));
    await useGameStore.getState().restoreSession();
    expect(readSessions()).toHaveLength(1);
    expect(useGameStore.getState().recoveryStatus).toBe("offline");
  });

  it("keeps only one room session when saving in another tab", () => {
    saveSession(session);
    clearTabSession();
    saveSession({
      ...session,
      roomId: 8,
      roomCode: "NEW123",
      token: "other-token",
    });
    expect(readSessions()).toHaveLength(1);
    expect(readSessions()[0].roomCode).toBe("NEW123");
  });

  it("leaves older legacy sessions and automatically restores the latest one", async () => {
    const old = {
      ...session,
      id: "old",
      token: "old-token",
      roomId: 8,
      roomCode: "OLD123",
    };
    const latest = { ...session, id: "latest" };
    localStorage.setItem(
      "bombbusters:sessions:v1",
      JSON.stringify([old, latest]),
    );
    vi.mocked(api.leaveRoom).mockResolvedValue();
    vi.mocked(api.getRoom).mockResolvedValue(room);
    await useGameStore.getState().restoreSession();
    expect(api.leaveRoom).toHaveBeenCalledWith("OLD123", "old-token");
    expect(readSessions()).toEqual([{ ...latest, gameType: "bombbusters" }]);
    expect(useGameStore.getState().screen).toBe("room");
  });

  it("returns to the existing room instead of blocking at the lobby", async () => {
    saveSession(session);
    vi.mocked(api.getRoom).mockResolvedValue(room);
    await useGameStore.getState().createRoom("An");
    expect(useGameStore.getState()).toMatchObject({
      screen: "room",
      roomCode: "ABCD12",
      isLoading: false,
    });
  });

  it("shows the closed-room notice when a saved room has expired", async () => {
    saveSession(session);
    vi.mocked(api.getRoom).mockRejectedValueOnce(
      new api.ApiError("expired", "ROOM_EXPIRED", 410),
    );
    await useGameStore.getState().joinRoom("NEW123", "An");
    expect(readSessions()).toHaveLength(0);
    expect(useGameStore.getState().roomNotice?.code).toBe("ABCD12");
    expect(useGameStore.getState().isLoading).toBe(false);
  });

  it("retains the saved session and offers a retry when the server is offline", async () => {
    saveSession(session);
    vi.mocked(api.getRoom).mockRejectedValueOnce(new TypeError("offline"));
    await useGameStore.getState().createRoom("An");
    expect(readSessions()).toHaveLength(1);
    expect(useGameStore.getState().recoveryStatus).toBe("offline");
  });
});

describe("joining a room", () => {
  it("tells the player the room is already playing", async () => {
    localStorage.clear();
    sessionStorage.clear();
    useGameStore.setState({ screen: "lobby", error: null, isLoading: false });
    vi.mocked(api.joinRoom).mockRejectedValueOnce(
      new api.ApiError("GAME_ALREADY_STARTED", "GAME_ALREADY_STARTED", 409),
    );
    await expect(
      useGameStore.getState().joinRoom("ABC123", "An"),
    ).rejects.toThrow();
    expect(useGameStore.getState().error).toBe(
      "Phòng đang chơi, vui lòng thử lại sau!",
    );
    expect(useGameStore.getState().screen).not.toBe("room");
  });
});
