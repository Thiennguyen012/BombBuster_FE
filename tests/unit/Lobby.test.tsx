import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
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

  it("takes the room code from a pasted invite link", () => {
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    useGameStore.setState({ joinRoom });
    render(<Lobby />);
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "An" },
    });
    const code = screen.getByLabelText("Mã phòng (6 ký tự)");
    fireEvent.paste(code, {
      clipboardData: {
        getData: () =>
          "Vào phòng mình nhé https://example.com/catan?room=xy34zq",
      },
    });
    expect(code).toHaveValue("XY34ZQ");
    fireEvent.click(screen.getByRole("button", { name: "Tham gia phòng" }));
    expect(joinRoom).toHaveBeenCalledWith("XY34ZQ", "An");
  });

  it("moves the visible cursor to the next cell after typing", () => {
    render(<Lobby />);
    const input = screen.getByLabelText("Mã phòng (6 ký tự)");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "1", selectionStart: 1 } });
    const cells = input.parentElement!.querySelectorAll(
      ".lobby-code-cells span",
    );
    expect(cells[1]).toHaveClass("lobby-code-caret");
  });

  it("shows the caret at the selected position when moving back", () => {
    render(<Lobby />);
    const input = screen.getByLabelText(
      "Mã phòng (6 ký tự)",
    ) as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "2", selectionStart: 1 } });
    input.setSelectionRange(0, 0);
    fireEvent.select(input);
    const cells = input.parentElement!.querySelectorAll(
      ".lobby-code-cells span",
    );
    expect(cells[0]).toHaveClass("lobby-code-caret", "lobby-code-caret-before");
  });

  it("places the cursor after a filled cell when clicking or navigating back", () => {
    render(<Lobby />);
    const input = screen.getByLabelText(
      "Mã phòng (6 ký tự)",
    ) as HTMLInputElement;
    vi.spyOn(input, "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 600,
    } as DOMRect);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "2", selectionStart: 1 } });
    fireEvent.click(input, { clientX: 30 });
    const cells = input.parentElement!.querySelectorAll(
      ".lobby-code-cells span",
    );
    expect(input.selectionStart).toBe(1);
    expect(cells[0]).toHaveClass("lobby-code-caret-after");
    fireEvent.keyDown(input, { key: "ArrowRight" });
    fireEvent.keyDown(input, { key: "ArrowLeft" });
    expect(input.selectionStart).toBe(1);
    expect(cells[0]).toHaveClass("lobby-code-caret-after");
  });

  it("explains that a nickname is required when the code is complete", () => {
    render(<Lobby />);
    fireEvent.change(screen.getByLabelText("Mã phòng (6 ký tự)"), {
      target: { value: "U33C88" },
    });
    expect(
      screen.getByRole("button", { name: "Tham gia phòng" }),
    ).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Nhập tên của bạn để vào phòng.",
    );
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "An" },
    });
    expect(
      screen.getByRole("button", { name: "Tham gia phòng" }),
    ).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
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

  it("creates an open room when the password prompt is skipped", () => {
    const createRoom = vi.fn().mockResolvedValue(undefined);
    useGameStore.setState({ createRoom });
    render(<Lobby />);
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "Player1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tạo phòng mới" }));
    // Hỏi mật khẩu trước khi tạo.
    expect(screen.getByTestId("create-password-dialog")).toBeInTheDocument();
    expect(createRoom).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("create-password-skip"));
    expect(createRoom).toHaveBeenCalledWith("Player1", "bombbusters");
    expect(screen.queryByTestId("create-password-dialog")).toBeNull();
  });

  it("creates a locked room once a valid password is entered", () => {
    const createRoom = vi.fn().mockResolvedValue(undefined);
    useGameStore.setState({ createRoom });
    render(<Lobby />);
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "Player1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tạo phòng mới" }));
    const ok = screen.getByTestId("create-password-ok");
    expect(ok).toBeDisabled();
    fireEvent.change(screen.getByTestId("create-password-input"), {
      target: { value: "ab" },
    });
    expect(ok).toBeDisabled();
    fireEvent.change(screen.getByTestId("create-password-input"), {
      target: { value: " meo123 " },
    });
    expect(ok).toBeEnabled();
    fireEvent.click(ok);
    expect(createRoom).toHaveBeenCalledWith("Player1", "bombbusters", "meo123");
  });

  it("closes the password prompt with Escape without creating a room", () => {
    const createRoom = vi.fn().mockResolvedValue(undefined);
    useGameStore.setState({ createRoom });
    render(<Lobby />);
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "Player1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tạo phòng mới" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("create-password-dialog")).toBeNull();
    expect(createRoom).not.toHaveBeenCalled();
  });

  it("prefills the room code from an invite link and joins with it", async () => {
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    useGameStore.setState({ joinRoom });
    window.history.replaceState(null, "", "/bomb-buster?room=abc123");
    render(<Lobby />);
    await waitFor(() =>
      expect(
        screen.getByText(/Bạn được mời vào phòng ABC123/),
      ).toBeInTheDocument(),
    );
    // Tham số mời được bỏ khỏi thanh địa chỉ.
    expect(window.location.search).toBe("");
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "An" },
    });
    expect(screen.getByTestId("lobby-invite")).toHaveTextContent("Bấm VÀO");
    fireEvent.click(screen.getByRole("button", { name: "Tham gia phòng" }));
    expect(joinRoom).toHaveBeenCalledWith("ABC123", "An");
    window.history.replaceState(null, "", "/");
  });

  it("asks for the password when the room is locked and joins with it", async () => {
    const joinRoom = vi.fn().mockImplementation(async (code: string) => {
      useGameStore.setState({
        error: "Phòng đã khóa. Nhập mật khẩu để vào.",
        passwordRoomCode: code,
      });
      throw new Error("ROOM_PASSWORD_REQUIRED");
    });
    useGameStore.setState({ joinRoom, passwordRoomCode: null });
    render(<Lobby />);
    fireEvent.change(screen.getByLabelText("Tên của bạn"), {
      target: { value: "An" },
    });
    fireEvent.change(screen.getByLabelText("Mã phòng (6 ký tự)"), {
      target: { value: "LOCK01" },
    });
    expect(screen.queryByTestId("lobby-room-password")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tham gia phòng" }));
    const password = await screen.findByTestId("lobby-room-password");
    expect(screen.getByRole("alert")).toHaveTextContent("Phòng đã khóa");
    fireEvent.change(password, { target: { value: " meo123 " } });
    fireEvent.click(screen.getByRole("button", { name: "Tham gia phòng" }));
    expect(joinRoom).toHaveBeenLastCalledWith("LOCK01", "An", "meo123");
    useGameStore.setState({ passwordRoomCode: null });
  });
});
