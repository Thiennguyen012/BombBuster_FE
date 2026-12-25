import { Euler, Quaternion, Vector3 } from "three";
import type { CatanLogEntry } from "../types";
import { clamp01, easeInOutCubic, easeOutCubic, seg } from "./cinematic";

/**
 * Phim dời Kẻ cướp (bàn 3D): dòng thời gian, khung xương + tư thế, quỹ đạo nhảy, góc máy và bộ điều
 * phối. Chỉ là phần hiển thị: `robberHex` đã đổi ngay khi server xác nhận, phim chạy theo mục nhật ký
 * ROBBER (`from`, `atMs` do server ghi) nên mọi người trong phòng xem cùng một mốc. Mọi thứ tính theo
 * `t` tuyệt đối (ms) để tua được. Đơn vị: ms, toạ độ thế giới (bán kính ô = 1).
 */

/** Cài đặt "Phim dời Cướp": luôn bật / chỉ khi mình bị ảnh hưởng / tắt (nhảy ngắn). */
export type RobberPref = "all" | "affected" | "off";

export const ROBBER_PREF_LABEL: Record<RobberPref, string> = {
  all: "Luôn bật",
  affected: "Khi bị ảnh hưởng",
  off: "Tắt",
};

/** Độ dài phim (camera về đúng góc cũ ở mốc này). */
export const ROB_MS = 4700;

/** Các mốc chính (ms). */
export const ROB_T = {
  antic: 130,
  crouch: 560,
  coil: 690,
  launch: 770,
  /** Đỉnh cú nhảy: bắt đầu cuộn người lộn vòng. */
  flip: 1050,
  flipEnd: 1450,
  /** Cắt thẳng sang góc thấp. */
  cut: 1550,
  open: 1650,
  brace: 1980,
  impact: 2050,
  land: 2130,
  /** Hết giữ tư thế quỳ, đứng dậy. */
  rise: 3300,
  stand: 3800,
  back: 3900,
  /** Mắt nóng dần / bụi xoáy chân lúc gồng lực. */
  charge: 250,
  swirl: 300,
  swirlGap: 80,
  trailGap: 45,
  trailLife: 380,
  /** Vào trễ hơn mốc này so với server: bỏ pha lấy đà, chiếu từ lúc cắt góc. */
  late: 1000,
} as const;

/** Hiệu ứng còn chạy sau phim (vết nứt mờ hẳn) trước khi dọn. */
export const ROB_FX_END = ROB_T.impact + 3200;
/** Nhảy ngắn (tắt phim / giảm chuyển động) và phần bụi sau đó. */
export const ROB_QUICK_MS = 500;
export const ROB_QUICK_FX_END = ROB_QUICK_MS + 1300;
/** Độ cao đỉnh cú nhảy và cú nhảy ngắn. */
export const JUMP_H = 2.2;
export const QUICK_H = 0.6;
/** Tỉ lệ dựng hình của quân Cướp (cao ≈ 0,58 ≈ 2 lần nhà). */
export const ROBBER_SCALE = 1.25;
/** Kẻ cướp đứng trước thẻ số, lệch về phía camera mặc định (+z). */
export const SPOT_OFFSET = 0.35;
/** Góc thấp mở 50° rồi thu về 46° khi giữ tư thế đáp đất. */
export const ROB_FOV = { low: 50, hold: 46 };

/* ---------------- Khung xương và tư thế ---------------- */

/** Đùi, cẳng chân, cánh tay, cẳng tay (đơn vị dựng hình, trước khi nhân ROBBER_SCALE). */
export const LEG = { thigh: 0.09, shin: 0.085 } as const;
export const ARM = { upper: 0.085, fore: 0.08 } as const;
/** Khớp vai mặc định (hệ toạ độ thân). */
const SHOULDER: readonly [V3, V3] = [
  [-0.075, 0.15, 0],
  [0.075, 0.15, 0],
];

export type Pair = [number, number];
/**
 * Tư thế: hông h (âm = đùi đưa ra trước), gối k (dương = cẳng gập ra sau), thân lean (dương = đổ
 * về trước), vặn thân twist (quanh cột sống), đầu head (cúi) / hy (quay). Tay: khớp vai sp, hướng
 * xương vai qs / khuỷu qe / bàn tay qh (quaternion, nội suy cầu), flat = bàn tay mở (0 = nắm đấm).
 */
export type Pose = {
  h: Pair;
  k: Pair;
  lean: number;
  twist: number;
  head: number;
  hy: number;
  sp: [Vector3, Vector3];
  qs: [Quaternion, Quaternion];
  qe: [Quaternion, Quaternion];
  qh: [Quaternion, Quaternion];
  flat: 0 | 1;
};

