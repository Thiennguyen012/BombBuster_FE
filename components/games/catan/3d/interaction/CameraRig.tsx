"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { MOUSE, type PerspectiveCamera, TOUCH, Vector3 } from "three";
import { easing } from "maath";
import type {
  BoardGeometry,
  Vec3,
} from "../../../../../lib/games/catan/3d/toWorld";
import {
  CINE_ARC,
  CINE_MS,
  CINE_T,
  type CineDirector,
  cinePose,
  seg,
} from "../../../../../lib/games/catan/3d/cinematic";
import {
  type RobberDirector,
  ROB_T,
  type RobberShot,
  robberShot,
} from "../../../../../lib/games/catan/3d/robberCinematic";
import { siteOf } from "../cinematic/stage";
import {
  easeInOutCubic,
  isCompact,
  panelFraction,
  PORT_ARC,
  PORT_BACK_MS,
  PORT_FADE_MS,
  PORT_FLY_MS,
  type PortFocus,
  portPose,
} from "./portRig";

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
 * khi đã zoom gần thì giữ chuột trái / một ngón để kéo bản đồ (xoay chuyển sang chuột phải / hai ngón),
 * không xuống dưới mặt nước, kéo trong phạm vi đảo. Tâm phối cảnh dời sang giữa vùng trống
 * (setViewOffset) để đảo không nằm dưới các khung HUD. Lệnh: về góc mặc định / nhìn từ trên.
 * `glideTo`: lướt nhẹ tới điểm (người khác vừa xây / dời Kẻ cướp) rồi quay lại.
 * `zoomTo`: phóng tới điểm (chạm lần 1 trên điện thoại), null thì trở lại.
 * `port`: đang mở hộp đổi ở cảng. Camera bay vòng cung tới ngoài khơi trước thuyền (khoá xoay/zoom),
 * dời khung hình để thuyền nằm giữa phần màn hình bên trái hộp, trôi nhẹ khi dừng; null thì bay về
 * đúng góc nhìn lúc mở. Rig: idle → flying → focused → flying → idle; lệnh mới giữa đường bay tiếp
 * từ vị trí hiện tại. `reduced`: giảm chuyển động, đổi góc bằng mờ dần qua `fade` thay cho bay.
 * `cine`: phim xây dựng. Phim giành camera thì lưu góc đang xem, khoá điều khiển, bay vòng cung tới
 * công trường, đẩy vào trong đoạn xây rồi về đúng góc cũ; phim nối tiếp lướt thẳng sang chỗ mới;
 * bỏ qua thì về góc cũ tức thì.
 * `robber`: phim dời Kẻ cướp (ưu tiên hơn phim xây dựng). Lưu góc + FOV đang xem, khoá điều khiển,
 * đi theo góc máy của phim (trung cảnh, bay theo, cắt sang góc thấp, rung), cuối phim về đúng góc cũ.
 */
