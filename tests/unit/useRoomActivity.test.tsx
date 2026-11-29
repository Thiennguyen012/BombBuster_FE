import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRoomActivity } from "../../lib/useRoomActivity";
import { recordRoomActivity } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  ApiError: class extends Error {},
  recordRoomActivity: vi.fn().mockResolvedValue(undefined),
}));

describe("room activity", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    vi.clearAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it("only reports real interactions and batches rapid events", () => {
    const { unmount } = renderHook(() => useRoomActivity("ABC123", "token"));
    act(() => vi.advanceTimersByTime(15 * 60_000));
    expect(recordRoomActivity).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
      window.dispatchEvent(new Event("keydown"));
    });
    expect(recordRoomActivity).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(10_000));
    expect(recordRoomActivity).toHaveBeenCalledTimes(2);
    act(() => vi.advanceTimersByTime(15 * 60_000));
    expect(recordRoomActivity).toHaveBeenCalledTimes(2);
    unmount();
  });
});
