"use client";

import React from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  MeshStandardMaterial,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  type BoardGeometry,
  type CoastSide,
  GROUND_TOP,
  PLATE_R,
  TILE_TOP,
  hexCorner,
  sideNormal,
} from "../../../../../lib/games/catan/3d/toWorld";
import { between, tileRng } from "../../../../../lib/games/catan/3d/rng";
import {
  type HexFeatures,
  type TerrainField,
  TRAIL_W,
  fbm,
  fieldPlot,
  hexInner,
  polylineDistance,
  riverDistance,
  smoothstep,
  terrainHeight,
} from "../../../../../lib/games/catan/3d/terrain";
import { SUN_DIR } from "./SkyLights";
import type { CatanHex, Terrain } from "../../../../../lib/games/catan/types";
import { Bag, CLOCK, useDisposable } from "../common";

/** Màu mặt ô theo địa hình (bảng màu tươi, ấm). */
export const TERRAIN_TOP: Record<Terrain, string> = {
  FOREST: "#3f7a3a",
  PASTURE: "#93cf5c",
  FIELDS: "#dcbb4d",
  HILLS: "#c9733f",
  MOUNTAINS: "#8c919b",
  DESERT: "#e6cf91",
};
/**
 * Bảng màu mặt đất (bảng màu chung của cảnh 3D): nền thấp → cao, lớp phụ (đất trống / sỏi / cát
 * ở chỗ dốc hoặc theo mặt nạ nhiễu), lối mòn, tông trung tính ở mép ô, tuyết.
 */
type GroundPalette = {
  low: string;
  high: string;
  under: string;
  trail: string;
  rim: string;
  top?: string;
};
export const GROUND: Record<Terrain, GroundPalette> = {
  FOREST: {
    low: "#255A2C",
    high: "#3F8A3F",
    under: "#5a4630",
    trail: "#A86E48",
    rim: "#4f6a3a",
  },
  PASTURE: {
    low: "#6FB04A",
    high: "#A8D86A",
    under: "#8B5A3C",
    trail: "#C9A46A",
    rim: "#9aa760",
  },
  FIELDS: {
    low: "#C9C24A",
    high: "#E5B83A",
    under: "#8B5A3C",
    trail: "#A86E48",
    rim: "#b39a5a",
  },
  HILLS: {
    low: "#B0502F",
    high: "#C8643A",
    under: "#8E3E25",
    trail: "#d4895a",
    rim: "#b07250",
  },
  MOUNTAINS: {
    low: "#565C66",
    high: "#8C8579",
    under: "#6F7682",
    trail: "#a39a8a",
    rim: "#8a8476",
    top: "#F4F7FA",
  },
  DESERT: {
    low: "#C9A46A",
    high: "#E3C58E",
    under: "#b88b55",
    trail: "#efd9a8",
    rim: "#d8bb85",
  },
};
const MEADOW = new Color("#56743f");
/** Bảng màu vùng mỏ đất đỏ (prompt v3 §3). */
const HILLS_FLAT = new Color("#C8643A");
const HILLS_CLIFF = new Color("#8E3E25");
const HILLS_DRY = new Color("#C9A956");
const HILLS_DAMP = new Color("#6a2e1c");

/**
 * Màu đất đỏ theo độ dốc (slope = 1 − ny): mặt bằng đất đỏ sáng ±8%, vách sa thạch tối có vân lớp
 * theo độ cao thế giới; mép lồi sáng hơn tới 10%, chân vách / đáy khe lõm tối hơn tới 15% (AO giả);
 * mặt mesa lốm đốm cỏ khô; đáy hố khai thác ẩm, sẫm.
 */
