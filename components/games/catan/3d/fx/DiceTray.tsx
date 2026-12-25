"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  Euler,
  type Group,
  Matrix4,
  type Mesh,
  MeshStandardMaterial,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from "three";
import {
  BOX_FACE_VALUES,
  DICE_FPS,
  DICE_THROW_S,
  DIE_SIZE,
  FACE_NORMAL,
  TRAY,
  simulateDiceThrow,
} from "../../../../../lib/games/catan/3d/dice";
import {
  TRAY_ROCKS,
  TRAY_SAND,
  TRAY_SCALE,
  TRAY_YAW,
  type Vec2,
} from "../../../../../lib/games/catan/3d/toWorld";
import { CLOCK, mergeColored, useDisposable } from "../common";

/** Sau khi xúc xắc dừng, giữ kết quả bao lâu rồi mới sang bước chia tài nguyên. */
export const DICE_HOLD_S = 1.3;
const TRAY_Y = 0.12;
const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [
    [0.27, 0.27],
    [0.73, 0.73],
  ],
  3: [
    [0.25, 0.25],
    [0.5, 0.5],
    [0.75, 0.75],
  ],
  4: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  5: [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.5, 0.5],
    [0.25, 0.75],
    [0.75, 0.75],
  ],
  6: [
    [0.27, 0.22],
    [0.73, 0.22],
    [0.27, 0.5],
    [0.73, 0.5],
    [0.27, 0.78],
    [0.73, 0.78],
  ],
};

/** Ô của mặt `value` trong ảnh gộp 3 × 2 (cột, hàng; hàng 0 ở trên). */
const atlasCell = (value: number) =>
  [(value - 1) % 3, Math.floor((value - 1) / 3)] as const;

/**
 * Sáu mặt xúc xắc trong một ảnh 3 × 2: mỗi viên một vật liệu, một lượt vẽ (trước đây mỗi mặt một
 * vật liệu là sáu lượt vẽ mỗi viên, cả ở lượt bóng đổ).
 */
