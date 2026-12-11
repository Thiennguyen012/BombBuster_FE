"use client";

import React, { useEffect, useState } from "react";

/**
 * Mũi tên nét đứt (kiểu Bomb Busters) từ người đánh tới người bị nhắm: lúc đang chọn đối thủ
 * cho Favor / combo, và khi lá có mục tiêu đang chờ Đồng ý / Nope. Toạ độ tính theo khung bàn
 * chơi (`table`), điểm neo là viên tên có `data-ek-anchor="<id người chơi>"`.
 */
export function TargetArrows({
  table,
  from,
  to,
  tentative = false,
}: {
  table: React.RefObject<HTMLElement | null>;
  from: string | null;
  to: string[];
  /** Đang chọn (chưa đánh): nét mờ hơn, chạy chậm. */
  tentative?: boolean;
}) {
  const [paths, setPaths] = useState<string[]>([]);
  const key = to.join(",");
  useEffect(() => {
    const root = table.current;
    // Component chỉ được gắn khi có mục tiêu (bên gọi tự bỏ đi khi hết), nên không cần xoá.
    if (!root || !from || !key) return;
    const anchor = (id: string) =>
      root.querySelector<HTMLElement>(`[data-ek-anchor="${CSS.escape(id)}"]`);
    const measure = () => {
      const box = root.getBoundingClientRect();
      const start = anchor(from)?.getBoundingClientRect();
      if (!start) return setPaths([]);
      // Khoảng từ tâm tới mép khung chữ nhật theo hướng (ux, uy): mũi tên đi từ mép viên tên.
      const edge = (rect: DOMRect, ux: number, uy: number) =>
        Math.min(
          ux ? rect.width / 2 / Math.abs(ux) : Infinity,
          uy ? rect.height / 2 / Math.abs(uy) : Infinity,
        );
      const ax = start.left + start.width / 2 - box.left;
      const ay = start.top + start.height / 2 - box.top;
      setPaths(
        key.split(",").flatMap((id) => {
          const end = anchor(id)?.getBoundingClientRect();
          if (!end) return [];
          const bx = end.left + end.width / 2 - box.left;
          const by = end.top + end.height / 2 - box.top;
          const length = Math.hypot(bx - ax, by - ay) || 1;
          const ux = (bx - ax) / length;
          const uy = (by - ay) / length;
          const s1 = edge(start, ux, uy) + 4;
          const s2 = edge(end, ux, uy) + 6;
          if (s1 + s2 >= length) return [];
          const x1 = ax + ux * s1;
          const y1 = ay + uy * s1;
          const x2 = bx - ux * s2;
          const y2 = by - uy * s2;
          // Cong vồng lên phía trên (pháp tuyến hướng lên), giống đường cắt dây của Bomb Busters.
          let nx = -uy;
          let ny = ux;
          if (ny > 0) {
            nx = -nx;
            ny = -ny;
          }
          const bend = Math.min(90, length * 0.25);
          const cx = (x1 + x2) / 2 + nx * bend;
          const cy = (y1 + y2) / 2 + ny * bend;
          return [`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`];
        }),
      );
    };
    // Đo ở khung hình kế tiếp: các viên tên vừa gắn xong, bố cục đã ổn định.
    const frame = requestAnimationFrame(measure);
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(root);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [table, from, key]);
  if (!paths.length) return null;
  return (
    <svg
      className={`ek-target-arrows ${tentative ? "is-tentative" : ""}`}
      aria-hidden="true"
      data-testid="ek-target-arrows"
    >
      <defs>
        <marker
          id="ek-target-head"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path
            d="M 0 0 L 10 5 L 0 10"
            fill="none"
            stroke="#fb923c"
            strokeWidth="2"
          />
        </marker>
      </defs>
      {paths.map((path) => (
        <path key={path} d={path} markerEnd="url(#ek-target-head)" />
      ))}
    </svg>
  );
}
