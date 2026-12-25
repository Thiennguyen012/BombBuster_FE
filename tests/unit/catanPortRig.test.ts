import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import {
  easeInOutCubic,
  isCompact,
  panelFraction,
  portPose,
  type PortFocus,
} from "../../components/games/catan/3d/interaction/portRig";

const port: PortFocus = { key: "e1", boat: [2, 0], out: [1, 0] };

describe("hiệu ứng camera tới cảng (portRig)", () => {
  it("easeInOutCubic đi từ 0 tới 1, đối xứng quanh giữa", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(0.25) + easeInOutCubic(0.75)).toBeCloseTo(1);
  });

  it("đặt camera ngoài khơi, chếch một bên, nhìn chéo vào thuyền", () => {
    const pos = new Vector3();
    const look = new Vector3();
    const side = new Vector3();
    portPose(port, 1, pos, look, side);
    // b + d·2.6 + side·1.3 + (0, 1.55, 0), side = (−d.z, 0, d.x) = (0, 0, 1)
    expect(pos.x).toBeCloseTo(4.6);
    expect(pos.y).toBeCloseTo(1.55);
    expect(pos.z).toBeCloseTo(1.3);
    // b − d·0.35 + (0, 0.45, 0)
    expect(look.toArray()).toEqual([
      expect.closeTo(1.65),
      expect.closeTo(0.45),
      expect.closeTo(0),
    ]);
    expect(side.toArray()).toEqual([expect.closeTo(0), 0, 1]);
  });

  it("màn hình nhỏ lùi camera xa hơn 15%", () => {
    const near = new Vector3();
    const far = new Vector3();
    const look = new Vector3();
    portPose(port, 1, near, look);
    portPose(port, 1.15, far, look);
    expect(far.distanceTo(look)).toBeGreaterThan(near.distanceTo(look));
    expect(far.y).toBeCloseTo(1.55 * 1.15);
  });

  it("chếch sang phía xa khay xúc xắc", () => {
    const pos = new Vector3();
    const look = new Vector3();
    // Khay nằm phía z dương: camera phải chếch sang z âm.
    portPose(port, 1, pos, look, undefined, [4.6, 1.5]);
    expect(pos.z).toBeCloseTo(-1.3);
  });

  it("phần màn hình bị hộp đổi che: min(420px, 40%) + lề 2%, màn nhỏ 46%", () => {
    expect(panelFraction(1600, 1600, false)).toBeCloseTo((420 + 32) / 1600);
    expect(panelFraction(900, 900, false)).toBeCloseTo(0.42);
    expect(panelFraction(844, 844, true)).toBeCloseTo(0.46);
    expect(panelFraction(1000, 0, false)).toBe(0);
    expect(isCompact(844, 390)).toBe(true);
    expect(isCompact(1280, 720)).toBe(false);
  });
});
