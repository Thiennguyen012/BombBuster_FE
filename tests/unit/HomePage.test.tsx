import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import HomePage from "../../components/home/HomePage";
import { useGameStore } from "../../store/gameStore";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
}));

describe("HomePage", () => {
  beforeEach(() => {
    replace.mockClear();
    useGameStore.setState({
      screen: "lobby",
      recoveryStatus: "ready",
      restoreSession: async () => undefined,
      nickname: "",
      isLoading: false,
      error: null,
    });
  });

  it("lists games with links to their own pages", () => {
    render(<HomePage />);
    expect(screen.getByText("4 game sẵn có")).toBeInTheDocument();
    const links = screen
      .getAllByRole("link", { name: "Tạo phòng" })
      .map((link) => link.getAttribute("href"));
    expect(links).toEqual([
      "/bomb-buster",
      "/exploding-kitten",
      "/catan",
      "/phong-kham-loan",
    ]);
  });

  it("searches without accents and filters by category", () => {
    render(<HomePage />);
    fireEvent.change(screen.getByPlaceholderText(/Tìm game/), {
      target: { value: "meo no" },
    });
    expect(screen.queryByTestId("home-game-bomb-buster")).toBeNull();
    expect(
      screen.getByTestId("home-game-exploding-kitten"),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Tìm game/), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Hợp tác" }));
    expect(screen.getByTestId("home-game-bomb-buster")).toBeInTheDocument();
    expect(screen.queryByTestId("home-game-exploding-kitten")).toBeNull();
  });

  it("asks for a name before joining a room by code", () => {
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    useGameStore.setState({ joinRoom });
    render(<HomePage />);
    fireEvent.change(screen.getByLabelText("Có mã phòng?"), {
      target: { value: "tcj1ba" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Vào phòng" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Vào phòng TCJ1BA");
    fireEvent.change(screen.getByPlaceholderText("Nhập tên hiển thị"), {
      target: { value: "An" },
    });
    fireEvent.click(
      screen.getAllByRole("button", { name: "Vào phòng" }).at(-1)!,
    );
    expect(joinRoom).toHaveBeenCalledWith("TCJ1BA", "An");
  });

  it("sends a restored player to the page of their room's game", () => {
    useGameStore.setState({ screen: "room", gameType: "exploding-kittens" });
    render(<HomePage />);
    expect(replace).toHaveBeenCalledWith("/exploding-kitten");
  });
});
