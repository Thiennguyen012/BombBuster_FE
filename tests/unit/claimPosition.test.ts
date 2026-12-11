import { describe, expect, it } from "vitest";
import { positionClaim, type Rect } from "../../lib/claimPosition";

describe("claim panel placement", () => {
  it.each([
    { left: 45, top: 120, width: 92, height: 520 },
    { left: 1303, top: 120, width: 92, height: 520 },
    { left: 460, top: 52, width: 520, height: 92 },
  ])("keeps the panel close without covering any stand", (stand) => {
    const second = { left: 550, top: 640, width: 400, height: 88 };
    const target = {
      left: stand.left + 10,
      top: stand.top + 30,
      width: 30,
      height: 30,
    };
    const panel = { width: 252, height: 210 };
    const result = positionClaim(target, panel, [stand, second], {
      width: 1440,
      height: 900,
    });
    const intersects = (r: Rect) =>
      result.left < r.left + r.width &&
      result.left + panel.width > r.left &&
      result.top < r.top + r.height &&
      result.top + panel.height > r.top;
    expect(intersects(stand)).toBe(false);
    expect(intersects(second)).toBe(false);
    expect(result.left).toBeGreaterThanOrEqual(0);
    expect(result.top).toBeGreaterThanOrEqual(0);
    expect(result.left + panel.width).toBeLessThanOrEqual(1440);
    expect(result.top + panel.height).toBeLessThanOrEqual(900);
  });

  it("stays clear of the voice/chat buttons in the top-right corner", () => {
    const stand = { left: 700, top: 12, width: 380, height: 70 };
    const comms = { left: 1100, top: 10, width: 230, height: 56 };
    const target = { left: 1040, top: 20, width: 24, height: 54 };
    const panel = { width: 250, height: 170 };
    const result = positionClaim(target, panel, [stand, comms], {
      width: 1340,
      height: 620,
    });
    const intersects = (r: Rect) =>
      result.left < r.left + r.width &&
      result.left + panel.width > r.left &&
      result.top < r.top + r.height &&
      result.top + panel.height > r.top;
    expect(intersects(comms)).toBe(false);
    expect(intersects(stand)).toBe(false);
  });
});