export default function CameraRig({
  geo,
  focus,
  command,
  glideTo,
  zoomTo,
  autoCamera,
  port = null,
  reduced = false,
  fade,
  cine = null,
  robber = null,
}: {
  geo: BoardGeometry;
  focus: FocusRect | null;
  command: CameraCommand | null;
  glideTo: { key: string; point: Vec3 } | null;
  zoomTo: Vec3 | null;
  autoCamera: boolean;
  port?: PortFocus | null;
  reduced?: boolean;
  fade?: React.RefObject<HTMLDivElement | null>;
  cine?: CineDirector | null;
  robber?: RobberDirector | null;
}) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const canvas = useThree((s) => s.gl.domElement);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const controls = useRef<OrbitControlsImpl>(null);
  /** Đang ở chế độ kéo bản đồ (zoom gần): chuột trái / một ngón = kéo, chuột phải / hai ngón = xoay. */
  const panMode = useRef(false);
  const goal = useRef<{ target: Vector3; pos: Vector3 } | null>(null);
  const returnAt = useRef<number | null>(null);
  const topMode = useRef(false);
  /** Độ dời khung hình gốc (px) để tâm đảo nằm giữa vùng trống ngoài HUD. */
  const baseOffset = useRef({ x: 0, y: 0 });
  const rig = useRef<PortRig>(newRig());
  const cineCam = useRef<CineCam>(newCineCam());
  const robCam = useRef<RobCam>(newRobCam());

  /** Hết phim dời Kẻ cướp (hoặc bỏ qua): về đúng góc và FOV đã lưu, trả quyền cho OrbitControls. */
  const endRobber = useCallback(
    (c: OrbitControlsImpl) => {
      const rc = robCam.current;
      if (!rc.on) return;
      rc.on = false;
      camera.position.set(...rc.saved.pos);
      c.target.set(...rc.saved.look);
      camera.fov = rc.saved.fov;
      camera.near = rc.near;
      camera.updateProjectionMatrix();
      c.minPolarAngle = rc.minPolar;
      c.enabled = true;
      c.update();
    },
    [camera],
  );

  /** Kết thúc phim: về đúng góc đã lưu, trả quyền cho OrbitControls. */
  const endCine = useCallback(
    (c: OrbitControlsImpl) => {
      const cc = cineCam.current;
      if (!cc.on) return;
      cc.on = false;
      cc.seq = -1;
      cc.backStart = 0;
      camera.position.copy(cc.saved.pos);
      c.target.copy(cc.saved.target);
      c.minPolarAngle = cc.saved.minPolar;
      c.enabled = true;
      c.update();
      cine?.clearView();
    },
    [camera, cine],
  );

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

  // Dời tâm phối cảnh về giữa vùng trống (đang ở cảng thì trộn với độ dời sang trái của hộp đổi).
  useLayoutEffect(() => {
    baseOffset.current = {
      x: size.width / 2 - (rect.x + rect.w / 2),
      y: size.height / 2 - (rect.y + rect.h / 2),
    };
    camera.fov = FOV;
    applyOffset(camera, baseOffset.current, rig.current.m, size);
    invalidate();
  }, [camera, rect, size, invalidate]);

  // Lần đầu (và khi khung đổi cỡ): đặt camera về góc mặc định.
  const placed = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = `${dist.toFixed(2)}`;
    if (placed.current === key) return;
    const first = placed.current === null;
    placed.current = key;
    // Đang ở cảng / đang chiếu phim: rig giữ camera, khi về sẽ trả đúng góc cũ.
    if (
      !first &&
      (rig.current.mode !== "idle" || cineCam.current.on || robCam.current.on)
    )
      return;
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
      __ct3dPorts?: () => {
        edge: string;
        type: string;
        x: number;
        y: number;
        front: boolean;
        bx: number;
        bz: number;
        tray: [number, number];
      }[];
    };
    // Đếm tài nguyên GPU (kiểm tra rò rỉ sau nhiều lần xây).
    (w as { __ct3dInfo?: () => Record<string, unknown> }).__ct3dInfo =
      (): Record<string, unknown> => ({
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        programs: gl.info.programs?.length ?? 0,
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
      });
    // Cảnh 3D cho script đo hiệu năng (đếm vật thể, lượt vẽ theo loại).
    (w as { __ct3dScene?: unknown }).__ct3dScene = scene;
    (w as { __ct3dPose?: () => unknown }).__ct3dPose = () => ({
      pos: camera.position.toArray(),
      target: controls.current?.target.toArray() ?? null,
      enabled: controls.current?.enabled ?? null,
      fov: camera.fov,
    });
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
    // Toạ độ màn hình của các thuyền cảng (script thử bấm cảng).
    w.__ct3dPorts = () => {
      const r = canvas.getBoundingClientRect();
      return geo.ports.map((p) => {
        const v = new Vector3(p.boat[0], 0.3, p.boat[1]).project(camera);
        return {
          edge: p.port.edge,
          type: p.port.type,
          x: r.left + ((v.x + 1) / 2) * r.width,
          y: r.top + ((1 - v.y) / 2) * r.height,
          front: v.z < 1,
          bx: p.boat[0],
          bz: p.boat[1],
          tray: geo.tray,
        };
      });
    };
    return () => {
      delete w.__ct3dCam;
      delete w.__ct3dLook;
      delete w.__ct3dPorts;
      delete (w as { __ct3dInfo?: unknown }).__ct3dInfo;
      delete (w as { __ct3dPose?: unknown }).__ct3dPose;
      delete (w as { __ct3dScene?: unknown }).__ct3dScene;
    };
  }, [invalidate, geo, camera, canvas, gl, scene]);

  // Lệnh từ nút HUD.
  const lastCommand = useRef(0);
  useEffect(() => {
    if (!command || command.n === lastCommand.current) return;
    lastCommand.current = command.n;
    const c = controls.current;
    if (!c || rig.current.mode !== "idle") return;
    // Bấm nút camera giữa phim: bỏ qua phim, về góc cũ rồi làm theo lệnh.
    if (robCam.current.on) {
      robber?.skip();
      endRobber(c);
    }
    if (cineCam.current.on) {
      cine?.skip();
      endCine(c);
    }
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
  }, [command, home, dist, invalidate, cine, endCine, robber, endRobber]);

  // Lướt tới chỗ người khác vừa hành động, giữ góc nhìn hiện tại, rồi quay lại sau ~2,4 giây.
  const lastGlide = useRef<string | null>(glideTo?.key ?? null);
  useEffect(() => {
    if (!glideTo || glideTo.key === lastGlide.current) return;
    lastGlide.current = glideTo.key;
    if (!autoCamera || zoomTo || rig.current.mode !== "idle") return;
    // Công trình này có phim (camera bay tới hoặc mũi tên chỉ tới): không lướt nữa.
    if (
      cine?.has(Number(glideTo.key)) ||
      robber?.has(Number(glideTo.key)) ||
      cineCam.current.on ||
      robCam.current.on
    )
      return;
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
  }, [glideTo, autoCamera, zoomTo, home, camera, invalidate, cine, robber]);

  // Chạm lần 1 trên điện thoại: phóng tới chỗ chọn; bỏ chọn thì trở về.
  const zoomKey = zoomTo ? zoomTo.join(",") : "";
  const zoomed = useRef(false);
  useEffect(() => {
    const c = controls.current;
    if (!c || rig.current.mode !== "idle") return;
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

  // Cảng: bay tới (lần đầu thì lưu góc nhìn đang xem và khoá điều khiển), đổi cảng, hoặc bay về.
  const portKey = port?.key ?? "";
  useEffect(() => {
    const c = controls.current;
    const r = rig.current;
    if (!c) return;
    if (port) {
      // Mở cảng giữa phim: bỏ qua phim, lưu góc nhìn gốc (trước phim) cho cảng.
      if (robCam.current.on) {
        robber?.skip();
        endRobber(c);
      }
      if (cineCam.current.on) {
        cine?.skip();
        endCine(c);
      }
      if (r.mode === "idle") {
        r.saved.pos.copy(camera.position);
        r.saved.target.copy(c.target);
        r.saved.minPolar = c.minPolarAngle;
        r.pos.copy(camera.position);
        r.look.copy(c.target);
        r.m = 0;
        c.enabled = false;
        goal.current = null;
        returnAt.current = null;
        panMode.current = false;
        setDragMode(c, false, canvas);
      }
      const compact = isCompact(size.width, size.height);
      portPose(port, compact ? 1.15 : 1, r.toPos, r.toLook, r.side, geo.tray);
      r.toM = 1;
      r.back = false;
    } else {
      if (r.mode === "idle") return;
      r.toPos.copy(r.saved.pos);
      r.toLook.copy(r.saved.target);
      r.toM = 0;
      r.back = true;
    }
    r.fromPos.copy(r.pos);
    r.fromLook.copy(r.look);
    r.fromM = r.m;
    r.start = performance.now();
    r.fade = reduced;
    r.swapped = false;
    r.dur = reduced ? PORT_FADE_MS : port ? PORT_FLY_MS : PORT_BACK_MS;
    r.mode = "flying";
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portKey]);

  /**
   * Phim xây dựng giành camera (mỗi khung, sau khi bộ điều phối đã chạy đồng hồ). Trả về true khi
   * camera đang do phim điều khiển.
   */
  const runCine = (
    c: OrbitControlsImpl,
    director: CineDirector,
    size: { width: number; height: number },
  ): boolean => {
    const f = director.current;
    const cc = cineCam.current;
    const now = performance.now();
    if (f && f.job.camera) {
      if (!cc.on) {
        cc.on = true;
        cc.saved.pos.copy(camera.position);
        cc.saved.target.copy(c.target);
        cc.saved.minPolar = c.minPolarAngle;
        cc.look.copy(c.target);
        c.enabled = false;
        goal.current = null;
        returnAt.current = null;
        if (panMode.current) {
          panMode.current = false;
          setDragMode(c, false, canvas);
        }
        applyOffset(camera, baseOffset.current, 0, size);
      }
      cc.backStart = 0;
      if (cc.seq !== f.job.seq) {
        cc.seq = f.job.seq;
        cc.fromPos.copy(camera.position);
        cc.fromLook.copy(cc.look);
      }
      const view =
        director.view ??
        director.setView([
          cc.saved.pos.x - cc.saved.target.x,
          cc.saved.pos.z - cc.saved.target.z,
        ]);
      const site = siteOf(geo, f.job.kind, f.job.at);
      if (site) {
        const push = easeInOutCubic(seg(f.t, CINE_T.build, CINE_T.buildEnd));
        const pose = cinePose(
          [site.x, site.y, site.z],
          f.job.kind,
          view[0],
          view[1],
          push,
        );
        // Phim đầu: bay vòng cung 0–800 ms; phim nối tiếp: lướt thẳng từ chỗ cũ trong 600 ms.
        const fly = f.job.short
          ? seg(f.elapsed, 0, 600)
          : seg(f.t, 0, CINE_T.flyEnd);
        const e = easeInOutCubic(fly);
        cc.pos.lerpVectors(cc.fromPos, cc.tmp.set(...pose.pos), e);
        if (!f.job.short) cc.pos.y += Math.sin(Math.PI * fly) * CINE_ARC;
        cc.look.lerpVectors(cc.fromLook, cc.tmp.set(...pose.look), e);
        // Cuối phim về góc cũ (còn phim kế tiếp thì ở lại, phim sau lướt thẳng sang).
        const back = f.next
          ? 0
          : f.job.short
            ? seg(f.elapsed, f.dur - 600, f.dur)
            : seg(f.t, CINE_T.back, CINE_MS);
        if (back > 0) {
          const eb = easeInOutCubic(back);
          cc.pos.lerp(cc.saved.pos, eb);
          cc.look.lerp(cc.saved.target, eb);
        }
        camera.position.copy(cc.pos);
        camera.lookAt(cc.look);
      }
      return true;
    }
    if (!cc.on) return false;
    if (f) {
      // Phim kế tiếp không giành camera (người khác xây khi mình đang thao tác): lướt về góc cũ.
      if (!cc.backStart) {
        cc.backStart = now;
        cc.fromPos.copy(camera.position);
        cc.fromLook.copy(cc.look);
      }
      const k = easeInOutCubic(seg(now, cc.backStart, cc.backStart + 600));
      camera.position.lerpVectors(cc.fromPos, cc.saved.pos, k);
      cc.look.lerpVectors(cc.fromLook, cc.saved.target, k);
      camera.lookAt(cc.look);
      if (k < 1) return true;
    }
    // Hết phim (hoặc bị bỏ qua): về đúng góc đã lưu.
    endCine(c);
    return false;
  };

  /**
   * Phim dời Kẻ cướp giành camera (mỗi khung, sau khi cảnh đã chạy đồng hồ và lập kế hoạch góc
   * máy). Trả về true khi camera đang do phim điều khiển.
   */
  const runRobber = (
    c: OrbitControlsImpl,
    director: RobberDirector,
    size: { width: number; height: number },
  ): boolean => {
    const f = director.current;
    const rc = robCam.current;
    const plan = director.plan;
    const env = director.env;
    if (f && f.live && f.job.camera && plan && env) {
      if (!rc.on) {
        // Phim xây dựng đang giữ camera: trả về góc gốc trước rồi mới lưu.
        if (cineCam.current.on) endCine(c);
        rc.on = true;
        rc.saved.pos = camera.position.toArray();
        rc.saved.look = c.target.toArray();
        rc.saved.fov = camera.fov;
        rc.near = camera.near;
        rc.minPolar = c.minPolarAngle;
        c.enabled = false;
        goal.current = null;
        returnAt.current = null;
        if (panMode.current) {
          panMode.current = false;
          setDragMode(c, false, canvas);
        }
        applyOffset(camera, baseOffset.current, 0, size);
      }
      const shot = robberShot(
        f.t,
        plan,
        rc.saved,
        director.root,
        director.rootGround,
        env,
        rc.shot,
      );
      camera.position.set(...shot.pos);
      // Góc thấp sát cỏ: đẩy mặt cắt gần ra một chút để ngọn cỏ sát ống kính không phủ kín khung.
      const near = f.t < ROB_T.back ? Math.max(rc.near, ROB_NEAR) : rc.near;
      if (Math.abs(camera.fov - shot.fov) > 1e-3 || camera.near !== near) {
        camera.fov = shot.fov;
        camera.near = near;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(shot.look[0], shot.look[1], shot.look[2]);
      return true;
    }
    if (rc.on) endRobber(c);
    return false;
  };

  useFrame((state, dt) => {
    const c = controls.current;
    if (!c) return;
    const r = rig.current;
    cine?.setCameraLocked(r.mode !== "idle");
    robber?.setCameraLocked(r.mode !== "idle");
    if (r.mode !== "idle") {
      const now = performance.now();
      if (r.mode === "flying") {
        const k = Math.min(1, (now - r.start) / r.dur);
        if (r.fade) {
          // Giảm chuyển động: tối dần, đổi góc ở giữa, sáng lại.
          if (fade?.current)
            fade.current.style.opacity = String(Math.sin(Math.PI * k));
          if (k >= 0.5 && !r.swapped) {
            r.swapped = true;
            r.pos.copy(r.toPos);
            r.look.copy(r.toLook);
            r.m = r.toM;
          }
        } else {
          const e = easeInOutCubic(k);
          r.pos.lerpVectors(r.fromPos, r.toPos, e);
          r.pos.y += Math.sin(Math.PI * k) * PORT_ARC;
          r.look.lerpVectors(r.fromLook, r.toLook, e);
          r.m = r.fromM + (r.toM - r.fromM) * e;
        }
        if (k >= 1) {
          if (fade?.current) fade.current.style.opacity = "0";
          if (r.back) {
            // Về đúng góc lúc mở, trả quyền cho OrbitControls.
            r.mode = "idle";
            r.m = 0;
            camera.position.copy(r.saved.pos);
            c.target.copy(r.saved.target);
            c.minPolarAngle = r.saved.minPolar;
            c.enabled = true;
            applyOffset(camera, baseOffset.current, 0, state.size);
            c.update();
            state.invalidate();
            return;
          }
          r.mode = "focused";
          r.stopT = now;
        }
      } else if (port) {
        // Dừng ở cảng: giữ tư thế (đổi cỡ màn hình thì tính lại), trôi nhẹ tính từ lúc dừng.
        portPose(
          port,
          isCompact(state.size.width, state.size.height) ? 1.15 : 1,
          r.toPos,
          r.toLook,
          r.side,
          geo.tray,
        );
        r.pos.copy(r.toPos);
        r.look.copy(r.toLook);
        if (!reduced) {
          const t = (now - r.stopT) / 1000;
          r.pos.addScaledVector(r.side, Math.sin(t * 0.35) * 0.25);
          r.pos.y += Math.sin(t * 0.5) * 0.05;
        }
      }
      camera.position.copy(r.pos);
      camera.lookAt(r.look);
      applyOffset(camera, baseOffset.current, r.m, state.size);
      state.invalidate();
      return;
    }
    if (robber && runRobber(c, robber, state.size)) {
      state.invalidate();
      return;
    }
    if (cine && runCine(c, cine, state.size)) {
      state.invalidate();
      return;
    }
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
    // Zoom gần thì chuyển sang kéo bản đồ (có trễ giữa hai ngưỡng để không nhảy qua lại).
    const d = camera.position.distanceTo(c.target);
    const near = d < dist * (panMode.current ? PAN_EXIT : PAN_ENTER);
    if (near !== panMode.current) {
      panMode.current = near;
      setDragMode(c, near, canvas);
    }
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
      onEnd={() => {
        if (panMode.current) canvas.style.cursor = "grab";
        cine?.setDragging(false);
      }}
      onStart={() => {
        if (panMode.current) canvas.style.cursor = "grabbing";
        cine?.setDragging(true);
        // Người chơi tự xoay: huỷ mọi chuyển động tự động.
        goal.current = null;
        returnAt.current = null;
        if (!topMode.current && controls.current)
          controls.current.minPolarAngle = Math.PI / 2 - MAX_ELEV;
      }}
    />
  );
}

/** Tỉ lệ khoảng cách camera so với góc mặc định: dưới PAN_ENTER thì kéo bản đồ, trên PAN_EXIT thì xoay. */
const PAN_ENTER = 0.8;
const PAN_EXIT = 0.9;

/** Đổi vai trò nút chuột / số ngón: kéo bản đồ khi zoom gần, xoay khi nhìn toàn cảnh. */
function setDragMode(
  c: OrbitControlsImpl,
  pan: boolean,
  canvas: HTMLCanvasElement,
) {
  c.mouseButtons = pan
    ? { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }
    : { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
  c.touches = pan
    ? { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE }
    : { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN };
  canvas.style.cursor = pan ? "grab" : "";
}

/** Camera của phim xây dựng. */
type CineCam = {
  on: boolean;
  /** Phim đang bay theo (số thứ tự nhật ký); đổi phim thì bay tiếp từ vị trí hiện tại. */
  seq: number;
  /** Lúc bắt đầu lướt về khi phim kế tiếp không giành camera (ms; 0 = không). */
  backStart: number;
  pos: Vector3;
  look: Vector3;
  fromPos: Vector3;
  fromLook: Vector3;
  tmp: Vector3;
  saved: { pos: Vector3; target: Vector3; minPolar: number };
};

function newCineCam(): CineCam {
  return {
    on: false,
    seq: -1,
    backStart: 0,
    pos: new Vector3(),
    look: new Vector3(),
    fromPos: new Vector3(),
    fromLook: new Vector3(),
    tmp: new Vector3(),
    saved: { pos: new Vector3(), target: new Vector3(), minPolar: 0 },
  };
}

/** Camera của phim dời Kẻ cướp: góc + FOV lưu lúc bắt đầu (về đúng chỗ này khi hết). */
type RobCam = {
  on: boolean;
  saved: RobberShot;
  near: number;
  minPolar: number;
  shot: RobberShot;
};

/** Mặt cắt gần trong lúc cận cảnh phim dời Kẻ cướp. */
const ROB_NEAR = 0.2;

function newRobCam(): RobCam {
  return {
    on: false,
    saved: { pos: [0, 0, 0], look: [0, 0, 0], fov: FOV },
    near: 0.1,
    minPolar: 0,
    shot: { pos: [0, 0, 0], look: [0, 0, 0], fov: FOV },
  };
}

type PortRig = {
  mode: "idle" | "flying" | "focused";
  /** Chuyến bay hiện tại là bay về góc cũ. */
  back: boolean;
  /** Giảm chuyển động: mờ dần thay cho bay. */
  fade: boolean;
  swapped: boolean;
  start: number;
  dur: number;
  /** Lúc camera dừng ở cảng (ms), làm gốc pha cho chuyển động trôi nhẹ. */
  stopT: number;
  pos: Vector3;
  look: Vector3;
  /** Mức trộn độ dời khung hình sang trái của hộp đổi (0 = không dời, 1 = dời hết). */
  m: number;
  fromPos: Vector3;
  fromLook: Vector3;
  fromM: number;
  toPos: Vector3;
  toLook: Vector3;
  toM: number;
  side: Vector3;
  saved: { pos: Vector3; target: Vector3; minPolar: number };
};

function newRig(): PortRig {
  return {
    mode: "idle",
    back: false,
    fade: false,
    swapped: false,
    start: 0,
    dur: PORT_FLY_MS,
    stopT: 0,
    pos: new Vector3(),
    look: new Vector3(),
    m: 0,
    fromPos: new Vector3(),
    fromLook: new Vector3(),
    fromM: 0,
    toPos: new Vector3(),
    toLook: new Vector3(),
    toM: 0,
    side: new Vector3(),
    saved: { pos: new Vector3(), target: new Vector3(), minPolar: 0 },
  };
}

/**
 * Dời khung hình: trộn giữa độ dời gốc (đảo vào giữa vùng trống ngoài HUD) và độ dời sang trái để
 * thuyền nằm giữa phần màn hình không bị hộp đổi bên phải che (`m` = 1).
 */
function applyOffset(
  camera: PerspectiveCamera,
  base: { x: number; y: number },
  m: number,
  size: { width: number; height: number },
) {
  const w = size.width;
  const h = size.height;
  const vw = typeof window === "undefined" ? w : window.innerWidth;
  const off = (w * panelFraction(vw, w, isCompact(w, h))) / 2;
  camera.setViewOffset(
    w,
    h,
    base.x * (1 - m) + off * m,
    // Giữ độ dời dọc: thuyền nằm giữa phần trên thanh tài nguyên phía dưới.
    base.y,
    w,
    h,
  );
  camera.updateProjectionMatrix();
}
