import type { CatanHex, Terrain } from "../types";
import { between, hashString, mulberry32 } from "./rng";
import { TILE_TOP, sideNormal } from "./toWorld";

/**
 * Địa hình nổi khối của từng ô: hàm độ cao h(dx, dz) theo toạ độ cục bộ (tâm ô = 0), cố định theo
 * seed của ván + id ô nên mọi máy thấy cùng một mặt đất. Mép ô và vùng tâm (thẻ số, Kẻ cướp) bị ép
 * về 0 để các ô nối liền nhau, đường / nhà / thẻ số vẫn nằm đúng độ cao TILE_TOP.
 */

/** Từ khoảng cách này (tính tới cạnh, bán kính trong) địa hình bắt đầu hạ về 0. */
export const EDGE_FLAT_START = 0.54;
/** Tới đây (sát mép mặt ô, bán kính trong ≈ 0.81) độ cao đã bằng 0. */
export const EDGE_FLAT_END = 0.78;
/** Vùng tâm phẳng cho chân thẻ số và Kẻ cướp. */
export const CENTER_FLAT = 0.13;
const CENTER_FLAT_END = 0.27;
/** Hố mỏ không được sâu quá mặt nền cát bên dưới. */
export const MAX_DEPTH = 0.085;

export type Bump = { x: number; z: number; r: number; h: number };

export type HexFeatures = {
  terrain: Terrain;
  noiseSeed: number;
  /** Đỉnh núi (MOUNTAINS): vị trí chân núi, bán kính chân, độ cao mô hình đỉnh. */
  peaks: Bump[];
  /** Gò đất nhô lên (đồi cỏ, đồi đất đỏ, chân núi). */
  mounds: Bump[];
  /** Mỏ lộ thiên bậc thang (HILLS). */
  pit: Bump | null;
  /** Hướng gió cát / luống lúa (radian). */
  dir: number;
  /** Độ cao tối đa dự kiến, để tô màu theo độ cao. */
  amp: number;
  /** Lòng sông (toạ độ cục bộ), mỗi nhánh đi từ thượng nguồn xuống hạ nguồn. */
  river: [number, number][][];
  /** Hồ nhỏ / mạch nước nơi sông bắt nguồn hoặc kết thúc. */
  ponds: Bump[];
  /** Lối mòn (cục bộ) từ mép ô vào gần tâm. */
  trail: [number, number][];
  /** Dãy núi (MOUNTAINS): sống núi chạy theo đường gấp khúc, các đỉnh đặt dọc theo chiều dài. */
  ranges: MountainRange[];
  /** Hình khối vùng mỏ đất đỏ (HILLS): mesa, hố khai thác, khe xói, hốc cửa hầm. */
  hills: HillsShape | null;
};

/** Khối cao nguyên đỉnh bằng: elip méo (bán trục rx, rz, xoay rot), cao h, có / không có thềm chân. */
export type HillsMesa = {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot: number;
  h: number;
  apron: number;
  seed: number;
};
export type HillsShape = {
  mesas: HillsMesa[];
  /** Hố khai thác lõm: tâm, bán kính, độ sâu, góc bắt đầu đường dốc xoắn (phía cửa hầm). */
  pit: { x: number; z: number; r: number; depth: number; a0: number };
  /** Khe xói chạy từ chân mesa ra ngoài. */
  gullies: { pts: [number, number][]; depth: number }[];
  /** Cửa hầm: điểm trên chân vách mesa (mặt quay về +z, phía camera mặc định). */
  niche: { x: number; z: number };
};

/** Thông số địa hình đất đỏ (đơn vị = cạnh ô). */
export const HILLS_STEP = 0.09;
export const HILLS_PIT_DEPTH = 0.18;
const HILLS_EDGE = [0.66, 0.79] as const;
const HILLS_CENTER = [0.25, 0.31] as const;

export type MountainRange = {
  pts: [number, number][];
  /** Đỉnh: vị trí t ∈ [0, 1] dọc sống núi, độ cao. */
  summits: { t: number; h: number }[];
  /** Độ cao yên ngựa giữa các đỉnh. */
  saddle: number;
  /** Nửa bề rộng chân dãy. */
  w: number;
};

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Khoảng cách "lục giác" tới tâm: hình chiếu lớn nhất lên pháp tuyến các cạnh (= bán kính trong). */
export function hexInner(dx: number, dz: number): number {
  let m = -Infinity;
  for (let i = 0; i < 6; i++) {
    const a = (60 * i * Math.PI) / 180;
    m = Math.max(m, dx * Math.cos(a) + dz * Math.sin(a));
  }
  return m;
}

