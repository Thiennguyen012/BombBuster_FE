/**
 * Gió chung của cả bàn: một hướng gió cố định, cường độ thay đổi theo các dải gió giật chạy ngang
 * đảo. Cây, lúa, cỏ, hoa (vertex shader) và mây, cờ, áo bù nhìn, cỏ lăn (CPU) dùng cùng công thức
 * nên mọi thứ nghiêng cùng một phía và cùng lúc khi có gió giật đi qua.
 */

export const WIND_ANGLE = 0.62;
export const WIND_DIR: readonly [number, number] = [
  Math.cos(WIND_ANGLE),
  Math.sin(WIND_ANGLE),
];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Độ mạnh gió giật tại (x, z) lúc t, trong [0, 1]: dải gió đi dọc hướng gió. */
export function windGust(x: number, z: number, t: number): number {
  const u = x * WIND_DIR[0] + z * WIND_DIR[1];
  const g = 0.5 + 0.5 * Math.sin(u * 0.85 - t * 1.25);
  const g2 = 0.5 + 0.5 * Math.sin(u * 2.1 - t * 2.3 + 1.3);
  return smooth(0.3, 1, g * 0.72 + g2 * 0.28);
}

/** Cường độ gió (0.35 lặng gió … 1 giật mạnh). */
export const windStrength = (x: number, z: number, t: number) =>
  0.35 + 0.65 * windGust(x, z, t);

/** GLSL tương ứng: khai báo `uniform float uWind;` (giây) trước khi chèn. */
export const WIND_GLSL = /* glsl */ `
const vec2 WIND_DIR = vec2(${WIND_DIR[0].toFixed(5)}, ${WIND_DIR[1].toFixed(5)});
float windGust(vec2 p, float t) {
  float u = dot(p, WIND_DIR);
  float g = 0.5 + 0.5 * sin(u * 0.85 - t * 1.25);
  float g2 = 0.5 + 0.5 * sin(u * 2.1 - t * 2.3 + 1.3);
  return smoothstep(0.3, 1.0, g * 0.72 + g2 * 0.28);
}
vec2 windBend(vec2 p, float t, float k) {
  float g = windGust(p, t);
  float flutter = sin(t * 6.5 + p.x * 13.0 + p.y * 11.0) * (0.12 + 0.25 * g);
  return WIND_DIR * k * (0.3 + 0.7 * g + flutter);
}
`;
