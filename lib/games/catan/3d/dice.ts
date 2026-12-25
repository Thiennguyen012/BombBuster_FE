import { Quaternion, Vector3 } from "three";
import { hashString, mulberry32 } from "./rng";

/**
 * Cú ném xúc xắc định sẵn: mô phỏng vật lý đơn giản (trọng lực, nảy sàn, va thành khay, va nhau)
 * với seed lấy từ khoá lần tung, ghi lại quỹ đạo theo khung hình rồi phát lại. Cùng khoá → cùng
 * quỹ đạo trên mọi máy. Mặt ngửa cuối cùng do server quyết định: sau khi mô phỏng xong, xoay sẵn
 * mặt số bên trong khối (bội của 90°) để mặt đúng số nằm ở trục đang hướng lên.
 */

export const DICE_THROW_S = 1.2;
export const DICE_FPS = 60;
export const DIE_SIZE = 0.3;
/** Lòng khay (toạ độ trong khay): x ∈ [-TRAY.w, TRAY.w], z ∈ [-TRAY.d, TRAY.d], đáy y = 0. */
export const TRAY = { w: 0.78, d: 0.46 };

/** Pháp tuyến (trong khối) của mặt mang số 1..6; hai mặt đối nhau cộng lại 7. */
export const FACE_NORMAL: Record<number, Vector3> = {
  1: new Vector3(0, 1, 0),
  6: new Vector3(0, -1, 0),
  2: new Vector3(1, 0, 0),
  5: new Vector3(-1, 0, 0),
  3: new Vector3(0, 0, 1),
  4: new Vector3(0, 0, -1),
};

/** Số in trên từng vật liệu của BoxGeometry (thứ tự +x, -x, +y, -y, +z, -z). */
export const BOX_FACE_VALUES = [2, 5, 1, 6, 3, 4] as const;

export type DiceThrow = {
  /** Mỗi viên: mảng khung, mỗi khung 7 số [x, y, z, qx, qy, qz, qw] (toạ độ trong khay). */
  frames: Float32Array[];
  frameCount: number;
  /** Xoay mặt số bên trong khối của từng viên [qx, qy, qz, qw]. */
  fix: [number, number, number, number][];
};

const AXES = [
  new Vector3(1, 0, 0),
  new Vector3(-1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, -1, 0),
  new Vector3(0, 0, 1),
  new Vector3(0, 0, -1),
];
const UP = new Vector3(0, 1, 0);

/** Trục (trong khối) đang hướng lên nhiều nhất. */
export function upAxis(q: Quaternion): Vector3 {
  let best = AXES[0];
  let bestDot = -Infinity;
  const tmp = new Vector3();
  for (const axis of AXES) {
    const d = tmp.copy(axis).applyQuaternion(q).dot(UP);
    if (d > bestDot) {
      bestDot = d;
      best = axis;
    }
  }
  return best;
}

/** Hướng gần nhất mà khối nằm phẳng trên sàn (giữ góc xoay quanh trục đứng). */
function snapFlat(q: Quaternion): Quaternion {
  const axis = upAxis(q).clone().applyQuaternion(q);
  return new Quaternion().setFromUnitVectors(axis, UP).multiply(q);
}

/** Điểm thấp nhất của khối (so với tâm) theo hướng hiện tại. */
function lowestCorner(q: Quaternion, half: number): number {
  let low = Infinity;
  const c = new Vector3();
  for (let i = 0; i < 8; i++) {
    c.set(i & 1 ? half : -half, i & 2 ? half : -half, i & 4 ? half : -half);
    c.applyQuaternion(q);
    low = Math.min(low, c.y);
  }
  return low;
}

type Body = { p: Vector3; v: Vector3; q: Quaternion; w: Vector3 };

