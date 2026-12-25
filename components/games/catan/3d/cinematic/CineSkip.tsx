"use client";

import React, { useSyncExternalStore } from "react";
import type { CineDirector } from "../../../../../lib/games/catan/3d/cinematic";
import type { FocusRect } from "../interaction/CameraRig";

/**
 * Nút "Bỏ qua ⏭" của phim xây dựng (chỉ hiện khi đang chiếu), góc phải dưới vùng đảo, giống nút
 * của phim dời Kẻ cướp.
 */
export default function CineSkip({
  cine,
  focus,
}: {
  cine: CineDirector;
  focus: FocusRect | null;
}) {
  useSyncExternalStore(cine.subscribe, cine.getVersion, cine.getVersion);
  if (!cine.active) return null;
  return (
    <button
      type="button"
      className="ct3d-film-skip"
      onClick={() => cine.skip()}
      data-testid="ct-cine-skip"
      title="Bỏ qua phim, hiện ngay công trình"
      style={
        focus
          ? { left: focus.x + focus.w - 14, top: focus.y + focus.h - 14 }
          : undefined
      }
    >
      Bỏ qua ⏭
    </button>
  );
}
