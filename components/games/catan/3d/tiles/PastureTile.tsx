"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  type InstancedMesh,
  Matrix4,
  OctahedronGeometry,
} from "three";
import type { CatanHex } from "../../../../../lib/games/catan/types";
import { between, tileRng } from "../../../../../lib/games/catan/3d/rng";
import {
  Bag,
  CLOCK,
  Instances,
  type Placement,
  type TileProps,
  dense,
  impactScare,
  mergeColored,
  placementMatrix,
  scatter,
  std,
  useDisposable,
  withSway,
} from "../common";
import { useQuality } from "../quality/QualityContext";
import { withFade } from "../readability";

const FLOWER_COLORS = [
  "#ff6f91",
  "#ffd23f",
  "#ffffff",
  "#b58cff",
  "#ff8c42",
  "#6fc8ff",
];
/** Chu kỳ của đàn cừu: đi WALK_S giây rồi đứng gặm cỏ phần còn lại. */
const CYCLE_S = 16;
const WALK_S = 7;
const FLOCK_R = 0.42;
const FENCE_R = 0.64;

type Flock = {
  hex: CatanHex;
  theta0: number;
  dir: 1 | -1;
  /** Vị trí từng con trong đội hình (hệ toạ độ của đàn) + pha riêng + cỡ (cừu non nhỏ hơn). */
  sheep: { ox: number; oz: number; phase: number; s: number }[];
};

/** Quãng "đã đi" (giây đi bộ) tới thời điểm t: tăng tốc / giảm tốc mượt, đứng yên khi gặm cỏ. */
function walked(t: number) {
  const cycles = Math.floor(t / CYCLE_S);
  const tau = t - cycles * CYCLE_S;
  const w =
    tau < WALK_S
      ? tau - (Math.sin((2 * Math.PI * tau) / WALK_S) * WALK_S) / (2 * Math.PI)
      : WALK_S;
  return { dist: cycles * WALK_S + w, walking: tau < WALK_S };
}

/**
 * Đồng cỏ trên đồi: cây đơn độc, bụi cây, hoa dại nhiều màu, cỏ lay theo gió, hàng rào gỗ uốn theo
 * dốc, một đàn 6–9 con cừu cùng di chuyển rồi dừng lại gặm cỏ.
 */
