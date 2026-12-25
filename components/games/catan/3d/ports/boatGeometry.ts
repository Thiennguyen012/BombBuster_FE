import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  PlaneGeometry,
  Shape,
  Vector2,
  Vector3,
} from "three";

/**
 * Hình học thuyền buồm cảng (toạ độ trong thuyền): trục x từ đuôi ra mũi, y hướng lên, z ngang mạn.
 * Mặt nước ở y ≈ -0.02 (thuyền được đặt cao hơn mặt sóng 0.02).
 */

export const HULL = { x0: -0.31, len: 0.66 };
/** Bề dày mép mạn và độ lõm của sàn dưới mép mạn. */
const RAIL = 0.014;
const DECK_DROP = 0.016;
const STATIONS = 16;
/** Các mốc trên nửa mặt cắt: tỉ lệ của 1/4 vòng từ mép mạn (0) xuống sống thuyền (1). */
const ROWS = [0, 0.16, 0.32, 0.4, 0.48, 0.72, 1];
/** Màu từng dải giữa hai mốc: ván mép sẫm, ván nâu, sọc kem sát mặt nước, đáy đỏ. */
const BAND = ["#5a341d", "#8a5a34", "#efe2bf", "#93392a", "#93392a", "#93392a"];
const TRANSOM = "#6e4224";
const RAIL_TOP = "#d2a46c";
const BULWARK = "#9c6a3c";
const DECK = ["#c99a62", "#b8874f"];

/** Cột buồm, buồm vuông (quay theo camera quanh cột), buồm mũi và sào mũi. */
export const MAST = { x: 0.02, base: 0.04, top: 0.72 };
export const SAIL = { bottom: 0.14, top: 0.5, halfBottom: 0.15, halfTop: 0.12 };
export const JIB = {
  head: [MAST.x, MAST.top] as const,
  tack: [0.54, 0.13] as const,
  clew: [0.34, 0.16] as const,
};
export const BOWSPRIT = { from: [0.33, 0.09] as const, to: JIB.tack };

/** Mặt cắt thứ t (0 = đuôi, 1 = mũi): nửa bề ngang, mép mạn, sống thuyền. */
export function hullStation(t: number) {
  const u = (t - 0.42) / 0.58;
  const w =
    t < 0.42
      ? 0.085 + 0.035 * Math.sin((t / 0.42) * (Math.PI / 2))
      : 0.12 * (1 - Math.pow(Math.max(0, u), 1.7));
  // Mép mạn cong võng: cao ở mũi và đuôi.
  const top = 0.055 + 0.04 * ((t - 0.45) / 0.55) ** 2;
  let bot = -0.065;
  if (t < 0.2) bot += 0.03 * (1 - t / 0.2) ** 2;
  // Sống mũi cong vút lên gần mép mạn.
  if (t > 0.65) bot += 0.13 * ((t - 0.65) / 0.35) ** 2;
  return { x: HULL.x0 + t * HULL.len, w: Math.max(0, w), top, bot };
}

/** Độ cao sàn tại toạ độ x (để đặt cabin, thùng hàng). */
export function deckY(x: number) {
  return hullStation((x - HULL.x0) / HULL.len).top - DECK_DROP;
}

/** Gom tam giác (kèm màu) rồi dựng BufferGeometry không chỉ mục: mỗi mặt một màu, pháp tuyến phẳng. */
class Mesher {
  private pos: number[] = [];
  private col: number[] = [];
  private ab = new Vector3();
  private ac = new Vector3();

  /** Thêm tam giác, tự đảo chiều để pháp tuyến cùng phía `out`. */
  tri(a: Vector3, b: Vector3, c: Vector3, color: Color, out: Vector3) {
    this.ab.subVectors(b, a).cross(this.ac.subVectors(c, a));
    const [p, q] = this.ab.dot(out) < 0 ? [c, b] : [b, c];
    for (const v of [a, p, q]) {
      this.pos.push(v.x, v.y, v.z);
      this.col.push(color.r, color.g, color.b);
    }
  }

