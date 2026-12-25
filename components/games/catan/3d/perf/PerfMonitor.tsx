"use client";

import React, { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Camera, Object3D, WebGLRenderer } from "three";
import {
  QUALITY_LABEL,
  type Quality,
  type QualityTier,
} from "../../../../../lib/games/catan/3d/settings";

/**
 * Bảng đo hiệu năng bàn 3D (bật trong Cài đặt đồ hoạ hoặc thêm `?perf=1` vào đường dẫn): đo ngay
 * trên máy đang chơi (điện thoại thật), kèm công tắc thử nhanh để biết máy nghẽn ở đâu.
 */

/** Ghi đè thử nhanh từ bảng đo; null = theo cài đặt / tự động. */
export type PerfOverride = {
  level: Quality | null;
  shadows: boolean;
  post: boolean | null;
  dpr: number | null;
  ambient: boolean | null;
};

export const NO_OVERRIDE: PerfOverride = {
  level: null,
  shadows: true,
  post: null,
  dpr: null,
  ambient: null,
};

/** Thông số đồ hoạ sau khi áp ghi đè của bảng đo. */
export function applyOverride(tier: QualityTier, o: PerfOverride): QualityTier {
  if (o.shadows && o.post === null && o.dpr === null) return tier;
  return {
    ...tier,
    shadowMap: o.shadows ? tier.shadowMap : 0,
    post: o.post ?? tier.post,
    dpr: o.dpr ?? tier.dpr,
  };
}

/** Số đo cộng dồn trong giây hiện tại (bảng đọc rồi xoá mỗi giây). */
export type PerfAcc = {
  frames: number;
  gapSum: number;
  gapMax: number;
  /** Khung cách khung trước quá 25 ms (mắt thấy giật). */
  slow: number;
  cpuSum: number;
  cpuMax: number;
  cpuN: number;
  renderSum: number;
  renders: number;
  calls: number;
  tris: number;
  dpr: number;
  width: number;
  height: number;
  frameloop: string;
};

export function createPerfAcc(): PerfAcc {
  return {
    frames: 0,
    gapSum: 0,
    gapMax: 0,
    slow: 0,
    cpuSum: 0,
    cpuMax: 0,
    cpuN: 0,
    renderSum: 0,
    renders: 0,
    calls: 0,
    tris: 0,
    dpr: 1,
    width: 0,
    height: 0,
    frameloop: "",
  };
}

function resetAcc(a: PerfAcc) {
  a.frames = 0;
  a.gapSum = 0;
  a.gapMax = 0;
  a.slow = 0;
  a.cpuSum = 0;
  a.cpuMax = 0;
  a.cpuN = 0;
  a.renderSum = 0;
  a.renders = 0;
  a.calls = 0;
  a.tris = 0;
}

/** Khoảng cách giữa hai khung coi là khung chậm (ms). */
const SLOW_MS = 25;
/** Khoảng nghỉ dài hơn mức này (ứng dụng ẩn, chế độ vẽ theo yêu cầu) không tính là một khung. */
const IDLE_MS = 500;

/**
 * Đo trong canvas: khoảng cách giữa các khung, thời gian CPU của khung 3D (từ useFrame đầu tiên tới
 * khi vẽ xong, gồm JavaScript và gửi lệnh WebGL; GPU chạy song song nên không tính), số lệnh vẽ.
 */
export function PerfProbe({ acc }: { acc: PerfAcc }) {
  const gl = useThree((s) => s.gl);
  const start = useRef(0);
  const drawn = useRef(0);
  useEffect(() => {
    const original = gl.render;
    gl.render = function (
      this: WebGLRenderer,
      scene: Object3D,
      camera: Camera,
    ) {
      const t0 = performance.now();
      original.call(this, scene, camera);
      const t1 = performance.now();
      acc.renderSum += t1 - t0;
      acc.renders += 1;
      acc.calls += this.info.render.calls;
      acc.tris += this.info.render.triangles;
      drawn.current = t1;
    };
    return () => {
      gl.render = original;
    };
  }, [gl, acc]);
  useFrame((state) => {
    const now = performance.now();
    const prev = start.current;
    if (prev) {
      // Khung trước: CPU = từ đầu khung tới lúc vẽ xong.
      if (drawn.current >= prev) {
        const cpu = drawn.current - prev;
        acc.cpuSum += cpu;
        acc.cpuN += 1;
        acc.cpuMax = Math.max(acc.cpuMax, cpu);
      }
      const gap = now - prev;
      if (gap < IDLE_MS) {
        acc.frames += 1;
        acc.gapSum += gap;
        acc.gapMax = Math.max(acc.gapMax, gap);
        if (gap > SLOW_MS) acc.slow += 1;
      }
    }
    start.current = now;
    acc.dpr = state.gl.getPixelRatio();
    acc.width = state.gl.domElement.width;
    acc.height = state.gl.domElement.height;
    acc.frameloop = state.frameloop;
  }, -1000);
  return null;
}

