"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  nextQuality,
  QUALITY_ORDER,
  type Quality,
} from "../../../../../lib/games/catan/3d/settings";

/**
 * Chế độ Tự động. Mỗi lần đổi mức phải dựng lại cả cảnh (địa hình, cây, ruộng…), khựng 1–2 giây
 * trên máy yếu, nên chỉ chỉnh trong lúc mới vào bàn:
 *  - Hiệu chỉnh: trong CALIBRATE giây đầu, đo 3 giây đầu rồi mỗi 5 giây, hạ hoặc nâng một mức
 *    (bỏ qua WARMUP giây sau mỗi lần đổi, lúc shader và lưới đang dựng lại).
 *  - Sau đó giữ nguyên mức; chỉ hạ khi máy thật sự không kham nổi (dưới nửa FPS mục tiêu suốt
 *    10 giây), không bao giờ tự nâng.
 * Mức nào đã từng bị hạ vì chậm thì không tự nâng lại: tránh vòng lặp Cao → Trung bình → Cao.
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
    /** Thời điểm bắt đầu đo lần đầu (giây theo đồng hồ cảnh), -1 = chưa đo. */
    began: -1,
  });
  // Tắt đo (bàn 3D bị ẩn / dừng vẽ): đo lại từ đầu khi bật, không tính quãng dừng vào FPS.
  useEffect(() => {
    if (!enabled) sample.current.start = -1;
  }, [enabled]);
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
    if (s.began < 0) s.began = s.start;
    s.frames++;
    const span = now - s.start;
    const calibrating = s.start - s.began < CALIBRATE;
    if (span < (s.first ? 3 : calibrating ? 5 : 10)) return;
    const fps = s.frames / span;
    s.first = false;
    s.start = now;
    s.frames = 0;
    const i = QUALITY_ORDER.indexOf(level);
    const next = calibrating
      ? nextQuality(level, fps, target, QUALITY_ORDER[s.ceiling])
      : fps < target * 0.5 && i > 0
        ? QUALITY_ORDER[i - 1]
        : level;
    const j = QUALITY_ORDER.indexOf(next);
    if (j < i) s.ceiling = Math.min(s.ceiling, j);
    if (next !== level) onChange(next);
  });
}

/** Giây bỏ qua trước khi đo (biên dịch shader, dựng lưới, tải texture). */
const WARMUP = 1.5;
/** Giây đầu được tự do hạ / nâng mức; sau đó giữ nguyên trừ khi quá chậm. */
const CALIBRATE = 25;
