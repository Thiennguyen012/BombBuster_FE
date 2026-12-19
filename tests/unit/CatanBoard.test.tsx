import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import CatanBoard from "../../components/games/catan/CatanBoard";
import { DICE_ROLL_MS } from "../../components/games/catan/DiceRoll";
import CatanRoomPanel from "../../components/games/catan/CatanRoomPanel";
import { useGameStore } from "../../store/gameStore";
import { getGame } from "../../lib/games/registry";
import { CATALOG, gameByPath, gameTags } from "../../lib/games/catalog";
import { describeLog, pips } from "../../lib/games/catan/text";
import type { Cards, CatanView, Resource } from "../../lib/games/catan/types";
import fixture from "./fixtures/catanView.json";
import fixtureExt from "./fixtures/catanViewExt.json";
import { useSoundboard } from "../../store/soundboard";
import { useVoicePresence } from "../../store/voicePresence";

/** View thật sinh từ PlayerView (be) — xem tests/unit/fixtures/catanView.json. */
const base = fixture as unknown as CatanView;

const players = [
  { id: "p1", nickname: "Bình", ready: true },
  { id: "p2", nickname: "An", ready: true },
  { id: "p3", nickname: "Chi", ready: true },
];

function makeView(overrides: Partial<CatanView> = {}): CatanView {
  const now = Date.now();
  return {
    ...structuredClone(base),
    serverNow: now,
    phaseDeadline: now + 60000,
    ...overrides,
  };
}

