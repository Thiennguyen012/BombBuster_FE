import { describe, expect, it } from "vitest";
import { dropHeight } from "../../components/games/catan/3d/pieces/Pieces";

describe("dropHeight", () => {
  it("rơi từ trên cao xuống rồi nằm yên trên bàn", () => {
    expect(dropHeight(0)).toBeCloseTo(1.3);
    expect(dropHeight(0.2)).toBeLessThan(1.3);
    expect(dropHeight(0.2)).toBeGreaterThan(0);
    expect(dropHeight(5)).toBe(0);
  });

  it("thời gian âm (đồng hồ lùi) không đẩy quân xuống dưới bàn", () => {
    for (const t of [-0.01, -1, -900]) expect(dropHeight(t)).toBeCloseTo(1.3);
  });
});
