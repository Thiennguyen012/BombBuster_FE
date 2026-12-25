import type { CatanHex, Terrain } from "../types";
import { between, hashString, mulberry32 } from "./rng";
import { TILE_TOP, sideNormal } from "./toWorld";

/**
 * Äá»‹a hÃ¬nh ná»•i khá»‘i cá»§a tá»«ng Ã´: hÃ m Ä‘á»™ cao h(dx, dz) theo toáº¡ Ä‘á»™ cá»¥c bá»™ (tÃ¢m Ã´ = 0), cá»‘ Ä‘á»‹nh theo
 * seed cá»§a vÃ¡n + id Ã´ nÃªn má»i mÃ¡y tháº¥y cÃ¹ng má»™t máº·t Ä‘áº¥t. MÃ©p Ã´ vÃ  vÃ¹ng tÃ¢m (tháº» sá»‘, Káº» cÆ°á»›p) bá»‹ Ã©p
 * vá» 0 Ä‘á»ƒ cÃ¡c Ã´ ná»‘i liá»n nhau, Ä‘Æ°á»ng / nhÃ  / tháº» sá»‘ váº«n náº±m Ä‘Ãºng Ä‘á»™ cao TILE_TOP.
 */

/** Tá»« khoáº£ng cÃ¡ch nÃ y (tÃ­nh tá»›i cáº¡nh, bÃ¡n kÃ­nh trong) Ä‘á»‹a hÃ¬nh báº¯t Ä‘áº§u háº¡ vá» 0. */
export const EDGE_FLAT_START = 0.54;
/** Tá»›i Ä‘Ã¢y (sÃ¡t mÃ©p máº·t Ã´, bÃ¡n kÃ­nh trong â‰ˆ 0.81) Ä‘á»™ cao Ä‘Ã£ báº±ng 0. */
export const EDGE_FLAT_END = 0.78;
/** VÃ¹ng tÃ¢m pháº³ng cho chÃ¢n tháº» sá»‘ vÃ  Káº» cÆ°á»›p. */
export const CENTER_FLAT = 0.13;
const CENTER_FLAT_END = 0.27;
/** Há»‘ má» khÃ´ng Ä‘Æ°á»£c sÃ¢u quÃ¡ máº·t ná»n cÃ¡t bÃªn dÆ°á»›i. */
export const MAX_DEPTH = 0.085;

export type Bump = { x: number; z: number; r: number; h: number };

export type HexFeatures = {
  terrain: Terrain;
  noiseSeed: number;
  /** Äá»‰nh nÃºi (MOUNTAINS): vá»‹ trÃ­ chÃ¢n nÃºi, bÃ¡n kÃ­nh chÃ¢n, Ä‘á»™ cao mÃ´ hÃ¬nh Ä‘á»‰nh. */
  peaks: Bump[];
  /** GÃ² Ä‘áº¥t nhÃ´ lÃªn (Ä‘á»“i cá», Ä‘á»“i Ä‘áº¥t Ä‘á», chÃ¢n nÃºi). */
  mounds: Bump[];
  /** Má» lá»™ thiÃªn báº­c thang (HILLS). */
  pit: Bump | null;
  /** HÆ°á»›ng giÃ³ cÃ¡t / luá»‘ng lÃºa (radian). */
  dir: number;
  /** Äá»™ cao tá»‘i Ä‘a dá»± kiáº¿n, Ä‘á»ƒ tÃ´ mÃ u theo Ä‘á»™ cao. */
  amp: number;
  /** LÃ²ng sÃ´ng (toáº¡ Ä‘á»™ cá»¥c bá»™), má»—i nhÃ¡nh Ä‘i tá»« thÆ°á»£ng nguá»“n xuá»‘ng háº¡ nguá»“n. */
  river: [number, number][][];
  /** Há»“ nhá» / máº¡ch nÆ°á»›c nÆ¡i sÃ´ng báº¯t nguá»“n hoáº·c káº¿t thÃºc. */
  ponds: Bump[];
  /** Lá»‘i mÃ²n (cá»¥c bá»™) tá»« mÃ©p Ã´ vÃ o gáº§n tÃ¢m. */
  trail: [number, number][];
  /** DÃ£y nÃºi (MOUNTAINS): sá»‘ng nÃºi cháº¡y theo Ä‘Æ°á»ng gáº¥p khÃºc, cÃ¡c Ä‘á»‰nh Ä‘áº·t dá»c theo chiá»u dÃ i. */
  ranges: MountainRange[];
  /** HÃ¬nh khá»‘i vÃ¹ng má» Ä‘áº¥t Ä‘á» (HILLS): mesa, há»‘ khai thÃ¡c, khe xÃ³i, há»‘c cá»­a háº§m. */
  hills: HillsShape | null;
};

