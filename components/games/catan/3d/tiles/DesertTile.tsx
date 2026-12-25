"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  type InstancedMesh,
  Matrix4,
  PointsMaterial,
  SphereGeometry,
  TorusGeometry,
} from "three";
import type { CatanHex } from "../../../../../lib/games/catan/types";
import { between, tileRng } from "../../../../../lib/games/catan/3d/rng";
import { WIND_DIR, windStrength } from "../../../../../lib/games/catan/3d/wind";
import {
  Bag,
  CLOCK,
  Instances,
  type Placement,
  type TileProps,
  dense,
  insideHex,
  mergeColored,
  placementMatrix,
  scatter,
  std,
  useDisposable,
} from "../common";
import { useQuality } from "../quality/QualityContext";

const GRAINS = 30;
const WEED_R = 0.04;
/** Thời gian một bụi cỏ lăn băng qua ô (giây). */
const WEED_S = 7.5;

type Weed = { hex: CatanHex; phase: number; lane: number };

/**
 * Sa mạc: đụn cát gợn sóng (địa hình), xương rồng, bụi cây khô, bộ xương thú, tảng đá; cỏ lăn lăn
 * nảy theo hướng gió, gió cuốn cát thành hạt nhỏ.
 */
export default function DesertTile({ hexes, seed, field }: TileProps) {
  const { tier, ambient } = useQuality();
  const kit = useDisposable(() => {
    const ribs = [0, 1, 2, 3, 4].map((i) => ({
      geometry: new TorusGeometry(0.022 - i * 0.002, 0.0035, 3, 8, Math.PI)
        .rotateY(Math.PI / 2)
        .translate(-0.035 + i * 0.017, 0.004, 0),
      color: "#f2ece0",
    }));
    const twigs = Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2;
      const tilt = 0.5 + (i % 3) * 0.2;
      return {
        geometry: new CylinderGeometry(0.0025, 0.004, 0.07, 3)
          .translate(0, 0.035, 0)
          .rotateZ(Math.cos(a) * tilt)
          .rotateX(Math.sin(a) * tilt),
        color: i % 2 ? "#8a6a42" : "#9c7b4e",
      };
    });
    return new Bag({
      cactus: mergeColored([
        {
          geometry: new CylinderGeometry(0.024, 0.028, 0.17, 7).translate(
            0,
            0.085,
            0,
          ),
          color: "#4f9a52",
        },
        {
          geometry: new SphereGeometry(
            0.024,
            7,
            4,
            0,
            Math.PI * 2,
            0,
            Math.PI / 2,
          ).translate(0, 0.17, 0),
          color: "#4f9a52",
        },
        {
          geometry: new CylinderGeometry(0.015, 0.015, 0.07, 8).translate(
            0.045,
            0.12,
            0,
          ),
          color: "#5aa65c",
        },
        {
          geometry: new CylinderGeometry(0.013, 0.013, 0.035, 8)
            .rotateZ(Math.PI / 2)
            .translate(0.03, 0.085, 0),
          color: "#5aa65c",
        },
        {
          geometry: new CylinderGeometry(0.014, 0.014, 0.05, 8).translate(
            -0.04,
            0.09,
            0,
          ),
          color: "#5aa65c",
        },
        {
          geometry: new CylinderGeometry(0.012, 0.012, 0.03, 8)
            .rotateZ(Math.PI / 2)
            .translate(-0.027, 0.068, 0),
          color: "#5aa65c",
        },
        {
          geometry: new SphereGeometry(0.008, 5, 4).translate(0, 0.19, 0),
          color: "#ff7aa8",
        },
      ]),
      bush: mergeColored(twigs),
      rock: mergeColored([
        {
          geometry: new DodecahedronGeometry(0.05, 0).translate(0, 0.02, 0),
          color: "#a68d6b",
        },
      ]),
      bones: mergeColored([
        // Hộp sọ có sừng, xương sống, xương sườn cong.
        {
          geometry: new SphereGeometry(0.022, 7, 5)
            .scale(1.3, 0.85, 1)
            .translate(0.07, 0.015, 0),
          color: "#f4efe4",
        },
        {
          geometry: new CylinderGeometry(0, 0.006, 0.05, 8)
            .rotateX(Math.PI / 2)
            .rotateY(0.5)
            .translate(0.075, 0.03, 0.03),
          color: "#ece3cf",
        },
        {
          geometry: new CylinderGeometry(0, 0.006, 0.05, 8)
            .rotateX(-Math.PI / 2)
            .rotateY(-0.5)
            .translate(0.075, 0.03, -0.03),
          color: "#ece3cf",
        },
        {
          geometry: new BoxGeometry(0.12, 0.008, 0.01).translate(
            -0.005,
            0.006,
            0,
          ),
          color: "#efe8da",
        },
        ...ribs,
      ]),
      weed: new IcosahedronGeometry(WEED_R, 1),
      weedCore: new IcosahedronGeometry(WEED_R * 0.6, 1),
      mat: std("#ffffff", { vertexColors: true }),
      weedMat: std("#a07d4c", { wireframe: true }),
      coreMat: std("#7d5f39"),
      sand: new PointsMaterial({
        color: "#f6e2ad",
        size: 0.03,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
    });
  }, []);

  const scene = useMemo(() => {
    const cacti: Placement[] = [];
    const bushes: Placement[] = [];
    const rocks: Placement[] = [];
    const bones: Placement[] = [];
    const weeds: Weed[] = [];
    const grains: {
      hex: CatanHex;
      x: number;
      z: number;
      y: number;
      v: number;
    }[] = [];
    for (const hex of hexes) {
      const rng = tileRng(seed, `desert:${hex.id}`);
      const at = (dx: number, dz: number): [number, number, number] => [
        hex.x + dx,
        field.y(hex, hex.x + dx, hex.y + dz) - 0.004,
        hex.y + dz,
      ];
      const nCacti = Math.round(
        between(rng, 3, 5.99) * Math.min(1, tier.density + 0.3),
      );
      const nBush = dense(6, tier.density, 2);
      const spots = scatter(rng, nCacti + nBush + 3 + 1, {
        gap: 0.13,
        minR: 0.28,
        maxR: 0.76,
      });
      spots.forEach(([dx, dz], i) => {
        const p = at(dx, dz);
        const ry = rng() * Math.PI * 2;
        if (i < nCacti) cacti.push({ p, ry, s: between(rng, 0.75, 1.3) });
        else if (i < nCacti + nBush)
          bushes.push({ p, ry, s: between(rng, 0.8, 1.3) });
        else if (i === spots.length - 1) bones.push({ p, ry });
        else
          rocks.push({
            p,
            ry,
            s: [
              between(rng, 0.6, 1.2),
              between(rng, 0.5, 0.9),
              between(rng, 0.6, 1.2),
            ],
          });
      });
      const nWeeds = tier.density < 0.6 ? 1 : 2;
      for (let i = 0; i < nWeeds; i++)
        weeds.push({
          hex,
          phase: rng() * WEED_S + i * WEED_S * 0.5,
          lane: between(rng, -0.35, 0.35),
        });
      for (let i = 0; i < Math.round(GRAINS * tier.density); i++)
        grains.push({
          hex,
          x: between(rng, -0.7, 0.7),
          z: between(rng, -0.5, 0.5),
          y: between(rng, 0.01, 0.12),
          v: between(rng, 0.12, 0.3),
        });
    }
    return { cacti, bushes, rocks, bones, weeds, grains };
  }, [hexes, seed, field, tier.density]);

  /** Bụi cỏ lăn: đi dọc hướng gió qua ô, nảy lên xuống, lăn tròn; ra khỏi ô thì ẩn đi. */
  const weedPose = (w: Weed, t: number): Placement => {
    const k = ((t + w.phase) % WEED_S) / WEED_S;
    const cycle = Math.floor((t + w.phase) / WEED_S);
    const lane = w.lane + Math.sin(cycle * 2.3) * 0.15;
    const along = -0.8 + k * 1.6;
    const dx = WIND_DIR[0] * along - WIND_DIR[1] * lane;
    const dz = WIND_DIR[1] * along + WIND_DIR[0] * lane;
    if (!insideHex(dx, dz, 0.72)) return { p: [w.hex.x, -5, w.hex.y], s: 0 };
    const x = w.hex.x + dx;
    const z = w.hex.y + dz;
    const bounce =
      Math.abs(Math.sin(k * Math.PI * 6)) * 0.05 * windStrength(x, z, t);
    return {
      p: [x, field.y(w.hex, x, z) + WEED_R * 0.9 + bounce, z],
      ry: -Math.atan2(WIND_DIR[1], WIND_DIR[0]),
      rz: -(along * 1.6) / WEED_R,
    };
  };
  const weedItems = useMemo(
    () => scene.weeds.map((w) => weedPose(w, 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene],
  );
  const weedRef = useRef<InstancedMesh>(null);
  const coreRef = useRef<InstancedMesh>(null);
  const matrix = useMemo(() => new Matrix4(), []);

  const points = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(scene.grains.length * 3), 3),
    );
    return g;
  }, [scene.grains]);
  useEffect(() => () => points.dispose(), [points]);

  useFrame(() => {
    if (!ambient && points.userData.placed) return;
    const t = ambient ? CLOCK.value : 0;
    scene.weeds.forEach((w, i) => {
      placementMatrix(weedPose(w, t), matrix);
      weedRef.current?.setMatrixAt(i, matrix);
      coreRef.current?.setMatrixAt(i, matrix);
    });
    if (weedRef.current) weedRef.current.instanceMatrix.needsUpdate = true;
    if (coreRef.current) coreRef.current.instanceMatrix.needsUpdate = true;
    const pos = points.getAttribute("position") as BufferAttribute;
    scene.grains.forEach((g, i) => {
      // Hạt cát bay dọc hướng gió, chạy vòng trong ô.
      const a = ((g.x + 0.7 + t * g.v) % 1.4) - 0.7;
      const x = g.hex.x + WIND_DIR[0] * a - WIND_DIR[1] * g.z;
      const z = g.hex.y + WIND_DIR[1] * a + WIND_DIR[0] * g.z;
      pos.setXYZ(
        i,
        x,
        field.y(g.hex, x, z) + g.y + Math.sin(t * 3 + i) * 0.02,
        z,
      );
    });
    pos.needsUpdate = true;
    points.userData.placed = true;
    points.computeBoundingSphere();
  });

  const {
    cactus,
    bush,
    rock,
    bones,
    weed,
    weedCore,
    mat,
    weedMat,
    coreMat,
    sand,
  } = kit.items;
  return (
    <>
      <Instances geometry={cactus} material={mat} items={scene.cacti} />
      <Instances
        geometry={bush}
        material={mat}
        items={scene.bushes}
        castShadow={false}
      />
      <Instances geometry={rock} material={mat} items={scene.rocks} />
      <Instances
        geometry={bones}
        material={mat}
        items={scene.bones}
        castShadow={false}
      />
      <Instances
        geometry={weed}
        material={weedMat}
        items={weedItems}
        meshRef={weedRef}
      />
      <Instances
        geometry={weedCore}
        material={coreMat}
        items={weedItems}
        meshRef={coreRef}
        castShadow={false}
      />
      {scene.grains.length > 0 && (
        <points geometry={points} material={sand} dispose={null} />
      )}
    </>
  );
}
