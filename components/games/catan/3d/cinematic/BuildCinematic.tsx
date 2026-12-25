"use client";

import React, { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import type { CineDirector } from "../../../../../lib/games/catan/3d/cinematic";
import {
  type BoardGeometry,
  TILE_TOP,
} from "../../../../../lib/games/catan/3d/toWorld";
import type { TerrainField } from "../../../../../lib/games/catan/3d/terrain";
import { CLOCK, insideHex, useDisposable } from "../common";
import { usePieceKit } from "../pieces/kit";
import { CineStage, type Site, type StageEnv, siteOf } from "./stage";
import { WorkerParts } from "./workerModel";
import { primeCineAudio } from "./sound";

const ARROW_MARGIN = 46;

/**
 * Phim xây dựng trong cảnh 3D: chạy đồng hồ của bộ điều phối (trước các phần khác trong khung),
 * dựng công nhân / giàn giáo / bụi, và khi phim chạy tại chỗ (camera không bay tới) thì đặt mũi tên
 * `arrow` (phần tử DOM đè lên canvas) chỉ về công trường.
 */
export default function BuildCinematic({
  director,
  geo,
  field,
  colorOf,
  arrow,
}: {
  director: CineDirector;
  geo: BoardGeometry;
  field: TerrainField;
  colorOf: (playerId: string) => string;
  arrow?: React.RefObject<HTMLDivElement | null>;
}) {
  const kit = usePieceKit();
  const parts = useDisposable(() => new WorkerParts(), []);
  const stage = useDisposable(
    () =>
      new CineStage(parts, kit.puff, kit.geometry.SETTLEMENT, kit.clipMaterial),
    [parts, kit],
  );
  const env = useMemo<StageEnv>(() => {
    const nearest = (x: number, z: number) => {
      let best = geo.hexes[0];
      let bd = Infinity;
      for (const h of geo.hexes) {
        const d = (h.x - x) ** 2 + (h.y - z) ** 2;
        if (d < bd) {
          bd = d;
          best = h;
        }
      }
      return best && bd < 1.2 ? best : null;
    };
    return {
      ground: (x, z) => {
        const h = nearest(x, z);
        return h ? Math.max(TILE_TOP - 0.03, field.y(h, x, z)) : TILE_TOP;
      },
      onLand: (x, z) => {
        const h = nearest(x, z);
        return !!h && insideHex(x - h.x, z - h.y, 0.84);
      },
      siteOf: (kind, at) => siteOf(geo, kind, at),
    };
  }, [geo, field]);
  const tmp = useMemo(() => new Vector3(), []);
  // Tạo sẵn bộ phát âm thanh ở lần chạm đầu (đúng lúc trình duyệt cho phép), không phải ở khung đầu phim.
  useEffect(() => {
    const prime = () => primeCineAudio();
    window.addEventListener("pointerdown", prime, { once: true });
    return () => window.removeEventListener("pointerdown", prime);
  }, []);

  useFrame((state, dt) => {
    if (stage.warmup([geo.center[0], TILE_TOP, geo.center[1]])) {
      state.invalidate();
      return;
    }
    const frame = director.tick(performance.now());
    const cam = state.camera.position;
    let view: [number, number] = [0, 1];
    let site: Site | null = null;
    if (frame) {
      site = env.siteOf(frame.job.kind, frame.job.at);
      const target = (state.controls as unknown as { target?: Vector3 } | null)
        ?.target;
      if (frame.job.camera) {
        // Camera giữ hướng nhìn ngang lúc bắt đầu chuỗi phim (CameraRig đọc cùng giá trị).
        view =
          director.view ??
          director.setView(
            target ? [cam.x - target.x, cam.z - target.z] : [0, 1],
          );
      } else if (site) view = [cam.x - site.x, cam.z - site.z];
    }
    const live = stage.update(
      frame,
      director,
      env,
      CLOCK.value,
      Math.min(dt, 0.1),
      view,
    );

    const el = arrow?.current;
    if (el) {
      if (frame && site && !frame.job.camera) {
        const { width: w, height: h } = state.size;
        tmp.set(site.x, site.y + 0.16, site.z).project(state.camera);
        let x = ((tmp.x + 1) / 2) * w;
        let y = ((1 - tmp.y) / 2) * h;
        const behind = tmp.z > 1;
        if (behind) {
          x = w - x;
          y = h - y;
        }
        const m = ARROW_MARGIN;
        let ang = Math.PI / 2;
        if (!behind && x > m && x < w - m && y > m && y < h - m) {
          // Trong màn hình: mũi tên chúc xuống ngay trên công trường.
          y -= 30 + Math.abs(Math.sin(CLOCK.value * 5)) * 8;
        } else {
          // Ngoài màn hình: nằm ở mép, chỉ về phía công trường.
          const cx = w / 2;
          const cy = h / 2;
          const dx = x - cx;
          const dy = y - cy;
          ang = Math.atan2(dy, dx);
          const k = Math.min(
            Math.abs((w / 2 - m) / (dx || 1e-6)),
            Math.abs((h / 2 - m) / (dy || 1e-6)),
          );
          x = cx + dx * k;
          y = cy + dy * k;
        }
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${ang.toFixed(3)}rad)`;
        el.style.setProperty("--ct-cine-c", colorOf(frame.job.player));
        el.style.opacity = "1";
      } else if (el.style.opacity !== "0") el.style.opacity = "0";
    }
    // Còn phim trong hàng thì vẽ tiếp dù cảnh không có gì động (vd. không tìm được công trường):
    // hàng đợi chỉ chạy theo khung, dừng vẽ là quân đang chờ phim bị ẩn mãi.
    if (live || director.pending > 0) state.invalidate();
  }, -1);

  return <primitive object={stage.root} />;
}