function hillsColor(
  f: HexFeatures,
  mx: number,
  mz: number,
  h: number,
  ny: number,
  c: Color,
  tint: number,
) {
  const ns = f.noiseSeed ^ 0x2c1b3c6d;
  const slope = 1 - ny;
  c.copy(HILLS_FLAT).multiplyScalar(
    tint * (1 + fbm(ns, mx * 9, mz * 9, 2) * 0.08),
  );
  // Vách (slope > 0.55) và vân lớp đá được tô theo từng điểm ảnh trong shader (hillsWalls), vì mỗi
  // vách chỉ có vài đỉnh lưới theo chiều đứng, không đủ để vẽ sọc bằng màu đỉnh.
  // Cỏ khô trên mặt bằng cao (đỉnh mesa, thềm).
  if (h > 0.2 && slope < 0.2)
    c.lerp(
      HILLS_DRY,
      smoothstep(0.05, 0.45, fbm(ns + 2, mx * 11, mz * 11, 2)) * 0.6,
    );
  // Đáy hố ẩm.
  if (h < -0.03)
    c.lerp(
      HILLS_DAMP,
      smoothstep(-0.03, -0.17, h) * (1 - smoothstep(0.2, 0.5, slope)) * 0.7,
    );
  // Độ cong (Laplace): lồi (< 0) sáng, lõm (> 0) tối.
  const e = 0.03;
  const lap =
    terrainHeight(f, mx + e, mz) +
    terrainHeight(f, mx - e, mz) +
    terrainHeight(f, mx, mz + e) +
    terrainHeight(f, mx, mz - e) -
    4 * h;
  const v = Math.max(-1, Math.min(1, -lap / 0.06));
  c.multiplyScalar(v > 0 ? 1 + 0.1 * v : 1 + 0.15 * v);
}
const PIT_FLOOR = new Color("#8E3E25");
const PIT_WALL = new Color("#6e2f1c");
/** Màu đất thửa ruộng theo loại (lúa chín, vàng đậm, lúa non, đã gặt) và bờ ruộng. */
const PLOT_SOIL = ["#d9a82e", "#c99a2a", "#a9a63e", "#b99a62"].map(
  (c) => new Color(c),
);
const PLOT_PATH = new Color("#8B5A3C");
const RIVER_BANK = new Color("#6f6a4a");
/** Hướng nắng trên mặt phẳng, để sườn quay về mặt trời sáng hơn. */
const SUN = [SUN_DIR.x, SUN_DIR.y, SUN_DIR.z];
const SAND = "#ecd9a3";
const ROCK = "#857a6c";
const BOTTOM = -0.7;
const SKIRT_OUT = 0.5;
const SKIRT_BOTTOM = -0.35;
const MITER = Math.tan(Math.PI / 6);

function colorize(g: BufferGeometry, color: string, jitter?: () => number) {
  const c = new Color(color);
  const n = g.getAttribute("position").count;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = jitter ? 1 + (jitter() - 0.5) * 0.06 : 1;
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute("color", new BufferAttribute(out, 3));
  return g;
}

/** Rãnh giữa các ô: đất sẫm (không phải màu vữa sáng) để mỗi ô nổi lên như một khối riêng. */
const GROOVE = new Color("#3d2e20");

/** Tô màu rãnh cho các tam giác nằm hẳn trên mặt GROUND_TOP của khối nền. */
function darkenTop(g: BufferGeometry) {
  const pos = g.getAttribute("position");
  const col = g.getAttribute("color");
  for (let t = 0; t < pos.count; t += 3) {
    if ([0, 1, 2].every((k) => Math.abs(pos.getY(t + k) - GROUND_TOP) < 1e-4))
      for (let k = 0; k < 3; k++)
        col.setXYZ(t + k, GROOVE.r, GROOVE.g, GROOVE.b);
  }
  return g;
}