function lattice(seed: number, ix: number, iz: number): number {
  let h = (seed ^ Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967296) * 2 - 1;
}

/** Nhiễu giá trị 2D có seed, khoảng [-1, 1]. */
export function valueNoise(seed: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = lattice(seed, ix, iz);
  const b = lattice(seed, ix + 1, iz);
  const c = lattice(seed, ix, iz + 1);
  const d = lattice(seed, ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(seed: number, x: number, z: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(seed + o * 1013, x * f, z * f) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

const bump = (b: Bump, dx: number, dz: number) => {
  const d2 = ((dx - b.x) ** 2 + (dz - b.z) ** 2) / (b.r * b.r);
  return b.h * Math.exp(-d2 * 2.2);
};

const polar = (rng: () => number, r0: number, r1: number, a: number) => {
  const r = between(rng, r0, r1);
  return { x: Math.cos(a) * r, z: Math.sin(a) * r };
};

/** Đặc điểm địa hình của ô (đỉnh núi, gò, hố mỏ, hướng gió…), cố định theo seed + id. */
export function hexFeatures(
  seed: number,
  hex: Pick<CatanHex, "id" | "terrain">,
): HexFeatures {
  const rng = mulberry32((seed ^ hashString(`terrain:${hex.id}`)) >>> 0);
  const f: HexFeatures = {
    terrain: hex.terrain,
    noiseSeed: (rng() * 4294967296) >>> 0,
    peaks: [],
    mounds: [],
    pit: null,
    dir: rng() * Math.PI * 2,
    amp: 0.06,
    river: [],
    ponds: [],
    trail: [],
    ranges: [],
    hills: null,
  };
  const start = rng() * Math.PI * 2;
  switch (hex.terrain) {
    case "MOUNTAINS": {
      // Dãy chính: cung cong quanh tâm (chừa thung lũng giữa cho thẻ số), 3–4 đỉnh nối bằng yên ngựa.
      const span = between(rng, 3.4, 4.2);
      const main: [number, number][] = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const a = start + t * span;
        const r = 0.47 + 0.05 * Math.sin(t * 7 + start);
        main.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      const n = rng() < 0.5 ? 3 : 4;
      const summits = Array.from({ length: n }, (_, i) => ({
        t: (i + 0.5) / n + between(rng, -0.07, 0.07),
        h: between(rng, 0.3, 0.38),
      }));
      summits[Math.floor(rng() * n)].h = between(rng, 0.44, 0.5);
      f.ranges.push({
        pts: main,
        summits,
        saddle: between(rng, 0.18, 0.24),
        w: 0.27,
      });
      // Dãy phụ thấp hơn ở khoảng trống còn lại của cung.
      const gapMid = start + span + (Math.PI * 2 - span) / 2;
      const side: [number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const a = gapMid + (t - 0.5) * 1.3;
        const r = 0.52 + 0.04 * Math.sin(t * 5);
        side.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      f.ranges.push({
        pts: side,
        summits: [{ t: between(rng, 0.35, 0.65), h: between(rng, 0.26, 0.32) }],
        saddle: 0.14,
        w: 0.2,
      });
      // "Đỉnh" (để đặt mỏm đá, mây, cửa mỏ): vị trí các đỉnh trên sống núi, cao nhất trước.
      for (const rg of f.ranges)
        for (const sm of rg.summits) {
          const [x, z] = pointAt(rg.pts, sm.t);
          f.peaks.push({ x, z, r: rg.w * 0.8, h: sm.h });
        }
      f.peaks.sort((a, b) => b.h - a.h);
      f.amp = 0.22;
      break;
    }
    case "PASTURE": {
      const n = rng() < 0.5 ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const a = start + (i / n) * Math.PI * 2 + between(rng, -0.4, 0.4);
        f.mounds.push({
          ...polar(rng, 0.36, 0.52, a),
          r: between(rng, 0.24, 0.32),
          h: between(rng, 0.13, 0.2),
        });
      }
      f.amp = 0.19;
      break;
    }
    case "HILLS": {
      f.hills = hillsShape(rng);
      f.amp = 0.6;
      break;
    }
    case "FIELDS":
      f.amp = 0.05;
      break;
    case "DESERT":
      f.amp = 0.09;
      break;
    case "FOREST":
      f.amp = 0.11;
      break;
  }
  // Lối mòn: từ giữa một cạnh vào gần tâm (núi: tới cửa mỏ ở chân đỉnh đầu tiên).
  const side = Math.floor(rng() * 6);
  const [nx, nz] = sideNormal(side);
  const from: [number, number] = [nx * 0.8, nz * 0.8];
  let to: [number, number];
  if (f.peaks.length) {
    const pk = f.peaks[0];
    const l = Math.hypot(pk.x, pk.z) || 1;
    to = [pk.x - (pk.x / l) * pk.r * 1.05, pk.z - (pk.z / l) * pk.r * 1.05];
  } else {
    const a =
      Math.atan2(nz, nx) + (rng() < 0.5 ? -1 : 1) * between(rng, 0.7, 1.2);
    to = [Math.cos(a) * 0.26, Math.sin(a) * 0.26];
  }
  const bend = between(rng, -0.18, 0.18);
  const mid: [number, number] = [
    (from[0] + to[0]) / 2 - nz * bend,
    (from[1] + to[1]) / 2 + nx * bend,
  ];
  f.trail = bezier(from, mid, to, 12);
  return f;
}

/** Bề rộng lối mòn. */
export const TRAIL_W = 0.06;

/** Độ cao thô (chưa ép phẳng mép / tâm). */
function rawHeight(f: HexFeatures, dx: number, dz: number): number {
  const s = f.noiseSeed;
  switch (f.terrain) {
    case "FOREST":
      return 0.055 + 0.065 * fbm(s, dx * 3.2, dz * 3.2);
    case "PASTURE": {
      let h = 0.012 * fbm(s, dx * 4, dz * 4);
      for (const m of f.mounds) h += bump(m, dx, dz);
      return h;
    }
    case "FIELDS": {
      // Thoải nghiêng một chiều, gợn rất nhẹ.
      const u = dx * Math.cos(f.dir) + dz * Math.sin(f.dir);
      return 0.022 + 0.018 * u + 0.01 * fbm(s, dx * 3, dz * 3);
    }
    case "HILLS":
      return f.hills ? hillsHeight(f.noiseSeed, f.hills, dx, dz) : 0;
    case "MOUNTAINS": {
      const ridge = 1 - Math.abs(fbm(s, dx * 3.4, dz * 3.4, 4));
      let h = 0.03 + 0.07 * ridge * ridge;
      // Khối núi thật dựng trong MountainsTile; địa hình chỉ giữ sườn đá vụn thoải quanh chân vách.
      for (const rg of f.ranges)
        h = Math.max(h, rangeHeight(rg, s, dx, dz) * 0.4);
      return h;
    }
    case "DESERT": {
      const u = dx * Math.cos(f.dir) + dz * Math.sin(f.dir);
      const w = -dx * Math.sin(f.dir) + dz * Math.cos(f.dir);
      const crest =
        0.5 + 0.5 * Math.sin(u * 10 + fbm(s, w * 2.5, u * 1.5) * 2.2);
      return 0.015 + 0.07 * crest ** 2.4 + 0.01 * fbm(s, dx * 5, dz * 5);
    }
  }
}

/** Khoảng cách từ (x, z) tới đường gấp khúc. */
export function polylineDistance(
  pts: readonly [number, number][],
  x: number,
  z: number,
): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const vx = bx - ax;
    const vz = bz - az;
    const len2 = vx * vx + vz * vz || 1e-9;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / len2, 0, 1);
    best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
  }
  return best;
}