  quad(
    a: Vector3,
    b: Vector3,
    c: Vector3,
    d: Vector3,
    color: Color,
    out: Vector3,
  ) {
    this.tri(a, b, c, color, out);
    this.tri(a, c, d, color, out);
  }

  build() {
    const g = new BufferGeometry();
    g.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(this.pos), 3),
    );
    g.setAttribute("color", new BufferAttribute(new Float32Array(this.col), 3));
    g.computeVertexNormals();
    return g;
  }
}

/**
 * Thân thuyền gỗ: vỏ cong mặt cắt elip, mũi nhọn, đuôi vát phẳng, mép mạn sáng màu, sàn ván lõm.
 * `shell` chỉ gồm vỏ ngoài + đuôi (dùng vẽ viền màu người chơi khi cảng là của mình).
 */
export function boatHull(): { hull: BufferGeometry; shell: BufferGeometry } {
  const outer = new Mesher();
  const trim = new Mesher();
  const st = Array.from({ length: STATIONS }, (_, i) =>
    hullStation(i / (STATIONS - 1)),
  );
  const band = BAND.map((c) => new Color(c));
  const transom = new Color(TRANSOM);
  const railTop = new Color(RAIL_TOP);
  const bulwark = new Color(BULWARK);
  const deck = DECK.map((c) => new Color(c));
  const point = (i: number, j: number, s: number) => {
    const p = st[i];
    const a = ROWS[j] * (Math.PI / 2);
    return new Vector3(
      p.x,
      p.top - (p.top - p.bot) * Math.sin(a),
      s * p.w * Math.cos(a),
    );
  };
  const inner = (i: number, s: number, y: number) =>
    new Vector3(st[i].x, y, s * Math.max(0, st[i].w - RAIL));
  const out = new Vector3();
  const up = new Vector3(0, 1, 0);

  for (let i = 0; i < STATIONS - 1; i++) {
    const mid = (st[i].top + st[i].bot) / 2;
    for (const s of [1, -1]) {
      // Vỏ ngoài.
      for (let j = 0; j < ROWS.length - 1; j++) {
        const a = point(i, j, s);
        const b = point(i + 1, j, s);
        const c = point(i + 1, j + 1, s);
        const d = point(i, j + 1, s);
        out.set(0, (a.y + c.y) / 2 - mid, (a.z + c.z) / 2);
        outer.quad(a, b, c, d, band[j], out);
      }
      // Mặt trên mép mạn và vách trong (từ mép mạn xuống sàn).
      const o0 = point(i, 0, s);
      const o1 = point(i + 1, 0, s);
      const n0 = inner(i, s, st[i].top);
      const n1 = inner(i + 1, s, st[i + 1].top);
      trim.quad(o0, o1, n1, n0, railTop, up);
      const d0 = inner(i, s, st[i].top - DECK_DROP);
      const d1 = inner(i + 1, s, st[i + 1].top - DECK_DROP);
      trim.quad(n0, n1, d1, d0, bulwark, out.set(0, 0, -s));
    }
    // Sàn: bốn dải ván dọc.
    for (let k = 0; k < 4; k++) {
      const at = (ii: number, kk: number) => {
        const wi = Math.max(0, st[ii].w - RAIL);
        return new Vector3(
          st[ii].x,
          st[ii].top - DECK_DROP,
          -wi + (2 * wi * kk) / 4,
        );
      };
      trim.quad(
        at(i, k),
        at(i + 1, k),
        at(i + 1, k + 1),
        at(i, k + 1),
        deck[k % 2],
        up,
      );
    }
  }

  // Đuôi vát phẳng: quạt tam giác từ tâm mặt cắt đầu tiên, cùng vách trong phía đuôi.
  const s0 = st[0];
  const ring = [
    ...ROWS.map((_, j) => point(0, j, 1)),
    ...ROWS.map((_, j) => point(0, ROWS.length - 1 - j, -1)),
  ];
  const centre = new Vector3(s0.x, (s0.top + s0.bot) / 2, 0);
  const back = new Vector3(-1, 0, 0);
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k];
    const b = ring[(k + 1) % ring.length];
    if (a.distanceToSquared(b) > 1e-10) outer.tri(centre, a, b, transom, back);
  }
  trim.quad(
    inner(0, 1, s0.top),
    inner(0, -1, s0.top),
    inner(0, -1, s0.top - DECK_DROP),
    inner(0, 1, s0.top - DECK_DROP),
    bulwark,
    new Vector3(1, 0, 0),
  );

  const shell = outer.build();
  const t = trim.build();
  const hull = new BufferGeometry();
  for (const name of ["position", "color"] as const) {
    const a = shell.getAttribute(name).array as Float32Array;
    const b = t.getAttribute(name).array as Float32Array;
    const all = new Float32Array(a.length + b.length);
    all.set(a);
    all.set(b, a.length);
    hull.setAttribute(name, new BufferAttribute(all, 3));
  }
  hull.computeVertexNormals();
  t.dispose();
  return { hull, shell };
}