/** Vành nắp khối nền ở mặt GROUND_TOP (lục giác bán kính 0.85 → 1, cùng góc với CylinderGeometry). */
function baseRim(cx: number, cz: number) {
  const pos: number[] = [];
  const at = (i: number, r: number) => {
    const a = (i / 6) * Math.PI * 2;
    return [cx + Math.sin(a) * r, GROUND_TOP, cz + Math.cos(a) * r];
  };
  for (let i = 0; i < 6; i++) {
    const a = at(i, 0.85);
    const b = at(i + 1, 0.85);
    const c = at(i + 1, 1);
    const d = at(i, 1);
    pos.push(...a, ...c, ...b, ...a, ...d, ...c);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return g;
}

/** Lớp đất trên vách bên của ô: sẫm dần xuống dưới; đất đỏ có thêm vân sa thạch nhiều lớp. */
const WALL_BANDS = ["#B0502F", "#9A4428", "#C97A4E"].map((c) => new Color(c));
function strataWall(g: BufferGeometry, terrain: Terrain) {
  const pos = g.getAttribute("position");
  const col = g.getAttribute("color");
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const k =
      0.72 + 0.28 * Math.min(1, Math.max(0, (y - 0.2) / (TILE_TOP - 0.2)));
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i));
    if (terrain === "HILLS")
      c.copy(WALL_BANDS[Math.floor(((y * 18) % 3) + 3) % 3]);
    c.multiplyScalar(k);
    col.setXYZ(i, c.r, c.g, c.b);
  }
  return g;
}

/** Số vòng lưới của ô đất đỏ theo mức đồ hoạ (Cao 28, Trung bình 20, Thấp 12 vòng). */
const hillsRings = (segments: number) =>
  segments >= 18 ? 36 : segments >= 14 ? 24 : 12;

/**
 * Vách sa thạch của ô đất đỏ trên GPU: theo pháp tuyến từng mặt (slope = 1 − n.y) trộn sang màu vách
 * tối, có vân lớp ngang theo độ cao thế giới (fract(y·18 + nhiễu)) xen 3 tông; giữ độ sáng / tối của
 * màu đỉnh (mép lồi sáng, chân vách tối). Chỉ áp cho đỉnh có aHills = 1.
 */