/** Bề rộng nửa lòng sông và độ sâu đáy sông (dưới TILE_TOP). */
export const RIVER_HALF = 0.045;
export const RIVER_BED = -0.04;

/** Khoảng cách tới sông / hồ gần nhất của ô (Infinity nếu ô không có sông). */
export function riverDistance(f: HexFeatures, dx: number, dz: number): number {
  let d = Infinity;
  for (const line of f.river) d = Math.min(d, polylineDistance(line, dx, dz));
  for (const p of f.ponds)
    d = Math.min(
      d,
      Math.max(0, Math.hypot(dx - p.x, dz - p.z) - p.r + RIVER_HALF),
    );
  return d;
}

/** Điểm nằm ở vị trí t ∈ [0, 1] theo chiều dài đường gấp khúc. */
export function pointAt(
  pts: readonly [number, number][],
  t: number,
): [number, number] {
  const lens = pts
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let d = t * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const k = lens[i] ? Math.min(1, d / lens[i]) : 0;
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k,
      ];
    }
    d -= lens[i];
  }
  return pts[0];
}

/** Điểm gần nhất trên đường gấp khúc: khoảng cách và vị trí t ∈ [0, 1] theo chiều dài. */
export function polylineNearest(
  pts: readonly [number, number][],
  x: number,
  z: number,
) {
  let best = Infinity;
  let bestAt = 0;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const vx = bx - ax;
    const vz = bz - az;
    const len = Math.hypot(vx, vz) || 1e-9;
    const k = clamp(((x - ax) * vx + (z - az) * vz) / (len * len), 0, 1);
    const d = Math.hypot(x - ax - vx * k, z - az - vz * k);
    if (d < best) {
      best = d;
      bestAt = acc + k * len;
    }
    acc += len;
  }
  return { d: best, t: bestAt / (acc || 1) };
}