/** Khá»‘i cao nguyÃªn Ä‘á»‰nh báº±ng: elip mÃ©o (bÃ¡n trá»¥c rx, rz, xoay rot), cao h, cÃ³ / khÃ´ng cÃ³ thá»m chÃ¢n. */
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
  /** Há»‘ khai thÃ¡c lÃµm: tÃ¢m, bÃ¡n kÃ­nh, Ä‘á»™ sÃ¢u, gÃ³c báº¯t Ä‘áº§u Ä‘Æ°á»ng dá»‘c xoáº¯n (phÃ­a cá»­a háº§m). */
  pit: { x: number; z: number; r: number; depth: number; a0: number };
  /** Khe xÃ³i cháº¡y tá»« chÃ¢n mesa ra ngoÃ i. */
  gullies: { pts: [number, number][]; depth: number }[];
  /** Cá»­a háº§m: Ä‘iá»ƒm trÃªn chÃ¢n vÃ¡ch mesa (máº·t quay vá» +z, phÃ­a camera máº·c Ä‘á»‹nh). */
  niche: { x: number; z: number };
};

/** ThÃ´ng sá»‘ Ä‘á»‹a hÃ¬nh Ä‘áº¥t Ä‘á» (Ä‘Æ¡n vá»‹ = cáº¡nh Ã´). */
export const HILLS_STEP = 0.09;
export const HILLS_PIT_DEPTH = 0.18;
const HILLS_EDGE = [0.66, 0.79] as const;
const HILLS_CENTER = [0.25, 0.31] as const;

export type MountainRange = {
  pts: [number, number][];
  /** Äá»‰nh: vá»‹ trÃ­ t âˆˆ [0, 1] dá»c sá»‘ng nÃºi, Ä‘á»™ cao. */
  summits: { t: number; h: number }[];
  /** Äá»™ cao yÃªn ngá»±a giá»¯a cÃ¡c Ä‘á»‰nh. */
  saddle: number;
  /** Ná»­a bá» rá»™ng chÃ¢n dÃ£y. */
  w: number;
};

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Khoáº£ng cÃ¡ch "lá»¥c giÃ¡c" tá»›i tÃ¢m: hÃ¬nh chiáº¿u lá»›n nháº¥t lÃªn phÃ¡p tuyáº¿n cÃ¡c cáº¡nh (= bÃ¡n kÃ­nh trong). */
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

/** Nhiá»…u giÃ¡ trá»‹ 2D cÃ³ seed, khoáº£ng [-1, 1]. */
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

/** Äáº·c Ä‘iá»ƒm Ä‘á»‹a hÃ¬nh cá»§a Ã´ (Ä‘á»‰nh nÃºi, gÃ², há»‘ má», hÆ°á»›ng giÃ³â€¦), cá»‘ Ä‘á»‹nh theo seed + id. */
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
      // DÃ£y chÃ­nh: cung cong quanh tÃ¢m (chá»«a thung lÅ©ng giá»¯a cho tháº» sá»‘), 3â€“4 Ä‘á»‰nh ná»‘i báº±ng yÃªn ngá»±a.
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
      // DÃ£y phá»¥ tháº¥p hÆ¡n á»Ÿ khoáº£ng trá»‘ng cÃ²n láº¡i cá»§a cung.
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
      // "Äá»‰nh" (Ä‘á»ƒ Ä‘áº·t má»m Ä‘Ã¡, mÃ¢y, cá»­a má»): vá»‹ trÃ­ cÃ¡c Ä‘á»‰nh trÃªn sá»‘ng nÃºi, cao nháº¥t trÆ°á»›c.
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
  // Lá»‘i mÃ²n: tá»« giá»¯a má»™t cáº¡nh vÃ o gáº§n tÃ¢m (nÃºi: tá»›i cá»­a má» á»Ÿ chÃ¢n Ä‘á»‰nh Ä‘áº§u tiÃªn).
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

