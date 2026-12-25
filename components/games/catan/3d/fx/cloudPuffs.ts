import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
} from "three";
import { mulberry32 } from "../../../../../lib/games/catan/3d/rng";

/**
 * Mây dạng bông / khói: mỗi đám mây là một cụm nhiều mảng phẳng luôn quay về camera (billboard), mỗi
 * mảng mang một vệt mờ có nhiễu (mép lổn nhổn như bông gòn), mặt trên sáng, đáy xám xanh. Các mảng
 * chồng lên nhau, trong suốt một phần nên đám mây xốp, không lộ hình cầu / bầu dục nào.
 */

const SIZE = 128;

function valueNoise(rand: () => number, n: number) {
  const grid = Array.from({ length: (n + 1) * (n + 1) }, () => rand());
  return (x: number, y: number) => {
    const fx = x * n;
    const fy = y * n;
    const ix = Math.min(n - 1, Math.floor(fx));
    const iy = Math.min(n - 1, Math.floor(fy));
    const tx = fx - ix;
    const ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const g = (a: number, b: number) => grid[b * (n + 1) + a];
    const top = g(ix, iy) + (g(ix + 1, iy) - g(ix, iy)) * sx;
    const bot = g(ix, iy + 1) + (g(ix + 1, iy + 1) - g(ix, iy + 1)) * sx;
    return top + (bot - top) * sy;
  };
}

/** Kết cấu một mảng mây: alpha = mật độ (tròn mềm, mép bị nhiễu gặm thành các múi nhỏ). */
export function puffTexture(seed = 7): DataTexture {
  const rand = mulberry32(seed);
  const octaves = [
    valueNoise(rand, 4),
    valueNoise(rand, 8),
    valueNoise(rand, 16),
    valueNoise(rand, 32),
  ];
  const fbm = (x: number, y: number) =>
    octaves[0](x, y) * 0.5 +
    octaves[1](x, y) * 0.27 +
    octaves[2](x, y) * 0.15 +
    octaves[3](x, y) * 0.08;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      const u = (i + 0.5) / SIZE;
      const v = (j + 0.5) / SIZE;
      const n = fbm(u, v);
      const r = Math.hypot(u - 0.5, v - 0.5) + (n - 0.5) * 0.22;
      const fall = Math.min(1, Math.max(0, (0.46 - r) / 0.3));
      const dens = fall * fall * (3 - 2 * fall) * (0.55 + 0.6 * n);
      const o = (j * SIZE + i) * 4;
      data[o] = 255;
      data[o + 1] = 255;
      data[o + 2] = 255;
      data[o + 3] = Math.round(Math.min(1, dens) * 255);
    }
  const tex = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Hình một mảng: quad đơn vị (bán kính 0.5), kích thước lấy từ tỉ lệ của instanceMatrix. */
export const puffGeometry = () => new PlaneGeometry(1, 1);

/**
 * Vật liệu billboard cho InstancedMesh: vị trí / cỡ lấy từ instanceMatrix, quad luôn quay về camera,
 * mỗi mảng xoay kết cấu một góc riêng (theo gl_InstanceID) để các mảng không giống nhau.
 */
export function puffMaterial(
  map: DataTexture,
  opacity = 0.78,
  lit = "#ffffff",
  shadow = "#aab6c6",
) {
  return new ShaderMaterial({
    uniforms: {
      map: { value: map },
      uOpacity: { value: opacity },
      uLit: { value: new Color(lit).multiplyScalar(1.12) },
      uShadow: { value: new Color(shadow) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vShade;
      varying float vSeed;
      void main() {
        vec4 centre = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float scale = length((modelMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        vec4 mv = viewMatrix * centre;
        mv.xy += position.xy * scale;
        gl_Position = projectionMatrix * mv;
        vUv = uv;
        vShade = position.y;
        vSeed = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform float uOpacity;
      uniform vec3 uLit;
      uniform vec3 uShadow;
      varying vec2 vUv;
      varying float vShade;
      varying float vSeed;
      void main() {
        float a = vSeed * 6.2831;
        vec2 p = mat2(cos(a), -sin(a), sin(a), cos(a)) * (vUv - 0.5) + 0.5;
        float d = texture2D(map, p).a;
        if (d < 0.02) discard;
        // Đáy mảng xám xanh, đỉnh trắng sáng; chỗ dày sáng hơn một chút.
        float k = smoothstep(-0.45, 0.35, vShade + (d - 0.5) * 0.35);
        gl_FragColor = vec4(mix(uShadow, uLit, k), d * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

export type Puff = { x: number; y: number; z: number; s: number };

/**
 * Bố cục một đám mây (toạ độ tương đối, đơn vị = bề ngang đám mây): đáy phẳng, lưng phồng ở giữa,
 * mảng giữa to, mảng rìa nhỏ.
 */
export function cloudPuffs(seed: number, count: number): Puff[] {
  const rand = mulberry32(seed);
  return Array.from({ length: count }, (_, i) => {
    const x = (rand() * 2 - 1) * 0.5;
    const z = (rand() * 2 - 1) * 0.28;
    const mid = 1 - Math.min(1, Math.abs(x) / 0.5);
    const y = rand() * 0.16 * mid + (i % 3 === 0 ? 0.06 * mid : 0);
    return { x, y, z, s: 0.22 + 0.26 * mid + rand() * 0.1 };
  });
}