/** Độ cao của một dãy núi: sống núi cao nhất ở các đỉnh, thấp ở yên ngựa, sườn lởm chởm. */
function rangeHeight(
  rg: MountainRange,
  seed: number,
  dx: number,
  dz: number,
): number {
  const { d, t } = polylineNearest(rg.pts, dx, dz);
  let crest = rg.saddle;
  for (const sm of rg.summits)
    crest = Math.max(crest, sm.h * Math.exp(-(((t - sm.t) / 0.13) ** 2)));
  // Hai đầu dãy thấp dần.
  crest *= smoothstep(0, 0.14, t) * smoothstep(1, 0.86, t) * 0.7 + 0.3;
  const w = rg.w * (0.75 + 0.35 * crest);
  if (d >= w) return 0;
  const k = 1 - d / w;
  // Sườn lồi gần chân, nhọn ở sống; nhiễu dạng ridged tạo rãnh dốc và vách đá.
  const rough = 1 - Math.abs(fbm(seed + 911, dx * 7.5, dz * 7.5, 3));
  return crest * k ** 1.35 * (0.82 + 0.3 * rough);
}

/** Độ cao mặt đất so với TILE_TOP tại (dx, dz) cục bộ của ô; 0 ở mép và ở tâm. */
export function terrainHeight(f: HexFeatures, dx: number, dz: number): number {
  if (f.hills) {
    // Đất đỏ: viền ép mềm trong dải [0.82R, R], tâm (r < 0.26R) là bậc phẳng cho thẻ số.
    const edge = 1 - smoothstep(HILLS_EDGE[0], HILLS_EDGE[1], hexInner(dx, dz));
    const center = smoothstep(
      HILLS_CENTER[0],
      HILLS_CENTER[1],
      Math.hypot(dx, dz),
    );
    return Math.max(
      -HILLS_PIT_DEPTH - 0.01,
      rawHeight(f, dx, dz) * edge * center,
    );
  }
  const edge = 1 - smoothstep(EDGE_FLAT_START, EDGE_FLAT_END, hexInner(dx, dz));
  const center = smoothstep(CENTER_FLAT, CENTER_FLAT_END, Math.hypot(dx, dz));
  let h = rawHeight(f, dx, dz) * edge * center;
  if (f.river.length || f.ponds.length) {
    // Khoét lòng sông sau khi ép phẳng mép để dòng nước chạy tới tận mép ô (chỗ có cầu).
    const k =
      1 -
      smoothstep(RIVER_HALF * 0.7, RIVER_HALF * 2.2, riverDistance(f, dx, dz));
    h = h * (1 - k) + RIVER_BED * k;
  }
  return Math.max(-MAX_DEPTH, h);
}

/* ---------------- Vùng mỏ đất đỏ (HILLS) ---------------- */

/**
 * Bố cục ô đất đỏ (camera mặc định nhìn từ +z): hố khai thác ở nửa trước (+z) để thấy rõ, mesa cao
 * nhất ở rìa sau (−z) để không che thẻ số, mesa có cửa hầm ở một bên, mặt +z quay ra camera; mesa
 * thứ ba (nếu có) ở bên còn lại. Hai đến ba khe xói chạy từ chân mesa ra ngoài.
 */