const _e = new Euler();
/** Vai / khuỷu theo góc: a (âm = tay ra trước / lên), az (dang ngang). */
const qFK = (pitch: number, side: number) =>
  new Quaternion().setFromEuler(_e.set(pitch, 0, side, "XYZ"));

const P = (
  h: Pair,
  k: Pair,
  lean: number,
  a: Pair,
  az: Pair,
  e: Pair,
  head: number,
): Pose => ({
  h,
  k,
  lean,
  twist: 0,
  head,
  hy: 0,
  sp: [new Vector3(...SHOULDER[0]), new Vector3(...SHOULDER[1])],
  qs: [qFK(a[0], az[0]), qFK(a[1], az[1])],
  qe: [qFK(e[0], 0), qFK(e[1], 0)],
  qh: [new Quaternion(), new Quaternion()],
  flat: 0,
});

const DOWN = new Vector3(0, -1, 0);
/** Quaternion xoay trục -Y của xương theo `dir`, rồi lăn để lòng bàn tay (+Z) quay về `facing`. */
function aim(dir: Vector3, facing: Vector3): Quaternion {
  const q = new Quaternion().setFromUnitVectors(DOWN, dir);
  const n = new Vector3(0, 0, 1).applyQuaternion(q);
  const m = facing.clone().addScaledVector(dir, -facing.dot(dir)).normalize();
  const ang = Math.atan2(new Vector3().crossVectors(n, m).dot(dir), n.dot(m));
  return new Quaternion().setFromAxisAngle(dir, ang).multiply(q);
}

