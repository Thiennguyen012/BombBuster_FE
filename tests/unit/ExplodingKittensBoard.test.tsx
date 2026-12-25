import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  act,
  within,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import ExplodingKittensBoard from "../../components/games/exploding-kittens/ExplodingKittensBoard";
import EkRoomPanel from "../../components/games/exploding-kittens/EkRoomPanel";
import { useGameStore } from "../../store/gameStore";
import {
  cardImage,
  cardType,
  sortHand,
} from "../../lib/games/exploding-kittens/cards";
import { getGame, GAMES } from "../../lib/games/registry";
import {
  EK_DEFAULT_OPTIONS,
  type EKView,
} from "../../lib/games/exploding-kittens/types";

const players = [
  { id: "p1", nickname: "Bình", ready: true },
  { id: "p2", nickname: "An", ready: true },
  { id: "p3", nickname: "Chi", ready: true },
];

function makeView(overrides: Partial<EKView> = {}): EKView {
  return {
    gameType: "exploding-kittens",
    phase: "TURN_ACTION",
    phaseDeadline: Date.now() + 30000,
    serverNow: Date.now(),
    options: EK_DEFAULT_OPTIONS,
    you: "p1",
    hand: ["DEFUSE_01", "ATTACK_01", "CAT_1_01", "CAT_1_02", "NOPE_02"],
    peek: null,
    players: [
      {
        id: "p1",
        seat: 0,
        status: "ALIVE",
        handCount: 5,
        graveyardCount: 0,
        killedBy: null,
        placement: null,
      },
      {
        id: "p2",
        seat: 1,
        status: "ALIVE",
        handCount: 8,
        graveyardCount: 0,
        killedBy: null,
        placement: null,
      },
      {
        id: "p3",
        seat: 2,
        status: "EXPLODED",
        handCount: 0,
        graveyardCount: 3,
        killedBy: "EXPLODING_KITTEN_01",
        placement: 3,
      },
    ],
    turn: { playerId: "p1", turnsRemaining: 1, underAttack: false },
    drawCount: 20,
    kittensLeft: 2,
    discardPile: [],
    pending: null,
    log: [],
    notices: [],
    winnerId: null,
    finished: false,
    ...overrides,
  };
}