function hillsShape(rng: () => number): HillsShape {
  const pa = Math.PI / 2 + between(rng, -0.35, 0.35);
  const pr = between(rng, 0.48, 0.52);
  const side = rng() < 0.5 ? Math.PI : 0;
  const mesa = (
    a: number,
    r: number,
    size: number,
    h: number,
    apron: number,
  ): HillsMesa => ({
    x: Math.cos(a) * r,
    z: Math.sin(a) * r,
    rx: size * between(rng, 0.9, 1.15),
    rz: size * between(rng, 0.85, 1.1),
    rot: rng() * Math.PI,
    h,
    apron,
    seed: (rng() * 1e6) | 0,
  });
  const mesas = [
    // Cao nhất, rìa sau.
    mesa(
      -Math.PI / 2 + between(rng, -0.3, 0.3),
      between(rng, 0.46, 0.5),
      between(rng, 0.19, 0.22),
      between(rng, 0.5, 0.6),
      0.32,
    ),
    // Mesa có cửa hầm (không có thềm chân ở mặt trước để cửa hầm nằm sát vách).
    mesa(
      side + between(rng, -0.15, 0.15),
      between(rng, 0.45, 0.49),
      between(rng, 0.17, 0.2),
      between(rng, 0.36, 0.46),
      0,
    ),
  ];
  if (rng() < 0.65)
    mesas.push(
      mesa(
        Math.PI - side + between(rng, -0.25, 0.1) * (side ? 1 : -1),
        between(rng, 0.5, 0.54),
        between(rng, 0.13, 0.16),
        between(rng, 0.3, 0.38),
        0.32,
      ),
    );
  // Cửa hầm: đi từ tâm mesa theo +z tới mép vách.
  const mm = mesas[1];
  let nz = mm.z;
  while (nz < mm.z + 0.5 && mesaEdge(mm, mm.x, nz) < 1) nz += 0.004;
  const niche = { x: mm.x, z: nz };
  const pit = {
    x: Math.cos(pa) * pr,
    z: Math.sin(pa) * pr,
    r: 0.19,
    depth: HILLS_PIT_DEPTH,
    a0: 0,
  };
  pit.a0 = Math.atan2(niche.z - pit.z, niche.x - pit.x);
  // Khe xói: từ chân mesa ra phía ngoài, lượn theo nhiễu.
  const gullies: HillsShape["gullies"] = [];
  const nG = 2 + (rng() < 0.5 ? 1 : 0);
  for (let g = 0; g < nG; g++) {
    const m = mesas[g % mesas.length];
    const out = Math.atan2(m.z, m.x) + between(rng, -0.9, 0.9);
    let x = m.x + Math.cos(out) * Math.max(m.rx, m.rz) * 1.05;
    let z = m.z + Math.sin(out) * Math.max(m.rx, m.rz) * 1.05;
    const pts: [number, number][] = [[x, z]];
    let a = out;
    for (let k = 0; k < 6; k++) {
      a += between(rng, -0.5, 0.5);
      x += Math.cos(a) * 0.045;
      z += Math.sin(a) * 0.045;
      pts.push([x, z]);
    }
    gullies.push({ pts, depth: between(rng, 0.03, 0.05) });
  }
  return { mesas, pit, gullies, niche };
}

/** Khoảng cách chuẩn hoá tới tâm mesa (1 = mép vách), mép méo theo nhiễu cho vách lởm chởm. */
export function mesaEdge(m: HillsMesa, dx: number, dz: number): number {
  const c = Math.cos(m.rot);
  const s = Math.sin(m.rot);
  const qx = (dx - m.x) * c + (dz - m.z) * s;
  const qz = -(dx - m.x) * s + (dz - m.z) * c;
  const e = Math.hypot(qx / m.rx, qz / m.rz);
  const a = Math.atan2(qz, qx);
  const warp =
    1 +
    fbm(m.seed, Math.cos(a) * 1.7 + 5, Math.sin(a) * 1.7 + 5, 3) * 0.16 +
    (fbm(m.seed + 7, dx * 32, dz * 32, 2) * 0.008) / ((m.rx + m.rz) / 2);
  return e / warp;
}

const terrace = (h: number) => {
  if (h <= 0) return h;
  const t = h / HILLS_STEP;
  const fl = Math.floor(t);
  const ter = (fl + smoothstep(0.75, 1, t - fl)) * HILLS_STEP;
  return h + (ter - h) * 0.85;
};

