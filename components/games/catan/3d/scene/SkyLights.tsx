"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Sky } from "@react-three/drei";
import { Color, type DirectionalLight, Fog, Vector3 } from "three";
import { useQuality } from "../quality/QualityContext";
import { SHADOW_LAYER } from "../common";
import type { BoardGeometry } from "../../../../../lib/games/catan/3d/toWorld";

/**
 * Hướng mặt trời: xiên thấp (~37°), chiếu từ bên phải hơi lệch về phía camera, để bóng đổ dài
 * ngả sang trái (nằm trong tầm nhìn) và các khối núi / đá có mặt sáng – mặt tối rõ ràng.
 */
export const SUN_DIR = new Vector3(0.8, 0.61, 0.2).normalize();
export const SKY_COLOR = "#cfe8f6";
export const HORIZON = "#d6ecf5";

/** Bầu trời (shader Sky), mặt trời có bóng đổ mềm, ánh sáng bán cầu trời/biển, sương mù nhẹ. */
export default function SkyLights({ geo }: { geo: BoardGeometry }) {
  const { tier } = useQuality();
  const light = useRef<DirectionalLight>(null);
  const scene = useThree((s) => s.scene);
  // Bóng đổ dài hơn khi nắng xiên thấp: khung bóng rộng thêm.
  const extent = Math.max(geo.halfW, geo.halfD) + 3.5;

  const fog = useMemo(
    () => new Fog(HORIZON, extent * 3.2, extent * 9),
    [extent],
  );
  useEffect(() => {
    const before = scene.fog;
    scene.fog = fog;
    return () => {
      scene.fog = before;
    };
  }, [scene, fog]);

  // Bóng đổ: vẽ lại shadow map mỗi 2 khung khi cảnh chạy liên tục (cừu, mây, thuyền di chuyển
  // chậm nên mắt không thấy khác), bớt gần nửa số lượt vẽ. Ở chế độ "demand" mỗi khung đều vẽ lại.
  const gl = useThree((s) => s.gl);
  const frameloop = useThree((s) => s.frameloop);
  const tick = useRef(0);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);
  // Camera bóng đổ thấy thêm lớp vật chỉ để đổ bóng (khối mây).
  useEffect(() => {
    light.current?.shadow.camera.layers.enable(SHADOW_LAYER);
  }, []);
  useFrame(() => {
    tick.current++;
    if (frameloop !== "always" || tick.current % 2 === 0)
      gl.shadowMap.needsUpdate = true;
  }, -1);

  // Đổi mức chất lượng: đặt lại kích thước shadow map (map cũ phải giải phóng để tạo lại).
  useEffect(() => {
    const l = light.current;
    if (!l) return;
    const size = tier.shadowMap || 512;
    if (l.shadow.mapSize.x !== size) {
      l.shadow.mapSize.set(size, size);
      l.shadow.map?.dispose();
      l.shadow.map = null;
    }
  }, [tier.shadowMap]);

  const sunPos = useMemo(
    () => SUN_DIR.clone().multiplyScalar(extent * 2.4),
    [extent],
  );

  return (
    <>
      <Sky
        distance={4000}
        sunPosition={[SUN_DIR.x, SUN_DIR.y, SUN_DIR.z]}
        turbidity={4}
        rayleigh={1.1}
        mieCoefficient={0.004}
        mieDirectionalG={0.85}
      />
      <hemisphereLight
        args={[new Color("#dff1ff"), new Color("#2c6f92"), 0.8]}
      />
      <ambientLight intensity={0.08} />
      <directionalLight
        ref={light}
        position={[sunPos.x, sunPos.y, sunPos.z]}
        intensity={3.3}
        color="#ffefd2"
        castShadow={tier.shadowMap > 0}
        shadow-bias={-0.0003}
        shadow-normalBias={0.025}
        shadow-radius={tier.shadowMap >= 2048 ? 4 : 2}
        shadow-camera-left={-extent}
        shadow-camera-right={extent}
        shadow-camera-top={extent}
        shadow-camera-bottom={-extent}
        shadow-camera-near={0.5}
        shadow-camera-far={extent * 6}
      />
    </>
  );
}
