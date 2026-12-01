import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Soundboard from "../../components/Soundboard";
import VoiceIndicator from "../../components/VoiceIndicator";
import { useGameStore } from "../../store/gameStore";
import { useSoundboard } from "../../store/soundboard";
import SoundboardVolume from "../../components/table/SoundboardVolume";

const mocked = vi.hoisted(() => ({ get: vi.fn(), send: vi.fn() }));
vi.mock("../../lib/echo", () => ({ createEcho: () => null }));
vi.mock("../../lib/api", () => ({
  getSoundboard: mocked.get,
  queueSoundboard: mocked.send,
}));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.removeItem("bombbusters:soundboard-volume");
  useGameStore.setState({
    roomCode: "ABC123",
    roomId: 1,
    gameId: 10,
    playerId: "p1",
    token: "test",
  });
  useSoundboard.getState().setPlayingPlayerId(null);
  mocked.get.mockReset();
  mocked.send.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useSoundboard.getState().setPlayingPlayerId(null);
});

it("plays queued sounds in order at 40 percent and lights the sender's mic", async () => {
  const now = Date.now();
  const items = [
    {
      id: 1,
      gameId: 10,
      senderId: "p1",
      clipId: "cat-laugh",
      startsAt: now + 500,
      endsAt: now + 1500,
    },
    {
      id: 2,
      gameId: 10,
      senderId: "p2",
      clipId: "vibe-boom-sound",
      startsAt: now + 1650,
      endsAt: now + 2650,
    },
  ];
  mocked.get.mockImplementation(async () => ({
    items,
    clips: { "cat-laugh": { label: "Mèo cười", durationMs: 1000 } },
    serverTime: Date.now(),
  }));
  const players: Array<{
    src: string;
    volume: number;
    currentTime: number;
    preload: string;
    play: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
  }> = [];
  class FakeAudio {
    volume = 1;
    currentTime = 0;
    preload = "";
    play = vi.fn().mockResolvedValue(undefined);
    pause = vi.fn();
    constructor(public src: string) {
      players.push(this);
    }
  }
  vi.stubGlobal("Audio", FakeAudio);
  render(
    <>
      <Soundboard />
      <VoiceIndicator playerId="p1" nickname="An" />
      <VoiceIndicator playerId="p2" nickname="Bình" />
    </>,
  );
  await act(async () => {
    await Promise.resolve();
  });
  fireEvent.click(screen.getByRole("button", { name: "Mở soundboard" }));
  expect(screen.getByRole("button", { name: /Mèo cười/ })).toBeInTheDocument();
  await act(async () => {
    vi.advanceTimersByTime(500);
    await Promise.resolve();
  });
  expect(players).toHaveLength(1);
  expect(players[0].src).toBe("/audio/soundboard/cat-laugh.mp3");
  expect(players[0].volume).toBe(0.4);
  expect(
    screen.getByRole("img", { name: "An: đang phát soundboard" }),
  ).toHaveClass("voice-indicator-speaking");
  fireEvent.change(
    screen.getByRole("slider", { name: "Âm lượng soundboard" }),
    { target: { value: "70" } },
  );
  expect(players[0].volume).toBe(0.7);
  expect(localStorage.getItem("bombbusters:soundboard-volume")).toBe("70");
  await act(async () => {
    vi.advanceTimersByTime(1200);
    await Promise.resolve();
  });
  expect(players).toHaveLength(2);
  expect(players[0].pause).toHaveBeenCalled();
  expect(players[1].src).toBe("/audio/soundboard/vibe-boom-sound.mp3");
  expect(players[1].volume).toBe(0.7);
  expect(
    screen.getByRole("img", { name: "Bình: đang phát soundboard" }),
  ).toHaveClass("voice-indicator-speaking");
});

it("restores the saved soundboard volume", () => {
  localStorage.setItem("bombbusters:soundboard-volume", "25");
  render(<SoundboardVolume />);
  expect(
    screen.getByRole("slider", { name: "Âm lượng soundboard" }),
  ).toHaveValue("25");
  expect(screen.getByText("25%")).toBeInTheDocument();
});

it("works in the waiting room and keeps playing when the game starts", async () => {
  const now = Date.now();
  const item = {
    id: 12,
    gameId: null,
    senderId: "p1",
    clipId: "cat-laugh",
    startsAt: now + 100,
    endsAt: now + 4000,
  };
  mocked.get.mockImplementation(async () => ({
    items: [item],
    clips: { "cat-laugh": { label: "Mèo cười", durationMs: 3900 } },
    serverTime: Date.now(),
  }));
  mocked.send.mockResolvedValue({ item, serverTime: now });
  const pause = vi.fn();
  const audio = vi.fn(function () {
    return {
      volume: 0,
      currentTime: 0,
      preload: "",
      play: vi.fn().mockResolvedValue(undefined),
      pause,
    };
  });
  vi.stubGlobal("Audio", audio);
  useGameStore.setState({ gameId: null, screen: "room" });
  render(<Soundboard />);
  await act(async () => {
    await Promise.resolve();
  });
  fireEvent.click(screen.getByRole("button", { name: "Mở soundboard" }));
  fireEvent.click(screen.getByRole("button", { name: /Mèo cười/ }));
  await act(async () => {
    await Promise.resolve();
    vi.advanceTimersByTime(200);
    await Promise.resolve();
  });
  expect(mocked.send).toHaveBeenCalledWith("ABC123", "cat-laugh", "test", null);
  expect(audio).toHaveBeenCalledTimes(1);
  act(() => useGameStore.setState({ gameId: 10, screen: "game" }));
  expect(pause).not.toHaveBeenCalled();
  expect(audio).toHaveBeenCalledTimes(1);
});

it("allows a player to enable playback if the browser blocks autoplay", async () => {
  const now = Date.now();
  const items = [
    {
      id: 1,
      gameId: 10,
      senderId: "p2",
      clipId: "cat-laugh",
      startsAt: now,
      endsAt: now + 3500,
    },
  ];
  mocked.get.mockImplementation(async () => ({
    items,
    clips: {},
    serverTime: Date.now(),
  }));
  const play = vi
    .fn()
    .mockRejectedValueOnce(new DOMException("Blocked", "NotAllowedError"))
    .mockResolvedValue(undefined);
  class FakeAudio {
    volume = 1;
    currentTime = 0;
    preload = "";
    pause = vi.fn();
    play = play;
  }
  vi.stubGlobal("Audio", FakeAudio);
  render(<Soundboard />);
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  const unlock = screen.getByRole("button", {
    name: "Bật âm thanh soundboard",
  });
  await act(async () => {
    fireEvent.click(unlock);
    await Promise.resolve();
  });
  expect(play).toHaveBeenCalledTimes(2);
  expect(useSoundboard.getState().playingPlayerId).toBe("p2");
});
