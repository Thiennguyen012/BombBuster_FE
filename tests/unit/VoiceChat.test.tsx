import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  presence: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  microphone: vi.fn(),
  startAudio: vi.fn(),
  room: null as {
    remoteParticipants: Map<string, unknown>;
    listeners: Record<string, (...args: never[]) => void>;
  } | null,
}));
vi.mock("../../lib/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      public code: string,
    ) {
      super(message);
    }
  },
  getVoiceSession: mocks.session,
  sendVoicePresence: mocks.presence,
}));
vi.mock("livekit-client", () => {
  class Room {
    remoteParticipants = new Map();
    listeners: Record<string, (...args: never[]) => void> = {};
    localParticipant = {
      setMicrophoneEnabled: mocks.microphone,
      isMicrophoneEnabled: true,
      isSpeaking: false,
    };
    connect = mocks.connect;
    disconnect = mocks.disconnect;
    startAudio = mocks.startAudio;
    constructor() {
      mocks.room = this;
    }
    on(event: string, callback: (...args: never[]) => void) {
      this.listeners[event] = callback;
      return this;
    }
    removeAllListeners() {
      this.listeners = {};
    }
  }
  return {
    Room,
    Track: { Kind: { Audio: "audio" } },
    RoomEvent: {
      ParticipantConnected: "connected",
      ParticipantDisconnected: "disconnectedParticipant",
      TrackSubscribed: "track",
      TrackUnsubscribed: "untrack",
      Reconnecting: "reconnecting",
      Reconnected: "reconnected",
      Disconnected: "disconnected",
    },
  };
});
import VoiceChat from "../../components/VoiceChat";
import { useGameStore } from "../../store/gameStore";

describe("shared voice room", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.room = null;
    mocks.session.mockResolvedValue({
      url: "wss://voice.example.test",
      token: "signed",
    });
    mocks.connect.mockResolvedValue(undefined);
    mocks.disconnect.mockResolvedValue(undefined);
    mocks.microphone.mockResolvedValue(undefined);
    mocks.presence.mockResolvedValue(undefined);
    mocks.startAudio.mockResolvedValue(undefined);
    useGameStore.setState({
      roomCode: "ABC123",
      roomId: 7,
      playerId: "1",
      token: "token",
      room: {
        roomId: 7,
        code: "ABC123",
        hostId: "1",
        gameId: null,
        players: [{ id: "1", nickname: "An", ready: false }],
      },
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  it("joins the room issued by the server and counts actual participants", async () => {
    render(<VoiceChat />);
    expect(mocks.session).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Vào voice" }));
    expect(await screen.findByText("Voice · 1 người")).toBeInTheDocument();
    expect(mocks.connect).toHaveBeenCalledWith(
      "wss://voice.example.test",
      "signed",
    );
    expect(mocks.microphone).toHaveBeenCalledWith(true);
    act(() => {
      mocks.room!.remoteParticipants.set("2", {});
      mocks.room!.remoteParticipants.set("3", {});
      mocks.room!.listeners.connected();
    });
    expect(screen.getByText("Voice · 3 người")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tắt mic" }));
    await waitFor(() => expect(mocks.microphone).toHaveBeenCalledWith(false));
    fireEvent.click(screen.getByRole("button", { name: "Rời voice" }));
    expect(mocks.disconnect).toHaveBeenCalled();
  });
  it("shows a configuration error without connecting or opening the microphone", async () => {
    const { ApiError } = await import("../../lib/api");
    mocks.session.mockRejectedValue(
      new ApiError("Unavailable", "VOICE_NOT_CONFIGURED", 503),
    );
    render(<VoiceChat />);
    fireEvent.click(screen.getByRole("button", { name: "Vào voice" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "chưa được cấu hình",
    );
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(mocks.microphone).not.toHaveBeenCalled();
  });
  it("cleans up if the user leaves while a connection is pending", async () => {
    let resolve!: () => void;
    mocks.connect.mockImplementation(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    render(<VoiceChat />);
    fireEvent.click(screen.getByRole("button", { name: "Vào voice" }));
    await waitFor(() => expect(mocks.connect).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Rời voice" }));
    await act(async () => {
      resolve();
      await Promise.resolve();
    });
    expect(mocks.microphone).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Vào voice" }),
    ).toBeInTheDocument();
  });
  it("shows reconnection and restores the room count", async () => {
    render(<VoiceChat />);
    fireEvent.click(screen.getByRole("button", { name: "Vào voice" }));
    await screen.findByText("Voice · 1 người");
    act(() => mocks.room!.listeners.reconnecting());
    expect(screen.getByText("Đang kết nối lại voice...")).toBeInTheDocument();
    act(() => {
      mocks.room!.remoteParticipants.set("2", {});
      mocks.room!.listeners.reconnected();
    });
    expect(screen.getByText("Voice · 2 người")).toBeInTheDocument();
  });

  it("plays incoming audio and detaches it when the participant leaves", async () => {
    const audio = document.createElement("audio");
    audio.play = vi.fn().mockResolvedValue(undefined);
    const track = {
      kind: "audio",
      attach: vi.fn(() => audio),
      detach: vi.fn(() => [audio]),
    };
    render(<VoiceChat />);
    fireEvent.click(screen.getByRole("button", { name: "Vào voice" }));
    await screen.findByText("Voice · 1 người");
    act(() =>
      (mocks.room!.listeners.track as unknown as (track: unknown) => void)(
        track,
      ),
    );
    expect(audio.isConnected).toBe(true);
    expect(audio.play).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tắt tai nghe" }));
    expect(audio.muted).toBe(true);
    act(() =>
      (mocks.room!.listeners.untrack as unknown as (track: unknown) => void)(
        track,
      ),
    );
    expect(audio.isConnected).toBe(false);
  });
});
