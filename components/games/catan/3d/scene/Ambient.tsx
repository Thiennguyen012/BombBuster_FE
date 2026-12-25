"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  DoubleSide,
  type Group,
  IcosahedronGeometry,
  Matrix4,
  type DataTexture,
  type Mesh,
  MeshStandardMaterial,
  type PlaneGeometry,
  type ShaderMaterial,
  OctahedronGeometry,
  RingGeometry,
  SphereGeometry,
} from "three";
import type { BoardGeometry } from "../../../../../lib/games/catan/3d/toWorld";
import { waveSample } from "../../../../../lib/games/catan/3d/gerstner";
import { between, mulberry32 } from "../../../../../lib/games/catan/3d/rng";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  CLOCK,
  Instances,
  SHADOW_LAYER,
  mergeColored,
  useDisposable,
} from "../common";
import {
  cloudPuffs,
  puffGeometry,
  puffMaterial,
  puffTexture,
} from "../fx/cloudPuffs";
import { WIND_ANGLE, WIND_DIR } from "../../../../../lib/games/catan/3d/wind";

const GULLS = 4;
const CLOUDS = 5;
const DOLPHIN_EVERY = 11;
const DOLPHIN_S = 1.6;

function wingGeometry(side: 1 | -1) {
  const g = new BufferGeometry();
  g.setAttribute(
    "position",
    new BufferAttribute(
      new Float32Array([0, 0, 0.03, 0, 0, -0.04, 0.02, 0, side * 0.2]),
      3,
    ),
  );
  g.computeVertexNormals();
  return g;
}

function Gull({
  i,
  radius,
  kit,
}: {
  i: number;
  radius: number;
  kit: AmbientKit;
}) {
  const body = useRef<Group>(null);
  const left = useRef<Mesh>(null);
  const right = useRef<Mesh>(null);
  const r = radius * (0.55 + i * 0.13);
  const h = 3 + i * 0.45;
  const speed = 0.16 + i * 0.025;
  const dir = i % 2 ? 1 : -1;
  useFrame(() => {
    const t = CLOCK.value;
    const a = i * 1.7 + t * speed * dir;
    const g = body.current;
    if (!g) return;
    g.position.set(
      Math.cos(a) * r,
      h + Math.sin(t * 0.7 + i) * 0.25,
      Math.sin(a) * r,
    );
    g.rotation.y = -a - (dir > 0 ? 0 : Math.PI);
    g.rotation.z = dir * 0.25;
    const flap = Math.sin(t * 7 + i * 2) * 0.55;
    if (left.current) left.current.rotation.x = flap;
    if (right.current) right.current.rotation.x = -flap;
  });
  return (
    <group ref={body}>
      <mesh geometry={kit.gullBody} material={kit.white} dispose={null} />
      <mesh
        ref={left}
        geometry={kit.wingL}
        material={kit.white}
        dispose={null}
      />
      <mesh
        ref={right}
        geometry={kit.wingR}
        material={kit.white}
        dispose={null}
      />
    </group>
  );
}

type AmbientKit = {
  gullBody: BufferGeometry;
  wingL: BufferGeometry;
  wingR: BufferGeometry;
  dolphin: BufferGeometry;
  splash: RingGeometry;
  cloud: IcosahedronGeometry;
  white: MeshStandardMaterial;
  dolphinMat: MeshStandardMaterial;
  cloudMat: MeshStandardMaterial;
  splashMat: MeshStandardMaterial;
  puff: PlaneGeometry;
  puffMat: ShaderMaterial;
  dispose: () => void;
};

