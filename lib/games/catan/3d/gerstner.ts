/**
 * Sóng Gerstner dùng chung cho shader mặt nước (GPU) và cho thuyền cảng (CPU), để thuyền nhấp nhô
 * đúng theo mặt nước tại chỗ neo. Biên độ nhỏ: biển lặng buổi sáng.
 */

export type Wave = {
  /** Hướng truyền (đã chuẩn hoá) trên mặt phẳng xz. */
  dir: [number, number];
  length: number;
  amp: number;
  /** Độ nhọn đỉnh sóng (0..1). */
  steep: number;
  speed: number;
};

const norm = (x: number, z: number): [number, number] => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};

export const WAVES: readonly Wave[] = [
  { dir: norm(1, 0.35), length: 6.5, amp: 0.05, steep: 0.5, speed: 0.9 },
  { dir: norm(-0.45, 1), length: 3.9, amp: 0.03, steep: 0.45, speed: 1 },
  { dir: norm(0.75, -0.65), length: 2.3, amp: 0.016, steep: 0.4, speed: 1.1 },
  { dir: norm(-0.9, -0.25), length: 1.35, amp: 0.009, steep: 0.35, speed: 1.2 },
];

const G = 9.8;

/** Độ cao mặt nước và độ dốc (đạo hàm theo x, z) tại (x, z) ở thời điểm t (giây). */
export function waveSample(
  x: number,
  z: number,
  t: number,
  waves: readonly Wave[] = WAVES,
): { y: number; dx: number; dz: number } {
  let y = 0;
  let dx = 0;
  let dz = 0;
  for (const w of waves) {
    const k = (2 * Math.PI) / w.length;
    const c = Math.sqrt(G / k) * w.speed;
    const f = k * (w.dir[0] * x + w.dir[1] * z - c * t);
    y += w.amp * Math.sin(f);
    const slope = w.amp * k * Math.cos(f);
    dx += slope * w.dir[0];
    dz += slope * w.dir[1];
  }
  return { y, dx, dz };
}

const glslFloat = (n: number) => {
  const s = n.toFixed(6);
  return s.includes(".") ? s : `${s}.0`;
};

/**
 * Hàm GLSL `void gerstner(vec2 p, float t, out vec3 offset, out vec3 normal)`: offset theo
 * (x, y-lên, z) thế giới và pháp tuyến. Hằng số sinh từ cùng bảng WAVES với bản CPU.
 */
export function gerstnerGlsl(waves: readonly Wave[] = WAVES): string {
  const body = waves
    .map((w) => {
      const k = (2 * Math.PI) / w.length;
      const c = Math.sqrt(G / k) * w.speed;
      const qa = (w.steep / (k * w.amp * waves.length)) * w.amp;
      return `  {
    vec2 d = vec2(${glslFloat(w.dir[0])}, ${glslFloat(w.dir[1])});
    float f = ${glslFloat(k)} * (dot(d, p) - ${glslFloat(c)} * t);
    float cf = cos(f); float sf = sin(f);
    offset += vec3(${glslFloat(qa)} * d.x * cf, ${glslFloat(w.amp)} * sf, ${glslFloat(qa)} * d.y * cf);
    float wa = ${glslFloat(k * w.amp)};
    normal.x -= d.x * wa * cf;
    normal.z -= d.y * wa * cf;
    normal.y -= ${glslFloat(w.steep / waves.length)} * sf;
  }`;
    })
    .join("\n");
  return `void gerstner(vec2 p, float t, out vec3 offset, out vec3 normal) {
  offset = vec3(0.0);
  normal = vec3(0.0, 1.0, 0.0);
${body}
  normal = normalize(normal);
}`;
}
