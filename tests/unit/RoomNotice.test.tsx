import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import GameApp from "../../components/GameApp";
import { useGameStore } from "../../store/gameStore";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock("../../components/Lobby", () => ({
  default: () => <div>Sảnh chính</div>,
}));
vi.mock("../../components/WaitingRoom", () => ({ default: () => null }));
vi.mock("../../components/GameBoard", () => ({ default: () => null }));

describe("room closure notice", () => {
  it("shows the room code and the reason until the player returns home", () => {
    localStorage.clear();
    useGameStore.setState({
      recoveryStatus: "ready",
      screen: "lobby",
      token: null,
      roomNotice: {
        code: "ABCD12",
        message: "Phòng đã bị giải tán do không hoạt động trong một thời gian",
      },
    });
    render(<GameApp gameSlug="bombbusters" />);
    const dialog = screen.getByRole("dialog", { name: "Phòng đã đóng" });
    expect(dialog).toHaveTextContent("ABCD12");
    expect(dialog).toHaveTextContent("không hoạt động");
    fireEvent.click(screen.getByRole("button", { name: /VỀ TRANG CHỦ/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
