"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { type PerspectiveCamera, Vector3 } from "three";
import { easing } from "maath";
import type {
  BoardGeometry,
  Vec3,
} from "../../../../../lib/games/catan/3d/toWorld";

type OrbitControlsImpl = React.ComponentRef<typeof OrbitControls>;

/** Vùng màn hình còn trống cho đảo (px, so với canvas). */
export type FocusRect = { x: number; y: number; w: number; h: number };

export type CameraCommand = { kind: "reset" | "top"; n: number };

const DEG = Math.PI / 180;
/** Góc nghiêng (so với mặt nước) mặc định và giới hạn 25°–75°. */
const DEFAULT_ELEV = 50 * DEG;
const MIN_ELEV = 25 * DEG;
const MAX_ELEV = 75 * DEG;
const FOV = 38;
const TARGET_Y = 0.3;

/** Khoảng cách camera để cả đảo + vòng thuyền lọt vùng trống ở góc nghiêng cho trước. */
export function fitDistance(
  geo: Pick<BoardGeometry, "halfW" | "halfD">,
  focus: FocusRect,
  canvasH: number,
  elev = DEFAULT_ELEV,
): number {
  const tan = Math.tan((FOV * DEG) / 2);
  const rx = geo.halfW + 1.25;
  const rz = geo.halfD + 1.25;
  const fw = Math.max(0.2, focus.w / canvasH);
  const fh = Math.max(0.2, focus.h / canvasH);
  const depth = rz * Math.sin(elev) + 0.6 * Math.cos(elev);
  return Math.max(rx / (tan * fw), depth / (tan * fh)) * 1.02;
}

const orbit = (target: Vector3, dist: number, elev: number, azim = 0) =>
  new Vector3(
    target.x + dist * Math.cos(elev) * Math.sin(azim),
    target.y + dist * Math.sin(elev),
    target.z + dist * Math.cos(elev) * Math.cos(azim),
  );

/**
 * Camera: OrbitControls giới hạn góc nghiêng 25°–75°, xoay tự do, zoom trong khoảng hợp lý,
 * không xuống dưới mặt nước, kéo trong phạm vi đảo. Tâm phối cảnh dời sang giữa vùng trống
 * (setViewOffset) để đảo không nằm dưới các khung HUD. Lệnh: về góc mặc định / nhìn từ trên.
 * `glideTo`: lướt nhẹ tới điểm (người khác vừa xây / dời Kẻ cướp) rồi quay lại.
 * `zoomTo`: phóng tới điểm (chạm lần 1 trên điện thoại), null thì trở lại.
 */
