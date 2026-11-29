import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import Lobby from "../../components/Lobby";
import { useGameStore } from "../../store/gameStore";

describe("Lobby Component", () => {
  beforeEach(() => {
    useGameStore.setState({
      nickname: "",
      isLoading: false,
      error: null,
      screen: "lobby",
    });
  });

  it("renders the design and keeps actions disabled until their inputs are valid", () => {
    render(<Lobby />);
    expect(screen.getByText("BOMB BUSTERS")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tạo phòng mới" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Tham gia phòng" }),
    ).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "An" },
    });
    expect(screen.getByRole("button", { name: "Tạo phòng mới" })).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Tham gia phòng" }),
    ).toBeDisabled();
  });

  it("normalizes pasted codes and submits all six characters", () => {
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    useGameStore.setState({ joinRoom });
    render(<Lobby />);
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "An" },
    });
    fireEvent.change(screen.getByLabelText("Mã phòng (6 ký tự)"), {
      target: { value: "ab12cd" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tham gia phòng" }));
    expect(joinRoom).toHaveBeenCalledWith("AB12CD", "An");
  });

  it("displays a missing room error and clears it when the code changes", () => {
    const joinRoom = vi.fn().mockImplementation(async () => {
      useGameStore.setState({ error: "ROOM_NOT_FOUND" });
      throw Error();
    });
    useGameStore.setState({ joinRoom });
    render(<Lobby />);
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "An" },
    });
    const code = screen.getByLabelText("Mã phòng (6 ký tự)");
    fireEvent.change(code, { target: { value: "ABC123" } });
    fireEvent.click(screen.getByRole("button", { name: "Tham gia phòng" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Không tìm thấy phòng");
    fireEvent.change(code, { target: { value: "ABC124" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("creates a room with the entered nickname", () => {
    const createRoom = vi.fn().mockResolvedValue(undefined);
    useGameStore.setState({ createRoom });
    render(<Lobby />);
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "Player1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tạo phòng mới" }));
    expect(createRoom).toHaveBeenCalledWith("Player1");
  });
});
