import { BufferAttribute, BufferGeometry, Color } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CatanHex } from "../../../../../lib/games/catan/types";
import {
  fbm,
  pointAt,
  type TerrainField,
} from "../../../../../lib/games/catan/3d/terrain";
import { TILE_TOP } from "../../../../../lib/games/catan/3d/toWorld";

/*
 * Khối núi dựng dọc một sống núi (dùng chung cho Núi và Đất đỏ): mặt trên có sống, đỉnh, gờ và rãnh;
 * mép trống cắt thành vách dựng đứng xuống mặt đất. Kiểu dáng (màu, tuyết, phân tầng) theo MassifStyle.
 */

export const lin = (hex: string) => new Color(hex).toArray() as number[];

/**
 * Kiểu khối núi: màu vách (5 màu: chân sẫm, thân, giữa, vân ấm, vai sáng), màu mặt trên (thấp, cao,
 * vệt loang) và độ cao đạt màu "cao", tuyết (nếu có), bậc tầng (nếu có), vai vách, độ lởm chởm.
 */
export type MassifStyle = {
  wall: number[][];
  top: [number[], number[], number[]];
  hiAt: number;
  snow?: number[];
  terrace?: number;
  shoulder: number;
  shoulderK: number;
  rough: number;
  /** Độ mạnh gờ / rãnh chạy xuống sườn. */
  spur: number;
};
export const lerp3 = (a: number[], b: number[], k: number) =>
  a.map((v, i) => v + (b[i] - v) * k);
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Một dãy núi: sống núi (cục bộ), các đỉnh (độ cao trên mặt ô), yên ngựa, nửa bề rộng chân. */
export type Ridge = {
  pts: [number, number][];
  summits: { t: number; h: number }[];
  saddle: number;
  w: number;
  seed: number;
};

/** Khung dọc sống núi tại t: điểm, tiếp tuyến, pháp tuyến ngang (cục bộ). */
export function frame(pts: [number, number][], t: number) {
  const [x, z] = pointAt(pts, t);
  const [ax, az] = pointAt(pts, Math.max(0, t - 0.01));
  const [bx, bz] = pointAt(pts, Math.min(1, t + 0.01));
  const l = Math.hypot(bx - ax, bz - az) || 1;
  const tx = (bx - ax) / l;
  const tz = (bz - az) / l;
  return { x, z, tx, tz, nx: -tz, nz: tx };
}

/** Độ cao sống núi tại t: các đỉnh nhô lên khỏi yên ngựa, hai đầu dãy thấp dần. */
export function crest(r: Ridge, t: number) {
  let c = r.saddle;
  const top = Math.max(...r.summits.map((s) => s.h));
  // Đỉnh càng cao chân càng rộng (sườn đổ dài), không thành cái sừng nhọn.
  for (const sm of r.summits) {
    const sigma = 0.07 + 0.07 * (sm.h / top);
    c = Math.max(
      c,
      r.saddle + (sm.h - r.saddle) * Math.exp(-(((t - sm.t) / sigma) ** 2)),
    );
  }
  return c * (0.55 + 0.45 * smooth(0, 0.16, t) * smooth(1, 0.84, t));
}

/** Nửa bề rộng khối núi tại t: rộng ở chân đỉnh, thu hẹp ở hai đầu, mép lượn theo nhiễu. */
export function halfWidth(r: Ridge, t: number, top: number) {
  const ends = 0.42 + 0.58 * Math.sin(Math.PI * t) ** 0.55;
  const wob =
    1 +
    0.12 * Math.sin(t * 19 + r.seed) +
    0.07 * Math.sin(t * 43 + r.seed * 2.3);
  return r.w * ends * wob * (0.78 + 0.3 * (crest(r, t) / top));
}

/**
 * Khối núi liền của một dãy: mặt trên là lưới dọc sống núi (t) × ngang (s ∈ [-1, 1]), sống nhọn ở giữa
 * với các đỉnh, sườn có gờ và rãnh chạy xuống; tới mép khối thì cắt thẳng thành vách đá dựng đứng xuống
 * tận mặt đất (mép nào trống cũng là vách). Vách có vân đá theo tầng, mặt vát lởm chởm (flat), mặt trên
 * đổ bóng mượt, tuyết phủ phần cao và chỗ thoải.
 */
