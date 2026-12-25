import type { CatanLogEntry } from "../types";

/**
 * Phim xây dựng (bàn 3D): dòng thời gian, hàng đợi và tư thế camera. Chỉ là phần hiển thị: action đã
 * gửi lên server ngay khi bấm, state không chờ phim. Đơn vị: ms, toạ độ thế giới (bán kính ô = 1).
 */

export type CineKind = "ROAD" | "SETTLEMENT" | "CITY";
/** Cài đặt "Phim xây dựng": mọi công trình / chỉ của mình / tắt. */
export type CinePref = "all" | "mine" | "off";

export const CINE_PREF_LABEL: Record<CinePref, string> = {
  all: "Luôn bật",
  mine: "Của tôi",
  off: "Tắt",
};

/** Độ dài phim đầy đủ và phim nối tiếp (bỏ đoạn camera bay tới). */
export const CINE_MS = 5000;
export const CINE_SHORT_MS = 2500;
/** Phim nối tiếp bắt đầu từ mốc này của dòng thời gian đầy đủ (tua nhanh phần còn lại). */
export const CINE_SHORT_FROM = 600;
/** Hàng đợi quá số này thì chỉ phim đầu được chiếu, còn lại hiện nhanh (rơi xuống). */
export const CINE_MAX_QUEUE = 3;
/** Tối đa số nhát búa có bụi + tiếng trong một phim. */
export const CINE_MAX_HITS = 30;

/** Các mốc chính của dòng thời gian đầy đủ. */
export const CINE_T = {
  flyEnd: 800,
  walkIn: 600,
  walkDur: 700,
  workerGap: 120,
  scaffold: 1000,
  poleGap: 90,
  poleRise: 320,
  planks: 1380,
  scaffoldEnd: 1800,
  oldSink: 1500,
  oldSinkEnd: 1900,
  build: 1700,
  buildEnd: 3800,
  teardown: 3800,
  teardownEnd: 4400,
  done: 4300,
  popEnd: 4650,
  leave: 4400,
  back: 4400,
} as const;

export type CinePhase = { id: string; label: string; from: number; to: number };

/** 6 đoạn của thanh tiến trình (không chồng nhau, độ dài theo đúng thời lượng). */
export const CINE_PHASES: readonly CinePhase[] = [
  { id: "camera", label: "Camera tới công trường", from: 0, to: 700 },
  { id: "workers", label: "Công nhân tới", from: 700, to: 1000 },
  { id: "scaffold", label: "Dựng giàn giáo", from: 1000, to: 1700 },
  { id: "build", label: "Xây dựng", from: 1700, to: 3800 },
  { id: "teardown", label: "Tháo giàn giáo", from: 3800, to: 4300 },
  { id: "done", label: "Hoàn thành", from: 4300, to: 5000 },
];

const ROAD_LABEL: Record<string, string> = {
  scaffold: "Cắm cọc mốc",
  build: "Lát đường",
  teardown: "Nhổ cọc mốc",
};

export const CINE_TITLE: Record<CineKind, string> = {
  ROAD: "Đang làm đường",
  SETTLEMENT: "Đang xây nhà",
  CITY: "Đang nâng cấp thành phố",
};

export function phaseLabel(phase: CinePhase, kind: CineKind): string {
  return (kind === "ROAD" && ROAD_LABEL[phase.id]) || phase.label;
}

/** Chỉ số đoạn đang chạy ở thời điểm t (ms của dòng thời gian đầy đủ). */
export function phaseIndex(t: number): number {
  for (let i = 0; i < CINE_PHASES.length; i++)
    if (t < CINE_PHASES[i].to) return i;
  return CINE_PHASES.length - 1;
}

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Tiến độ 0..1 của đoạn [a, b]. */
export const seg = (t: number, a: number, b: number) =>
  clamp01((t - a) / (b - a));

export const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

export const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);

/** Vọt quá một chút rồi về (cột giàn giáo cắm xuống). */
export function easeOutBack(x: number, s = 1.70158): number {
  const c3 = s + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
}

/**
 * Phần công trình đã hiện (0..1) theo 3 nhịp: móng 0–15%, nghỉ, tường 15–70%, nghỉ, mái 70–100%.
 */