/** Độ cao hố khai thác: 3 bậc vòng, đáy phẳng, đường dốc xoắn từ mép (góc a0) xuống đáy. */
function pitHeight(p: HillsShape["pit"], dx: number, dz: number): number {
  const dist = Math.hypot(dx - p.x, dz - p.z);
  const d = dist / p.r;
  const t = Math.min(3, Math.max(0, (1 - d) / 0.8) * 3);
  const fl = Math.floor(t);
  const level = Math.min(3, fl + smoothstep(0.7, 1, t - fl));
  let h = (-p.depth * level) / 3;
  // Đường dốc: bán kính giảm dần theo góc quay, độ sâu tăng đều → nối liền các bậc.
  const th = Math.atan2(dz - p.z, dx - p.x);
  const phi = (((th - p.a0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const k = phi / (Math.PI * 2);
  const rr = p.r * (0.93 - 0.68 * k);
  const w = 1 - smoothstep(0.022, 0.045, Math.abs(dist - rr));
  h += (-p.depth * k - h) * w * 0.85;
  return h;
}

/** Bán kính đường dốc xoắn trong hố tại góc quay phi (0 … 2π) tính từ a0. */
export function pitRamp(p: HillsShape["pit"], phi: number): [number, number] {
  const k = phi / (Math.PI * 2);
  const rr = p.r * (0.93 - 0.68 * k);
  const a = p.a0 + phi;
  return [p.x + Math.cos(a) * rr, p.z + Math.sin(a) * rr];
}

/**
 * Hàm độ cao đất đỏ: nền đồi thoải (fbm ±0.06) + mesa đỉnh bằng vách đứng (có thềm chân) đã lượng
 * tử hoá thành bậc thang − khe xói − hốc cửa hầm; trong hố khai thác thay bằng các bậc lõm xuống.
 */
function hillsHeight(
  seed: number,
  H: HillsShape,
  dx: number,
  dz: number,
): number {
  const rolling = 0.035 + 0.03 * fbm(seed, dx * 3.4, dz * 3.4, 3);
  let mass = 0;
  for (const m of H.mesas) {
    const e = mesaEdge(m, dx, dz);
    // Vách ~0.045 (≈2 ô lưới): vẫn dựng đứng nhưng không thành sọc cột răng cưa.
    const w = 0.045 / ((m.rx + m.rz) / 2);
    const top = m.h * (1 - smoothstep(1 - w, 1, e));
    const apron = m.h * m.apron * (1 - smoothstep(1.06, 1.5, e));
    mass = Math.max(mass, top, apron);
  }
  let h = rolling + terrace(mass);
  for (const g of H.gullies) {
    const d = polylineDistance(g.pts, dx, dz);
    h -= g.depth * (1 - smoothstep(0.012, 0.034, d));
  }
  // Hốc cửa hầm khoét vào chân vách (rộng ~0.08, sâu ~0.09 vào trong vách).
  const lx = Math.abs(dx - H.niche.x);
  const lz = dz - H.niche.z;
  const notch =
    (1 - smoothstep(0.03, 0.045, lx)) *
    smoothstep(-0.11, -0.085, lz) *
    (1 - smoothstep(0.02, 0.05, lz));
  h += (rolling - h) * notch;
  const pd = Math.hypot(dx - H.pit.x, dz - H.pit.z) / H.pit.r;
  if (pd < 1.06) {
    const k = smoothstep(0.94, 1.05, pd);
    h = pitHeight(H.pit, dx, dz) * (1 - k) + h * k;
  }
  return h;
}

/** Thửa ruộng của ô lúa: các dải song song theo hướng f.dir, mỗi dải cắt đôi ở một chỗ ngẫu nhiên. */
export type FieldPlot = {
  /** Số thửa (dùng để chọn màu lúa). */
  id: number;
  /** Loại thửa: 0 lúa chín vàng, 1 vàng nhạt, 2 lúa non xanh, 3 đã gặt (gốc rạ). */
  kind: 0 | 1 | 2 | 3;
  /** Đang nằm trên bờ ruộng / lối đi giữa các thửa. */
  path: boolean;
  /** Hướng chải lúa của thửa: 0 dọc dải, 1 ngang dải, 2 / 3 chéo ±45°. */
  brush: 0 | 1 | 2 | 3;
};

const PLOT_W = 0.2;
const PLOT_KINDS: FieldPlot["kind"][] = [0, 0, 1, 2, 0, 1, 3, 0];

export function fieldPlot(f: HexFeatures, dx: number, dz: number): FieldPlot {
  const u = dx * Math.cos(f.dir) + dz * Math.sin(f.dir);
  const w = -dx * Math.sin(f.dir) + dz * Math.cos(f.dir);
  const strip = Math.floor(u / PLOT_W + 10);
  const cut = lattice(f.noiseSeed, strip, 7) * 0.5 * 0.5;
  const half = w > cut ? 1 : 0;
  const id = strip * 2 + half;
  const kind =
    PLOT_KINDS[
      Math.floor(
        (lattice(f.noiseSeed, id, 3) * 0.5 + 0.5) * PLOT_KINDS.length,
      ) % PLOT_KINDS.length
    ];
  const du = Math.abs(u / PLOT_W + 10 - Math.round(u / PLOT_W + 10)) * PLOT_W;
  // Bờ ruộng rộng (~0.045) để các thửa tách bạch khi nhìn xa.
  const path = du < 0.022 || Math.abs(w - cut) < 0.02;
  const brush = (Math.floor((lattice(f.noiseSeed, id, 11) * 0.5 + 0.5) * 4) %
    4) as FieldPlot["brush"];
  return { id, kind, path, brush };
}

/* ---------------- Sông qua các ô rừng ---------------- */

const SQRT3 = Math.sqrt(3);
/** Trung điểm cạnh ô (cục bộ), nằm giữa khe cát hai ô. */
const edgeMid = (side: number): [number, number] => {
  const [nx, nz] = sideNormal(side);
  return [(nx * SQRT3) / 2, (nz * SQRT3) / 2];
};

function bezier(
  a: [number, number],
  c: [number, number],
  b: [number, number],
  n: number,
): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
      u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
    ]);
  }
  return out;
}