export function massif(
  field: TerrainField,
  hex: CatanHex,
  r: Ridge,
  N: number,
  M: number,
  style: MassifStyle,
): BufferGeometry {
  const top = Math.max(...r.summits.map((s) => s.h), r.saddle);
  const ground = (x: number, z: number) => field.y(hex, hex.x + x, hex.y + z);
  // Lưới mặt trên.
  const grid: number[][] = [];
  const gully: number[] = [];
  const edgeOut: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const fr = frame(r.pts, t);
    const c = crest(r, t);
    const hw = halfWidth(r, t, top);
    // Vai núi (đỉnh vách) cao dần theo sống núi.
    const shoulder =
      style.shoulder +
      style.shoulderK * (c / top) +
      0.035 * Math.sin(t * 23 + r.seed);
    for (let j = 0; j <= M; j++) {
      const s = (j / M) * 2 - 1;
      const x = fr.x + fr.nx * s * hw;
      const z = fr.z + fr.nz * s * hw;
      const a = Math.abs(s);
      // Gờ / rãnh chạy từ sống xuống mép, mạnh ở giữa sườn.
      const wave =
        Math.sin(t * 34 + s * 1.5 + r.seed) +
        0.5 * Math.sin(t * 71 - s * 2 + r.seed * 1.7);
      const spur = wave * a * (1 - a) * 0.5;
      // Đá lởm chởm: nhiễu dạng ridged (sống sắc) cộng nhiễu nhỏ.
      const ridged = 1 - Math.abs(fbm(r.seed + 17, x * 9, z * 9, 3));
      const rough =
        (ridged - 0.6) * 0.09 + fbm(r.seed + 29, x * 16, z * 16, 2) * 0.025;
      let h = shoulder + (c - shoulder) * (1 - a) ** 1.15;
      h +=
        (c - shoulder) * spur * style.spur +
        rough * style.rough * (1 - a * 0.5);
      if (style.terrace) {
        // Phân tầng: mỗi bậc là một mặt gần phẳng, nối bằng vách ngắn dốc đứng.
        const q = h / style.terrace;
        const fl = Math.floor(q);
        h = style.terrace * (fl + smooth(0.72, 1, q - fl));
      }
      gully.push(spur);
      const y = Math.max(ground(x, z) + 0.1, TILE_TOP + h);
      grid.push([hex.x + x, y, hex.y + z]);
      edgeOut.push([fr.nx * Math.sign(s || 1), fr.nz * Math.sign(s || 1)]);
    }
  }
  const at = (i: number, j: number) => grid[i * (M + 1) + j];
  const idx: number[] = [];
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      const a = i * (M + 1) + j;
      const b = a + M + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const topGeo = new BufferGeometry();
  topGeo.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(grid.flat()), 3),
  );
  // Bảo đảm pháp tuyến mặt trên hướng lên.
  const [p0, p1, p2] = [grid[idx[0]], grid[idx[1]], grid[idx[2]]];
  const ny =
    (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
  if (ny < 0)
    for (let k = 0; k < idx.length; k += 3)
      [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
  topGeo.setIndex(idx);
  topGeo.computeVertexNormals();
  const nrm = topGeo.getAttribute("normal");
  const col: number[] = [];
  grid.forEach((p, v) => {
    const hRel = p[1] - TILE_TOP;
    const up = nrm.getY(v);
    let c = lerp3(style.top[0], style.top[1], smooth(0.1, style.hiAt, hRel));
    c = lerp3(
      c,
      style.top[2],
      smooth(0.4, 0.9, fbm(r.seed + 5, p[0] * 5, p[2] * 5, 2) * 0.5 + 0.5) *
        0.35,
    );
    if (style.terrace) {
      // Mặt bậc sáng tối xen kẽ theo tầng, vách bậc sẫm như vách đá.
      const level = Math.floor(hRel / style.terrace + 0.15);
      c = c.map((x) => x * (level % 2 ? 0.9 : 1.06));
      c = lerp3(c, style.wall[1], (1 - smooth(0.55, 0.85, up)) * 0.75);
    }
    // Rãnh sẫm, gờ sáng.
    c = c.map(
      (x) =>
        x *
        (0.74 + 0.22 * smooth(0.3, 0.9, up)) *
        (1 + Math.max(-0.25, Math.min(0.15, gully[v] * 0.9))),
    );
    if (!style.snow) {
      col.push(...c);
      return;
    }
    const line = 0.64 + fbm(r.seed + 9, p[0] * 6, p[2] * 6, 2) * 0.08;
    const snow = Math.max(
      smooth(line, line + 0.1, hRel) * smooth(0.15, 0.45, up),
      smooth(line + 0.18, line + 0.3, hRel) * 0.92,
      smooth(0.5, 0.62, hRel) * smooth(0.82, 0.95, up) * 0.85,
    );
    col.push(...lerp3(c, style.snow, snow));
  });
  topGeo.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  const topFlat = topGeo.toNonIndexed();
  topGeo.dispose();

  // Vách: chạy vòng quanh mép lưới, mỗi đoạn mép dựng một dải tứ giác xuống dưới đất.
  const ring: { p: number[]; o: [number, number] }[] = [];
  const add = (i: number, j: number, o?: [number, number]) =>
    ring.push({ p: at(i, j), o: o ?? edgeOut[i * (M + 1) + j] });
  const f0 = frame(r.pts, 0);
  const f1 = frame(r.pts, 1);
  for (let i = 0; i <= N; i++) add(i, 0);
  for (let j = 1; j <= M; j++) add(N, j, [f1.tx, f1.tz]);
  for (let i = N - 1; i >= 0; i--) add(i, M);
  for (let j = M - 1; j >= 0; j--) add(0, j, [-f0.tx, -f0.tz]);
  const ROWS = 4;
  const pos: number[] = [];
  const wcol: number[] = [];
  const wall = (p: number[], k: number, o: [number, number], seed: number) => {
    const bottom = field.y(hex, p[0], p[2]) - 0.06;
    const y = p[1] + (bottom - p[1]) * (k / ROWS);
    // Vách lởm chởm: mỗi tầng lồi lõm một chút, chân vách loe ra thành sườn đá vụn.
    const j =
      k === 0
        ? 0
        : Math.sin(seed * 12.9898 + k * 78.233) * 0.012 +
          (k === ROWS ? 0.03 : 0);
    return [p[0] + o[0] * j, y, p[2] + o[1] * j];
  };
  const tri = (
    a: number[],
    b: number[],
    c: number[],
    want: [number, number],
    cols: number[][],
  ) => {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const nz = ux * vy - uy * vx;
    const order = nx * want[0] + nz * want[1] < 0 ? [0, 2, 1] : [0, 1, 2];
    const vs = [a, b, c];
    for (const o of order) {
      pos.push(...vs[o]);
      wcol.push(...cols[o]);
    }
  };
  const strata = (y: number, seed: number) => {
    const W = style.wall;
    const freq = style.terrace ? (Math.PI * 2) / style.terrace : 48;
    const band = Math.sin(
      (y - TILE_TOP) * freq + Math.sin(seed) * (style.terrace ? 0.3 : 1.5),
    );
    const base = lerp3(W[0], W[2], smooth(-0.05, 0.6, y - TILE_TOP));
    return lerp3(base, band > 0.55 ? W[3] : W[1], style.terrace ? 0.5 : 0.3);
  };
  for (let e = 0; e < ring.length - 1; e++) {
    const A = ring[e];
    const B = ring[e + 1];
    const o: [number, number] = [(A.o[0] + B.o[0]) / 2, (A.o[1] + B.o[1]) / 2];
    for (let k = 0; k < ROWS; k++) {
      const a0 = wall(A.p, k, A.o, e);
      const b0 = wall(B.p, k, B.o, e + 1);
      const a1 = wall(A.p, k + 1, A.o, e);
      const b1 = wall(B.p, k + 1, B.o, e + 1);
      const shade = 0.9 + 0.2 * (((e * 0.618 + k * 0.37) % 1) - 0.5);
      const cs = [a0, b0, a1, b1].map((p) =>
        strata(p[1], e + k).map((x) => x * shade),
      );
      tri(a0, a1, b0, o, [cs[0], cs[2], cs[1]]);
      tri(b0, a1, b1, o, [cs[1], cs[2], cs[3]]);
    }
  }
  const wallGeo = new BufferGeometry();
  wallGeo.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(pos), 3),
  );
  wallGeo.setAttribute("color", new BufferAttribute(new Float32Array(wcol), 3));
  wallGeo.computeVertexNormals();
  const merged =
    mergeGeometries([topFlat, wallGeo], false) ?? new BufferGeometry();
  topFlat.dispose();
  wallGeo.dispose();
  return merged;
}
