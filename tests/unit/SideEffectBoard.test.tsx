import React from "react";
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import SideEffectBoard from "../../components/games/side-effect/SideEffectBoard";
import SeRoomPanel, {
  SE_MAX_SPICE,
} from "../../components/games/side-effect/SeRoomPanel";
import { useGameStore } from "../../store/gameStore";
import { getGame } from "../../lib/games/registry";
import { CATALOG } from "../../lib/games/catalog";
import { DISEASES, MAY_CAUSE } from "../../lib/games/side-effect/cards";
import {
  SE_DEFAULT_OPTIONS,
  type SEView,
} from "../../lib/games/side-effect/types";

const players = [
  { id: "p1", nickname: "Bình", ready: true },
  { id: "p2", nickname: "An", ready: true },
  { id: "p3", nickname: "Chi", ready: true },
];

function makeView(overrides: Partial<SEView> = {}): SEView {
  return {
    gameType: "side-effect",
    phase: "MAIN",
    phaseDeadline: Date.now() + 60000,
    serverNow: Date.now(),
    options: SE_DEFAULT_OPTIONS,
    you: "p1",
    hand: [
      "MED_ANXIETY_01",
      "DIS_SUICIDAL_01",
      "SYMPTOM_01",
      "THERAPY_01",
      "RESISTANCE_01",
    ],
    players: [
      {
        id: "p1",
        seat: 0,
        status: "ALIVE",
        condition: [
          { cardId: "DIS_ANXIETY_01", key: "ANXIETY", medicine: null },
          { cardId: "DIS_TREMORS_01", key: "TREMORS", medicine: null },
        ],
        susceptible: [],
        handCount: 5,
        skipTurns: 0,
        noPlayTurns: 0,
        noDrawTurns: 0,
      },
      {
        id: "p2",
        seat: 1,
        status: "ALIVE",
        condition: [
          {
            cardId: "DIS_DEPRESSION_02",
            key: "DEPRESSION",
            medicine: "MED_DEPRESSION_01",
          },
          { cardId: "DIS_GAMBLING_02", key: "GAMBLING", medicine: null },
          { cardId: "DIS_IMPOTENCE_02", key: "IMPOTENCE", medicine: null },
        ],
        susceptible: ["IMPOTENCE", "SUICIDAL", "ANOREXIA"],
        handCount: 4,
        skipTurns: 1,
        noPlayTurns: 0,
        noDrawTurns: 0,
      },
      {
        id: "p3",
        seat: 2,
        status: "ALIVE",
        condition: [
          { cardId: "DIS_MADNESS_03", key: "MADNESS", medicine: null },
        ],
        susceptible: [],
        handCount: 3,
        skipTurns: 0,
        noPlayTurns: 0,
        noDrawTurns: 0,
      },
    ],
    turn: { playerId: "p1", played: 0, number: 2 },
    drawCount: 40,
    discardCount: 3,
    discardTop: "SYMPTOM_05",
    discardPile: ["THERAPY_09", "MED_GAMBLING_04", "SYMPTOM_05"],
    pending: null,
    winnerId: null,
    finished: false,
    log: [{ seq: 1, type: "TURN", player: "p1", drew: 2 }],
    notices: [],
    ...overrides,
  };
}

const chip = (cardId: string) =>
  document.querySelector(`[data-stack-id="${cardId}"]`) as HTMLElement;
const handCard = (cardId: string) =>
  document.querySelector(`[data-hand-card="${cardId}"]`) as HTMLElement;

