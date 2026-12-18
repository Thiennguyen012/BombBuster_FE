import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Soundboard from "../../components/Soundboard";
import VoiceIndicator from "../../components/VoiceIndicator";
import { useGameStore } from "../../store/gameStore";
import { useSoundboard } from "../../store/soundboard";
import SoundboardVolume from "../../components/table/SoundboardVolume";
import { resetSoundboardAudioForTests } from "../../lib/soundboardAudio";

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
  useSoundboard.getState().setPlayingPlayerIds([]);
  mocked.get.mockReset();
  mocked.send.mockReset();
});
afterEach(() => {
  resetSoundboardAudioForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useSoundboard.getState().setPlayingPlayerIds([]);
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
    await vi.advanceTimersByTimeAsync(1200);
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

it("overlaps sounds and restarts only the same player's repeated sound", async () => {
  const now = Date.now();
  const items = [
    {
      id: 1,
      gameId: 10,
      senderId: "p1",
      clipId: "cat-laugh",
      startsAt: now + 100,
      endsAt: now + 4000,
    },
    {
      id: 2,
      gameId: 10,
      senderId: "p2",
      clipId: "cat-laugh",
      startsAt: now + 100,
      endsAt: now + 4000,
    },
    {
      id: 3,
      gameId: 10,
      senderId: "p1",
      clipId: "cat-laugh",
      startsAt: now + 500,
      endsAt: now + 4000,
    },
  ];
  mocked.get.mockImplementation(async () => ({
    items,
    clips: {},
    serverTime: Date.now(),
  }));
  const players: Array<{
    pause: ReturnType<typeof vi.fn>;
    play: ReturnType<typeof vi.fn>;
  }> = [];
  class FakeAudio {
    volume = 1;
    currentTime = 0;
    preload = "";
    pause = vi.fn();
    play = vi.fn().mockResolvedValue(undefined);
    constructor() {
      players.push(this);
    }
  }
  vi.stubGlobal("Audio", FakeAudio);
  render(<Soundboard />);
  await act(async () => {
    await Promise.resolve();
    vi.advanceTimersByTime(100);
    await Promise.resolve();
  });
  expect(players).toHaveLength(2);
  expect(useSoundboard.getState().playingPlayerIds).toEqual(
    expect.arrayContaining(["p1", "p2"]),
  );
  await act(async () => {
    vi.advanceTimersByTime(400);
    await Promise.resolve();
  });
  expect(players).toHaveLength(3);
  expect(players[0].pause).toHaveBeenCalled();
  expect(players[1].pause).not.toHaveBeenCalled();
});

it("accepts repeated clicks while earlier requests are still pending", async () => {
  mocked.get.mockResolvedValue({
    items: [],
    clips: { approved: { label: "Approved", durationMs: 1550 } },
    serverTime: Date.now(),
  });
  mocked.send.mockImplementation(() => new Promise(() => {}));
  const players: Array<{
    pause: ReturnType<typeof vi.fn>;
    play: ReturnType<typeof vi.fn>;
  }> = [];
  class FakeAudio {
    volume = 1;
    currentTime = 0;
    preload = "";
    pause = vi.fn();
    play = vi.fn().mockResolvedValue(undefined);
    constructor() {
      players.push(this);
    }
  }
  vi.stubGlobal("Audio", FakeAudio);
  render(<Soundboard />);
  await act(async () => {
    await Promise.resolve();
  });
  fireEvent.click(screen.getByRole("button", { name: "Mở soundboard" }));
  const button = screen.getByRole("button", { name: /Approved/ });
  fireEvent.click(button);
  fireEvent.click(button);
  fireEvent.click(button);
  expect(players).toHaveLength(3);
  expect(players[0].pause).toHaveBeenCalled();
  expect(players[1].pause).toHaveBeenCalled();
  expect(players[2].play).toHaveBeenCalledOnce();
  expect(mocked.send).toHaveBeenCalledTimes(3);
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

it("resumes blocked playback on the next tap without asking", async () => {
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
  // Không còn hộp yêu cầu bật âm thanh: chạm vào bất kỳ đâu là phát tiếp.
  expect(screen.queryByText(/Bật âm thanh/)).toBeNull();
  await act(async () => {
    fireEvent.pointerDown(document.body);
    await Promise.resolve();
  });
  // Lần chạm vừa mở khoá sẵn các trình phát (phát đoạn im lặng) vừa phát lại tiếng bị chặn.
  expect(play.mock.calls.length).toBeGreaterThanOrEqual(2);
  expect(useSoundboard.getState().playingPlayerIds).toContain("p2");
});