/** Cá heo thỉnh thoảng nhảy lên ngoài khơi theo vòng cung, có vòng bọt khi xuống nước. */
function Dolphin({ radius, kit }: { radius: number; kit: AmbientKit }) {
  const body = useRef<Group>(null);
  const splash = useRef<Mesh>(null);
  useFrame(() => {
    const t = CLOCK.value;
    const n = Math.floor(t / DOLPHIN_EVERY);
    const k = (t - n * DOLPHIN_EVERY) / DOLPHIN_S;
    const g = body.current;
    if (!g) return;
    const rng = mulberry32(9000 + n);
    const a = rng() * Math.PI * 2;
    const r = radius + between(rng, 3.5, 7);
    const heading = a + Math.PI / 2 + between(rng, -0.4, 0.4);
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    g.visible = k < 1;
    if (k < 1) {
      const d = (k - 0.5) * 1.4;
      g.position.set(
        cx + Math.cos(heading) * d,
        Math.sin(Math.PI * k) * 0.75 - 0.12,
        cz + Math.sin(heading) * d,
      );
      g.rotation.set(0, -heading, -Math.cos(Math.PI * k) * 1.05);
    }
    const s = splash.current;
    if (s) {
      const sk = k - 0.85;
      s.visible = sk > 0 && sk < 0.6;
      const end = 0.7;
      s.position.set(
        cx + Math.cos(heading) * end,
        waveSample(cx, cz, t).y + 0.03,
        cz + Math.sin(heading) * end,
      );
      s.scale.setScalar(0.4 + sk * 2.4);
      kit.splashMat.opacity = Math.max(0, 0.8 - sk * 1.4);
    }
  });
  return (
    <>
      <group ref={body} visible={false}>
        <mesh
          geometry={kit.dolphin}
          material={kit.dolphinMat}
          castShadow
          dispose={null}
        />
      </group>
      <mesh
        ref={splash}
        geometry={kit.splash}
        material={kit.splashMat}
        visible={false}
        dispose={null}
      />
    </>
  );
}

/** Mây trôi chậm theo gió, đổ bóng lướt qua đảo (khi bóng đổ bật). */
function Clouds({ radius, kit }: { radius: number; kit: AmbientKit }) {
  const group = useRef<Group>(null);
  const clouds = useMemo(() => {
    const rng = mulberry32(4242);
    return Array.from({ length: CLOUDS }, (_, i) => ({
      x: between(rng, -radius * 1.6, radius * 1.6),
      z: between(rng, -radius * 1.2, radius * 0.6),
      y: between(rng, 6.5, 8.5),
      speed: between(rng, 0.12, 0.22),
      puffs: Array.from({ length: 4 + (i % 3) }, () => ({
        p: [
          between(rng, -0.9, 0.9),
          between(rng, -0.15, 0.2),
          between(rng, -0.45, 0.45),
        ] as [number, number, number],
        s: between(rng, 0.55, 1.05),
      })),
      // Hình mây: cụm mảng bông (toạ độ trong nhóm, bề ngang ~2.6).
      look: cloudPuffs(9000 + i * 31, 16).map((p) => ({
        p: [p.x * 2.6, p.y * 2.6 - 0.1, p.z * 2.6] as [number, number, number],
        s: p.s * 2.6,
      })),
    }));
  }, [radius]);
  // Khối đổ bóng của mỗi đám mây gộp một khối, chỉ vẽ ở lượt bóng đổ (lớp riêng).
  const shadows = useDisposable(() => {
    const m = new Matrix4();
    const list = clouds.map((c) => {
      const parts = c.puffs.map((p) =>
        kit.cloud
          .clone()
          .applyMatrix4(
            m
              .makeScale(p.s * 1.4, p.s * 0.75, p.s)
              .setPosition(p.p[0], p.p[1], p.p[2]),
          ),
      );
      const merged = mergeGeometries(parts, false) ?? new BufferGeometry();
      parts.forEach((g) => g.dispose());
      return merged;
    });
    return { list, dispose: () => list.forEach((g) => g.dispose()) };
  }, [clouds, kit]);
  const span = radius * 4;
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    g.children.forEach((c, i) => {
      const cl = clouds[i];
      // Trôi dọc hướng gió chung (cùng hướng cây, lúa nghiêng), vòng lại khi ra khỏi khung.
      const d = ((cl.x + CLOCK.value * cl.speed + span / 2) % span) - span / 2;
      c.position.set(
        d * WIND_DIR[0] - cl.z * WIND_DIR[1],
        cl.y,
        d * WIND_DIR[1] + cl.z * WIND_DIR[0],
      );
      c.rotation.y = -WIND_ANGLE;
    });
  });
  return (
    <group ref={group}>
      {clouds.map((c, i) => (
        <group key={i}>
          <Instances
            geometry={kit.puff}
            material={kit.puffMat}
            items={c.look}
            castShadow={false}
          />
          <mesh
            geometry={shadows.list[i]}
            material={kit.cloudMat}
            layers={SHADOW_LAYER}
            castShadow
            dispose={null}
          />
        </group>
      ))}
    </group>
  );
}