export function revealAt(t: number): number {
  const bt = seg(t, CINE_T.build, CINE_T.buildEnd);
  if (bt < 0.18) return (bt / 0.18) * 0.15;
  if (bt < 0.25) return 0.15;
  if (bt < 0.65) return 0.15 + ((bt - 0.25) / 0.4) * 0.55;
  if (bt < 0.72) return 0.7;
  return 0.7 + ((bt - 0.72) / 0.28) * 0.3;
}

/** Mốc trên dòng thời gian đầy đủ ứng với `elapsed` ms của phim (phim nối tiếp: tua nhanh). */
export function timelineAt(elapsed: number, short: boolean): number {
  if (!short) return Math.min(CINE_MS, Math.max(0, elapsed));
  return (
    CINE_SHORT_FROM +
    seg(elapsed, 0, CINE_SHORT_MS) * (CINE_MS - CINE_SHORT_FROM)
  );
}

export type CineEvent = {
  seq: number;
  kind: CineKind;
  player: string;
  /** Đỉnh (nhà / thành phố) hoặc cạnh (đường). */
  at: string;
  /** Khoá của quân trên bàn (như trong Pieces): `r:<cạnh>` hoặc `b:<đỉnh>:<loại>`. */
  key: string;
};

export const pieceKey = (kind: CineKind, at: string) =>
  kind === "ROAD" ? `r:${at}` : `b:${at}:${kind}`;

const KINDS = new Set<string>(["ROAD", "SETTLEMENT", "CITY"]);

/** Các công trình mới xây trong nhật ký, sau mốc `afterSeq`, theo thứ tự. */
export function buildEvents(
  log: readonly CatanLogEntry[],
  afterSeq: number,
): CineEvent[] {
  const out: CineEvent[] = [];
  for (const e of log) {
    if (e.seq <= afterSeq || typeof e.player !== "string") continue;
    let kind: CineKind | null = null;
    let at: unknown = null;
    if (e.type === "BUILD" && KINDS.has(String(e.piece))) {
      kind = e.piece as CineKind;
      at = e.at;
    } else if (e.type === "SETUP_SETTLEMENT") {
      kind = "SETTLEMENT";
      at = e.vertex;
    } else if (e.type === "SETUP_ROAD") {
      kind = "ROAD";
      at = e.edge;
    }
    if (!kind || (typeof at !== "string" && typeof at !== "number")) continue;
    const id = String(at);
    out.push({
      seq: e.seq,
      kind,
      player: e.player,
      at: id,
      key: pieceKey(kind, id),
    });
  }
  return out.sort((a, b) => a.seq - b.seq);
}

/** Có chiếu phim cho công trình này không. */
export function wantsFilm(pref: CinePref, reduced: boolean, mine: boolean) {
  if (reduced || pref === "off") return false;
  return pref === "all" || mine;
}

export type CineJob = CineEvent & {
  mine: boolean;
  /** Phim nối tiếp (2,5 giây, không bay camera tới). */
  short: boolean;
  /** Camera bay theo phim; false = phim chạy tại chỗ, có mũi tên chỉ tới. */
  camera: boolean;
  /** Lúc bắt đầu chiếu (ms); null = đang chờ trong hàng. */
  start: number | null;
};

export type CineFrame = {
  job: CineJob;
  /** Mốc trên dòng thời gian đầy đủ (0..5000). */
  t: number;
  /** Số ms thật đã chiếu. */
  elapsed: number;
  dur: number;
  /** Có phim kế tiếp (camera không bay về mà lướt thẳng sang). */
  next: CineJob | null;
};

export type PieceFilm =
  | { state: "wait" }
  | { state: "film"; t: number }
  /** Phim đã xong / bị bỏ qua: hiện ngay ở trạng thái cuối. */
  | { state: "done" }
  /** Hàng đợi quá dài: hiện nhanh bằng hiệu ứng rơi. */
  | { state: "quick" };

/**
 * Điều phối phim: nhận công trình mới từ nhật ký, xếp hàng, chạy từng phim theo đồng hồ (ms).
 * Đối tượng thường (không phải state React): cảnh 3D đọc mỗi khung, HUD đăng ký nghe thay đổi.
 */
