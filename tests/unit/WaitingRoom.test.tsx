import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import WaitingRoom from "../../components/WaitingRoom";
import { useGameStore } from "../../store/gameStore";
import { useVoicePresence } from "../../store/voicePresence";

describe("WaitingRoom Component", () => {
  const toggleReadyMock = vi.fn().mockResolvedValue(undefined);
  const startGameMock = vi.fn().mockResolvedValue(undefined);
  const selectRoomMissionMock = vi.fn().mockResolvedValue(undefined);
  const kickPlayerMock = vi.fn().mockResolvedValue(undefined);
  const transferHostMock = vi.fn().mockResolvedValue(undefined);
  const disbandRoomMock = vi.fn().mockResolvedValue(undefined);
  const leaveRoomMock = vi.fn().mockResolvedValue(undefined);
  const fetchMissionsMock = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    useVoicePresence.getState().clear();
    useGameStore.setState({
      roomCode: "K7QX",
      playerId: "p1",
      isHost: true,
      room: {
        roomId: 1,
        code: "K7QX",
        hostId: "p1",
        selectedMission: "sandbox",
        readyCountdownEndsAt: null,
        players: [
          { id: "p1", nickname: "Bình", ready: false },
          { id: "p2", nickname: "An", ready: true },
          { id: "p3", nickname: "Chi", ready: true },
        ],
        gameId: null,
      },
      selectedMission: "sandbox",
      toggleReady: toggleReadyMock,
      startGame: startGameMock,
      selectRoomMission: selectRoomMissionMock,
      kickPlayer: kickPlayerMock,
      transferHost: transferHostMock,
      disbandRoom: disbandRoomMock,
      leaveRoom: leaveRoomMock,
      fetchMissions: fetchMissionsMock,
    });
  });

  it("shows voice states and highlights the speaking player", () => {
    useVoicePresence.getState().update("p2", "speaking");
    useVoicePresence.getState().update("p3", "muted");
    render(<WaitingRoom />);
    expect(
      screen.getByRole("img", { name: "Bình: chưa tham gia voice" }),
    ).toHaveClass("voice-indicator-off");
    expect(screen.getByRole("img", { name: "An: đang nói" })).toHaveClass(
      "voice-indicator-speaking",
    );
    expect(
      screen.getByText("A", { selector: ".voice-avatar-speaking" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Chi: đã tắt mic" })).toHaveClass(
      "voice-indicator-muted",
    );
  });

  it("renders room code, players, ready count, and mission details", () => {
    render(<WaitingRoom />);
    expect(screen.getByTestId("room-code")).toHaveTextContent("K 7 Q X");
    expect(screen.getByTestId("player-count")).toHaveTextContent("3/5");
    expect(screen.getByTestId("ready-count")).toHaveAttribute(
      "aria-label",
      "2/3 người chơi sẵn sàng",
    );
    expect(screen.getByText("Bình")).toBeInTheDocument();
    expect(screen.getByText("An")).toBeInTheDocument();
    expect(screen.getByText("Chi")).toBeInTheDocument();
    expect(screen.getByTestId("player-ready-p1")).toHaveAttribute(
      "aria-label",
      "Bình: Chưa sẵn sàng",
    );
    expect(screen.getByTestId("player-ready-p1")).toHaveClass("text-slate-600");
    expect(screen.getByTestId("player-ready-p2")).toHaveAttribute(
      "aria-label",
      "An: Sẵn sàng",
    );
    expect(screen.getByTestId("player-ready-p2")).toHaveClass(
      "text-emerald-400",
    );
    expect(screen.getByTestId("mission-title")).toHaveTextContent("Sandbox");
    expect(screen.getByText("×48")).toBeInTheDocument();
  });

  it("requires host to manually confirm starting the game once all players are ready", () => {
    render(<WaitingRoom />);
    const readyBtn = screen.getByRole("button", { name: /SẴN SÀNG/i });
    fireEvent.click(readyBtn);
    expect(toggleReadyMock).toHaveBeenCalledWith(true);

    act(() => {
      useGameStore.setState({
        room: {
          roomId: 1,
          code: "K7QX",
          hostId: "p1",
          selectedMission: "sandbox",
          readyCountdownEndsAt: null,
          players: [
            { id: "p1", nickname: "Bình", ready: true },
            { id: "p2", nickname: "An", ready: true },
            { id: "p3", nickname: "Chi", ready: true },
          ],
          gameId: null,
        },
      });
    });

    const confirmStartBtn = screen.getByRole("button", {
      name: /VÀO GAME/i,
    });
    fireEvent.click(confirmStartBtn);
    expect(startGameMock).toHaveBeenCalled();

    const cancelBtn = screen.getByRole("button", { name: /Hủy sẵn sàng/i });
    fireEvent.click(cancelBtn);
    expect(toggleReadyMock).toHaveBeenCalledWith(false);
  });

  it("allows host to open disband confirmation modal and confirm disband", () => {
    render(<WaitingRoom />);
    fireEvent.click(screen.getByRole("button", { name: /Giải tán phòng/i }));
    expect(screen.getByText("Giải tán phòng?")).toBeInTheDocument();
    expect(
      screen.getByText("Mọi người chơi sẽ bị đưa ra khỏi phòng."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Giải tán$/i }));
    expect(disbandRoomMock).toHaveBeenCalled();
  });

  it("shows leave button and hides 3-dot menu for non-host", () => {
    useGameStore.setState({ isHost: false });
    render(<WaitingRoom />);
    expect(screen.getByText(/Chỉ chủ phòng chọn/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Giải tán phòng/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Tùy chọn cho An/i }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Rời phòng/i }));
    expect(leaveRoomMock).toHaveBeenCalled();
  });

  it("opens 3-dot vertical menu for host to transfer host or kick another player", () => {
    render(<WaitingRoom />);
    fireEvent.click(screen.getByRole("button", { name: /Tùy chọn cho An/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Kick khỏi phòng/i }));
    expect(screen.getByText("Kick An?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Kick$/i }));
    expect(kickPlayerMock).toHaveBeenCalledWith("p2");

    fireEvent.click(screen.getByRole("button", { name: /Tùy chọn cho Chi/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Trao quyền host/i }));
    expect(screen.getByText("Trao quyền chủ phòng?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Trao quyền$/i }));
    expect(transferHostMock).toHaveBeenCalledWith("p3");
  });

  it("opens a share dialog with an invite link that opens the game lobby with the room code", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    useGameStore.setState({ gameType: "bombbusters" });
    render(<WaitingRoom />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("share-room-link"));
    });
    const link = `${window.location.origin}/bomb-buster?room=K7QX`;
    expect(screen.getByTestId("share-modal")).toBeInTheDocument();
    expect(screen.getByTestId("share-url")).toHaveValue(link);
    await act(async () => {
      fireEvent.click(screen.getByTestId("copy-share-url"));
    });
    expect(writeText).toHaveBeenCalledWith(link);
    expect(screen.getByTestId("copy-share-url")).toHaveTextContent(
      "Đã sao chép",
    );
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByTestId("share-modal")).not.toBeInTheDocument();
  });

  it("splits settings into game and room tabs and lets the host lock the room", async () => {
    const setRoomPassword = vi.fn().mockImplementation(async () => {
      const room = useGameStore.getState().room!;
      useGameStore.setState({ room: { ...room, locked: true } });
      return true;
    });
    useGameStore.setState({ setRoomPassword });
    render(<WaitingRoom />);
    expect(screen.getByTestId("settings-tab-game")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByTestId("mission-title")).toBeInTheDocument();
    expect(screen.getByTestId("settings-pane-room")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    fireEvent.click(screen.getByTestId("settings-tab-room"));
    // Cả hai tab vẫn nằm trong khung (để giữ chiều cao), tab không chọn bị ẩn.
    expect(screen.getByTestId("settings-pane-game")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(screen.getByTestId("settings-pane-game")).toHaveClass("invisible");
    expect(screen.getByTestId("settings-pane-room")).toHaveAttribute(
      "aria-hidden",
      "false",
    );
    expect(screen.getByTestId("room-lock-status")).toHaveTextContent(
      "Phòng đang mở",
    );
    const submit = screen.getByTestId("room-lock-submit");
    fireEvent.change(screen.getByTestId("room-password-input"), {
      target: { value: "ab" },
    });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByTestId("room-password-input"), {
      target: { value: "meo123" },
    });
    await act(async () => {
      fireEvent.click(submit);
    });
    expect(setRoomPassword).toHaveBeenCalledWith("meo123");
    expect(screen.getByTestId("room-lock-status")).toHaveTextContent(
      "Phòng đang khóa",
    );
    expect(screen.getByTestId("room-locked-badge")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByTestId("room-unlock"));
    });
    expect(setRoomPassword).toHaveBeenLastCalledWith(null);
  });

  it("lets a player rename themselves by clicking their name and pressing Enter", async () => {
    const renameSelf = vi.fn().mockImplementation(async (name: string) => {
      const room = useGameStore.getState().room!;
      useGameStore.setState({
        room: {
          ...room,
          players: room.players.map((p) =>
            p.id === "p1" ? { ...p, nickname: name } : p,
          ),
        },
      });
      return true;
    });
    useGameStore.setState({ renameSelf });
    render(<WaitingRoom />);
    // Chỉ tên của mình mới sửa được.
    expect(screen.getAllByTestId("rename-trigger")).toHaveLength(1);
    fireEvent.click(screen.getByTestId("rename-trigger"));
    const input = screen.getByTestId("rename-input");
    expect(input).toHaveValue("Bình");
    fireEvent.change(input, { target: { value: "Mèo" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(renameSelf).not.toHaveBeenCalled();
    expect(screen.getByTestId("rename-trigger")).toHaveTextContent("Bình");

    fireEvent.click(screen.getByTestId("rename-trigger"));
    fireEvent.change(screen.getByTestId("rename-input"), {
      target: { value: "  Mèo Mun " },
    });
    await act(async () => {
      fireEvent.keyDown(screen.getByTestId("rename-input"), { key: "Enter" });
    });
    expect(renameSelf).toHaveBeenCalledWith("Mèo Mun");
    expect(screen.queryByTestId("rename-input")).toBeNull();
    expect(screen.getByTestId("rename-trigger")).toHaveTextContent("Mèo Mun");
  });

  it("shows the lock state read-only to other players", () => {
    const room = useGameStore.getState().room!;
    useGameStore.setState({ isHost: false, room: { ...room, locked: true } });
    render(<WaitingRoom />);
    fireEvent.click(screen.getByTestId("settings-tab-room"));
    expect(screen.getByTestId("room-lock-status")).toHaveTextContent(
      "Phòng đang khóa",
    );
    expect(screen.queryByTestId("room-password-input")).toBeNull();
    expect(screen.getByText("Chỉ chủ phòng chỉnh được")).toBeInTheDocument();
  });

  it("opens the system share sheet on touch devices instead of the dialog", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", {
      value: share,
      configurable: true,
    });
    Object.defineProperty(window, "matchMedia", {
      value: (query: string) => ({ matches: query === "(pointer: coarse)" }),
      configurable: true,
    });
    useGameStore.setState({ gameType: "bombbusters" });
    render(<WaitingRoom />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("share-room-link"));
    });
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({
        url: `${window.location.origin}/bomb-buster?room=K7QX`,
      }),
    );
    expect(screen.queryByTestId("share-modal")).not.toBeInTheDocument();
    // @ts-expect-error dọn matchMedia giả cho các test sau
    delete window.matchMedia;
    // @ts-expect-error dọn navigator.share giả cho các test sau
    delete navigator.share;
  });
});
