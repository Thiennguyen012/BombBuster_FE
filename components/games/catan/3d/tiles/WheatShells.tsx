"use client";

import React from "react";
import {
  BufferAttribute,
  Color,
  DataTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  NearestFilter,
  RGBAFormat,
} from "three";
import type { CatanHex } from "../../../../../lib/games/catan/types";
import {
  type FieldPlot,
  type TerrainField,
  fieldPlot,
} from "../../../../../lib/games/catan/3d/terrain";
import { WIND_GLSL } from "../../../../../lib/games/catan/3d/wind";
import { Bag, CLOCK, insideHex, std, useDisposable } from "../common";

/** Chiều cao thảm lúa (đơn vị thế giới) ở thửa lúa chín. */
export const WHEAT_H = 0.075;
/** Màu lúa theo loại thửa (FieldPlot.kind): chín vàng, vàng nhạt, lúa non, gốc rạ. */
export const PLOT_WHEAT: Record<FieldPlot["kind"], string> = {
  0: "#e2a634",
  1: "#ebcf78",
  2: "#8cbf4a",
  3: "#b89257",
};
/** Khoảng phải chừa trống (cối xay, bù nhìn), toạ độ cục bộ của ô. */
export type Clearing = { x: number; z: number; r: number };
export type ShellHex = { hex: CatanHex; clear: Clearing[] };

const EXTENT = 0.88;

/**
 * Bản đồ thửa của một ô (cục bộ [-EXTENT, EXTENT]²): RGB = màu lúa (tuyến tính), A = mã thửa
 * (0 = không có lúa: bờ ruộng / chỗ trống / ngoài ô; còn lại = 1 + loại + 4 × hướng chải, chia 16).
 */
function plotTexture(
  field: TerrainField,
  sh: ShellHex,
  size: number,
): DataTexture {
  const f = field.feature(sh.hex);
  const data = new Uint8Array(size * size * 4);
  const cols = ([0, 1, 2, 3] as const).map((k) => new Color(PLOT_WHEAT[k]));
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size) * 2 * EXTENT - EXTENT;
      const z = ((j + 0.5) / size) * 2 * EXTENT - EXTENT;
      const o = (j * size + i) * 4;
      if (!insideHex(x, z, 0.78) || Math.hypot(x, z) < 0.18) continue;
      if (sh.clear.some((c) => Math.hypot(c.x - x, c.z - z) < c.r)) continue;
      const plot = fieldPlot(f, x, z);
      if (plot.path) continue;
      const c = cols[plot.kind];
      data[o] = Math.round(c.r * 255);
      data[o + 1] = Math.round(c.g * 255);
      data[o + 2] = Math.round(c.b * 255);
      data[o + 3] = Math.round(((1 + plot.kind + 4 * plot.brush) / 16) * 255);
    }
  const tex = new DataTexture(data, size, size, RGBAFormat);
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Lưới mặt ruộng bám địa hình (toạ độ thế giới), chỉ giữ các ô lưới chạm vào phần trồng lúa. */
function shellGeometry(
  field: TerrainField,
  hex: CatanHex,
  seg: number,
  layers: number,
): InstancedBufferGeometry {
  const n = seg + 1;
  const pos = new Float32Array(n * n * 3);
  const uv = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i / seg) * 2 * EXTENT - EXTENT;
      const z = (j / seg) * 2 * EXTENT - EXTENT;
      const k = j * n + i;
      pos[k * 3] = hex.x + x;
      pos[k * 3 + 1] = field.y(hex, hex.x + x, hex.y + z) + 0.002;
      pos[k * 3 + 2] = hex.y + z;
      uv[k * 2] = i / seg;
      uv[k * 2 + 1] = j / seg;
    }
  const index: number[] = [];
  const cell = (2 * EXTENT) / seg;
  for (let j = 0; j < seg; j++)
    for (let i = 0; i < seg; i++) {
      const cx = ((i + 0.5) / seg) * 2 * EXTENT - EXTENT;
      const cz = ((j + 0.5) / seg) * 2 * EXTENT - EXTENT;
      if (!insideHex(cx, cz, 0.78 + cell)) continue;
      const a = j * n + i;
      index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  g.setAttribute(
    "aLayer",
    new InstancedBufferAttribute(
      Float32Array.from({ length: layers }, (_, k) => (k + 1) / layers),
      1,
    ),
  );
  g.instanceCount = layers;
  return g;
}

/**
 * Vật liệu thảm lúa (shell texturing): mỗi lớp là một bản sao mặt ruộng nâng dần lên; fragment shader
 * giữ lại những điểm thuộc "cọng lúa" còn cao hơn lớp đó nên nhìn gần thấy từng cọng nhọn ngả theo
 * hướng chải, nhìn xa thành thảm dày. Hàng lúa và rãnh luống chạy theo hướng chải riêng của từng thửa.
 * Gốc cọng sẫm (che khuất lẫn nhau), ngọn sáng; lớp trên lắc theo gió chung.
 */