describe("Catan board", () => {
  const perform = vi.fn().mockResolvedValue(undefined);

  const setup = (view: CatanView, playerId = "p1") =>
    useGameStore.setState({
      playerId,
      gameType: "catan",
      genericState: view,
      version: 3,
      error: null,
      room: {
        roomId: 1,
        code: "ABCDEF",
        hostId: "p1",
        gameType: "catan",
        players,
        gameId: 4,
      },
      performGameAction: perform,
      fetchGameState: vi.fn().mockResolvedValue(undefined),
    });

  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("places the robber randomly from the button above it, falling back to the desert", async () => {
    const view = makeView({
      phase: "MOVE_ROBBER",
      board: { ...base.board, robberHex: "H4" },
      legal: { ...base.legal, robberHexes: ["H1", "H2", "H8"] },
    });
    setup(view);
    render(<CatanBoard />);
    const button = screen.getByTestId("ct-robber-random");
    await act(async () => {
      fireEvent.click(button);
    });
    const first = perform.mock.calls[0][0];
    expect(first.type).toBe("MOVE_ROBBER");
    expect(["H1", "H2", "H8"]).toContain(first.hex);
    // Store vẫn chờ dời Kẻ cướp (giả lập bị từ chối): đặt lại về sa mạc H8.
    if (first.hex !== "H8")
      expect(perform).toHaveBeenLastCalledWith({
        type: "MOVE_ROBBER",
        hex: "H8",
      });
  });

  it("hides the random robber button when it is not my move", () => {
    setup(
      makeView({
        phase: "MOVE_ROBBER",
        turn: { ...base.turn, playerId: "p2" },
        legal: { ...base.legal, robberHexes: undefined },
      }),
    );
    render(<CatanBoard />);
    expect(screen.queryByTestId("ct-robber-random")).toBeNull();
  });

  it("pulses the avatar ring of players talking or playing a soundboard clip", () => {
    setup(makeView());
    render(<CatanBoard />);
    const avatarOf = (id: string) =>
      screen.getByTestId(`ct-player-${id}`).querySelector(".ct-avatar");
    expect(avatarOf("p2")).not.toHaveClass("voice-avatar-speaking");
    act(() => useVoicePresence.getState().update("p2", "speaking"));
    expect(avatarOf("p2")).toHaveClass("voice-avatar-speaking");
    act(() => useSoundboard.getState().setPlayingPlayerIds(["p1"]));
    expect(avatarOf("p1")).toHaveClass("voice-avatar-speaking");
    act(() => {
      useVoicePresence.getState().clear();
      useSoundboard.getState().setPlayingPlayerIds([]);
    });
    expect(avatarOf("p2")).not.toHaveClass("voice-avatar-speaking");
    expect(avatarOf("p1")).not.toHaveClass("voice-avatar-speaking");
  });

  it("renders the island, pieces, players and the hand", () => {
    setup(makeView());
    render(<CatanBoard />);
    const map = screen.getByTestId("ct-map");
    expect(map.querySelectorAll("[data-testid^='ct-hex-']")).toHaveLength(19);
    expect(map.querySelectorAll("[data-testid^='ct-port-']")).toHaveLength(9);
    expect(map.querySelectorAll("[data-testid^='ct-building-']").length).toBe(
      Object.keys(base.buildings).length,
    );
    expect(screen.getByTestId("ct-robber")).toBeInTheDocument();
    expect(screen.getByTestId("ct-player-p2")).toHaveTextContent("An");
    expect(screen.getByTestId("ct-status")).toHaveTextContent("Lượt của bạn");
    const hand = screen.getByTestId("ct-hand");
    expect(within(hand).getByLabelText("3 Quặng")).toBeInTheDocument();
    expect(screen.getByTestId("ct-dice")).toHaveAttribute(
      "aria-label",
      "Xúc xắc: 8",
    );
    // Lá phát triển: Hiệp sĩ chơi được, Độc quyền vừa mua thì chưa.
    expect(screen.getByTestId("ct-dev-KNIGHT")).toHaveAttribute(
      "aria-disabled",
      "false",
    );
    expect(screen.getByTestId("ct-dev-MONOPOLY")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByTestId("ct-dev-VICTORY_POINT")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    // Cột trái: bạn đứng đầu, thẻ đối thủ có 4 ô số liệu.
    const cards = screen.getAllByTestId(/^ct-player-/);
    expect(cards[0]).toHaveAttribute("data-testid", "ct-player-p1");
    const p2 = base.players.find((p) => p.id === "p2")!;
    expect(
      within(screen.getByTestId("ct-player-p2")).getByLabelText(
        `${p2.handCount} Lá tài nguyên`,
      ),
    ).toHaveTextContent(String(p2.handCount));
  });

  it("builds a road by tapping a highlighted edge and confirming", () => {
    const view = makeView();
    setup(view);
    render(<CatanBoard />);
    const edge = view.legal!.roadEdges![0];
    fireEvent.click(screen.getByTestId(`ct-edge-${edge}`));
    expect(perform).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("ct-build-cancel"));
    expect(screen.queryByTestId("ct-pending")).toBeNull();
    fireEvent.click(screen.getByTestId(`ct-edge-${edge}`));
    fireEvent.click(screen.getByTestId("ct-build-confirm"));
    expect(perform).toHaveBeenCalledWith({ type: "BUILD_ROAD", edge });
  });

  it("shows only the awards the player holds next to the development cards", () => {
    const view = makeView();
    view.awards = { longestRoute: "p1", largestArmy: "p2" };
    setup(view);
    const { unmount } = render(<CatanBoard />);
    const hand = screen.getByTestId("ct-hand");
    expect(within(hand).getByTestId("ct-award-ROUTE")).toHaveTextContent("Bạn");
    expect(within(hand).queryByTestId("ct-award-ARMY")).toBeNull();
    unmount();

    const none = makeView();
    none.awards = { longestRoute: null, largestArmy: "p2" };
    setup(none);
    render(<CatanBoard />);
    // Khung vẫn có nhưng trống khi mình không giữ danh hiệu nào.
    const awards = screen.getByTestId("ct-awards");
    expect(awards).toHaveTextContent("Danh hiệu");
    expect(within(awards).queryByTestId(/^ct-award-/)).toBeNull();
  });

  it("warns at the cursor when the player cannot afford a build spot", () => {
    const view = makeView();
    view.legal!.build = { ...view.legal!.build!, ROAD: false };
    view.me!.hand = { BRICK: 1, WOOD: 0, WOOL: 0, WHEAT: 0, ORE: 0 };
    setup(view);
    render(<CatanBoard />);
    const edge = view.legal!.roadEdges![0];
    const mark = screen.getByTestId(`ct-edge-${edge}`);
    expect(mark).toHaveAttribute("data-locked", "true");
    fireEvent.click(mark, { clientX: 120, clientY: 80 });
    expect(perform).not.toHaveBeenCalled();
    expect(screen.queryByTestId("ct-pending")).toBeNull();
    const tip = screen.getByTestId("ct-cursor-tip");
    expect(tip).toHaveTextContent("Không đủ nguyên liệu để xây đường");
    expect(tip).toHaveTextContent("thiếu 1 Gỗ");
    expect(tip).toHaveStyle({ left: "120px", top: "80px" });
  });

  it("warns that the piece limit is reached when tapping a spot with no pieces left", () => {
    const view = makeView();
    const meIdx = view.players.findIndex((p) => p.id === view.you);
    // Đủ nguyên liệu nhưng đã xây đủ 15 đường / 5 làng / 4 thành phố: BE vẫn trả vị trí, build = false.
    view.players[meIdx] = {
      ...view.players[meIdx],
      piecesLeft: { ROAD: 0, SETTLEMENT: 0, CITY: 0 },
    };
    view.me!.hand = { BRICK: 5, WOOD: 5, WOOL: 5, WHEAT: 5, ORE: 5 };
    view.legal!.build = {
      ...view.legal!.build!,
      ROAD: false,
      SETTLEMENT: false,
      CITY: false,
    };
    view.legal!.settlementVertices = view.legal!.settlementVertices?.length
      ? view.legal!.settlementVertices
      : ["V1"];
    setup(view);
    render(<CatanBoard />);

    const edge = view.legal!.roadEdges![0];
    fireEvent.click(screen.getByTestId(`ct-edge-${edge}`));
    expect(perform).not.toHaveBeenCalled();
    expect(screen.getByTestId("ct-cursor-tip")).toHaveTextContent(
      "Bạn đã xây tối đa 15 đường",
    );

    const vertex = view.legal!.settlementVertices![0];
    fireEvent.click(screen.getByTestId(`ct-vertex-${vertex}`));
    expect(screen.getByTestId("ct-cursor-tip")).toHaveTextContent(
      "Bạn đã xây tối đa 5 làng",
    );
    expect(perform).not.toHaveBeenCalled();
  });

  it("shows robber targets only after the dice roll of a 7 finishes", () => {
    vi.useFakeTimers();
    const view = makeView();
    view.turn = { ...view.turn, dice: [1, 2] };
    setup(view);
    render(<CatanBoard />);

    const next = structuredClone(view);
    next.phase = "MOVE_ROBBER";
    next.turn = { ...next.turn, number: next.turn.number + 1, dice: [3, 4] };
    next.board = { ...next.board, robberHex: "H4" };
    next.legal = { ...next.legal, robberHexes: ["H1", "H2"] };
    act(() => useGameStore.setState({ genericState: next, version: 4 }));
    // Đang lăn: chưa có ô nét đứt, nút ngẫu nhiên hay dòng "dời Kẻ cướp".
    expect(screen.getByTestId("ct-hex-H1")).not.toHaveClass("is-target");
    expect(screen.queryByTestId("ct-robber-random")).toBeNull();
    expect(screen.getByTestId("ct-status")).not.toHaveTextContent("Kẻ cướp");
    expect(screen.getByTestId("ct-status")).toHaveTextContent(
      "Đang tung xúc xắc",
    );

    act(() => vi.advanceTimersByTime(DICE_ROLL_MS));
    expect(screen.getByTestId("ct-hex-H1")).toHaveClass("is-target");
    expect(screen.getByTestId("ct-robber-random")).toBeInTheDocument();
    expect(screen.getByTestId("ct-status")).toHaveTextContent(
      "Chọn ô để dời Kẻ cướp tới.",
    );
  });

  it("pops +n over resource stacks gained from a dice roll", () => {
    vi.useFakeTimers();
    const view = makeView();
    view.turn = { ...view.turn, dice: [1, 2] };
    view.me!.hand = { BRICK: 1, WOOD: 0, WOOL: 0, WHEAT: 0, ORE: 0 };
    setup(view);
    render(<CatanBoard />);
    expect(screen.queryByTestId(/^ct-gain-/)).toBeNull();

    const next = structuredClone(view);
    next.turn = { ...next.turn, number: next.turn.number + 1, dice: [4, 4] };
    next.me!.hand = { BRICK: 3, WOOD: 0, WOOL: 0, WHEAT: 1, ORE: 0 };
    next.log = [
      ...next.log,
      { seq: 900, type: "ROLL", player: "p1", dice: [4, 4], total: 8 },
      {
        seq: 901,
        type: "PRODUCE",
        total: 8,
        gains: { p1: { BRICK: 2, WHEAT: 1 }, p2: { ORE: 1 } },
      },
    ];
    act(() => useGameStore.setState({ genericState: next, version: 4 }));
    // Xúc xắc lăn giữa màn hình trước; số bài và "+n" chờ tới khi xong (ở đây tua thời gian cho xong).
    expect(screen.getByTestId("ct-dice-roll-total")).toHaveTextContent("8");
    expect(screen.queryByTestId(/^ct-gain-/)).toBeNull();
    expect(screen.getByTestId("ct-res-BRICK")).toHaveTextContent("1");
    expect(screen.getByTestId("ct-res-WHEAT")).toHaveTextContent("0");
    // Khung xúc xắc bên phải chưa lộ kết quả khi đang lăn.
    expect(screen.getByTestId("ct-dice")).toHaveAttribute(
      "aria-label",
      "Chưa tung",
    );
    act(() => vi.advanceTimersByTime(DICE_ROLL_MS));
    expect(screen.queryByTestId("ct-dice-roll")).toBeNull();
    expect(screen.getByTestId("ct-dice")).toHaveAttribute(
      "aria-label",
      "Xúc xắc: 8",
    );
    expect(screen.getByTestId("ct-res-BRICK")).toHaveTextContent("3");
    expect(screen.getByTestId("ct-res-WHEAT")).toHaveTextContent("1");
    expect(screen.getByTestId("ct-gain-BRICK")).toHaveTextContent("+2");
    expect(screen.getByTestId("ct-gain-WHEAT")).toHaveTextContent("+1");
    expect(screen.queryByTestId("ct-gain-ORE")).toBeNull();
    // Thẻ người chơi bên trái: ai được hưởng thì hiện "+n" của người đó.
    expect(screen.getByTestId("ct-pgain-p2")).toHaveTextContent("+1");
    expect(screen.getByTestId("ct-pgain-p1")).toHaveTextContent("+2");
    expect(screen.queryByTestId("ct-pgain-p3")).toBeNull();
  });

  it("pops +n and -n over resource cards whenever hand counts change", () => {
    const view = makeView();
    view.me!.hand = { BRICK: 2, WOOD: 1, WOOL: 0, WHEAT: 3, ORE: 0 };
    setup(view);
    render(<CatanBoard />);
    expect(screen.queryByTestId(/^ct-gain-/)).toBeNull();

    const next = structuredClone(view);
    next.me!.hand = { BRICK: 0, WOOD: 1, WOOL: 2, WHEAT: 2, ORE: 0 };
    act(() => useGameStore.setState({ genericState: next, version: 5 }));
    expect(screen.getByTestId("ct-gain-BRICK")).toHaveTextContent("-2");
    expect(screen.getByTestId("ct-gain-WHEAT")).toHaveTextContent("-1");
    expect(screen.getByTestId("ct-gain-WOOL")).toHaveTextContent("+2");
    expect(screen.queryByTestId("ct-gain-WOOD")).toBeNull();
    expect(screen.queryByTestId("ct-gain-ORE")).toBeNull();
  });

  it("opens the bank at the port rate when tapping an owned port", () => {
    const view = makeView();
    const port = view.board.ports.find((p) => p.type !== "GENERIC_3_1")!;
    const resource = port.type.replace("_2_1", "") as Resource;
    const other = port.type === "ORE_2_1" ? "WHEAT" : "ORE";
    const e = view.board.edges.find((x) => x.id === port.edge)!;
    view.buildings = {
      ...view.buildings,
      [e.a]: { owner: "p1", type: "SETTLEMENT" },
    };
    view.me!.hand = {
      BRICK: 0,
      WOOD: 0,
      WOOL: 0,
      WHEAT: 0,
      ORE: 0,
      [resource]: 2,
    };
    view.legal!.bankRates = {
      BRICK: 4,
      WOOD: 4,
      WOOL: 4,
      WHEAT: 4,
      ORE: 4,
      [resource]: 2,
    };
    setup(view);
    render(<CatanBoard />);
    fireEvent.click(screen.getByTestId(`ct-port-${port.edge}`));
    expect(screen.getByTestId("ct-shop-port")).toBeInTheDocument();
    // Lá phát triển chỉ mua ở ngân hàng, không có trong bảng của cảng.
    expect(screen.queryByTestId("ct-bank-want-DEV")).toBeNull();
    // Loại của cảng 2:1 đã được chọn sẵn ở cột "đưa".
    expect(screen.getByTestId(`ct-bank-give-${resource}`)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Cảng 2:1 chỉ nhận đúng loại của nó: các loại khác không có trong cột "đưa",
    // và không chọn nhận chính loại đó.
    expect(
      document.querySelectorAll("[data-testid^='ct-bank-give-']"),
    ).toHaveLength(1);
    expect(screen.getByTestId(`ct-bank-want-${resource}`)).toBeDisabled();
    fireEvent.click(screen.getByTestId(`ct-bank-want-${other}`));
    fireEvent.click(screen.getByTestId("ct-bank-trade"));
    expect(perform).toHaveBeenCalledWith({
      type: "BANK_TRADE",
      give: { [resource]: 2 },
      want: { [other]: 1 },
    });
  });

  it("explains at the cursor why a port the player does not own cannot trade", () => {
    const view = makeView();
    const port = view.board.ports[0];
    const e = view.board.edges.find((x) => x.id === port.edge)!;
    const buildings = { ...view.buildings };
    delete buildings[e.a];
    delete buildings[e.b];
    view.buildings = buildings;
    setup(view);
    render(<CatanBoard />);
    fireEvent.click(screen.getByTestId(`ct-port-${port.edge}`), {
      clientX: 40,
      clientY: 50,
    });
    expect(screen.queryByTestId("ct-bank-shop")).toBeNull();
    expect(screen.getByTestId("ct-cursor-tip")).toHaveTextContent(
      "cần làng hoặc thành phố",
    );
  });

  it("shows a card enlarged with its explanation", () => {
    setup(makeView());
    render(<CatanBoard />);
    // Lá tài nguyên: nhấn vào lá để xem nguồn và công dụng.
    fireEvent.click(screen.getByTestId("ct-res-ORE"));
    let zoom = screen.getByTestId("ct-card-zoom");
    expect(zoom).toHaveTextContent("Quặng");
    expect(zoom).toHaveTextContent("Núi đá");
    expect(zoom).toHaveTextContent("Thành phố (3)");
    fireEvent.click(zoom);
    expect(screen.queryByTestId("ct-card-zoom")).toBeNull();

    // Lá chưa chơi được: nhấn vào lá mở bản phóng to, không gửi action.
    fireEvent.click(screen.getByTestId("ct-dev-MONOPOLY"));
    zoom = screen.getByTestId("ct-card-zoom");
    expect(zoom).toHaveTextContent("vừa mua");
    expect(screen.queryByTestId("ct-zoom-play")).toBeNull();
    expect(perform).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("ct-card-zoom")).toBeNull();

    // Kính lúp trên lá chơi được: có nút chơi ngay trong bản phóng to.
    fireEvent.click(screen.getByTestId("ct-zoom-KNIGHT"));
    fireEvent.click(screen.getByTestId("ct-zoom-play"));
    expect(perform).toHaveBeenCalledWith({ type: "PLAY_KNIGHT" });
    expect(screen.queryByTestId("ct-card-zoom")).toBeNull();
  });

  it("announces the player's own turn once", async () => {
    sessionStorage.removeItem("ct-turn-announced");
    setup(makeView());
    const { unmount } = render(<CatanBoard />);
    expect(await screen.findByTestId("ct-turn-banner")).toHaveTextContent(
      "Lượt của bạn",
    );
    unmount();
    // Tải lại trang giữa lượt: không báo lại.
    render(<CatanBoard />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByTestId("ct-turn-banner")).toBeNull();
  });

  it("keeps the dice button locked until the turn banner closes", () => {
    vi.useFakeTimers();
    sessionStorage.removeItem("ct-turn-announced");
    setup(
      makeView({
        phase: "PRE_ROLL",
        turn: { ...base.turn, playerId: "p1", rolled: false, dice: null },
        legal: { ...base.legal, roll: true },
      }),
    );
    render(<CatanBoard />);
    act(() => vi.advanceTimersByTime(10));
    expect(screen.getByTestId("ct-turn-banner")).toBeInTheDocument();
    expect(screen.getByTestId("ct-roll")).toBeDisabled();
    // Cả bàn bị khoá (bản đồ, bài, nút hành động) cho tới khi thông báo tắt.
    expect(screen.getByTestId("ct-table")).toHaveAttribute("inert");
    act(() => vi.advanceTimersByTime(1900));
    expect(screen.queryByTestId("ct-turn-banner")).toBeNull();
    expect(screen.getByTestId("ct-table")).not.toHaveAttribute("inert");
    fireEvent.click(screen.getByTestId("ct-roll"));
    expect(perform).toHaveBeenCalledWith({ type: "ROLL_DICE" });
  });

  it("does not announce someone else's turn", async () => {
    sessionStorage.removeItem("ct-turn-announced");
    setup(makeView({ you: "p2" }), "p2");
    render(<CatanBoard />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByTestId("ct-turn-banner")).toBeNull();
  });

  it("zooms the map in and back out", () => {
    setup(makeView());
    render(<CatanBoard />);
    const map = screen.getByTestId("ct-map");
    const before = map.getAttribute("viewBox");
    expect(screen.getByTestId("ct-zoom-out")).toBeDisabled();
    fireEvent.click(screen.getByTestId("ct-zoom-in"));
    expect(map.getAttribute("viewBox")).not.toBe(before);
    fireEvent.click(screen.getByTestId("ct-zoom-out"));
    expect(map.getAttribute("viewBox")).toBe(before);
  });

  it("upgrades an own settlement to a city after confirming", () => {
    const view = makeView();
    const [vertex] = Object.entries(view.buildings).find(
      ([, b]) => b.owner === "p1" && b.type === "SETTLEMENT",
    )!;
    view.legal!.build = { ...view.legal!.build!, CITY: true };
    view.legal!.cityVertices = [vertex];
    setup(view);
    render(<CatanBoard />);
    fireEvent.click(screen.getByTestId(`ct-city-${vertex}`));
    fireEvent.click(screen.getByTestId("ct-build-confirm"));
    expect(perform).toHaveBeenCalledWith({ type: "BUILD_CITY", vertex });
  });

  it("plays a knight and ends the turn", () => {
    setup(makeView());
    render(<CatanBoard />);
    fireEvent.click(screen.getByTestId("ct-dev-KNIGHT"));
    expect(perform).toHaveBeenCalledWith({ type: "PLAY_KNIGHT" });
    fireEvent.click(screen.getByTestId("ct-end-turn"));
    expect(perform).toHaveBeenCalledWith({ type: "END_TURN" });
  });

  it("shows the roll-for-order banner, rolls via the dice button, and plays the 3D dice overlay", () => {
    vi.useFakeTimers();
    const view = makeView({
      phase: "ROLL_ORDER",
      turn: { ...base.turn, playerId: "p1", dice: null },
      orderRoll: {
        round: 1,
        contenders: ["p1", "p2", "p3"],
        rolls: {},
        history: [],
      },
      lastOrderRoll: null,
      legal: { discard: 0, tradeWith: [], rollOrder: true },
    });
    setup(view);
    render(<CatanBoard />);
    expect(screen.getByTestId("ct-order-banner")).toHaveTextContent(
      "Tung xúc xắc quyết định người đi trước",
    );
    expect(screen.getByTestId("ct-order-strip")).toBeInTheDocument();
    // Thông báo còn hiện: chưa tung được.
    expect(screen.getByTestId("ct-roll")).toBeDisabled();
    act(() => vi.advanceTimersByTime(2600));
    fireEvent.click(screen.getByTestId("ct-roll"));
    expect(perform).toHaveBeenCalledWith({ type: "ROLL_ORDER" });

    // Khi server trả kết quả tung của p1, hiệu ứng xúc xắc 3D của game chạy lên.
    const afterRoll = makeView({
      phase: "ROLL_ORDER",
      turn: { ...base.turn, playerId: "p2", dice: null },
      orderRoll: {
        round: 1,
        contenders: ["p1", "p2", "p3"],
        rolls: { p1: [5, 4] },
        history: [],
      },
      lastOrderRoll: { seq: 1, player: "p1", dice: [5, 4] },
      legal: { discard: 0, tradeWith: [], rollOrder: false },
    });
    act(() => useGameStore.setState({ genericState: afterRoll, version: 2 }));
    expect(screen.getByTestId("ct-dice-roll-total")).toHaveTextContent("9");
    // Xúc xắc còn quay: dải điểm chưa hiện điểm của p1.
    expect(screen.getByTestId("ct-order-chip-p1")).toHaveTextContent("…");
    // Bấm vào màn hình không bỏ qua được hiệu ứng xúc xắc.
    fireEvent.click(screen.getByTestId("ct-dice-roll"));
    act(() => vi.advanceTimersByTime(DICE_ROLL_MS - 500));
    expect(screen.getByTestId("ct-dice-roll")).toBeInTheDocument();
    expect(screen.getByTestId("ct-order-chip-p1")).toHaveTextContent("…");
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByTestId("ct-dice-roll")).toBeNull();
    expect(screen.getByTestId("ct-order-chip-p1")).toHaveTextContent("9");
  });

  const orderLog = (winner: string) => [
    {
      seq: 1,
      type: "ORDER_ROLL",
      player: "p1",
      dice: [5, 4],
      total: 9,
      round: 1,
    },
    {
      seq: 2,
      type: "ORDER_ROLL",
      player: "p2",
      dice: [6, 5],
      total: 11,
      round: 1,
    },
    {
      seq: 3,
      type: "ORDER_ROLL",
      player: "p3",
      dice: [1, 2],
      total: 3,
      round: 1,
    },
    { seq: 4, type: "START", order: [winner], winner, rolls: [] },
  ];
  const orderView = (winner: string) =>
    makeView({
      phase: "ROLL_ORDER",
      turn: { ...base.turn, playerId: "p3", dice: null },
      orderRoll: {
        round: 1,
        contenders: ["p1", "p2", "p3"],
        rolls: { p1: [5, 4], p2: [6, 5] },
        history: [],
      },
      lastOrderRoll: { seq: 2, player: "p2", dice: [6, 5] },
      log: orderLog(winner).slice(0, 2) as CatanView["log"],
      legal: { discard: 0, tradeWith: [], rollOrder: false },
    });
  const afterLastRoll = (winner: string) =>
    makeView({
      phase: "SETUP_SETTLEMENT",
      turn: { ...base.turn, playerId: winner, dice: null },
      orderRoll: null,
      lastOrderRoll: { seq: 3, player: "p3", dice: [1, 2] },
      log: orderLog(winner) as CatanView["log"],
      legal: { discard: 0, tradeWith: [], setupVertices: [] },
    });

  it("keeps the last order roll hidden until the dice stop, then announces who goes first", () => {
    vi.useFakeTimers();
    setup(orderView("p2"));
    render(<CatanBoard />);
    expect(screen.queryByTestId("ct-first-banner")).toBeNull();
    // p3 tung lượt cuối: server đã sang bước đặt quân, nhưng dải điểm vẫn giữ vòng đó.
    act(() =>
      useGameStore.setState({ genericState: afterLastRoll("p2"), version: 4 }),
    );
    expect(screen.getByTestId("ct-order-chip-p2")).toHaveTextContent("11");
    expect(screen.getByTestId("ct-order-chip-p3")).toHaveTextContent("…");
    expect(screen.queryByTestId("ct-first-banner")).toBeNull();
    act(() => vi.advanceTimersByTime(DICE_ROLL_MS));
    // Xúc xắc dừng: dải điểm còn giữ ~2s với đủ điểm, chưa báo người đi trước.
    expect(screen.getByTestId("ct-order-chip-p3")).toHaveTextContent("3");
    expect(screen.queryByTestId("ct-first-banner")).toBeNull();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByTestId("ct-order-strip")).toBeNull();
    expect(screen.getByTestId("ct-first-banner")).toHaveTextContent(
      "An là người đi trước",
    );
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.queryByTestId("ct-first-banner")).toBeNull();
    vi.useRealTimers();
  });

  it("tells the winner that they go first, without a turn banner for the first placement", () => {
    vi.useFakeTimers();
    sessionStorage.removeItem("ct-turn-announced");
    setup(orderView("p1"));
    render(<CatanBoard />);
    act(() =>
      useGameStore.setState({
        genericState: {
          ...afterLastRoll("p1"),
          setup: { index: 0, total: 6, lastVertex: null },
        },
        version: 4,
      }),
    );
    act(() => vi.advanceTimersByTime(DICE_ROLL_MS));
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId("ct-first-banner")).toHaveTextContent(
      "Bạn là người đi trước",
    );
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.queryByTestId("ct-first-banner")).toBeNull();
    expect(screen.queryByTestId("ct-turn-banner")).toBeNull();
    vi.useRealTimers();
  });

  it("announces the last player's back-to-back setup turns only once", () => {
    vi.useFakeTimers();
    sessionStorage.removeItem("ct-turn-announced");
    const setupView = (index: number, phase: CatanView["phase"]) =>
      makeView({
        phase,
        turn: { ...base.turn, playerId: "p1", dice: null },
        setup: { index, total: 6, lastVertex: null },
        legal: { discard: 0, tradeWith: [], setupVertices: [] },
      });
    // Người cuối của vòng xuôi (index 2 / 6) là p1.
    setup(setupView(2, "SETUP_SETTLEMENT"));
    render(<CatanBoard />);
    act(() => vi.advanceTimersByTime(10));
    expect(screen.getByTestId("ct-turn-banner")).toHaveTextContent(
      "Lượt của bạn",
    );
    // Đặt làng xong sang đặt đường khi thông báo còn hiện: thông báo vẫn tự tắt.
    act(() =>
      useGameStore.setState({
        genericState: setupView(2, "SETUP_ROAD"),
        version: 5,
      }),
    );
    act(() => vi.advanceTimersByTime(1900));
    expect(screen.queryByTestId("ct-turn-banner")).toBeNull();
    // Lượt kế tiếp (index 3, vòng ngược) vẫn là p1: không báo lại.
    act(() =>
      useGameStore.setState({
        genericState: setupView(3, "SETUP_SETTLEMENT"),
        version: 6,
      }),
    );
    act(() => vi.advanceTimersByTime(10));
    expect(screen.queryByTestId("ct-turn-banner")).toBeNull();
    vi.useRealTimers();
  });

  it("does not announce the first player again after a reload", () => {
    setup(afterLastRoll("p2"));
    render(<CatanBoard />);
    expect(screen.queryByTestId("ct-first-banner")).toBeNull();
  });

  it("places a setup settlement on a legal corner", () => {
    const view = makeView({
      phase: "SETUP_SETTLEMENT",
      legal: { discard: 0, tradeWith: [], setupVertices: ["V40"] },
    });
    setup(view);
    render(<CatanBoard />);
    fireEvent.click(screen.getByTestId("ct-vertex-V40"));
    fireEvent.click(screen.getByTestId("ct-build-confirm"));
    expect(perform).toHaveBeenCalledWith({
      type: "PLACE_SETUP_SETTLEMENT",
      vertex: "V40",
    });
  });

  it("asks to discard exactly half on a 7", () => {
    const view = makeView({
      phase: "DISCARD",
      turn: { ...base.turn, playerId: "p2" },
      pendingDiscards: { p1: 2 },
      legal: { discard: 2, tradeWith: [] },
    });
    setup(view);
    render(<CatanBoard />);
    const submit = screen.getByTestId("ct-discard-submit");
    expect(submit).toBeDisabled();
    const picker = screen.getByTestId("ct-discard-picker");
    fireEvent.click(within(picker).getByLabelText("Thêm Quặng"));
    fireEvent.click(within(picker).getByLabelText("Thêm Lúa"));
    // Đủ 2 lá thì không thêm được nữa.
    expect(within(picker).getByLabelText("Thêm Gạch")).toBeDisabled();
    fireEvent.click(submit);
    expect(perform).toHaveBeenCalledWith({
      type: "DISCARD",
      cards: { ORE: 1, WHEAT: 1 },
    });
  });

  it("waits for the 7 dice roll animation to finish before showing the discard modal", () => {
    vi.useFakeTimers();
    const view = makeView({
      phase: "PRE_ROLL",
      turn: { ...base.turn, number: 5, playerId: "p2", dice: null },
      legal: { discard: 0, tradeWith: [] },
    });
    setup(view);
    render(<CatanBoard />);

    const rolled7 = makeView({
      phase: "DISCARD",
      turn: { ...base.turn, number: 5, playerId: "p2", dice: [3, 4] },
      pendingDiscards: { p1: 4 },
      legal: { discard: 4, tradeWith: [] },
    });
    act(() => useGameStore.setState({ genericState: rolled7, version: 6 }));
    // Đang lăn xúc xắc ra 7: chưa mở hộp bỏ bài.
    expect(screen.getByTestId("ct-dice-roll-total")).toHaveTextContent("7");
    expect(screen.queryByTestId("ct-discard-modal")).toBeNull();
    // Xúc xắc lăn xong: mở hộp bỏ bài.
    act(() => vi.advanceTimersByTime(DICE_ROLL_MS));
    expect(screen.getByTestId("ct-discard-modal")).toBeInTheDocument();
  });

  it("trades with the bank at the player's rate", () => {
    const view = makeView();
    view.me!.hand = { BRICK: 4, WOOD: 0, WOOL: 0, WHEAT: 0, ORE: 0 };
    setup(view);
    render(<CatanBoard />);
    fireEvent.click(screen.getByTestId("ct-trade-bank"));
    expect(screen.getByTestId("ct-bank-give-ORE")).toBeDisabled();
    fireEvent.click(screen.getByTestId("ct-bank-want-WOOL"));
    fireEvent.click(screen.getByTestId("ct-bank-give-BRICK"));
    fireEvent.click(screen.getByTestId("ct-bank-trade"));
    expect(perform).toHaveBeenCalledWith({
      type: "BANK_TRADE",
      give: { BRICK: 4 },
      want: { WOOL: 1 },
    });
  });

  it("opens the bank shop from the bank button and trades several lots", () => {
    const view = makeView();
    view.me!.hand = { BRICK: 9, WOOD: 0, WOOL: 0, WHEAT: 0, ORE: 0 };
    setup(view);
    render(<CatanBoard />);
    fireEvent.click(screen.getByTestId("ct-trade-bank"));
    fireEvent.click(screen.getByTestId("ct-bank-want-ORE"));
    fireEvent.click(screen.getByTestId("ct-bank-give-BRICK"));
    fireEvent.click(screen.getByTestId("ct-bank-more"));
    expect(screen.getByTestId("ct-bank-more")).toBeDisabled();
    expect(screen.getByTestId("ct-bank-lots")).toHaveTextContent("2");
    fireEvent.click(screen.getByTestId("ct-bank-trade"));
    expect(perform).toHaveBeenCalledWith({
      type: "BANK_TRADE",
      give: { BRICK: 8 },
      want: { ORE: 2 },
    });
  });

  it("buys a development card from the bank shop", () => {
    const view = makeView();
    view.me!.hand = { BRICK: 0, WOOD: 0, WOOL: 1, WHEAT: 1, ORE: 1 };
    view.legal!.build = { ...view.legal!.build!, DEV_CARD: true };
    setup(view);
    render(<CatanBoard />);
    fireEvent.click(screen.getByTestId("ct-trade-bank"));
    fireEvent.click(screen.getByTestId("ct-bank-want-DEV"));
    fireEvent.click(screen.getByTestId("ct-bank-buy-dev"));
    expect(perform).toHaveBeenCalledWith({ type: "BUY_DEV_CARD" });
  });

  it("invites a player, accepts an invite, and negotiates in an open 2-player trade session", async () => {
    // 1. Người đang tới lượt chọn người để mời giao dịch
    setup(makeView());
    const { unmount } = render(<CatanBoard />);
    fireEvent.click(screen.getByTestId("ct-trade"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("ct-trade-invite-p2"));
    });
    expect(perform).toHaveBeenCalledWith({ type: "TRADE_REQUEST", to: "p2" });
    unmount();

    // 2. Bên được mời thấy lời mời và bấm Chấp nhận
    setup(
      makeView({
        you: "p2",
        trade: {
          id: "T1",
          from: "p1",
          to: "p2",
          status: "INVITED",
          expiresAt: Date.now() + 60000,
        },
        legal: { discard: 0, tradeWith: [] },
      }),
      "p2",
    );
    const { unmount: unmountInvite } = render(<CatanBoard />);
    const incoming = screen.getByTestId("ct-trade-incoming");
    expect(incoming).toHaveTextContent("Bình mời bạn giao dịch");
    await act(async () => {
      fireEvent.click(within(incoming).getByTestId("ct-trade-accept"));
    });
    expect(perform).toHaveBeenLastCalledWith({
      type: "TRADE_ANSWER",
      tradeId: "T1",
      accept: true,
    });
    unmountInvite();

    // 3. Phiên đang mở: chat riêng, đồng ý theo rev, chọn lá rồi bấm Trao đổi
    const openViewWith = (FROM: Cards) =>
      makeView({
        you: "p2",
        trade: {
          id: "T1",
          from: "p1",
          to: "p2",
          status: "OPEN",
          expiresAt: null,
          fromCards: FROM,
          toCards: { WOOL: 1 },
          fromReady: true,
          toReady: false,
          rev: 4,
          chat: [
            {
              seq: 1,
              player: "p1",
              text: "Đổi 1 Gạch lấy 1 Len nhé",
              at: 1000,
            },
          ],
        },
        me: {
          hand: { BRICK: 0, WOOD: 0, WOOL: 3, WHEAT: 0, ORE: 1 },
          devCards: [],
          devBought: [],
          ports: [],
        },
        legal: { discard: 0, tradeWith: [] },
      });
    setup(openViewWith({ BRICK: 1 }), "p2");
    const { rerender } = render(<CatanBoard />);
    const session = screen.getByTestId("ct-trade-session");
    expect(within(session).getByTestId("ct-trade-chat")).toHaveTextContent(
      "Đổi 1 Gạch lấy 1 Len nhé",
    );
    // Gửi tin nhắn riêng
    fireEvent.change(within(session).getByTestId("ct-trade-chat-input"), {
      target: { value: "Ok chốt luôn!" },
    });
    await act(async () => {
      fireEvent.click(within(session).getByTestId("ct-trade-chat-send"));
    });
    expect(perform).toHaveBeenLastCalledWith({
      type: "TRADE_CHAT",
      tradeId: "T1",
      text: "Ok chốt luôn!",
    });
    // Đồng ý giao dịch kèm rev
    await act(async () => {
      fireEvent.click(within(session).getByTestId("ct-trade-ready"));
    });
    expect(perform).toHaveBeenLastCalledWith({
      type: "TRADE_READY",
      tradeId: "T1",
      ready: true,
      rev: 4,
    });
    // Chọn thêm 1 Len: chưa gửi cho tới khi bấm "Trao đổi"; trong lúc đó không đồng ý được
    perform.mockClear();
    fireEvent.click(within(session).getByTestId("ct-trade-plus-WOOL"));
    expect(perform).not.toHaveBeenCalled();
    expect(within(session).getByTestId("ct-trade-ready")).toBeDisabled();
    await act(async () => {
      fireEvent.click(within(session).getByTestId("ct-trade-offer"));
    });
    expect(perform).toHaveBeenLastCalledWith({
      type: "TRADE_SET",
      tradeId: "T1",
      cards: { WOOL: 2 },
    });

    // Bên kia đổi số lá đưa ra: hiện +n / −n trên từng loại
    const FROM2 = { BRICK: 2, ORE: 0 };
    useGameStore.setState({ genericState: openViewWith(FROM2) });
    rerender(<CatanBoard />);
    expect(screen.getByTestId("ct-trade-other-BRICK")).toHaveTextContent("+1");
    useGameStore.setState({ genericState: openViewWith({ ORE: 1 }) });
    rerender(<CatanBoard />);
    expect(screen.getByTestId("ct-trade-other-BRICK")).toHaveTextContent("−2");
    expect(screen.getByTestId("ct-trade-other-ORE")).toHaveTextContent("+1");
  });

  it("opens the trade picker next to the trade button, leftmost in the action bar", () => {
    const view = makeView();
    view.players = view.players.map((p) =>
      p.id === "p3" ? { ...p, handCount: 0 } : p,
    );
    setup(view);
    render(<CatanBoard />);
    const bar = screen.getByTestId("ct-trade").parentElement!;
    const ids = [...bar.querySelectorAll("button")].map((b) =>
      b.getAttribute("data-testid"),
    );
    expect(ids).toEqual(["ct-trade", "ct-building-costs-btn", "ct-end-turn"]);
    fireEvent.click(screen.getByTestId("ct-trade"));
    const picker = screen.getByTestId("ct-trade-picker");
    expect(picker).toHaveTextContent("Giao dịch với");
    expect(screen.getByTestId("ct-trade-invite-p2")).toBeEnabled();
    expect(screen.getByTestId("ct-trade-invite-p3")).toBeDisabled();
    expect(screen.getByTestId("ct-trade-invite-p3")).toHaveTextContent(
      "Hết bài · không thể đổi",
    );
    expect(screen.queryByTestId("ct-trade-invite-p1")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("ct-trade-picker")).toBeNull();
  });

  it("picks whom to rob from a small popup next to the robber hex", () => {
    const view = makeView({
      phase: "STEAL",
      stealCandidates: ["p2"],
      legal: { discard: 0, tradeWith: [], stealFrom: ["p2"] },
    });
    view.board.robberHex = "H4";
    view.players = view.players.map((p) =>
      p.id === "p3" ? { ...p, handCount: 0 } : p,
    );
    setup(view);
    render(<CatanBoard />);
    const picker = screen.getByTestId("ct-steal-picker");
    expect(picker).toHaveTextContent("Cướp tài nguyên của");
    // Cả 2 người có công trình trên ô đều hiện; người hết bài thì mờ.
    expect(screen.getByTestId("ct-steal-p3")).toBeDisabled();
    expect(screen.getByTestId("ct-steal-p3")).toHaveTextContent(
      "Hết bài · không lấy được",
    );
    fireEvent.click(screen.getByTestId("ct-steal-p2"));
    expect(perform).toHaveBeenCalledWith({
      type: "STEAL_FROM",
      targetPlayerId: "p2",
    });
  });

  it("marks pieces built during the current turn", () => {
    const view = makeView();
    view.log = [
      ...view.log,
      { seq: 9100, type: "BUILD", player: "p1", piece: "ROAD", at: "E22" },
      {
        seq: 9101,
        type: "BUILD",
        player: "p1",
        piece: "SETTLEMENT",
        at: "V20",
      },
    ];
    setup(view);
    const { unmount } = render(<CatanBoard />);
    expect(screen.getByTestId("ct-road-E22")).toHaveAttribute("data-fresh");
    expect(screen.getByTestId("ct-building-V20")).toHaveAttribute("data-fresh");
    expect(screen.getByTestId("ct-road-E21")).not.toHaveAttribute("data-fresh");
    unmount();
    // Sang lượt mới thì hết đánh dấu.
    view.log = [...view.log, { seq: 9102, type: "TURN", player: "p2" }];
    setup(view);
    render(<CatanBoard />);
    expect(screen.getByTestId("ct-road-E22")).not.toHaveAttribute("data-fresh");
  });

  it("opens a trade invite from the player card menu", async () => {
    setup(makeView());
    render(<CatanBoard />);
    fireEvent.click(screen.getByTestId("ct-player-p3"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("ct-player-trade-p3"));
    });
    expect(perform).toHaveBeenCalledWith({ type: "TRADE_REQUEST", to: "p3" });
    // Thẻ của chính mình không có menu giao dịch
    fireEvent.click(screen.getByTestId("ct-player-p1"));
    expect(screen.queryByTestId("ct-player-trade-p1")).toBeNull();
  });

  it("shows played development cards below the dice", () => {
    setup(makeView());
    const { unmount } = render(<CatanBoard />);
    expect(screen.getByTestId("ct-dev-played")).toHaveTextContent(
      "Chưa ai chơi lá phát triển.",
    );
    unmount();

    const base = makeView();
    setup(
      makeView({
        log: [
          ...base.log,
          { seq: 900, type: "PLAY_DEV", player: "p2", card: "KNIGHT" },
          {
            seq: 901,
            type: "PLAY_DEV",
            player: "p3",
            card: "MONOPOLY",
            resource: "WOOL",
            count: 4,
          },
        ],
      }),
    );
    render(<CatanBoard />);
    const latest = screen.getByTestId("ct-dev-played-latest");
    expect(latest).toHaveTextContent("Chi");
    expect(latest).toHaveTextContent("gom được 4 Len");
    const older = screen.getByRole("button", { name: "An chơi Hiệp sĩ" });
    fireEvent.click(older);
    expect(screen.getByText(/An đã chơi lá này/)).toBeInTheDocument();
  });

  it("pops up a newly played development card for 3 seconds", () => {
    vi.useFakeTimers();
    try {
      const base = makeView();
      const knight = {
        seq: 900,
        type: "PLAY_DEV",
        player: "p2",
        card: "KNIGHT",
      };
      // Lá đã có trong log lúc vào bàn: không bật lên
      setup(makeView({ log: [...base.log, knight] }));
      const { rerender } = render(<CatanBoard />);
      expect(screen.queryByText(/vừa chơi lá này/)).toBeNull();

      useGameStore.setState({
        genericState: makeView({
          log: [
            ...base.log,
            knight,
            { seq: 901, type: "PLAY_DEV", player: "p3", card: "ROAD_BUILDING" },
          ],
        }),
      });
      rerender(<CatanBoard />);
      expect(screen.getByText(/Chi vừa chơi lá này/)).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.queryByText(/vừa chơi lá này/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("plays the paired-turn side phase on the 30-hex board", () => {
    const now = Date.now();
    const view = {
      ...structuredClone(fixtureExt as unknown as CatanView),
      serverNow: now,
      phaseDeadline: now + 45000,
    };
    useGameStore.setState({
      playerId: "p1",
      gameType: "catan",
      genericState: view,
      version: 3,
      error: null,
      room: {
        roomId: 1,
        code: "ABCDEF",
        hostId: "p1",
        gameType: "catan",
        players: view.order.map((id) => ({ id, nickname: id, ready: true })),
        gameId: 4,
      },
      performGameAction: perform,
      fetchGameState: vi.fn().mockResolvedValue(undefined),
    });
    render(<CatanBoard />);
    const map = screen.getByTestId("ct-map");
    expect(map.querySelectorAll("[data-testid^='ct-hex-']")).toHaveLength(30);
    expect(map.querySelectorAll("[data-testid^='ct-port-']")).toHaveLength(11);
    expect(screen.getByTestId("ct-pair-2-p1")).toHaveTextContent("2");
    expect(screen.getByTestId(`ct-pair-1-${view.turn.p1}`)).toHaveTextContent(
      "1",
    );
    expect(screen.getByTestId("ct-paired-banner")).toHaveTextContent(
      "Lượt phụ của bạn: chỉ đổi với ngân hàng",
    );
    expect(screen.getByTestId("ct-trade")).toBeDisabled();
    const end = screen.getByTestId("ct-end-turn");
    expect(end).toHaveTextContent("Hết lượt phụ");
    fireEvent.click(end);
    expect(perform).toHaveBeenCalledWith({ type: "END_PAIRED_TURN" });
    expect(
      describeLog({ seq: 1, type: "PAIRED_TURN", player: "p1" }, (id) =>
        id ? `#${id}` : "?",
      ),
    ).toContain("Lượt phụ của #p1");
  });

  it("shows the ranking when the game ends", () => {
    setup(
      makeView({
        phase: "GAME_OVER",
        finished: true,
        winnerId: "p2",
        legal: null,
        ranking: [
          { playerId: "p2", vp: 10, vpCards: 1, status: "ACTIVE", order: 1 },
          { playerId: "p1", vp: 6, vpCards: 0, status: "ACTIVE", order: 0 },
          { playerId: "p3", vp: 3, vpCards: 0, status: "LEFT", order: 2 },
        ],
      }),
    );
    render(<CatanBoard />);
    expect(screen.getByRole("dialog", { name: "An thắng" })).toBeVisible();
    const ranking = screen.getByTestId("ct-ranking");
    expect(ranking).toHaveTextContent("10 điểm (1 lá Điểm thắng)");
    expect(ranking).toHaveTextContent("đã rời");
  });
});

describe("Catan module", () => {
  it("is registered with its own name and path", () => {
    const game = getGame("catan");
    expect(game.title).toBe("Catan");
    expect(game.Board).toBe(CatanBoard);
    expect(game.maxPlayers).toBe(6);
    // Mỗi game khai báo số người ở danh mục; registry và nhãn trang chủ đọc từ đó.
    expect(getGame("bombbusters").maxPlayers).toBe(5);
    expect(getGame("exploding-kittens").maxPlayers).toBe(5);
    expect(gameTags(gameByPath("catan")!)).toEqual([
      "Đối kháng",
      "2–6 người",
      "~60 phút",
    ]);
    expect(game.roomMaxPlayers?.({})).toBe(6);
    expect(game.roomMaxPlayers?.({ autoExpand: false })).toBe(4);
    expect(
      game.roomMaxPlayers?.({ autoExpand: false, ruleset: "EXT_5_6" }),
    ).toBe(6);
    expect(gameByPath("catan")?.slug).toBe("catan");
    expect(
      CATALOG.some(
        (g) =>
          g.slug === "catan" && g.name === "Catan" && g.englishName === "Catan",
      ),
    ).toBe(true);
  });

  it("describes log entries and number pips", () => {
    const nameOf = (id: string | null | undefined) => (id ? `#${id}` : "?");
    expect(
      describeLog(
        { seq: 1, type: "ROLL", player: "p1", dice: [3, 4], total: 7 },
        nameOf,
      ),
    ).toBe("#p1 tung 3 + 4 = 7");
    expect(
      describeLog(
        { seq: 2, type: "AWARD", award: "LONGEST_ROUTE", player: null },
        nameOf,
      ),
    ).toContain("trở về ngân hàng");
    expect([2, 6, 8, 12].map(pips)).toEqual([1, 5, 5, 1]);
  });

  it("tells bank trades apart from port trades in the log", () => {
    const nameOf = (id: string | null | undefined) => (id ? `#${id}` : "?");
    const trade = (give: object, want: object, rates?: object) =>
      describeLog(
        { seq: 1, type: "TRADE_BANK", player: "p1", give, want, rates },
        nameOf,
      );
    expect(trade({ WOOL: 4 }, { WOOD: 1 }, { WOOL: 4 })).toBe(
      "#p1 đổi 4 Len lấy 1 Gỗ với ngân hàng",
    );
    expect(trade({ WOOL: 3 }, { WOOD: 1 }, { WOOL: 3 })).toBe(
      "#p1 đổi 3 Len lấy 1 Gỗ qua cảng đổi 3 : 1",
    );
    expect(trade({ ORE: 2 }, { WHEAT: 1 }, { ORE: 2 })).toBe(
      "#p1 đổi 2 Quặng lấy 1 Lúa qua cảng đổi 2 Quặng : 1",
    );
    // Log cũ chưa có rates: suy ra từ số lá
    expect(trade({ WOOL: 3 }, { WOOD: 1 })).toContain("qua cảng đổi 3 : 1");
    expect(
      trade({ ORE: 2, BRICK: 4 }, { WHEAT: 2 }, { ORE: 2, BRICK: 4 }),
    ).toContain("qua cảng đổi 2 Quặng : 1 và ngân hàng");
  });

  it("shows room options to the host", () => {
    useGameStore.setState({
      isHost: true,
      room: {
        roomId: 1,
        code: "ABCDEF",
        hostId: "p1",
        gameType: "catan",
        players,
        gameId: null,
        options: { vpToWin: 12 },
      },
    });
    render(<CatanRoomPanel />);
    expect(screen.getByDisplayValue("12 điểm")).toBeEnabled();
    expect(screen.getByTestId("catan-ruleset")).toBeEnabled();
    expect(screen.getByTestId("catan-auto-expand")).toBeChecked();
  });

  it("locks the extension ruleset when 5–6 players are in the room", () => {
    const setRoomOptions = vi.fn().mockResolvedValue(undefined);
    useGameStore.setState({
      isHost: true,
      setRoomOptions,
      room: {
        roomId: 1,
        code: "ABCDEF",
        hostId: "p1",
        gameType: "catan",
        players: ["p1", "p2", "p3", "p4", "p5"].map((id) => ({
          id,
          nickname: id,
          ready: false,
        })),
        gameId: null,
        options: { ruleset: "EXT_5_6" },
      },
    });
    render(<CatanRoomPanel />);
    expect(screen.getByTestId("catan-ruleset")).toBeDisabled();
    expect(screen.getByTestId("catan-ruleset-locked")).toHaveTextContent(
      "chỉ chơi được bản mở rộng",
    );
    expect(screen.queryByTestId("catan-auto-expand")).toBeNull();
    expect(screen.getByDisplayValue(/cân bằng/)).toBeDisabled();
  });
});