function hillsWalls(m: MeshStandardMaterial) {
  const flatLum = (HILLS_FLAT.r + HILLS_FLAT.g + HILLS_FLAT.b) / 3;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uCliff = { value: HILLS_CLIFF };
    shader.uniforms.uBand0 = { value: WALL_BANDS[0] };
    shader.uniforms.uBand1 = { value: WALL_BANDS[1] };
    shader.uniforms.uBand2 = { value: WALL_BANDS[2] };
    shader.vertexShader = `attribute float aHills;
varying float vHills;
varying vec3 vWPos;
varying vec3 vWNorm;
${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
vHills = aHills;
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNorm = normalize(mat3(modelMatrix) * objectNormal);`,
    );
    shader.fragmentShader = `uniform vec3 uCliff;
uniform vec3 uBand0;
uniform vec3 uBand1;
uniform vec3 uBand2;
varying float vHills;
varying vec3 vWPos;
varying vec3 vWNorm;
${shader.fragmentShader}`.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
if (vHills > 0.5) {
  float slopeW = 1.0 - normalize(vWNorm).y;
  float kW = smoothstep(0.25, 0.55, slopeW);
  if (kW > 0.0) {
    float wob = sin(vWPos.x * 9.0 + vWPos.z * 6.0) * 0.12 + sin(vWPos.x * 23.0 - vWPos.z * 19.0) * 0.05;
    float band = fract(vWPos.y * 18.0 + wob);
    vec3 tone = band < 0.3333 ? uBand0 : band < 0.6667 ? uBand1 : uBand2;
    vec3 wall = mix(uCliff, tone, 0.6);
    float ao = clamp(dot(diffuseColor.rgb, vec3(0.3333)) / ${flatLum.toFixed(5)}, 0.72, 1.12);
    diffuseColor.rgb = mix(diffuseColor.rgb, wall * ao, kW);
  }
}`,
    );
  };
  m.customProgramCacheKey = () => "hillsWalls";
  return m;
}

/** Tấm dốc (bãi cát / vách đá) từ mép ô giáp biển xuống dưới mặt nước. */
function skirt(side: CoastSide, color: string) {
  const { hex, side: i } = side;
  const [ax, az] = hexCorner(hex.x, hex.y, i);
  const [bx, bz] = hexCorner(hex.x, hex.y, (i + 1) % 6);
  const [nx, nz] = sideNormal(i);
  const tx = bx - ax;
  const tz = bz - az;
  const m = SKIRT_OUT * MITER;
  const oa = [
    ax + nx * SKIRT_OUT - tx * m,
    SKIRT_BOTTOM,
    az + nz * SKIRT_OUT - tz * m,
  ];
  const ob = [
    bx + nx * SKIRT_OUT + tx * m,
    SKIRT_BOTTOM,
    bz + nz * SKIRT_OUT + tz * m,
  ];
  const ia = [ax, GROUND_TOP, az];
  const ib = [bx, GROUND_TOP, bz];
  // Mặt phải hướng lên/ra biển: pháp tuyến (ob - ia) × (oa - ia) có y > 0, nếu không thì đảo thứ tự.
  const ux = ob[0] - ia[0];
  const uz = ob[2] - ia[2];
  const vx = oa[0] - ia[0];
  const vz = oa[2] - ia[2];
  const up = uz * vx - ux * vz > 0;
  const tris = up
    ? [...ia, ...ob, ...oa, ...ia, ...ib, ...ob]
    : [...ia, ...oa, ...ob, ...ia, ...ob, ...ib];
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(tris), 3));
  g.computeVertexNormals();
  return colorize(g, color);
}

const SURFACE_R = PLATE_R * 0.985;

/**
 * Mặt ô nổi khối: lục giác chia lưới tam giác (6 quạt × seg² ô nhỏ), độ cao theo terrainHeight.
 * Mỗi điểm lưới có pháp tuyến lấy từ gradient độ cao và màu riêng (4 lớp + nắng giả + mép mềm),
 * các tam giác dùng chung nên bề mặt mượt, không lộ từng mặt phẳng. Mép lưới nằm đúng TILE_TOP.
 */
function terrainSurface(
  hex: CatanHex,
  f: HexFeatures,
  seg: number,
  tint: number,
): BufferGeometry {
  const pal = GROUND[hex.terrain];
  const low = new Color(pal.low).multiplyScalar(tint);
  const high = new Color(pal.high).multiplyScalar(tint);
  const under = new Color(pal.under).multiplyScalar(tint);
  const trail = new Color(pal.trail);
  const rim = new Color(pal.rim).multiplyScalar(tint);
  const top = pal.top ? new Color(pal.top) : null;
  const ns = f.noiseSeed ^ 0x5bd1e995;
  const c = new Color();
  const e = 0.012;
  /** Một điểm lưới: [x, h, z, nx, ny, nz, r, g, b]. */
  const point = (mx: number, mz: number): number[] => {
    const h = terrainHeight(f, mx, mz);
    const gx =
      (terrainHeight(f, mx + e, mz) - terrainHeight(f, mx - e, mz)) / (2 * e);
    const gz =
      (terrainHeight(f, mx, mz + e) - terrainHeight(f, mx, mz - e)) / (2 * e);
    const nl = Math.hypot(gx, 1, gz);
    const nx = -gx / nl;
    const ny = 1 / nl;
    const nz = -gz / nl;
    const slope = Math.hypot(gx, gz);
    if (f.hills) {
      hillsColor(f, mx, mz, h, ny, c, tint);
      c.lerp(rim, smoothstep(0.7, 0.81, hexInner(mx, mz)) * 0.3);
      return [mx, h, mz, nx, ny, nz, c.r, c.g, c.b];
    }
    // Màu 4 lớp: nền theo độ cao → biến thiên nhiễu ±12% → lớp phụ (dốc / mặt nạ) → lối mòn.
    c.copy(low).lerp(high, Math.min(1, Math.max(0, h / f.amp)));
    if (hex.terrain === "FIELDS") {
      const plot = fieldPlot(f, mx, mz);
      c.copy(plot.path ? PLOT_PATH : PLOT_SOIL[plot.kind]).multiplyScalar(tint);
    }
    if (hex.terrain === "DESERT") {
      // Gợn cát vuông góc hướng gió.
      const u = mx * Math.cos(f.dir) + mz * Math.sin(f.dir);
      c.multiplyScalar(
        1 + Math.sin(u * 34 + fbm(ns, mx * 3, mz * 3) * 2) * 0.06,
      );
    }
    c.multiplyScalar(1 + fbm(ns, mx * 6.5, mz * 6.5) * 0.24);
    const patch = smoothstep(0.18, 0.42, fbm(ns + 77, mx * 4.2, mz * 4.2));
    c.lerp(
      under,
      Math.min(0.75, Math.max(smoothstep(0.45, 1.1, slope) * 0.8, patch * 0.3)),
    );
    if (hex.terrain === "MOUNTAINS") {
      // Thung lũng chân núi phủ cỏ xanh loang (nơi rừng mọc), sườn đá vụn cao hơn giữ màu đá.
      const meadow =
        (1 - smoothstep(0.07, 0.17, h)) * (1 - smoothstep(1.5, 3, slope));
      c.lerp(MEADOW, meadow * (0.65 + 0.3 * patch));
    }
    if (f.trail.length && hex.terrain !== "FIELDS") {
      const d = polylineDistance(f.trail, mx, mz);
      c.lerp(trail, (1 - smoothstep(TRAIL_W * 0.35, TRAIL_W * 0.6, d)) * 0.8);
    }
    if (f.river.length || f.ponds.length) {
      const d = riverDistance(f, mx, mz);
      c.lerp(RIVER_BANK, 1 - smoothstep(0.04, 0.09, d));
    }
    if (f.pit) {
      // Bậc thang mỏ lộ thiên: mặt bậc sáng dần ra ngoài, mép bậc (vách ngắn) sẫm hẳn để đọc rõ từng bậc.
      const d = Math.hypot(mx - f.pit.x, mz - f.pit.z) / f.pit.r;
      if (d < 1.04) {
        const t = Math.max(0, 1 - d) * 3;
        const fr = t - Math.floor(t);
        const ledge = PIT_FLOOR.clone().multiplyScalar(
          1.25 - Math.min(3, Math.floor(t)) * 0.17,
        );
        c.lerp(fr > 0.72 || d > 0.97 ? PIT_WALL : ledge, 0.9);
      }
    } else if (h < -0.008)
      c.lerp(slope > 0.9 ? PIT_WALL : PIT_FLOOR, Math.min(1, -h / 0.04) * 0.85);
    if (top) {
      // Tuyết: phủ phần cao của dãy núi, đường tuyết lượn theo nhiễu, mỏng dần trên vách quá dốc
      // nên để lộ các vệt đá và rãnh tuyết chảy xuống.
      const line = 0.5 + fbm(ns + 3, mx * 5, mz * 5) * 0.12;
      c.lerp(
        top,
        smoothstep(line, line + 0.12, h / f.amp) *
          (1 - smoothstep(1.8, 3.2, slope) * 0.7),
      );
    }
    // Mép ô pha dần sang tông trung tính để ranh giới giữa các ô mềm hơn.
    c.lerp(rim, smoothstep(0.66, 0.81, hexInner(mx, mz)) * 0.45);
    // Chiếu sáng giả: sườn quay về mặt trời sáng hơn ~8%, sườn khuất tối hơn ~10%.
    const lit = nx * SUN[0] + ny * SUN[1] + nz * SUN[2] - SUN[1];
    c.multiplyScalar(1 + Math.max(-0.1, Math.min(0.08, lit * 0.35)));
    return [mx, h, mz, nx, ny, nz, c.r, c.g, c.b];
  };
  const flat = !!f.hills;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const corners = [0, 1, 2, 3, 4, 5].map((i) => hexCorner(0, 0, i, SURFACE_R));
  for (let i = 0; i < 6; i++) {
    const [ax, az] = corners[i];
    const [bx, bz] = corners[(i + 1) % 6];
    const grid: number[][][] = [];
    for (let a = 0; a <= seg; a++) {
      grid[a] = [];
      for (let b = 0; b <= seg - a; b++)
        grid[a][b] = point((ax * a + bx * b) / seg, (az * a + bz * b) / seg);
    }
    const tri = (p: number[], q: number[], r: number[]) => {
      // Quay mặt lên: kiểm tra thành phần y của tích có hướng.
      const ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
      const vs = ny > 0 ? [p, q, r] : [p, r, q];
      // Đất đỏ: flat shading (pháp tuyến từng mặt) cho vách và bậc sắc cạnh.
      let fn: number[] | null = null;
      if (flat) {
        const [a, b, cc] = vs;
        const ux = b[0] - a[0];
        const uy = b[1] - a[1];
        const uz = b[2] - a[2];
        const vx = cc[0] - a[0];
        const vy = cc[1] - a[1];
        const vz = cc[2] - a[2];
        const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        fn = n[1] < 0 ? n.map((x) => -x / l) : n.map((x) => x / l);
      }
      for (const v of vs) {
        pos.push(hex.x + v[0], TILE_TOP + v[1], hex.y + v[2]);
        nor.push(...(fn ?? [v[3], v[4], v[5]]));
        col.push(v[6], v[7], v[8]);
      }
    };
    for (let a = 0; a < seg; a++)
      for (let b = 0; b < seg - a; b++) {
        tri(grid[a][b], grid[a + 1][b], grid[a][b + 1]);
        if (a + b + 2 <= seg)
          tri(grid[a + 1][b], grid[a + 1][b + 1], grid[a][b + 1]);
      }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute(
    "aHills",
    new BufferAttribute(new Float32Array(pos.length / 3).fill(flat ? 1 : 0), 1),
  );
  return g;
}

/** Khung đảo: mỗi ô là khối đất dày, mặt địa hình nổi khối; ô giáp biển có bãi cát hoặc vách đá. */
export function IslandBase({
  geo,
  field,
  segments,
}: {
  geo: BoardGeometry;
  field: TerrainField;
  /** Số lần chia mỗi cạnh quạt của lưới mặt ô (theo mức đồ hoạ). */
  segments: number;
}) {
  const geometry = useDisposable(() => {
    const parts: BufferGeometry[] = [];
    const surfaces: BufferGeometry[] = [];
    for (const hex of geo.hexes) {
      const rng = tileRng(field.seed, `base:${hex.id}`);
      const rocky = hex.terrain === "MOUNTAINS";
      const base = new CylinderGeometry(
        1,
        1,
        GROUND_TOP - BOTTOM,
        6,
        1,
        true,
      ).toNonIndexed();
      base.translate(hex.x, (GROUND_TOP + BOTTOM) / 2, hex.y);
      parts.push(colorize(base, rocky ? ROCK : SAND));
      // Nắp khối nền chỉ là vành ngoài (rãnh giữa các ô): bên trong để trống cho địa hình lõm sâu
      // hơn mặt nền (hố khai thác) mà không bị nắp che.
      parts.push(darkenTop(colorize(baseRim(hex.x, hex.y), SAND)));
      // Thành mặt ô (không nắp): mặt trên là lưới địa hình.
      const plate = new CylinderGeometry(
        SURFACE_R,
        PLATE_R,
        TILE_TOP - 0.2,
        6,
        4,
        true,
      ).toNonIndexed();
      plate.translate(hex.x, (TILE_TOP + 0.2) / 2, hex.y);
      const tint = between(rng, 0.95, 1.05);
      const c = new Color(GROUND[hex.terrain].low).multiplyScalar(tint * 0.92);
      parts.push(
        strataWall(colorize(plate, `#${c.getHexString()}`, rng), hex.terrain),
      );
      // Núi cần lưới dày hơn để sống núi và rãnh dốc sắc nét.
      const seg =
        hex.terrain === "MOUNTAINS"
          ? Math.round(segments * 1.5)
          : hex.terrain === "HILLS"
            ? hillsRings(segments)
            : segments;
      surfaces.push(terrainSurface(hex, field.feature(hex), seg, tint));
    }
    for (const side of geo.coast)
      parts.push(skirt(side, side.hex.terrain === "MOUNTAINS" ? ROCK : SAND));
    parts.forEach((p) => p.deleteAttribute("uv"));
    const merged = mergeGeometries(parts, false) ?? new BufferGeometry();
    parts.forEach((p) => p.dispose());
    merged.computeVertexNormals();
    const ground = mergeGeometries(surfaces, false) ?? new BufferGeometry();
    surfaces.forEach((p) => p.dispose());
    return {
      base: merged,
      ground,
      dispose: () => {
        merged.dispose();
        ground.dispose();
      },
    };
  }, [geo, field, segments]);
  const material = useDisposable(
    () =>
      new Bag({
        // Khối nền lục giác giữ mặt phẳng (cạnh thẳng), mặt đất đổ bóng mượt.
        base: new MeshStandardMaterial({
          vertexColors: true,
          flatShading: true,
          roughness: 0.95,
          metalness: 0,
        }),
        ground: hillsWalls(
          new MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.92,
            metalness: 0,
          }),
        ),
      }),
    [],
  );
  return (
    <>
      <mesh
        geometry={geometry.base}
        material={material.items.base}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        geometry={geometry.ground}
        material={material.items.ground}
        castShadow
        receiveShadow
        dispose={null}
      />
    </>
  );
}

