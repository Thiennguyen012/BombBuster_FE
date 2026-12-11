import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import GameBoard from "../../components/GameBoard";
import GameStage, { Dial, WireTile } from "../../components/table/GameStage";
import { toTableViewModel } from "../../lib/tableViewModel";
import * as soundEffects from "../../lib/soundEffects";
import { useGameStore } from "../../store/gameStore";
import type { GameProjection } from "../../types/game";

vi.mock("../../components/table/GameMusic", () => ({
  default: ({ active }: { active: boolean }) => (
    <span data-testid="game-music-state" data-active={String(active)} />
  ),
}));

const projection: GameProjection = {
  status: "playing",
  activePlayerId: "p1",
  players: [
    {
      id: "p1",
      isCaptain: true,
      personalEquipmentUsed: false,
      stands: [
        [
          { slotIndex: 0, state: "hidden", color: "blue", value: 3 },
          { slotIndex: 1, state: "hidden", color: "yellow", value: "yellow" },
        ],
      ],
    },
    {
      id: "p2",
      isCaptain: false,
      personalEquipmentUsed: false,
      stands: [
        [
          {
            slotIndex: 0,
            state: "hidden",
            color: "red",
            value: "SECRET_WIRE_VALUE",
          },
          { slotIndex: 1, state: "cut", color: "blue", value: 5 },
          { slotIndex: 2, state: "info", infoToken: 7 },
        ],
      ],
    },
  ],
  board: {
    markers: [{ color: "yellow", position: 4, known: false }],
    validation: [5],
    equipment: [],
    dial: { index: 0, skullIndex: 5 },
  },
  legalActions: {
    dualClaims: [3, "yellow"],
    doubleDetector: true,
    soloClaims: [],
    revealRed: false,
  },
};

describe("loss reveal", () => {
  it("reveals the selected wire first and other wires only in the following phase", () => {
    const game: GameProjection = {
      ...projection,
      status: "lost",
      lossReveal: {
        targets: [{ playerId: "p2", standIndex: 0, slotIndex: 0 }],
        players: [
          {
            id: "p1",
            stands: [
              [
                { color: "blue", value: 3, sortKey: 3 },
                { color: "yellow", value: "yellow", sortKey: 1.1 },
              ],
            ],
          },
          {
            id: "p2",
            stands: [
              [
                { color: "red", value: "red", sortKey: 4.5 },
                { color: "blue", value: 5, sortKey: 5 },
                { color: "blue", value: 7, sortKey: 7 },
              ],
            ],
          },
        ],
      },
    };
    const selection = { target: null, ownWire: null, detectorSlots: [] };
    const target = toTableViewModel(game, "p1", [], selection, "target");
    expect(target.teammates[0].stands[0].slots[0]).toMatchObject({
      isPublicFace: true,
      color: "red",
      isPendingCut: true,
    });
    expect(target.teammates[0].stands[0].slots[2].color).toBeUndefined();
    const all = toTableViewModel(game, "p1", [], selection, "all");
    expect(all.teammates[0].stands[0].slots[2]).toMatchObject({
      isPublicFace: true,
      color: "blue",
      value: 7,
    });
    const live = toTableViewModel(
      { ...game, status: "playing" },
      "p1",
      [],
      selection,
      "all",
    );
    expect(live.teammates[0].stands[0].slots[0].color).toBeUndefined();
    const { rerender } = render(
      <WireTile slot={all.teammates[0].stands[0].slots[0]} onClick={vi.fn()} />,
    );
    expect(screen.getByTestId("wire-p2-0-0")).toHaveClass(
      "wire-public-face",
      "wire-face",
    );
    expect(screen.getByTestId("wire-p2-0-0")).toHaveTextContent("4.5");
    rerender(
      <WireTile
        slot={live.teammates[0].stands[0].slots[0]}
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByTestId("wire-p2-0-0")).not.toHaveClass(
      "wire-public-face",
      "wire-face",
    );
  });
});