/** IK hai khớp (định lý cos) cho tay: vai S, cổ tay T, hướng khuỷu `pole`, hướng bàn tay, lòng bàn tay. */
export function solveArm(
  S: Vector3,
  T: Vector3,
  pole: Vector3,
  handDir: Vector3,
  facing: Vector3,
) {
  const toT = new Vector3().subVectors(T, S);
  const d = Math.min(toT.length(), (ARM.upper + ARM.fore) * 0.995);
  const u = toT.normalize();
  const cosA =
    (ARM.upper * ARM.upper + d * d - ARM.fore * ARM.fore) / (2 * ARM.upper * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const p = new Vector3().subVectors(pole, S);
  p.addScaledVector(u, -p.dot(u)).normalize();
  const E = S.clone()
    .addScaledVector(u, ARM.upper * cosA)
    .addScaledVector(p, ARM.upper * sinA);
  const W = S.clone().addScaledVector(u, d);
  const du = new Vector3().subVectors(E, S).normalize();
  const df = new Vector3().subVectors(W, E).normalize();
  const qS = aim(du, facing);
  const qFw = aim(df, facing);
  const qHw = aim(handDir.clone().normalize(), facing);
  return {
    qS,
    qE: qS.clone().invert().multiply(qFw),
    qH: qFw.clone().invert().multiply(qHw),
    elbow: E,
    wrist: W,
  };
}

export const IDLE_POSE = P(
  [0, 0],
  [0.05, 0.05],
  0,
  [0.12, 0.12],
  [-0.08, 0.08],
  [-0.25, -0.25],
  0,
);

/**
 * Tư thế đáp đất: tấn sâu (chân trước bên −X gập ~90°, chân sau +X duỗi, mũi chân chống), thân cúi
 * 0,92 và vặn −0,35; tay −X duỗi chéo lên cao ra sau, tay +X khép trước ngực, bàn tay mở dựng đứng
 * cạnh mặt. Hai tay giải bằng IK trong hệ toạ độ thân (trước khi cúi).
 */
function landPose(): Pose {
  const L = P([-1.5, 0.65], [1.7, 0.75], 0.92, [0, 0], [0, 0], [0, 0], 0);
  L.twist = -0.35;
  L.hy = 0.3;
  const S0 = new Vector3(-0.078, 0.15, -0.008);
  const D = new Vector3(-0.6, 0.55, -0.6).normalize();
  const a0 = solveArm(
    S0,
    S0.clone().addScaledVector(D, 0.162),
    new Vector3(-0.1, 0.05, -0.15),
    D,
    new Vector3(0, 0.2, 1).normalize(),
  );
  const S1 = new Vector3(0.062, 0.15, 0.04);
  const a1 = solveArm(
    S1,
    new Vector3(-0.03, 0.18, 0.1),
    new Vector3(0.02, 0.05, 0.25),
    new Vector3(-0.3, 0.9, -0.5).normalize(),
    new Vector3(-1, 0, 0.3).normalize(),
  );
  L.sp = [S0, S1];
  L.qs = [a0.qS, a1.qS];
  L.qe = [a0.qE, a1.qE];
  L.qh = [a0.qH, a1.qH];
  L.flat = 1;
  return L;
}

export const POSES = {
  antic: P(
    [0.1, 0.1],
    [0.15, 0.15],
    -0.1,
    [-0.55, -0.55],
    [-0.1, 0.1],
    [-0.4, -0.4],
    -0.15,
  ),
  crouch: P(
    [-1.15, -1.05],
    [2.05, 1.95],
    0.6,
    [1.1, 1.1],
    [-0.2, 0.2],
    [-0.5, -0.5],
    0.3,
  ),
  coil: P(
    [-1.28, -1.18],
    [2.25, 2.12],
    0.72,
    [1.3, 1.3],
    [-0.22, 0.22],
    [-0.55, -0.55],
    0.36,
  ),
  launch: P(
    [0.25, 0.15],
    [0.05, 0.15],
    -0.15,
    [-2.9, -2.9],
    [-0.25, 0.25],
    [-0.1, -0.1],
    -0.35,
  ),
  tuck: P(
    [-1.7, -1.7],
    [2.4, 2.4],
    0.5,
    [-1.0, -1.0],
    [-0.3, 0.3],
    [-1.6, -1.6],
    0.4,
  ),
  open: P(
    [-0.35, -0.15],
    [0.55, 0.35],
    0.05,
    [-0.3, -0.3],
    [-1.35, 1.35],
    [-0.2, -0.2],
    -0.25,
  ),
  brace: P(
    [-0.7, -1.0],
    [1.0, 1.2],
    0.25,
    [-0.7, 0.1],
    [-1.0, 1.0],
    [-0.3, -0.3],
    0.1,
  ),
  land: landPose(),
  proud: P(
    [0, 0],
    [0.05, 0.05],
    -0.08,
    [0.2, 0.2],
    [-0.35, 0.35],
    [-0.5, -0.5],
    -0.2,
  ),
} as const;

type Ease = "io" | "snap";
/** [mốc ms, tư thế, kiểu chuyển vào mốc này]; "snap" = easeOutCubic (bật nhảy / đáp đất có lực). */
export const POSE_KEYS: readonly [number, Pose, Ease][] = [
  [0, IDLE_POSE, "io"],
  [ROB_T.antic, POSES.antic, "io"],
  [ROB_T.crouch, POSES.crouch, "io"],
  [ROB_T.coil, POSES.coil, "io"],
  [ROB_T.launch, POSES.launch, "snap"],
  [ROB_T.flip, POSES.tuck, "io"],
  [ROB_T.flipEnd, POSES.tuck, "io"],
  [ROB_T.open, POSES.open, "io"],
  [ROB_T.brace, POSES.brace, "io"],
  [ROB_T.impact, POSES.brace, "io"],
  [ROB_T.land, POSES.land, "snap"],
  [ROB_T.rise, POSES.land, "io"],
  [ROB_T.stand, POSES.proud, "io"],
  [Number.POSITIVE_INFINITY, POSES.proud, "io"],
];

export function newPose(): Pose {
  return P([0, 0], [0, 0], 0, [0, 0], [0, 0], [0, 0], 0);
}

/** Trộn hai tư thế (ghi vào `out`, `out` có thể trùng `a`). */
export function mixPose(a: Pose, b: Pose, x: number, out: Pose): Pose {
  const pair = (p: Pair, q: Pair, o: Pair) => {
    o[0] = p[0] + (q[0] - p[0]) * x;
    o[1] = p[1] + (q[1] - p[1]) * x;
  };
  pair(a.h, b.h, out.h);
  pair(a.k, b.k, out.k);
  out.lean = a.lean + (b.lean - a.lean) * x;
  out.twist = a.twist + (b.twist - a.twist) * x;
  out.head = a.head + (b.head - a.head) * x;
  out.hy = a.hy + (b.hy - a.hy) * x;
  for (let i = 0; i < 2; i++) {
    out.sp[i].copy(a.sp[i]).lerp(b.sp[i], x);
    out.qs[i].copy(a.qs[i]).slerp(b.qs[i], x);
    out.qe[i].copy(a.qe[i]).slerp(b.qe[i], x);
    out.qh[i].copy(a.qh[i]).slerp(b.qh[i], x);
  }
  out.flat = x < 0.35 ? a.flat : b.flat;
  return out;
}

export function copyPose(p: Pose, out: Pose): Pose {
  return mixPose(p, p, 0, out);
}

/** Giữ tư thế đáp đất: thở nặng (thân nhấp nhô ±0,02 rad, chu kỳ ~0,45 s), không đứng hình. */
export function breathAt(t: number): number {
  if (t <= ROB_T.land + 70 || t >= ROB_T.rise) return 0;
  const fade = Math.min(1, (t - ROB_T.land - 70) / 150, (ROB_T.rise - t) / 150);
  return Math.sin(((t - ROB_T.land - 70) / 1000) * Math.PI * 2 * 2.2) * fade;
}

/** Tư thế ở thời điểm t của phim (nội suy keyframe, cộng nhịp thở lúc giữ tư thế đáp đất). */
export function samplePose(t: number, out: Pose = newPose()): Pose {
  let i = 0;
  while (i < POSE_KEYS.length - 2 && t >= POSE_KEYS[i + 1][0]) i++;
  const [ta, A] = POSE_KEYS[i];
  const [tb, B, ease] = POSE_KEYS[i + 1];
  let x = tb === Number.POSITIVE_INFINITY ? 0 : clamp01((t - ta) / (tb - ta));
  x = ease === "snap" ? easeOutCubic(x) : easeInOutCubic(x);
  mixPose(A, B, x, out);
  out.lean += breathAt(t) * 0.02;
  return out;
}

/** Khoảng từ hông xuống điểm thấp nhất của chân (bàn chân, hoặc đầu gối khi quỳ). */
export function legDrop(h: number, k: number): number {
  return LEG.thigh * Math.cos(h) + LEG.shin * Math.cos(h + k);
}

/** Độ cao hông để chân thấp nhất chạm đất (không cần IK). */
export function pelvisHeight(p: Pose): number {
  return Math.max(legDrop(p.h[0], p.k[0]), legDrop(p.h[1], p.k[1]));
}

/* ---------------- Quỹ đạo ---------------- */

/** Ánh xạ thời gian bay: lao nhanh lên, lượn chậm qua đỉnh, rơi nhanh dần. */
export function flightU(u0: number): number {
  const u = clamp01(u0);
  if (u < 0.35) return easeOutCubic(u / 0.35) * 0.5;
  if (u < 0.8) return 0.5 + ((u - 0.35) / 0.45) * 0.38;
  return 0.88 + ((u - 0.8) / 0.2) ** 2 * 0.12;
}

export type RobberMotion = {
  /** Tiến độ từ chỗ cũ tới chỗ mới (0–1). */
  u: number;
  /** Độ cao so với mặt đất. */
  lift: number;
  /** Góc lộn vòng quanh hông. */
  flip: number;
  /** Kéo giãn (> 1) / nén (< 1) thân theo trục đứng. */
  stretch: number;
};

export function robberMotion(t: number, out?: RobberMotion): RobberMotion {
  const o = out ?? { u: 0, lift: 0, flip: 0, stretch: 1 };
  if (t < ROB_T.launch) {
    o.u = 0;
    o.lift = 0;
    o.flip = 0;
    o.stretch = 1;
  } else if (t < ROB_T.impact) {
    const u = flightU(seg(t, ROB_T.launch, ROB_T.impact));
    o.u = u;
    o.lift = Math.sin(Math.PI * u) * JUMP_H;
    o.flip = Math.PI * 2 * easeInOutCubic(seg(t, ROB_T.flip, ROB_T.flipEnd));
    o.stretch =
      1 + 0.18 * Math.sin(Math.PI * seg(t, ROB_T.launch, ROB_T.launch + 180));
  } else {
    const k = seg(t, ROB_T.impact, ROB_T.impact + 380);
    o.u = 1;
    o.lift = 0;
    o.flip = 0;
    o.stretch = 1 - 0.16 * Math.sin(Math.PI * k) * (1 - k);
  }
  return o;
}

/** Mắt: cường độ phát sáng (emissive) và quầng sáng trước mặt ở thời điểm t. */
export function robberGlow(t: number): { eyes: number; light: number } {
  if (t < ROB_T.launch) {
    const ch = seg(t, ROB_T.charge, ROB_T.launch);
    return { eyes: 2.2 + 3 * ch, light: 0.6 + 2.9 * ch };
  }
  if (t < ROB_T.impact) return { eyes: 4, light: 2 };
  const flare = Math.sin(Math.PI * seg(t, ROB_T.rise, ROB_T.stand));
  return {
    eyes: 2.2 + 3 * flare,
    light: 0.6 + 2.4 * (1 - seg(t, ROB_T.impact + 500, ROB_T.rise)) + 3 * flare,
  };
}

/* ---------------- Nhật ký và bộ điều phối ---------------- */

export type RobberMove = {
  seq: number;
  by: string;
  to: string;
  /** Ô cũ (server ghi từ bản này; bản cũ không có thì lấy ô client đang biết). */
  from: string | null;
  /** Mốc server (ms) lúc dời; null = server cũ chưa ghi. */
  atMs: number | null;
};

/** Các lần dời Kẻ cướp mới hơn `afterSeq`. */
export function robberMoves(
  log: readonly CatanLogEntry[],
  afterSeq: number,
): RobberMove[] {
  const out: RobberMove[] = [];
  for (const e of log) {
    if (e.seq <= afterSeq || e.type !== "ROBBER") continue;
    const to = typeof e.hex === "string" ? e.hex : null;
    if (!to) continue;
    out.push({
      seq: e.seq,
      by: String(e.player ?? ""),
      to,
      from: typeof e.from === "string" ? e.from : null,
      atMs: typeof e.atMs === "number" ? e.atMs : null,
    });
  }
  return out.sort((a, b) => a.seq - b.seq);
}

/** Có chiếu phim đầy đủ không (ngược lại: nhảy ngắn 0,5 giây). */
export function wantsRobberFilm(
  pref: RobberPref,
  reduced: boolean,
  mine: boolean,
  affected: boolean,
): boolean {
  if (reduced || pref === "off") return false;
  return pref === "all" || mine || affected;
}

export type RobberJob = Omit<RobberMove, "from"> & {
  from: string;
  /** Phim đầy đủ (false = nhảy ngắn). */
  film: boolean;
  /** Phim giành camera (false: chạy tại chỗ, vd. đang ở cảng). */
  camera: boolean;
  /** performance.now() ứng với t = 0. */
  start: number;
  /** Vào trễ bao nhiêu ms so với server. */
  late: number;
  /** Đã bỏ qua (camera về ngay, hiệu ứng đáp đất chạy nốt). */
  skipped: boolean;
  /** performance.now() lúc bỏ qua (0 = chưa). */
  skipAt: number;
};

export type RobberFrame = {
  job: RobberJob;
  t: number;
  /** Phần phim đang chiếu: camera, dải đen, nút Bỏ qua; chặn bước chọn nạn nhân. */
  live: boolean;
};

export type RobberIngest = {
  you: string;
  pref: RobberPref;
  reduced: boolean;
  /** `serverNow` của view vừa nhận (để tính trễ so với `atMs`). */
  serverNow: number;
  /** performance.now() lúc nhận. */
  now: number;
  /** Ô có công trình của mình (cài đặt "Khi bị ảnh hưởng"). */
  touches: (hex: string) => boolean;
};

/**
 * Bộ điều phối phim dời Kẻ cướp (một phim mỗi lúc, lần dời mới cắt phim cũ). Lần nhận đầu chỉ ghi
 * mốc (lần dời có sẵn lúc mở bàn không chiếu). Vào trễ hơn 1 giây: chiếu từ lúc cắt góc; trễ hơn cả
 * phim: chỉ đặt Kẻ cướp vào chỗ mới.
 */
export class RobberDirector {
  /** Ô Kẻ cướp theo state mới nhất. */
  hex: string | null = null;
  job: RobberJob | null = null;
  /** Khung hiện tại (cập nhật bởi `tick`). */
  current: RobberFrame | null = null;
  /** Chỉ dùng ở phòng thử: giữ phim ở một mốc cố định. */
  scrub: number | null = null;
  /** Camera không nhận phim (đang ở cảng…). */
  cameraLocked = false;
  /** Kế hoạch góc máy của phim hiện tại (cảnh 3D tính khi phim bắt đầu, CameraRig đọc). */
  plan: RobberPlan | null = null;
  /** Vị trí gốc (bàn chân) của Kẻ cướp ở khung hiện tại và mặt đất ngay dưới. */
  readonly root: V3 = [0, 0, 0];
  rootGround = 0;
  /** Địa hình (cảnh 3D gán), để camera không chui vào núi. */
  env: RobberEnv | null = null;
  private lastSeq = -1;
  private primed = false;
  private live = false;
  private listeners = new Set<() => void>();
  private version = 0;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getVersion = () => this.version;

  private emit() {
    this.version += 1;
    this.listeners.forEach((l) => l());
  }

  /** Phim đang chiếu (camera, dải đen): bước chọn nạn nhân chờ tới khi hết. */
  get filming(): boolean {
    return this.live;
  }

  setCameraLocked(on: boolean) {
    this.cameraLocked = on;
  }

  /** Lần dời `seq` có phim giành camera (camera không lướt tới nữa). */
  has(seq: number): boolean {
    return !!this.job && this.job.seq === seq && this.job.film;
  }

  ingest(log: readonly CatanLogEntry[], robberHex: string, ctx: RobberIngest) {
    const maxSeq = log.reduce((m, e) => Math.max(m, e.seq), this.lastSeq);
    if (!this.primed) {
      this.primed = true;
      this.lastSeq = maxSeq;
      this.hex = robberHex;
      return;
    }
    const moves = robberMoves(log, this.lastSeq);
    this.lastSeq = maxSeq;
    if (moves.length === 0) {
      // Đổi ô mà không có mục nhật ký (nhật ký bị cắt, vào lại phòng): đặt thẳng.
      if (robberHex !== this.hex && !this.job) {
        this.hex = robberHex;
        this.emit();
      }
      return;
    }
    const m = moves[moves.length - 1];
    const prev = moves.length > 1 ? moves[moves.length - 2].to : this.hex;
    const from = m.from ?? prev ?? m.to;
    this.hex = m.to;
    this.job = null;
    this.plan = null;
    this.scrub = null;
    this.live = false;
    const late = m.atMs === null ? 0 : Math.max(0, ctx.serverNow - m.atMs);
    const film = wantsRobberFilm(
      ctx.pref,
      ctx.reduced,
      m.by === ctx.you,
      ctx.touches(m.to),
    );
    const base = { ...m, from, late, skipped: false, skipAt: 0 };
    if (from === m.to) {
      // Không có chỗ cũ để nhảy từ đó.
    } else if (film && late < ROB_MS) {
      const t0 = late > ROB_T.late ? Math.max(late, ROB_T.cut) : late;
      this.job = {
        ...base,
        film: true,
        camera: !this.cameraLocked,
        start: ctx.now - t0,
      };
      this.live = true;
    } else if (!film && late < ROB_QUICK_MS) {
      this.job = { ...base, film: false, camera: false, start: ctx.now - late };
    }
    this.emit();
  }

  /** Chạy đồng hồ (mỗi khung, trước camera). */
  tick(now: number): RobberFrame | null {
    const j = this.job;
    if (!j) {
      this.current = null;
      return null;
    }
    const t = this.scrub ?? now - j.start;
    const end = j.film ? ROB_FX_END : ROB_QUICK_FX_END;
    if (t >= end && this.scrub === null) {
      this.job = null;
      this.plan = null;
      this.current = null;
      if (this.live) this.live = false;
      this.emit();
      return null;
    }
    const live = j.film && !j.skipped && t < ROB_MS;
    if (live !== this.live) {
      this.live = live;
      this.emit();
    }
    this.current = { job: j, t, live };
    return this.current;
  }

  /**
   * Bỏ qua: camera về ngay, Kẻ cướp đứng ở chỗ mới, hiệu ứng đáp đất chạy ngay nếu chưa chạy;
   * bước chọn nạn nhân mở.
   */
  skip(now = performance.now()) {
    const j = this.job;
    if (!j || !j.film || j.skipped) return;
    const t = this.scrub ?? now - j.start;
    if (t >= ROB_MS) return;
    j.skipped = true;
    j.skipAt = now;
    if (t < ROB_T.impact) j.start = now - ROB_T.impact;
    else if (this.scrub !== null) j.start = now - this.scrub;
    this.scrub = null;
    if (this.live) {
      this.live = false;
      this.emit();
    }
  }

  /** Giữ phim ở mốc `t` (null = chạy tiếp từ mốc đang giữ). */
  setScrub(t: number | null, now = performance.now()) {
    const j = this.job;
    if (t === null && this.scrub !== null && j) j.start = now - this.scrub;
    this.scrub = j ? t : null;
  }
}

/* ---------------- Góc máy ---------------- */

export type V3 = [number, number, number];

export type RobberEnv = {
  /** Độ cao mặt đất (y thế giới). */
  ground: (x: number, z: number) => number;
  /** Độ cao vật cản (mặt đất + khối núi), để camera không chui vào núi và tia nhìn không bị che. */
  obstacle: (x: number, z: number) => number;
};

export type RobberPlan = {
  /** Chỗ đứng (bàn chân) ở ô cũ / ô mới. */
  p0: V3;
  p1: V3;
  /** Hướng nhảy (ngang, đơn vị) và hướng bên (phía camera đang đứng). */
  dir: [number, number];
  side: [number, number];
  /** Góc trung cảnh thấp cạnh Kẻ cướp lúc lấy đà. */
  near: V3;
  /** Góc thấp sau ô đích nhìn ngược lên. */
  low: V3;
  lowLook: V3;
};

/** Tia nhìn từ `a` tới `b` không bị địa hình / núi che (bỏ qua đoạn sát đích). */
export function clearSight(
  a: V3,
  b: V3,
  obstacle: RobberEnv["obstacle"],
  steps = 24,
): boolean {
  for (let i = 1; i < steps; i++) {
    const k = (i / steps) * 0.88;
    const x = a[0] + (b[0] - a[0]) * k;
    const y = a[1] + (b[1] - a[1]) * k;
    const z = a[2] + (b[2] - a[2]) * k;
    if (obstacle(x, z) > y - 0.02) return false;
  }
  return true;
}

const rot = (x: number, z: number, a: number): [number, number] => [
  x * Math.cos(a) - z * Math.sin(a),
  x * Math.sin(a) + z * Math.cos(a),
];

/** Góc thấp bị che thì nâng camera tối đa chừng này. */
const LOW_RAISE_MAX = 0.8;

/**
 * Lập kế hoạch góc máy khi phim bắt đầu: hướng nhảy, phía camera (bên đang đứng), góc trung cảnh lúc
 * lấy đà và góc thấp sau ô đích. Góc nào bị núi che thì xoay lệch ±25°, ±50° quanh điểm nhìn; vẫn
 * bị che thì nâng camera lên tới khi tia nhìn thông.
 */
export function planRobberFilm(
  p0: V3,
  p1: V3,
  camX: number,
  camZ: number,
  env: RobberEnv,
): RobberPlan {
  let dx = p1[0] - p0[0];
  let dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) {
    dx = 1;
    dz = 0;
  } else {
    dx /= len;
    dz /= len;
  }
  let sx = -dz;
  let sz = dx;
  if (sx * (camX - p0[0]) + sz * (camZ - p0[2]) < 0) {
    sx = -sx;
    sz = -sz;
  }
  const lift = (p: V3) => {
    p[1] = Math.max(p[1], env.obstacle(p[0], p[2]) + 0.05);
    return p;
  };

  // Trung cảnh lúc lấy đà: lệch ngang, hơi về phía trước để thấy rõ gối gập và tay vung ra sau.
  const nearLook: V3 = [p0[0], p0[1] + 0.3, p0[2]];
  const nearAt = (s: number): V3 =>
    lift([
      p0[0] + sx * s * SHOT.nearSide + dx * SHOT.nearFwd,
      p0[1] + SHOT.nearUp,
      p0[2] + sz * s * SHOT.nearSide + dz * SHOT.nearFwd,
    ]);
  let near = nearAt(1);
  if (!clearSight(near, nearLook, env.obstacle)) {
    const other = nearAt(-1);
    if (clearSight(other, nearLook, env.obstacle)) near = other;
    else
      for (
        let up = 0.1;
        up <= 0.8 && !clearSight(near, nearLook, env.obstacle);
        up += 0.1
      )
        near[1] += 0.1;
  }

  // Góc thấp: sau ô đích, lệch ngang, sát mặt đất, nhìn ngược lên (thấy cả gối và nắm đấm chạm đất).
  const lowLook: V3 = [p1[0], p1[1] + SHOT.lookUp, p1[2]];
  const chest: V3 = [p1[0], p1[1] + 0.25, p1[2]];
  const knee: V3 = [p1[0], p1[1] + 0.1, p1[2]];
  const ox = dx * SHOT.lowBack + sx * SHOT.lowSide;
  const oz = dz * SHOT.lowBack + sz * SHOT.lowSide;
  const lowAt = (a: number): V3 => {
    const [rx, rz] = rot(ox, oz, a);
    return lift([p1[0] + rx, p1[1] + SHOT.lowUp, p1[2] + rz]);
  };
  const ok = (p: V3) =>
    clearSight(p, lowLook, env.obstacle) &&
    clearSight(p, chest, env.obstacle) &&
    clearSight(p, knee, env.obstacle);
  // Thử 5 hướng; hướng nào bị đồi / núi che thì nâng dần, lấy hướng phải nâng ít nhất (giữ góc thấp).
  const DEG = Math.PI / 180;
  let low = lowAt(0);
  let best = Infinity;
  for (const a of [0, 25 * DEG, -25 * DEG, 50 * DEG, -50 * DEG]) {
    const p = lowAt(a);
    let up = 0;
    while (up < Math.min(best, LOW_RAISE_MAX) - 1e-9 && !ok(p)) {
      p[1] += 0.05;
      up += 0.05;
    }
    if (up < best && (ok(p) || best === Infinity)) {
      best = up;
      low = p;
    }
    if (best === 0) break;
  }
  return {
    p0,
    p1,
    dir: [dx, dz],
    side: [sx, sz],
    near,
    low,
    lowLook,
  };
}

