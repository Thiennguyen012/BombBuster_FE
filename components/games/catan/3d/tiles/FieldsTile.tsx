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
  SphereGeometry,
} from "three";
import { fieldPlot } from "../../../../../lib/games/catan/3d/terrain";
import { between, tileRng } from "../../../../../lib/games/catan/3d/rng";
import { windStrength } from "../../../../../lib/games/catan/3d/wind";
import {
  Bag,
  CLOCK,
  Instances,
  type Placement,
  type TileProps,
  mergeColored,
  placementMatrix,
  std,
  useDisposable,
} from "../common";
import { useQuality } from "../quality/QualityContext";
import { withFade } from "../readability";
import WheatShells, { type ShellHex } from "./WheatShells";

const MILL_H = 0.34;
/** Bù nhìn phóng to để đọc được từ góc nhìn mặc định. */
const SCARE = 2;

type Pose = { x: number; y: number; z: number; ry: number; phase: number };

/** Đổi toạ độ cục bộ (đã xoay ry quanh trục đứng) sang toạ độ thế giới. */
const local = (
  b: Pose,
  lx: number,
  ly: number,
  lz: number,
): [number, number, number] => [
  b.x + lx * Math.cos(b.ry) + lz * Math.sin(b.ry),
  b.y + ly,
  b.z - lx * Math.sin(b.ry) + lz * Math.cos(b.ry),
];

/**
 * Ruộng lúa: nhiều thửa ruộng tách bằng bờ đất (lúa chín, lúa non, ruộng đã gặt có kiện rơm); lúa là
 * thảm dày dựng bằng nhiều lớp mỏng (WheatShells), mỗi thửa chải một hướng, gợn sóng theo gió giật; bù nhìn áo bay phần phật có quạ đậu trên tay; cối xay gió quay nhanh khi gió mạnh.
 */
