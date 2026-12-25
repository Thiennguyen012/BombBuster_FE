"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  type InstancedMesh,
  type Material,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  Vector4,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CatanHex } from "../../../../lib/games/catan/types";
import type { TerrainField } from "../../../../lib/games/catan/3d/terrain";
import { WIND_GLSL } from "../../../../lib/games/catan/3d/wind";

/**
 * Lớp chỉ camera bóng đổ nhìn thấy (SkyLights bật lớp này cho camera của đèn mặt trời): vật chỉ để
 * đổ bóng (như khối mây vô hình) không tốn lượt vẽ ở lượt vẽ chính.
 */
export const SHADOW_LAYER = 1;

/** Đánh dấu (userData) vật vẫn được vẽ khi bảng đo hiệu năng thử "Chỉ còn biển". */
export const PERF_KEEP = "perfKeep";

/** Đồng hồ chung cho gió / nước / hiệu ứng (giây), cập nhật mỗi khung bởi <SceneClock>. */
export const CLOCK = { value: 0 };

/**
 * Cú đáp đất gần nhất của Kẻ cướp: (x, z thế giới, thời điểm theo CLOCK, độ mạnh). Cây, cỏ giật nảy
 * (shader gió), cừu bỏ chạy ra xa điểm đáp.
 */
export const IMPACT = { value: new Vector4(0, 0, -100, 0) };

/** Cừu / vật thể ở (x, z) bị dọa ở thời điểm t: độ dời ra xa điểm đáp, độ nảy, mức đang chạy. */
export function impactScare(
  x: number,
  z: number,
  t: number,
): { dx: number; dz: number; hop: number; run: number } | null {
  const imp = IMPACT.value;
  const k = t - imp.z;
  if (imp.w <= 0 || k <= 0 || k > 7) return null;
  const ox = x - imp.x;
  const oz = z - imp.y;
  const d = Math.hypot(ox, oz);
  if (d > 0.9 || d < 1e-4) return null;
  const go = Math.min(1, k / 0.7);
  // Chạy ra ~0,2 rồi vài giây sau thong thả quay lại đàn.
  const back = Math.min(1, Math.max(0, (k - 3) / 4));
  const away = 0.2 * (1 - (go - 1) ** 2) * (1 - back * back * (3 - 2 * back));
  return {
    dx: (ox / d) * away,
    dz: (oz / d) * away,
    hop: Math.abs(Math.sin(k * 14)) * 0.02 * (1 - go),
    run: go < 1 ? 1 : 0,
  };
}

/** Tạo một tài nguyên GPU theo deps và dispose() khi đổi deps hoặc rời ván. */
export function useDisposable<T extends { dispose: () => void }>(
  factory: () => T,
  deps: React.DependencyList,
): T {
  // Hook dùng chung: deps do nơi gọi truyền vào.
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/use-memo
  const value = useMemo(factory, deps);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

/** Dispose một nhóm tài nguyên (vật liệu / hình khối) cùng lúc. */
export class Bag<T extends Record<string, { dispose: () => void }>> {
  constructor(public items: T) {}
  dispose() {
    Object.values(this.items).forEach((i) => i.dispose());
  }
}

export const std = (
  color: string,
  extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {},
) =>
  new MeshStandardMaterial({
    color,
    roughness: 0.85,
    metalness: 0,
    // Đổ bóng mượt: tránh cảm giác "lộ đa giác" của low-poly mặt phẳng.
    flatShading: false,
    ...extra,
  });

/** Props chung của cảnh một loại địa hình. */
export type TileProps = {
  hexes: CatanHex[];
  seed: number;
  field: TerrainField;
};

/**
 * Uốn theo gió chung (lib/games/catan/3d/wind.ts) trong vertex shader: đỉnh càng cao (y cục bộ) càng
 * nghiêng theo hướng gió, mạnh lên khi dải gió giật đi qua. Độ lệch tính theo hướng thế giới rồi đổi
 * về toạ độ cục bộ của instance, nên cây xoay hướng nào cũng nghiêng cùng một phía.
 */
export function withSway<M extends Material>(material: M, strength: number): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = CLOCK;
    shader.uniforms.uImpact = IMPACT;
    shader.vertexShader =
      `uniform float uWind;\nuniform vec4 uImpact;\n${WIND_GLSL}\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
#ifdef USE_INSTANCING
  mat4 windM = modelMatrix * instanceMatrix;
#else
  mat4 windM = modelMatrix;
#endif
  float windS = sqrt(max(dot(windM[0].xyz, windM[0].xyz), 1e-6));
  float windH = max(position.y, 0.0);
  vec2 windW = windBend(windM[3].xz, uWind, windH * ${strength.toFixed(3)});
  vec3 windL = transpose(mat3(windM)) * vec3(windW.x, 0.0, windW.y) / windS;
  transformed += windL;
  transformed.y -= dot(windL.xz, windL.xz) * 0.6 / max(windH, 0.04);
  // Kẻ cướp đáp đất gần đây: cả cây / bụi cỏ giật nảy lên rồi rơi lại.
  float impK = (uWind - uImpact.z) / 0.6;
  if (impK > 0.0 && impK < 1.0) {
    float impF = (1.0 - smoothstep(0.25, 0.95, distance(windM[3].xz, uImpact.xy))) * uImpact.w;
    transformed.y += abs(sin(impK * 6.2832)) * (1.0 - impK) * 0.035 * impF / windS;
  }`,
      );
  };
  material.customProgramCacheKey = () => `wind${strength}`;
  return material;
}

