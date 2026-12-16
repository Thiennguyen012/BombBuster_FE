import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

vi.mock("../../lib/avatars", () => {
  const AVATARS = [
    { id: "meo-cam", file: "meo-cam.png", name: "Mèo cam" },
    { id: "robot-01", file: "Robot 01.webp", name: "Rô-bốt" },
  ];
  return {
    AVATARS,
    avatarName: (id?: string | null) =>
      AVATARS.find((x) => x.id === id)?.name ?? null,
    avatarUrl: (id?: string | null) => {
      const a = AVATARS.find((x) => x.id === id);
      return a ? `/avatars/${encodeURIComponent(a.file)}` : null;
    },
  };
});

import WaitingRoom from "../../components/WaitingRoom";
import { useGameStore } from "../../store/gameStore";

describe("Avatar picker in the waiting room", () => {
  const setAvatar = vi.fn(async (avatar: string | null) => {
    const room = useGameStore.getState().room!;
    useGameStore.setState({
      room: {
        ...room,
        players: room.players.map((p) =>
          p.id === "p1" ? { ...p, avatar } : p,
        ),
      },
    });
    return true;
  });

  beforeEach(() => {
    setAvatar.mockClear();
    useGameStore.setState({
      roomCode: "K7QX",
      playerId: "p1",
      isHost: true,
      gameType: "bombbusters",
      room: {
        roomId: 1,
        code: "K7QX",
        hostId: "p1",
        selectedMission: "sandbox",
        readyCountdownEndsAt: null,
        players: [
          { id: "p1", nickname: "Bình", ready: false },
          { id: "p2", nickname: "An", ready: true, avatar: "robot-01" },
        ],
        gameId: null,
      },
      setAvatar,
      fetchMissions: vi.fn().mockResolvedValue(undefined),
    });
  });

  it("shows chosen avatars as images and lets me pick or clear mine", async () => {
    const { container } = render(<WaitingRoom />);
    // Avatar của An hiện bằng ảnh (danh sách + thanh dưới).
    expect(
      container.querySelectorAll('img[src="/avatars/Robot%2001.webp"]'),
    ).toHaveLength(2);
    // Chỉ avatar của mình mới đổi được.
    expect(screen.getAllByTestId("avatar-trigger")).toHaveLength(1);

    fireEvent.click(screen.getByTestId("avatar-trigger"));
    expect(screen.getByTestId("avatar-picker")).toBeInTheDocument();
    // Tên tiếng Việt hiện dưới mỗi avatar.
    expect(screen.getByTestId("avatar-option-meo-cam")).toHaveTextContent(
      "Mèo cam",
    );
    expect(screen.getByTestId("avatar-option-initial")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId("avatar-option-meo-cam"));
    });
    expect(setAvatar).toHaveBeenCalledWith("meo-cam");
    expect(screen.queryByTestId("avatar-picker")).toBeNull();
    expect(
      container.querySelectorAll('img[src="/avatars/meo-cam.png"]'),
    ).toHaveLength(2);

    fireEvent.click(screen.getByTestId("avatar-trigger"));
    expect(screen.getByTestId("avatar-option-meo-cam")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId("avatar-option-initial"));
    });
    expect(setAvatar).toHaveBeenLastCalledWith(null);
  });

  it("closes the picker with Escape without changing anything", () => {
    render(<WaitingRoom />);
    fireEvent.click(screen.getByTestId("avatar-trigger"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("avatar-picker")).toBeNull();
    expect(setAvatar).not.toHaveBeenCalled();
  });
});
