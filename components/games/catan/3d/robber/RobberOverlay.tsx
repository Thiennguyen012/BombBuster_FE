"use client";

import React, { useEffect, useRef, useSyncExternalStore } from "react";
import { seg } from "../../../../../lib/games/catan/3d/cinematic";
import {
  ROB_T,
  type RobberDirector,
} from "../../../../../lib/games/catan/3d/robberCinematic";
import type { FocusRect } from "../interaction/CameraRig";

/**
 * Phần DOM của phim dời Kẻ cướp: dải đen điện ảnh trên / dưới (rút ra khi camera bay về), chớp
 * sáng lúc đáp đất, nút "Bỏ qua ⏭" ở góc phải dưới. Không chặn HUD: chỉ nút Bỏ qua nhận chuột.
 */
export default function RobberOverlay({
  robber,
  focus,
}: {
  robber: RobberDirector;
  focus: FocusRect | null;
}) {
  useSyncExternalStore(robber.subscribe, robber.getVersion, robber.getVersion);
  const job = robber.job;
  const on = robber.filming && !!job;
  const bars = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const seq = job?.seq ?? null;

  // Dải đen và chớp sáng theo đúng mốc của phim (đọc mỗi khung, không render lại).
  useEffect(() => {
    if (seq === null) return;
    let id = 0;
    const loop = () => {
      const f = robber.current;
      const t = f?.t ?? 0;
      const cam = !!f?.live && f.job.camera;
      bars.current?.classList.toggle("is-on", cam && t < ROB_T.back);
      if (flash.current) {
        const k = seg(t, ROB_T.impact, ROB_T.impact + 380);
        const show = cam && t >= ROB_T.impact && k < 1;
        flash.current.style.opacity = show
          ? (0.7 * (1 - k) * (1 - k)).toFixed(3)
          : "0";
      }
      if (robber.job) id = requestAnimationFrame(loop);
      else {
        bars.current?.classList.remove("is-on");
        if (flash.current) flash.current.style.opacity = "0";
      }
    };
    loop();
    return () => cancelAnimationFrame(id);
  }, [robber, seq]);

  return (
    <>
      <div className="ct3d-rob-bars" ref={bars} aria-hidden="true" />
      <div className="ct3d-rob-flash" ref={flash} aria-hidden="true" />
      {on && (
        <button
          type="button"
          className="ct3d-film-skip"
          onClick={() => robber.skip()}
          data-testid="ct-robber-skip"
          style={
            focus
              ? { left: focus.x + focus.w - 14, top: focus.y + focus.h - 14 }
              : undefined
          }
        >
          Bỏ qua ⏭
        </button>
      )}
    </>
  );
}