export default function PastureTile({ hexes, seed, field }: TileProps) {
  const { tier, ambient } = useQuality();
  const kit = useDisposable(() => {
    const legs = [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) => ({
        geometry: new BoxGeometry(0.011, 0.036, 0.011).translate(
          sx * 0.03,
          0.018,
          sz * 0.019,
        ),
        color: "#3b3330",
      })),
    );
    const blades = [0, 1, 2].map((i) => {
      const a = (i / 3) * Math.PI * 2;
      return {
        geometry: new ConeGeometry(0.008, 0.06, 3)
          .translate(0, 0.03, 0)
          .rotateZ(Math.cos(a) * 0.3)
          .rotateX(Math.sin(a) * 0.3),
        color: i === 1 ? "#5d9c38" : "#73b545",
      };
    });
    return new Bag({
      sheep: mergeColored([
        {
          geometry: new IcosahedronGeometry(0.047, 2)
            .scale(1.35, 0.95, 1)
            .translate(0, 0.062, 0),
          color: "#f6f2ea",
        },
        {
          geometry: new BoxGeometry(0.036, 0.034, 0.03).translate(
            0.068,
            0.074,
            0,
          ),
          color: "#3b3330",
        },
        ...legs,
      ]),
      post: mergeColored([
        {
          geometry: new BoxGeometry(0.016, 0.085, 0.016).translate(0, 0.04, 0),
          color: "#8b6240",
        },
      ]),
      rail: mergeColored([
        {
          geometry: new BoxGeometry(0.16, 0.011, 0.009).translate(0, 0.06, 0),
          color: "#a0764c",
        },
        {
          geometry: new BoxGeometry(0.16, 0.011, 0.009).translate(0, 0.03, 0),
          color: "#a0764c",
        },
      ]),
      tree: mergeColored([
        {
          geometry: new CylinderGeometry(0.018, 0.026, 0.13, 8).translate(
            0,
            0.065,
            0,
          ),
          color: "#6d4b2c",
        },
        {
          geometry: new IcosahedronGeometry(0.1, 2)
            .scale(1, 0.8, 1)
            .translate(0, 0.19, 0),
          color: "#5ea644",
        },
        {
          geometry: new IcosahedronGeometry(0.06, 1).translate(
            0.06,
            0.24,
            0.03,
          ),
          color: "#6db84f",
        },
      ]),
      bush: mergeColored([
        {
          geometry: new IcosahedronGeometry(0.04, 1)
            .scale(1.3, 0.8, 1)
            .translate(0, 0.022, 0),
          color: "#4f9a3a",
        },
        {
          geometry: new IcosahedronGeometry(0.028, 1).translate(
            0.03,
            0.03,
            0.01,
          ),
          color: "#5fae45",
        },
      ]),
      grass: mergeColored(blades),
      flower: mergeColored([
        {
          geometry: new BoxGeometry(0.003, 0.03, 0.003).translate(0, 0.015, 0),
          color: "#3d7a2e",
        },
        {
          geometry: new OctahedronGeometry(0.012, 0).translate(0, 0.032, 0),
          color: "#ffffff",
        },
      ]),
      mat: std("#ffffff", { vertexColors: true }),
      sway: withFade(withSway(std("#ffffff", { vertexColors: true }), 0.09)),
      soft: withSway(std("#ffffff", { vertexColors: true }), 0.45),
    });
  }, []);

  const scene = useMemo(() => {
    const posts: Placement[] = [];
    const rails: Placement[] = [];
    const trees: Placement[] = [];
    const bushes: Placement[] = [];
    const grass: Placement[] = [];
    const flowers: Placement[] = [];
    const flowerColors: string[] = [];
    const flocks: Flock[] = [];
    for (const hex of hexes) {
      const rng = tileRng(seed, `pasture:${hex.id}`);
      const at = (dx: number, dz: number): [number, number, number] => [
        hex.x + dx,
        field.y(hex, hex.x + dx, hex.y + dz),
        hex.y + dz,
      ];
      // Hàng rào: cung 7 cột gần mép ô, ván nối các cột uốn theo dốc.
      const fa = rng() * Math.PI * 2;
      const span = between(rng, 1.4, 1.9);
      const fence = Array.from({ length: 7 }, (_, i) => {
        const a = fa + (i / 6) * span;
        return at(Math.cos(a) * FENCE_R, Math.sin(a) * FENCE_R);
      });
      fence.forEach((p, i) => {
        posts.push({ p });
        const q = fence[i + 1];
        if (!q) return;
        const len = Math.hypot(q[0] - p[0], q[2] - p[2]);
        rails.push({
          p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2],
          ry: -Math.atan2(q[2] - p[2], q[0] - p[0]),
          rz: Math.atan2(q[1] - p[1], len),
          s: [len / 0.16, 1, 1],
        });
      });
      const avoid = [
        {
          x: Math.cos(fa + span / 2) * FENCE_R,
          z: Math.sin(fa + span / 2) * FENCE_R,
          r: 0.32,
        },
      ];
      // Cây đơn độc phía đối diện hàng rào.
      const lone = rng() < 0.5 ? 1 : 2;
      for (let i = 0; i < lone; i++) {
        const a =
          fa +
          span / 2 +
          Math.PI +
          (i - (lone - 1) / 2) * 0.9 +
          between(rng, -0.2, 0.2);
        const r = between(rng, 0.6, 0.68);
        const s = between(rng, 0.85, 1.15);
        trees.push({
          p: at(Math.cos(a) * r, Math.sin(a) * r),
          ry: rng() * 6.28,
          s,
        });
        avoid.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, r: 0.16 });
      }
      for (const [dx, dz] of scatter(rng, dense(7, tier.density, 3), {
        minR: 0.58,
        maxR: 0.78,
        gap: 0.1,
        avoid,
      }))
        bushes.push({
          p: at(dx, dz),
          ry: rng() * 6.28,
          s: between(rng, 0.7, 1.25),
        });
      for (const [dx, dz] of scatter(rng, dense(45, tier.density, 12), {
        minR: 0.2,
        maxR: 0.8,
        gap: 0.05,
      }))
        grass.push({
          p: at(dx, dz),
          ry: rng() * 6.28,
          s: between(rng, 0.8, 1.4),
        });
      // Hoa mọc thành từng khóm cùng màu.
      const patches = dense(9, tier.density, 3);
      for (let k = 0; k < patches; k++) {
        const color = FLOWER_COLORS[Math.floor(rng() * FLOWER_COLORS.length)];
        const [cx, cz] = scatter(rng, 1, {
          minR: 0.22,
          maxR: 0.74,
          gap: 0,
        })[0] ?? [0.5, 0];
        const n = 4 + Math.floor(rng() * 6);
        for (let i = 0; i < n; i++) {
          const dx = cx + between(rng, -0.07, 0.07);
          const dz = cz + between(rng, -0.07, 0.07);
          flowers.push({
            p: at(dx, dz),
            ry: rng() * 6.28,
            s: between(rng, 0.8, 1.3),
          });
          flowerColors.push(color);
        }
      }
      // Đàn cừu: 6–9 con (cừu non nhỏ hơn) xếp đội hình lỏng quanh tâm đàn.
      const count = Math.round(
        between(rng, 6, tier.density < 0.6 ? 6.99 : 9.99),
      );
      const members: Flock["sheep"] = [];
      for (let tries = 0; members.length < count && tries < 200; tries++) {
        const ox = between(rng, -0.17, 0.17);
        const oz = between(rng, -0.12, 0.12);
        if (members.some((m) => Math.hypot(m.ox - ox, m.oz - oz) < 0.085))
          continue;
        members.push({
          ox,
          oz,
          phase: rng() * Math.PI * 2,
          s: rng() < 0.25 ? 0.7 : between(rng, 0.92, 1.08),
        });
      }
      flocks.push({
        hex,
        theta0: fa + span / 2 + Math.PI,
        dir: rng() < 0.5 ? 1 : -1,
        sheep: members,
      });
    }
    return {
      posts,
      rails,
      trees,
      bushes,
      grass,
      flowers,
      flowerColors,
      flocks,
    };
  }, [hexes, seed, field, tier.density]);

  const flockRef = useRef<InstancedMesh>(null);
  const matrix = useMemo(() => new Matrix4(), []);

  /** Vị trí, hướng và tư thế của từng con cừu ở thời điểm t. */
  const posed = (t: number) => {
    const out: Placement[] = [];
    const { dist, walking } = walked(t);
    for (const fl of scene.flocks) {
      const theta = fl.theta0 + fl.dir * dist * 0.085;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const cx = c * FLOCK_R;
      const cz = s * FLOCK_R;
      const heading = Math.atan2(c * fl.dir, -s * fl.dir);
      for (const m of fl.sheep) {
        // Đội hình xoay theo hướng đi của đàn.
        const wx =
          cx + m.ox * c - m.oz * s + Math.sin(t * 0.31 + m.phase) * 0.012;
        const wz =
          cz + m.ox * s + m.oz * c + Math.cos(t * 0.27 + m.phase) * 0.012;
        let x = fl.hex.x + wx;
        let z = fl.hex.y + wz;
        let grazing = !walking && Math.sin(t * 0.8 + m.phase * 3) > -0.3;
        let turn = walking ? 0 : Math.sin(t * 0.17 + m.phase) * 0.9;
        let bob = walking ? Math.abs(Math.sin(t * 9 + m.phase)) * 0.008 : 0;
        let ry = -(heading + turn);
        // Kẻ cướp đáp gần: giật nảy rồi bỏ chạy ra xa điểm đáp.
        const scare = impactScare(x, z, t);
        if (scare) {
          x += scare.dx;
          z += scare.dz;
          bob += scare.hop;
          if (scare.run) {
            grazing = false;
            turn = 0;
            ry = -Math.atan2(scare.dz, scare.dx);
          }
        }
        out.push({
          p: [x, field.y(fl.hex, x, z) + bob, z],
          ry,
          rz: grazing ? -0.3 : 0,
          s: m.s,
        });
      }
    }
    return out;
  };
  const still = useMemo(() => posed(0), [scene, field]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame(() => {
    const mesh = flockRef.current;
    if (!mesh || !ambient) return;
    posed(CLOCK.value).forEach((p, i) =>
      mesh.setMatrixAt(i, placementMatrix(p, matrix)),
    );
    mesh.instanceMatrix.needsUpdate = true;
  });

  const { sheep, post, rail, tree, bush, grass, flower, mat, sway, soft } =
    kit.items;
  return (
    <>
      <Instances geometry={post} material={mat} items={scene.posts} />
      <Instances geometry={rail} material={mat} items={scene.rails} />
      <Instances geometry={tree} material={sway} items={scene.trees} />
      <Instances geometry={bush} material={mat} items={scene.bushes} />
      <Instances
        geometry={grass}
        material={soft}
        items={scene.grass}
        castShadow={false}
      />
      <Instances
        geometry={flower}
        material={soft}
        items={scene.flowers}
        colors={scene.flowerColors}
        castShadow={false}
      />
      <Instances
        geometry={sheep}
        material={mat}
        items={still}
        meshRef={flockRef}
      />
    </>
  );
}
