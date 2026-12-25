"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  type InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  OctahedronGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CatanHex } from "../../../../../lib/games/catan/types";
import { between, tileRng } from "../../../../../lib/games/catan/3d/rng";
import {
  pointAt,
  polylineNearest,
} from "../../../../../lib/games/catan/3d/terrain";
import { TILE_TOP } from "../../../../../lib/games/catan/3d/toWorld";
import { windStrength } from "../../../../../lib/games/catan/3d/wind";
import {
  Bag,
  CLOCK,
  Instances,
  type Placement,
  type TileProps,
  insideHex,
  mergeColored,
  placementMatrix,
  std,
  useDisposable,
  withSway,
} from "../common";
import {
  type MassifStyle,
  type Ridge,
  crest,
  frame,
  halfWidth,
  lin,
  massif,
  smooth,
} from "./massif";
import {
  cloudPuffs,
  type Puff,
  puffGeometry,
  puffMaterial,
  puffTexture,
} from "../fx/cloudPuffs";
import { useQuality } from "../quality/QualityContext";
import { withFade } from "../readability";

/** Nhân màu từng cây rừng chân núi (xanh đậm, xanh nhạt, ngả vàng). */
const TREE_TINTS = ["#ffffff", "#dfe9d6", "#eefcd0", "#cbd8c6", "#f6f0cf"];
const ROLL_EVERY = 9;
const ROLL_S = 1.4;

/** Kiểu khối núi đá xám phủ tuyết (sRGB): chân vách sẫm → thân xám xanh → vân ấm → vai sáng. */
const ROCK = ["#41464f", "#565c66", "#6f7682", "#7c766b", "#8c9099"].map(lin);
const STONE: MassifStyle = {
  wall: ROCK,
  top: [ROCK[1], ROCK[4], ROCK[3]],
  hiAt: 1.1,
  snow: lin("#f1f4f9"),
  shoulder: 0.15,
  shoulderK: 0.2,
  rough: 1,
  spur: 0.55,
};

type Cloud = {
  cx: number;
  cz: number;
  r: number;
  y: number;
  phase: number;
  s: number;
  puffs: Puff[];
};
type Roll = {
  hex: CatanHex;
  x: number;
  z: number;
  dx: number;
  dz: number;
  h: number;
  phase: number;
};

/**
 * Núi: mỗi ô là một khối núi liền gồm dãy chính hình cung (đỉnh chính cao ~1.3–1.5, vài đỉnh phụ nối
 * bằng yên ngựa) và một dãy phụ thấp hơn; mép trống của khối núi là vách đá dựng đứng xuống mặt đất,
 * chân vách có đá vụn. Đám mây bông xốp bay vòng quanh đỉnh chính theo gió; cửa mỏ phát sáng ở chân
 * vách phía thung lũng giữa, mạch quặng lấp lánh, thỉnh thoảng đá lăn từ mép vách xuống.
 */
