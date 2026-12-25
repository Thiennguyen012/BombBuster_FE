"use client";

import React, { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type {
  Camera,
  Line,
  Mesh,
  Object3D,
  Points,
  Sprite,
  WebGLRenderer,
} from "three";
import {
  QUALITY_LABEL,
  type Quality,
  type QualityTier,
} from "../../../../../lib/games/catan/3d/settings";
import { PERF_KEEP } from "../common";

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
  /** Thử: ngừng vẽ lại bản đồ bóng (giữ bóng đang có, không biên dịch lại shader). */
  freeze: boolean;
  /** Thử: ẩn mọi vật trừ mặt biển (gần như cùng số điểm ảnh, gần như không còn lệnh vẽ). */
  isolate: boolean;
};

export const NO_OVERRIDE: PerfOverride = {
  level: null,
  shadows: true,
  post: null,
  dpr: null,
  ambient: null,
  freeze: false,
  isolate: false,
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
export function PerfProbe({
  acc,
  override,
}: {
  acc: PerfAcc;
  override: PerfOverride;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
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
  // Thử "Không vẽ bóng": chạy sau SkyLights (ưu tiên -1, nơi hẹn vẽ lại bóng) và huỷ lượt đó.
  const freeze = override.freeze;
  useFrame(() => {
    if (freeze) gl.shadowMap.needsUpdate = false;
  }, -0.5);
  // Thử "Chỉ còn biển": ẩn mọi vật vẽ được trừ vật đánh dấu PERF_KEEP, xong thì hiện lại đúng các vật đã ẩn.
  const isolate = override.isolate;
  useEffect(() => {
    if (!isolate) return;
    const hidden: Object3D[] = [];
    scene.traverse((o) => {
      const drawable =
        (o as Mesh).isMesh ||
        (o as Points).isPoints ||
        (o as Line).isLine ||
        (o as Sprite).isSprite;
      if (!drawable || !o.visible || o.userData[PERF_KEEP]) return;
      o.visible = false;
      hidden.push(o);
    });
    invalidate();
    return () => {
      for (const o of hidden) o.visible = true;
      invalidate();
    };
  }, [isolate, scene, invalidate]);
  return null;
}

/** Một bước của phép đo tự động. */
type BenchStep = { label: string; patch: Partial<PerfOverride> };
type BenchResult = { label: string; fps: number; gap: number };
type Bench = {
  steps: BenchStep[];
  i: number;
  /** Số giây đã chờ ổn định ở bước hiện tại. */
  warm: number;
  samples: { fps: number; gap: number }[];
  results: BenchResult[];
  /** Ghi đè của người dùng trước khi đo (trả lại khi xong / huỷ). */
  base: PerfOverride;
  /** Ghi đè dùng chung cho mọi bước: khoá mức và DPR để bộ tự chỉnh không đổi giữa chừng. */
  pinned: PerfOverride;
};

/** Giây chờ tối thiểu / tối đa sau khi đổi cấu hình (đổi kích thước canvas, biên dịch shader…). */
const BENCH_WARM_MIN = 2;
const BENCH_WARM_MAX = 6;
/** Số giây đo mỗi bước. */
const BENCH_SAMPLES = 3;

/** Kết luận ngắn từ kết quả đo tự động. */
export function benchVerdict(results: BenchResult[]): string[] {
  const [base, ...rest] = results;
  if (!base) return [];
  const gain = (label: string) => {
    const r = rest.find((x) => x.label.startsWith(label));
    return r ? r.fps / Math.max(base.fps, 1) - 1 : 0;
  };
  const px = gain("DPR");
  const shadow = gain("Không vẽ bóng");
  const sea = gain("Chỉ còn biển");
  const out: string[] = [];
  if (base.fps >= 55) out.push("Đã mượt ở cấu hình hiện tại.");
  if (px >= 0.2) out.push("Số điểm ảnh tốn nhiều: hạ DPR có ích rõ.");
  if (shadow >= 0.12) out.push("Lượt vẽ bóng tốn đáng kể.");
  if (sea >= 0.3 && px < 0.2)
    out.push("Nghẽn ở số vật thể / lệnh vẽ, không phải điểm ảnh.");
  if (!out.length)
    out.push(
      "Không phần nào trội hẳn: kiểm tra Nguồn điện thấp hoặc máy đang nóng.",
    );
  return out;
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
  const apply = useRef(onOverride);
  useEffect(() => {
    apply.current = onOverride;
  }, [onOverride]);
  const bench = useRef<Bench | null>(null);
  const [benching, setBenching] = useState(false);
  const [report, setReport] = useState<string | null>(null);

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
      const b = bench.current;
      if (b && live) {
        const step = b.steps[b.i];
        // Chờ ổn định: tối thiểu vài giây, lâu hơn nếu vẫn còn khựng dài (biên dịch shader).
        if (
          b.warm < BENCH_WARM_MIN ||
          (a.gapMax > 120 && b.warm < BENCH_WARM_MAX)
        ) {
          b.warm++;
        } else {
          b.samples.push({ fps, gap });
          if (b.samples.length >= BENCH_SAMPLES) {
            const n = b.samples.length;
            b.results.push({
              label: step.label,
              fps: b.samples.reduce((s, x) => s + x.fps, 0) / n,
              gap: b.samples.reduce((s, x) => s + x.gap, 0) / n,
            });
            b.i++;
            b.warm = 0;
            b.samples = [];
            if (b.i < b.steps.length) {
              apply.current({ ...b.pinned, ...b.steps[b.i].patch });
            } else {
              bench.current = null;
              apply.current(b.base);
              setBenching(false);
              setReport(formatBench(b.results));
            }
          }
        }
      }
      const running = bench.current;
      const verdict = running
        ? `Đang đo ${running.i + 1}/${running.steps.length}: ${running.steps[running.i].label}… giữ yên màn hình`
        : !live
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

  const startBench = () => {
    if (bench.current) {
      // Bấm lần nữa: huỷ, trả lại ghi đè cũ.
      const b = bench.current;
      bench.current = null;
      setBenching(false);
      onOverride(b.base);
      return;
    }
    // Khoá mức và DPR đang dùng (bộ tự chỉnh không đổi giữa chừng), bật Nền động để đo FPS liên tục.
    const pinned: PerfOverride = {
      ...override,
      level,
      dpr: acc.dpr,
      ambient: true,
      freeze: false,
      isolate: false,
    };
    // DPR 1 để cuối: đổi kích thước canvas một lần, bước sau không phải đo lúc canvas vừa đổi lại.
    const steps: BenchStep[] = [
      { label: "Hiện tại", patch: {} },
      { label: "Không vẽ bóng", patch: { freeze: true } },
      { label: "Chỉ còn biển", patch: { isolate: true } },
      { label: "DPR 1", patch: { dpr: 1 } },
    ];
    bench.current = {
      steps,
      i: 0,
      warm: 0,
      samples: [],
      results: [],
      base: override,
      pinned,
    };
    setReport(null);
    setBenching(true);
    onOverride(pinned);
  };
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
          {report && <pre className="ct3d-perf-report">{report}</pre>}
          <div className="ct3d-perf-tools">
            <button
              type="button"
              className="is-bench"
              onClick={startBench}
              data-testid="ct-perf-bench"
            >
              {benching ? "Huỷ đo" : "Đo tự động (~25 giây)"}
            </button>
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
            <button
              type="button"
              onClick={() => {
                bench.current = null;
                setBenching(false);
                setReport(null);
                onOverride(NO_OVERRIDE);
              }}
            >
              Đặt lại
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Bảng kết quả đo tự động: FPS, thời gian khung và mức tăng so với cấu hình hiện tại. */
function formatBench(results: BenchResult[]): string {
  const base = results[0]?.fps ?? 0;
  const width = Math.max(...results.map((r) => r.label.length));
  const rows = results.map((r, i) => {
    const pct = Math.round((r.fps / Math.max(base, 1) - 1) * 100);
    const delta = i === 0 ? "" : ` (${pct >= 0 ? "+" : ""}${pct}%)`;
    return `${r.label.padEnd(width)}  ${Math.round(r.fps)} FPS · ${r.gap.toFixed(1)} ms${delta}`;
  });
  return [...rows, ...benchVerdict(results)].join("\n");
}
