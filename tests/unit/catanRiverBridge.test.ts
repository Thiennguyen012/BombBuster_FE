import { describe, expect, it } from "vitest";
import { BRIDGE_INSET, TerrainField } from "../../lib/games/catan/3d/terrain";
import { sideNormal } from "../../lib/games/catan/3d/toWorld";

const SQ3 = Math.sqrt(3);
// Cụm 4 ô rừng (một ô giữa và 3 ô kề) và vài ô khác: sông nối các ô rừng, đổ ra biển ở cạnh ngoài.
const at = (id: string, terrain: string, side: number | null) => {
  const [nx, nz] = side === null ? [0, 0] : sideNormal(side);
  return { id, terrain, x: nx * SQ3, y: nz * SQ3 };
};
const HEXES = [
  at("C", "FOREST", null),
  at("F0", "FOREST", 0),
  at("F1", "FOREST", 1),
  at("F3", "FOREST", 3),
  at("P2", "PASTURE", 2),
  at("H4", "HILLS", 4),
] as never[];

describe("cầu qua sông", () => {
  for (const seed of [1, 7, 42, 2024, 99991]) {
    it(`nằm trong ô, ngoài chỗ đặt quân đường trên mọi cạnh (seed ${seed})`, () => {
      const field = new TerrainField(seed, HEXES);
      // 3 cầu giữa các ô rừng + 1 cầu ở cửa sông.
      expect(field.bridges.length).toBe(4);
      for (const b of field.bridges) {
        const hex = field.hexes.get(b.hexId)!;
        // Trục dài của cầu (±0,12) và bề rộng (±0,05).
        const ax = Math.cos(b.ry);
        const az = -Math.sin(b.ry);
        for (const [u, w] of [
          [0.12, 0.05],
          [0.12, -0.05],
          [-0.12, 0.05],
          [-0.12, -0.05],
        ]) {
          const x = b.x + ax * u - az * w - hex.x;
          const z = b.z + az * u + ax * w - hex.y;
          for (let s = 0; s < 6; s++) {
            const [nx, nz] = sideNormal(s);
            // Quân đường nằm dọc cạnh, rộng ±0,05 quanh đường thẳng của cạnh.
            expect(SQ3 / 2 - (x * nx + z * nz)).toBeGreaterThan(0.05);
          }
        }
        // Tâm cầu cách mép ô ít nhất BRIDGE_INSET.
        for (let s = 0; s < 6; s++) {
          const [nx, nz] = sideNormal(s);
          const d = SQ3 / 2 - ((b.x - hex.x) * nx + (b.z - hex.y) * nz);
          expect(d).toBeGreaterThanOrEqual(BRIDGE_INSET - 1e-6);
        }
      }
    });
  }
});