const FOAM_IN = 0.17;
const FOAM_OUT = 0.55;

/** Dải bọt sóng chạy quanh đường bờ: mesh dọc các cạnh giáp biển, shader nhiễu động. */
export function Shoreline({ geo }: { geo: BoardGeometry }) {
  const geometry = useDisposable(() => {
    const pos: number[] = [];
    const across: number[] = [];
    const y = 0.035;
    for (const { hex, side } of geo.coast) {
      const [ax, az] = hexCorner(hex.x, hex.y, side);
      const [bx, bz] = hexCorner(hex.x, hex.y, (side + 1) % 6);
      const [nx, nz] = sideNormal(side);
      const tx = bx - ax;
      const tz = bz - az;
      const p = (d: number, end: 0 | 1) => {
        const m = d * MITER * (end ? 1 : -1);
        const cx = end ? bx : ax;
        const cz = end ? bz : az;
        return [cx + nx * d + tx * m, y, cz + nz * d + tz * m];
      };
      const ia = p(FOAM_IN, 0);
      const ib = p(FOAM_IN, 1);
      const oa = p(FOAM_OUT, 0);
      const ob = p(FOAM_OUT, 1);
      pos.push(...ia, ...ob, ...oa, ...ia, ...ib, ...ob);
      across.push(0, 1, 1, 0, 0, 1);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("across", new BufferAttribute(new Float32Array(across), 1));
    return g;
  }, [geo]);
  const material = useDisposable(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        fog: true,
        uniforms: UniformsUtils.merge([
          UniformsLib.fog,
          { uTime: { value: 0 } },
        ]),
        vertexShader: /* glsl */ `
attribute float across;
varying float vV;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vV = across;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
        fragmentShader: /* glsl */ `
uniform float uTime;
varying float vV;
varying vec3 vWorld;
#include <fog_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  float n = noise(vWorld.xz * 6.0 + vec2(uTime * 0.35, -uTime * 0.2));
  float m = noise(vWorld.xz * 14.0 - uTime * 0.6);
  float wave = 0.5 + 0.5 * sin(vV * 10.0 - uTime * 2.0 + n * 3.0);
  float edge = smoothstep(0.0, 0.12, vV) * (1.0 - smoothstep(0.35, 1.0, vV));
  float a = edge * smoothstep(0.5, 0.9, wave * 0.65 + n * 0.35 + m * 0.2);
  a += (1.0 - smoothstep(0.0, 0.22, vV)) * 0.55 * (0.6 + 0.4 * m);
  gl_FragColor = vec4(vec3(0.97, 0.99, 1.0), clamp(a, 0.0, 1.0) * 0.85);
  #include <fog_fragment>
}`,
      }),
    [],
  );
  useFrame(() => {
    material.uniforms.uTime.value = CLOCK.value;
  });
  return (
    <mesh
      geometry={geometry}
      material={material}
      renderOrder={2}
      dispose={null}
    />
  );
}
