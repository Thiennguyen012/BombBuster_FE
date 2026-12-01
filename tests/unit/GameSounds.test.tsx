import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sounds = vi.hoisted(() => ({ play: vi.fn() }));
vi.mock("../../lib/soundEffects", () => ({ playSound: sounds.play }));
import GameSounds from "../../components/table/GameSounds";

describe("game sound effects", () => {
  beforeEach(() => {
    localStorage.clear();
    sounds.play.mockClear();
  });

  it("does not play a stale wrong result during setup or the introduction", () => {
    const view = render(
      <GameSounds status="setup" outcome="wrong" turnReady={false} />,
    );
    expect(sounds.play).not.toHaveBeenCalled();
    view.rerender(
      <GameSounds status="playing" outcome="wrong" turnReady={false} />,
    );
    expect(sounds.play).not.toHaveBeenCalled();
    view.rerender(<GameSounds status="playing" outcome="wrong" turnReady />);
    expect(sounds.play).not.toHaveBeenCalled();
  });

  it.each(["success", "wrong"] as const)(
    "plays %s once for a shared cut result",
    (outcome) => {
      const feedback = { until: 1234, outcome };
      const view = render(<GameSounds status="playing" isViewerTurn={false} />);
      view.rerender(
        <GameSounds
          status="playing"
          isViewerTurn
          cutFeedback={feedback}
          turnReady={false}
        />,
      );
      expect(sounds.play).toHaveBeenCalledExactlyOnceWith(outcome);
      view.rerender(
        <GameSounds
          status="playing"
          isViewerTurn
          cutFeedback={{ ...feedback }}
          turnReady={false}
        />,
      );
      expect(sounds.play).toHaveBeenCalledTimes(1);
      view.rerender(<GameSounds status="playing" isViewerTurn turnReady />);
      expect(sounds.play).toHaveBeenLastCalledWith("yourTurn");
    },
  );

  it("announces a new turn once, including the first turn after setup", () => {
    const view = render(<GameSounds status="setup" isViewerTurn />);
    view.rerender(<GameSounds status="playing" isViewerTurn />);
    expect(sounds.play).toHaveBeenCalledTimes(1);
    expect(sounds.play).toHaveBeenCalledWith("yourTurn");
    view.rerender(<GameSounds status="playing" isViewerTurn />);
    expect(sounds.play).toHaveBeenCalledTimes(1);
    view.rerender(<GameSounds status="playing" isViewerTurn={false} />);
    view.rerender(<GameSounds status="playing" isViewerTurn />);
    expect(sounds.play).toHaveBeenCalledTimes(2);
  });

  it("waits for the introduction to finish before announcing the first turn", () => {
    const view = render(
      <GameSounds status="setup" isViewerTurn turnReady={false} />,
    );
    view.rerender(
      <GameSounds status="playing" isViewerTurn turnReady={false} />,
    );
    expect(sounds.play).not.toHaveBeenCalled();
    view.rerender(<GameSounds status="playing" isViewerTurn turnReady />);
    expect(sounds.play).toHaveBeenCalledExactlyOnceWith("yourTurn");
    view.rerender(
      <GameSounds status="playing" isViewerTurn turnReady={false} />,
    );
    view.rerender(<GameSounds status="playing" isViewerTurn turnReady />);
    expect(sounds.play).toHaveBeenCalledTimes(1);
  });

  it("drops a queued turn notification if the turn changes before the introduction finishes", () => {
    const view = render(
      <GameSounds status="setup" isViewerTurn turnReady={false} />,
    );
    view.rerender(
      <GameSounds status="playing" isViewerTurn turnReady={false} />,
    );
    view.rerender(
      <GameSounds status="playing" isViewerTurn={false} turnReady />,
    );
    expect(sounds.play).not.toHaveBeenCalled();
  });

  it("does not announce a restored turn or replay a muted turn after unmuting", () => {
    const view = render(<GameSounds status="playing" isViewerTurn />);
    expect(sounds.play).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Tắt hiệu ứng âm thanh" }),
    );
    view.rerender(<GameSounds status="playing" isViewerTurn={false} />);
    view.rerender(<GameSounds status="playing" isViewerTurn />);
    expect(sounds.play).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Bật hiệu ứng âm thanh" }),
    );
    expect(sounds.play).toHaveBeenCalledTimes(1);
    expect(sounds.play).toHaveBeenCalledWith("click");
  });

  it("plays distinct action and outcome sounds and respects the saved mute setting", () => {
    const view = render(
      <div className="game-stage">
        <GameSounds outcome={null} status="playing" />
        <button>Chọn dây</button>
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Chọn dây" }));
    expect(sounds.play).toHaveBeenCalledWith("click");
    view.rerender(
      <div className="game-stage">
        <GameSounds outcome="wrong" status="playing" />
      </div>,
    );
    expect(sounds.play).toHaveBeenCalledWith("wrong");
    fireEvent.click(
      screen.getByRole("button", { name: "Tắt hiệu ứng âm thanh" }),
    );
    expect(localStorage.getItem("bombbusters:sfx")).toBe("off");
    sounds.play.mockClear();
    view.rerender(
      <div className="game-stage">
        <GameSounds outcome="exploded" status="playing" />
      </div>,
    );
    expect(sounds.play).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Bật hiệu ứng âm thanh" }),
    );
    expect(sounds.play).toHaveBeenCalledTimes(1);
    expect(sounds.play).toHaveBeenCalledWith("click");
  });

  it.each([
    ["won", "success", "missionWon"],
    ["lost", "exploded", "missionLost"],
  ] as const)(
    "plays the %s sound once when the mission ends",
    (status, outcome, expected) => {
      const view = render(<GameSounds status="playing" />);
      view.rerender(<GameSounds status={status} outcome={outcome} />);
      expect(sounds.play).toHaveBeenCalledOnce();
      expect(sounds.play).toHaveBeenCalledWith(expected);
      view.rerender(<GameSounds status={status} outcome={outcome} />);
      expect(sounds.play).toHaveBeenCalledOnce();
    },
  );

  it("does not play a result sound while muted or when reconnecting to a finished game", () => {
    localStorage.setItem("bombbusters:sfx", "off");
    const view = render(<GameSounds status="playing" />);
    view.rerender(<GameSounds status="won" />);
    expect(sounds.play).not.toHaveBeenCalled();
    view.unmount();
    localStorage.removeItem("bombbusters:sfx");
    render(<GameSounds status="lost" />);
    expect(sounds.play).not.toHaveBeenCalled();
  });
});