export default function MountainsTile({ hexes, seed, field }: TileProps) {
  const { tier, ambient } = useQuality();
  const kit = useDisposable(() => {
    const puffTex = puffTexture(4111);
    return new Bag({
      mine: mergeColored([
        {
          geometry: new BoxGeometry(0.012, 0.085, 0.016).translate(
            -0.043,
            0.042,
            0.004,
          ),
          color: "#7a5534",
        },
        {
          geometry: new BoxGeometry(0.012, 0.085, 0.016).translate(
            0.043,
            0.042,
            0.004,
          ),
          color: "#7a5534",
        },
        {
          geometry: new BoxGeometry(0.1, 0.014, 0.018).translate(
            0,
            0.088,
            0.004,
          ),
          color: "#7a5534",
        },
        {
          geometry: new BoxGeometry(0.11, 0.008, 0.06).translate(
            0,
            0.002,
            0.02,
          ),
          color: "#5a4a3c",
        },
      ]),
      mouth: new BoxGeometry(0.075, 0.075, 0.02).translate(0, 0.037, -0.004),
      ore: new OctahedronGeometry(0.024, 0),
      stone: new DodecahedronGeometry(0.028, 0),
      boulder: new DodecahedronGeometry(1, 0),
      // Rừng chân núi: thông (tán tầng) và cây lá rộng.
      pine: mergeColored([
        {
          geometry: new CylinderGeometry(0.012, 0.017, 0.06, 7).translate(
            0,
            0.03,
            0,
          ),
          color: "#5a3e27",
        },
        {
          geometry: new ConeGeometry(0.07, 0.13, 9).translate(0, 0.11, 0),
          color: "#1f5634",
        },
        {
          geometry: new ConeGeometry(0.054, 0.11, 9).translate(0, 0.175, 0),
          color: "#29683d",
        },
        {
          geometry: new ConeGeometry(0.036, 0.085, 9).translate(0, 0.235, 0),
          color: "#337a47",
        },
      ]),
      leafy: mergeColored([
        {
          geometry: new CylinderGeometry(0.013, 0.018, 0.08, 7).translate(
            0,
            0.04,
            0,
          ),
          color: "#6d4b2c",
        },
        {
          geometry: new IcosahedronGeometry(0.07, 1)
            .scale(1, 0.85, 1)
            .translate(0, 0.13, 0),
          color: "#3f8a3b",
        },
        {
          geometry: new IcosahedronGeometry(0.045, 1).translate(
            0.035,
            0.18,
            0.015,
          ),
          color: "#4f9c45",
        },
      ]),
      treeMat: withFade(withSway(std("#ffffff", { vertexColors: true }), 0.08)),
      puff: puffGeometry(),
      puffTex,
      mat: std("#ffffff", { vertexColors: true }),
      rockMat: withFade(
        std("#ffffff", { vertexColors: true, roughness: 0.92 }),
      ),
      boulderMat: std("#5f646d", { roughness: 0.95, flatShading: true }),
      mouthMat: std("#ffb347", { emissive: "#ff9a2e", emissiveIntensity: 1.4 }),
      oreMat: new MeshStandardMaterial({
        color: "#43c1ea",
        emissive: "#1fb6ff",
        emissiveIntensity: 0.8,
        roughness: 0.25,
        metalness: 0.2,
        flatShading: true,
      }),
      cloudMat: puffMaterial(puffTex, 0.72),
      stoneMat: std("#7c7f86"),
    });
  }, []);

  const scene = useMemo(() => {
    const ridges: { hex: CatanHex; ridge: Ridge }[] = [];
    const boulders: Placement[] = [];
    const pines: Placement[] = [];
    const leafy: Placement[] = [];
    const pineTints: string[] = [];
    const leafyTints: string[] = [];
    const mines: Placement[] = [];
    const ores: Placement[] = [];
    const clouds: Cloud[] = [];
    const rolls: Roll[] = [];
    const lush = tier.density >= 0.6;
    for (const hex of hexes) {
      const rng = tileRng(seed, `mountains:${hex.id}`);
      const f = field.feature(hex);
      const ground = (dx: number, dz: number) =>
        field.y(hex, hex.x + dx, hex.y + dz);
      // Dãy chính lấy từ terrain.ts (cung quanh tâm), đỉnh cao nhất thành đỉnh chính.
      f.ranges.forEach((rg, ri) => {
        const main = ri === 0;
        const best = rg.summits.reduce(
          (b, s, i) => (s.h > rg.summits[b].h ? i : b),
          0,
        );
        const ridge: Ridge = {
          pts: rg.pts,
          summits: rg.summits.map((s, i) => ({
            t: s.t,
            h: main
              ? i === best
                ? between(rng, 1.32, 1.5)
                : between(rng, 0.82, 1.08)
              : between(rng, 0.66, 0.84),
          })),
          saddle: main ? between(rng, 0.5, 0.62) : between(rng, 0.36, 0.44),
          w: main ? 0.23 : 0.15,
          seed: Math.floor(rng() * 1000),
        };
        ridges.push({ hex, ridge });
        const topH = Math.max(...ridge.summits.map((s) => s.h));
        // Đá vụn dưới chân vách.
        const nb = Math.round((lush ? 9 : 4) * (main ? 1 : 0.6));
        for (let k = 0; k < nb; k++) {
          const t = between(rng, 0.05, 0.95);
          const fr = frame(ridge.pts, t);
          const side = rng() < 0.5 ? -1 : 1;
          const d = halfWidth(ridge, t, topH) + between(rng, 0.03, 0.07);
          const x = fr.x + fr.nx * side * d;
          const z = fr.z + fr.nz * side * d;
          const s = between(rng, 0.018, 0.04);
          boulders.push({
            p: [hex.x + x, ground(x, z) + s * 0.3, hex.y + z],
            ry: rng() * 6.28,
            rx: rng(),
            s: [s * 1.3, s, s],
          });
        }
        if (!main) return;
        // Cửa mỏ ở chân vách phía thung lũng (phía tâm ô), dưới đỉnh chính.
        const sm = ridge.summits[best];
        const fr = frame(ridge.pts, sm.t);
        const toward = fr.nx * -fr.x + fr.nz * -fr.z > 0 ? 1 : -1;
        const inX = fr.nx * toward;
        const inZ = fr.nz * toward;
        const d = halfWidth(ridge, sm.t, topH) + 0.03;
        const mx = fr.x + inX * d;
        const mz = fr.z + inZ * d;
        const facing = Math.atan2(inX, inZ);
        mines.push({
          p: [hex.x + mx, ground(mx, mz) - 0.005, hex.y + mz],
          ry: facing,
        });
        const nOre = Math.max(2, Math.round(5 * tier.density));
        for (let k = 0; k < nOre; k++) {
          const sd = k % 2 ? 1 : -1;
          const ox =
            mx +
            -inZ * sd * between(rng, 0.06, 0.1) +
            inX * between(rng, 0, 0.05);
          const oz =
            mz +
            inX * sd * between(rng, 0.06, 0.1) +
            inZ * between(rng, 0, 0.05);
          ores.push({
            p: [hex.x + ox, ground(ox, oz) + 0.01, hex.y + oz],
            ry: rng() * 6.28,
            rx: rng() * 6.28,
            s: between(rng, 0.6, 1.2),
          });
        }
        // Đá lăn từ mép vách dưới một đỉnh phụ xuống thung lũng.
        const other = ridge.summits.find((_, i) => i !== best) ?? sm;
        const fo = frame(ridge.pts, other.t);
        const ex = fo.x + fo.nx * toward * halfWidth(ridge, other.t, topH);
        const ez = fo.z + fo.nz * toward * halfWidth(ridge, other.t, topH);
        rolls.push({
          hex,
          x: hex.x + ex,
          z: hex.y + ez,
          dx: fo.nx * toward,
          dz: fo.nz * toward,
          h: 0.15 + 0.2 * (crest(ridge, other.t) / topH),
          phase: rng() * ROLL_EVERY,
        });
        // Mây bông bay vòng quanh đỉnh chính, lưng chừng núi.
        const nCloud = tier.density < 0.6 ? 1 : tier.density < 0.9 ? 2 : 3;
        const nPuff = tier.density < 0.6 ? 7 : tier.density < 0.9 ? 10 : 14;
        const [px, pz] = pointAt(ridge.pts, sm.t);
        for (let k = 0; k < nCloud; k++)
          clouds.push({
            cx: hex.x + px,
            cz: hex.y + pz,
            r: between(rng, 0.24, 0.34),
            y: TILE_TOP + between(rng, 0.8, 1.15),
            phase: (k / nCloud) * Math.PI * 2 + rng(),
            s: between(rng, 0.4, 0.55),
            puffs: cloudPuffs(Math.floor(rng() * 1e6), nPuff),
          });
      });
      // Rừng xanh dưới chân núi: cây mọc dày sát chân vách (thung lũng giữa và rìa ngoài), thưa dần ra xa,
      // không mọc trên khối núi, trước cửa mỏ hay chỗ thẻ số.
      const tops = ridges
        .filter((r) => r.hex === hex)
        .map((r) => ({
          r: r.ridge,
          top: Math.max(...r.ridge.summits.map((s) => s.h)),
        }));
      const footGap = (x: number, z: number) => {
        let gap = Infinity;
        for (const { r, top } of tops) {
          const { d, t } = polylineNearest(r.pts, x, z);
          gap = Math.min(
            gap,
            d - halfWidth(r, Math.min(1, Math.max(0, t)), top),
          );
        }
        return gap;
      };
      const mine = mines[mines.length - 1];
      const want = Math.round((lush ? 34 : 16) * Math.max(0.5, tier.density));
      const placed: [number, number][] = [];
      for (let k = 0; k < want * 8 && placed.length < want; k++) {
        const x = between(rng, -0.8, 0.8);
        const z = between(rng, -0.8, 0.8);
        if (!insideHex(x, z, 0.76) || Math.hypot(x, z) < 0.2) continue;
        const gap = footGap(x, z);
        // Gần chân vách thì dày, xa dần thì thưa.
        if (gap < 0.035 || rng() > 1 - smooth(0.04, 0.28, gap) * 0.85) continue;
        if (
          mine &&
          Math.hypot(hex.x + x - mine.p[0], hex.y + z - mine.p[2]) < 0.13
        )
          continue;
        if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.06))
          continue;
        placed.push([x, z]);
        const sc = between(rng, 0.65, 1.25);
        const pl: Placement = {
          p: [hex.x + x, ground(x, z) - 0.005, hex.y + z],
          ry: rng() * 6.28,
          s: [sc, sc * between(rng, 0.85, 1.3), sc],
        };
        const tint = TREE_TINTS[Math.floor(rng() * TREE_TINTS.length)];
        if (rng() < 0.7) {
          pines.push(pl);
          pineTints.push(tint);
        } else {
          leafy.push(pl);
          leafyTints.push(tint);
        }
      }
    }
    return {
      ridges,
      boulders,
      pines,
      leafy,
      pineTints,
      leafyTints,
      mines,
      ores,
      clouds,
      rolls,
    };
  }, [hexes, seed, field, tier.density]);

  const terrainSeg = tier.terrainSeg;
  const massifs = useDisposable(() => {
    const N = Math.round(terrainSeg * 3.6);
    const M = Math.max(10, Math.round(terrainSeg * 0.9));
    const parts = scene.ridges.map(({ hex, ridge }) =>
      massif(field, hex, ridge, N, M, STONE),
    );
    const g = mergeGeometries(parts, false) ?? new BufferGeometry();
    parts.forEach((p) => p.dispose());
    return g;
  }, [scene, field, terrainSeg]);

  const puffItems = useMemo(
    () =>
      scene.clouds.flatMap((c) =>
        c.puffs.map((p): Placement => ({
          p: [c.cx + p.x * c.s, c.y + p.y * c.s, c.cz + p.z * c.s],
          s: p.s * c.s,
        })),
      ),
    [scene],
  );
  const cloudAngles = useRef<number[]>([]);
  const stones = useRef<InstancedMesh>(null);
  const cloudRef = useRef<InstancedMesh>(null);
  const matrix = useMemo(() => new Matrix4(), []);
  const stoneItems = useMemo(
    () => scene.rolls.map((r): Placement => ({ p: [r.x, 0, r.z], s: 0 })),
    [scene.rolls],
  );
  const { oreMat, mouthMat } = kit.items;
  useFrame((_, delta) => {
    const t = CLOCK.value;
    if (!ambient) return;
    oreMat.emissiveIntensity =
      0.65 + 0.55 * Math.max(0, Math.sin(t * 2.3)) ** 3;
    mouthMat.emissiveIntensity =
      1.25 + Math.sin(t * 9) * 0.12 + Math.sin(t * 5.3) * 0.15;
    const dt = Math.min(delta, 0.1);
    let n = 0;
    scene.clouds.forEach((c, i) => {
      // Mây quay nhanh hơn khi gió giật; từng mảng cuộn nhẹ và phồng xẹp như khói.
      const a =
        (cloudAngles.current[i] ?? c.phase) +
        dt * (0.1 + 0.25 * windStrength(c.cx, c.cz, t));
      cloudAngles.current[i] = a;
      const ox = c.cx + Math.cos(a) * c.r;
      const oz = c.cz + Math.sin(a) * c.r;
      const tx = -Math.sin(a);
      const tz = Math.cos(a);
      const bob = Math.sin(t * 0.5 + c.phase) * 0.025;
      c.puffs.forEach((p, j) => {
        const churn = Math.sin(t * 0.35 + j * 1.7) * 0.04;
        const lx = (p.x + churn) * c.s;
        const lz = p.z * c.s;
        cloudRef.current?.setMatrixAt(
          n++,
          placementMatrix(
            {
              p: [
                ox + tx * lx + Math.cos(a) * lz,
                c.y + bob + (p.y + Math.sin(t * 0.4 + j) * 0.015) * c.s,
                oz + tz * lx + Math.sin(a) * lz,
              ],
              s: p.s * c.s * (1 + 0.07 * Math.sin(t * 0.55 + j * 2.1)),
            },
            matrix,
          ),
        );
      });
    });
    if (cloudRef.current) cloudRef.current.instanceMatrix.needsUpdate = true;
    const mesh = stones.current;
    if (!mesh) return;
    scene.rolls.forEach((r, i) => {
      const k = ((t + r.phase) % ROLL_EVERY) / ROLL_S;
      const on = k < 1;
      const d = on ? k * 0.25 : 0;
      const gx = r.x + r.dx * d;
      const gz = r.z + r.dz * d;
      const y = field.y(r.hex, gx, gz) + (on ? r.h * (1 - k) ** 2 + 0.028 : 0);
      mesh.setMatrixAt(
        i,
        placementMatrix(
          { p: [gx, y, gz], rx: k * 9, rz: k * 7, s: on ? 1 : 0 },
          matrix,
        ),
      );
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  const {
    mine,
    mouth,
    ore,
    stone,
    boulder,
    pine,
    leafy,
    treeMat,
    puff,
    mat,
    rockMat,
    boulderMat,
    cloudMat,
    stoneMat,
  } = kit.items;
  return (
    <>
      <mesh
        geometry={massifs}
        material={rockMat}
        castShadow
        receiveShadow
        dispose={null}
      />
      <Instances
        geometry={boulder}
        material={boulderMat}
        items={scene.boulders}
      />
      <Instances
        geometry={pine}
        material={treeMat}
        items={scene.pines}
        colors={scene.pineTints}
      />
      <Instances
        geometry={leafy}
        material={treeMat}
        items={scene.leafy}
        colors={scene.leafyTints}
      />
      <Instances geometry={mine} material={mat} items={scene.mines} />
      <Instances
        geometry={mouth}
        material={mouthMat}
        items={scene.mines}
        castShadow={false}
      />
      <Instances
        geometry={ore}
        material={oreMat}
        items={scene.ores}
        castShadow={false}
      />
      <Instances
        geometry={stone}
        material={stoneMat}
        items={stoneItems}
        meshRef={stones}
      />
      <Instances
        geometry={puff}
        material={cloudMat}
        items={puffItems}
        meshRef={cloudRef}
        castShadow={false}
      />
    </>
  );
}
