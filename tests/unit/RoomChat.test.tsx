import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  send: vi.fn(),
  listener: undefined as ((value: unknown) => void) | undefined,
  voiceListener: undefined as ((value: unknown) => void) | undefined,
  disconnect: vi.fn(),
}));
vi.mock("../../lib/api", () => ({
  getRoomMessages: mocks.get,
  sendRoomMessage: mocks.send,
}));
vi.mock("../../lib/echo", () => ({
  createEcho: () => ({
    private: () => {
      const channel = {
        listen: (event: string, callback: (value: unknown) => void) => {
          if (event === ".chat.message") mocks.listener = callback;
          if (event === ".voice.presence") mocks.voiceListener = callback;
          return channel;
        },
        subscribed: () => {},
      };
      return channel;
    },
    disconnect: mocks.disconnect,
  }),
}));

import RoomChat from "../../components/RoomChat";
import { useGameStore } from "../../store/gameStore";

describe("room chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listener = undefined;
    mocks.voiceListener = undefined;
    mocks.get.mockResolvedValue({ messages: [] });
    mocks.send.mockImplementation(async (_code, _token, text) => ({
      message: {
        id: 1,
        senderId: "1",
        nickname: "An",
        text,
        createdAt: "2026-01-01",
      },
    }));
    useGameStore.setState({
      roomCode: "ABC123",
      roomId: 7,
      playerId: "1",
      token: "token",
      screen: "game",
    });
  });
  afterEach(cleanup);

  it("sends a message and displays it once even if broadcast also arrives", async () => {
    render(<RoomChat />);
    fireEvent.click(screen.getByRole("button", { name: "Mở chat" }));
    fireEvent.change(screen.getByLabelText("Nhập tin nhắn"), {
      target: { value: "Chào bạn" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Gửi tin nhắn" }));
    await waitFor(() =>
      expect(screen.getByText("Chào bạn")).toBeInTheDocument(),
    );
    expect(mocks.send).toHaveBeenCalledWith("ABC123", "token", "Chào bạn");
    expect(
      screen.getByText("Không tiết lộ dây trong tay", { exact: false }),
    ).toBeInTheDocument();
  });

  it("shows unread count for a teammate message and disconnects on unmount", async () => {
    const { unmount } = render(<RoomChat />);
    await waitFor(() => expect(mocks.listener).toBeDefined());
    const { act } = await import("@testing-library/react");
    act(() =>
      mocks.listener?.({
        roomId: 7,
        message: {
          id: 2,
          senderId: "2",
          nickname: "Bình",
          text: "Sẵn sàng",
          createdAt: "2026-01-01",
        },
      }),
    );
    expect(screen.getByText("1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mở chat" }));
    expect(screen.getByText("Sẵn sàng")).toBeInTheDocument();
    unmount();
    expect(mocks.disconnect).toHaveBeenCalledOnce();
  });

  it("tracks voice indicators for the current room only", async () => {
    const { useVoicePresence } = await import("../../store/voicePresence");
    const { act } = await import("@testing-library/react");
    render(<RoomChat />);
    await waitFor(() => expect(mocks.voiceListener).toBeDefined());
    act(() =>
      mocks.voiceListener?.({ roomId: 8, playerId: "2", state: "speaking" }),
    );
    expect(useVoicePresence.getState().players["2"]).toBeUndefined();
    act(() =>
      mocks.voiceListener?.({ roomId: 7, playerId: "2", state: "speaking" }),
    );
    expect(useVoicePresence.getState().players["2"].state).toBe("speaking");
  });
});