export type RiverMouth = {
  hexId: string;
  /** Cạnh giáp biển nơi sông đổ xuống (thác nhỏ). */
  side: number;
  /** Toạ độ thế giới của chỗ đổ ra mép ô. */
  x: number;
  z: number;
  /** Hướng ra biển. */
  nx: number;
  nz: number;
};

export type Bridge = {
  x: number;
  z: number;
  /** Góc xoay quanh trục đứng: mặt cầu dọc theo cạnh ô. */ ry: number;
};

type Hex = Pick<CatanHex, "id" | "terrain" | "x" | "y">;

/**
 * Địa hình cả bàn: đặc điểm từng ô + mạng sông nối các ô rừng liền nhau, đổ ra biển ở một cạnh
 * giáp biển (nếu cụm rừng không chạm biển thì sông kết thúc ở một hồ nhỏ).
 */
export class TerrainField {
  readonly features = new Map<string, HexFeatures>();
  readonly hexes = new Map<string, Hex>();
  readonly bridges: Bridge[] = [];
  readonly mouths: RiverMouth[] = [];
  /** Các đoạn sông theo toạ độ thế giới, thượng nguồn → hạ nguồn (để dựng mặt nước). */
  readonly reaches: { hexId: string; pts: [number, number][] }[] = [];

  constructor(
    readonly seed: number,
    hexes: readonly Hex[],
  ) {
    for (const h of hexes) {
      this.hexes.set(h.id, h);
      this.features.set(h.id, hexFeatures(seed, h));
    }
    this.buildRivers(hexes);
  }

  feature(hex: Pick<CatanHex, "id">): HexFeatures {
    const f = this.features.get(hex.id);
    if (!f) throw new Error(`unknown hex ${hex.id}`);
    return f;
  }

  /** Độ cao so với TILE_TOP tại toạ độ cục bộ. */
  height(hex: Pick<CatanHex, "id">, dx: number, dz: number): number {
    return terrainHeight(this.feature(hex), dx, dz);
  }

  /** Toạ độ y mặt đất tại điểm thế giới (x, z) trên ô `hex`. */
  y(hex: Pick<CatanHex, "id" | "x" | "y">, x: number, z: number): number {
    return TILE_TOP + this.height(hex, x - hex.x, z - hex.y);
  }

  /**
   * Độ cao vật cản tại (x, z) trên ô `hex`: mặt đất, cộng khối núi dựng trong MountainsTile (ước theo
   * sống núi đầy đủ). Dùng cho camera (không chui vào núi, tia nhìn không bị che).
   */
  peak(hex: Pick<CatanHex, "id" | "x" | "y">, x: number, z: number): number {
    const f = this.feature(hex);
    const dx = x - hex.x;
    const dz = z - hex.y;
    let h = terrainHeight(f, dx, dz);
    for (const rg of f.ranges)
      h = Math.max(h, rangeHeight(rg, f.noiseSeed, dx, dz));
    return TILE_TOP + h;
  }