/**
 * Buồm vuông (toạ độ trong nhóm buồm, gốc ở chân cột buồm): hình thang hẹp dần lên trên, phồng gió
 * về phía +z (phía camera, vì cả nhóm quay mặt về camera), mép trên và dưới căng trên hai xà.
 */
export function squareSail() {
  const g = new PlaneGeometry(1, 1, 6, 6);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5;
    const v = pos.getY(i) + 0.5;
    const half = SAIL.halfBottom + (SAIL.halfTop - SAIL.halfBottom) * v;
    const belly =
      0.04 *
      Math.pow(Math.sin(Math.PI * u), 0.8) *
      Math.pow(Math.sin(Math.PI * v), 0.8);
    pos.setXYZ(
      i,
      (2 * u - 1) * half,
      SAIL.bottom + v * (SAIL.top - SAIL.bottom),
      0.018 + belly,
    );
  }
  g.computeVertexNormals();
  return g;
}

/** Buồm tam giác phía mũi (cố định theo thân): đỉnh cột buồm → đầu sào mũi → góc sau, phồng nhẹ. */
export function jibSail() {
  const [hx, hy] = JIB.head;
  const [tx, ty] = JIB.tack;
  const [cx, cy] = JIB.clew;
  const g = new BufferGeometry();
  g.setAttribute(
    "position",
    new BufferAttribute(
      new Float32Array([
        hx,
        hy,
        0,
        tx,
        ty,
        0,
        cx,
        cy,
        0,
        (hx + tx + cx) / 3,
        (hy + ty + cy) / 3,
        0.022,
      ]),
      3,
    ),
  );
  g.setIndex([0, 1, 3, 1, 2, 3, 2, 0, 3]);
  g.computeVertexNormals();
  return g;
}

/** Cờ đuôi én trên đỉnh cột (bay về phía đuôi thuyền). */
export function pennant() {
  const g = new BufferGeometry();
  g.setAttribute(
    "position",
    new BufferAttribute(
      new Float32Array([
        0, 0, 0, -0.17, -0.01, 0, -0.12, -0.027, 0, 0, 0, 0, -0.12, -0.027, 0,
        0, -0.055, 0, 0, -0.055, 0, -0.12, -0.027, 0, -0.17, -0.045, 0,
      ]),
      3,
    ),
  );
  g.computeVertexNormals();
  return g;
}

/** Mái cabin hình lăng trụ tam giác, sống mái dọc theo thân thuyền; đáy mái ở y = 0. */
export function cabinRoof() {
  const g = new ExtrudeGeometry(
    new Shape([
      new Vector2(-0.068, 0),
      new Vector2(0.068, 0),
      new Vector2(0, 0.034),
    ]),
    { depth: 0.13, bevelEnabled: false },
  );
  g.translate(0, 0, -0.065);
  g.rotateY(Math.PI / 2);
  return g;
}
