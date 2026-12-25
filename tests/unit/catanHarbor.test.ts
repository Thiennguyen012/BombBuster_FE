import { describe, expect, it } from "vitest";
import fixture from "./fixtures/catanView.json";
import fixtureExt from "./fixtures/catanViewExt.json";
import type { CatanView } from "../../lib/games/catan/types";
import {
  TRAY_ROCKS,
  TRAY_SCALE,
  TRAY_YAW,
  boardGeometry,
  trayClearOf,
} from "../../lib/games/catan/3d/toWorld";
import {
  JIB,
  MAST,
  SAIL,
  boatHull,
  deckY,
} from "../../components/games/catan/3d/ports/boatGeometry";

const boards = {
  main: (fixture as unknown as CatanView).board,
  ext: (fixtureExt as unknown as CatanView).board,
};

describe("khay xúc xắc tránh thuyền cảng", () => {
  for (const [name, board] of Object.entries(boards)) {
    it(`bản ${name}: không thuyền nào lẹm vào bãi cát hay đá quanh khay`, () => {
      const geo = boardGeometry(board);
      expect(geo.ports.length).toBeGreaterThan(0);
      for (const p of geo.ports)
        expect(trayClearOf(p.boat, geo.tray[0], geo.tray[1])).toBe(true);
    });
  }

  it("thuyền đặt ngay cạnh một tảng đá thì bị coi là chạm", () => {
    const [rx, rz] = TRAY_ROCKS[0];
    const c = Math.cos(TRAY_YAW);
    const s = Math.sin(TRAY_YAW);
    // Toạ độ thế giới của tảng đá khi khay đặt ở gốc.
    const wx = (c * rx + s * rz) * TRAY_SCALE;
    const wz = (-s * rx + c * rz) * TRAY_SCALE;
    expect(trayClearOf([wx * 1.15, wz * 1.15], 0, 0)).toBe(false);
    expect(trayClearOf([wx * 2.2, wz * 2.2], 0, 0)).toBe(true);
  });
});

describe("hình thuyền buồm", () => {
  it("thân thuyền dài ~0.66, rộng ~0.24, mép mạn trên mặt nước, đáy dưới mặt nước", () => {
    const { hull, shell } = boatHull();
    hull.computeBoundingBox();
    const b = hull.boundingBox!;
    expect(b.max.x - b.min.x).toBeCloseTo(0.66, 2);
    expect(b.max.z - b.min.z).toBeCloseTo(0.24, 2);
    expect(b.max.y).toBeGreaterThan(0.05);
    expect(b.min.y).toBeLessThan(-0.05);
    expect(shell.getAttribute("position").count).toBeLessThan(
      hull.getAttribute("position").count,
    );
    expect(hull.getAttribute("color").count).toBe(
      hull.getAttribute("position").count,
    );
  });

  it("buồm vuông dù quay theo hướng nào cũng không chạm buồm mũi hay đồ trên sàn", () => {
    // Khi buồm vuông nằm dọc thân, góc trước của nó phải ở sau mép sau buồm mũi.
    const [hx, hy] = JIB.head;
    const [cx, cy] = JIB.clew;
    const leechX = (y: number) => hx + ((hy - y) / (hy - cy)) * (cx - hx);
    expect(MAST.x + SAIL.halfTop).toBeLessThan(leechX(SAIL.top));
    expect(MAST.x + SAIL.halfBottom).toBeLessThan(leechX(SAIL.bottom));
    // Mép dưới buồm cao hơn cabin và thùng hàng.
    expect(deckY(-0.23) + 0.05 + 0.034).toBeLessThan(SAIL.bottom);
    expect(deckY(0.17) + 0.042).toBeLessThan(SAIL.bottom);
  });
});
