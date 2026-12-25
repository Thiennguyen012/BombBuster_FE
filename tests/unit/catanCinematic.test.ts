import { beforeEach, describe, expect, it } from "vitest";
import type { CatanLogEntry } from "../../lib/games/catan/types";
import {
  CINE_CAMERA,
  CINE_ELEV,
  CINE_MS,
  CINE_PHASES,
  CINE_SHORT_MS,
  CineDirector,
  buildEvents,
  cinePose,
  easeOutBack,
  phaseIndex,
  revealAt,
  timelineAt,
  wantsFilm,
} from "../../lib/games/catan/3d/cinematic";
import {
  DEFAULT_SETTINGS,
  resetSettingsCache,
  saveSettings,
  useView3DSettings,
} from "../../lib/games/catan/3d/settings";
import { renderHook } from "@testing-library/react";

const build = (
  seq: number,
  player: string,
  piece: string,
  at: string,
): CatanLogEntry => ({ seq, type: "BUILD", player, piece, at });

const opts = (pref: "all" | "mine" | "off" = "mine", reduced = false) => ({
  you: "p1",
  pref,
  reduced,
});

describe("phim xây dựng: dòng thời gian", () => {
  it("lộ dần theo 3 nhịp: móng 15%, nghỉ, tường tới 70%, nghỉ, mái tới 100%", () => {
    expect(revealAt(0)).toBe(0);
    expect(revealAt(1700)).toBe(0);
    // Nghỉ sau móng (bt 0.18–0.25) và sau tường (bt 0.65–0.72).
    expect(revealAt(1700 + 2100 * 0.2)).toBeCloseTo(0.15);
    expect(revealAt(1700 + 2100 * 0.24)).toBeCloseTo(0.15);
    expect(revealAt(1700 + 2100 * 0.68)).toBeCloseTo(0.7);
    expect(revealAt(3800)).toBeCloseTo(1);
    expect(revealAt(5000)).toBeCloseTo(1);
    // Không bao giờ lùi lại.
    let prev = 0;
    for (let t = 0; t <= 5000; t += 25) {
      const r = revealAt(t);
      expect(r).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = r;
    }
  });

  it("6 đoạn tiến trình liền nhau phủ đủ 5 giây", () => {
    expect(CINE_PHASES).toHaveLength(6);
    expect(CINE_PHASES[0].from).toBe(0);
    expect(CINE_PHASES[5].to).toBe(CINE_MS);
    for (let i = 1; i < 6; i++)
      expect(CINE_PHASES[i].from).toBe(CINE_PHASES[i - 1].to);
    expect(phaseIndex(0)).toBe(0);
    expect(phaseIndex(2000)).toBe(3);
    expect(phaseIndex(4999)).toBe(5);
  });

  it("phim nối tiếp 2,5 giây bỏ đoạn camera bay, tua nhanh phần còn lại", () => {
    expect(timelineAt(0, false)).toBe(0);
    expect(timelineAt(6000, false)).toBe(CINE_MS);
    expect(timelineAt(0, true)).toBe(600);
    expect(timelineAt(CINE_SHORT_MS, true)).toBe(CINE_MS);
  });

  it("easeOutBack vọt quá 1 rồi về đúng 1", () => {
    expect(easeOutBack(0)).toBeCloseTo(0);
    expect(easeOutBack(1)).toBeCloseTo(1);
    expect(
      Math.max(...[0.6, 0.7, 0.8].map((x) => easeOutBack(x))),
    ).toBeGreaterThan(1);
  });
});

describe("phim xây dựng: nhận công trình từ nhật ký", () => {
  it("lấy BUILD và đặt nhà / đường lúc chuẩn bị, bỏ qua mục khác và mục cũ", () => {
    const log: CatanLogEntry[] = [
      build(1, "p1", "ROAD", "e1"),
      { seq: 2, type: "ROLL", player: "p1", dice: [1, 2] },
      { seq: 3, type: "SETUP_SETTLEMENT", player: "p2", vertex: "v9" },
      { seq: 4, type: "SETUP_ROAD", player: "p2", edge: "e9" },
      build(5, "p1", "CITY", "v3"),
      build(6, "p1", "DEV", "x"),
    ];
    expect(buildEvents(log, 1)).toEqual([
      {
        seq: 3,
        kind: "SETTLEMENT",
        player: "p2",
        at: "v9",
        key: "b:v9:SETTLEMENT",
      },
      { seq: 4, kind: "ROAD", player: "p2", at: "e9", key: "r:e9" },
      { seq: 5, kind: "CITY", player: "p1", at: "v3", key: "b:v3:CITY" },
    ]);
  });

  it("cài đặt: Luôn bật / Chỉ của tôi / Tắt, giảm chuyển động thì không chiếu", () => {
    expect(wantsFilm("mine", false, true)).toBe(true);
    expect(wantsFilm("mine", false, false)).toBe(false);
    expect(wantsFilm("all", false, false)).toBe(true);
    expect(wantsFilm("off", false, true)).toBe(false);
    expect(wantsFilm("all", true, true)).toBe(false);
  });
});

