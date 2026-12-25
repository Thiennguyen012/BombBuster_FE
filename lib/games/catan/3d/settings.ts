import { useCallback, useSyncExternalStore } from "react";
import { CINE_PREF_LABEL, type CinePref } from "./cinematic";
import { ROBBER_PREF_LABEL, type RobberPref } from "./robberCinematic";

/** Cài đặt chế độ xem bàn Catan (2D / 3D) và đồ hoạ 3D, lưu trong localStorage. */

export type Quality = "low" | "medium" | "high";
export type QualityPref = Quality | "auto";

export type View3DSettings = {
  mode: "2d" | "3d";
  quality: QualityPref;
  /** Mòng biển, cá heo, mây trôi, cừu đi, cây lắc… */
  ambient: boolean;
  /** Camera tự lướt tới chỗ người khác vừa xây / dời Kẻ cướp. */
  autoCamera: boolean;
  /** Chế độ rõ ràng (phím C): ẩn cây, núi, thú vật… chỉ giữ mặt đất màu, thẻ số và quân cờ. */
  clarity: boolean;
  /** Phim xây dựng: mọi công trình / chỉ của mình / tắt (dùng hiệu ứng rơi nhanh). */
  cinematic: CinePref;
  /** Phim dời Kẻ cướp: luôn bật / chỉ khi mình bị ảnh hưởng / tắt (nhảy ngắn). */
  robberFilm: RobberPref;
  /** Bảng đo hiệu năng trên bàn 3D (FPS, thời gian khung, lệnh vẽ, công tắc thử nhanh). */
  perf: boolean;
};

export const DEFAULT_SETTINGS: View3DSettings = {
  mode: "2d",
  quality: "auto",
  ambient: true,
  autoCamera: true,
  clarity: false,
  cinematic: "mine",
  robberFilm: "all",
  perf: false,
};

export type QualityTier = {
  /** Kích thước shadow map; 0 = tắt bóng thật, dùng bóng tròn giả. */
  shadowMap: 0 | 1024 | 2048;
  water: "simple" | "gerstner" | "reflect";
  post: boolean;
  /** Tỉ lệ số vật thể trang trí trên ô. */
  density: number;
  dpr: number;
  oceanSegments: number;
  /** Số lần chia cạnh lưới địa hình mỗi ô (6·n² tam giác / ô). */
  terrainSeg: number;
  /** Số lớp của thảm lúa (shell texturing) ở ô ruộng. */
  wheatShells: number;
};

export const QUALITY_TIERS: Record<Quality, QualityTier> = {
  low: {
    shadowMap: 0,
    water: "simple",
    post: false,
    density: 0.4,
    dpr: 1,
    oceanSegments: 48,
    terrainSeg: 10,
    wheatShells: 5,
  },
  medium: {
    shadowMap: 1024,
    water: "gerstner",
    // Bật hậu kỳ (ambient occlusion + chỉnh màu) từ mức Trung bình.
    post: true,
    density: 0.7,
    dpr: 1.5,
    oceanSegments: 150,
    terrainSeg: 14,
    wheatShells: 8,
  },
  high: {
    shadowMap: 2048,
    // Phản chiếu thật (Reflector) vẽ lại toàn bộ cảnh thêm một lần mỗi khung: quá nặng cho
    // lợi ích nhỏ, mức Cao dùng sóng Gerstner + bóng loáng giả trong shader.
    water: "gerstner",
    post: true,
    density: 1,
    // DPR 2 với hậu kỳ tốn gấp ~1,8 lần điểm ảnh so với 1,5 mà khó thấy khác biệt.
    dpr: 1.5,
    oceanSegments: 220,
    terrainSeg: 18,
    wheatShells: 12,
  },
};

/**
 * Máy cảm ứng (điện thoại, máy tính bảng): bỏ hậu kỳ ở mọi mức. Bloom + SMAA + chỉnh màu là cả
 * chục lượt vẽ toàn màn hình qua bộ đệm số thực, rất tốn băng thông với GPU điện thoại. Chỉnh màu
 * chuyển vào bước tone mapping của từng vật liệu (không thêm lượt vẽ), khử răng cưa bằng MSAA của
 * phần cứng (GPU điện thoại xử lý ngay trong bộ nhớ ô, gần như miễn phí).
 */
export const TOUCH_TIERS: Record<Quality, QualityTier> = {
  low: QUALITY_TIERS.low,
  medium: { ...QUALITY_TIERS.medium, post: false },
  high: { ...QUALITY_TIERS.high, post: false },
};

/** Thông số đồ hoạ của một mức trên loại máy này. */
export function tierFor(level: Quality, touch: boolean): QualityTier {
  return (touch ? TOUCH_TIERS : QUALITY_TIERS)[level];
}

export const QUALITY_ORDER: Quality[] = ["low", "medium", "high"];

export const QUALITY_LABEL: Record<QualityPref, string> = {
  low: "Thấp",
  medium: "Trung bình",
  high: "Cao",
  auto: "Tự động",
};