/** Môi trường sống động: mòng biển, cá heo, mây. Chỉ bật khi "Hiệu ứng môi trường" bật. */
export default function Ambient({ geo }: { geo: BoardGeometry }) {
  const kit: AmbientKit = useDisposable(
    () => ({
      gullBody: mergeColored([
        {
          geometry: new OctahedronGeometry(0.05, 0).scale(1.8, 0.6, 0.7),
          color: "#ffffff",
        },
        {
          geometry: new ConeGeometry(0.012, 0.04, 4)
            .rotateZ(-Math.PI / 2)
            .translate(0.1, 0, 0),
          color: "#f0b429",
        },
      ]),
      wingL: wingGeometry(1),
      wingR: wingGeometry(-1),
      dolphin: mergeColored([
        {
          geometry: new SphereGeometry(0.12, 8, 6).scale(2.6, 0.75, 0.8),
          color: "#6d8fa8",
        },
        {
          geometry: new ConeGeometry(0.05, 0.12, 4).translate(-0.02, 0.1, 0),
          color: "#5b7d96",
        },
        {
          geometry: new ConeGeometry(0.06, 0.1, 4)
            .rotateZ(Math.PI / 2)
            .translate(-0.33, 0, 0)
            .scale(1, 0.4, 1.6),
          color: "#5b7d96",
        },
      ]),
      splash: new RingGeometry(0.12, 0.2, 20).rotateX(-Math.PI / 2),
      cloud: new IcosahedronGeometry(0.5, 2),
      white: new MeshStandardMaterial({
        color: "#f8f8f8",
        side: DoubleSide,
        flatShading: true,
        vertexColors: false,
      }),
      dolphinMat: new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.4,
      }),
      // Khối cầu chỉ còn dùng để đổ bóng mây lên đảo (không vẽ màu); hình mây là các mảng bông xốp.
      cloudMat: new MeshStandardMaterial({
        colorWrite: false,
        depthWrite: false,
      }),
      puff: puffGeometry(),
      puffMat: puffMaterial(puffTexture(2027), 0.88),
      splashMat: new MeshStandardMaterial({
        color: "#ffffff",
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        side: DoubleSide,
      }),
      dispose() {
        [
          this.gullBody,
          this.wingL,
          this.wingR,
          this.dolphin,
          this.splash,
          this.cloud,
          this.puff,
        ].forEach((g) => g.dispose());
        (this.puffMat.uniforms.map.value as DataTexture).dispose();
        this.puffMat.dispose();
        [this.white, this.dolphinMat, this.cloudMat, this.splashMat].forEach(
          (m) => m.dispose(),
        );
      },
    }),
    [],
  );
  const radius = Math.max(geo.halfW, geo.halfD);
  return (
    <group position={[geo.center[0], 0, geo.center[1]]}>
      {Array.from({ length: GULLS }, (_, i) => (
        <Gull key={i} i={i} radius={radius} kit={kit} />
      ))}
      <Dolphin radius={radius} kit={kit} />
      <Clouds radius={radius} kit={kit} />
    </group>
  );
}