describe("phim xây dựng: bộ điều phối", () => {
  let d: CineDirector;
  beforeEach(() => {
    d = new CineDirector();
    // Lần đầu chỉ ghi mốc: công trình có sẵn lúc mở bàn không chiếu.
    d.ingest([build(10, "p1", "ROAD", "e0")], opts());
  });

  it("lúc mở bàn không chiếu lại công trình cũ", () => {
    expect(d.pending).toBe(0);
    expect(d.status("r:e0")).toBeNull();
  });

  it("chiếu 5 giây rồi xong; action / state không chờ phim", () => {
    d.ingest([build(11, "p1", "SETTLEMENT", "v1")], opts());
    expect(d.status("b:v1:SETTLEMENT")).toEqual({ state: "wait" });
    const f = d.tick(1000);
    expect(f?.t).toBe(0);
    expect(f?.job.camera).toBe(true);
    expect(d.status("b:v1:SETTLEMENT")).toEqual({ state: "film", t: 0 });
    expect(d.tick(3500)?.t).toBe(2500);
    expect(d.tick(6000)).toBeNull();
    expect(d.status("b:v1:SETTLEMENT")).toEqual({ state: "done" });
    // Nhận lại cùng nhật ký: không chiếu lại.
    d.ingest([build(11, "p1", "SETTLEMENT", "v1")], opts());
    expect(d.pending).toBe(0);
  });

  it("của người khác: chế độ mặc định không chiếu; Luôn bật thì chiếu", () => {
    d.ingest([build(11, "p2", "ROAD", "e5")], opts("mine"));
    expect(d.pending).toBe(0);
    expect(d.status("r:e5")).toBeNull();
    d.ingest([build(12, "p2", "ROAD", "e6")], opts("all"));
    expect(d.status("r:e6")).toEqual({ state: "wait" });
  });

  it("phim người khác không giành camera khi mình đang thao tác", () => {
    d.configure({ busy: true, followOthers: true });
    d.ingest([build(11, "p2", "CITY", "v2")], opts("all"));
    expect(d.tick(0)?.job.camera).toBe(false);
    // Phim của mình vẫn bay camera.
    d.skip();
    d.ingest([build(12, "p1", "CITY", "v4")], opts("all"));
    expect(d.tick(0)?.job.camera).toBe(true);
  });

  it("xây liên tiếp thì xếp hàng; phim thứ hai rút còn 2,5 giây", () => {
    d.ingest(
      [build(11, "p1", "ROAD", "e1"), build(12, "p1", "ROAD", "e2")],
      opts(),
    );
    expect(d.tick(0)?.job.key).toBe("r:e1");
    expect(d.current?.next?.key).toBe("r:e2");
    expect(d.status("r:e2")).toEqual({ state: "wait" });
    const f = d.tick(CINE_MS + 1);
    expect(f?.job.key).toBe("r:e2");
    expect(f?.job.short).toBe(true);
    expect(f?.t).toBe(600);
    expect(d.tick(CINE_MS + 1 + CINE_SHORT_MS)).toBeNull();
    expect(d.status("r:e1")).toEqual({ state: "done" });
    expect(d.status("r:e2")).toEqual({ state: "done" });
  });

  it("quá 3 phim trong hàng: chỉ phim đầu chiếu, còn lại hiện nhanh", () => {
    d.ingest(
      [
        build(11, "p1", "ROAD", "e1"),
        build(12, "p1", "ROAD", "e2"),
        build(13, "p1", "ROAD", "e3"),
        build(14, "p1", "ROAD", "e4"),
      ],
      opts(),
    );
    expect(d.pending).toBe(1);
    expect(d.status("r:e2")).toEqual({ state: "quick" });
    expect(d.status("r:e4")).toEqual({ state: "quick" });
    expect(d.tick(0)?.job.key).toBe("r:e1");
    // Cùng một lượt nhận 5 công trình: vẫn chỉ phim đầu.
    const e = new CineDirector();
    e.ingest([], opts());
    e.ingest(
      [1, 2, 3, 4, 5].map((i) => build(20 + i, "p1", "ROAD", `x${i}`)),
      opts(),
    );
    expect(e.pending).toBe(1);
    expect(e.status("r:x5")).toEqual({ state: "quick" });
  });

  it("bỏ qua: mọi công trình trong hàng hiện ngay ở trạng thái cuối", () => {
    d.ingest(
      [build(11, "p1", "ROAD", "e1"), build(12, "p1", "CITY", "v1")],
      opts(),
    );
    d.tick(0);
    let heard = 0;
    const off = d.subscribe(() => heard++);
    d.skip();
    off();
    expect(heard).toBe(1);
    expect(d.tick(100)).toBeNull();
    expect(d.status("r:e1")).toEqual({ state: "done" });
    expect(d.status("b:v1:CITY")).toEqual({ state: "done" });
  });

  it("tắt phim hoặc giảm chuyển động: không xếp hàng (dùng hiệu ứng rơi cũ)", () => {
    d.ingest([build(11, "p1", "ROAD", "e1")], opts("off"));
    d.ingest([build(12, "p1", "ROAD", "e2")], opts("mine", true));
    expect(d.pending).toBe(0);
    expect(d.status("r:e1")).toBeNull();
  });

  it("phòng thử: giữ phim ở một mốc cố định", () => {
    d.ingest([build(11, "p1", "CITY", "v1")], opts());
    d.scrub = 2800;
    expect(d.tick(0)?.t).toBe(2800);
    expect(d.tick(99999)?.t).toBe(2800);
  });
});