export type RobberShot = { pos: V3; look: V3; fov: number };

/**
 * Khoảng cách các góc máy. Trung cảnh rộng hơn demo một chút; góc thấp theo đặc tả: sau ô đích 1,6,
 * lệch ngang 0,35, cao 0,08, nhìn lên đích + 0,5 (thấy trọn dáng tấn, tay giơ và một khoảng trời).
 */
export const SHOT = {
  nearSide: 1.3,
  nearFwd: 0.6,
  nearUp: 0.45,
  trackSide: 1.9,
  trackBack: 0.6,
  lowBack: 1.6,
  lowSide: 0.35,
  lowUp: 0.22,
  lookUp: 0.5,
} as const;

/** Nhiễu xác định theo t (rung màn hình tua được). */
const hash = (x: number) => {
  const s = Math.sin(x * 12.9898) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};

/** Biên độ rung ở thời điểm t: nhẹ lúc bật nhảy, mạnh lúc đáp đất (420 ms, tắt dần). */
export function shakeAt(t: number): number {
  const at = (start: number, amp: number) => {
    if (t < start) return 0;
    const s = seg(t, start, start + 420);
    return amp * (1 - s) * (1 - s);
  };
  return Math.max(at(ROB_T.launch, 0.03), at(ROB_T.impact, 0.06));
}

