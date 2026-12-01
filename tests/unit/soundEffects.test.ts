import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

it("starts a countdown sound only after a suspended audio context resumes", async () => {
  const oscillators: Array<{
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];
  let finishResume: (() => void) | undefined;
  class FakeAudioContext {
    state: AudioContextState = "suspended";
    currentTime = 0;
    destination = {};
    resume() {
      return new Promise<void>((resolve) => {
        finishResume = () => {
          this.state = "running";
          resolve();
        };
      });
    }
    createOscillator() {
      const oscillator = {
        type: "sine",
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      };
      oscillators.push(oscillator);
      return oscillator;
    }
    createGain() {
      return {
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    }
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  const { playSound } = await import("../../lib/soundEffects");
  playSound("countdownTick");
  expect(oscillators).toHaveLength(0);
  finishResume?.();
  await vi.waitFor(() => expect(oscillators).toHaveLength(1));
  expect(
    oscillators.every((oscillator) => oscillator.start.mock.calls.length === 1),
  ).toBe(true);
});

it.each([
  ["yourTurn", "/audio/next-turn.mp3"],
  ["missionWon", "/audio/victory.mp3"],
  ["missionLost", "/audio/failed.mp3"],
  ["success", "/audio/correct.mp3"],
  ["wrong", "/audio/incorrect.mp3"],
] as const)("plays the provided audio file for %s", async (effect, path) => {
  const play = vi.fn().mockResolvedValue(undefined);
  const audio = vi.fn(function (this: { volume: number; play: typeof play }) {
    this.volume = 1;
    this.play = play;
  });
  vi.stubGlobal("Audio", audio);
  const { playSound } = await import("../../lib/soundEffects");
  playSound(effect);
  expect(audio).toHaveBeenCalledWith(path);
  expect(play).toHaveBeenCalledOnce();
});
