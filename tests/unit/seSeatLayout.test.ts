import { describe, it, expect } from "vitest";
import {
  fanLayout,
  overlaps,
  seatSplit,
  seatLayout,
  seatScale,
  tableLayout,
  type Rect,
} from "../../lib/games/side-effect/seatLayout";

// Kích thước khu bàn (sau thanh điều hướng) ở các màn hình thường gặp.
const WIDE = [
  { width: 1416, height: 830 }, // 1440×900
  { width: 1342, height: 698 }, // 1366×768
  { width: 1256, height: 650 }, // 1280×720
  { width: 1896, height: 1010 }, // 1920×1080
];
const PHONE = [
  { width: 836, height: 382 }, // 844×390
  { width: 732, height: 352 }, // 740×360
  { width: 924, height: 422 }, // 932×430
];

const inside = (r: Rect, w: number, h: number) =>
  r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= w + 0.5 && r.y + r.h <= h + 0.5;

describe("seatLayout", () => {
  it("places seats clockwise from your left, you at the bottom", () => {
    expect(seatSplit(1)).toEqual([0, 1, 0]);
    expect(seatSplit(3)).toEqual([1, 1, 1]);
    expect(seatSplit(7)).toEqual([2, 3, 2]);
    const seats = seatLayout(4, WIDE[0]);
    expect(seats).toHaveLength(4);
    const [me, left, top, right] = seats;
    expect(me.rotation).toBe(0);
    expect(left.x).toBeLessThan(me.x);
    expect(top.y).toBeLessThan(left.y);
    expect(right.x).toBeGreaterThan(me.x);
    // Mỗi ghế dựng như khu của bạn rồi xoay về phía người đó: trái 90°, trên 180°, phải −90°.
    expect(left.rotation).toBe(90);
    expect(top.rotation).toBe(180);
    expect(right.rotation).toBe(-90);
  });

  it("shrinks opponent conditions as the table fills up", () => {
    expect(seatScale(4)).toBe(1);
    expect(seatScale(6)).toBe(0.8);
    expect(seatScale(8)).toBe(0.68);
  });

  for (const vp of [...WIDE, ...PHONE]) {
    for (let n = 2; n <= 8; n++) {
      it(`has no overlap with ${n} players at ${vp.width}×${vp.height}`, () => {
        const l = tableLayout(n, vp);
        const reserved = [
          l.center,
          l.hand,
          ...(l.compact ? [] : [l.me, l.corner]),
        ];
        const opp = l.boxes.slice(1);
        for (const [i, b] of opp.entries()) {
          expect(inside(b, vp.width, vp.height), `seat ${i + 1} in view`).toBe(
            true,
          );
          for (const r of reserved) {
            expect(overlaps(b, r), `seat ${i + 1} vs zone`).toBe(false);
          }
          for (const o of opp.slice(i + 1)) {
            expect(overlaps(b, o), `seat ${i + 1} vs seat`).toBe(false);
          }
        }
        expect(overlaps(l.center, l.hand)).toBe(false);
        expect(overlaps(l.me, l.hand)).toBe(false);
        expect(overlaps(l.center, l.me)).toBe(false);
        if (!l.compact) {
          // Đủ chỗ: gần đúng tỉ lệ thu nhỏ theo số người, chỉ co thêm chút ít.
          expect(l.seats[1].scale).toBeGreaterThanOrEqual(seatScale(n) * 0.85);
        }
      });
    }
  }

  it("phone: every opponent sits in one row on top, End turn in the bottom-right corner", () => {
    for (const vp of PHONE) {
      for (let n = 2; n <= 8; n++) {
        const l = tableLayout(n, vp);
        expect(l.compact).toBe(true);
        const tiles = l.boxes.slice(1);
        expect(new Set(tiles.map((t) => t.y)).size).toBe(1);
        for (const t of tiles) {
          expect(t.y + t.h).toBeLessThanOrEqual(l.me.y);
          expect(overlaps(t, l.corner)).toBe(false);
        }
        expect(l.corner.x + l.corner.w).toBeCloseTo(vp.width - 4);
        expect(l.corner.y + l.corner.h).toBeCloseTo(vp.height - 4);
        expect(overlaps(l.hand, l.corner)).toBe(false);
        expect(overlaps(l.me, l.corner)).toBe(false);
        // Khung tên của bạn ở góc dưới trái, không đè tay bài.
        expect(l.mePanel.x).toBe(4);
        expect(l.mePanel.y + l.mePanel.h).toBeCloseTo(vp.height - 4);
        expect(overlaps(l.mePanel, l.hand)).toBe(false);
        expect(overlaps(l.mePanel, l.center)).toBe(false);
        // Lá Thể Trạng của bạn không nhỏ hơn lá trong ô đối thủ, tay bài đủ to để đọc.
        expect(l.card.cond.h).toBeGreaterThanOrEqual(l.card.mini.h);
        expect(l.card.hand.h).toBeGreaterThanOrEqual(96);
      }
    }
  });

  it("phone fan fits its zone with a narrow spread", () => {
    const fan = fanLayout(9, 80, null, 400, 14);
    expect(fan[8].rotate - fan[0].rotate).toBeLessThanOrEqual(14);
    expect(fan[8].x - fan[0].x + 80 * 1.2).toBeLessThanOrEqual(400.01);
  });

  it("fans the hand within 40° and spreads neighbours of the hovered card", () => {
    const fan = fanLayout(7, 100, null);
    expect(fan[6].rotate - fan[0].rotate).toBeLessThanOrEqual(40);
    expect(fan[1].x - fan[0].x).toBeCloseTo(45);
    const hovered = fanLayout(7, 100, 3);
    expect(hovered[2].x).toBe(fan[2].x - 12);
    expect(hovered[4].x).toBe(fan[4].x + 12);
    expect(hovered[3].x).toBe(fan[3].x);
  });
});
