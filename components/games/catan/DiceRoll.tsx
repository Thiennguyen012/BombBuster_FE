"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Xúc xắc lăn ~1,5 giây, dừng hiện kết quả 3 giây rồi mờ đi 0,3 giây. */
export const DICE_ROLL_MS = 1500 + 3000 + 300;
/** Sau khi xúc xắc tắt: thời gian hiệu ứng chia tài nguyên cho người được hưởng. */
export const PRODUCE_MS = 3000;

const ROLL_ANIM_MS = 1450;

type Vec3 = [number, number, number];

type FaceDef = {
  value: number;
  n: Vec3;
  u: Vec3;
  v: Vec3;
};

/** 6 mặt chuẩn của xúc xắc (hai mặt đối diện cộng lại bằng 7). */
const FACES: FaceDef[] = [
  { value: 1, n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { value: 6, n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  { value: 3, n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { value: 4, n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { value: 2, n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { value: 5, n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
];

/** Góc xoay (rx, ry) để đưa mặt `value` quay thẳng về phía người xem (+Z). */
const TARGET_ANGLES: Record<number, [number, number]> = {
  1: [0, 0],
  6: [0, Math.PI],
  3: [0, -Math.PI / 2],
  4: [0, Math.PI / 2],
  2: [-Math.PI / 2, 0],
  5: [Math.PI / 2, 0],
};

/** Toạ độ chấm trên mặt xúc xắc trong khoảng [-0.52, 0.52]. */
const PIP_COORDS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [0.48, -0.48],
    [-0.48, 0.48],
  ],
  3: [
    [0.48, -0.48],
    [0, 0],
    [-0.48, 0.48],
  ],
  4: [
    [-0.48, -0.48],
    [0.48, -0.48],
    [-0.48, 0.48],
    [0.48, 0.48],
  ],
  5: [
    [-0.48, -0.48],
    [0.48, -0.48],
    [0, 0],
    [-0.48, 0.48],
    [0.48, 0.48],
  ],
  6: [
    [-0.48, -0.48],
    [0.48, -0.48],
    [-0.48, 0],
    [0.48, 0],
    [-0.48, 0.48],
    [0.48, 0.48],
  ],
};

/** Nhiễu cố định theo khoá lần tung để mỗi lần lăn một kiểu nhưng ổn định khi re-render. */
function seeded(key: string, salt: number) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/** Xoay điểm 3D theo thứ tự Ry -> Rx -> Rz. */
function rotateVec(p: Vec3, rx: number, ry: number, rz: number): Vec3 {
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x1 = p[0] * cy + p[2] * sy;
  const y1 = p[1];
  const z1 = -p[0] * sy + p[2] * cy;

  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const x2 = x1;
  const y2 = y1 * cx - z1 * sx;
  const z2 = y1 * sx + z1 * cx;

  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  return [x2 * cz - y2 * sz, x2 * sz + y2 * cz, z2];
}

function add3(a: Vec3, b: Vec3, scale = 1): Vec3 {
  return [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
}

function drawRoundedFace(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  rRatio = 0.16,
) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[(i + pts.length - 1) % pts.length];
    const curr = pts[i];
    const next = pts[(i + 1) % pts.length];
    const p1x = curr[0] + (prev[0] - curr[0]) * rRatio;
    const p1y = curr[1] + (prev[1] - curr[1]) * rRatio;
    const p2x = curr[0] + (next[0] - curr[0]) * rRatio;
    const p2y = curr[1] + (next[1] - curr[1]) * rRatio;
    if (i === 0) ctx.moveTo(p1x, p1y);
    else ctx.lineTo(p1x, p1y);
    ctx.quadraticCurveTo(curr[0], curr[1], p2x, p2y);
  }
  ctx.closePath();
}

function drawDie3D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  half: number,
  rx: number,
  ry: number,
  rz: number,
  bounceHeight: number,
  scale: number,
) {
  const fov = 460;
  const project = (v: Vec3): [number, number] => {
    const r = rotateVec(v, rx, ry, rz);
    const z = r[2] * half * scale;
    const k = fov / (fov - z);
    return [cx + r[0] * half * scale * k, cy + r[1] * half * scale * k];
  };

  // Bóng đổ mềm dưới mặt bàn: thu nhỏ và nhạt khi xúc xắc đang nảy lên cao.
  const shadowScale = Math.max(0.55, 1 - bounceHeight / 120) * scale;
  const shadowAlpha = Math.max(0.18, 0.52 - bounceHeight / 160);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(
    cx,
    cy + half * 1.18 + bounceHeight * 0.65,
    half * 1.05 * shadowScale,
    half * 0.28 * shadowScale,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(2)})`;
  ctx.fill();
  ctx.restore();

  // Sắp xếp các mặt hướng về phía camera theo trục Z (painter's algorithm).
  const visible = FACES.map((face) => {
    const rn = rotateVec(face.n, rx, ry, rz);
    return { face, rn };
  })
    .filter(({ rn }) => rn[2] > 0.01)
    .sort((a, b) => a.rn[2] - b.rn[2]);

  // Hướng ánh sáng nhẹ từ trên-trái-trước để khối 3D có chiều sâu rõ ràng.
  const light: Vec3 = [-0.28, -0.38, 0.88];

  for (const { face, rn } of visible) {
    const corners3D: Vec3[] = [
      add3(add3(face.n, face.u, -1), face.v, -1),
      add3(add3(face.n, face.u, 1), face.v, -1),
      add3(add3(face.n, face.u, 1), face.v, 1),
      add3(add3(face.n, face.u, -1), face.v, 1),
    ];
    const pts = corners3D.map(project);
    const dot = Math.max(
      0,
      Math.min(1, rn[0] * light[0] + rn[1] * light[1] + rn[2] * light[2]),
    );
    // Tông màu ngà ấm thay đổi theo góc sáng.
    const rCol = Math.round(212 + dot * 43);
    const gCol = Math.round(202 + dot * 49);
    const bCol = Math.round(182 + dot * 60);

    drawRoundedFace(ctx, pts, 0.17);
    ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "rgba(138, 124, 98, 0.55)";
    ctx.stroke();

    // Vẽ các chấm đỏ chiếu 3D trực tiếp lên mặt phẳng của mặt xúc xắc.
    const pips = PIP_COORDS[face.value] ?? PIP_COORDS[1];
    const pipRadius = face.value === 1 ? 0.24 : 0.175;
    for (const [pu, pv] of pips) {
      const center3D = add3(add3(face.n, face.u, pu), face.v, pv);
      const ring: [number, number][] = [];
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        const p3 = add3(
          add3(center3D, face.u, Math.cos(ang) * pipRadius),
          face.v,
          Math.sin(ang) * pipRadius,
        );
        ring.push(project(p3));
      }
      ctx.beginPath();
      ring.forEach(([x, y], idx) =>
        idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y),
      );
      ctx.closePath();
      const pr = Math.round(162 + dot * 62);
      const pg = Math.round(32 + dot * 22);
      const pb = Math.round(28 + dot * 20);
      ctx.fillStyle = `rgb(${pr}, ${pg}, ${pb})`;
      ctx.fill();
    }
  }
}

/**
 * Hai viên xúc xắc 3D vẽ bằng HTML5 Canvas: xoay 3 trục, chiếu sáng theo mặt và nảy thực tế,
 * không dùng CSS preserve-3d nên không bao giờ bị lỗi vỡ hình GPU trên Chromium.
 */
function Dice3DCanvas({
  dice,
  rollKey,
}: {
  dice: [number, number];
  rollKey: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [d1, d2] = dice;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    // Canvas trải hết bề ngang màn hình (CSS quyết định kích thước): xúc xắc lăn vào từ ngoài
    // mép màn hình và nảy lên vẫn nằm trong canvas, nên không bị cắt ở biên. k = tỉ lệ so với
    // khung gốc cao 300px (điện thoại nhỏ hơn).
    const W = canvas.clientWidth || window.innerWidth;
    const H = canvas.clientHeight || 300;
    const k = H / 300;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    const faces = [d1, d2];
    const specs = [0, 1].map((i) => {
      const r = (s: number) => seeded(rollKey, s + i * 37);
      const [trx, try_] = TARGET_ANGLES[faces[i]] ?? TARGET_ANGLES[1];
      const dir = i === 0 ? 1 : -1;
      return {
        delay: i * 110,
        startX: i === 0 ? -90 * k : W + 90 * k,
        endX: i === 0 ? W / 2 - 72 * k : W / 2 + 72 * k,
        endY: H - 105 * k,
        trx,
        try_,
        trz: (r(4) - 0.5) * 0.28,
        spinX: (2 + Math.floor(r(1) * 2)) * Math.PI * 2 * dir,
        spinY: (2 + Math.floor(r(2) * 2)) * Math.PI * 2 * -dir,
        spinZ: (r(3) - 0.5) * Math.PI * 2,
      };
    });

    const t0 = performance.now();
    let raf = 0;

    const render = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      let stillMoving = false;

      for (const sp of specs) {
        const elapsed = reduced ? ROLL_ANIM_MS : now - t0 - sp.delay;
        const t = Math.max(0, Math.min(1, elapsed / ROLL_ANIM_MS));
        if (t < 1) stillMoving = true;

        const ease = 1 - Math.pow(1 - t, 3);
        // Hai nhịp nảy giảm dần khi xúc xắc chạm bàn.
        const bounce =
          t < 0.62
            ? Math.sin((t / 0.62) * Math.PI) * 58 * k
            : t < 0.88
              ? Math.sin(((t - 0.62) / 0.26) * Math.PI) * 18 * k
              : 0;

        const cx = sp.startX + (sp.endX - sp.startX) * ease;
        const cy = sp.endY - bounce;
        const scale = 0.72 + 0.28 * ease;
        const rx = sp.trx + (1 - ease) * sp.spinX;
        const ry = sp.try_ + (1 - ease) * sp.spinY;
        const rz = sp.trz + (1 - ease) * sp.spinZ;

        drawDie3D(ctx, cx, cy, 44 * k, rx, ry, rz, bounce, scale);
      }

      if (stillMoving) {
        raf = requestAnimationFrame(render);
      }
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [d1, d2, rollKey]);

  return (
    <canvas
      ref={canvasRef}
      className="ct-roll-canvas"
      width={420}
      height={300}
      aria-hidden="true"
    />
  );
}

/**
 * Lớp phủ tung xúc xắc giữa màn hình: hai khối xúc xắc 3D lăn thật trên canvas,
 * dừng đúng mặt máy chủ trả về rồi hiện tổng. Nhấn để bỏ qua.
 */
export function DiceRollOverlay({
  rollKey,
  dice,
  roller,
  onDone,
  robberOnSeven = true,
}: {
  rollKey: string;
  dice: [number, number];
  roller: string;
  onDone: () => void;
  /** Tắt cảnh báo Kẻ cướp khi tung chọn người đi trước (ROLL_ORDER). */
  robberOnSeven?: boolean;
}) {
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    const fade = setTimeout(() => setLeaving(true), DICE_ROLL_MS - 300);
    const done = setTimeout(() => doneRef.current(), DICE_ROLL_MS);
    return () => {
      clearTimeout(fade);
      clearTimeout(done);
    };
  }, []);
  const total = dice[0] + dice[1];
  const isRobber = robberOnSeven && total === 7;
  return createPortal(
    <div
      className={`ct-roll ${leaving ? "is-leaving" : ""}`}
      onClick={() => doneRef.current()}
      role="status"
      aria-live="polite"
      aria-label={`${roller} tung được ${dice[0]} và ${dice[1]}, tổng ${total}`}
      data-testid="ct-dice-roll"
    >
      <Dice3DCanvas dice={dice} rollKey={rollKey} />
      <div className={`ct-roll-total ${isRobber ? "is-seven" : ""}`}>
        <small>{roller} tung</small>
        <b data-testid="ct-dice-roll-total">{total}</b>
        {isRobber && <span>Kẻ cướp xuất hiện!</span>}
      </div>
    </div>,
    document.body,
  );
}