export class CineDirector {
  private queue: CineJob[] = [];
  private lastSeq = -1;
  private primed = false;
  private finished = new Map<string, "done" | "quick">();
  private listeners = new Set<() => void>();
  private version = 0;
  /** Khung hiện tại (cập nhật bởi `tick`). */
  current: CineFrame | null = null;
  /** Chỉ dùng ở phòng thử: giữ phim ở một mốc cố định (ms dòng thời gian đầy đủ). */
  scrub: number | null = null;
  /** Người chơi đang thao tác (menu mở, đang chọn chỗ xây): phim của người khác không giành camera. */
  busy = false;
  /** Đang kéo / xoay camera. */
  dragging = false;
  /** Camera tự động tới chỗ người khác (cài đặt). */
  followOthers = true;
  /** Camera không nhận phim (đang ở cảng…). */
  cameraLocked = false;
  /** Số nhát búa đã có bụi + tiếng trong phim hiện tại. */
  hits = 0;
  /** Hướng nhìn ngang (từ điểm nhìn ra camera) của chuỗi phim đang giữ camera; null = chưa có. */
  view: [number, number] | null = null;

  setView(v: [number, number]): [number, number] {
    this.view = v;
    return v;
  }

  clearView() {
    this.view = null;
  }

  /** Bối cảnh giao diện (gọi mỗi lần render): quyết định phim của người khác có giành camera. */
  configure(opts: { busy: boolean; followOthers: boolean }) {
    this.busy = opts.busy;
    this.followOthers = opts.followOthers;
  }

  setDragging(on: boolean) {
    this.dragging = on;
  }

