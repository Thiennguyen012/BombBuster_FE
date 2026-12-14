"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

export type Box = { x: number; y: number; w: number; h: number };
type Zoom = { scale: number; cx: number; cy: number };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3.5;

/** Giữ khung nhìn nằm trong bản đồ gốc. */
function clamp(z: Zoom, base: Box): Zoom {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z.scale));
  const w = base.w / scale;
  const h = base.h / scale;
  const minX = base.x + w / 2;
  const maxX = base.x + base.w - w / 2;
  const minY = base.y + h / 2;
  const maxY = base.y + base.h - h / 2;
  return {
    scale,
    cx: Math.min(maxX, Math.max(minX, z.cx)),
    cy: Math.min(maxY, Math.max(minY, z.cy)),
  };
}

/**
 * Phóng to/thu nhỏ và kéo bản đồ SVG bằng cách đổi viewBox:
 * lăn chuột (quanh con trỏ), kéo để di chuyển, chụm hai ngón trên màn cảm ứng.
 * Sau khi kéo, cú click kế tiếp bị nuốt để không lỡ tay chọn vị trí.
 */
/** `base` phải là hằng số (khung gốc của bản đồ). */
export function useMapZoom(base: Box) {
  const ref = useRef<SVGSVGElement | null>(null);
  const home: Zoom = {
    scale: 1,
    cx: base.x + base.w / 2,
    cy: base.y + base.h / 2,
  };
  const [zoom, setZoom] = useState<Zoom>(home);

  /** Toạ độ màn hình → toạ độ SVG theo khung nhìn hiện tại. */
  const toSvg = useCallback((clientX: number, clientY: number) => {
    const ctm = ref.current?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }, []);

  const zoomAt = useCallback(
    (factor: number, at?: { x: number; y: number }) => {
      setZoom((z) => {
        const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z.scale * factor));
        const k = z.scale / scale;
        const p = at ?? { x: z.cx, y: z.cy };
        return clamp(
          { scale, cx: p.x + (z.cx - p.x) * k, cy: p.y + (z.cy - p.y) * k },
          base,
        );
      });
    },
    [base],
  );

  // Lăn chuột: cần listener không passive để chặn cuộn trang.
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      zoomAt(Math.exp(-e.deltaY * 0.0015), p ?? undefined);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [zoomAt, toSvg]);

  // Kéo + chụm.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{
    moved: number;
    pinch: number | null;
  }>({ moved: 0, pinch: null });
  const swallowClick = useRef(false);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) drag.current = { moved: 0, pinch: null };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, next);
    drag.current.moved += Math.hypot(next.x - prev.x, next.y - prev.y);

    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const last = drag.current.pinch;
      drag.current.pinch = dist;
      if (last && dist > 0) {
        const mid = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
        zoomAt(dist / last, mid ?? undefined);
      }
      return;
    }
    if (zoom.scale <= 1 || drag.current.moved < 4) return;
    const p0 = toSvg(prev.x, prev.y);
    const p1 = toSvg(next.x, next.y);
    if (!p0 || !p1) return;
    setZoom((z) =>
      clamp({ ...z, cx: z.cx - (p1.x - p0.x), cy: z.cy - (p1.y - p0.y) }, base),
    );
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (drag.current.moved >= 6) swallowClick.current = true;
    if (pointers.current.size === 0) drag.current = { moved: 0, pinch: null };
  };

  const onClickCapture = (e: React.MouseEvent<SVGSVGElement>) => {
    if (swallowClick.current) {
      swallowClick.current = false;
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const w = base.w / zoom.scale;
  const h = base.h / zoom.scale;
  return {
    ref,
    scale: zoom.scale,
    viewBox: `${zoom.cx - w / 2} ${zoom.cy - h / 2} ${w} ${h}`,
    zoomIn: () => zoomAt(1.3),
    zoomOut: () => zoomAt(1 / 1.3),
    reset: () => setZoom(home),
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
      onPointerLeave: onPointerUp,
      onClickCapture,
    },
  };
}