/** Bá» rá»™ng lá»‘i mÃ²n. */
export const TRAIL_W = 0.06;

/** Äá»™ cao thÃ´ (chÆ°a Ã©p pháº³ng mÃ©p / tÃ¢m). */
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
      // Thoáº£i nghiÃªng má»™t chiá»u, gá»£n ráº¥t nháº¹.
      const u = dx * Math.cos(f.dir) + dz * Math.sin(f.dir);
      return 0.022 + 0.018 * u + 0.01 * fbm(s, dx * 3, dz * 3);
    }
    case "HILLS":
      return f.hills ? hillsHeight(f.noiseSeed, f.hills, dx, dz) : 0;
    case "MOUNTAINS": {
      const ridge = 1 - Math.abs(fbm(s, dx * 3.4, dz * 3.4, 4));
      let h = 0.03 + 0.07 * ridge * ridge;
      // Khá»‘i nÃºi tháº­t dá»±ng trong MountainsTile; Ä‘á»‹a hÃ¬nh chá»‰ giá»¯ sÆ°á»n Ä‘Ã¡ vá»¥n thoáº£i quanh chÃ¢n vÃ¡ch.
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

/** Khoáº£ng cÃ¡ch tá»« (x, z) tá»›i Ä‘Æ°á»ng gáº¥p khÃºc. */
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

/** Bá» rá»™ng ná»­a lÃ²ng sÃ´ng vÃ  Ä‘á»™ sÃ¢u Ä‘Ã¡y sÃ´ng (dÆ°á»›i TILE_TOP). */
export const RIVER_HALF = 0.045;
export const RIVER_BED = -0.04;

/** Khoáº£ng cÃ¡ch tá»›i sÃ´ng / há»“ gáº§n nháº¥t cá»§a Ã´ (Infinity náº¿u Ã´ khÃ´ng cÃ³ sÃ´ng). */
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

/** Äiá»ƒm náº±m á»Ÿ vá»‹ trÃ­ t âˆˆ [0, 1] theo chiá»u dÃ i Ä‘Æ°á»ng gáº¥p khÃºc. */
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

/** Äiá»ƒm gáº§n nháº¥t trÃªn Ä‘Æ°á»ng gáº¥p khÃºc: khoáº£ng cÃ¡ch vÃ  vá»‹ trÃ­ t âˆˆ [0, 1] theo chiá»u dÃ i. */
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

/** Äá»™ cao cá»§a má»™t dÃ£y nÃºi: sá»‘ng nÃºi cao nháº¥t á»Ÿ cÃ¡c Ä‘á»‰nh, tháº¥p á»Ÿ yÃªn ngá»±a, sÆ°á»n lá»Ÿm chá»Ÿm. */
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
  // Hai Ä‘áº§u dÃ£y tháº¥p dáº§n.
  crest *= smoothstep(0, 0.14, t) * smoothstep(1, 0.86, t) * 0.7 + 0.3;
  const w = rg.w * (0.75 + 0.35 * crest);
  if (d >= w) return 0;
  const k = 1 - d / w;
  // SÆ°á»n lá»“i gáº§n chÃ¢n, nhá»n á»Ÿ sá»‘ng; nhiá»…u dáº¡ng ridged táº¡o rÃ£nh dá»‘c vÃ  vÃ¡ch Ä‘Ã¡.
  const rough = 1 - Math.abs(fbm(seed + 911, dx * 7.5, dz * 7.5, 3));
  return crest * k ** 1.35 * (0.82 + 0.3 * rough);
}