  setCameraLocked(on: boolean) {
    this.cameraLocked = on;
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getVersion = () => this.version;

  private emit() {
    this.version += 1;
    this.listeners.forEach((l) => l());
  }

  /** Nhận nhật ký mới. Lần đầu chỉ ghi mốc (công trình có sẵn lúc mở bàn không chiếu). */
  ingest(
    log: readonly CatanLogEntry[],
    opts: { you: string; pref: CinePref; reduced: boolean },
  ) {
    const maxSeq = log.reduce((m, e) => Math.max(m, e.seq), this.lastSeq);
    if (!this.primed) {
      this.primed = true;
      this.lastSeq = maxSeq;
      return;
    }
    const events = buildEvents(log, this.lastSeq);
    this.lastSeq = maxSeq;
    if (events.length === 0) return;
    let changed = false;
    let overflow = false;
    for (const ev of events) {
      const mine = ev.player === opts.you;
      if (!wantsFilm(opts.pref, opts.reduced, mine)) continue;
      changed = true;
      if (overflow || this.queue.length >= CINE_MAX_QUEUE) {
        overflow = true;
        // Quá nhiều: phim đang chiếu chạy tiếp, mọi thứ còn lại hiện nhanh.
        for (const j of this.queue.slice(1)) this.mark(j.key, "quick");
        this.queue.length = Math.min(1, this.queue.length);
        this.mark(ev.key, "quick");
        continue;
      }
      this.finished.delete(ev.key);
      this.queue.push({
        ...ev,
        mine,
        short: this.queue.length > 0,
        camera: false,
        start: null,
      });
    }
    if (changed) this.emit();
  }

  private mark(key: string, how: "done" | "quick") {
    this.finished.set(key, how);
    // Chỉ cần nhớ đủ lâu để quân trên bàn kịp đọc.
    if (this.finished.size > 64) {
      const first = this.finished.keys().next().value;
      if (first !== undefined) this.finished.delete(first);
    }
  }

  /** Chạy đồng hồ tới `now` (ms). Trả về khung hiện tại (null = không có phim). */
  tick(now: number): CineFrame | null {
    let job = this.queue[0];
    if (!job) {
      this.current = null;
      return null;
    }
    if (job.start === null) {
      this.begin(job, now);
      this.emit();
    }
    let dur = job.short ? CINE_SHORT_MS : CINE_MS;
    let elapsed = now - (job.start ?? now);
    if (this.scrub === null && elapsed >= dur) {
      this.mark(job.key, "done");
      this.queue.shift();
      job = this.queue[0];
      if (!job) {
        this.current = null;
        this.emit();
        return null;
      }
      this.begin(job, now);
      dur = job.short ? CINE_SHORT_MS : CINE_MS;
      elapsed = 0;
      this.emit();
    }
    const t = this.scrub !== null ? this.scrub : timelineAt(elapsed, job.short);
    if (this.scrub !== null)
      elapsed = job.short
        ? ((t - CINE_SHORT_FROM) / (CINE_MS - CINE_SHORT_FROM)) * dur
        : t;
    this.current = { job, t, elapsed, dur, next: this.queue[1] ?? null };
    return this.current;
  }

  private begin(job: CineJob, now: number) {
    job.start = now;
    this.hits = 0;
    const free = !this.cameraLocked && !this.dragging;
    job.camera = job.mine ? free : free && !this.busy && this.followOthers;
  }

  /**
   * Chỉ dùng ở phòng thử: giữ phim ở mốc `t` (ms dòng thời gian đầy đủ), null = chạy tiếp từ đúng
   * mốc đang giữ (dời lúc bắt đầu để không nhảy cóc).
   */
  setScrub(t: number | null, now: number) {
    const job = this.queue[0];
    if (t === null && this.scrub !== null && job && job.start !== null) {
      const dur = job.short ? CINE_SHORT_MS : CINE_MS;
      const elapsed = job.short
        ? ((this.scrub - CINE_SHORT_FROM) / (CINE_MS - CINE_SHORT_FROM)) * dur
        : this.scrub;
      job.start = now - elapsed;
    }
    this.scrub = t;
  }

  /** Bỏ qua mọi phim: công trình hiện ngay ở trạng thái cuối, camera về chỗ cũ tức thì. */
  skip() {
    if (this.queue.length === 0) return;
    for (const j of this.queue) this.mark(j.key, "done");
    this.queue = [];
    this.current = null;
    this.scrub = null;
    this.emit();
  }

  /** Trạng thái phim của một quân trên bàn; null = không liên quan (hiệu ứng rơi thường). */
  status(key: string): PieceFilm | null {
    const head = this.queue[0];
    if (head?.key === key && head.start !== null && this.current)
      return { state: "film", t: this.current.t };
    if (this.queue.some((j) => j.key === key)) return { state: "wait" };
    const how = this.finished.get(key);
    return how ? { state: how } : null;
  }

  /** Công trình có số thứ tự `seq` sẽ được chiếu phim (camera tự lướt tới thì bỏ). */
  has(seq: number) {
    return this.queue.some((j) => j.seq === seq);
  }

  get active(): CineJob | null {
    const head = this.queue[0];
    return head && head.start !== null ? head : null;
  }

  get pending() {
    return this.queue.length;
  }
}

/** Khoảng cách ngang camera → công trường theo loại công trình (bán kính ô = 1). */
export const CINE_CAMERA: Record<CineKind, { dist: number; lookY: number }> = {
  ROAD: { dist: 1.2, lookY: 0.05 },
  SETTLEMENT: { dist: 1.3, lookY: 0.1 },
  CITY: { dist: 1.55, lookY: 0.15 },
};
/** Độ cao camera so với khoảng cách ngang (≈ 32°). */
export const CINE_ELEV = 0.62;
/** Đẩy camera vào gần thêm trong đoạn xây. */
export const CINE_PUSH = 0.12;
/** Độ nâng vòng cung ở giữa đường bay tới. */
export const CINE_ARC = 0.35;

/**
 * Tư thế camera ở công trường: giữ hướng nhìn ngang hiện tại (dirX, dirZ: từ điểm nhìn ra camera),
 * `push` 0..1 là mức đẩy vào trong đoạn xây.
 */
export function cinePose(
  site: readonly [number, number, number],
  kind: CineKind,
  dirX: number,
  dirZ: number,
  push: number,
): { pos: [number, number, number]; look: [number, number, number] } {
  let len = Math.hypot(dirX, dirZ);
  // Đang nhìn thẳng từ trên xuống: không có hướng ngang, nhìn từ phía nam.
  if (len < 1e-3) {
    dirX = 0;
    dirZ = 1;
    len = 1;
  }
  const { dist, lookY } = CINE_CAMERA[kind];
  const d = dist * (1 - CINE_PUSH * push);
  const look: [number, number, number] = [site[0], site[1] + lookY, site[2]];
  return {
    pos: [
      look[0] + (dirX / len) * d,
      look[1] + d * CINE_ELEV,
      look[2] + (dirZ / len) * d,
    ],
    look,
  };
}