describe("Exploding Kittens board", () => {
  const perform = vi.fn().mockResolvedValue(undefined);

  const setup = (view: EKView) =>
    useGameStore.setState({
      playerId: "p1",
      gameType: "exploding-kittens",
      genericState: view,
      version: 5,
      error: null,
      room: {
        roomId: 1,
        code: "ABCDEF",
        hostId: "p1",
        gameType: "exploding-kittens",
        players,
        gameId: 9,
      },
      performGameAction: perform,
      fetchGameState: vi.fn().mockResolvedValue(undefined),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it("shows the explosion screen when you blow up, once per game", async () => {
    const explodedView = () =>
      makeView({
        hand: [],
        turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
        players: makeView().players.map((p) =>
          p.id === "p1"
            ? {
                ...p,
                status: "EXPLODED" as const,
                handCount: 0,
                killedBy: "EXPLODING_KITTEN_02",
                placement: 3,
              }
            : p.id === "p3"
              ? {
                  ...p,
                  status: "ALIVE" as const,
                  killedBy: null,
                  placement: null,
                }
              : p,
        ),
      });
    setup(explodedView());
    const { unmount } = render(<ExplodingKittensBoard />);
    const boom = await screen.findByTestId("ek-boom");
    expect(boom).toHaveTextContent("BÙM!");
    expect(boom).toHaveTextContent("Hạng 3 / 3");
    expect(boom).toHaveTextContent("Lượt chuyển sang An");
    expect(boom.innerHTML).toContain(cardImage("EXPLODING_KITTEN_02"));
    fireEvent.click(screen.getByRole("button", { name: "Xem tiếp ván đấu" }));
    expect(screen.queryByTestId("ek-boom")).toBeNull();
    unmount();
    // Tải lại trang sau khi đã đóng: không hiện lại.
    render(<ExplodingKittensBoard />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByTestId("ek-boom")).toBeNull();
  });

  it("hides the card-taken toast after 5s even if the state keeps changing", () => {
    vi.useFakeTimers();
    try {
      setup(
        makeView({
          notices: [{ type: "LOST", cardId: "CAT_2_01", to: "p2" }],
        }),
      );
      render(<ExplodingKittensBoard />);
      expect(screen.getByText(/đã lấy/)).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(1000);
        useGameStore.setState({ version: 6, genericState: makeView() });
      });
      act(() => {
        vi.advanceTimersByTime(4100);
      });
      expect(screen.queryByText(/đã lấy/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps resolved cards in the action slot for 3s, then moves them to the discard", () => {
    vi.useFakeTimers();
    try {
      setup(
        makeView({
          phase: "REACTION_WINDOW",
          discardPile: ["SKIP_01"],
          pending: {
            action: {
              kind: "CARD",
              card: "SHUFFLE",
              by: "p1",
              cardIds: ["SHUFFLE_01"],
              target: null,
              named: null,
            },
            nopeChain: [],
            passes: [],
            order: ["p2"],
            responder: "p2",
          },
        }),
      );
      const { container } = render(<ExplodingKittensBoard />);
      const before = container.querySelector('[data-slot-card="SHUFFLE_01"]');
      expect(before).not.toBeNull();
      // Mọi người đồng ý: server đã đưa lá xuống chồng bỏ.
      act(() => {
        useGameStore.setState({
          version: 6,
          genericState: makeView({ discardPile: ["SKIP_01", "SHUFFLE_01"] }),
        });
      });
      act(() => {
        vi.advanceTimersByTime(10);
      });
      expect(screen.getByTestId("ek-reaction-done")).toHaveTextContent(
        "Đã áp dụng",
      );
      // Lá vẫn là đúng phần tử cũ: không bị gỡ ra rồi gắn lại (không bay vào lần nữa).
      expect(container.querySelector('[data-slot-card="SHUFFLE_01"]')).toBe(
        before,
      );
      expect(screen.getByTestId("ek-discard")).toHaveTextContent(
        "Chồng bỏ (1)",
      );
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.queryByTestId("ek-reaction-done")).toBeNull();
      expect(screen.getByTestId("ek-discard")).toHaveTextContent(
        "Chồng bỏ (2)",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the Favor card in the action slot until the card is given", () => {
    vi.useFakeTimers();
    try {
      const favor = {
        kind: "CARD" as const,
        card: "FAVOR",
        by: "p1",
        cardIds: ["FAVOR_01"],
        target: "p2",
        named: null,
      };
      setup(
        makeView({
          phase: "REACTION_WINDOW",
          pending: {
            action: favor,
            nopeChain: [],
            passes: [],
            order: ["p2"],
            responder: "p2",
          },
        }),
      );
      render(<ExplodingKittensBoard />);
      act(() => {
        useGameStore.setState({
          version: 6,
          genericState: makeView({
            phase: "AWAITING_FAVOR_CHOICE",
            discardPile: ["FAVOR_01"],
            pending: { favor: { from: "p2", to: "p1" } },
          }),
        });
      });
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByTestId("ek-reaction-done")).toHaveTextContent(
        "Chờ An đưa bài",
      );
      expect(screen.getByTestId("ek-discard")).toHaveTextContent(
        "Chồng bỏ (0)",
      );
      act(() => {
        useGameStore.setState({
          version: 7,
          genericState: makeView({ discardPile: ["FAVOR_01"] }),
        });
      });
      act(() => {
        vi.advanceTimersByTime(1300);
      });
      expect(screen.queryByTestId("ek-reaction-done")).toBeNull();
      expect(screen.getByTestId("ek-discard")).toHaveTextContent(
        "Chồng bỏ (1)",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the final results only after the explosion screen is closed", async () => {
    setup(
      makeView({
        hand: [],
        phase: "GAME_OVER",
        finished: true,
        winnerId: "p2",
        players: makeView().players.map((p) =>
          p.id === "p1"
            ? {
                ...p,
                status: "EXPLODED" as const,
                handCount: 0,
                killedBy: "EXPLODING_KITTEN_02",
                placement: 2,
              }
            : p.id === "p2"
              ? { ...p, placement: 1 }
              : p,
        ),
      }),
    );
    render(<ExplodingKittensBoard />);
    await screen.findByTestId("ek-boom");
    expect(screen.queryByText(/thắng/)).toBeNull();
    // Hết ván: màn hình nổ chỉ có nút xem kết quả.
    expect(screen.queryByRole("button", { name: "Rời phòng" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Xem kết quả" }));
    expect(screen.queryByTestId("ek-boom")).toBeNull();
    expect(screen.getByText(/An thắng/)).toBeInTheDocument();
    // Bảng xếp hạng chỉ có nút về phòng chờ.
    expect(
      screen.getByRole("button", { name: "Về phòng chờ" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rời phòng" })).toBeNull();
  });

  it("tells everyone when another player draws a kitten and explodes", () => {
    vi.useFakeTimers();
    try {
      setup(
        makeView({
          turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
          log: [{ seq: 1, type: "TURN", by: "p2" }],
        }),
      );
      render(<ExplodingKittensBoard />);
      expect(screen.queryByTestId("ek-kitten-alert")).toBeNull();
      act(() => {
        useGameStore.setState({
          version: 6,
          genericState: makeView({
            log: [
              { seq: 1, type: "TURN", by: "p2" },
              { seq: 2, type: "DRAW", by: "p2" },
              { seq: 3, type: "KITTEN_DRAWN", by: "p2" },
              {
                seq: 4,
                type: "EXPLODED",
                by: "p2",
                kitten: "EXPLODING_KITTEN_03",
              },
            ],
          }),
        });
      });
      // Trước hết là hiệu ứng nổ tại ghế người đó (cả bàn thấy), chưa có thông báo.
      act(() => {
        vi.advanceTimersByTime(800);
      });
      expect(screen.getByTestId("ek-seat-p2")).toHaveClass("ek-seat-boom");
      expect(screen.getByTestId("ek-blast")).toHaveTextContent("BÙM!");
      expect(screen.queryByTestId("ek-kitten-alert")).toBeNull();
      // Nổ xong mới báo, kèm đúng lá Kitten người đó rút.
      act(() => {
        vi.advanceTimersByTime(1100);
      });
      expect(screen.queryByTestId("ek-blast")).toBeNull();
      const alert = screen.getByTestId("ek-kitten-alert");
      expect(alert).toHaveTextContent("An đã bị con mèo!");
      expect(alert.innerHTML).toContain(cardImage("EXPLODING_KITTEN_03"));
      // Có thêm mục log mới trong lúc đang báo: thông báo vẫn tự tắt đúng hạn.
      act(() => {
        useGameStore.setState({
          version: 7,
          genericState: makeView({
            log: [
              { seq: 1, type: "TURN", by: "p2" },
              { seq: 5, type: "TURN", by: "p1" },
            ],
          }),
        });
      });
      act(() => {
        vi.advanceTimersByTime(2700);
      });
      expect(screen.queryByTestId("ek-kitten-alert")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows which kitten another player drew while they decide on Defuse", () => {
    setup(
      makeView({
        phase: "AWAITING_DEFUSE",
        turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
        pending: { defuse: { player: "p2" } },
        log: [
          { seq: 1, type: "DRAW", by: "p2" },
          {
            seq: 2,
            type: "KITTEN_DRAWN",
            by: "p2",
            kitten: "EXPLODING_KITTEN_02",
          },
        ],
      }),
    );
    render(<ExplodingKittensBoard />);
    const alert = screen.getByTestId("ek-kitten-alert");
    expect(alert).toHaveTextContent("An rút trúng Mèo Nổ");
    expect(alert).toHaveTextContent(
      "Đang chờ An quyết định có dùng Defuse hay không.",
    );
    expect(alert.innerHTML).toContain(cardImage("EXPLODING_KITTEN_02"));
    expect(screen.queryByTestId("ek-defuse-prompt")).toBeNull();
  });

  it("animates a kitten being put back into the draw pile", () => {
    const original = Element.prototype.animate;
    // jsdom không có Web Animations: giả lập để hiệu ứng được dựng ra.
    Element.prototype.animate = vi.fn(
      () =>
        ({
          cancel: vi.fn(),
          onfinish: null,
          oncancel: null,
        }) as unknown as Animation,
    );
    try {
      setup(
        makeView({
          turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
          log: [{ seq: 1, type: "DEFUSED", by: "p2" }],
        }),
      );
      render(<ExplodingKittensBoard />);
      expect(screen.queryByTestId("ek-flight-place")).toBeNull();
      act(() => {
        useGameStore.setState({
          version: 6,
          genericState: makeView({
            turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
            log: [
              { seq: 1, type: "DEFUSED", by: "p2" },
              { seq: 2, type: "KITTEN_PLACED", by: "p2" },
            ],
          }),
        });
      });
      const flight = screen.getByTestId("ek-flight-place");
      // Người khác chỉ thấy lá úp: không lộ mặt Exploding Kitten.
      expect(flight).not.toHaveTextContent("Exploding Kitten");
    } finally {
      Element.prototype.animate = original;
    }
  });

  it("shows own hand and only counts for opponents", () => {
    setup(makeView());
    render(<ExplodingKittensBoard />);
    expect(screen.getByTestId("ek-banner")).toHaveTextContent("Lượt của bạn");
    expect(screen.getByRole("button", { name: "Attack" })).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Beard Cat" })).toHaveLength(
      2,
    );
    expect(screen.getByTestId("ek-seat-p2")).toHaveTextContent("8");
    expect(screen.getByTestId("ek-seat-p3")).toHaveTextContent("Đã nổ");
  });

  it("draws and ends the turn", () => {
    setup(makeView());
    render(<ExplodingKittensBoard />);
    fireEvent.click(screen.getByRole("button", { name: /Rút bài/ }));
    expect(perform).toHaveBeenCalledWith({ type: "DRAW" });
  });

  it("plays a single action card", () => {
    setup(makeView());
    render(<ExplodingKittensBoard />);
    fireEvent.click(screen.getByRole("button", { name: "Attack" }));
    fireEvent.click(screen.getByRole("button", { name: "Đánh Attack" }));
    expect(perform).toHaveBeenCalledWith({
      type: "PLAY_CARD",
      cardId: "ATTACK_01",
    });
  });

  it("favor: play the card first, then pick the target on the table", () => {
    setup(makeView({ hand: ["FAVOR_01", "ATTACK_01"] }));
    render(<ExplodingKittensBoard />);
    fireEvent.click(screen.getByRole("button", { name: "Favor" }));
    fireEvent.click(screen.getByRole("button", { name: "Đánh Favor" }));
    expect(perform).not.toHaveBeenCalled();
    expect(screen.getByText(/Chọn một đối thủ/)).toBeVisible();
    fireEvent.click(screen.getByTestId("ek-seat-p2"));
    expect(perform).toHaveBeenCalledWith({
      type: "PLAY_CARD",
      cardId: "FAVOR_01",
      targetPlayerId: "p2",
    });
  });

  it("plays a pair, then picks the target", () => {
    setup(makeView());
    render(<ExplodingKittensBoard />);
    for (const card of screen.getAllByRole("button", { name: "Beard Cat" })) {
      fireEvent.click(card);
    }
    fireEvent.click(screen.getByRole("button", { name: "Đánh đôi" }));
    fireEvent.click(screen.getByTestId("ek-seat-p2"));
    expect(perform).toHaveBeenCalledWith({
      type: "PLAY_COMBO",
      cardIds: ["CAT_1_01", "CAT_1_02"],
      targetPlayerId: "p2",
    });
  });

  it("plays a triple: name a card, then pick the target", () => {
    setup(
      makeView({
        hand: ["CAT_1_01", "CAT_1_02", "CAT_1_03", "ATTACK_01"],
      }),
    );
    render(<ExplodingKittensBoard />);
    for (const card of screen.getAllByRole("button", { name: "Beard Cat" })) {
      fireEvent.click(card);
    }
    const play = screen.getByRole("button", { name: "Đánh bộ ba" });
    expect(play).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Gọi tên lá muốn lấy" }),
    );
    const picker = within(screen.getByTestId("ek-name-picker"));
    fireEvent.change(picker.getByRole("searchbox", { name: "Tìm lá" }), {
      target: { value: "defu" },
    });
    expect(picker.queryByRole("button", { name: "Nope" })).toBeNull();
    fireEvent.click(picker.getByRole("button", { name: "Defuse" }));
    expect(screen.queryByTestId("ek-name-picker")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Gọi tên lá muốn lấy" }),
    ).toHaveTextContent("Gọi: Defuse");
    fireEvent.click(play);
    fireEvent.click(screen.getByTestId("ek-seat-p2"));
    expect(perform).toHaveBeenCalledWith({
      type: "PLAY_COMBO",
      cardIds: ["CAT_1_01", "CAT_1_02", "CAT_1_03"],
      targetPlayerId: "p2",
      namedCardType: "DEFUSE",
    });
  });

  it("announces your turn with a banner that goes away", async () => {
    setup(makeView());
    render(<ExplodingKittensBoard />);
    expect(await screen.findByTestId("ek-turn-banner")).toHaveTextContent(
      "Lượt của bạn",
    );
    await waitFor(
      () => expect(screen.queryByTestId("ek-turn-banner")).toBeNull(),
      { timeout: 3000 },
    );
  });

  it("does not re-announce the turn after a card resolves", async () => {
    setup(makeView());
    const { rerender } = render(<ExplodingKittensBoard />);
    await screen.findByTestId("ek-turn-banner");
    await waitFor(
      () => expect(screen.queryByTestId("ek-turn-banner")).toBeNull(),
      { timeout: 3000 },
    );
    // Đánh Shuffle -> chờ đồng ý -> quay lại TURN_ACTION của chính mình.
    setup(
      makeView({
        phase: "REACTION_WINDOW",
        pending: {
          action: {
            kind: "CARD",
            card: "SHUFFLE",
            by: "p1",
            cardIds: ["SHUFFLE_01"],
            target: null,
            named: null,
          },
          nopeChain: [],
          passes: [],
          order: ["p2"],
          responder: "p2",
        },
      }),
    );
    rerender(<ExplodingKittensBoard />);
    setup(makeView());
    rerender(<ExplodingKittensBoard />);
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByTestId("ek-turn-banner")).toBeNull();
  });

  it("does not re-announce the same turn after a page reload", async () => {
    sessionStorage.clear();
    setup(makeView());
    const first = render(<ExplodingKittensBoard />);
    await screen.findByTestId("ek-turn-banner");
    first.unmount();
    // "Tải lại": component mới, cùng lượt.
    render(<ExplodingKittensBoard />);
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByTestId("ek-turn-banner")).toBeNull();
  });

  it("plays the shuffle effect when the draw pile gets shuffled", () => {
    setup(makeView());
    const { rerender } = render(<ExplodingKittensBoard />);
    expect(screen.queryByTestId("ek-shuffle-fx")).toBeNull();
    setup(makeView({ log: [{ seq: 50, type: "SHUFFLED", by: "p2" }] }));
    rerender(<ExplodingKittensBoard />);
    expect(screen.getByTestId("ek-shuffle-fx")).toBeInTheDocument();
  });

  it("shows a miss bubble when a named triple finds nothing", () => {
    setup(makeView());
    const { rerender } = render(<ExplodingKittensBoard />);
    setup(
      makeView({
        log: [
          {
            seq: 60,
            type: "COMBO_RESULT",
            by: "p1",
            target: "p2",
            named: "DEFUSE",
            success: false,
          },
        ],
      }),
    );
    rerender(<ExplodingKittensBoard />);
    expect(screen.getByTestId("ek-flight-miss")).toHaveTextContent(
      "Không có Defuse",
    );
    expect(screen.getByText(/mất trắng 3 lá/)).toBeInTheDocument();
  });

  it("zooms a card with the eye button and closes on backdrop click", () => {
    setup(makeView());
    render(<ExplodingKittensBoard />);
    fireEvent.click(screen.getByRole("button", { name: "Phóng to Attack" }));
    const layer = screen.getByTestId("ek-zoom-layer");
    expect(layer).toHaveTextContent("Attack");
    // Không chọn lá khi bấm con mắt.
    expect(screen.getByRole("button", { name: "Attack" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    fireEvent.click(layer);
    expect(screen.queryByTestId("ek-zoom-layer")).toBeNull();
  });

  it("cannot act when it is not your turn", () => {
    setup(
      makeView({
        turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
      }),
    );
    render(<ExplodingKittensBoard />);
    expect(
      screen.queryByRole("button", { name: /Rút bài/ }),
    ).not.toBeInTheDocument();
  });

  it("can Nope during a reaction window using the observed chain length", () => {
    setup(
      makeView({
        phase: "REACTION_WINDOW",
        turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
        pending: {
          action: {
            kind: "CARD",
            card: "SHUFFLE",
            by: "p2",
            cardIds: ["SHUFFLE_01"],
            target: null,
            named: null,
          },
          nopeChain: [{ by: "p3", cardId: "NOPE_01" }],
          passes: [],
          order: ["p1", "p2", "p4"],
          responder: "p1",
        },
      }),
    );
    render(<ExplodingKittensBoard />);
    fireEvent.click(screen.getByRole("button", { name: "NOPE!" }));
    expect(perform).toHaveBeenCalledWith({
      type: "PLAY_NOPE",
      cardId: "NOPE_02",
      chainLength: 1,
    });
  });

  it("without a Nope the responder only gets an agree button", () => {
    setup(
      makeView({
        hand: ["ATTACK_01"],
        phase: "REACTION_WINDOW",
        turn: { playerId: "p2", turnsRemaining: 1, underAttack: false },
        pending: {
          action: {
            kind: "CARD",
            card: "SKIP",
            by: "p2",
            cardIds: ["SKIP_01"],
            target: null,
            named: null,
          },
          nopeChain: [],
          passes: [],
          order: ["p1", "p3"],
          responder: "p1",
        },
      }),
    );
    render(<ExplodingKittensBoard />);
    expect(screen.queryByRole("button", { name: "NOPE!" })).toBeNull();
    expect(perform).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Đồng ý" }));
    expect(perform).toHaveBeenCalledWith({
      type: "PASS_REACTION",
      chainLength: 0,
    });
  });

  it("shows no buttons while another player is deciding", async () => {
    setup(
      makeView({
        hand: ["ATTACK_01", "NOPE_02"],
        phase: "REACTION_WINDOW",
        turn: { playerId: "p1", turnsRemaining: 1, underAttack: false },
        pending: {
          action: {
            kind: "CARD",
            card: "SKIP",
            by: "p1",
            cardIds: ["SKIP_01"],
            target: null,
            named: null,
          },
          nopeChain: [],
          passes: [],
          order: ["p2"],
          responder: "p2",
        },
      }),
    );
    render(<ExplodingKittensBoard />);
    expect(screen.getByTestId("ek-reaction")).toHaveTextContent(/Chờ/);
    // Đồng hồ nằm trên ghế người đang quyết định, góc trên vẫn ghi lượt của ai.
    expect(
      within(screen.getByTestId("ek-seat-p2")).getByTestId("ek-thinking"),
    ).toHaveTextContent(/Suy nghĩ… \d+s/);
    expect(screen.getByTestId("ek-banner")).toHaveTextContent("Lượt của");
    expect(screen.queryByRole("button", { name: "NOPE!" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Đồng ý" })).toBeNull();
  });

  it("offers the defuse prompt after drawing a kitten", () => {
    setup(
      makeView({
        phase: "AWAITING_DEFUSE",
        pending: { defuse: { player: "p1" } },
      }),
    );
    render(<ExplodingKittensBoard />);
    const prompt = screen.getByTestId("ek-defuse-prompt");
    expect(prompt).toHaveTextContent("Bạn rút trúng Mèo Nổ");
    expect(prompt).toHaveTextContent("Bạn đang có 1 Defuse");
    expect(screen.getByTestId("ek-hand-locked")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dùng Defuse" }));
    expect(perform).toHaveBeenCalledWith({
      type: "USE_DEFUSE",
      cardId: "DEFUSE_01",
    });
    perform.mockClear();
    // Bấm thẳng vào lá Defuse trên tay cũng là dùng Defuse; lá khác thì không làm gì.
    fireEvent.click(screen.getByRole("button", { name: "Attack" }));
    expect(perform).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Defuse" }));
    expect(perform).toHaveBeenCalledWith({
      type: "USE_DEFUSE",
      cardId: "DEFUSE_01",
    });
    perform.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Chấp nhận nổ" }));
    expect(perform).toHaveBeenCalledWith({ type: "USE_DEFUSE" });
  });

  it("places the kitten at the chosen depth", () => {
    setup(
      makeView({
        phase: "AWAITING_KITTEN_PLACEMENT",
        pending: { placement: { player: "p1", pileSize: 10 } },
      }),
    );
    render(<ExplodingKittensBoard />);
    expect(screen.getByTestId("ek-kitten-placement")).toHaveTextContent(
      "Đã gỡ bom",
    );
    // 10 lá trong chồng -> 11 chỗ có thể nhét.
    expect(screen.getByTestId("ek-place-hint")).toHaveTextContent(
      "vị trí #1 / 11",
    );
    fireEvent.click(screen.getByRole("button", { name: "Thứ 3" }));
    expect(screen.getByTestId("ek-place-hint")).toHaveTextContent(
      "vị trí #3 / 11",
    );
    fireEvent.click(screen.getByRole("button", { name: "Dưới cùng" }));
    fireEvent.click(screen.getByRole("button", { name: "Đặt vào vị trí #11" }));
    expect(perform).toHaveBeenCalledWith({
      type: "PLACE_KITTEN",
      position: 10,
    });
    // Bài trên tay bị khoá khi đang đặt.
    perform.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Attack" }));
    expect(perform).not.toHaveBeenCalled();
  });

  it("lets the favor giver click a hand card directly (no modal)", () => {
    setup(
      makeView({
        phase: "AWAITING_FAVOR_CHOICE",
        pending: { favor: { from: "p1", to: "p2" } },
      }),
    );
    render(<ExplodingKittensBoard />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("ek-give-hint")).toHaveTextContent("để đưa cho");
    fireEvent.click(screen.getByRole("button", { name: "Attack" }));
    expect(perform).toHaveBeenCalledWith({
      type: "GIVE_FAVOR_CARD",
      cardId: "ATTACK_01",
    });
  });

  it("can group identical discarded cards with a copy count", () => {
    setup(
      makeView({
        discardPile: ["SKIP_01", "NOPE_01", "SKIP_02", "CAT_1_01", "SKIP_03"],
      }),
    );
    render(<ExplodingKittensBoard />);
    fireEvent.click(screen.getByTestId("ek-discard"));
    const list = screen.getByTestId("ek-discard-list");
    expect(within(list).getAllByText("Skip")).toHaveLength(3);
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Gộp lá giống nhau" }),
    );
    const groups = screen.getAllByTestId("ek-discard-group");
    // Xếp theo lần xuất hiện gần nhất: Skip, Beard Cat, Nope.
    expect(groups.map((g) => g.textContent)).toEqual([
      expect.stringContaining("x3"),
      expect.stringContaining("x1"),
      expect.stringContaining("x1"),
    ]);
    expect(groups[0]).toHaveTextContent("Skip");
    expect(groups[1]).toHaveTextContent("Beard Cat");
    expect(groups[2]).toHaveTextContent("Nope");
    expect(list).toHaveClass("ek-scroll");
  });

  it("opens the discard pile to browse every discarded card", () => {
    setup(makeView({ discardPile: ["SKIP_01", "ATTACK_02", "NOPE_01"] }));
    render(<ExplodingKittensBoard />);
    fireEvent.click(screen.getByTestId("ek-discard"));
    const list = screen.getByTestId("ek-discard-list");
    expect(list).toHaveTextContent("Nope");
    expect(list).toHaveTextContent("Skip");
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByTestId("ek-discard-list")).toBeNull();
  });

  it("asks for confirmation before leaving the table", async () => {
    const leaveRoom = vi.fn().mockResolvedValue(undefined);
    setup(makeView());
    useGameStore.setState({ leaveRoom, screen: "game" });
    render(<ExplodingKittensBoard />);
    fireEvent.click(screen.getByTestId("settings-leave"));
    expect(leaveRoom).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("leave-confirm"));
    await waitFor(() => expect(leaveRoom).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Không thể rời phòng",
    );
  });

  it("pauses the table while a player is disconnected", () => {
    setup(makeView());
    useGameStore.setState({
      room: {
        roomId: 1,
        code: "ABCDEF",
        hostId: "p1",
        gameType: "exploding-kittens",
        players,
        gameId: 9,
        disconnectedPlayers: [
          {
            playerId: "p2",
            nickname: "An",
            disconnectedAt: new Date().toISOString(),
            reconnectDeadline: new Date(Date.now() + 60_000).toISOString(),
            remainingSeconds: 60,
          },
        ],
      },
    });
    render(<ExplodingKittensBoard />);
    expect(screen.getByTestId("disconnect-overlay")).toHaveTextContent("An");
  });

  it("marks a player who left the table", () => {
    const view = makeView();
    view.players[2] = { ...view.players[2], status: "LEFT" };
    setup(view);
    render(<ExplodingKittensBoard />);
    expect(screen.getByTestId("ek-seat-p3")).toBeInTheDocument();
  });

  it("shows only my peek and the final ranking", () => {
    setup(makeView({ peek: ["SKIP_01", "SHUFFLE_02", "EXPLODING_KITTEN_02"] }));
    const { unmount } = render(<ExplodingKittensBoard />);
    // Kết quả mới hiện ở giữa màn hình; OK để đóng, vẫn xem lại được ở ô See the Future.
    const modal = screen.getByTestId("ek-peek-modal");
    expect(modal).toHaveTextContent("Shuffle");
    expect(modal).toHaveTextContent(/Có Mèo Nổ/);
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByTestId("ek-peek-modal")).toBeNull();
    expect(screen.getByTestId("ek-peek")).toHaveTextContent("Shuffle");
    expect(screen.getByText(/Có Mèo Nổ/)).toBeVisible();
    unmount();

    setup(makeView({ finished: true, phase: "GAME_OVER", winnerId: "p1" }));
    render(<ExplodingKittensBoard />);
    // Người thắng thấy màn "BẠN THẮNG!" trước, bấm OK mới tới bảng xếp hạng.
    expect(screen.getByTestId("ek-win")).toHaveTextContent("BẠN THẮNG!");
    expect(screen.queryByText("Về phòng chờ")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByTestId("ek-win")).toBeNull();
    expect(screen.getByText(/Bạn là người sống sót cuối cùng/)).toBeVisible();
  });

  it("pauses about 3 seconds after the game ends before showing results", () => {
    vi.useFakeTimers();
    try {
      setup(makeView());
      render(<ExplodingKittensBoard />);
      act(() => {
        useGameStore.setState({
          genericState: makeView({
            finished: true,
            phase: "GAME_OVER",
            winnerId: "p2",
          }),
        });
      });
      expect(screen.queryByText("Về phòng chờ")).toBeNull();
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.getByText("Về phòng chờ")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Exploding Kittens room panel and registry", () => {
  it("lets only the host change room options", () => {
    const setRoomOptions = vi.fn().mockResolvedValue(undefined);
    useGameStore.setState({
      isHost: true,
      setRoomOptions,
      room: {
        roomId: 1,
        code: "ABCDEF",
        hostId: "p1",
        gameType: "exploding-kittens",
        players,
        gameId: null,
        options: { turnTimeoutMs: 45000 },
      },
    });
    const { unmount } = render(<EkRoomPanel />);
    fireEvent.change(screen.getByDisplayValue("45 giây"), {
      target: { value: "60000" },
    });
    expect(setRoomOptions).toHaveBeenCalledWith(
      expect.objectContaining({ turnTimeoutMs: 60000, combosEnabled: true }),
    );
    fireEvent.change(
      screen.getByRole("combobox", {
        name: "Thời gian Đồng ý / Nope mỗi người",
      }),
      { target: { value: "20000" } },
    );
    expect(setRoomOptions).toHaveBeenCalledWith(
      expect.objectContaining({ reactionTurnMs: 20000 }),
    );
    unmount();
    useGameStore.setState({ isHost: false });
    render(<EkRoomPanel />);
    expect(screen.getByDisplayValue("45 giây")).toBeDisabled();
  });

  it("maps card ids to art and registry entries", () => {
    expect(cardType("CAT_3_02")).toBe("CAT_3");
    expect(cardType("SEE_THE_FUTURE_05")).toBe("SEE_THE_FUTURE");
    expect(cardImage("EXPLODING_KITTEN_02")).toContain("exploding%20kitten/");
    expect(cardImage("CAT_1_01")).toContain("Beard-Cat.jpg");
    expect(cardImage("CAT_2_02")).toContain("Tacocat.jpg");
    expect(cardImage("CAT_3_03")).toContain("Rainbow-Ralphing-Cat.jpg");
    expect(cardImage("CAT_4_04")).toContain("Hairy-Potato-Cat.jpg");
    expect(cardImage("CAT_5_04")).toContain("Cattermelon.jpg");
    expect(sortHand(["CAT_1_01", "DEFUSE_02", "NOPE_01"])).toEqual([
      "DEFUSE_02",
      "NOPE_01",
      "CAT_1_01",
    ]);
    expect(GAMES.map((g) => g.slug)).toEqual([
      "bombbusters",
      "exploding-kittens",
      "catan",
      "side-effect",
    ]);
    expect(getGame("exploding-kittens").Board).toBeDefined();
    expect(getGame("unknown").slug).toBe("bombbusters");
    expect(getGame("bombbusters").Board).toBeUndefined();
  });
});