function shellMaterial(plots: DataTexture, dir: number) {
  const m = std("#ffffff", { roughness: 0.9 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = CLOCK;
    shader.uniforms.uPlots = { value: plots };
    shader.uniforms.uDir = { value: dir };
    shader.uniforms.uWheatH = { value: WHEAT_H };
    shader.vertexShader = `attribute float aLayer;
uniform float uWind;
uniform float uWheatH;
varying float vLayer;
varying vec2 vWorld;
varying vec2 vPlotUv;
${WIND_GLSL}
${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
vLayer = aLayer;
vWorld = position.xz;
vPlotUv = uv;
transformed.y += aLayer * uWheatH;
transformed.xz += windBend(position.xz, uWind, 0.016) * aLayer * aLayer;`,
    );
    shader.fragmentShader = `uniform sampler2D uPlots;
uniform float uDir;
varying float vLayer;
varying vec2 vWorld;
varying vec2 vPlotUv;
float wheatHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
${shader.fragmentShader}`.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
vec4 plot = texture2D(uPlots, vPlotUv);
float code = floor(plot.a * 16.0 + 0.5);
if (code < 0.5) discard;
float kind = mod(code - 1.0, 4.0);
float brush = floor((code - 1.0) / 4.0);
float ang = uDir + (brush == 1.0 ? 1.5708 : brush == 2.0 ? 0.7854 : brush == 3.0 ? -0.7854 : 0.0);
vec2 bd = vec2(cos(ang), sin(ang));
vec2 q = vec2(dot(vWorld, bd), dot(vWorld, vec2(-bd.y, bd.x)));
float hk = kind == 0.0 ? 1.0 : kind == 1.0 ? 0.9 : kind == 2.0 ? 0.62 : 0.2;
// Hàng lúa và rãnh luống vuông góc hướng chải.
float row = fract(q.y / 0.036);
float furrow = smoothstep(0.3, 0.47, abs(row - 0.5));
// Cọng lúa: mỗi ô lưới nhỏ một cọng, ngả dần theo hướng chải khi lên cao.
vec2 cp = q / 0.0085;
cp.x += vLayer * vLayer * 1.4;
vec2 cell = floor(cp);
float hs = wheatHash(cell);
float sh = hk * (0.6 + 0.4 * hs) * (1.0 - furrow * 0.7);
float r = length(fract(cp) - 0.5);
float keepStrand = (vLayer <= sh && r < 0.5 * (1.0 - vLayer / max(sh, 0.001)) + 0.2) ? 1.0 : 0.0;
// Xa quá một cọng/điểm ảnh: chuyển sang thảm đặc theo độ cao trung bình để không lấm tấm.
float keepCarpet = vLayer <= hk * 0.8 * (1.0 - furrow * 0.7) ? 1.0 : 0.0;
float far = smoothstep(0.6, 1.4, fwidth(cp.x));
if (mix(keepStrand, keepCarpet, far) < 0.5) discard;
float ao = 0.42 + 0.58 * smoothstep(0.0, 1.0, vLayer / max(hk, 0.05));
diffuseColor.rgb = plot.rgb * ao * (0.9 + 0.2 * mix(hs, 0.5, far));`,
    );
  };
  m.customProgramCacheKey = () => "wheatShells";
  return m;
}

/** Thảm lúa của các ô ruộng: một draw call mỗi ô, số lớp theo mức chất lượng. */
export default function WheatShells({
  items,
  field,
  layers,
  seg,
  texSize,
}: {
  items: ShellHex[];
  field: TerrainField;
  layers: number;
  seg: number;
  texSize: number;
}) {
  const kit = useDisposable(
    () =>
      new Bag(
        Object.fromEntries(
          items.flatMap((sh, i) => {
            const tex = plotTexture(field, sh, texSize);
            return [
              [`t${i}`, tex],
              [`g${i}`, shellGeometry(field, sh.hex, seg, layers)],
              [`m${i}`, shellMaterial(tex, field.feature(sh.hex).dir)],
            ];
          }),
        ) as Record<string, { dispose: () => void }>,
      ),
    [items, field, layers, seg, texSize],
  );
  return (
    <>
      {items.map((sh, i) => (
        <mesh
          key={sh.hex.id}
          geometry={kit.items[`g${i}`] as InstancedBufferGeometry}
          material={kit.items[`m${i}`] as ReturnType<typeof shellMaterial>}
          frustumCulled={false}
          receiveShadow
        />
      ))}
    </>
  );
}