describe("turn announcement", () => {
  it("waits for the introduction and announces each new turn", () => {
    vi.useFakeTimers();
    try {
      const selection = { target: null, ownWire: null, detectorSlots: [] };
      const model = toTableViewModel(projection, "p1", [], selection);
      const props = {
        model,
        mode: "dual" as const,
        selectedClaim: null,
        showClaims: false,
        canConfirm: false,
        onTile: vi.fn(),
        onMode: vi.fn(),
        onClaim: vi.fn(),
        onConfirm: vi.fn(),
        onReveal: vi.fn(),
      };
      const { rerender } = render(
        <React.StrictMode>
          <GameStage {...props} overlay={<div>Intro</div>} />
        </React.StrictMode>,
      );
      act(() => vi.advanceTimersByTime(100));
      expect(screen.queryByTestId("turn-banner")).toBeNull();
      rerender(
        <React.StrictMode>
          <GameStage {...props} />
        </React.StrictMode>,
      );
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByTestId("turn-banner")).toBeInTheDocument();
      expect(screen.getByTestId("game-stage")).toHaveClass(
        "game-stage-your-turn",
      );
      act(() => vi.advanceTimersByTime(1900));
      expect(screen.queryByTestId("turn-banner")).toBeNull();
      const other = toTableViewModel(
        { ...projection, activePlayerId: "p2" },
        "p1",
        [],
        selection,
      );
      rerender(
        <React.StrictMode>
          <GameStage {...props} model={other} />
        </React.StrictMode>,
      );
      expect(screen.getByTestId("game-stage")).not.toHaveClass(
        "game-stage-your-turn",
      );
      rerender(
        <React.StrictMode>
          <GameStage {...props} />
        </React.StrictMode>,
      );
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByTestId("turn-banner")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("matching cut wires", () => {
  it("highlights only matching public wires while hovering or focusing", () => {
    const game: GameProjection = {
      ...projection,
      players: [
        projection.players[0],
        {
          ...projection.players[1],
          stands: [
            [
              { slotIndex: 0, state: "cut", color: "blue", value: 3 },
              { slotIndex: 1, state: "cut", color: "blue", value: 5 },
              { slotIndex: 2, state: "info", infoToken: 3 },
              { slotIndex: 3, state: "hidden", color: "blue", value: 3 },
            ],
          ],
        },
      ],
    };
    const model = toTableViewModel(game, "p1", [], {
      target: null,
      ownWire: null,
      detectorSlots: [],
    });
    render(
      <GameStage
        model={model}
        mode="dual"
        selectedClaim={null}
        showClaims={false}
        canConfirm={false}
        onTile={vi.fn()}
        onMode={vi.fn()}
        onClaim={vi.fn()}
        onConfirm={vi.fn()}
        onReveal={vi.fn()}
      />,
    );
    const matching = screen.getByTestId("cut-wire-p2-0-0");
    const other = screen.getByTestId("cut-wire-p2-0-1");
    const own = screen.getByTestId("wire-p1-0-0");
    fireEvent.mouseEnter(own);
    expect(matching).toHaveClass("cut-position-matching");
    expect(other).not.toHaveClass("cut-position-matching");
    fireEvent.mouseLeave(own);
    expect(matching).not.toHaveClass("cut-position-matching");
    fireEvent.mouseEnter(screen.getByTestId("wire-p2-0-3"));
    expect(matching).not.toHaveClass("cut-position-matching");
    fireEvent.focus(screen.getByTestId("wire-p2-0-2"));
    expect(matching).toHaveClass("cut-position-matching");
    fireEvent.blur(screen.getByTestId("wire-p2-0-2"));
    expect(matching).not.toHaveClass("cut-position-matching");
  });
});

describe("pending cut", () => {
  it("highlights the selected wire and lets only its owner reveal", () => {
    const pendingCut = {
      actorId: "p1",
      type: "DUAL_CUT" as const,
      claim: 3,
      targets: [{ playerId: "p2", standIndex: 0, slotIndex: 0 }],
    };
    const game = { ...projection, pendingCut, legalActions: {} };
    const selection = { target: null, ownWire: null, detectorSlots: [] };
    const ownerGame = {
      ...game,
      players: [
        game.players[0],
        {
          ...game.players[1],
          stands: [
            [
              {
                slotIndex: 0,
                state: "hidden" as const,
                color: "red" as const,
                value: "red",
                sortKey: 8.5,
              },
              {
                slotIndex: 1,
                state: "hidden" as const,
                color: "yellow" as const,
                value: "yellow",
                sortKey: 3.1,
              },
              {
                slotIndex: 2,
                state: "info" as const,
                color: "blue" as const,
                value: 7,
                sortKey: 7,
              },
            ],
          ],
        },
      ],
    };
    const ownerModel = toTableViewModel(
      { ...ownerGame, legalActions: { revealPendingCut: true } },
      "p2",
      [],
      selection,
    );
    const reveal = vi.fn();
    const props = {
      mode: "dual" as const,
      selectedClaim: null,
      showClaims: false,
      canConfirm: false,
      pendingCut,
      onRevealPending: reveal,
      onTile: vi.fn(),
      onMode: vi.fn(),
      onClaim: vi.fn(),
      onConfirm: vi.fn(),
      onReveal: vi.fn(),
    };
    const { rerender } = render(<GameStage {...props} model={ownerModel} />);
    expect(screen.getByTestId("pending-cut-notice")).toHaveClass(
      "pending-cut-target",
    );
    const preview = screen.getByLabelText("Dây của bạn được chọn: 8.5");
    expect(preview).toHaveTextContent("8.5");
    expect(preview.querySelector(".wire-red")).toBeInTheDocument();
    expect(screen.getByTestId("wire-p2-0-0")).toHaveClass("wire-pending-cut");
    expect(screen.getByTestId("pending-wire-label")).toHaveTextContent("3");
    expect(screen.getByTestId("seat-p1")).toHaveClass("seat-pending-actor");
    expect(screen.getByTestId("seat-p2")).toHaveClass("seat-pending-target");
    fireEvent.click(screen.getByRole("button", { name: "Tiết lộ kết quả" }));
    expect(reveal).toHaveBeenCalledOnce();
    const actorModel = toTableViewModel(game, "p1", [], selection);
    rerender(<GameStage {...props} model={actorModel} />);
    expect(screen.queryByTestId("pending-dock-wire")).toBeNull();
    expect(screen.getByTestId("pending-cut-notice")).toHaveClass(
      "pending-cut-actor",
    );
    expect(screen.getByLabelText("Đoán 3")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Tiết lộ kết quả" }),
    ).toBeNull();
    const detector = {
      ...pendingCut,
      type: "USE_PERSONAL_EQUIPMENT" as const,
      targets: [
        ...pendingCut.targets,
        { playerId: "p2", standIndex: 0, slotIndex: 2 },
      ],
    };
    const detectorModel = toTableViewModel(
      { ...game, pendingCut: detector },
      "p1",
      [],
      selection,
    );
    rerender(
      <GameStage {...props} pendingCut={detector} model={detectorModel} />,
    );
    expect(screen.getAllByTestId("pending-wire-label")).toHaveLength(2);
    const ownerDetectorModel = toTableViewModel(
      {
        ...ownerGame,
        pendingCut: detector,
        legalActions: { revealPendingCut: true },
      },
      "p2",
      [],
      selection,
    );
    rerender(
      <GameStage {...props} pendingCut={detector} model={ownerDetectorModel} />,
    );
    expect(screen.getAllByTestId("pending-dock-wire")).toHaveLength(2);
    expect(
      screen.getByLabelText("Dây của bạn được chọn: 7"),
    ).toBeInTheDocument();
    // Máy dò kép: đồng đội chọn dây trước, nút tiết lộ khóa tới khi đã chọn.
    const pick = vi.fn();
    reveal.mockClear();
    rerender(
      <GameStage
        {...props}
        pendingCut={detector}
        model={ownerDetectorModel}
        needsRevealChoice
        revealChoice={null}
        onRevealChoice={pick}
      />,
    );
    expect(screen.getByTestId("pending-choice-hint")).toHaveTextContent(
      "Chọn 1 dây để tiết lộ",
    );
    expect(
      screen.getByRole("button", { name: "Tiết lộ kết quả" }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Chọn dây này để tiết lộ: 7" }),
    );
    expect(pick).toHaveBeenCalledWith(
      expect.objectContaining({ standIndex: 0, slotIndex: 2 }),
    );
    rerender(
      <GameStage
        {...props}
        pendingCut={detector}
        model={ownerDetectorModel}
        needsRevealChoice
        revealChoice={{ standIndex: 0, slotIndex: 2 }}
        onRevealChoice={pick}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Chọn dây này để tiết lộ: 7" }),
    ).toHaveClass("is-picked");
    fireEvent.click(screen.getByRole("button", { name: "Tiết lộ kết quả" }));
    expect(reveal).toHaveBeenCalledOnce();
    const yellow = {
      ...pendingCut,
      targets: [{ playerId: "p2", standIndex: 0, slotIndex: 1 }],
    };
    const yellowModel = toTableViewModel(
      { ...ownerGame, pendingCut: yellow },
      "p2",
      [],
      selection,
    );
    rerender(<GameStage {...props} pendingCut={yellow} model={yellowModel} />);
    expect(
      screen
        .getByLabelText("Dây của bạn được chọn: 3.1")
        .querySelector(".wire-yellow"),
    ).toBeInTheDocument();
    const spectatorGame = {
      ...game,
      players: [
        ...game.players,
        {
          id: "p3",
          isCaptain: false,
          personalEquipmentUsed: false,
          stands: [
            [
              {
                slotIndex: 0,
                state: "hidden" as const,
                color: "blue" as const,
                value: 1,
              },
            ],
          ],
        },
      ],
    };
    const spectator = toTableViewModel(spectatorGame, "p3", [], selection);
    rerender(<GameStage {...props} model={spectator} />);
    expect(screen.queryByTestId("pending-cut-notice")).toBeNull();
    expect(screen.getByTestId("pending-observer-path")).toBeInTheDocument();
    expect(screen.getByTestId("action-dual")).toBeDisabled();
  });
});

describe("detonator dial", () => {
  it("marks the final segment with a skull and points to it when the dial reaches it", () => {
    const { rerender } = render(<Dial index={0} skullIndex={5} />);
    const initial = screen.getByTestId("dial-needle").getAttribute("transform");
    const skull = screen.getByTestId("dial-skull").getAttribute("transform");
    expect(screen.getByTestId("dial")).toHaveAccessibleName(/đầu lâu/);
    expect(skull).toMatch(/rotate\(/);
    rerender(<Dial index={5} skullIndex={5} />);
    const final = screen.getByTestId("dial-needle").getAttribute("transform");
    expect(final).not.toBe(initial);
    const angle = Number(final?.match(/rotate\(([^ ]+)/)?.[1]);
    const skullAngle = Number(skull?.match(/rotate\(([^)]+)/)?.[1]);
    expect(angle).toBeCloseTo(skullAngle);
  });
});

describe("game introduction", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    localStorage.removeItem("bombbusters:sfx");
    sessionStorage.clear();
    useGameStore.setState({
      gameId: 456,
      playerId: "p1",
      gameState: { ...projection, status: "setup", legalActions: {} },
      room: null,
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem("bombbusters:sfx");
    vi.useRealTimers();
    useGameStore.setState({ gameId: null });
  });

  it("plays the spin effect for each character and respects the sound setting", () => {
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    render(<GameBoard />);
    expect(play).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(3000));
    expect(play).toHaveBeenCalledTimes(2);
    localStorage.setItem("bombbusters:sfx", "off");
    act(() => window.dispatchEvent(new Event("bombbusters:sfx-change")));
    expect(pause).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(3400));
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("offers to enable the spin sound when autoplay is blocked", async () => {
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    play.mockRejectedValueOnce(new DOMException("Blocked", "NotAllowedError"));
    render(<GameBoard />);
    await act(async () => {
      await Promise.resolve();
    });
    const button = screen.getByRole("button", { name: "Bật âm thanh" });
    fireEvent.click(button);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("reveals the assigned characters, waits for confirmation, then counts down when setup finishes", () => {
    render(<GameBoard />);
    expect(screen.getByTestId("character-deal")).toBeInTheDocument();
    expect(screen.getByTestId("game-music-state")).toHaveAttribute(
      "data-active",
      "false",
    );
    expect(screen.getAllByTestId("deal-reel-card")).toHaveLength(5);
    expect(screen.getByTestId("board").closest("[inert]")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2999));
    expect(screen.getByTestId("character-deal")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    const finalReel = screen
      .getByTestId("character-deal")
      .querySelector(".deal-reel-strip");
    act(() => vi.advanceTimersByTime(3000));
    expect(
      screen.getByTestId("character-deal").querySelector(".deal-reel-strip"),
    ).toBe(finalReel);
    act(() => vi.advanceTimersByTime(400));
    expect(screen.queryByTestId("character-deal")).not.toBeInTheDocument();
    expect(screen.getByTestId("character-result")).toHaveTextContent(
      "Nhân vật của bạn là",
    );
    expect(screen.getByTestId("character-result")).toHaveTextContent(
      "Đội trưởng",
    );
    expect(screen.getByTestId("game-music-state")).toHaveAttribute(
      "data-active",
      "false",
    );
    expect(screen.getByTestId("board").closest("[inert]")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận" }));
    expect(screen.getByTestId("game-music-state")).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.queryByTestId("character-result")).not.toBeInTheDocument();
    act(() => useGameStore.setState({ gameState: projection }));
    const countdown = screen.getByTestId("start-countdown");
    expect(countdown).toHaveTextContent("3");
    expect(countdown.querySelector(".countdown-dots")).toBeNull();
    expect(countdown.querySelector(".countdown-progress")).not.toBeNull();
    act(() => vi.advanceTimersByTime(0));
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByTestId("start-countdown")).toHaveAttribute(
      "aria-label",
      "Bắt đầu sau 2",
    );
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByTestId("start-countdown")).not.toBeInTheDocument();
    expect(
      screen.getByTestId("board").closest("[inert]"),
    ).not.toBeInTheDocument();
  });

  it("does not automatically close the character announcement without user confirmation", () => {
    render(<GameBoard />);
    act(() => vi.advanceTimersByTime(6400));
    expect(screen.getByTestId("character-result")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(10000));
    expect(screen.getByTestId("character-result")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận" }));
    expect(screen.queryByTestId("character-result")).not.toBeInTheDocument();
  });

  it("does not replay the introduction on reconnect to a running game", () => {
    useGameStore.setState({ gameState: projection });
    render(<GameBoard />);
    expect(screen.queryByTestId("character-deal")).not.toBeInTheDocument();
    expect(screen.queryByTestId("start-countdown")).not.toBeInTheDocument();
  });
});

describe("GameBoard", () => {
  const performAction = vi.fn(async () => {});
  const leaveRoom = vi.fn(async () => {
    useGameStore.setState({ screen: "lobby" });
  });
  beforeEach(() => {
    performAction.mockClear();
    leaveRoom.mockClear();
    useGameStore.setState({
      screen: "game",
      leaveRoom,
      playerId: "p1",
      gameState: projection,
      room: {
        roomId: 1,
        code: "TEST66",
        hostId: "p1",
        players: [
          { id: "p1", nickname: "Alice" },
          { id: "p2", nickname: "Bob" },
        ],
        gameId: 10,
      },
      selectedTarget: null,
      selectedOwnWire: null,
      selectedClaim: null,
      selectedDetectorSlots: [],
      isLoading: false,
      actionOutcome: null,
      actionMessage: null,
      performAction,
    });
  });

  it("shows the board, public tokens and correct seats", () => {
    render(<GameBoard />);
    expect(screen.getByTestId("board")).toBeInTheDocument();
    expect(screen.getByTestId("seat-p1")).toBeInTheDocument();
    expect(screen.getByTestId("seat-p2")).toBeInTheDocument();
    expect(screen.getByTestId("info-token")).toHaveTextContent("7");
    expect(screen.getByTestId("action-reveal")).toBeDisabled();
  });

  it("asks before leaving and cancels without leaving the room", () => {
    render(<GameBoard />);
    expect(screen.queryByRole("button", { name: "Rời phòng" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cài đặt" }));
    fireEvent.click(screen.getByRole("button", { name: "Rời phòng" }));
    expect(
      screen.getByRole("alertdialog", { name: "Rời phòng chơi?" }),
    ).toHaveTextContent("ván đấu sẽ bị hủy");
    expect(screen.getByTestId("board").closest("[inert]")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ở lại" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(leaveRoom).not.toHaveBeenCalled();
  });

  it("leaves only after confirmation", async () => {
    render(<GameBoard />);
    fireEvent.click(screen.getByRole("button", { name: "Cài đặt" }));
    fireEvent.click(screen.getByRole("button", { name: "Rời phòng" }));
    fireEvent.click(
      screen.getByRole("alertdialog").querySelector(".leave-confirm")!,
    );
    await waitFor(() => expect(leaveRoom).toHaveBeenCalledOnce());
  });

  it("keeps the confirmation open if leaving fails", async () => {
    useGameStore.setState({ leaveRoom: vi.fn(async () => {}) });
    render(<GameBoard />);
    fireEvent.click(screen.getByRole("button", { name: "Cài đặt" }));
    fireEvent.click(screen.getByRole("button", { name: "Rời phòng" }));
    fireEvent.click(
      screen.getByRole("alertdialog").querySelector(".leave-confirm")!,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Không thể rời phòng",
    );
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it.each([
    ["lost", "Bom đã phát nổ!", "Nhiệm vụ thất bại."],
    ["won", "Gỡ bom thành công!", "Đội của bạn đã hoàn thành nhiệm vụ."],
  ] as const)("shows an actionable %s result", (status, title, message) => {
    vi.useFakeTimers();
    const returnToRoom = vi.fn();
    useGameStore.setState({
      gameState: { ...projection, status },
      returnToRoom,
    });
    render(<GameBoard />);
    if (status === "lost") {
      expect(screen.queryByTestId("loss-reveal-notice")).toBeNull();
      act(() => vi.advanceTimersByTime(1800));
      expect(screen.queryByTestId("loss-reveal-notice")).toBeNull();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      act(() => vi.advanceTimersByTime(2400));
    }
    const dialog = screen.getByRole("dialog", { name: title });
    expect(dialog).toHaveTextContent(message);
    expect(screen.getByTestId("board").closest("[inert]")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Về phòng chờ" }));
    expect(returnToRoom).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it.each(["won", "lost"] as const)(
    "keeps the %s result open until the player leaves",
    (status) => {
      vi.useFakeTimers();
      const returnToRoom = vi.fn();
      useGameStore.setState({
        gameState: { ...projection, status },
        returnToRoom,
      });
      render(<GameBoard />);
      act(() => vi.advanceTimersByTime(30000));
      expect(returnToRoom).not.toHaveBeenCalled();
      expect(screen.getByTestId("result-overlay")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Về phòng chờ" }));
      expect(returnToRoom).toHaveBeenCalledOnce();
      vi.useRealTimers();
    },
  );

  it("plays the failure sound when the result appears after revealing wires", () => {
    vi.useFakeTimers();
    localStorage.removeItem("bombbusters:sfx");
    const play = vi
      .spyOn(soundEffects, "playSound")
      .mockImplementation(() => {});
    try {
      render(<GameBoard />);
      act(() =>
        useGameStore.setState({ gameState: { ...projection, status: "lost" } }),
      );
      expect(play).not.toHaveBeenCalledWith("missionLost");
      act(() => vi.advanceTimersByTime(4199));
      expect(play).not.toHaveBeenCalledWith("missionLost");
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByTestId("result-overlay")).toBeInTheDocument();
      expect(play).toHaveBeenCalledWith("missionLost");
    } finally {
      play.mockRestore();
      vi.useRealTimers();
    }
  });

  it("reveals the last cut for five seconds before playing victory", () => {
    vi.useFakeTimers();
    localStorage.removeItem("bombbusters:sfx");
    const play = vi
      .spyOn(soundEffects, "playSound")
      .mockImplementation(() => {});
    try {
      render(<GameBoard />);
      act(() =>
        useGameStore.setState({
          screen: "result",
          gameState: {
            ...projection,
            status: "won",
            turnTransition: {
              until: 6000,
              serverTime: 1000,
              previousPlayerId: "p1",
              outcome: "success",
            },
          },
        }),
      );
      expect(play).toHaveBeenCalledWith("success");
      expect(screen.queryByTestId("result-overlay")).toBeNull();
      act(() => vi.advanceTimersByTime(4999));
      expect(screen.queryByTestId("result-overlay")).toBeNull();
      expect(play).not.toHaveBeenCalledWith("missionWon");
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByTestId("result-overlay")).toBeInTheDocument();
      expect(play).toHaveBeenCalledWith("missionWon");
    } finally {
      play.mockRestore();
      vi.useRealTimers();
    }
  });

  it("shows whose turn it is and updates when the server projection changes", () => {
    render(<GameBoard />);
    expect(screen.getByTestId("turn-indicator")).toHaveTextContent(
      "Lượt của bạn",
    );
    expect(screen.getByTestId("viewer-chip")).toHaveTextContent("Alice");
    act(() =>
      useGameStore.setState({
        gameState: { ...projection, activePlayerId: "p2" },
      }),
    );
    expect(screen.getByTestId("turn-indicator")).toHaveTextContent(
      "Lượt của Bob",
    );
    expect(screen.getByTestId("viewer-chip")).toHaveTextContent("Alice");
  });

  it("clears solo mode when the turn ends and does not reactivate it on a later turn", () => {
    const soloState = {
      ...projection,
      legalActions: { ...projection.legalActions, soloClaims: [3] },
    };
    useGameStore.setState({ gameState: soloState });
    render(<GameBoard />);
    fireEvent.click(screen.getByTestId("action-solo"));
    fireEvent.click(screen.getByTestId("claim-3"));
    expect(screen.getByTestId("action-solo")).toHaveClass("action-active");

    act(() =>
      useGameStore.setState({
        gameState: { ...soloState, activePlayerId: "p2", legalActions: {} },
      }),
    );
    expect(useGameStore.getState().selectedClaim).toBeNull();
    act(() => useGameStore.setState({ gameState: projection }));
    expect(screen.getByTestId("action-dual")).toHaveClass("action-active");
    expect(screen.getByTestId("action-solo")).toBeDisabled();
    expect(screen.queryByTestId("claim-popover")).not.toBeInTheDocument();

    act(() => useGameStore.setState({ gameState: soloState }));
    expect(screen.getByTestId("action-solo")).toBeEnabled();
    expect(screen.getByTestId("action-dual")).toHaveClass("action-active");
  });

  it("exits solo mode if the server removes the available solo claims", () => {
    useGameStore.setState({
      gameState: {
        ...projection,
        legalActions: { ...projection.legalActions, soloClaims: [3] },
      },
    });
    render(<GameBoard />);
    fireEvent.click(screen.getByTestId("action-solo"));
    fireEvent.click(screen.getByTestId("claim-3"));
    act(() => useGameStore.setState({ gameState: projection }));
    expect(screen.getByTestId("action-dual")).toHaveClass("action-active");
    expect(useGameStore.getState().selectedClaim).toBeNull();
  });

  it("opens the character ability without spending it before confirmation", () => {
    render(<GameBoard />);
    fireEvent.click(screen.getByTestId("own-character-card"));
    expect(screen.getByTestId("own-character")).toHaveClass("character-open");
    expect(screen.getByTestId("character-use")).toBeEnabled();
    fireEvent.click(screen.getByTestId("character-use"));
    expect(screen.getByTestId("own-character-card")).toHaveClass(
      "character-card-active",
    );
    expect(screen.queryByTestId("action-detector")).not.toBeInTheDocument();
    expect(performAction).not.toHaveBeenCalled();
    const players = projection.players.map((player) =>
      player.id === "p1" ? { ...player, personalEquipmentUsed: true } : player,
    );
    act(() =>
      useGameStore.setState({
        gameState: {
          ...projection,
          players,
          legalActions: { ...projection.legalActions, doubleDetector: false },
        },
      }),
    );
    expect(screen.getByTestId("own-character-card")).toHaveClass(
      "character-art-used",
    );
    expect(screen.getByTestId("action-dual")).toHaveClass("action-active");
  });

  it("shows detector selection and cancels it without consuming the ability", () => {
    render(<GameBoard />);
    fireEvent.click(screen.getByTestId("character-use"));
    expect(
      screen.getByText("Máy dò kép đang chọn · Chọn 2 dây"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("own-character")).toContainElement(
      screen.getByText("Máy dò kép đang chọn · Chọn 2 dây"),
    );
    expect(screen.getByTestId("character-use")).toHaveTextContent("HỦY");
    fireEvent.click(screen.getByTestId("wire-p2-0-0"));
    expect(useGameStore.getState().selectedDetectorSlots).toHaveLength(1);
    fireEvent.click(screen.getByTestId("character-use"));
    expect(
      screen.queryByText("Máy dò kép đang chọn · Chọn 2 dây"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("action-dual")).toHaveClass("action-active");
    expect(useGameStore.getState().selectedDetectorSlots).toHaveLength(0);
    expect(performAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("character-use"));
    expect(screen.getByTestId("own-character-card")).toHaveClass(
      "character-card-active",
    );
  });

  it("waits for the server transition before allowing the next turn", () => {
    vi.useFakeTimers();
    try {
      useGameStore.setState({
        gameState: {
          ...projection,
          turnTransition: {
            until: 6000,
            serverTime: 1000,
            previousPlayerId: "p2",
            outcome: "success",
          },
        },
      });
      render(<GameBoard />);
      expect(screen.getByTestId("turn-indicator")).toHaveTextContent(
        "Chờ chuyển lượt",
      );
      expect(screen.getByTestId("action-dual")).toBeDisabled();
      fireEvent.click(screen.getByTestId("wire-p2-0-0"));
      expect(useGameStore.getState().selectedTarget).toBeNull();
      act(() => vi.advanceTimersByTime(4999));
      expect(screen.getByTestId("action-dual")).toBeDisabled();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByTestId("action-dual")).toBeEnabled();
      expect(screen.getByTestId("turn-indicator")).toHaveTextContent(
        "Lượt của bạn",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows public character details and greys out a used card", () => {
    const players = projection.players.map((player) => ({
      ...player,
      personalEquipmentUsed: true,
    }));
    useGameStore.setState({
      gameState: {
        ...projection,
        players,
        legalActions: { ...projection.legalActions, doubleDetector: false },
      },
    });
    render(<GameBoard />);
    fireEvent.click(screen.getByTestId("character-avatar-p2"));
    expect(screen.getByTestId("character-info-p2")).toHaveTextContent(
      "Máy dò kép",
    );
    expect(screen.getByTestId("character-info-p2")).toHaveTextContent(
      "Đã dùng",
    );
    expect(screen.getByTestId("own-character-card")).toHaveClass(
      "character-art-used",
    );
    expect(screen.getByTestId("character-use")).toBeDisabled();
  });

  it("assigns the same cosmetic character in each player's projection", () => {
    const names = [
      { id: "p1", nickname: "Alice" },
      { id: "p2", nickname: "Bob" },
    ];
    const selection = { target: null, ownWire: null, detectorSlots: [] };
    const alice = toTableViewModel(projection, "p1", names, selection);
    const bob = toTableViewModel(projection, "p2", names, selection);
    expect(alice.viewer?.characterKind).toBe("captain");
    expect(alice.teammates[0].characterKind).toBe("owl");
    expect(bob.viewer?.characterKind).toBe("owl");
    expect(bob.teammates[0].characterKind).toBe("captain");
  });

  it("uses five distinct illustrations when there are five players", () => {
    const players = Array.from({ length: 5 }, (_, index) => ({
      id: String(index),
      isCaptain: index === 2,
      personalEquipmentUsed: false,
      stands: [[]],
    }));
    const model = toTableViewModel(
      { ...projection, players, activePlayerId: "0" },
      "0",
      [],
      { target: null, ownWire: null, detectorSlots: [] },
    );
    expect(
      new Set([
        model.viewer?.characterKind,
        ...model.teammates.map((player) => player.characterKind),
      ]).size,
    ).toBe(5);
  });

  it("makes the initial Info token step visible and submits the selected blue wire", () => {
    useGameStore.setState({
      gameState: {
        ...projection,
        status: "setup",
        activePlayerId: "p2",
        legalActions: { placeInitialInfo: [{ standIndex: 0, slotIndex: 0 }] },
      },
    });
    render(<GameBoard />);
    expect(screen.getByTestId("turn-indicator")).toHaveTextContent(
      "Đặt Info token",
    );
    expect(screen.getByTestId("wire-p1-0-0")).toHaveClass("wire-setup-option");
    expect(screen.getByTestId("wire-p1-0-1")).not.toHaveClass(
      "wire-setup-option",
    );
    expect(screen.queryByTestId("setup-action")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("wire-p1-0-1"));
    expect(screen.queryByTestId("confirm-action")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("wire-p1-0-0"));
    expect(screen.getByTestId("cell-p1-0-0")).toContainElement(
      screen.getByTestId("confirm-action"),
    );
    expect(screen.queryByTestId("claim-popover")).not.toBeInTheDocument();
    expect(screen.getByTestId("confirm-action")).toHaveAccessibleName(
      "Xác nhận đặt Info token",
    );
    expect(screen.getByTestId("confirm-action")).not.toHaveTextContent("CẮT");
    fireEvent.click(screen.getByTestId("confirm-action"));
    expect(performAction).toHaveBeenCalledWith({
      type: "PLACE_INITIAL_INFO",
      target: { playerId: "p1", standIndex: 0, slotIndex: 0 },
    });
  });

  it("moves the setup control to the selected wire on either stand", () => {
    const players = projection.players.map((player) =>
      player.id === "p1"
        ? {
            ...player,
            stands: [
              player.stands[0],
              [
                {
                  slotIndex: 0,
                  state: "hidden" as const,
                  color: "blue" as const,
                  value: 5,
                },
              ],
            ],
          }
        : player,
    );
    useGameStore.setState({
      gameState: {
        ...projection,
        status: "setup",
        players,
        legalActions: {
          placeInitialInfo: [
            { standIndex: 0, slotIndex: 0 },
            { standIndex: 1, slotIndex: 0 },
          ],
        },
      },
    });
    render(<GameBoard />);
    fireEvent.click(screen.getByTestId("wire-p1-0-0"));
    expect(screen.getByTestId("cell-p1-0-0")).toContainElement(
      screen.getByTestId("confirm-action"),
    );
    fireEvent.click(screen.getByTestId("wire-p1-1-0"));
    expect(screen.getByTestId("cell-p1-1-0")).toContainElement(
      screen.getByTestId("confirm-action"),
    );
    fireEvent.click(screen.getByTestId("confirm-action"));
    expect(performAction).toHaveBeenCalledWith({
      type: "PLACE_INITIAL_INFO",
      target: { playerId: "p1", standIndex: 1, slotIndex: 0 },
    });
  });

  it("shows a waiting indicator after the player places their initial token", () => {
    useGameStore.setState({
      gameState: {
        ...projection,
        status: "setup",
        activePlayerId: "p2",
        legalActions: {},
      },
    });
    render(<GameBoard />);
    expect(screen.getByTestId("turn-indicator")).toHaveTextContent(
      "Chờ đồng đội",
    );
    expect(screen.queryByTestId("setup-action")).not.toBeInTheDocument();
    expect(screen.getByTestId("wire-p1-0-0")).not.toHaveClass(
      "wire-setup-option",
    );
  });

  it("closes the number chooser on an outside click, while allowing wire selection", () => {
    render(<GameBoard />);
    fireEvent.click(screen.getByTestId("wire-p2-0-0"));
    expect(screen.getByTestId("claim-popover")).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByTestId("wire-p1-0-0"));
    expect(screen.getByTestId("claim-popover")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("claim-3"));
    fireEvent.pointerDown(screen.getByTestId("board"));
    expect(screen.queryByTestId("claim-popover")).not.toBeInTheDocument();
    expect(useGameStore.getState().selectedTarget).toBeNull();
    expect(useGameStore.getState().selectedClaim).toBeNull();
    fireEvent.click(screen.getByTestId("wire-p2-0-0"));
    expect(screen.getByTestId("claim-popover")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("claim-popover")).not.toBeInTheDocument();
  });

  it("never puts hidden teammate color or value in the DOM", () => {
    const { container } = render(<GameBoard />);
    expect(container.innerHTML).not.toContain("SECRET_WIRE_VALUE");
    const hidden = screen.getByTestId("wire-p2-0-0");
    expect(hidden.outerHTML).not.toContain("red");
    expect(hidden).toHaveAccessibleName("Dây đồng đội, ô 1");
  });

  it("shows decimal positions only on own or revealed special wires", () => {
    const players = projection.players.map((player) => ({
      ...player,
      stands:
        player.id === "p1"
          ? [
              [
                {
                  slotIndex: 0,
                  state: "hidden" as const,
                  color: "yellow" as const,
                  value: "yellow",
                  sortKey: 1.1,
                },
                {
                  slotIndex: 1,
                  state: "hidden" as const,
                  color: "red" as const,
                  value: "red",
                  sortKey: 11.5,
                },
              ],
            ]
          : [
              [
                {
                  slotIndex: 0,
                  state: "hidden" as const,
                  color: "red" as const,
                  value: "red",
                  sortKey: 8.5,
                },
                {
                  slotIndex: 1,
                  state: "cut" as const,
                  color: "yellow" as const,
                  value: "yellow",
                  sortKey: 10.1,
                },
              ],
            ],
    }));
    useGameStore.setState({ gameState: { ...projection, players } });
    render(<GameBoard />);
    expect(screen.getByTestId("wire-p1-0-0")).toHaveTextContent("1.1");
    expect(screen.getByTestId("wire-p1-0-1")).toHaveTextContent("11.5");
    expect(screen.getByTestId("cut-wire-p2-0-1")).toHaveTextContent("10.1");
    expect(screen.getByTestId("wire-p2-0-0")).not.toHaveTextContent("8.5");
    expect(screen.getByTestId("wire-p2-0-0").outerHTML).not.toMatch(/red|8\.5/);
  });

  it("keeps each cut wire anchored to the same stand and slot", () => {
    render(<GameBoard />);
    const players = [...projection.players];
    players[1] = {
      ...players[1],
      stands: [
        [
          { slotIndex: 0, state: "cut", color: "blue", value: 3 },
          ...players[1].stands[0].slice(1),
        ],
      ],
    };
    act(() => useGameStore.setState({ gameState: { ...projection, players } }));
    const cell = screen.getByTestId("cell-p2-0-0");
    expect(cell).toContainElement(screen.getByTestId("slot-p2-0-0"));
    expect(cell).toContainElement(screen.getByTestId("cut-wire-p2-0-0"));
    expect(screen.getByTestId("cell-p2-0-1")).toContainElement(
      screen.getByTestId("cut-wire-p2-0-1"),
    );
  });

  it("uses server claims and sends a dual cut with the matching own wire", async () => {
    render(<GameBoard />);
    fireEvent.click(screen.getByTestId("wire-p2-0-0"));
    expect(screen.queryByTestId("claim-4")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("claim-3"));
    fireEvent.click(screen.getByTestId("confirm-action"));
    expect(performAction).toHaveBeenCalledWith({
      type: "DUAL_CUT",
      claim: 3,
      target: { playerId: "p2", standIndex: 0, slotIndex: 0 },
      ownWire: { playerId: "p1", standIndex: 0, slotIndex: 0 },
    });
  });

  it("requires choosing an own wire when several match", () => {
    const players = [...projection.players];
    players[0] = {
      ...players[0],
      stands: [
        [
          ...players[0].stands[0],
          { slotIndex: 2, state: "hidden", color: "blue", value: 3 },
        ],
      ],
    };
    useGameStore.setState({ gameState: { ...projection, players } });
    render(<GameBoard />);
    fireEvent.click(screen.getByTestId("wire-p2-0-0"));
    fireEvent.click(screen.getByTestId("claim-3"));
    expect(screen.getByTestId("wire-p1-0-0")).toHaveClass("wire-candidate");
    expect(screen.getByTestId("wire-p1-0-2")).toHaveClass("wire-candidate");
    expect(screen.getByTestId("confirm-action")).toBeDisabled();
    fireEvent.click(screen.getByTestId("wire-p1-0-2"));
    expect(screen.getByTestId("confirm-action")).toBeEnabled();
  });

  it("submits two detector targets and respects the server availability", () => {
    render(<GameBoard />);
    fireEvent.click(screen.getByTestId("own-character-card"));
    fireEvent.click(screen.getByTestId("character-use"));
    fireEvent.click(screen.getByTestId("wire-p2-0-0"));
    expect(screen.queryByTestId("claim-popover")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("wire-p2-0-2"));
    expect(screen.getByTestId("claim-popover")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("wire-p2-0-2"));
    expect(screen.queryByTestId("claim-popover")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("wire-p2-0-2"));
    fireEvent.click(screen.getByTestId("claim-3"));
    fireEvent.click(screen.getByTestId("confirm-action"));
    expect(performAction).toHaveBeenCalledWith({
      type: "USE_PERSONAL_EQUIPMENT",
      claim: 3,
      ownWire: { playerId: "p1", standIndex: 0, slotIndex: 0 },
      slots: [
        { playerId: "p2", standIndex: 0, slotIndex: 0 },
        { playerId: "p2", standIndex: 0, slotIndex: 2 },
      ],
    });
  });

  it("allows the teammate to resolve a detector choice outside their turn", () => {
    useGameStore.setState({
      gameState: {
        ...projection,
        activePlayerId: "p2",
        legalActions: { detectorChoices: [{ standIndex: 0, slotIndex: 0 }] },
      },
    });
    render(<GameBoard />);
    expect(screen.getByTestId("wire-p1-0-0")).toHaveClass(
      "wire-detector-choice",
    );
    expect(screen.getByLabelText("Lựa chọn Máy dò kép")).toHaveTextContent(
      "Chọn một dây được đánh dấu",
    );
    fireEvent.click(screen.getByTestId("wire-p1-0-0"));
    expect(performAction).toHaveBeenCalledWith({
      type: "RESOLVE_DETECTOR",
      target: { playerId: "p1", standIndex: 0, slotIndex: 0 },
    });
  });

  it("does not render a disband room button during gameplay even for host", () => {
    useGameStore.setState({ isHost: true });
    render(<GameBoard />);
    expect(screen.queryByText("Giải tán phòng")).not.toBeInTheDocument();
  });

  it("shows pause overlay and blocks interactions when a player is disconnected", () => {
    const deadline = new Date(Date.now() + 85_000).toISOString();
    useGameStore.setState({
      room: {
        roomId: 1,
        code: "ABCDEF",
        hostId: "p1",
        players: [
          { id: "p1", nickname: "An" },
          { id: "p2", nickname: "Bình" },
        ],
        gameId: 1,
        disconnectedPlayers: [
          {
            playerId: "p2",
            nickname: "Bình",
            disconnectedAt: new Date(Date.now() - 5_000).toISOString(),
            reconnectDeadline: deadline,
            remainingSeconds: 85,
          },
        ],
      },
    });
    render(<GameBoard />);
    expect(screen.getByTestId("disconnect-overlay")).toBeInTheDocument();
    expect(screen.getByTestId("disconnect-overlay")).toHaveTextContent("Bình");
    expect(screen.getByTestId("disconnect-countdown")).toHaveTextContent(
      /Còn lại: \d+s/,
    );
    fireEvent.click(screen.getByTestId("wire-p2-0-0"));
    expect(performAction).not.toHaveBeenCalled();
  });
});
