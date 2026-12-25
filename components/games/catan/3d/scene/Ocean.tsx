"use client";

import React, { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  Color,
  DataTexture,
  LinearFilter,
  Matrix4,
  Mesh,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector4,
} from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { gerstnerGlsl } from "../../../../../lib/games/catan/3d/gerstner";
import type { BoardGeometry } from "../../../../../lib/games/catan/3d/toWorld";
import type { CatanHex } from "../../../../../lib/games/catan/types";
import { CLOCK, PERF_KEEP } from "../common";
import { useQuality } from "../quality/QualityContext";
import { SKY_COLOR, SUN_DIR } from "./SkyLights";

/** Khoảng cách (đơn vị bàn) ứng với "biển sâu hẳn" trong bản đồ khoảng cách tới bờ. */
const SHORE_RANGE = 6;
const SHORE_RES = 128;

/** SDF lục giác đầu nhọn có bán kính trong r (tâm tới cạnh). */
function hexSdf(px: number, py: number, r: number) {
  // Đổi trục để dùng công thức lục giác đầu bằng (iq).
  let x = Math.abs(py);
  let y = Math.abs(px);
  const kx = -0.866025404;
  const ky = 0.5;
  const kz = 0.577350269;
  const d = 2 * Math.min(kx * x + ky * y, 0);
  x -= d * kx;
  y -= d * ky;
  x -= Math.max(-kz * r, Math.min(kz * r, x));
  y -= r;
  return Math.hypot(x, y) * Math.sign(y);
}

