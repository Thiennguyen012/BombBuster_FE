import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

it("starts the turn chime only after a suspended audio context resumes", async () => {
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
  playSound("yourTurn");
  expect(oscillators).toHaveLength(0);
  finishResume?.();
  await vi.waitFor(() => expect(oscillators).toHaveLength(2));
  expect(
    oscillators.every((oscillator) => oscillator.start.mock.calls.length === 1),
  ).toBe(true);
});
