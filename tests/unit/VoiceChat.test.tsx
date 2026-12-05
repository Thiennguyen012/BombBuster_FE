import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  config: vi.fn(),
  signal: vi.fn(),
  disconnect: vi.fn(),
  subscribe: vi.fn(),
  listener: undefined as ((signal: unknown) => void) | undefined,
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
  getVoiceConfig: mocks.config,
  sendVoiceSignal: mocks.signal,
  sendVoicePresence: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../../lib/echo", () => ({
  createEcho: () => ({
    private: () => ({
      listen: (_event: string, callback: (signal: unknown) => void) => ({
        subscribed: (fn: () => void) => {
          mocks.listener = callback;
          mocks.subscribe();
          fn();
        },
      }),
    }),
    connector: { onConnectionChange: vi.fn() },
    disconnect: mocks.disconnect,
  }),
}));

import VoiceChat from "../../components/VoiceChat";
import { useGameStore } from "../../store/gameStore";

describe("voice chat", () => {
  const stop = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listener = undefined;
    mocks.config.mockResolvedValue({
      iceServers: [{ urls: ["turn:example.test"] }],
    });
    mocks.signal.mockResolvedValue(undefined);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop }],
          getAudioTracks: () => [],
        }),
      },
    });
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

  it("requests the microphone only when joining and stops it when leaving", async () => {
    render(<VoiceChat />);
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Vào voice/ }));
    await waitFor(() =>
      expect(screen.getByText("Voice · 1 người")).toBeInTheDocument(),
    );
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Rời voice" }));
    expect(stop).toHaveBeenCalledOnce();
    expect(mocks.disconnect).toHaveBeenCalledOnce();
  });

  it("does not request the microphone if TURN is not configured", async () => {
    const { ApiError } = await import("../../lib/api");
    mocks.config.mockRejectedValue(
      new ApiError("Unavailable", "VOICE_NOT_CONFIGURED", 503),
    );
    render(<VoiceChat />);
    fireEvent.click(screen.getByRole("button", { name: /Vào voice/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "chưa được cấu hình",
    );
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });

  it("only creates relay connections and removes ICE candidates from SDP", async () => {
    const created: Array<{
      onicecandidate: ((event: unknown) => void) | null;
    }> = [];
    const peer = vi.fn().mockImplementation(function () {
      const connection = {
        signalingState: "stable",
        localDescription: null,
        onicecandidate: null as ((event: unknown) => void) | null,
        addTrack: vi.fn(),
        close: vi.fn(),
        createOffer: vi.fn().mockResolvedValue({
          type: "offer",
          sdp: "v=0\r\na=candidate:private typ host\r\na=sendrecv\r\n",
        }),
        setLocalDescription: vi.fn().mockResolvedValue(undefined),
      };
      created.push(connection);
      return connection;
    });
    vi.stubGlobal("RTCPeerConnection", peer);
    const current = useGameStore.getState().room!;
    useGameStore.setState({
      room: {
        ...current,
        players: [
          ...current.players,
          { id: "2", nickname: "Bình", ready: false },
        ],
      },
    });
    render(<VoiceChat />);
    fireEvent.click(screen.getByRole("button", { name: /Vào voice/ }));
    await waitFor(() => expect(mocks.listener).toBeDefined());
    mocks.listener?.({ roomId: 7, sender: "2", type: "ready" });
    await waitFor(() =>
      expect(mocks.signal).toHaveBeenCalledWith(
        "ABC123",
        "token",
        expect.objectContaining({
          recipient: "2",
          type: "offer",
          sdp: expect.not.stringContaining("candidate"),
        }),
      ),
    );
    expect(peer).toHaveBeenCalledWith(
      expect.objectContaining({ iceTransportPolicy: "relay" }),
    );
    created[0].onicecandidate?.({
      candidate: { candidate: "candidate:1 typ host 192.168.0.1" },
    });
    expect(mocks.signal).not.toHaveBeenCalledWith(
      "ABC123",
      "token",
      expect.objectContaining({ type: "candidate" }),
    );
    vi.unstubAllGlobals();
  });

  it("retries discovery for peers that did not connect and stops after leaving voice", async () => {
    const intervals = vi.spyOn(globalThis, "setInterval");
    const room = useGameStore.getState().room!;
    useGameStore.setState({
      room: {
        ...room,
        players: [...room.players, { id: "2", nickname: "Bình", ready: false }],
      },
    });
    render(<VoiceChat />);
    fireEvent.click(screen.getByRole("button", { name: /Vào voice/ }));
    await waitFor(() =>
      expect(screen.getByText("Voice · 1 người")).toBeInTheDocument(),
    );
    const retry = intervals.mock.calls.find(([, delay]) => delay === 8000)?.[0];
    expect(retry).toBeTypeOf("function");
    mocks.signal.mockClear();
    (retry as () => void)();
    expect(mocks.signal).toHaveBeenCalledWith("ABC123", "token", {
      recipient: "2",
      type: "hello",
    });
    fireEvent.click(screen.getByRole("button", { name: "Rời voice" }));
    mocks.signal.mockClear();
    (retry as () => void)();
    expect(mocks.signal).not.toHaveBeenCalled();
    intervals.mockRestore();
  });

  it("retransmits a pending offer and relay candidates when a peer retries", async () => {
    const connection = {
      signalingState: "have-local-offer",
      localDescription: {
        type: "offer",
        sdp: "v=0\r\na=candidate:private typ host\r\n",
      },
      onicecandidate: null as ((event: unknown) => void) | null,
      addTrack: vi.fn(),
      close: vi.fn(),
    };
    vi.stubGlobal(
      "RTCPeerConnection",
      vi.fn().mockImplementation(function () {
        return connection;
      }),
    );
    const room = useGameStore.getState().room!;
    useGameStore.setState({
      room: {
        ...room,
        players: [...room.players, { id: "2", nickname: "Bình", ready: false }],
      },
    });
    render(<VoiceChat />);
    fireEvent.click(screen.getByRole("button", { name: /Vào voice/ }));
    await waitFor(() => expect(mocks.listener).toBeDefined());
    mocks.listener?.({ roomId: 7, sender: "2", type: "ready" });
    await waitFor(() =>
      expect(mocks.signal).toHaveBeenCalledWith(
        "ABC123",
        "token",
        expect.objectContaining({
          recipient: "2",
          type: "offer",
          sdp: "v=0\r\n",
        }),
      ),
    );
    connection.onicecandidate?.({
      candidate: {
        candidate:
          "candidate:1 1 udp 1 203.0.113.1 4000 typ relay raddr 192.168.1.2 rport 1234",
        sdpMid: "0",
        sdpMLineIndex: 0,
      },
    });
    mocks.signal.mockClear();
    mocks.listener?.({ roomId: 7, sender: "2", type: "ready" });
    await waitFor(() =>
      expect(mocks.signal).toHaveBeenCalledWith(
        "ABC123",
        "token",
        expect.objectContaining({
          type: "candidate",
          candidate: expect.stringContaining("raddr 0.0.0.0 rport 0"),
        }),
      ),
    );
  });

  it("retransmits the answer when a repeated offer arrives after relay candidates", async () => {
    const setRemoteDescription = vi.fn();
    vi.stubGlobal(
      "RTCPeerConnection",
      vi.fn().mockImplementation(function () {
        return {
          connectionState: "connecting",
          signalingState: "stable",
          remoteDescription: {
            type: "offer",
            sdp: "v=0\r\na=sendrecv\r\na=candidate:1 typ relay\r\n",
          },
          localDescription: { type: "answer", sdp: "v=0\r\na=sendrecv\r\n" },
          addTrack: vi.fn(),
          close: vi.fn(),
          setRemoteDescription,
        };
      }),
    );
    const room = useGameStore.getState().room!;
    useGameStore.setState({
      room: {
        ...room,
        players: [...room.players, { id: "2", nickname: "Bình", ready: false }],
      },
    });
    render(<VoiceChat />);
    fireEvent.click(screen.getByRole("button", { name: /Vào voice/ }));
    await waitFor(() => expect(mocks.listener).toBeDefined());
    mocks.listener?.({
      roomId: 7,
      sender: "2",
      type: "offer",
      sdp: "v=0\r\na=sendrecv",
    });
    await waitFor(() =>
      expect(mocks.signal).toHaveBeenCalledWith(
        "ABC123",
        "token",
        expect.objectContaining({ recipient: "2", type: "answer" }),
      ),
    );
    expect(setRemoteDescription).not.toHaveBeenCalled();
  });

  it.each(["offer", "answer"] as const)(
    "restores the final line ending of a received %s",
    async (type) => {
      const setRemoteDescription = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal(
        "RTCPeerConnection",
        vi.fn().mockImplementation(function () {
          return {
            addTrack: vi.fn(),
            close: vi.fn(),
            setRemoteDescription,
            createAnswer: vi
              .fn()
              .mockResolvedValue({ type: "answer", sdp: "v=0\r\n" }),
            setLocalDescription: vi.fn().mockResolvedValue(undefined),
          };
        }),
      );
      const room = useGameStore.getState().room!;
      useGameStore.setState({
        room: {
          ...room,
          players: [
            ...room.players,
            { id: "2", nickname: "Bình", ready: false },
          ],
        },
      });
      render(<VoiceChat />);
      fireEvent.click(screen.getByRole("button", { name: /Vào voice/ }));
      await waitFor(() => expect(mocks.listener).toBeDefined());
      mocks.listener?.({
        roomId: 7,
        sender: "2",
        type,
        sdp: "v=0\r\na=sendrecv",
      });
      await waitFor(() =>
        expect(setRemoteDescription).toHaveBeenCalledWith({
          type,
          sdp: "v=0\r\na=sendrecv\r\n",
        }),
      );
    },
  );
});