/** Bản đồ khoảng cách tới bờ (0 = sát bờ, 1 = xa), để tô màu nước theo độ sâu. */
function shoreTexture(hexes: readonly CatanHex[], rect: Vector4) {
  const data = new Uint8Array(SHORE_RES * SHORE_RES * 4);
  for (let j = 0; j < SHORE_RES; j++) {
    for (let i = 0; i < SHORE_RES; i++) {
      const x = rect.x + ((i + 0.5) / SHORE_RES) * rect.z;
      const z = rect.y + ((j + 0.5) / SHORE_RES) * rect.w;
      let d = Infinity;
      for (const h of hexes)
        d = Math.min(d, hexSdf(x - h.x, z - h.y, 0.866 + 0.2));
      const v = Math.max(0, Math.min(1, d / SHORE_RANGE));
      const o = (j * SHORE_RES + i) * 4;
      data[o] = Math.round(v * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new DataTexture(data, SHORE_RES, SHORE_RES, RGBAFormat);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const VERTEX = /* glsl */ `
uniform float uTime;
uniform float uWave;
uniform mat4 textureMatrix;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec4 vUvR;
#include <fog_pars_vertex>
${gerstnerGlsl()}
void main() {
  // Mặt phẳng nằm trong XY cục bộ, xoay -90° quanh X: thế giới (x, z) = (x, -y) cục bộ + tâm tấm nước.
  // Sóng tính theo toạ độ thế giới để khớp với thuyền (waveSample trên CPU) dù đảo không ở gốc toạ độ.
  vec2 p = (modelMatrix * vec4(position, 1.0)).xz;
  vec3 off; vec3 n;
  gerstner(p, uTime, off, n);
  off *= uWave;
  n = normalize(mix(vec3(0.0, 1.0, 0.0), n, uWave));
  vec3 local = vec3(position.x + off.x, position.y - off.z, off.y);
  vec4 world = modelMatrix * vec4(local, 1.0);
  vWorld = world.xyz;
  vNormalW = n;
  vUvR = textureMatrix * vec4(local, 1.0);
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D uShore;
uniform vec4 uShoreRect;
uniform vec3 color;
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uFar;
uniform vec3 uSky;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uTime;
uniform float uReflect;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec4 vUvR;
#include <fog_pars_fragment>

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  vec2 q = vWorld.xz;
  // Gợn nhỏ: pháp tuyến nhiễu động theo thời gian (có cả ở mức Thấp, khi không có sóng hình học).
  float n1 = noise(q * 2.2 + vec2(uTime * 0.31, uTime * 0.17));
  float n2 = noise(q * 2.2 + vec2(0.37, 0.0) + vec2(uTime * 0.31, uTime * 0.17));
  float n3 = noise(q * 2.2 + vec2(0.0, 0.37) + vec2(uTime * 0.31, uTime * 0.17));
  float m1 = noise(q * 5.3 - vec2(uTime * 0.23, uTime * 0.41));
  float m2 = noise(q * 5.3 + vec2(0.21, 0.0) - vec2(uTime * 0.23, uTime * 0.41));
  float m3 = noise(q * 5.3 + vec2(0.0, 0.21) - vec2(uTime * 0.23, uTime * 0.41));
  float k1 = noise(q * 12.0 + vec2(uTime * 0.6, -uTime * 0.45));
  float k2 = noise(q * 12.0 + vec2(0.09, 0.0) + vec2(uTime * 0.6, -uTime * 0.45));
  float k3 = noise(q * 12.0 + vec2(0.0, 0.09) + vec2(uTime * 0.6, -uTime * 0.45));
  vec3 N = normalize(
    vNormalW +
    vec3(n1 - n2 + (m1 - m2) * 0.7 + (k1 - k2) * 0.45, 0.0, n1 - n3 + (m1 - m3) * 0.7 + (k1 - k3) * 0.45) * 0.55
  );

  vec2 suv = (vWorld.xz - uShoreRect.xy) / uShoreRect.zw;
  float shore = 1.0;
  if (suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0) shore = texture2D(uShore, suv).r;
  vec3 water = mix(uShallow, uMid, smoothstep(0.0, 0.07, shore));
  water = mix(water, uDeep, smoothstep(0.07, 0.35, shore));
  water = mix(water, uFar, smoothstep(0.35, 1.0, shore));
  // Vùng màu loang (dòng chảy, đáy nông sâu khác nhau) để biển không một màu phẳng.
  float patchN = noise(q * 0.55 + vec2(uTime * 0.02, 0.0)) * 0.65 + noise(q * 1.6 - uTime * 0.03) * 0.35;
  water *= 0.88 + 0.24 * patchN;
  // Vân sáng (caustic giả) ở vùng nước nông.
  float caus = abs(sin((q.x + n1 * 0.6) * 9.0 + uTime * 0.8) * sin((q.y + m1 * 0.6) * 9.0 - uTime * 0.6));
  water += vec3(0.1, 0.14, 0.12) * pow(caus, 6.0) * (1.0 - smoothstep(0.0, 0.12, shore));

  float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 refl = uSky;
  if (uReflect > 0.5) {
    vec4 uvr = vUvR;
    uvr.xy += N.xz * 0.08 * uvr.w;
    refl = mix(uSky, texture2DProj(tDiffuse, uvr).rgb, 0.8);
  }
  vec3 col = mix(water, refl, clamp(0.06 + fres * 0.85, 0.0, 1.0));

  // Lấp lánh nắng: vệt specular theo hướng mặt trời.
  vec3 H = normalize(uSunDir + V);
  float nh = max(dot(N, H), 0.0);
  col += uSunColor * (pow(nh, 260.0) * 2.4 + pow(nh, 48.0) * 0.18 + pow(nh, 10.0) * 0.05);
  // Ánh bóng bầu trời trên đỉnh gợn quay về phía camera và đốm lấp lánh rải rác khắp mặt biển.
  float gloss = pow(max(dot(reflect(-V, N), vec3(0.0, 1.0, 0.0)), 0.0), 3.0);
  col += uSky * gloss * 0.08 * (0.5 + k1);
  float glint = smoothstep(0.975, 0.995, noise(q * 26.0 + vec2(uTime * 0.9, uTime * 0.7))) * pow(nh, 24.0);
  col += uSunColor * glint * 0.8;

  // Bọt mỏng sát bờ.
  float foam = smoothstep(0.03, 0.0, shore - 0.012 * noise(q * 7.0 + uTime));
  col = mix(col, vec3(0.95), foam * 0.55 * (0.6 + 0.4 * noise(q * 13.0 - uTime * 0.8)));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

function makeUniforms(shore: DataTexture, rect: Vector4) {
  return UniformsUtils.merge([
    UniformsLib.fog,
    {
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      color: { value: new Color("#ffffff") },
      uShore: { value: shore },
      uShoreRect: { value: rect },
      uShallow: { value: new Color("#63dccf") },
      uMid: { value: new Color("#5fb2de") },
      uDeep: { value: new Color("#2f77a6") },
      uFar: { value: new Color("#225f8e") },
      uSky: { value: new Color(SKY_COLOR) },
      uSunDir: { value: SUN_DIR.clone() },
      uSunColor: { value: new Color("#fff1cf") },
      uTime: { value: 0 },
      uWave: { value: 1 },
      uReflect: { value: 0 },
    },
  ]);
}

/**
 * Đại dương: mặt phẳng rộng ~8 lần đường kính đảo. Mức Thấp: phẳng, chỉ gợn bằng pháp tuyến;
 * Trung bình: sóng Gerstner; Cao: thêm phản chiếu thật (Reflector của three).
 */
export default function Ocean({ geo }: { geo: BoardGeometry }) {
  const { tier } = useQuality();
  const gl = useThree((s) => s.gl);
  const size = Math.max(geo.halfW, geo.halfD) * 2 * 8;
  const [cx, cz] = geo.center;

  const rect = useMemo(() => {
    const pad = SHORE_RANGE + 1;
    return new Vector4(
      geo.minX - pad,
      geo.minZ - pad,
      geo.maxX - geo.minX + pad * 2,
      geo.maxZ - geo.minZ + pad * 2,
    );
  }, [geo]);
  const shore = useMemo(() => shoreTexture(geo.hexes, rect), [geo, rect]);
  useEffect(() => () => shore.dispose(), [shore]);

  const mesh = useMemo(() => {
    const segs = tier.oceanSegments;
    const geometry = new PlaneGeometry(size, size, segs, segs);
    const reflect = tier.water === "reflect";
    let m: Mesh;
    if (reflect) {
      const dpr = Math.min(gl.getPixelRatio(), 1.5);
      const canvas = gl.domElement;
      const r = new Reflector(geometry, {
        textureWidth: Math.round((canvas.clientWidth || 1024) * dpr * 0.5),
        textureHeight: Math.round((canvas.clientHeight || 768) * dpr * 0.5),
        clipBias: 0.003,
        multisample: 0,
        shader: {
          name: "CatanOcean",
          uniforms: makeUniforms(shore, rect),
          vertexShader: VERTEX,
          fragmentShader: FRAGMENT,
        },
      });
      (r.material as ShaderMaterial).fog = true;
      (r.material as ShaderMaterial).uniforms.uShore.value = shore;
      (r.material as ShaderMaterial).uniforms.uShoreRect.value = rect;
      (r.material as ShaderMaterial).uniforms.uReflect.value = 1;
      m = r;
    } else {
      const material = new ShaderMaterial({
        uniforms: makeUniforms(shore, rect),
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        fog: true,
      });
      // Ma trận đơn vị: không dùng phản chiếu.
      material.uniforms.textureMatrix.value = new Matrix4();
      m = new Mesh(geometry, material);
    }
    const mat = m.material as ShaderMaterial;
    mat.uniforms.uWave.value = tier.water === "simple" ? 0 : 1;
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, 0, cz);
    m.receiveShadow = false;
    m.renderOrder = -1;
    // Bảng đo hiệu năng, phép thử "Chỉ còn biển": mặt biển vẫn được vẽ.
    m.userData[PERF_KEEP] = true;
    return m;
  }, [tier.oceanSegments, tier.water, size, shore, rect, cx, cz, gl]);

  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as ShaderMaterial).dispose();
      if (mesh instanceof Reflector) mesh.dispose();
    },
    [mesh],
  );

  useFrame(() => {
    const mat = mesh.material as ShaderMaterial;
    mat.uniforms.uTime.value = CLOCK.value;
  });

  return <primitive object={mesh} />;
}
