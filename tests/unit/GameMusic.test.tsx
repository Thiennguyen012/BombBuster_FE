import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import GameMusic from "../../components/table/GameMusic";

type FakePlayer = {
  loop: boolean;
  preload: string;
  volume: number;
  currentTime: number;
  paused: boolean;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
};
let player: FakePlayer;

beforeEach(() => {
  localStorage.clear();
  player = {
    loop: false,
    preload: "",
    volume: 1,
    currentTime: 0,
    paused: true,
    play: vi.fn(() => {
      player.paused = false;
      return Promise.resolve();
    }),
    pause: vi.fn(() => {
      player.paused = true;
    }),
  };
  vi.stubGlobal(
    "Audio",
    vi.fn(function () {
      return player;
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("loops and fades in the theme, then stops at the end of a game", async () => {
  vi.useFakeTimers();
  const view = render(<GameMusic active />);
  expect(Audio).toHaveBeenCalledWith("/audio/game-theme.mp3");
  expect(player.loop).toBe(true);
  expect(player.volume).toBe(0);
  await act(async () => {
    await Promise.resolve();
  });
  act(() => vi.advanceTimersByTime(1250));
  expect(player.volume).toBeGreaterThan(0);
  expect(player.volume).toBeLessThan(0.3);
  act(() => vi.advanceTimersByTime(1250));
  expect(player.volume).toBeCloseTo(0.3);
  view.rerender(<GameMusic active={false} />);
  expect(player.pause).toHaveBeenCalled();
  expect(player.currentTime).toBe(0);
});

it("offers a retry if autoplay is blocked and resumes on a gesture", async () => {
  player.play.mockImplementationOnce(() =>
    Promise.reject(new DOMException("Blocked", "NotAllowedError")),
  );
  render(<GameMusic active />);
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Bật nhạc nền" }),
    ).toBeInTheDocument(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Bật nhạc nền" }));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Tắt nhạc nền" }),
    ).toBeInTheDocument(),
  );
  expect(player.play).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "Tắt nhạc nền" }));
  expect(player.pause).toHaveBeenCalled();
  expect(localStorage.getItem("bombbusters:music")).toBe("off");
});

it("retries on a user gesture even when an earlier play request is still pending", async () => {
  player.play.mockImplementationOnce(() => {
    player.paused = false;
    return new Promise<void>(() => {});
  });
  render(<GameMusic active />);
  expect(player.play).toHaveBeenCalledTimes(1);
  fireEvent.pointerDown(document.body);
  await waitFor(() => expect(player.play).toHaveBeenCalledTimes(2));
});

it("keeps the unblock button visible after the introduction", async () => {
  player.play.mockRejectedValueOnce(
    new DOMException("Blocked", "NotAllowedError"),
  );
  const view = render(<GameMusic active />);
  await waitFor(() =>
    expect(document.querySelector(".intro-music-unlock")).toBeInTheDocument(),
  );
  view.rerender(<GameMusic active />);
  expect(document.querySelector(".intro-music-unlock")).toBeVisible();
});

it("adjusts and saves the volume during the fade and restores it for the next game", async () => {
  vi.useFakeTimers();
  const view = render(<GameMusic active />);
  await act(async () => {
    await Promise.resolve();
  });
  act(() => vi.advanceTimersByTime(1250));
  fireEvent.change(screen.getByRole("slider", { name: "Âm lượng nhạc" }), {
    target: { value: "80" },
  });
  expect(player.volume).toBeCloseTo(0.4);
  expect(localStorage.getItem("bombbusters:music-volume")).toBe("80");
  act(() => vi.advanceTimersByTime(1250));
  expect(player.volume).toBeCloseTo(0.8);
  view.unmount();
  render(<GameMusic active />);
  expect(screen.getByRole("slider", { name: "Âm lượng nhạc" })).toHaveValue(
    "80",
  );
  await act(async () => {
    await Promise.resolve();
  });
  act(() => vi.advanceTimersByTime(2500));
  expect(player.volume).toBeCloseTo(0.8);
});

it("allows silence during the fade and applies changes after the fade completes", async () => {
  vi.useFakeTimers();
  localStorage.setItem("bombbusters:music-volume", "0");
  render(<GameMusic active />);
  await act(async () => {
    await Promise.resolve();
  });
  act(() => vi.advanceTimersByTime(2500));
  expect(player.volume).toBe(0);
  fireEvent.change(screen.getByRole("slider", { name: "Âm lượng nhạc" }), {
    target: { value: "60" },
  });
  expect(player.volume).toBeCloseTo(0.6);
});
