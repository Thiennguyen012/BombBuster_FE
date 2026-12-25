"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  type InstancedMesh,
  Matrix4,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
} from "three";
import {
  RIVER_HALF,
  type TerrainField,
} from "../../../../../lib/games/catan/3d/terrain";
import {
  GROUND_TOP,
  TILE_TOP,
} from "../../../../../lib/games/catan/3d/toWorld";
import {
  Bag,
  CLOCK,
  Instances,
  type Placement,
  mergeColored,
  placementMatrix,
  std,
  useDisposable,
} from "../common";
import { useQuality } from "../quality/QualityContext";

const WATER_Y = TILE_TOP - 0.016;
const HALF = RIVER_HALF * 1.2;

type Strip = { pts: [number, number, number][]; fall: number };

/** Dải nước bám theo đường gấp khúc: thuộc tính flow = (ngang −1..1, dọc theo chiều dài). */
function ribbon(
  strips: Strip[],
  pondDiscs: { x: number; z: number; r: number }[],
) {
  const pos: number[] = [];
  const flow: number[] = [];
  const fall: number[] = [];
  for (const { pts, fall: f } of strips) {
    let along = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const seg = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const side = (k: number) => {
        const p = pts[Math.min(pts.length - 1, Math.max(0, k))];
        const q = pts[Math.min(pts.length - 1, k + 1)];
        const o = pts[Math.max(0, k - 1)];
        let tx = q[0] - o[0];
        let tz = q[2] - o[2];
        const l = Math.hypot(tx, tz) || 1;
        tx /= l;
        tz /= l;
        return { p, nx: -tz * HALF, nz: tx * HALF };
      };
      const A = side(i);
      const B = side(i + 1);
      const v0 = along;
      const v1 = along + seg;
      const quad = [
        [A.p[0] - A.nx, A.p[1], A.p[2] - A.nz, -1, v0],
        [A.p[0] + A.nx, A.p[1], A.p[2] + A.nz, 1, v0],
        [B.p[0] + B.nx, B.p[1], B.p[2] + B.nz, 1, v1],
        [B.p[0] - B.nx, B.p[1], B.p[2] - B.nz, -1, v1],
      ];
      // Hai tam giác, quay mặt lên (kiểm tra bằng tích có hướng).
      const [p0, p1, p2, p3] = quad;
      const ux = p1[0] - p0[0];
      const uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0];
      const vz = p2[2] - p0[2];
      const tris =
        uz * vx - ux * vz > 0
          ? [p0, p1, p2, p0, p2, p3]
          : [p0, p2, p1, p0, p3, p2];
      for (const t of tris) {
        pos.push(t[0], t[1], t[2]);
        flow.push(t[3], t[4]);
        fall.push(f);
      }
      along = v1;
    }
  }
  for (const d of pondDiscs) {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const r = d.r + HALF * 0.4;
      pos.push(d.x, WATER_Y, d.z);
      pos.push(d.x + Math.cos(a1) * r, WATER_Y, d.z + Math.sin(a1) * r);
      pos.push(d.x + Math.cos(a0) * r, WATER_Y, d.z + Math.sin(a0) * r);
      flow.push(0, a0 * 0.1, 1, a1 * 0.1, 1, a0 * 0.1);
      fall.push(-1, -1, -1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("flow", new BufferAttribute(new Float32Array(flow), 2));
  g.setAttribute("fall", new BufferAttribute(new Float32Array(fall), 1));
  g.computeBoundingSphere();
  return g;
}

/** Sông chảy qua các ô rừng, cầu gỗ ở chỗ cắt mép ô, thác nhỏ đổ xuống biển. */
export default function River({ field }: { field: TerrainField }) {
  const { ambient } = useQuality();
  const water = useDisposable(() => {
    const strips: Strip[] = field.reaches.map(({ pts }) => ({
      pts: pts.map(([x, z]) => [x, WATER_Y, z] as [number, number, number]),
      fall: 0,
    }));
    // Thác: từ mép ô xuống theo dốc bãi đá tới mặt biển.
    for (const m of field.mouths) {
      const steps: [number, number][] = [
        [0, WATER_Y],
        [0.03, GROUND_TOP + 0.04],
        [0.08, GROUND_TOP - 0.03],
        [0.14, 0.1],
        [0.24, 0.015],
      ];
      strips.push({
        pts: steps.map(([d, y]) => [m.x + m.nx * d, y, m.z + m.nz * d]),
        fall: 1,
      });
    }
    const ponds = [...field.features.entries()].flatMap(([id, f]) => {
      const hex = field.hexes.get(id)!;
      return f.ponds.map((p) => ({ x: hex.x + p.x, z: hex.y + p.z, r: p.r }));
    });
    return ribbon(strips, ponds);
  }, [field]);

  const material = useDisposable(
    () =>
      new ShaderMaterial({
        fog: true,
        uniforms: UniformsUtils.merge([
          UniformsLib.fog,
          { uTime: { value: 0 } },
        ]),
        vertexShader: /* glsl */ `
attribute vec2 flow;
attribute float fall;
varying vec2 vFlow;
varying float vFall;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vFlow = flow;
  vFall = fall;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
        fragmentShader: /* glsl */ `
uniform float uTime;
varying vec2 vFlow;
varying float vFall;
varying vec3 vWorld;
#include <fog_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  float speed = vFall > 0.5 ? 2.6 : 0.55;
  float along = vFlow.y * 9.0 - uTime * speed;
  float streak = noise(vec2(vFlow.x * 2.5 + 3.0, along));
  float ripple = noise(vWorld.xz * 26.0 + vec2(0.0, -uTime * 0.8));
  vec3 deep = vec3(0.13, 0.42, 0.58);
  vec3 shallow = vec3(0.36, 0.7, 0.8);
  float bank = smoothstep(0.45, 1.0, abs(vFlow.x));
  vec3 col = mix(deep, shallow, bank * 0.7 + ripple * 0.25);
  col += vec3(0.9) * smoothstep(0.62, 0.9, streak) * 0.45;
  col = mix(col, vec3(0.92, 0.97, 1.0), bank * smoothstep(0.55, 0.9, ripple) * 0.6);
  if (vFall > 0.5) col = mix(col, vec3(0.93, 0.97, 1.0), 0.45 + 0.4 * streak);
  if (vFall < -0.5) col = mix(deep, shallow, 0.35 + 0.4 * ripple) + 0.18 * smoothstep(0.75, 0.95, ripple);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
      }),
    [],
  );

  const kit = useDisposable(() => {
    const planks = Array.from({ length: 7 }, (_, i) => {
      const x = (i - 3) * 0.034;
      const y = 0.03 * Math.cos((x / 0.12) * (Math.PI / 2)) + 0.012;
      return {
        geometry: new BoxGeometry(0.03, 0.01, 0.1)
          .rotateZ(-x * 1.6)
          .translate(x, y, 0),
        color: i % 2 ? "#a87648" : "#946339",
      };
    });
    const rails = [-1, 1].flatMap((sz) => [
      {
        geometry: new BoxGeometry(0.23, 0.008, 0.008).translate(
          0,
          0.075,
          sz * 0.048,
        ),
        color: "#7a5230",
      },
      ...[-0.1, 0, 0.1].map((x) => ({
        geometry: new CylinderGeometry(0.006, 0.006, 0.07, 8).translate(
          x,
          0.03 * Math.cos((x / 0.12) * (Math.PI / 2)) + 0.045,
          sz * 0.048,
        ),
        color: "#6b4528",
      })),
    ]);
    return new Bag({
      bridge: mergeColored([...planks, ...rails]),
      foam: new IcosahedronGeometry(0.03, 1),
      mat: std("#ffffff", { vertexColors: true }),
      foamMat: std("#f6fbff", {
        transparent: true,
        opacity: 0.85,
        roughness: 1,
      }),
    });
  }, []);

  const bridges = useMemo(
    () =>
      field.bridges.map((b): Placement => {
        // Mặt cầu tựa lên bờ cao hơn (cầu nằm trong ô, đất hai bên có thể nhô lên).
        const hex = field.hexes.get(b.hexId);
        const ax = Math.cos(b.ry) * 0.12;
        const az = -Math.sin(b.ry) * 0.12;
        const bank = hex
          ? Math.max(
              TILE_TOP,
              field.y(hex, b.x + ax, b.z + az),
              field.y(hex, b.x - ax, b.z - az),
            )
          : TILE_TOP;
        return { p: [b.x, bank - 0.012, b.z], ry: b.ry };
      }),
    [field],
  );
  const foamBase = useMemo(
    () =>
      field.mouths.flatMap((m) =>
        [0, 1, 2, 3].map((i) => ({
          x: m.x + m.nx * (0.25 + (i % 2) * 0.05) - m.nz * (i - 1.5) * 0.035,
          z: m.z + m.nz * (0.25 + (i % 2) * 0.05) + m.nx * (i - 1.5) * 0.035,
          phase: i * 1.7,
        })),
      ),
    [field],
  );
  const foamItems = useMemo(
    () => foamBase.map((f): Placement => ({ p: [f.x, 0.02, f.z] })),
    [foamBase],
  );
  const foamRef = useRef<InstancedMesh>(null);
  const matrix = useMemo(() => new Matrix4(), []);
  useFrame(() => {
    material.uniforms.uTime.value = CLOCK.value;
    const mesh = foamRef.current;
    if (!mesh || !ambient) return;
    const t = CLOCK.value;
    foamBase.forEach((f, i) => {
      const k = (t * 0.9 + f.phase) % 1.6;
      mesh.setMatrixAt(
        i,
        placementMatrix(
          {
            p: [f.x, 0.015 + k * 0.03, f.z],
            s: [1.2 - k * 0.4, 0.5, 1.2 - k * 0.4],
            ry: f.phase,
          },
          matrix,
        ),
      );
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (!field.reaches.length) return null;
  return (
    <>
      <mesh geometry={water} material={material} receiveShadow dispose={null} />
      <Instances
        geometry={kit.items.bridge}
        material={kit.items.mat}
        items={bridges}
        receiveShadow
      />
      <Instances
        geometry={kit.items.foam}
        material={kit.items.foamMat}
        items={foamItems}
        meshRef={foamRef}
        castShadow={false}
      />
    </>
  );
}
