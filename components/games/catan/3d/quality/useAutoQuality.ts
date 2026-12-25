"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  nextQuality,
  QUALITY_ORDER,
  type Quality,
} from "../../../../../lib/games/catan/3d/settings";

/**
 * Chế độ Tự động: đo FPS (bỏ qua 1,5 giây khởi động / sau mỗi lần đổi mức, lúc shader và lưới
 * đang dựng lại), sau đó đo 3 giây đầu rồi mỗi 10 giây, hạ hoặc nâng một mức.
 * Mức nào đã từng bị hạ vì chậm thì không tự nâng lại lên nữa: tránh vòng lặp Cao → Trung bình →
 * Cao… mà mỗi lần đổi đều dựng lại toàn bộ cảnh (giật).
 * Chỉ đo khi canvas vẽ liên tục (frameloop "always"), vì ở chế độ "demand" FPS không có nghĩa.
 */
export function useAutoQuality({
  enabled,
  level,
  target,
  cap,
  onChange,
}: {
  enabled: boolean;
  level: Quality;
  target: number;
  cap: Quality;
  onChange: (next: Quality) => void;
}) {
  const sample = useRef({
    start: -1,
    frames: 0,
    first: true,
    level,
    ceiling: QUALITY_ORDER.indexOf(cap),
  });
  useFrame((state) => {
    if (!enabled) return;
    const now = state.clock.elapsedTime;
    const s = sample.current;
    if (s.level !== level) {
      s.level = level;
      s.start = -1;
    }
    if (s.start < 0) {
      s.start = now + WARMUP;
      s.frames = 0;
      return;
    }
    if (now < s.start) return;
    s.frames++;
    const span = now - s.start;
    if (span < (s.first ? 3 : 10)) return;
    const fps = s.frames / span;
    s.first = false;
    s.start = now;
    s.frames = 0;
    const i = QUALITY_ORDER.indexOf(level);
    const next = nextQuality(level, fps, target, QUALITY_ORDER[s.ceiling]);
    const j = QUALITY_ORDER.indexOf(next);
    if (j < i) s.ceiling = Math.min(s.ceiling, j);
    if (next !== level) onChange(next);
  });
}

/** Giây bỏ qua trước khi đo (biên dịch shader, dựng lưới, tải texture). */
const WARMUP = 1.5;