const LEVELS: (Quality | null)[] = [null, "low", "medium", "high"];
const DPRS: (number | null)[] = [null, 1, 1.25, 1.5, 2, -1];
const TRI: (boolean | null)[] = [null, true, false];
const next = <T,>(list: T[], v: T) => list[(list.indexOf(v) + 1) % list.length];
const triLabel = (v: boolean | null) => (v === null ? "Tự" : v ? "Bật" : "Tắt");

/** Bảng đo (ngoài canvas): cập nhật chữ mỗi giây bằng DOM trực tiếp, không làm React render lại. */
export function PerfOverlay({
  acc,
  override,
  onOverride,
  level,
  tier,
}: {
  acc: PerfAcc;
  override: PerfOverride;
  onOverride: (o: PerfOverride) => void;
  level: Quality;
  tier: QualityTier;
}) {
  const text = useRef<HTMLPreElement>(null);
  const fpsRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(true);
  const info = useRef({ level, tier });
  useEffect(() => {
    info.current = { level, tier };
  }, [level, tier]);

  useEffect(() => {
    let t0 = performance.now();
    resetAcc(acc);
    const id = setInterval(() => {
      const now = performance.now();
      const span = (now - t0) / 1000;
      t0 = now;
      const a = acc;
      const fps = a.frames / span;
      const gap = a.frames ? a.gapSum / a.frames : 0;
      const cpu = a.cpuN ? a.cpuSum / a.cpuN : 0;
      const render = a.renders ? a.renderSum / a.renders : 0;
      const calls = a.renders ? Math.round(a.calls / a.renders) : 0;
      const tris = a.renders ? Math.round(a.tris / a.renders / 1000) : 0;
      const live = a.frameloop === "always";
      const { level: lv, tier: t } = info.current;
      const verdict = !live
        ? "Đang vẽ theo yêu cầu: bật Nền động để đo FPS liên tục"
        : fps >= 55
          ? "Mượt"
          : cpu > gap * 0.7
            ? "Nghẽn CPU (JavaScript + lệnh vẽ)"
            : "Nghẽn GPU / hiển thị (CPU còn rảnh)";
      const f1 = (x: number) => x.toFixed(1);
      if (fpsRef.current)
        fpsRef.current.textContent = live ? `${Math.round(fps)} FPS` : "—";
      if (text.current)
        text.current.textContent = [
          `Khung TB ${f1(gap)} ms · chậm nhất ${Math.round(a.gapMax)} ms · giật ${a.slow}/giây`,
          `CPU 3D TB ${f1(cpu)} ms · tối đa ${f1(a.cpuMax)} ms (vẽ ${f1(render)} ms)`,
          `Lệnh vẽ ${calls} · ${tris}k tam giác`,
          `DPR ${a.dpr.toFixed(2)} · ${a.width}×${a.height} · ${QUALITY_LABEL[lv]} · bóng ${t.shadowMap || "tắt"} · hậu kỳ ${t.post ? "bật" : "tắt"}`,
          verdict,
        ].join("\n");
      resetAcc(a);
    }, 1000);
    return () => clearInterval(id);
  }, [acc]);

  const set = (patch: Partial<PerfOverride>) =>
    onOverride({ ...override, ...patch });
  const dprLabel =
    override.dpr === null ? "Tự" : override.dpr < 0 ? "Gốc" : override.dpr;

  return (
    <div className="ct3d-perf" data-testid="ct-perf">
      <button
        type="button"
        className="ct3d-perf-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span ref={fpsRef}>…</span>
        <small>{open ? "Thu gọn" : "Đo hiệu năng"}</small>
      </button>
      {open && (
        <>
          <pre ref={text} />
          <div className="ct3d-perf-tools">
            <button
              type="button"
              onClick={() => set({ level: next(LEVELS, override.level) })}
            >
              Mức:{" "}
              {override.level === null ? "Tự" : QUALITY_LABEL[override.level]}
            </button>
            <button
              type="button"
              onClick={() => set({ shadows: !override.shadows })}
            >
              Bóng: {override.shadows ? "Theo mức" : "Tắt"}
            </button>
            <button
              type="button"
              onClick={() => set({ post: next(TRI, override.post) })}
            >
              Hậu kỳ: {triLabel(override.post)}
            </button>
            <button
              type="button"
              onClick={() => set({ dpr: next(DPRS, override.dpr) })}
            >
              DPR: {dprLabel}
            </button>
            <button
              type="button"
              onClick={() => set({ ambient: next(TRI, override.ambient) })}
            >
              Nền động: {triLabel(override.ambient)}
            </button>
            <button type="button" onClick={() => onOverride(NO_OVERRIDE)}>
              Đặt lại
            </button>
          </div>
        </>
      )}
    </div>
  );
}