/** Äá»™ cao máº·t Ä‘áº¥t so vá»›i TILE_TOP táº¡i (dx, dz) cá»¥c bá»™ cá»§a Ã´; 0 á»Ÿ mÃ©p vÃ  á»Ÿ tÃ¢m. */
export function terrainHeight(f: HexFeatures, dx: number, dz: number): number {
  if (f.hills) {
    // Äáº¥t Ä‘á»: viá»n Ã©p má»m trong dáº£i [0.82R, R], tÃ¢m (r < 0.26R) lÃ  báº­c pháº³ng cho tháº» sá»‘.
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
    // KhoÃ©t lÃ²ng sÃ´ng sau khi Ã©p pháº³ng mÃ©p Ä‘á»ƒ dÃ²ng nÆ°á»›c cháº¡y tá»›i táº­n mÃ©p Ã´ (chá»— cÃ³ cáº§u).
    const k =
      1 -
      smoothstep(RIVER_HALF * 0.7, RIVER_HALF * 2.2, riverDistance(f, dx, dz));
    h = h * (1 - k) + RIVER_BED * k;
  }
  return Math.max(-MAX_DEPTH, h);
}

/* ---------------- VÃ¹ng má» Ä‘áº¥t Ä‘á» (HILLS) ---------------- */

/**
 * Bá»‘ cá»¥c Ã´ Ä‘áº¥t Ä‘á» (camera máº·c Ä‘á»‹nh nhÃ¬n tá»« +z): há»‘ khai thÃ¡c á»Ÿ ná»­a trÆ°á»›c (+z) Ä‘á»ƒ tháº¥y rÃµ, mesa cao
 * nháº¥t á»Ÿ rÃ¬a sau (âˆ’z) Ä‘á»ƒ khÃ´ng che tháº» sá»‘, mesa cÃ³ cá»­a háº§m á»Ÿ má»™t bÃªn, máº·t +z quay ra camera; mesa
 * thá»© ba (náº¿u cÃ³) á»Ÿ bÃªn cÃ²n láº¡i. Hai Ä‘áº¿n ba khe xÃ³i cháº¡y tá»« chÃ¢n mesa ra ngoÃ i.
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
    // Cao nháº¥t, rÃ¬a sau.
    mesa(
      -Math.PI / 2 + between(rng, -0.3, 0.3),
      between(rng, 0.46, 0.5),
      between(rng, 0.19, 0.22),
      between(rng, 0.5, 0.6),
      0.32,
    ),
    // Mesa cÃ³ cá»­a háº§m (khÃ´ng cÃ³ thá»m chÃ¢n á»Ÿ máº·t trÆ°á»›c Ä‘á»ƒ cá»­a háº§m náº±m sÃ¡t vÃ¡ch).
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
  // Cá»­a háº§m: Ä‘i tá»« tÃ¢m mesa theo +z tá»›i mÃ©p vÃ¡ch.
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
  // Khe xÃ³i: tá»« chÃ¢n mesa ra phÃ­a ngoÃ i, lÆ°á»£n theo nhiá»…u.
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

/** Khoáº£ng cÃ¡ch chuáº©n hoÃ¡ tá»›i tÃ¢m mesa (1 = mÃ©p vÃ¡ch), mÃ©p mÃ©o theo nhiá»…u cho vÃ¡ch lá»Ÿm chá»Ÿm. */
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

