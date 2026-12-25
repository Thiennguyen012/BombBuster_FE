"use client";

import React, { useEffect, useRef, useSyncExternalStore } from "react";
import {
  CINE_PHASES,
  CINE_TITLE,
  type CineDirector,
  phaseIndex,
  phaseLabel,
  seg,
} from "../../../../../lib/games/catan/3d/cinematic";

/**
 * Thanh tiến trình của phim xây dựng (chỉ hiện khi đang chiếu): tên công trình, tên giai đoạn,
 * 6 đoạn dài theo đúng thời lượng, nút "Bỏ qua". Không chặn HUD: chỉ chiếm một dải nhỏ phía dưới.
 */
export default function CineBar({
  cine,
  nameOf,
  colorOf,
  style,
}: {
  cine: CineDirector;
  nameOf: (id: string) => string;
  colorOf: (id: string) => string;
  style?: React.CSSProperties;
}) {
  useSyncExternalStore(cine.subscribe, cine.getVersion, cine.getVersion);
  const job = cine.active;
  const fills = useRef<(HTMLElement | null)[]>([]);
  const label = useRef<HTMLSpanElement>(null);

  // Tiến độ chạy mỗi khung qua ref (không render lại React 60 lần/giây).
  useEffect(() => {
    if (!job) return;
    let id = 0;
    const loop = () => {
      const f = cine.current;
      if (f) {
        fills.current.forEach((el, i) => {
          const p = CINE_PHASES[i];
          if (el) el.style.transform = `scaleX(${seg(f.t, p.from, p.to)})`;
        });
        const text = phaseLabel(CINE_PHASES[phaseIndex(f.t)], f.job.kind);
        if (label.current && label.current.textContent !== text)
          label.current.textContent = text;
      }
      id = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(id);
  }, [job, cine]);

  if (!job) return null;
  const waiting = cine.pending - 1;
  return (
    <div
      className="ct3d-cine"
      role="status"
      aria-live="polite"
      data-testid="ct-cine-bar"
      style={style}
    >
      <div className="ct3d-cine-head">
        {!job.mine && (
          <em style={{ color: colorOf(job.player) }}>{nameOf(job.player)}</em>
        )}
        <b>{CINE_TITLE[job.kind]}</b>
        <span ref={label} className="ct3d-cine-phase" />
        {waiting > 0 && <small>+{waiting} chờ</small>}
        <button
          type="button"
          onClick={() => cine.skip()}
          data-testid="ct-cine-skip"
          title="Bỏ qua phim, hiện ngay công trình"
        >
          Bỏ qua ⏭
        </button>
      </div>
      <div className="ct3d-cine-track" aria-hidden="true">
        {CINE_PHASES.map((p, i) => (
          <span key={p.id} style={{ flexGrow: p.to - p.from }}>
            <i
              ref={(el) => {
                fills.current[i] = el;
              }}
            />
          </span>
        ))}
      </div>
    </div>
  );
}