const lerp3 = (a: V3, b: V3, k: number, out: V3): V3 => {
  out[0] = a[0] + (b[0] - a[0]) * k;
  out[1] = a[1] + (b[1] - a[1]) * k;
  out[2] = a[2] + (b[2] - a[2]) * k;
  return out;
};

/**
 * Góc máy ở thời điểm t (ghi vào `out`): lướt tới trung cảnh và đẩy vào lúc gồng lực; bay theo bên
 * hông khi nhảy; cắt thẳng sang góc thấp ở 1550 ms, đẩy nhẹ và lượn khi giữ cảnh; 3900–4700 ms bay
 * về đúng góc đã lưu. `root` = bàn chân Kẻ cướp, `g` = mặt đất dưới Kẻ cướp.
 */
export function robberShot(
  t: number,
  plan: RobberPlan,
  saved: RobberShot,
  root: V3,
  g: number,
  env: RobberEnv,
  out: RobberShot,
): RobberShot {
  const { p0, dir, side, near, low, lowLook } = plan;
  const pushed: V3 = lerp3(
    near,
    [p0[0], p0[1] + 0.3, p0[2]],
    0.18 * seg(t, 450, ROB_T.launch),
    [0, 0, 0],
  );
  const lift = root[1] - g;
  out.fov = saved.fov;
  if (t < ROB_T.launch) {
    const e = easeInOutCubic(seg(t, 0, ROB_T.launch));
    lerp3(saved.pos, pushed, e, out.pos);
    lerp3(saved.look, [p0[0], p0[1] + 0.24, p0[2]], e, out.look);
  } else if (t < ROB_T.cut) {
    // Bay theo bên hông, cao hơn Cướp một chút (nhìn xuống bàn khi Cướp ở đỉnh).
    const track: V3 = [
      root[0] + side[0] * SHOT.trackSide - dir[0] * SHOT.trackBack,
      root[1] * 0.6 + g + 0.8,
      root[2] + side[1] * SHOT.trackSide - dir[1] * SHOT.trackBack,
    ];
    lerp3(
      pushed,
      track,
      easeInOutCubic(seg(t, ROB_T.launch, ROB_T.launch + 300)),
      out.pos,
    );
    out.look[0] = root[0];
    out.look[1] = root[1] + 0.25;
    out.look[2] = root[2];
  } else {
    const hk = seg(t, ROB_T.cut, ROB_T.back);
    const orbit = Math.sin(hk * 1.2) * 0.15;
    out.pos[0] = low[0] + side[0] * orbit - dir[0] * hk * 0.08;
    out.pos[1] = low[1];
    out.pos[2] = low[2] + side[1] * orbit - dir[1] * hk * 0.08;
    // Trước lúc đáp: ngước theo Cướp đang rơi; sau đó hạ nhẹ điểm nhìn.
    const rel =
      t < ROB_T.impact
        ? Math.max(SHOT.lookUp, 0.165 + 0.55 * lift)
        : SHOT.lookUp - seg(t, ROB_T.impact, ROB_T.impact + 500) * 0.15;
    out.look[0] = lowLook[0];
    out.look[1] = lowLook[1] - SHOT.lookUp + rel;
    out.look[2] = lowLook[2];
    out.fov =
      ROB_FOV.low -
      (ROB_FOV.low - ROB_FOV.hold) * seg(t, ROB_T.impact, ROB_T.back);
  }
  // Rung màn hình.
  const amp = shakeAt(t);
  if (amp > 0) {
    out.pos[0] += hash(t * 0.37 + 1) * amp;
    out.pos[1] += hash(t * 0.41 + 2) * amp;
    out.pos[2] += hash(t * 0.43 + 3) * amp;
  }
  // Về đúng góc đã lưu.
  if (t >= ROB_T.back) {
    const e = easeInOutCubic(seg(t, ROB_T.back, ROB_MS));
    lerp3(out.pos, saved.pos, e, out.pos);
    lerp3(out.look, saved.look, e, out.look);
    out.fov += (saved.fov - out.fov) * e;
  }
  // Không chui vào đất / núi, kể cả lúc rung và lúc bay về (tới mốc cuối thì đúng góc đã lưu).
  if (t < ROB_MS)
    out.pos[1] = Math.max(
      out.pos[1],
      env.obstacle(out.pos[0], out.pos[2]) + 0.05,
    );
  return out;
}