export default function FieldsTile({ hexes, seed, field }: TileProps) {
  const { tier, ambient } = useQuality();
  const kit = useDisposable(() => {
    const blades = [0, 1, 2, 3].map((i) => ({
      geometry: new BoxGeometry(0.03, 0.17, 0.006)
        .translate(0, 0.1, 0)
        .rotateZ((i * Math.PI) / 2),
      color: "#f3ecdf",
    }));
    return new Bag({
      mill: mergeColored([
        {
          geometry: new CylinderGeometry(0.045, 0.07, MILL_H, 8).translate(
            0,
            MILL_H / 2,
            0,
          ),
          color: "#efe6d6",
        },
        {
          geometry: new ConeGeometry(0.068, 0.1, 10).translate(
            0,
            MILL_H + 0.05,
            0,
          ),
          color: "#a4553a",
        },
        {
          geometry: new BoxGeometry(0.03, 0.05, 0.004).translate(
            0,
            0.05,
            0.071,
          ),
          color: "#6e4a30",
        },
      ]),
      blades: mergeColored([
        ...blades,
        {
          geometry: new CylinderGeometry(0.014, 0.014, 0.03, 8).rotateX(
            Math.PI / 2,
          ),
          color: "#6e4a30",
        },
      ]),
      bale: mergeColored([
        {
          geometry: new CylinderGeometry(0.035, 0.035, 0.05, 9)
            .rotateZ(Math.PI / 2)
            .translate(0, 0.035, 0),
          color: "#e2b95a",
        },
      ]),
      scarecrow: mergeColored([
        {
          geometry: new BoxGeometry(0.008, 0.19, 0.008).translate(0, 0.095, 0),
          color: "#7a5230",
        },
        {
          geometry: new BoxGeometry(0.12, 0.008, 0.008).translate(0, 0.14, 0),
          color: "#7a5230",
        },
        {
          geometry: new SphereGeometry(0.02, 7, 5).translate(0, 0.19, 0),
          color: "#e7cf98",
        },
        {
          geometry: new CylinderGeometry(0.034, 0.034, 0.004, 8).translate(
            0,
            0.205,
            0,
          ),
          color: "#8b5a2b",
        },
        {
          geometry: new ConeGeometry(0.018, 0.03, 8).translate(0, 0.222, 0),
          color: "#8b5a2b",
        },
      ]),
      shirt: mergeColored([
        {
          geometry: new BoxGeometry(0.075, 0.06, 0.012).translate(0, -0.03, 0),
          color: "#c2463a",
        },
        {
          geometry: new BoxGeometry(0.05, 0.012, 0.014).translate(0, -0.012, 0),
          color: "#8f3028",
        },
      ]),
      crow: mergeColored([
        {
          geometry: new IcosahedronGeometry(0.013, 1)
            .scale(1.5, 1, 1)
            .translate(0, 0.013, 0),
          color: "#1d1f24",
        },
        {
          geometry: new SphereGeometry(0.008, 6, 4).translate(0.017, 0.022, 0),
          color: "#24262c",
        },
        {
          geometry: new ConeGeometry(0.004, 0.012, 4)
            .rotateZ(-Math.PI / 2)
            .translate(0.029, 0.021, 0),
          color: "#d1a23a",
        },
        {
          geometry: new BoxGeometry(0.016, 0.003, 0.01).translate(
            -0.022,
            0.012,
            0,
          ),
          color: "#1d1f24",
        },
      ]),
      wing: mergeColored([
        {
          geometry: new BoxGeometry(0.018, 0.003, 0.022).translate(0, 0, 0.012),
          color: "#2a2d35",
        },
        {
          geometry: new BoxGeometry(0.018, 0.003, 0.022).translate(
            0,
            0,
            -0.012,
          ),
          color: "#2a2d35",
        },
      ]),
      still: withFade(std("#ffffff", { vertexColors: true })),
    });
  }, []);

  const scene = useMemo(() => {
    const shells: ShellHex[] = [];
    const mills: Placement[] = [];
    const hubs: Pose[] = [];
    const bales: Placement[] = [];
    const crows: Pose[] = [];
    const scarecrows: Pose[] = [];
    for (const hex of hexes) {
      const rng = tileRng(seed, `fields:${hex.id}`);
      const f = field.feature(hex);
      const ground = (dx: number, dz: number) =>
        field.y(hex, hex.x + dx, hex.y + dz);
      const ma = rng() * Math.PI * 2;
      const mill = { x: Math.cos(ma) * 0.52, z: Math.sin(ma) * 0.52 };
      const millY = ground(mill.x, mill.z);
      const face = -ma + Math.PI / 2;
      mills.push({
        p: [hex.x + mill.x, millY - 0.01, hex.y + mill.z],
        ry: face,
      });
      hubs.push({
        x: hex.x + mill.x + Math.cos(ma) * 0.08,
        y: millY + MILL_H - 0.02,
        z: hex.y + mill.z + Math.sin(ma) * 0.08,
        ry: face,
        phase: rng() * Math.PI * 2,
      });
      const sa = ma + between(rng, 2.1, 2.6);
      const crowX = Math.cos(sa) * 0.42;
      const crowZ = Math.sin(sa) * 0.42;
      const sc: Pose = {
        x: hex.x + crowX,
        y: ground(crowX, crowZ),
        z: hex.y + crowZ,
        ry: rng() * Math.PI * 2,
        phase: rng() * 10,
      };
      scarecrows.push(sc);
      crows.push({ ...sc, phase: rng() * 10 });
      const clear = [
        { x: mill.x, z: mill.z, r: 0.12 },
        { x: crowX, z: crowZ, r: 0.06 * SCARE },
      ];
      shells.push({ hex, clear });
      // Kiện rơm trên các thửa đã gặt.
      const baleSpots: [number, number][] = [];
      for (let k = 0; k < 40 && baleSpots.length < 3; k++) {
        const dx = between(rng, -0.7, 0.7);
        const dz = between(rng, -0.7, 0.7);
        if (Math.hypot(dx, dz) < 0.22 || Math.hypot(dx, dz) > 0.68) continue;
        if (clear.some((c) => Math.hypot(c.x - dx, c.z - dz) < c.r + 0.04))
          continue;
        const plot = fieldPlot(f, dx, dz);
        if (plot.kind !== 3 || plot.path) continue;
        if (baleSpots.every(([bx, bz]) => Math.hypot(bx - dx, bz - dz) > 0.1))
          baleSpots.push([dx, dz]);
      }
      if (!baleSpots.length)
        baleSpots.push([mill.x * 0.7 + 0.08, mill.z * 0.7 - 0.06]);
      for (const [dx, dz] of baleSpots)
        bales.push({
          p: [hex.x + dx, ground(dx, dz) - 0.005, hex.y + dz],
          ry: rng() * 6.28,
          s: between(rng, 0.9, 1.1),
        });
    }
    return { shells, mills, hubs, bales, crows, scarecrows };
  }, [hexes, seed, field]);

  const bladeMesh = useRef<InstancedMesh>(null);
  const shirtMesh = useRef<InstancedMesh>(null);
  const crowMesh = useRef<InstancedMesh>(null);
  const wingMesh = useRef<InstancedMesh>(null);
  const matrix = useMemo(() => new Matrix4(), []);
  const angles = useRef<number[]>([]);

  const shirtPose = (s: Pose, t: number): Placement => {
    const w = windStrength(s.x, s.z, t);
    return {
      p: local(s, 0, 0.135 * SCARE, 0),
      ry: s.ry,
      s: SCARE,
      rx:
        (0.25 + 0.5 * w) * Math.sin(s.ry + 0.62) +
        Math.sin(t * 8 + s.phase) * 0.12 * w,
    };
  };
  const crowPose = (
    c: Pose,
    t: number,
  ): { body: Placement; wings: Placement } => {
    // Chu kỳ 9 giây: đậu, mổ mổ, rồi vỗ cánh nhảy lên một chút.
    const k = (t + c.phase) % 9;
    const hop = k > 7.6 ? Math.sin(((k - 7.6) / 1.4) * Math.PI) : 0;
    const peck =
      k > 3 && k < 4.2 ? Math.max(0, Math.sin((k - 3) * 10)) * 0.5 : 0;
    const p = local(c, 0.052 * SCARE, 0.144 * SCARE + hop * 0.07, 0);
    const cs = 1.5;
    return {
      body: { p, ry: c.ry + Math.PI, rz: -peck, s: cs },
      wings: {
        p: [p[0], p[1] + 0.017 * cs, p[2]],
        ry: c.ry + Math.PI,
        rx: hop ? Math.sin(t * 40) * 0.9 : 0,
        s: (hop ? 1 : 0.85) * cs,
      },
    };
  };

  const items = useMemo(
    () => ({
      blades: scene.hubs.map((h): Placement => ({
        p: [h.x, h.y, h.z],
        ry: h.ry,
        rz: h.phase,
      })),
      shirts: scene.scarecrows.map((s) => shirtPose(s, 0)),
      crows: scene.crows.map((c) => crowPose(c, 0).body),
      wings: scene.crows.map((c) => crowPose(c, 0).wings),
      scarecrows: scene.scarecrows.map((s): Placement => ({
        p: [s.x, s.y - 0.005, s.z],
        ry: s.ry,
        s: SCARE,
      })),
    }),
    [scene],
  );

  useFrame((_, delta) => {
    if (!ambient) return;
    const t = CLOCK.value;
    const dt = Math.min(delta, 0.1);
    const set = (mesh: InstancedMesh | null, i: number, p: Placement) =>
      mesh?.setMatrixAt(i, placementMatrix(p, matrix));
    scene.hubs.forEach((h, i) => {
      // Cánh quạt quay theo sức gió tại cối xay.
      angles.current[i] =
        (angles.current[i] ?? h.phase) +
        dt * (0.5 + 2.4 * windStrength(h.x, h.z, t));
      set(bladeMesh.current, i, {
        p: [h.x, h.y, h.z],
        ry: h.ry,
        rz: angles.current[i],
      });
    });
    scene.scarecrows.forEach((s, i) =>
      set(shirtMesh.current, i, shirtPose(s, t)),
    );
    scene.crows.forEach((c, i) => {
      const pose = crowPose(c, t);
      set(crowMesh.current, i, pose.body);
      set(wingMesh.current, i, pose.wings);
    });
    for (const m of [bladeMesh, shirtMesh, crowMesh, wingMesh])
      if (m.current) m.current.instanceMatrix.needsUpdate = true;
  });

  const { mill, blades, bale, scarecrow, shirt, crow, wing, still } = kit.items;
  return (
    <>
      <WheatShells
        items={scene.shells}
        field={field}
        layers={tier.wheatShells}
        seg={tier.wheatShells >= 12 ? 56 : tier.wheatShells >= 8 ? 40 : 28}
        texSize={tier.wheatShells >= 8 ? 256 : 160}
      />
      <Instances geometry={mill} material={still} items={scene.mills} />
      <Instances
        geometry={blades}
        material={still}
        items={items.blades}
        meshRef={bladeMesh}
      />
      <Instances geometry={bale} material={still} items={scene.bales} />
      <Instances
        geometry={scarecrow}
        material={still}
        items={items.scarecrows}
      />
      <Instances
        geometry={shirt}
        material={still}
        items={items.shirts}
        meshRef={shirtMesh}
      />
      <Instances
        geometry={crow}
        material={still}
        items={items.crows}
        meshRef={crowMesh}
        castShadow={false}
      />
      <Instances
        geometry={wing}
        material={still}
        items={items.wings}
        meshRef={wingMesh}
        castShadow={false}
      />
    </>
  );
}
