import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameProjection } from "../../types/game";

const realtime = vi.hoisted(() => {
  const channels = new Map<
    string,
    {
      callbacks: Map<string, (payload: unknown) => void>;
      onSubscribed?: () => void;
    }
  >();
  let onConnection: ((status: string) => void) | undefined;
  const echo = {
    private: vi.fn((name: string) => {
      const state = {
        callbacks: new Map<string, (payload: unknown) => void>(),
        onSubscribed: undefined as (() => void) | undefined,
      };
      channels.set(name, state);
      const channel = {
        listen: vi.fn((event: string, callback: (payload: unknown) => void) => {
          state.callbacks.set(event, callback);
          return channel;
        }),
        subscribed: vi.fn((callback: () => void) => {
          state.onSubscribed = callback;
          return channel;
        }),
      };
      return channel;
    }),
    connector: {
      onConnectionChange: vi.fn((callback: (status: string) => void) => {
        onConnection = callback;
        return () => {};
      }),
    },
    disconnect: vi.fn(),
  };
  return {
    channels,
    echo,
    connection: (status: string) => onConnection?.(status),
  };
});
vi.mock("../../lib/echo", () => ({ createEcho: () => realtime.echo }));

import { useGameStore } from "../../store/gameStore";

describe("realtime synchronization", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    realtime.channels.clear();
    realtime.echo.private.mockClear();
    useGameStore.setState({
      token: "token",
      playerId: "p1",
      roomId: 7,
      roomCode: "ABC123",
      gameId: 9,
      screen: "game",
      version: 0,
      echoInstance: null,
      pollingTimer: null,
      fetchGameState: vi.fn(async () => {}),
      fetchRoom: vi.fn(async () => {}),
    });
  });
  afterEach(() => {
    useGameStore.getState().leaveRoom();
    vi.useRealTimers();
  });

  it("uses the server event names, ignores stale projections, and falls back after disconnect", () => {
    useGameStore.getState().initRealtime();
    useGameStore.getState().initRealtime();
    expect(realtime.echo.private).toHaveBeenCalledTimes(2);
    const room = realtime.channels.get("rooms.7.players.p1")!;
    const game = realtime.channels.get("games.9.players.p1")!;
    expect(room.callbacks.has(".room.updated")).toBe(true);
    expect(game.callbacks.has(".game.updated")).toBe(true);
    game.onSubscribed?.();
    expect(useGameStore.getState().fetchGameState).toHaveBeenCalledTimes(1);
    const state = { status: "playing" } as GameProjection;
    game.callbacks.get(".game.updated")?.({ gameId: 9, version: 2, state });
    expect(useGameStore.getState().version).toBe(2);
    game.callbacks.get(".game.updated")?.({
      gameId: 9,
      version: 1,
      state: { status: "lost" },
    });
    expect(useGameStore.getState().gameState?.status).toBe("playing");
    realtime.connection("disconnected");
    vi.advanceTimersByTime(1500);
    expect(useGameStore.getState().fetchGameState).toHaveBeenCalledTimes(2);
  });

  it("returns remaining players to the room with a notice when a player leaves", () => {
    useGameStore.setState({ roomId: 8 });
    useGameStore.getState().initRealtime();
    realtime.channels
      .get("rooms.8.players.p1")!
      .callbacks.get(".room.updated")?.({
      roomId: 8,
      gameId: null,
      gameCancelledReason: "PLAYER_LEFT",
    });
    expect(useGameStore.getState().screen).toBe("room");
    expect(useGameStore.getState().error).toBe(
      "Ván đấu đã bị hủy vì có người chơi rời phòng.",
    );
  });
});
