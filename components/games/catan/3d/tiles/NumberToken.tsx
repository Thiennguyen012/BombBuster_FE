"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferAttribute,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  type Group,
  type Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Points,
  PointsMaterial,
  SRGBColorSpace,
} from "three";
import type { CatanHex } from "../../../../../lib/games/catan/types";
import { TILE_TOP } from "../../../../../lib/games/catan/3d/toWorld";
import { pips } from "../../../../../lib/games/catan/text";
import { Bag, CLOCK, std, useDisposable } from "../common";
import type { TokenFx } from "../robber/robberStage";

export const TOKEN_R = 0.25;
export const TOKEN_Y = TILE_TOP + 0.36;
const LIT_S = 1.4;
const SPARKS = 14;

/** Mặt thẻ số: số (6 và 8 màu đỏ) và các chấm xác suất. */
function tokenTexture(n: number) {
  const size = 160;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const c = size / 2;
    ctx.fillStyle = "#f3e2bd";
    ctx.beginPath();
    ctx.arc(c, c, c - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#c39a5c";
    ctx.beginPath();
    ctx.arc(c, c, c - 8, 0, Math.PI * 2);
    ctx.stroke();
    const hot = n === 6 || n === 8;
    ctx.fillStyle = hot ? "#c62f25" : "#3a2716";
    ctx.font = `800 ${n >= 10 ? 66 : 76}px "Baloo 2 Variable", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(n), c, c - 10);
    const dots = pips(n);
    for (let i = 0; i < dots; i++) {
      ctx.beginPath();
      ctx.arc(c + (i - (dots - 1) / 2) * 15, c + 42, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function Token({
  hex,
  face,
  kit,
  lit,
  hidden,
  fx,
}: {
  hex: CatanHex;
  face: MeshStandardMaterial;
  kit: TokenKit;
  lit: boolean;
  hidden: boolean;
  fx?: TokenFx;
}) {
  const outer = useRef<Group>(null);
  const group = useRef<Group>(null);
  const tilt = useRef<Group>(null);
  const body = useRef<Mesh>(null);
  const shadeMesh = useRef<Mesh>(null);
  const sparks = useRef<Points>(null);
  const litAt = useRef<number | null>(null);
  const sparkPos = useMemo(() => new Float32Array(SPARKS * 3), []);
  const glow = useMemo(
    () =>
      new MeshStandardMaterial({
        color: "#d9b27a",
        emissive: "#ffcc33",
        emissiveIntensity: 0,
        roughness: 0.7,
        depthTest: false,
      }),
    [],
  );
  useEffect(() => () => glow.dispose(), [glow]);
  // Ô có Kẻ cướp: thẻ tối đi 55% (lớp phủ riêng từng thẻ, vật liệu mặt số dùng chung).
  const shade = useMemo(
    () =>
      new MeshBasicMaterial({
        color: "#000000",
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => shade.dispose(), [shade]);

  useFrame((state, dt) => {
    const g = group.current;
    if (!g) return;
    // Thu nhỏ dần rồi ẩn (đang xem cận cảnh cảng), hiện lại khi thôi.
    const o = outer.current;
    if (o) {
      const goal = hidden || (fx?.only && !fx.only.has(hex.id)) ? 0 : 1;
      const sc = o.scale.x;
      if (Math.abs(sc - goal) > 0.002) {
        const next = sc + (goal - sc) * Math.min(1, dt * 9);
        o.scale.setScalar(Math.abs(next - goal) < 0.01 ? goal : next);
        state.invalidate();
      }
      o.visible = o.scale.x > 0.01;
    }
    // Luôn quay mặt về camera trên trục Y, nghiêng nhẹ ra sau cho dễ đọc từ trên.
    const cam = state.camera.position;
    g.rotation.y = Math.atan2(cam.x - hex.x, cam.z - hex.y);
    if (lit && litAt.current === null) litAt.current = CLOCK.value;
    if (!lit) litAt.current = null;
    const k =
      litAt.current === null ? 1 : (CLOCK.value - litAt.current) / LIT_S;
    const on = k < 1;
    const bounce = on
      ? Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k) * 0.22
      : 0;
    // Kẻ cướp đáp xuống ô: thẻ bật lên 0,18, lắc lư rồi rơi lại chỗ cũ.
    const jolt = fx?.jolt?.hex === hex.id ? fx.jolt.k : -1;
    const jy =
      jolt >= 0 ? Math.sin(jolt * Math.PI) * 0.18 * (1 - jolt * 0.5) : 0;
    if (tilt.current)
      tilt.current.rotation.z =
        jolt >= 0 ? Math.sin(jolt * 18) * 0.25 * (1 - jolt) : 0;
    g.position.y = TOKEN_Y + bounce + jy;
    const dark = fx?.dark.get(hex.id) ?? 0;
    shade.opacity = 0.55 * dark;
    shade.depthTest = !!fx?.depth;
    if (shadeMesh.current) shadeMesh.current.visible = dark > 0.01;
    glow.emissiveIntensity = lit ? (on ? 1.6 * (1 - k) + 0.5 : 0.5) : 0;
    if (body.current) body.current.material = lit ? glow : kit.items.top;
    const p = sparks.current;
    if (p) {
      p.visible = on;
      if (on) {
        const pos = p.geometry.getAttribute("position") as BufferAttribute;
        for (let i = 0; i < SPARKS; i++) {
          const a = (i / SPARKS) * Math.PI * 2;
          const r = 0.1 + k * 0.45;
          pos.setXYZ(
            i,
            Math.cos(a) * r,
            Math.sin(a * 2) * 0.08 + k * 0.25,
            Math.sin(a) * r,
          );
        }
        pos.needsUpdate = true;
        (p.material as PointsMaterial).opacity = 1 - k;
      }
    }
    if (on) state.invalidate();
  });

  return (
    <group ref={outer} position={[hex.x, TOKEN_Y, hex.y]}>
      {/* Cọc gỗ cắm xuống ô. */}
      <mesh
        geometry={kit.items.peg}
        material={kit.items.wood}
        position={[0, -(TOKEN_Y - TILE_TOP) / 2 - 0.02, 0]}
        castShadow
        dispose={null}
      />
      <group ref={group}>
        <group ref={tilt}>
          <group rotation={[-0.38, 0, 0]}>
            <mesh
              ref={body}
              geometry={kit.items.disc}
              material={kit.items.top}
              rotation={[Math.PI / 2, 0, 0]}
              renderOrder={30}
              castShadow
              dispose={null}
            />
            <mesh
              geometry={kit.items.face}
              material={face}
              position={[0, 0, 0.026]}
              renderOrder={31}
              dispose={null}
            />
            <mesh
              ref={shadeMesh}
              geometry={kit.items.face}
              material={shade}
              position={[0, 0, 0.028]}
              renderOrder={32}
              visible={false}
              dispose={null}
            />
          </group>
        </group>
        <points
          ref={sparks}
          visible={false}
          material={kit.items.spark}
          dispose={null}
        >
          <bufferGeometry>
            <bufferAttribute
              attach="attributes-position"
              args={[sparkPos, 3]}
            />
          </bufferGeometry>
        </points>
      </group>
    </group>
  );
}

type TokenKit = Bag<{
  disc: CylinderGeometry;
  face: CircleGeometry;
  peg: CylinderGeometry;
  wood: MeshStandardMaterial;
  top: MeshStandardMaterial;
  spark: PointsMaterial;
}>;

/**
 * Thẻ số: đĩa gỗ dựng hơi nghiêng giữa ô, luôn quay về camera. Ô ra đúng số: đĩa nảy, sáng vàng,
 * bắn hạt. Ô có Kẻ cướp: thẻ tối đi (có `fx`) hoặc ẩn hẳn.
 */
export default function NumberTokens({
  hexes,
  robberHex,
  litNumber,
  hidden = false,
  fx,
}: {
  hexes: CatanHex[];
  robberHex: string;
  litNumber: number | null;
  /** Ẩn dần (camera đang cận cảnh cảng: thẻ số vẽ đè mọi thứ, che khung hình). */
  hidden?: boolean;
  /**
   * Kẻ cướp (bàn 3D): thẻ ô bị chặn vẫn hiện nhưng tối đi, bật lên khi Cướp đáp; đang quay phim thì
   * chỉ hiện thẻ ô liên quan và bị che theo độ sâu. Không có: ẩn hẳn thẻ ô có Kẻ cướp.
   */
  fx?: TokenFx;
}) {
  const kit: TokenKit = useDisposable(
    () =>
      new Bag({
        disc: new CylinderGeometry(TOKEN_R, TOKEN_R, 0.045, 28),
        face: new CircleGeometry(TOKEN_R * 0.93, 32),
        peg: new CylinderGeometry(0.018, 0.018, TOKEN_Y - TILE_TOP, 8),
        wood: std("#d6ae76", { flatShading: false, roughness: 0.75 }),
        // Đĩa số vẽ đè lên mọi thứ (không kiểm tra độ sâu) để luôn đọc được, kể cả sau núi cao.
        top: std("#d6ae76", {
          flatShading: false,
          roughness: 0.75,
          depthTest: false,
        }),
        spark: new PointsMaterial({
          color: "#ffe27a",
          size: 0.07,
          transparent: true,
          depthWrite: false,
        }),
      }),
    [],
  );
  const numbers = useMemo(
    () => [
      ...new Set(
        hexes.map((h) => h.number).filter((n): n is number => n !== null),
      ),
    ],
    [hexes],
  );
  const faces = useDisposable(() => {
    const map = new Map<number, MeshStandardMaterial>();
    for (const n of numbers)
      map.set(
        n,
        new MeshStandardMaterial({
          map: tokenTexture(n),
          roughness: 0.8,
          transparent: true,
          depthTest: false,
        }),
      );
    return {
      map,
      dispose: () =>
        map.forEach((m) => {
          m.map?.dispose();
          m.dispose();
        }),
    };
  }, [numbers]);

  // Đang quay phim Kẻ cướp: thẻ bị che theo độ sâu (bình thường vẽ đè mọi thứ để luôn đọc được).
  useFrame(() => {
    const depth = !!fx?.depth;
    if (kit.items.top.depthTest === depth) return;
    kit.items.top.depthTest = depth;
    faces.map.forEach((m) => {
      m.depthTest = depth;
    });
  });

  return (
    <>
      {hexes.map((hex) => {
        if (hex.number === null || (!fx && hex.id === robberHex)) return null;
        const face = faces.map.get(hex.number);
        if (!face) return null;
        return (
          <Token
            key={hex.id}
            hex={hex}
            face={face}
            kit={kit}
            lit={litNumber === hex.number}
            hidden={hidden}
            fx={fx}
          />
        );
      })}
    </>
  );
}
