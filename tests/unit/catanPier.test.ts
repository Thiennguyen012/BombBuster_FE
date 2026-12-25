import { describe, expect, it } from "vitest";
import { pierGeometry } from "../../components/games/catan/3d/ports/pierGeometry";
import type { PortPlacement } from "../../lib/games/catan/3d/toWorld";
import { TILE_TOP } from "../../lib/games/catan/3d/toWorld";

// Cạnh cảng nằm trên trục x (giữa cạnh ở gốc), biển ở phía +z: u = x, v = z.
const place = {
  port: { edge: "E1", type: "GENERIC_3_1" },
  a: { id: "A", x: -0.5, y: 0 },
  b: { id: "B", x: 0.5, y: 0 },
  mid: [0, 0],
  out: [0, 1],
  boat: [0, 0.95],
} as unknown as PortPlacement;

describe("cầu tàu", () => {
  const g = pierGeometry(place);
  const pos = g.getAttribute("position");

  it("có vân gỗ (uv) và màu từng thanh", () => {
    expect(g.getAttribute("uv")).toBeTruthy();
    expect(g.getAttribute("color")).toBeTruthy();
    expect(pos.count).toBeGreaterThan(300);
  });

  it("không chạm chỗ đặt quân đường (dọc cạnh bờ) và nhà / thành phố (hai đỉnh)", () => {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const onRoad = Math.abs(x) < 0.31 && Math.abs(z) < 0.06;
      const nearVertex =
        Math.min(Math.hypot(x - 0.5, z), Math.hypot(x + 0.5, z)) < 0.15;
      expect(onRoad || nearVertex).toBe(false);
      // Thấp hơn mặt ô (quân đặt trên mặt ô).
      expect(pos.getY(i)).toBeLessThan(TILE_TOP);
    }
  });

  it("bến ra tới gần thuyền nhưng không đâm vào thuyền", () => {
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) maxZ = Math.max(maxZ, pos.getZ(i));
    expect(maxZ).toBeGreaterThan(0.6);
    expect(maxZ).toBeLessThan(0.8);
  });
});