  private buildRivers(hexes: readonly Hex[]) {
    const forest = hexes.filter((h) => h.terrain === "FOREST");
    const at = (x: number, z: number) =>
      hexes.find((h) => Math.hypot(h.x - x, h.y - z) < 0.2) ?? null;
    const neighbor = (h: Hex, side: number) => {
      const [nx, nz] = sideNormal(side);
      return at(h.x + nx * SQRT3, h.y + nz * SQRT3);
    };
    const seen = new Set<string>();
    for (const start of forest) {
      if (seen.has(start.id)) continue;
      // Gom cụm rừng liền nhau.
      const comp: Hex[] = [];
      const queue = [start];
      seen.add(start.id);
      while (queue.length) {
        const h = queue.shift()!;
        comp.push(h);
        for (let side = 0; side < 6; side++) {
          const o = neighbor(h, side);
          if (o && o.terrain === "FOREST" && !seen.has(o.id)) {
            seen.add(o.id);
            queue.push(o);
          }
        }
      }
      comp.sort((a, b) => (a.id < b.id ? -1 : 1));
      const rng = mulberry32(
        (this.seed ^ hashString(`river:${comp[0].id}`)) >>> 0,
      );
      const coastal = comp.flatMap((h) =>
        [0, 1, 2, 3, 4, 5]
          .filter((s) => !neighbor(h, s))
          .map((side) => ({ h, side })),
      );
      const mouth = coastal.length
        ? coastal[Math.floor(rng() * coastal.length)]
        : null;
      const root = mouth?.h ?? comp[Math.floor(rng() * comp.length)];
      // Cây bao trùm BFS từ ô cửa sông: mỗi ô có một cạnh "xuôi dòng" (về phía gốc).
      const down = new Map<string, number>();
      const ups = new Map<string, number[]>(comp.map((h) => [h.id, []]));
      const visited = new Set([root.id]);
      const bfs = [root];
      while (bfs.length) {
        const h = bfs.shift()!;
        for (let side = 0; side < 6; side++) {
          const o = neighbor(h, side);
          if (!o || o.terrain !== "FOREST" || visited.has(o.id)) continue;
          visited.add(o.id);
          down.set(o.id, (side + 3) % 6);
          ups.get(h.id)!.push(side);
          bfs.push(o);
          const [mx, mz] = edgeMid(side);
          this.bridges.push({
            x: h.x + mx,
            z: h.y + mz,
            ry: -((60 * side + 90) * Math.PI) / 180,
          });
        }
      }
      for (const h of comp) {
        const f = this.feature(h);
        const outSide =
          h === root ? (mouth ? mouth.side : null) : down.get(h.id)!;
        const inSides = ups.get(h.id)!;
        const sides = [...inSides, ...(outSide === null ? [] : [outSide])];
        // Điểm hợp lưu lệch khỏi tâm (tránh thẻ số), về phía các cạnh có sông.
        let jx = 0;
        let jz = 0;
        for (const sd of sides) {
          const [nx, nz] = sideNormal(sd);
          jx += nx;
          jz += nz;
        }
        let len = Math.hypot(jx, jz);
        if (len < 0.35) {
          const a = sides.length
            ? ((60 * sides[0] + 90) * Math.PI) / 180
            : rng() * Math.PI * 2;
          jx = Math.cos(a);
          jz = Math.sin(a);
          len = 1;
        }
        const j: [number, number] = [(jx / len) * 0.43, (jz / len) * 0.43];
        const branch = (side: number) => {
          const m = edgeMid(side);
          return bezier(
            j,
            [m[0] * 0.6 + j[0] * 0.25, m[1] * 0.6 + j[1] * 0.25],
            m,
            9,
          );
        };
        for (const sd of inSides) f.river.push(branch(sd).reverse());
        if (outSide !== null) f.river.push(branch(outSide));
        // Ô đầu nguồn (không có nhánh nào chảy vào) có mạch nước; ô cuối không ra biển có hồ.
        if (!inSides.length) f.ponds.push({ x: j[0], z: j[1], r: 0.075, h: 0 });
        if (outSide === null) f.ponds.push({ x: j[0], z: j[1], r: 0.12, h: 0 });
        for (const line of f.river)
          this.reaches.push({
            hexId: h.id,
            pts: line.map(([x, z]) => [h.x + x, h.y + z]),
          });
      }
      if (mouth) {
        const [mx, mz] = edgeMid(mouth.side);
        const [nx, nz] = sideNormal(mouth.side);
        this.mouths.push({
          hexId: mouth.h.id,
          side: mouth.side,
          x: mouth.h.x + mx,
          z: mouth.h.y + mz,
          nx,
          nz,
        });
        this.bridges.push({
          x: mouth.h.x + mx * 0.93,
          z: mouth.h.y + mz * 0.93,
          ry: -((60 * mouth.side + 90) * Math.PI) / 180,
        });
      }
    }
  }
}

/** Độ dốc (độ lớn gradient) tại (dx, dz), dùng để tô màu đá / đất trên sườn dốc. */
export function terrainSlope(
  f: HexFeatures,
  dx: number,
  dz: number,
  e = 0.012,
): number {
  const gx =
    (terrainHeight(f, dx + e, dz) - terrainHeight(f, dx - e, dz)) / (2 * e);
  const gz =
    (terrainHeight(f, dx, dz + e) - terrainHeight(f, dx, dz - e)) / (2 * e);
  return Math.hypot(gx, gz);
}
