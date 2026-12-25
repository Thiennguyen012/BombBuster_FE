"use client";

import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  Color,
  GreaterDepth,
  type Material,
  ShaderMaterial,
  Vector3,
  Vector4,
} from "three";

/**
 * Giữ bàn dễ đọc khi cảnh nhiều chi tiết:
 *  - Vật cản (núi, mây, cây, cối xay…) tự mờ dần (dither) ở đúng những điểm ảnh nằm TRƯỚC một thẻ số
 *    hoặc công trình, trong bán kính chiếu của mục tiêu. Không cần biết trước vật nào che vật nào.
 *  - Quân cờ bị che hiện bóng viền màu người chơi xuyên qua vật cản (vật liệu x-ray, GreaterDepth).
 */

export const MAX_FADE_TARGETS = 64;

/** Uniform dùng chung cho mọi vật liệu có withFade. */
export const FADE = {
  uFadeT: {
    value: Array.from({ length: MAX_FADE_TARGETS }, () => new Vector4()),
  },
  uFadeN: { value: 0 },
};

export type FadeTarget = { x: number; y: number; z: number; r: number };

/** Chèn làm mờ theo mục tiêu vào vật liệu chuẩn (giữ onBeforeCompile sẵn có, vd. gió). */
export function withFade<M extends Material>(material: M, strength = 0.85): M {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    shader.uniforms.uFadeT = FADE.uFadeT;
    shader.uniforms.uFadeN = FADE.uFadeN;
    shader.fragmentShader =
      `uniform vec4 uFadeT[${MAX_FADE_TARGETS}];\nuniform int uFadeN;\n${shader.fragmentShader}`.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
  {
    float fadeA = 0.0;
    for (int i = 0; i < ${MAX_FADE_TARGETS}; i++) {
      if (i >= uFadeN) break;
      vec4 tg = uFadeT[i];
      // tg = (pixel x, pixel y, độ sâu nhìn của mục tiêu, bán kính pixel).
      if (vViewPosition.z < tg.z - 0.08) {
        float d = distance(gl_FragCoord.xy, tg.xy);
        fadeA = max(fadeA, 1.0 - smoothstep(tg.w * 0.65, tg.w, d));
      }
    }
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (ign < fadeA * ${strength.toFixed(2)}) discard;
  }`,
      );
  };
  material.customProgramCacheKey = () =>
    `${prevKey.call(material)}|fade${strength}`;
  material.needsUpdate = true;
  return material;
}

const tmp = new Vector3();
const tmpView = new Vector3();

/**
 * Mỗi khung: chiếu các mục tiêu (thẻ số, nhà, thành phố, Kẻ cướp) ra pixel trên canvas, ghi vào
 * uniform FADE. `targets` đã tính sẵn theo toạ độ thế giới.
 */
export function FadeController({
  targets,
  enabled,
  extra,
}: {
  targets: readonly FadeTarget[];
  enabled: boolean;
  /** Mục tiêu thêm đọc mỗi khung (công trường đang chiếu phim, Kẻ cướp đang bay…), không cần render lại. */
  extra?: () => readonly FadeTarget[];
}) {
  useFrame(({ camera, gl }) => {
    if (!enabled) {
      FADE.uFadeN.value = 0;
      return;
    }
    const w = gl.domElement.width;
    const h = gl.domElement.height;
    const p = camera.projectionMatrix.elements;
    let n = 0;
    const more = extra?.();
    for (const t of more?.length ? [...more, ...targets] : targets) {
      if (n >= MAX_FADE_TARGETS) break;
      tmpView.set(t.x, t.y, t.z).applyMatrix4(camera.matrixWorldInverse);
      const depth = -tmpView.z;
      if (depth <= 0.05) continue;
      tmp.set(t.x, t.y, t.z).project(camera);
      if (Math.abs(tmp.x) > 1.2 || Math.abs(tmp.y) > 1.2) continue;
      const rPx = ((t.r * p[5]) / depth) * (h / 2);
      FADE.uFadeT.value[n++].set(
        (tmp.x * 0.5 + 0.5) * w,
        (tmp.y * 0.5 + 0.5) * h,
        depth,
        rPx,
      );
    }
    FADE.uFadeN.value = n;
  });
  return null;
}

/** Bóng xuyên vật cản: chỉ vẽ phần bị che (GreaterDepth), viền sáng màu người chơi, lõi mờ. */
export function xrayMaterial(color: string): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) } },
    transparent: true,
    depthWrite: false,
    depthFunc: GreaterDepth,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 local = vec4(position, 1.0);
  vec3 n = normal;
  // Quân đứng yên vẽ chung (InstancedMesh): đặt từng bản theo ma trận của nó.
  #ifdef USE_INSTANCING
    local = instanceMatrix * local;
    n = mat3(instanceMatrix) * n;
  #endif
  vec4 mv = modelViewMatrix * local;
  vN = normalize(normalMatrix * n);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor;
varying vec3 vN;
varying vec3 vV;
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float a = 0.28 + 0.72 * smoothstep(0.35, 0.85, rim);
  gl_FragColor = vec4(uColor * (0.7 + 0.8 * rim), a);
}`,
  });
}