describe("phim xây dựng: camera", () => {
  it("giữ hướng nhìn ngang, nâng theo tỉ lệ, đẩy vào 12% khi xây", () => {
    const site = [1, 0.2, -2] as const;
    const a = cinePose(site, "SETTLEMENT", 3, 4, 0);
    const dx = a.pos[0] - a.look[0];
    const dz = a.pos[2] - a.look[2];
    const h = Math.hypot(dx, dz);
    expect(dx / h).toBeCloseTo(0.6);
    expect(dz / h).toBeCloseTo(0.8);
    expect(h).toBeCloseTo(CINE_CAMERA.SETTLEMENT.dist);
    expect(a.pos[1] - a.look[1]).toBeCloseTo(h * CINE_ELEV);
    expect(a.look[1]).toBeCloseTo(0.2 + CINE_CAMERA.SETTLEMENT.lookY);
    const b = cinePose(site, "SETTLEMENT", 3, 4, 1);
    expect(Math.hypot(b.pos[0] - b.look[0], b.pos[2] - b.look[2])).toBeCloseTo(
      h * 0.88,
    );
    // Thành phố lùi xa hơn nhà, nhà xa hơn đường.
    expect(CINE_CAMERA.CITY.dist).toBeGreaterThan(CINE_CAMERA.SETTLEMENT.dist);
    // Nhìn thẳng từ trên (không có hướng ngang): vẫn ra tư thế hợp lệ.
    const top = cinePose(site, "ROAD", 0, 0, 0);
    expect(Number.isFinite(top.pos[0])).toBe(true);
    expect(top.pos[2]).toBeGreaterThan(top.look[2]);
  });
});

describe("cài đặt Phim xây dựng", () => {
  beforeEach(() => {
    localStorage.clear();
    resetSettingsCache();
  });

  it("mặc định Chỉ công trình của tôi; giá trị lạ thì về mặc định", () => {
    expect(DEFAULT_SETTINGS.cinematic).toBe("mine");
    localStorage.setItem(
      "ct-view3d",
      JSON.stringify({ mode: "3d", cinematic: "nope" }),
    );
    resetSettingsCache();
    const { result } = renderHook(() => useView3DSettings());
    expect(result.current[0].cinematic).toBe("mine");
    saveSettings({ ...result.current[0], cinematic: "all" });
    resetSettingsCache();
    const again = renderHook(() => useView3DSettings());
    expect(again.result.current[0].cinematic).toBe("all");
  });
});