function faceAtlas() {
  const s = 128;
  const canvas = document.createElement("canvas");
  canvas.width = s * 3;
  canvas.height = s * 2;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    for (let value = 1; value <= 6; value++) {
      const [col, row] = atlasCell(value);
      ctx.save();
      ctx.translate(col * s, row * s);
      ctx.fillStyle = "#fbf6ea";
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = "#d9cdb2";
      ctx.lineWidth = 10;
      ctx.strokeRect(0, 0, s, s);
      ctx.fillStyle = value === 1 ? "#c62f25" : "#2a1f17";
      for (const [x, y] of PIPS[value]) {
        ctx.beginPath();
        ctx.arc(x * s, y * s, value === 1 ? 15 : 11, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Khối xúc xắc: mỗi mặt (theo BOX_FACE_VALUES) trỏ vào ô của nó trong ảnh gộp, bỏ nhóm vật liệu. */
function dieGeometry() {
  const g = new BoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE);
  const uv = g.getAttribute("uv");
  BOX_FACE_VALUES.forEach((value, face) => {
    const [col, row] = atlasCell(value);
    // BoxGeometry 1 × 1 × 1 đoạn: mỗi mặt 4 đỉnh liền nhau. Ảnh lật dọc: hàng 0 ở nửa trên.
    for (let i = face * 4; i < face * 4 + 4; i++)
      uv.setXY(i, (col + uv.getX(i)) / 3, (1 - row + uv.getY(i)) / 2);
  });
  uv.needsUpdate = true;
  g.clearGroups();
  return g;
}

/**
 * Khay gỗ, nỉ, bốn thành và đá quanh chân (toạ độ trong khay) gộp một khối tô màu theo đỉnh: một
 * lượt vẽ thay vì mười một.
 */
function trayBody() {
  const floor = () =>
    new BoxGeometry(TRAY.w * 2 + 0.16, 0.05, TRAY.d * 2 + 0.16);
  const m = new Matrix4();
  const q = new Quaternion();
  const at = (
    g: BoxGeometry | DodecahedronGeometry,
    p: [number, number, number],
    r: [number, number, number] = [0, 0, 0],
    sc: [number, number, number] = [1, 1, 1],
  ) =>
    g.applyMatrix4(
      m.compose(
        new Vector3(...p),
        q.setFromEuler(new Euler(...r)),
        new Vector3(...sc),
      ),
    );
  const wood = "#9a6a3e";
  return mergeColored([
    { geometry: at(floor(), [0, -0.025, 0]), color: wood },
    {
      geometry: at(floor(), [0, 0.001, 0], undefined, [0.93, 0.02, 0.9]),
      color: "#2f6b4f",
    },
    ...[-1, 1].map((s) => ({
      geometry: at(new BoxGeometry(TRAY.w * 2 + 0.16, 0.12, 0.06), [
        0,
        0.05,
        s * (TRAY.d + 0.05),
      ]),
      color: wood,
    })),
    ...[-1, 1].map((s) => ({
      geometry: at(new BoxGeometry(0.06, 0.12, TRAY.d * 2 + 0.16), [
        s * (TRAY.w + 0.05),
        0.05,
        0,
      ]),
      color: wood,
    })),
    ...TRAY_ROCKS.map(([x, z, s], i) => ({
      geometry: at(
        new DodecahedronGeometry(1, 0),
        [x, -0.06, z],
        [i, i * 1.7, 0],
        [s * 1.3, s, s],
      ),
      color: "#7d7a74",
    })),
  ]);
}

export type DiceRoll = {
  key: string;
  dice: [number, number];
  /** Xúc xắc vừa dừng (hiện tổng / cảnh báo 7). */
  onSettled: () => void;
  /** Hết thời gian giữ kết quả: sang bước chia tài nguyên. */
  onDone: () => void;
};

const UP = new Vector3(0, 1, 0);

/**
 * Bãi cát nhỏ đỡ khay (toạ độ trong khay): gò elip thoải từ dưới mặt biển lên sát đáy khay, cát khô
 * ở trên, cát ướt sẫm ở chân. Khay nằm trên đất chứ không lơ lửng trên biển.
 */
function sandbar() {
  const g = new CylinderGeometry(1, TRAY_SAND.flare, 0.2, 28, 3);
  g.translate(0, -0.15, 0);
  g.scale(TRAY_SAND.x, 1, TRAY_SAND.z);
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  const dry = new Color("#e6d29b");
  const wet = new Color("#a98f5f");
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    // Mép trên hơi lượn để bãi cát không tròn đều.
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    if (pos.getY(i) > -0.06) pos.setY(i, pos.getY(i) + Math.sin(a * 3) * 0.006);
    const k = Math.min(1, Math.max(0, (pos.getY(i) + 0.22) / 0.15));
    c.copy(wet).lerp(dry, k);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Hai viên xúc xắc 3D ném lên khay gỗ ở mép đảo. Quỹ đạo định sẵn theo khoá lần tung (mọi máy thấy
 * cùng một cú ném), mặt ngửa luôn đúng kết quả server. Không tung thì để yên kết quả gần nhất.
 */
export default function DiceTray({
  at,
  roll,
  resting,
}: {
  at: Vec2;
  roll: DiceRoll | null;
  resting: [number, number] | null;
}) {
  const kit = useDisposable(() => {
    const atlas = faceAtlas();
    return {
      die: dieGeometry(),
      dieMat: new MeshStandardMaterial({ map: atlas, roughness: 0.45 }),
      body: trayBody(),
      bodyMat: new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        flatShading: true,
      }),
      sand: sandbar(),
      sandMat: new MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
      dispose() {
        this.die.dispose();
        this.dieMat.dispose();
        atlas.dispose();
        this.body.dispose();
        this.bodyMat.dispose();
        this.sand.dispose();
        this.sandMat.dispose();
      },
    };
  }, []);

  const throwData = useMemo(
    () => (roll ? simulateDiceThrow(roll.key, roll.dice) : null),
    [roll],
  );
  const bodies = [useRef<Group>(null), useRef<Group>(null)];
  const inner = [useRef<Mesh>(null), useRef<Mesh>(null)];
  const run = useRef<{
    key: string;
    at: number;
    settled: boolean;
    done: boolean;
  } | null>(null);
  const latest = useRef(roll);
  useEffect(() => {
    latest.current = roll;
  });

  // Kết quả nằm yên: mặt đúng số hướng lên, đặt cạnh nhau trong khay.
  const restPose = useMemo(
    () =>
      (resting ?? [1, 1]).map((v, i) => ({
        pos: new Vector3(-0.2 + i * 0.42, DIE_SIZE / 2, i ? -0.08 : 0.1),
        body: new Quaternion().setFromAxisAngle(UP, i ? 0.5 : -0.3),
        fix: new Quaternion().setFromUnitVectors(FACE_NORMAL[v], UP),
      })),
    [resting],
  );

  useFrame((state) => {
    const r = latest.current;
    const data = throwData;
    if (!r || !data) {
      run.current = null;
      bodies.forEach((b, i) => {
        if (!b.current) return;
        b.current.visible = !!resting;
        b.current.position.copy(restPose[i].pos);
        b.current.quaternion.copy(restPose[i].body);
        inner[i].current?.quaternion.copy(restPose[i].fix);
      });
      return;
    }
    if (run.current?.key !== r.key)
      run.current = {
        key: r.key,
        at: CLOCK.value,
        settled: false,
        done: false,
      };
    const t = CLOCK.value - run.current.at;
    const f = Math.min(data.frameCount - 1, t * DICE_FPS);
    const f0 = Math.floor(f);
    const f1 = Math.min(data.frameCount - 1, f0 + 1);
    const k = f - f0;
    bodies.forEach((b, i) => {
      const g = b.current;
      if (!g) return;
      g.visible = true;
      const a = data.frames[i];
      const o0 = f0 * 7;
      const o1 = f1 * 7;
      g.position.set(
        a[o0] + (a[o1] - a[o0]) * k,
        a[o0 + 1] + (a[o1 + 1] - a[o0 + 1]) * k,
        a[o0 + 2] + (a[o1 + 2] - a[o0 + 2]) * k,
      );
      g.quaternion
        .set(a[o0 + 3], a[o0 + 4], a[o0 + 5], a[o0 + 6])
        .slerp(new Quaternion(a[o1 + 3], a[o1 + 4], a[o1 + 5], a[o1 + 6]), k);
      inner[i].current?.quaternion.set(...data.fix[i]);
    });
    if (!run.current.settled && t >= DICE_THROW_S) {
      run.current.settled = true;
      r.onSettled();
    }
    if (!run.current.done && t >= DICE_THROW_S + DICE_HOLD_S) {
      run.current.done = true;
      r.onDone();
    }
    if (!run.current.done) state.invalidate();
  });

  return (
    <group
      position={[at[0], TRAY_Y, at[1]]}
      rotation={[0, TRAY_YAW, 0]}
      scale={TRAY_SCALE}
    >
      {/* Khay, nỉ, thành khay, đá: một khối gộp sẵn. */}
      <mesh
        geometry={kit.body}
        material={kit.bodyMat}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        geometry={kit.sand}
        material={kit.sandMat}
        receiveShadow
        dispose={null}
      />
      {[0, 1].map((i) => (
        <group key={i} ref={bodies[i]} visible={false}>
          <mesh
            ref={inner[i]}
            geometry={kit.die}
            material={kit.dieMat}
            castShadow
            dispose={null}
          />
        </group>
      ))}
    </group>
  );
}
