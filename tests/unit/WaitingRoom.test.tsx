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
});