/** Äá»™ cao há»‘ khai thÃ¡c: 3 báº­c vÃ²ng, Ä‘Ã¡y pháº³ng, Ä‘Æ°á»ng dá»‘c xoáº¯n tá»« mÃ©p (gÃ³c a0) xuá»‘ng Ä‘Ã¡y. */
function pitHeight(p: HillsShape["pit"], dx: number, dz: number): number {
  const dist = Math.hypot(dx - p.x, dz - p.z);
  const d = dist / p.r;
  const t = Math.min(3, Math.max(0, (1 - d) / 0.8) * 3);
  const fl = Math.floor(t);
  const level = Math.min(3, fl + smoothstep(0.7, 1, t - fl));
  let h = (-p.depth * level) / 3;
  // ÄÆ°á»ng dá»‘c: bÃ¡n kÃ­nh giáº£m dáº§n theo gÃ³c quay, Ä‘á»™ sÃ¢u tÄƒng Ä‘á»u â†’ ná»‘i liá»n cÃ¡c báº­c.
  const th = Math.atan2(dz - p.z, dx - p.x);
  const phi = (((th - p.a0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const k = phi / (Math.PI * 2);
  const rr = p.r * (0.93 - 0.68 * k);
  const w = 1 - smoothstep(0.022, 0.045, Math.abs(dist - rr));
  h += (-p.depth * k - h) * w * 0.85;
  return h;
}

/** BÃ¡n kÃ­nh Ä‘Æ°á»ng dá»‘c xoáº¯n trong há»‘ táº¡i gÃ³c quay phi (0 â€¦ 2Ï€) tÃ­nh tá»« a0. */
export function pitRamp(p: HillsShape["pit"], phi: number): [number, number] {
  const k = phi / (Math.PI * 2);
  const rr = p.r * (0.93 - 0.68 * k);
  const a = p.a0 + phi;
  return [p.x + Math.cos(a) * rr, p.z + Math.sin(a) * rr];
}

/**
 * HÃ m Ä‘á»™ cao Ä‘áº¥t Ä‘á»: ná»n Ä‘á»“i thoáº£i (fbm Â±0.06) + mesa Ä‘á»‰nh báº±ng vÃ¡ch Ä‘á»©ng (cÃ³ thá»m chÃ¢n) Ä‘Ã£ lÆ°á»£ng
 * tá»­ hoÃ¡ thÃ nh báº­c thang âˆ’ khe xÃ³i âˆ’ há»‘c cá»­a háº§m; trong há»‘ khai thÃ¡c thay báº±ng cÃ¡c báº­c lÃµm xuá»‘ng.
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
    // VÃ¡ch ~0.045 (â‰ˆ2 Ã´ lÆ°á»›i): váº«n dá»±ng Ä‘á»©ng nhÆ°ng khÃ´ng thÃ nh sá»c cá»™t rÄƒng cÆ°a.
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
  // Há»‘c cá»­a háº§m khoÃ©t vÃ o chÃ¢n vÃ¡ch (rá»™ng ~0.08, sÃ¢u ~0.09 vÃ o trong vÃ¡ch).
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

/** Thá»­a ruá»™ng cá»§a Ã´ lÃºa: cÃ¡c dáº£i song song theo hÆ°á»›ng f.dir, má»—i dáº£i cáº¯t Ä‘Ã´i á»Ÿ má»™t chá»— ngáº«u nhiÃªn. */
export type FieldPlot = {
  /** Sá»‘ thá»­a (dÃ¹ng Ä‘á»ƒ chá»n mÃ u lÃºa). */
  id: number;
  /** Loáº¡i thá»­a: 0 lÃºa chÃ­n vÃ ng, 1 vÃ ng nháº¡t, 2 lÃºa non xanh, 3 Ä‘Ã£ gáº·t (gá»‘c ráº¡). */
  kind: 0 | 1 | 2 | 3;
  /** Äang náº±m trÃªn bá» ruá»™ng / lá»‘i Ä‘i giá»¯a cÃ¡c thá»­a. */
  path: boolean;
  /** HÆ°á»›ng cháº£i lÃºa cá»§a thá»­a: 0 dá»c dáº£i, 1 ngang dáº£i, 2 / 3 chÃ©o Â±45Â°. */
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
  // Bá» ruá»™ng rá»™ng (~0.045) Ä‘á»ƒ cÃ¡c thá»­a tÃ¡ch báº¡ch khi nhÃ¬n xa.
  const path = du < 0.022 || Math.abs(w - cut) < 0.02;
  const brush = (Math.floor((lattice(f.noiseSeed, id, 11) * 0.5 + 0.5) * 4) %
    4) as FieldPlot["brush"];
  return { id, kind, path, brush };
}

/* ---------------- SÃ´ng qua cÃ¡c Ã´ rá»«ng ---------------- */

const SQRT3 = Math.sqrt(3);
/** Trung Ä‘iá»ƒm cáº¡nh Ã´ (cá»¥c bá»™), náº±m giá»¯a khe cÃ¡t hai Ã´. */
const edgeMid = (side: number): [number, number] => {
  const [nx, nz] = sideNormal(side);
  return [(nx * SQRT3) / 2, (nz * SQRT3) / 2];
};

/**
 * Cáº§u cÃ¡ch mÃ©p Ã´ (Ä‘Æ°á»ng tháº³ng cá»§a cáº¡nh) chá»«ng nÃ y: quÃ¢n Ä‘Æ°á»ng náº±m dá»c cáº¡nh (rá»™ng Â±0,05), cáº§u rá»™ng
 * Â±0,05, nÃªn Ä‘Æ°á»ng xÃ¢y trÃªn cáº¡nh Ä‘Ã³ khÃ´ng bao giá» Ä‘Ã¨ lÃªn cáº§u.
 */
export const BRIDGE_INSET = 0.16;

/**
 * Cáº§u trÃªn nhÃ¡nh sÃ´ng cá»§a Ã´ `h` cháº£y qua cáº¡nh `side` (nhÃ¡nh lÃ  Ä‘Æ°á»ng cong báº­c hai tá»« Ä‘iá»ƒm há»£p lÆ°u `j`
 * ra trung Ä‘iá»ƒm cáº¡nh): Ä‘áº·t á»Ÿ Ä‘iá»ƒm trÃªn Ä‘Æ°á»ng cong cÃ¡ch mÃ©p Ã´ BRIDGE_INSET, máº·t cáº§u vuÃ´ng gÃ³c dÃ²ng cháº£y.
 */
function bridgeOn(h: Hex, j: [number, number], side: number): Bridge {
  const m = edgeMid(side);
  const c: [number, number] = [
    m[0] * 0.6 + j[0] * 0.25,
    m[1] * 0.6 + j[1] * 0.25,
  ];
  const [nx, nz] = sideNormal(side);
  const apothem = SQRT3 / 2;
  let t = 1;
  let px = m[0];
  let pz = m[1];
  for (; t > 0; t -= 0.005) {
    const u = 1 - t;
    px = u * u * j[0] + 2 * u * t * c[0] + t * t * m[0];
    pz = u * u * j[1] + 2 * u * t * c[1] + t * t * m[1];
    if (apothem - (px * nx + pz * nz) >= BRIDGE_INSET) break;
  }
  // HÆ°á»›ng dÃ²ng cháº£y (tiáº¿p tuyáº¿n) â†’ trá»¥c dÃ i cá»§a cáº§u vuÃ´ng gÃ³c vá»›i nÃ³.
  const tx = 2 * (1 - t) * (c[0] - j[0]) + 2 * t * (m[0] - c[0]);
  const tz = 2 * (1 - t) * (c[1] - j[1]) + 2 * t * (m[1] - c[1]);
  const len = Math.hypot(tx, tz) || 1;
  const ax = -tz / len;
  const az = tx / len;
  return { hexId: h.id, x: h.x + px, z: h.y + pz, ry: Math.atan2(-az, ax) };
}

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
  /** Cáº¡nh giÃ¡p biá»ƒn nÆ¡i sÃ´ng Ä‘á»• xuá»‘ng (thÃ¡c nhá»). */
  side: number;
  /** Toáº¡ Ä‘á»™ tháº¿ giá»›i cá»§a chá»— Ä‘á»• ra mÃ©p Ã´. */
  x: number;
  z: number;
  /** HÆ°á»›ng ra biá»ƒn. */
  nx: number;
  nz: number;
};

export type Bridge = {
  /** Ã” chá»©a cáº§u (Ä‘á»ƒ láº¥y Ä‘á»™ cao hai bá»). */
  hexId: string;
  x: number;
  z: number;
  /** GÃ³c xoay quanh trá»¥c Ä‘á»©ng: trá»¥c dÃ i cá»§a cáº§u vuÃ´ng gÃ³c dÃ²ng cháº£y. */
  ry: number;
};

type Hex = Pick<CatanHex, "id" | "terrain" | "x" | "y">;

/**
 * Äá»‹a hÃ¬nh cáº£ bÃ n: Ä‘áº·c Ä‘iá»ƒm tá»«ng Ã´ + máº¡ng sÃ´ng ná»‘i cÃ¡c Ã´ rá»«ng liá»n nhau, Ä‘á»• ra biá»ƒn á»Ÿ má»™t cáº¡nh
 * giÃ¡p biá»ƒn (náº¿u cá»¥m rá»«ng khÃ´ng cháº¡m biá»ƒn thÃ¬ sÃ´ng káº¿t thÃºc á»Ÿ má»™t há»“ nhá»).
 */
export class TerrainField {
  readonly features = new Map<string, HexFeatures>();
  readonly hexes = new Map<string, Hex>();
  readonly bridges: Bridge[] = [];
  readonly mouths: RiverMouth[] = [];
  /** CÃ¡c Ä‘oáº¡n sÃ´ng theo toáº¡ Ä‘á»™ tháº¿ giá»›i, thÆ°á»£ng nguá»“n â†’ háº¡ nguá»“n (Ä‘á»ƒ dá»±ng máº·t nÆ°á»›c). */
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

  /** Äá»™ cao so vá»›i TILE_TOP táº¡i toáº¡ Ä‘á»™ cá»¥c bá»™. */
  height(hex: Pick<CatanHex, "id">, dx: number, dz: number): number {
    return terrainHeight(this.feature(hex), dx, dz);
  }

  /** Toáº¡ Ä‘á»™ y máº·t Ä‘áº¥t táº¡i Ä‘iá»ƒm tháº¿ giá»›i (x, z) trÃªn Ã´ `hex`. */
  y(hex: Pick<CatanHex, "id" | "x" | "y">, x: number, z: number): number {
    return TILE_TOP + this.height(hex, x - hex.x, z - hex.y);
  }

  /**
   * Äá»™ cao váº­t cáº£n táº¡i (x, z) trÃªn Ã´ `hex`: máº·t Ä‘áº¥t, cá»™ng khá»‘i nÃºi dá»±ng trong MountainsTile (Æ°á»›c theo
   * sá»‘ng nÃºi Ä‘áº§y Ä‘á»§). DÃ¹ng cho camera (khÃ´ng chui vÃ o nÃºi, tia nhÃ¬n khÃ´ng bá»‹ che).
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
      // Gom cá»¥m rá»«ng liá»n nhau.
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
      // CÃ¢y bao trÃ¹m BFS tá»« Ã´ cá»­a sÃ´ng: má»—i Ã´ cÃ³ má»™t cáº¡nh "xuÃ´i dÃ²ng" (vá» phÃ­a gá»‘c).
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
        }
      }
      for (const h of comp) {
        const f = this.feature(h);
        const outSide =
          h === root ? (mouth ? mouth.side : null) : down.get(h.id)!;
        const inSides = ups.get(h.id)!;
        const sides = [...inSides, ...(outSide === null ? [] : [outSide])];
        // Äiá»ƒm há»£p lÆ°u lá»‡ch khá»i tÃ¢m (trÃ¡nh tháº» sá»‘), vá» phÃ­a cÃ¡c cáº¡nh cÃ³ sÃ´ng.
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
        // Cáº§u trÃªn nhÃ¡nh sÃ´ng cháº£y vÃ o tá»« Ã´ rá»«ng bÃªn cáº¡nh, vÃ  á»Ÿ cá»­a sÃ´ng.
        for (const sd of [
          ...inSides,
          ...(h === root && mouth ? [mouth.side] : []),
        ])
          this.bridges.push(bridgeOn(h, j, sd));
        // Ã” Ä‘áº§u nguá»“n (khÃ´ng cÃ³ nhÃ¡nh nÃ o cháº£y vÃ o) cÃ³ máº¡ch nÆ°á»›c; Ã´ cuá»‘i khÃ´ng ra biá»ƒn cÃ³ há»“.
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
      }
    }
  }
}

/** Äá»™ dá»‘c (Ä‘á»™ lá»›n gradient) táº¡i (dx, dz), dÃ¹ng Ä‘á»ƒ tÃ´ mÃ u Ä‘Ã¡ / Ä‘áº¥t trÃªn sÆ°á»n dá»‘c. */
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