/** Gộp nhiều khối thành một, tô màu từng phần (vertex color) để vẽ bằng 1 vật liệu. */
export function mergeColored(
  parts: { geometry: BufferGeometry; color: string }[],
): BufferGeometry {
  const prepared = parts.map(({ geometry, color }) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    g.deleteAttribute("uv");
    const c = new Color(color);
    const n = g.getAttribute("position").count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new BufferAttribute(colors, 3));
    return g;
  });
  const merged = mergeGeometries(prepared, false) ?? new BufferGeometry();
  prepared.forEach((g) => g.dispose());
  // Giữ pháp tuyến mượt của từng khối gốc (tính lại trên hình không chỉ mục sẽ thành mặt phẳng).
  if (!merged.getAttribute("normal")) merged.computeVertexNormals();
  return merged;
}

export type Placement = {
  p: [number, number, number];
  /** Góc xoay quanh trục đứng. */
  ry?: number;
  /** Nghiêng (x, z). */
  rx?: number;
  rz?: number;
  s?: number | [number, number, number];
};

const tmpObj = new Object3D();

export function placementMatrix(item: Placement, out = new Matrix4()) {
  tmpObj.position.set(...item.p);
  tmpObj.rotation.set(item.rx ?? 0, item.ry ?? 0, item.rz ?? 0);
  const s = item.s ?? 1;
  if (typeof s === "number") tmpObj.scale.setScalar(s);
  else tmpObj.scale.set(...s);
  tmpObj.updateMatrix();
  return out.copy(tmpObj.matrix);
}

/** Một InstancedMesh vẽ nhiều bản sao của cùng khối. */
export function Instances({
  geometry,
  material,
  items,
  castShadow = true,
  receiveShadow = false,
  meshRef,
  colors,
}: {
  geometry: BufferGeometry;
  material: Material;
  items: readonly Placement[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  meshRef?: React.RefObject<InstancedMesh | null>;
  /** Màu riêng từng instance (nhân với màu vật liệu / vertex color). */
  colors?: readonly string[];
}) {
  const own = useRef<InstancedMesh>(null);
  const ref = meshRef ?? own;
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4();
    items.forEach((item, i) => mesh.setMatrixAt(i, placementMatrix(item, m)));
    mesh.instanceMatrix.needsUpdate = true;
    if (colors) {
      const c = new Color();
      colors.forEach((hex, i) => mesh.setColorAt(i, c.set(hex)));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
  }, [items, ref, colors]);
  if (items.length === 0) return null;
  return (
    <instancedMesh
      key={items.length}
      ref={ref}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      dispose={null}
    />
  );
}

/** Rải điểm ngẫu nhiên (có seed) trong ô, tránh tâm (thẻ số) và mép (đường, nhà). */
export function scatter(
  rng: () => number,
  count: number,
  {
    minR = 0.36,
    maxR = 0.7,
    gap = 0.13,
    avoid = [],
    reject,
  }: {
    minR?: number;
    maxR?: number;
    gap?: number;
    avoid?: { x: number; z: number; r: number }[];
    /** Loại bỏ điểm (toạ độ cục bộ) không hợp lệ: lòng sông, hố mỏ… */
    reject?: (x: number, z: number) => boolean;
  } = {},
): [number, number][] {
  const out: [number, number][] = [];
  for (let tries = 0; out.length < count && tries < count * 40; tries++) {
    const r = Math.sqrt(minR * minR + (maxR * maxR - minR * minR) * rng());
    const a = rng() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // Giữ trong lục giác (bán kính trong 0.82 tính tới cạnh).
    if (!insideHex(x, z, 0.8)) continue;
    if (out.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < gap)) continue;
    if (avoid.some((c) => Math.hypot(c.x - x, c.z - z) < c.r)) continue;
    if (reject?.(x, z)) continue;
    out.push([x, z]);
  }
  return out;
}

/** Điểm (x, z) nằm trong ô đầu nhọn có bán kính trong `inner` (tâm tới cạnh). */
export function insideHex(x: number, z: number, inner: number): boolean {
  for (let i = 0; i < 6; i++) {
    const a = (60 * i * Math.PI) / 180;
    if (x * Math.cos(a) + z * Math.sin(a) > inner) return false;
  }
  return true;
}

/** Số lượng theo mật độ đồ hoạ, ít nhất `min`. */
export const dense = (n: number, density: number, min = 1) =>
  Math.max(min, Math.round(n * density));

/** Màu sáng hơn / tối hơn (hệ số nhân). */
export const shade = (hex: string, k: number) => {
  const c = new Color(hex);
  c.r = Math.min(1, c.r * k);
  c.g = Math.min(1, c.g * k);
  c.b = Math.min(1, c.b * k);
  return `#${c.getHexString()}`;
};
