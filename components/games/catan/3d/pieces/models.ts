import {
  BoxGeometry,
  type BufferGeometry,
  ConeGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Shape,
  SphereGeometry,
  Vector2,
} from "three";
import { mergeColored } from "../common";

/**
 * Quân cờ low-poly thiết kế riêng. Hình khối mang màu đỉnh trắng / xám để vật liệu theo màu người
 * chơi nhân lên: tường sáng, mái tối hơn.
 */

const WALL = "#ffffff";
const ROOF = "#9a9a9a";
const TRIM = "#6f6f6f";

/**
 * Đường: thanh gỗ sơn màu nằm dọc trục X, hai đầu vát. Đế gỗ sẫm bên dưới, mặt trên có hai rãnh ngang
 * (thớ / khớp gỗ) để đọc ra là quân gỗ chứ không lẫn với dòng nước khi đường màu xanh nằm dọc khe ô.
 */
export function roadGeometry(): BufferGeometry {
  const L = 0.58;
  const w = 0.085;
  const b = 0.045;
  const H = 0.07;
  const shape = new Shape([
    new Vector2(-L / 2, 0),
    new Vector2(-L / 2 + b, -w / 2),
    new Vector2(L / 2 - b, -w / 2),
    new Vector2(L / 2, 0),
    new Vector2(L / 2 - b, w / 2),
    new Vector2(-L / 2 + b, w / 2),
  ]);
  const body = new ExtrudeGeometry(shape, {
    depth: H - 0.016,
    bevelEnabled: false,
  });
  body.rotateX(-Math.PI / 2).translate(0, 0.016, 0);
  const base = new ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: false,
  });
  base.rotateX(-Math.PI / 2).scale(1.03, 1, 1.12);
  const grooves = [-1, 0, 1].map((k) => ({
    geometry: new BoxGeometry(0.008, 0.006, w * 0.96).translate(
      (k * L) / 4.2,
      H,
      0,
    ),
    color: TRIM,
  }));
  return mergeColored([
    { geometry: body, color: WALL },
    { geometry: base, color: "#4a4038" },
    ...grooves,
  ]);
}

/** Thân nhà mái dốc (mặt cắt ngũ giác đùn theo chiều sâu). */
function house(w: number, wallH: number, roofH: number, depth: number) {
  const body = new Shape([
    new Vector2(-w, 0),
    new Vector2(w, 0),
    new Vector2(w, wallH),
    new Vector2(-w, wallH),
  ]);
  const roof = new Shape([
    new Vector2(-w - 0.012, wallH),
    new Vector2(w + 0.012, wallH),
    new Vector2(0, wallH + roofH),
  ]);
  const walls = new ExtrudeGeometry(body, { depth, bevelEnabled: false });
  walls.translate(0, 0, -depth / 2);
  const top = new ExtrudeGeometry(roof, {
    depth: depth + 0.02,
    bevelEnabled: false,
  });
  top.translate(0, 0, -depth / 2 - 0.01);
  return [
    { geometry: walls as BufferGeometry, color: WALL },
    { geometry: top as BufferGeometry, color: ROOF },
  ];
}

/** Nhà: ngôi nhà mái dốc. */
export function settlementGeometry(): BufferGeometry {
  return mergeColored([
    ...house(0.075, 0.09, 0.075, 0.13),
    {
      geometry: new BoxGeometry(0.03, 0.045, 0.004).translate(0, 0.022, 0.066),
      color: TRIM,
    },
  ]);
}

/** Thành phố: dãy nhà lớn kèm tháp chuông mái nhọn. */
export function cityGeometry(): BufferGeometry {
  const hall = house(0.085, 0.085, 0.07, 0.15).map((p) => ({
    ...p,
    geometry: p.geometry.translate(-0.045, 0, 0),
  }));
  return mergeColored([
    ...hall,
    {
      geometry: new BoxGeometry(0.085, 0.2, 0.085).translate(0.075, 0.1, 0),
      color: WALL,
    },
    {
      geometry: new ConeGeometry(0.068, 0.1, 4)
        .rotateY(Math.PI / 4)
        .translate(0.075, 0.25, 0),
      color: ROOF,
    },
    {
      geometry: new BoxGeometry(0.03, 0.04, 0.004).translate(
        0.075,
        0.15,
        0.044,
      ),
      color: TRIM,
    },
    {
      geometry: new BoxGeometry(0.03, 0.045, 0.004).translate(
        -0.045,
        0.022,
        0.076,
      ),
      color: TRIM,
    },
  ]);
}

/** Kẻ cướp: hình bóng mặc áo choàng tối có mũ trùm. */
export function robberGeometry(): BufferGeometry {
  const cloak = new LatheGeometry(
    [
      new Vector2(0, 0),
      new Vector2(0.1, 0),
      new Vector2(0.095, 0.04),
      new Vector2(0.068, 0.16),
      new Vector2(0.05, 0.21),
      new Vector2(0, 0.225),
    ],
    9,
  );
  return mergeColored([
    { geometry: cloak, color: "#2c2536" },
    {
      geometry: new SphereGeometry(0.05, 9, 6).translate(0, 0.26, 0),
      color: "#1d1824",
    },
    {
      geometry: new SphereGeometry(
        0.062,
        9,
        6,
        0,
        Math.PI * 2,
        0,
        Math.PI * 0.62,
      )
        .rotateX(-0.25)
        .translate(0, 0.262, -0.008),
      color: "#352c43",
    },
  ]);
}