export function simulateDiceThrow(
  key: string,
  values: readonly [number, number],
): DiceThrow {
  const rng = mulberry32(hashString(`dice:${key}`));
  const r = (min: number, max: number) => min + (max - min) * rng();
  const half = DIE_SIZE / 2;
  const bodies: Body[] = [0, 1].map((i) => ({
    p: new Vector3(-TRAY.w - 0.15, 0.75 + i * 0.18, i ? -0.16 : 0.16),
    v: new Vector3(r(2.3, 2.9), r(0.4, 1), r(-0.5, 0.5)),
    q: new Quaternion().setFromAxisAngle(
      new Vector3(r(-1, 1), r(-1, 1), r(-1, 1)).normalize(),
      r(0, Math.PI * 2),
    ),
    w: new Vector3(r(-14, 14), r(-8, 8), r(-14, 14)),
  }));

  const frameCount = Math.round(DICE_THROW_S * DICE_FPS) + 1;
  const frames = bodies.map(() => new Float32Array(frameCount * 7));
  const sub = 4;
  const dt = 1 / DICE_FPS / sub;
  const gravity = 13;
  const settleFrom = 0.72;
  const tmpQ = new Quaternion();
  const tmpV = new Vector3();

  const record = (f: number) => {
    bodies.forEach((b, i) => {
      frames[i].set([b.p.x, b.p.y, b.p.z, b.q.x, b.q.y, b.q.z, b.q.w], f * 7);
    });
  };

  record(0);
  for (let f = 1; f < frameCount; f++) {
    for (let s = 0; s < sub; s++) {
      const t = (f - 1 + (s + 1) / sub) / DICE_FPS;
      for (const b of bodies) {
        b.v.y -= gravity * dt;
        b.p.addScaledVector(b.v, dt);
        // Xoay theo vận tốc góc.
        const speed = b.w.length();
        if (speed > 1e-6) {
          tmpQ.setFromAxisAngle(tmpV.copy(b.w).divideScalar(speed), speed * dt);
          b.q.premultiply(tmpQ).normalize();
        }
        // Sàn khay.
        const low = lowestCorner(b.q, half);
        if (b.p.y + low < 0) {
          b.p.y = -low;
          if (b.v.y < 0) b.v.y = -b.v.y * 0.38;
          b.v.x *= 0.86;
          b.v.z *= 0.86;
          // Lăn: vận tốc góc kéo dần về chiều lăn theo vận tốc ngang.
          tmpV.set(b.v.z, 0, -b.v.x).divideScalar(half);
          b.w.lerp(tmpV, 0.25).multiplyScalar(0.9);
        }
        // Thành khay (chỉ khi đã vào trong khay).
        if (b.p.x > TRAY.w - half && b.v.x > 0) b.v.x = -b.v.x * 0.5;
        if (b.p.x < -TRAY.w + half && b.v.x < 0 && t > 0.25)
          b.v.x = -b.v.x * 0.5;
        if (Math.abs(b.p.z) > TRAY.d - half && b.p.z * b.v.z > 0)
          b.v.z = -b.v.z * 0.5;
        // Lắng dần về mặt phẳng.
        if (t > settleFrom) {
          const k = Math.min(1, (t - settleFrom) / (DICE_THROW_S - settleFrom));
          b.v.multiplyScalar(1 - 0.08 * k);
          b.w.multiplyScalar(1 - 0.1 * k);
          b.q.slerp(snapFlat(b.q), 0.04 + 0.3 * k * k);
        }
      }
      // Hai viên va nhau: đẩy ra, đổi vận tốc theo phương va.
      const [a, c] = bodies;
      const d = tmpV.subVectors(c.p, a.p);
      const dist = d.length();
      if (dist < DIE_SIZE * 1.05 && dist > 1e-6) {
        d.divideScalar(dist);
        const push = (DIE_SIZE * 1.05 - dist) / 2;
        a.p.addScaledVector(d, -push);
        c.p.addScaledVector(d, push);
        const rel = c.v.clone().sub(a.v).dot(d);
        if (rel < 0) {
          a.v.addScaledVector(d, rel * 0.8);
          c.v.addScaledVector(d, -rel * 0.8);
        }
      }
    }
    record(f);
  }

  // Khung cuối: nằm phẳng trên sàn, trong lòng khay.
  bodies.forEach((b) => {
    b.q.copy(snapFlat(b.q));
    b.p.y = half;
    b.p.x = Math.max(-TRAY.w + half, Math.min(TRAY.w - half, b.p.x));
    b.p.z = Math.max(-TRAY.d + half, Math.min(TRAY.d - half, b.p.z));
  });
  if (bodies[0].p.distanceTo(bodies[1].p) < DIE_SIZE * 1.02) {
    const dir = bodies[1].p.z >= bodies[0].p.z ? 1 : -1;
    bodies[0].p.z = Math.max(-TRAY.d + half, bodies[0].p.z - dir * 0.18);
    bodies[1].p.z = Math.min(TRAY.d - half, bodies[1].p.z + dir * 0.18);
  }
  // Nối mượt 8 khung cuối tới vị trí chốt.
  const blend = 8;
  bodies.forEach((b, i) => {
    const last = frameCount - 1;
    for (let f = last - blend + 1; f <= last; f++) {
      const k = (f - (last - blend)) / blend;
      const o = f * 7;
      const arr = frames[i];
      const q = new Quaternion(arr[o + 3], arr[o + 4], arr[o + 5], arr[o + 6]);
      q.slerp(b.q, k);
      arr.set(
        [
          arr[o] + (b.p.x - arr[o]) * k,
          arr[o + 1] + (b.p.y - arr[o + 1]) * k,
          arr[o + 2] + (b.p.z - arr[o + 2]) * k,
          q.x,
          q.y,
          q.z,
          q.w,
        ],
        o,
      );
    }
  });

  const fix = bodies.map((b, i) => {
    const target = upAxis(b.q);
    const face = FACE_NORMAL[values[i]] ?? FACE_NORMAL[1];
    const q = new Quaternion().setFromUnitVectors(face, target);
    return [q.x, q.y, q.z, q.w] as [number, number, number, number];
  });
  return { frames, frameCount, fix };
}

/** Mặt đang ngửa của một viên ở khung cuối (dùng cho test). */
export function finalTopValue(throwData: DiceThrow, die: number): number {
  const arr = throwData.frames[die];
  const o = (throwData.frameCount - 1) * 7;
  const body = new Quaternion(arr[o + 3], arr[o + 4], arr[o + 5], arr[o + 6]);
  const fix = new Quaternion(...throwData.fix[die]);
  const world = body.clone().multiply(fix);
  let best = 1;
  let bestDot = -Infinity;
  for (const [value, n] of Object.entries(FACE_NORMAL)) {
    const d = n.clone().applyQuaternion(world).dot(UP);
    if (d > bestDot) {
      bestDot = d;
      best = Number(value);
    }
  }
  return best;
}