/**
 * Bước tiếp theo của chế độ Tự động sau một lần đo FPS: thấp hơn 75% mục tiêu thì hạ một mức
 * (45 FPS trên màn 60 Hz vẫn mượt, không đáng dựng lại cả cảnh),
 * dư sức (≥ 97% mục tiêu ở mức hiện tại) thì thử nâng một mức, không vượt `cap`.
 */
export function nextQuality(
  current: Quality,
  fps: number,
  target: number,
  cap: Quality = "high",
): Quality {
  const i = QUALITY_ORDER.indexOf(current);
  const max = QUALITY_ORDER.indexOf(cap);
  if (fps < target * 0.75 && i > 0) return QUALITY_ORDER[i - 1];
  if (fps >= target * 0.97 && i < max) return QUALITY_ORDER[i + 1];
  return current;
}

/**
 * Các nấc độ phân giải vẽ (DPR) bộ tự chỉnh trên điện thoại được dùng, từ cao xuống. Không tự xuống
 * dưới 1,15: ở DPR 1 màn điện thoại (2–3 điểm ảnh thật cho mỗi điểm vẽ) mờ và răng cưa rõ.
 */
export const DPR_STEPS = [1.5, 1.3, 1.15];
/** FPS muốn đạt khi chọn nấc DPR (màn 60 Hz, chừa chút dư). */
export const DPR_AIM_FPS = 58;

/**
 * Nấc DPR kế tiếp khi chỉ đạt `fps` ở `dpr`. Thời gian GPU gần tỉ lệ với số điểm ảnh (DPR²) nên
 * ước nấc cần tới bằng căn bậc hai, luôn thấp hơn ít nhất một nấc; hết nấc thì `null`.
 */
export function nextDpr(dpr: number, fps: number): number | null {
  const lower = DPR_STEPS.filter((d) => d < dpr - 0.01);
  if (!lower.length) return null;
  const want = dpr * Math.sqrt(Math.max(fps, 1) / DPR_AIM_FPS);
  return lower.find((d) => d <= want + 0.01) ?? lower[lower.length - 1];
}

const KEY = "ct-view3d";

function parse(raw: string | null): View3DSettings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const data = JSON.parse(raw) as Partial<View3DSettings>;
    return {
      mode: data.mode === "3d" ? "3d" : "2d",
      quality:
        data.quality && data.quality in QUALITY_LABEL
          ? data.quality
          : DEFAULT_SETTINGS.quality,
      ambient: data.ambient ?? DEFAULT_SETTINGS.ambient,
      autoCamera: data.autoCamera ?? DEFAULT_SETTINGS.autoCamera,
      clarity: data.clarity ?? DEFAULT_SETTINGS.clarity,
      cinematic:
        data.cinematic && data.cinematic in CINE_PREF_LABEL
          ? data.cinematic
          : DEFAULT_SETTINGS.cinematic,
      robberFilm:
        data.robberFilm && data.robberFilm in ROBBER_PREF_LABEL
          ? data.robberFilm
          : DEFAULT_SETTINGS.robberFilm,
      perf: data.perf === true,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let current: View3DSettings | null = null;
const listeners = new Set<() => void>();

function read(): View3DSettings {
  if (current) return current;
  try {
    current = parse(window.localStorage.getItem(KEY));
  } catch {
    current = DEFAULT_SETTINGS;
  }
  return current;
}

export function saveSettings(next: View3DSettings) {
  current = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // localStorage bị chặn: chỉ giữ trong phiên.
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useView3DSettings(): [
  View3DSettings,
  (patch: Partial<View3DSettings>) => void,
] {
  const settings = useSyncExternalStore(
    subscribe,
    read,
    () => DEFAULT_SETTINGS,
  );
  const update = useCallback(
    (patch: Partial<View3DSettings>) => saveSettings({ ...read(), ...patch }),
    [],
  );
  return [settings, update];
}

/** Chỉ dùng trong test: xoá bộ nhớ đệm để đọc lại localStorage. */
export function resetSettingsCache() {
  current = null;
}

let webgl2: boolean | null = null;

/** Máy có WebGL2 không (kiểm tra một lần). */
export function hasWebGL2(): boolean {
  if (webgl2 !== null) return webgl2;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    webgl2 = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webgl2 = false;
  }
  return webgl2;
}

const noop = () => () => {};

/** Chỉ kiểm tra khi cần (enabled): jsdom và máy cũ không phải tạo context thử. */
export function useWebGL2(enabled: boolean): boolean {
  return useSyncExternalStore(
    noop,
    () => enabled && hasWebGL2(),
    () => false,
  );
}

/** Người dùng bật "giảm chuyển động" của hệ điều hành. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (l) => {
      const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
      mq?.addEventListener?.("change", l);
      return () => mq?.removeEventListener?.("change", l);
    },
    () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/** Màn hình cảm ứng (điện thoại / máy tính bảng). */
export function isCoarsePointer(): boolean {
  try {
    return !!window.matchMedia?.("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}