describe("Side Effect board", () => {
  const perform = vi.fn().mockResolvedValue(undefined);
  const setRoomOptions = vi.fn().mockResolvedValue(undefined);

  const setup = (view: SEView) =>
    useGameStore.setState({
      playerId: "p1",
      gameType: "side-effect",
      genericState: view,
      version: 5,
      error: null,
      isHost: true,
      room: {
        roomId: 1,
        code: "ABCDEF",
        hostId: "p1",
        gameType: "side-effect",
        players,
        gameId: 9,
        options: {},
      } as never,
      performGameAction: perform,
      setRoomOptions,
      fetchGameState: vi.fn().mockResolvedValue(undefined),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it("is registered as a game with 2–8 players", () => {
    const game = getGame("side-effect");
    expect(game.slug).toBe("side-effect");
    expect(game.Board).toBe(SideEffectBoard);
    expect(game.minPlayers).toBe(2);
    expect(game.maxPlayers).toBe(8);
    expect(CATALOG.some((g) => g.slug === "side-effect")).toBe(true);
  });

  it("keeps the FE card data in sync with the backend deck file", () => {
    const file = path.resolve(
      __dirname,
      "../../../be/app/Games/SideEffect/data/cards.json",
    );
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const d of data.diseases) {
      const fe = DISEASES.find((x) => x.key === d.key);
      expect(fe, d.key).toBeTruthy();
      expect(fe!.name).toBe(d.name);
      expect(fe!.penalty).toBe(d.penalty);
      expect(fe!.therapyCurable).toBe(d.therapyCurable);
      expect(fe!.hasMedicine).toBe(d.hasMedicine);
    }
    expect(DISEASES).toHaveLength(data.diseases.length);
    for (const m of data.medicines) {
      expect(MAY_CAUSE[m.key]).toEqual(m.mayCause);
    }
    expect(
      Object.values(data.spice as Record<string, number>).reduce(
        (a, b) => a + b,
        0,
      ),
    ).toBe(SE_MAX_SPICE);
  });

  it("highlights the matching own disease for a medicine and plays it", () => {
    setup(makeView());
    render(<SideEffectBoard />);
    fireEvent.click(handCard("MED_ANXIETY_01"));
    // Gợi ý mục tiêu hiện ngay trên tay bài.
    expect(
      screen.getByText("Chọn Rối Loạn Lo Âu chưa điều trị của bạn"),
    ).toBeTruthy();
    // Chỉ Bệnh Lý đúng loại của mình bấm được.
    expect(within(chip("DIS_TREMORS_01")).queryByRole("button")).toBeNull();
    fireEvent.click(
      within(chip("DIS_ANXIETY_01")).getByRole("button", {
        name: "Rối Loạn Lo Âu",
      }),
    );
    expect(perform).toHaveBeenCalledWith({
      type: "PLAY_MEDICINE",
      cardId: "MED_ANXIETY_01",
      onDiseaseCardId: "DIS_ANXIETY_01",
    });
  });

  it("plays a card by dragging it onto a valid target", () => {
    setup(makeView());
    render(<SideEffectBoard />);
    const dataTransfer = {
      setData: vi.fn(),
      effectAllowed: "",
      dropEffect: "",
    };
    expect(handCard("MED_ANXIETY_01")).toHaveAttribute("draggable", "true");
    fireEvent.dragStart(handCard("MED_ANXIETY_01"), { dataTransfer });
    const target = within(chip("DIS_ANXIETY_01")).getByRole("button");
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(perform).toHaveBeenCalledWith({
      type: "PLAY_MEDICINE",
      cardId: "MED_ANXIETY_01",
      onDiseaseCardId: "DIS_ANXIETY_01",
    });
  });

  it("gives a disease only to susceptible players", () => {
    setup(makeView());
    render(<SideEffectBoard />);
    fireEvent.click(handCard("DIS_SUICIDAL_01"));
    expect(
      screen.queryByRole("button", { name: "Nhét bệnh cho Chi" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Nhét bệnh cho An" }));
    expect(perform).toHaveBeenCalledWith({
      type: "GIVE_DISEASE",
      cardId: "DIS_SUICIDAL_01",
      targetId: "p2",
    });
  });

  it("targets only untreated diseases of others for a symptom", () => {
    setup(makeView());
    render(<SideEffectBoard />);
    fireEvent.click(handCard("SYMPTOM_01"));
    // Bệnh chưa chữa của người khác viền đỏ nhấp nháy.
    expect(chip("DIS_GAMBLING_02")).toHaveClass("is-symptom");
    // Đã điều trị hoặc của mình: không chọn được.
    expect(
      within(chip("DIS_DEPRESSION_02")).queryAllByRole("button"),
    ).toHaveLength(0);
    expect(within(chip("DIS_IMPOTENCE_02")).getByRole("button")).toBeTruthy();
    expect(
      within(chip("DIS_ANXIETY_01")).queryAllByRole("button"),
    ).toHaveLength(0);
    fireEvent.click(within(chip("DIS_GAMBLING_02")).getByRole("button"));
    expect(perform).toHaveBeenCalledWith({
      type: "PLAY_SYMPTOM",
      cardId: "SYMPTOM_01",
      targetId: "p2",
      onDiseaseCardId: "DIS_GAMBLING_02",
    });
  });

  it("removes an opponent medicine with Resistance and forbids therapy on Tremors", () => {
    setup(makeView());
    render(<SideEffectBoard />);
    fireEvent.click(handCard("THERAPY_01"));
    expect(
      within(chip("DIS_TREMORS_01")).queryAllByRole("button"),
    ).toHaveLength(0);
    fireEvent.click(handCard("RESISTANCE_01"));
    fireEvent.click(screen.getByRole("button", { name: "Thuốc Trầm Cảm" }));
    expect(perform).toHaveBeenCalledWith({
      type: "PLAY_RESISTANCE",
      cardId: "RESISTANCE_01",
      targetId: "p2",
      medicineCardId: "MED_DEPRESSION_01",
    });
  });

  it("does not let you play out of turn or after two plays", () => {
    setup(makeView({ turn: { playerId: "p2", played: 0, number: 2 } }));
    const { unmount } = render(<SideEffectBoard />);
    // Tay bài chỉ còn xem được.
    expect(handCard("MED_ANXIETY_01")).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(handCard("MED_ANXIETY_01"));
    expect(handCard("MED_ANXIETY_01")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Chưa tới lượt bạn · chỉ xem")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kết thúc lượt" })).toBeNull();
    unmount();
    setup(makeView({ turn: { playerId: "p1", played: 2, number: 2 } }));
    render(<SideEffectBoard />);
    expect(handCard("MED_ANXIETY_01")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Đã đánh 2/2 lá")).toBeTruthy();
    // Đồng hồ và số lá đã đánh nằm trong khung tên của bạn.
    expect(
      within(screen.getByTestId("se-me")).getByTestId("se-played"),
    ).toHaveTextContent("2/2 lá");
    fireEvent.click(screen.getByRole("button", { name: "Kết thúc lượt" }));
    expect(perform).toHaveBeenCalledWith({ type: "END_TURN" });
  });

  it("has no trading: no trade button and no offer cards", () => {
    setup(makeView({ turn: { playerId: "p2", played: 0, number: 2 } }));
    render(<SideEffectBoard />);
    expect(screen.queryByRole("button", { name: /Trao đổi/ })).toBeNull();
    expect(screen.queryByTestId("se-offers")).toBeNull();
  });

  it("opens the game log from the button next to settings", () => {
    setup(makeView());
    render(<SideEffectBoard />);
    expect(screen.queryByTestId("se-log")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Nhật ký ván" }));
    expect(screen.getByTestId("se-log")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByTestId("se-log")).toBeNull();
  });

  it("shows the countdown in the active player's name panel, not a turn box", () => {
    setup(makeView({ turn: { playerId: "p2", played: 1, number: 2 } }));
    render(<SideEffectBoard />);
    expect(screen.queryByTestId("se-status")).toBeNull();
    expect(screen.getAllByTestId("se-panel-timer")).toHaveLength(1);
    const seat = screen.getByTestId("se-player-p2");
    expect(within(seat).getByRole("timer")).toBeTruthy();
    expect(within(seat).getByTestId("se-played")).toHaveTextContent("1/2 lá");
    expect(screen.queryByTestId("se-controls")).toBeNull();
  });

  it("lets the attacker take a card after Anxiety", () => {
    setup(
      makeView({
        phase: "RESOLVE_PENALTY",
        pending: {
          type: "REVEAL_HAND_TAKE_1",
          attacker: "p1",
          victim: "p2",
          disease: "ANXIETY",
          victimHandCount: 2,
          victimHand: ["THERAPY_04", "SYMPTOM_07"],
        },
      }),
    );
    render(<SideEffectBoard />);
    const dialog = screen.getByRole("dialog", { name: "Bài trên tay của An" });
    fireEvent.click(
      dialog.querySelector('[data-card-id="THERAPY_04"]') as HTMLElement,
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Lấy lá này" }));
    expect(perform).toHaveBeenCalledWith({
      type: "RESOLVE_TAKE",
      cardId: "THERAPY_04",
    });
  });

  it("renders cards with their artwork", () => {
    setup(makeView());
    render(<SideEffectBoard />);
    const img = (id: string) =>
      handCard(id).querySelector("img")?.getAttribute("src");
    expect(img("MED_ANXIETY_01")).toBe(
      "/games/side-effect/cards/treat_anxiety.webp",
    );
    expect(img("DIS_SUICIDAL_01")).toBe(
      "/games/side-effect/cards/suicidal_thought.webp",
    );
    expect(img("SYMPTOM_01")).toBe(
      "/games/side-effect/cards/having_episode.webp",
    );
    expect(img("RESISTANCE_01")).toBe(
      "/games/side-effect/cards/high_tolerance.webp",
    );
  });

  it("blocks playing cards during an Impotence turn but allows ending it", () => {
    setup(
      makeView({
        turn: { playerId: "p1", played: 0, number: 2, blocked: true },
      }),
    );
    render(<SideEffectBoard />);
    expect(handCard("MED_ANXIETY_01")).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByText("Bất Lực: lượt này không được đánh bài"),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Kết thúc lượt" }));
    expect(perform).toHaveBeenCalledWith({ type: "END_TURN" });
  });

  it("lets the Tremors victim pick exactly three cards to discard", () => {
    setup(
      makeView({
        phase: "RESOLVE_PENALTY",
        turn: { playerId: "p2", played: 1, number: 2 },
        pending: {
          type: "DISCARD_3_OR_HAND",
          attacker: "p2",
          victim: "p1",
          disease: "TREMORS",
          victimHandCount: 5,
        },
      }),
    );
    render(<SideEffectBoard />);
    const dialog = screen.getByRole("dialog", { name: "Chứng Run: bỏ 3 lá!" });
    const confirm = within(dialog).getByTestId("se-tremors-confirm");
    for (const id of ["SYMPTOM_01", "THERAPY_01"]) {
      fireEvent.click(
        dialog.querySelector(`[data-card-id="${id}"]`) as HTMLElement,
      );
    }
    expect(confirm).toBeDisabled();
    fireEvent.click(
      dialog.querySelector('[data-card-id="RESISTANCE_01"]') as HTMLElement,
    );
    fireEvent.click(confirm);
    expect(perform).toHaveBeenCalledWith({
      type: "RESOLVE_TREMORS",
      cardIds: ["SYMPTOM_01", "THERAPY_01", "RESISTANCE_01"],
    });
  });

  it("asks to discard exactly the excess cards", () => {
    setup(
      makeView({
        phase: "DISCARD_EXCESS",
        hand: [
          "MED_ANXIETY_01",
          "DIS_SUICIDAL_01",
          "SYMPTOM_01",
          "THERAPY_01",
          "RESISTANCE_01",
          "SYMPTOM_02",
          "SYMPTOM_03",
        ],
      }),
    );
    render(<SideEffectBoard />);
    const dialog = screen.getByRole("dialog", { name: "Bỏ 1 lá" });
    fireEvent.click(
      dialog.querySelector('[data-card-id="SYMPTOM_03"]') as HTMLElement,
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Bỏ 1/1 lá" }));
    expect(perform).toHaveBeenCalledWith({
      type: "DISCARD",
      cardIds: ["SYMPTOM_03"],
    });
  });

  it("stacks the medicine over a treated disease and labels untreated ones", () => {
    setup(makeView());
    render(<SideEffectBoard />);
    const treated = chip("DIS_DEPRESSION_02");
    expect(treated).toHaveClass("is-treated");
    expect(
      treated.querySelector('[data-card-id="MED_DEPRESSION_01"]'),
    ).toBeTruthy();
    expect(within(treated).queryByText("Chưa chữa")).toBeNull();
    expect(within(chip("DIS_GAMBLING_02")).getByText("Chưa chữa")).toBeTruthy();
  });

  it("shows only card backs for opponent hands, capped at 8 with a count", () => {
    const view = makeView();
    view.players[2] = { ...view.players[2], handCount: 11 };
    setup(view);
    render(<SideEffectBoard />);
    const backs = (id: string) =>
      screen
        .getByTestId(`se-player-${id}`)
        .querySelectorAll(".se-opp-hand img");
    expect(backs("p2")).toHaveLength(4);
    expect(backs("p3")).toHaveLength(8);
    for (const img of backs("p2")) {
      expect(img.getAttribute("src")).toBe(
        "/games/side-effect/cards/backcard.webp",
      );
    }
    expect(
      screen.getByTestId("se-player-p3").querySelector(".se-opp-count"),
    ).toHaveTextContent("11");
  });

  it("dims hand cards without a valid target", () => {
    const view = makeView();
    // Không ai có Thuốc: Kháng Thuốc không có mục tiêu.
    view.players = view.players.map((p) => ({
      ...p,
      condition: p.condition.map((c) => ({ ...c, medicine: null })),
    }));
    setup(view);
    render(<SideEffectBoard />);
    expect(handCard("RESISTANCE_01")).toHaveClass("is-dim");
    expect(handCard("RESISTANCE_01")).toHaveAttribute("aria-disabled", "true");
    expect(handCard("SYMPTOM_01")).not.toHaveClass("is-dim");
  });

  it("opens the discard pile to show every discarded card", () => {
    setup(makeView());
    render(<SideEffectBoard />);
    fireEvent.click(screen.getByRole("button", { name: /Chồng bỏ: 3 lá/ }));
    const dialog = screen.getByRole("dialog", { name: "Chồng bỏ (3 lá)" });
    expect(dialog.querySelectorAll(".se-card")).toHaveLength(3);
  });

  it("celebrates the winner with their healed condition", () => {
    setup(
      makeView({
        phase: "GAME_OVER",
        finished: true,
        winnerId: "p2",
        phaseDeadline: null,
      }),
    );
    render(<SideEffectBoard />);
    const win = screen.getByRole("dialog", { name: "An khỏi bệnh và thắng" });
    expect(within(win).getByText("Thể Trạng của An")).toBeTruthy();
    expect(win.parentElement?.querySelector(".se-confetti")).toBeTruthy();
  });

  it("room panel lets the host pick the first player, without house rules", () => {
    setup(makeView());
    render(<SeRoomPanel />);
    fireEvent.change(screen.getByRole("combobox", { name: /ác mộng/ }), {
      target: { value: "p2" },
    });
    expect(setRoomOptions).toHaveBeenCalledWith(
      expect.objectContaining({ firstPlayer: "p2" }),
    );
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(/Luật nhà/)).toBeNull();
  });
});