export default function CameraRig({
  geo,
  focus,
  command,
  glideTo,
  zoomTo,
  autoCamera,
}: {
  geo: BoardGeometry;
  focus: FocusRect | null;
  command: CameraCommand | null;
  glideTo: { key: string; point: Vec3 } | null;
  zoomTo: Vec3 | null;
  autoCamera: boolean;
}) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<OrbitControlsImpl>(null);
  const goal = useRef<{ target: Vector3; pos: Vector3 } | null>(null);
  const returnAt = useRef<number | null>(null);
  const topMode = useRef(false);

  const rect = useMemo<FocusRect>(
    () => focus ?? { x: 0, y: 0, w: size.width, h: size.height },
    [focus, size.width, size.height],
  );
  const dist = useMemo(
    () => fitDistance(geo, rect, size.height),
    [geo, rect, size.height],
  );
  const home = useMemo(() => {
    const target = new Vector3(geo.center[0], TARGET_Y, geo.center[1]);
    return { target, pos: orbit(target, dist, DEFAULT_ELEV) };
  }, [geo, dist]);

  // Dời tâm phối cảnh về giữa vùng trống.
  useLayoutEffect(() => {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    camera.fov = FOV;
    camera.setViewOffset(
      size.width,
      size.height,
      size.width / 2 - cx,
      size.height / 2 - cy,
      size.width,
      size.height,
    );
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, rect, size.width, size.height, invalidate]);

  // Lần đầu (và khi khung đổi cỡ): đặt camera về góc mặc định.
  const placed = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = `${dist.toFixed(2)}`;
    if (placed.current === key) return;
    const first = placed.current === null;
    placed.current = key;
    if (first) {
      camera.position.copy(home.pos);
      controls.current?.target.copy(home.target);
      controls.current?.update();
    } else
      goal.current = { target: home.target.clone(), pos: home.pos.clone() };
    invalidate();
  }, [dist, home, camera, invalidate]);

  // Chỉ bản dev: cho script chụp ảnh đặt camera (target, vị trí) để soi cận cảnh.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as {
      __ct3dCam?: (t: number[], p: number[]) => void;
      __ct3dLook?: (
        terrain: string,
        k?: number,
        dist?: number,
        elev?: number,
        azim?: number,
      ) => boolean;
    };
    w.__ct3dCam = (t, p) => {
      if (controls.current) controls.current.minPolarAngle = 0;
      goal.current = {
        target: new Vector3(t[0], t[1], t[2]),
        pos: new Vector3(p[0], p[1], p[2]),
      };
      invalidate();
    };
    w.__ct3dLook = (terrain, k = 0, d = 2, elev = 0.75, azim = 0) => {
      const hex = geo.hexes.filter((h) => h.terrain === terrain)[k];
      if (!hex) return false;
      const t = new Vector3(hex.x, TARGET_Y + 0.2, hex.y);
      const p = orbit(t, d, elev, azim);
      w.__ct3dCam?.(t.toArray(), p.toArray());
      return true;
    };
    return () => {
      delete w.__ct3dCam;
      delete w.__ct3dLook;
    };
  }, [invalidate, geo]);

  // Lệnh từ nút HUD.
  const lastCommand = useRef(0);
  useEffect(() => {
    if (!command || command.n === lastCommand.current) return;
    lastCommand.current = command.n;
    const c = controls.current;
    if (!c) return;
    if (command.kind === "top") {
      topMode.current = true;
      c.minPolarAngle = 0;
      goal.current = {
        target: home.target.clone(),
        pos: orbit(home.target, dist * 1.05, 89.5 * DEG),
      };
    } else {
      topMode.current = false;
      goal.current = { target: home.target.clone(), pos: home.pos.clone() };
    }
    returnAt.current = null;
    invalidate();
  }, [command, home, dist, invalidate]);

  // Lướt tới chỗ người khác vừa hành động, giữ góc nhìn hiện tại, rồi quay lại sau ~2,4 giây.
  const lastGlide = useRef<string | null>(glideTo?.key ?? null);
  useEffect(() => {
    if (!glideTo || glideTo.key === lastGlide.current) return;
    lastGlide.current = glideTo.key;
    if (!autoCamera || zoomTo) return;
    const c = controls.current;
    if (!c) return;
    const p = new Vector3(...glideTo.point);
    const target = home.target
      .clone()
      .lerp(new Vector3(p.x, TARGET_Y, p.z), 0.55);
    const offset = camera.position.clone().sub(c.target).multiplyScalar(0.82);
    goal.current = { target, pos: target.clone().add(offset) };
    returnAt.current = performance.now() + 2400;
    invalidate();
  }, [glideTo, autoCamera, zoomTo, home, camera, invalidate]);

  // Chạm lần 1 trên điện thoại: phóng tới chỗ chọn; bỏ chọn thì trở về.
  const zoomKey = zoomTo ? zoomTo.join(",") : "";
  const zoomed = useRef(false);
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    if (zoomTo) {
      zoomed.current = true;
      const target = new Vector3(zoomTo[0], TARGET_Y, zoomTo[2]);
      const dir = camera.position.clone().sub(c.target).normalize();
      goal.current = {
        target,
        pos: target.clone().addScaledVector(dir, dist * 0.55),
      };
      returnAt.current = null;
    } else if (zoomed.current) {
      zoomed.current = false;
      goal.current = { target: home.target.clone(), pos: home.pos.clone() };
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomKey]);

  useFrame((state, dt) => {
    const c = controls.current;
    if (!c) return;
    if (returnAt.current !== null) {
      if (performance.now() >= returnAt.current) {
        returnAt.current = null;
        goal.current = { target: home.target.clone(), pos: home.pos.clone() };
      } else state.invalidate();
    }
    const g = goal.current;
    if (g) {
      easing.damp3(c.target, g.target, 0.32, dt);
      easing.damp3(camera.position, g.pos, 0.32, dt);
      if (
        c.target.distanceTo(g.target) < 0.01 &&
        camera.position.distanceTo(g.pos) < 0.02
      ) {
        goal.current = null;
        // Về góc mặc định xong mới khoá lại góc nghiêng (tránh camera giật khi rời chế độ nhìn từ trên).
        if (!topMode.current) c.minPolarAngle = Math.PI / 2 - MAX_ELEV;
      }
      state.invalidate();
    }
    // Giữ điểm nhìn trong phạm vi đảo.
    c.target.x = Math.min(geo.maxX, Math.max(geo.minX, c.target.x));
    c.target.z = Math.min(geo.maxZ, Math.max(geo.minZ, c.target.z));
    c.target.y = TARGET_Y;
    c.update();
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      minPolarAngle={Math.PI / 2 - MAX_ELEV}
      maxPolarAngle={Math.PI / 2 - MIN_ELEV}
      minDistance={dist * 0.35}
      maxDistance={dist * 1.6}
      screenSpacePanning={false}
      onStart={() => {
        // Người chơi tự xoay: huỷ mọi chuyển động tự động.
        goal.current = null;
        returnAt.current = null;
        if (!topMode.current && controls.current)
          controls.current.minPolarAngle = Math.PI / 2 - MAX_ELEV;
      }}
    />
  );
}
