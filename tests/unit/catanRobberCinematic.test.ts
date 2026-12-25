import { beforeEach, describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import type { CatanLogEntry } from "../../lib/games/catan/types";
import { Vector3 } from "three";
import {
  ARM,
  JUMP_H,
  POSES,
  POSE_KEYS,
  ROB_FOV,
  ROB_FX_END,
  ROB_MS,
  ROB_QUICK_FX_END,
  ROB_T,
  type RobberEnv,
  type RobberIngest,
  type Pose,
  type RobberShot,
  RobberDirector,
  type V3,
  breathAt,
  clearSight,
  flightU,
  legDrop,
  pelvisHeight,
  planRobberFilm,
  robberGlow,
  robberMotion,
  robberMoves,
  robberShot,
  samplePose,
  shakeAt,
  solveArm,
  wantsRobberFilm,
} from "../../lib/games/catan/3d/robberCinematic";
import {
  DEFAULT_SETTINGS,
  resetSettingsCache,
  saveSettings,
  useView3DSettings,
} from "../../lib/games/catan/3d/settings";

const rob = (
  seq: number,
  player: string,
  hex: string,
  extra: Record<string, unknown> = {},
): CatanLogEntry => ({ seq, type: "ROBBER", player, hex, ...extra });

const ctx = (patch: Partial<RobberIngest> = {}): RobberIngest => ({
  you: "me",
  pref: "all",
  reduced: false,
  serverNow: 10_000,
  now: 50_000,
  touches: () => false,
  ...patch,
});

/** So hai tư thế gần đúng (quaternion nội suy có sai số dấu phẩy động). */
const poseNums = (p: Pose) => [
  ...p.h,
  ...p.k,
  p.lean,
  p.twist,
  p.head,
  p.hy,
  p.flat,
  ...p.sp.flatMap((v) => v.toArray()),
  ...[...p.qs, ...p.qe, ...p.qh].flatMap((q) => q.toArray()),
];
const expectPose = (a: Pose, b: Pose) => {
  const x = poseNums(a);
  const y = poseNums(b);
  x.forEach((v, i) => expect(v).toBeCloseTo(y[i], 6));
};

const flat: RobberEnv = { ground: () => 0.3, obstacle: () => 0.3 };

describe("tư thế và chuyển động", () => {
  it("luôn có một bàn chân (hoặc đầu gối) chạm đất: hông cao đúng bằng chân thấp nhất", () => {
    for (let t = 0; t <= ROB_MS; t += 50) {
      const p = samplePose(t);
      const lowest = Math.max(legDrop(p.h[0], p.k[0]), legDrop(p.h[1], p.k[1]));
      expect(pelvisHeight(p)).toBeCloseTo(lowest, 9);
      expect(pelvisHeight(p)).toBeGreaterThan(0);
    }
  });

  it("đúng tư thế ở các mốc chính", () => {
    expectPose(samplePose(ROB_T.crouch), POSES.crouch);
    expectPose(samplePose(ROB_T.launch), POSES.launch);
    expectPose(samplePose(ROB_T.land), POSES.land);
    // Giữ tư thế quỳ tới lúc đứng dậy, rồi đứng thẳng.
    expectPose(samplePose(ROB_T.rise), POSES.land);
    expectPose(samplePose(ROB_T.stand), POSES.proud);
    expectPose(samplePose(99_999), POSES.proud);
    // Lấy đà: tay vung ra sau, ngồi thấp hơn lúc đứng.
    const armDir = new Vector3(0, -1, 0).applyQuaternion(POSES.crouch.qs[0]);
    expect(armDir.z).toBeLessThan(-0.5);
    expect(pelvisHeight(POSES.crouch)).toBeLessThan(pelvisHeight(POSES.proud));
    // Các mốc tăng dần.
    for (let i = 1; i < POSE_KEYS.length; i++)
      expect(POSE_KEYS[i][0]).toBeGreaterThanOrEqual(POSE_KEYS[i - 1][0]);
  });

  it("đáp đất: tấn sâu, hai bàn chân chạm đất, chân trước gập ~90°, bàn tay mở", () => {
    const L = POSES.land;
    const front = legDrop(L.h[0], L.k[0]);
    const back = legDrop(L.h[1], L.k[1]);
    expect(Math.abs(front - back)).toBeLessThan(0.01);
    expect(pelvisHeight(L)).toBeLessThan(pelvisHeight(POSES.proud) * 0.55);
    // Đùi trước gần nằm ngang, cẳng chân dựng đứng.
    expect(Math.abs(L.h[0] + Math.PI / 2)).toBeLessThan(0.15);
    expect(Math.abs(L.h[0] + L.k[0])).toBeLessThan(0.3);
    expect(L.lean).toBeCloseTo(0.92, 6);
    expect(L.twist).toBeCloseTo(-0.35, 6);
    expect(L.flat).toBe(1);
    expect(samplePose(ROB_T.impact - 1).flat).toBe(0);
  });

  it("IK hai khớp đưa cổ tay đúng tới đích (tay giơ chéo lên, bàn tay kia cạnh mặt)", () => {
    const wrist = (i: 0 | 1) => {
      const L = POSES.land;
      const qe = L.qs[i].clone().multiply(L.qe[i]);
      return L.sp[i]
        .clone()
        .add(new Vector3(0, -ARM.upper, 0).applyQuaternion(L.qs[i]))
        .add(new Vector3(0, -ARM.fore, 0).applyQuaternion(qe));
    };
    const D = new Vector3(-0.6, 0.55, -0.6).normalize();
    const raised = new Vector3(-0.078, 0.15, -0.008).addScaledVector(D, 0.162);
    expect(wrist(0).distanceTo(raised)).toBeLessThan(1e-3);
    expect(wrist(1).distanceTo(new Vector3(-0.03, 0.18, 0.1))).toBeLessThan(
      1e-3,
    );
    // Khuỷu tay vắt nằm trước ngực, thấp hơn cổ tay.
    const s1 = solveArm(
      new Vector3(0.062, 0.15, 0.04),
      new Vector3(-0.03, 0.18, 0.1),
      new Vector3(0.02, 0.05, 0.25),
      new Vector3(0, 1, 0),
      new Vector3(-1, 0, 0),
    );
    expect(s1.elbow.z).toBeGreaterThan(0.04);
    expect(s1.elbow.y).toBeLessThan(0.18);
  });

  it("giữ tư thế đáp đất có nhịp thở (không đứng hình), hết trước lúc đứng dậy", () => {
    const leans: number[] = [];
    for (let t = ROB_T.land + 300; t < ROB_T.rise - 300; t += 37)
      leans.push(samplePose(t).lean - POSES.land.lean);
    expect(Math.max(...leans)).toBeGreaterThan(0.012);
    expect(Math.min(...leans)).toBeLessThan(-0.012);
    expect(Math.max(...leans.map(Math.abs))).toBeLessThanOrEqual(0.02 + 1e-9);
    expect(breathAt(ROB_T.rise)).toBe(0);
    expect(breathAt(ROB_T.land)).toBe(0);
  });

  it("flightU đi từ 0 tới 1, không lùi; đỉnh cú nhảy ở giữa", () => {
    expect(flightU(0)).toBe(0);
    expect(flightU(1)).toBeCloseTo(1, 9);
    expect(flightU(-1)).toBe(0);
    expect(flightU(2)).toBeCloseTo(1, 9);
    let prev = 0;
    for (let u = 0; u <= 1; u += 0.01) {
      const v = flightU(u);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = v;
    }
    const peak = robberMotion((ROB_T.launch + ROB_T.impact) / 2);
    expect(peak.lift).toBeGreaterThan(JUMP_H * 0.9);
  });

  it("bay, lộn một vòng 2π và nén thân khi đáp", () => {
    expect(robberMotion(ROB_T.launch - 1).lift).toBe(0);
    expect(robberMotion(ROB_T.flipEnd).flip).toBeCloseTo(Math.PI * 2, 6);
    expect(robberMotion(ROB_T.launch + 90).stretch).toBeGreaterThan(1.1);
    const land = robberMotion(ROB_T.impact + 120);
    expect(land.u).toBe(1);
    expect(land.lift).toBe(0);
    expect(land.stretch).toBeLessThan(1);
    expect(robberMotion(ROB_T.impact + 400).stretch).toBeCloseTo(1, 6);
  });

  it("mắt nóng dần lúc gồng lực và loé lại lúc đứng dậy", () => {
    expect(robberGlow(0).eyes).toBeCloseTo(2.2, 6);
    expect(robberGlow(ROB_T.launch - 1).eyes).toBeGreaterThan(5);
    const mid = (ROB_T.rise + ROB_T.stand) / 2;
    expect(robberGlow(mid).eyes).toBeGreaterThan(robberGlow(ROB_T.rise).eyes);
  });

  it("rung màn hình: nhẹ lúc bật, mạnh lúc đáp, tắt hẳn sau 420 ms", () => {
    expect(shakeAt(ROB_T.launch - 1)).toBe(0);
    expect(shakeAt(ROB_T.launch)).toBeCloseTo(0.03, 6);
    expect(shakeAt(ROB_T.impact)).toBeCloseTo(0.06, 6);
    expect(shakeAt(ROB_T.impact + 420)).toBe(0);
  });
});

describe("nhật ký và cài đặt", () => {
  it("robberMoves chỉ lấy mục ROBBER mới hơn mốc, theo thứ tự", () => {
    const log: CatanLogEntry[] = [
      rob(5, "b", "H2", { from: "H1", atMs: 900 }),
      { seq: 4, type: "ROLL", player: "a" },
      rob(3, "a", "H1"),
      rob(1, "a", "H0"),
    ];
    expect(robberMoves(log, 1)).toEqual([
      { seq: 3, by: "a", to: "H1", from: null, atMs: null },
      { seq: 5, by: "b", to: "H2", from: "H1", atMs: 900 },
    ]);
  });

  it("wantsRobberFilm theo cài đặt, giảm chuyển động thì luôn nhảy ngắn", () => {
    expect(wantsRobberFilm("all", false, false, false)).toBe(true);
    expect(wantsRobberFilm("affected", false, false, false)).toBe(false);
    expect(wantsRobberFilm("affected", false, true, false)).toBe(true);
    expect(wantsRobberFilm("affected", false, false, true)).toBe(true);
    expect(wantsRobberFilm("off", false, true, true)).toBe(false);
    expect(wantsRobberFilm("all", true, true, true)).toBe(false);
  });

  describe("cài đặt Phim dời Cướp", () => {
    beforeEach(() => {
      localStorage.clear();
      resetSettingsCache();
    });

    it("mặc định Luôn bật; giá trị lạ thì về mặc định; lưu được", () => {
      expect(DEFAULT_SETTINGS.robberFilm).toBe("all");
      localStorage.setItem(
        "ct-view3d",
        JSON.stringify({ mode: "3d", robberFilm: "nope" }),
      );
      resetSettingsCache();
      const { result } = renderHook(() => useView3DSettings());
      expect(result.current[0].robberFilm).toBe("all");
      saveSettings({ ...result.current[0], robberFilm: "off" });
      resetSettingsCache();
      const again = renderHook(() => useView3DSettings());
      expect(again.result.current[0].robberFilm).toBe("off");
    });
  });
});

describe("RobberDirector", () => {
  const primed = (hex = "H1") => {
    const d = new RobberDirector();
    d.ingest([rob(1, "a", hex)], hex, ctx());
    return d;
  };

  it("lần nhận đầu chỉ ghi mốc, không chiếu lại lần dời cũ", () => {
    const d = new RobberDirector();
    d.ingest([rob(1, "a", "H1", { from: "H0", atMs: 10_000 })], "H1", ctx());
    expect(d.job).toBeNull();
    expect(d.hex).toBe("H1");
    expect(d.filming).toBe(false);
  });

  it("lần dời mới: phim đúng mốc server, chặn bước chọn nạn nhân tới khi hết", () => {
    const d = primed();
    let emits = 0;
    d.subscribe(() => emits++);
    d.ingest(
      [rob(1, "a", "H1"), rob(2, "b", "H2", { from: "H1", atMs: 9_900 })],
      "H2",
      ctx(),
    );
    const j = d.job!;
    expect(j).toMatchObject({
      from: "H1",
      to: "H2",
      film: true,
      camera: true,
      late: 100,
    });
    expect(j.start).toBe(50_000 - 100);
    expect(d.filming).toBe(true);
    expect(d.has(2)).toBe(true);
    expect(emits).toBe(1);
    // Nhận lại cùng nhật ký: không làm gì.
    d.ingest([rob(2, "b", "H2", { from: "H1", atMs: 9_900 })], "H2", ctx());
    expect(d.job).toBe(j);
    // Chạy hết phim: hết chặn; hiệu ứng còn chạy tới ROB_FX_END rồi dọn.
    expect(d.tick(j.start + 1000)!.live).toBe(true);
    expect(d.tick(j.start + ROB_MS)!.live).toBe(false);
    expect(d.filming).toBe(false);
    expect(d.tick(j.start + ROB_FX_END)).toBeNull();
    expect(d.job).toBeNull();
  });

  it("vào trễ hơn 1 giây: chiếu từ lúc cắt góc; trễ hơn cả phim: chỉ đặt Cướp", () => {
    const at = (late: number) => {
      const d = primed();
      d.ingest(
        [rob(2, "b", "H2", { from: "H1", atMs: 10_000 - late })],
        "H2",
        ctx(),
      );
      return d;
    };
    const small = at(800).job!;
    expect(50_000 - small.start).toBe(800);
    const mid = at(1200).job!;
    expect(50_000 - mid.start).toBe(ROB_T.cut);
    const big = at(3000).job!;
    expect(50_000 - big.start).toBe(3000);
    const gone = at(5000);
    expect(gone.job).toBeNull();
    expect(gone.hex).toBe("H2");
  });

  it("server cũ không có from/atMs: lấy ô đang biết, coi như không trễ", () => {
    const d = primed("H1");
    d.ingest([rob(2, "b", "H3")], "H3", ctx());
    expect(d.job).toMatchObject({ from: "H1", to: "H3", late: 0, film: true });
  });

  it("tắt phim: nhảy ngắn, không giành camera, không chặn bước chọn nạn nhân", () => {
    const d = primed();
    d.ingest(
      [rob(2, "b", "H2", { from: "H1", atMs: 10_000 })],
      "H2",
      ctx({ pref: "off" }),
    );
    expect(d.job).toMatchObject({ film: false, camera: false });
    expect(d.filming).toBe(false);
    expect(d.has(2)).toBe(false);
    expect(d.tick(d.job!.start + ROB_QUICK_FX_END)).toBeNull();
  });

  it("camera đang bận (ở cảng): phim chạy tại chỗ, không giành camera", () => {
    const d = primed();
    d.setCameraLocked(true);
    d.ingest([rob(2, "b", "H2", { from: "H1", atMs: 10_000 })], "H2", ctx());
    expect(d.job).toMatchObject({ film: true, camera: false });
  });

  it("dời về đúng ô cũ thì không có phim", () => {
    const d = primed();
    d.ingest([rob(2, "b", "H1", { from: "H1", atMs: 10_000 })], "H1", ctx());
    expect(d.job).toBeNull();
  });

  it("bỏ qua: nhảy tới lúc đáp, hết chặn ngay; hiệu ứng đáp đất vẫn chạy", () => {
    const d = primed();
    d.ingest([rob(2, "b", "H2", { from: "H1", atMs: 10_000 })], "H2", ctx());
    d.tick(50_500);
    d.skip(50_500);
    const j = d.job!;
    expect(j.skipped).toBe(true);
    expect(d.filming).toBe(false);
    const f = d.tick(50_500)!;
    expect(f.t).toBe(ROB_T.impact);
    expect(f.live).toBe(false);
    // Bỏ qua sau lúc đáp: giữ nguyên mốc.
    const d2 = primed();
    d2.ingest([rob(2, "b", "H2", { from: "H1", atMs: 10_000 })], "H2", ctx());
    d2.skip(50_000 + 2500);
    expect(d2.tick(50_000 + 2500)!.t).toBe(2500);
  });

  it("tua: giữ mốc, chạy tiếp từ đúng mốc đó", () => {
    const d = primed();
    d.ingest([rob(2, "b", "H2", { from: "H1", atMs: 10_000 })], "H2", ctx());
    d.setScrub(1700, 50_100);
    expect(d.tick(60_000)!.t).toBe(1700);
    d.setScrub(null, 61_000);
    expect(d.tick(61_200)!.t).toBe(1900);
  });

  it("lần dời mới cắt phim cũ", () => {
    const d = primed();
    d.ingest([rob(2, "b", "H2", { from: "H1", atMs: 10_000 })], "H2", ctx());
    d.ingest(
      [rob(3, "c", "H3", { from: "H2", atMs: 10_500 })],
      "H3",
      ctx({ serverNow: 10_600, now: 50_600 }),
    );
    expect(d.job).toMatchObject({ seq: 3, from: "H2", to: "H3", late: 100 });
  });

  it("đổi ô mà không có mục nhật ký (vào lại phòng): đặt thẳng", () => {
    const d = primed("H1");
    d.ingest([rob(1, "a", "H1")], "H4", ctx());
    expect(d.hex).toBe("H4");
    expect(d.job).toBeNull();
  });
});

describe("góc máy", () => {
  const p0: V3 = [0, 0.3, 0];
  const p1: V3 = [2, 0.3, 0];

  it("clearSight bị núi chặn giữa đường", () => {
    const wall: RobberEnv["obstacle"] = (x) => (x > 0.9 && x < 1.1 ? 2 : 0.3);
    expect(clearSight([0, 0.5, 0], [2, 0.5, 0], flat.obstacle)).toBe(true);
    expect(clearSight([0, 0.5, 0], [2, 0.5, 0], wall)).toBe(false);
  });

  it("đặt camera phía người xem và trên mặt đất", () => {
    const plan = planRobberFilm(p0, p1, 0, 8, flat);
    expect(plan.dir[0]).toBeCloseTo(1, 9);
    expect(plan.side[1]).toBeGreaterThan(0);
    expect(plan.near[2]).toBeGreaterThan(0);
    expect(plan.low[1]).toBeGreaterThanOrEqual(0.35 - 1e-9);
    // Góc thấp ở sau ô đích (xa hơn theo hướng nhảy).
    expect(plan.low[0]).toBeGreaterThan(p1[0]);
  });

  it("đồi chắn góc thấp: xoay lệch hoặc nâng camera tới khi thấy rõ gối và ngực", () => {
    // Một gò cao ngay sau ô đích theo hướng nhảy.
    const hill: RobberEnv = {
      ground: () => 0.3,
      obstacle: (x, z) => (x > 2.4 && x < 2.9 && Math.abs(z) < 0.5 ? 0.7 : 0.3),
    };
    const plan = planRobberFilm(p0, p1, 0, 8, hill);
    const knee: V3 = [p1[0], p1[1] + 0.1, p1[2]];
    expect(clearSight(plan.low, knee, hill.obstacle)).toBe(true);
    expect(plan.low[1]).toBeGreaterThan(
      hill.obstacle(plan.low[0], plan.low[2]),
    );
  });

  it("không bao giờ chui vào đất và về đúng góc + FOV đã lưu ở 4700 ms", () => {
    const hills: RobberEnv = {
      ground: () => 0.3,
      obstacle: (x, z) =>
        0.3 + 0.4 * Math.max(0, Math.sin(x * 3) * Math.cos(z * 2)),
    };
    const plan = planRobberFilm(p0, p1, 0, 8, hills);
    const saved: RobberShot = { pos: [0, 9, 9], look: [0, 0, 0], fov: 38 };
    const out: RobberShot = { pos: [0, 0, 0], look: [0, 0, 0], fov: 0 };
    for (let t = 0; t <= ROB_MS; t += 25) {
      const m = robberMotion(t);
      const root: V3 = [p0[0] + (p1[0] - p0[0]) * m.u, 0.3 + m.lift, 0];
      robberShot(t, plan, saved, root, 0.3, hills, out);
      expect(out.pos[1]).toBeGreaterThanOrEqual(
        hills.obstacle(out.pos[0], out.pos[2]) + 0.05 - 1e-9,
      );
      if (t >= ROB_T.cut && t < ROB_T.back)
        expect(out.fov).toBeLessThanOrEqual(ROB_FOV.low);
    }
    robberShot(ROB_MS, plan, saved, p1, 0.3, hills, out);
    expect(out.pos).toEqual(saved.pos);
    expect(out.look).toEqual(saved.look);
    expect(out.fov).toBe(38);
  });
});
