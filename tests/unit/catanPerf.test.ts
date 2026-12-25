import { describe, expect, it } from "vitest";
import { nextDpr } from "../../lib/games/catan/3d/settings";
import { benchVerdict } from "../../components/games/catan/3d/perf/PerfMonitor";

describe("nextDpr", () => {
  it("chậm nhiều thì nhảy thẳng xuống nấc thấp nhất (1,15), không xuống 1", () => {
    // 33 FPS ở 1,5: ước cần ~1,13 → nấc thấp nhất 1,15.
    expect(nextDpr(1.5, 33)).toBe(1.15);
  });

  it("chậm ít thì chỉ hạ một nấc", () => {
    expect(nextDpr(1.5, 45)).toBe(1.3);
    expect(nextDpr(1.5, 49)).toBe(1.3);
  });

  it("luôn thấp hơn nấc hiện tại, hết nấc thì null", () => {
    expect(nextDpr(1.3, 40)).toBe(1.15);
    expect(nextDpr(1.15, 20)).toBeNull();
    expect(nextDpr(1, 20)).toBeNull();
  });

  it("DPR ngoài danh sách nấc (ghi đè) vẫn chọn được nấc thấp hơn", () => {
    expect(nextDpr(2, 50)).toBe(1.5);
  });
});

describe("benchVerdict", () => {
  const run = (base: number, dpr: number, shadow: number, sea: number) => [
    { label: "Hiện tại", fps: base, gap: 1000 / base },
    { label: "DPR 1", fps: dpr, gap: 1000 / dpr },
    { label: "Không vẽ bóng", fps: shadow, gap: 1000 / shadow },
    { label: "Chỉ còn biển", fps: sea, gap: 1000 / sea },
  ];

  it("nhận ra nghẽn ở số điểm ảnh", () => {
    const v = benchVerdict(run(33, 52, 35, 40));
    expect(v.some((x) => x.includes("điểm ảnh"))).toBe(true);
  });

  it("nhận ra nghẽn ở lệnh vẽ khi DPR không giúp mà bỏ vật thể thì nhanh", () => {
    const v = benchVerdict(run(33, 35, 34, 58));
    expect(v.some((x) => x.includes("lệnh vẽ"))).toBe(true);
  });

  it("nhận ra lượt vẽ bóng tốn", () => {
    const v = benchVerdict(run(33, 34, 42, 36));
    expect(v.some((x) => x.includes("bóng"))).toBe(true);
  });

  it("không phần nào trội thì nhắc kiểm tra máy", () => {
    const v = benchVerdict(run(33, 34, 34, 35));
    expect(v).toHaveLength(1);
    expect(v[0]).toContain("Nguồn điện thấp");
  });
});
