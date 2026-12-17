import { describe, expect, it } from "vitest";
import { desertHex, pickRandomRobberHex } from "../../lib/games/catan/robber";
import type { Building, CatanView } from "../../lib/games/catan/types";

// Bàn giả: mỗi ô cách nhau xa, mỗi ô có 1 góc ("V<ô>") nằm sát tâm.
const HEXES = ["A", "B", "C", "D", "DES"];
function makeView(
  buildings: Record<string, Building>,
  legal: string[] = ["A", "B", "C", "D", "DES"],
  robberHex = "X",
): CatanView {
  return {
    you: "me",
    phase: "MOVE_ROBBER",
    board: {
      hexes: [
        ...HEXES.map((id, i) => ({
          id,
          q: i,
          r: 0,
          x: i * 10,
          y: 0,
          terrain: id === "DES" ? "DESERT" : "FOREST",
          number: id === "DES" ? null : 6,
        })),
        { id: "X", q: 9, r: 0, x: 90, y: 0, terrain: "HILLS", number: 5 },
      ],
      vertices: HEXES.map((id, i) => ({ id: `V${id}`, x: i * 10 + 1, y: 0 })),
      edges: [],
      ports: [],
      robberHex,
    },
    buildings,
    legal: { discard: 0, tradeWith: [], robberHexes: legal },
  } as unknown as CatanView;
}

const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe("pickRandomRobberHex", () => {
  it("không đặt vào ô có nhà mình, ưu tiên ô chạm đối thủ", () => {
    const view = makeView({
      VA: { owner: "me", type: "SETTLEMENT" },
      VB: { owner: "p2", type: "SETTLEMENT" },
    });
    for (const r of [0, 0.3, 0.6, 0.99]) {
      expect(pickRandomRobberHex(view, () => r)).toBe("B");
    }
  });

  it("chọn ngẫu nhiên đều giữa các đối thủ, không theo số ô của họ", () => {
    // p2 có 2 ô, p3 có 1 ô: rng đầu tiên chọn người, rng sau chọn ô của người đó.
    const view = makeView({
      VB: { owner: "p2", type: "CITY" },
      VC: { owner: "p2", type: "SETTLEMENT" },
      VD: { owner: "p3", type: "SETTLEMENT" },
    });
    expect(pickRandomRobberHex(view, seq(0.9, 0))).toBe("D");
    expect(pickRandomRobberHex(view, seq(0.1, 0))).toBe("B");
    expect(pickRandomRobberHex(view, seq(0.1, 0.9))).toBe("C");
  });

  it("không ô nào chạm đối thủ: chọn ô trống không có nhà mình", () => {
    const view = makeView({ VA: { owner: "me", type: "SETTLEMENT" } }, [
      "A",
      "C",
    ]);
    expect(pickRandomRobberHex(view, () => 0.5)).toBe("C");
  });

  it("ô nào cũng có nhà mình: chọn ô đối thủ bị ảnh hưởng nhiều hơn mình", () => {
    // Đặt thêm góc thứ hai trên ô A và B để có cả nhà mình lẫn nhà đối thủ.
    const view = makeView(
      {
        VA: { owner: "me", type: "CITY" },
        VB: { owner: "me", type: "SETTLEMENT" },
        VB2: { owner: "p2", type: "CITY" },
      },
      ["A", "B"],
    );
    view.board.vertices.push({ id: "VB2", x: 10, y: 0.9 });
    for (const r of [0, 0.99]) {
      expect(pickRandomRobberHex(view, () => r)).toBe("B");
    }
  });

  it("lỗi hoặc không có ô hợp lệ: về ô sa mạc", () => {
    expect(pickRandomRobberHex(makeView({}, []))).toBe("DES");
    expect(pickRandomRobberHex(makeView({}, ["NOPE"]))).toBe("DES");
    expect(desertHex(makeView({}))).toBe("DES");
  });
});
