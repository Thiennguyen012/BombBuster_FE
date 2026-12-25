"use client";

import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import type {
  Cards,
  CatanView,
  Resource,
} from "../../../../../lib/games/catan/types";
import {
  type BoardGeometry,
  TILE_TOP,
  verticesOfHex,
} from "../../../../../lib/games/catan/3d/toWorld";
import { TERRAIN_RESOURCE } from "../../../../../lib/games/catan/text";
import { resourceCardImage } from "../../../../../lib/games/catan/assets";

export type Flight = {
  hex: string;
  player: string;
  resource: Resource;
};

/**
 * Lá tài nguyên bay từ ô trùng số về người nhận. Tính từ hình học bàn (công trình quanh ô ra số,
 * làng 1 lá, thành phố 2 lá) rồi cắt theo đúng số lá server đã chia trong mục PRODUCE, nên không
 * bao giờ bay nhiều hơn số người đó thật sự nhận (vd. ngân hàng hết loại đó).
 */
export function planFlights(
  view: Pick<CatanView, "board" | "buildings">,
  number: number,
  gains: Record<string, Cards>,
): Flight[] {
  const left: Record<string, Cards> = Object.fromEntries(
    Object.entries(gains).map(([p, c]) => [p, { ...c }]),
  );
  const out: Flight[] = [];
  for (const hex of view.board.hexes) {
    if (hex.number !== number || hex.id === view.board.robberHex) continue;
    const resource = TERRAIN_RESOURCE[hex.terrain];
    if (!resource) continue;
    for (const v of verticesOfHex(view.board.vertices, hex)) {
      const b = view.buildings[v.id];
      if (!b) continue;
      const n = b.type === "CITY" ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const have = left[b.owner]?.[resource] ?? 0;
        if (have <= 0) break;
        left[b.owner][resource] = have - 1;
        out.push({ hex: hex.id, player: b.owner, resource });
      }
    }
  }
  return out;
}

/**
 * Sau khi xúc xắc dừng: lá tài nguyên nhỏ (ảnh lá bài của bản 2D) bay theo đường cong từ ô về thẻ
 * người nhận trên HUD. Hoạt ảnh bằng Web Animations, tự gỡ khi xong.
 */
export default function ResourceFlights({
  view,
  geo,
  litNumber,
  produce,
  reduced,
}: {
  view: CatanView;
  geo: BoardGeometry;
  litNumber: number | null;
  produce: Record<string, Cards> | null;
  reduced: boolean;
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });

  useEffect(() => {
    if (!produce || litNumber === null || reduced) return;
    const flights = planFlights(viewRef.current, litNumber, produce);
    if (flights.length === 0) return;
    const rect = gl.domElement.getBoundingClientRect();
    const layer = document.createElement("div");
    layer.className = "ct3d-flights";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);
    const v = new Vector3();
    const animations: Animation[] = [];
    flights.forEach((f, i) => {
      const hex = geo.hex.get(f.hex);
      const target = document.querySelector(
        `[data-testid="ct-player-${f.player}"]`,
      );
      if (!hex || !target) return;
      v.set(hex.x, TILE_TOP + 0.5, hex.y).project(camera);
      const sx = rect.left + ((v.x + 1) / 2) * rect.width;
      const sy = rect.top + ((1 - v.y) / 2) * rect.height;
      const t = target.getBoundingClientRect();
      const ex = t.left + t.width * 0.5;
      const ey = t.top + t.height * 0.5;
      const img = document.createElement("img");
      img.src = resourceCardImage(f.resource);
      img.alt = "";
      img.className = "ct3d-flight-card";
      layer.appendChild(img);
      // Đường cong: điểm giữa nhô lên trên.
      const mx = (sx + ex) / 2;
      const my = Math.min(sy, ey) - 80 - (i % 3) * 18;
      const at = (x: number, y: number, s: number, r: number) =>
        `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s}) rotate(${r}deg)`;
      const anim = img.animate(
        [
          { transform: at(sx, sy, 0.3, -8), opacity: 0 },
          { transform: at(sx, sy - 24, 1, -4), opacity: 1, offset: 0.15 },
          { transform: at(mx, my, 1.05, 6), opacity: 1, offset: 0.55 },
          { transform: at(ex, ey, 0.45, 0), opacity: 0.2 },
        ],
        {
          duration: 1150,
          delay: i * 110,
          easing: "cubic-bezier(.45,.05,.4,1)",
          fill: "both",
        },
      );
      animations.push(anim);
    });
    let left = animations.length;
    const finish = () => {
      left--;
      if (left <= 0) layer.remove();
    };
    if (left === 0) layer.remove();
    animations.forEach((a) => {
      a.onfinish = finish;
      a.oncancel = finish;
    });
    return () => {
      animations.forEach((a) => a.cancel());
      layer.remove();
    };
  }, [produce, litNumber, reduced, camera, gl, geo]);

  return null;
}
