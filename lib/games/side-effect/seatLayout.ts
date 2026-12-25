/**
 * Bố cục bàn Phòng Khám Loạn: tính vị trí ghế (cột trái, hàng trên, cột phải), khu giữa bàn, Thể Trạng của bạn và tay bài.
 * Hàm thuần (không đụng DOM) để test được chuyện không chồng lấn.
 */

export type Viewport = { width: number; height: number };
export type SeatPos = {
  /** Tâm ghế (toạ độ trong bàn, px): với bạn là tâm hàng Thể Trạng, với đối thủ là tâm cả cụm ghế. */
  x: number;
  y: number;
  /** Độ xoay của cả cụm ghế để Thể Trạng nằm trước mặt người đó, hướng về tâm bàn (độ). */
  rotation: number;
  scale: number;
};
export type Rect = { x: number; y: number; w: number; h: number };
export type Size = { w: number; h: number };

export type TableLayout = {
  /** Điện thoại xoay ngang: đối thủ thành dải ô nhỏ ở trên. */
  compact: boolean;
  /** Ghế 0 là bạn, các ghế sau theo chiều kim đồng hồ bắt đầu từ bên trái bạn. */
  seats: SeatPos[];
  /** Panel thông tin của từng ghế (đối thủ: tâm cụm ghế; `scale` là cỡ panel mong muốn). */
  panels: { x: number; y: number; scale: number }[];
  /** Khung bao của từng ghế đối thủ (Thể Trạng + panel), để kiểm tra chồng lấn. */
  boxes: Rect[];
  center: Rect;
  /** Góc dưới phải: nút Kết thúc lượt và cụm nút gọi thoại (màn lớn); ghế, tay bài không đè lên. */
  corner: Rect;
  /** Điện thoại: khung tên của bạn ở góc dưới trái (màn lớn: rỗng, khung nằm trong `me`). */
  mePanel: Rect;
  me: Rect;
  hand: Rect;
  card: { hand: Size; cond: Size; pile: Size; mini: Size };
  panel: Size;
};

/** Tỉ lệ lá bài (300×500). */
export const CARD_RATIO = 0.6;
/** Lá Thuốc dịch xuống 28% chiều cao lá Bệnh: ô đã chữa cao 1.28 lá. */
export const STACK_FACTOR = 1.28;
/** Hàng 4 lá, cách nhau 8% chiều rộng, cộng 6% lá Thuốc lệch sang phải. */
export const ROW_FACTOR = 4 + 3 * 0.08 + 0.06;

/** Lá úp trong quạt bài của đối thủ bằng 85% lá Thể Trạng. */
export const BACK_FACTOR = 0.85;
/** Khoảng cách giữa các phần trong một ghế (px, trước khi thu nhỏ). */
export const SEAT_GAP = 8;

/** Panel nằm ngang của ghế hai bên cao gấp 1.3 panel thường (tên, số lá, huy hiệu xếp dọc). */
export const SIDE_PANEL_H = 1.3;

/** Tay bài lộ 84% chiều cao lá (phần còn lại chìm dưới mép màn hình). */
export const HAND_SHOW = 0.84;

/**
 * Hình học một ghế đối thủ, dựng giống hệt khu của bạn rồi mới xoay về phía người đó:
 * hàng trên là panel (bên trái) + Thể Trạng (bên phải, hướng vào tâm bàn), hàng dưới (sát mép bàn)
 * là quạt bài úp. Toạ độ cục bộ chưa xoay, chưa nhân `scale`; `panelK` phóng panel riêng để chữ
 * không quá nhỏ khi ghế bị thu nhỏ.
 */
export function seatUnit(cond: Size, panel: Size, panelK = 1, side = false) {
  // Ghế hai bên xoay ±90° nhưng panel vẫn nằm ngang (gọn, cao SIDE_PANEL_H lần panel thường),
  // nên chỗ dành cho panel theo trục cục bộ chỉ là chiều cao của nó.
  const pw = side ? panel.h * SIDE_PANEL_H * panelK : panel.w * panelK;
  const ph = side ? 0 : panel.h * panelK;
  const rowW = cond.w * ROW_FACTOR;
  const stackH = cond.h * STACK_FACTOR;
  const rowH = Math.max(stackH, ph);
  const back = { w: cond.w * BACK_FACTOR, h: cond.h * BACK_FACTOR };
  // Quạt xoè theo cung: lá hai đầu nhô lên thêm chút.
  const fanH = back.h * 1.12;
  const w = pw + SEAT_GAP + rowW;
  const h = rowH + SEAT_GAP + fanH;
  return {
    w,
    h,
    /** Trục ghế (giữa hàng Thể Trạng và quạt bài), tính từ mép trái cục bộ. */
    axis: pw + SEAT_GAP + rowW / 2,
    pw,
    ph,
    rowW,
    rowH,
    stackH,
    back,
    fanH,
  };
}

const MARGIN = 10;
const GAP = 8;

/** Thể Trạng đối thủ thu nhỏ khi đông người. */
export function seatScale(n: number): number {
  if (n <= 4) return 1;
  if (n <= 6) return 0.8;
  return 0.68;
}

export const isCompact = (vp: Viewport) =>
  vp.height <= 540 && vp.width > vp.height;

export function overlaps(a: Rect, b: Rect, pad = 0): boolean {
  return (
    a.x < b.x + b.w + pad &&
    b.x < a.x + a.w + pad &&
    a.y < b.y + b.h + pad &&
    b.y < a.y + a.h + pad
  );
}

/** Vị trí từng ghế: { x, y, rotation, scale }. */
export function seatLayout(n: number, viewport: Viewport): SeatPos[] {
  return tableLayout(n, viewport).seats;
}

export function tableLayout(n: number, vp: Viewport): TableLayout {
  return isCompact(vp) ? compactLayout(n, vp) : wideLayout(n, vp);
}

function wideLayout(n: number, vp: Viewport): TableLayout {
  const W = vp.width;
  const H = vp.height;
  const u = Math.min(1.2, Math.max(0.5, Math.min(H / 840, W / 1420)));
  const handCard = { w: 108 * u, h: (108 * u) / CARD_RATIO };
  const cond = { w: 62 * u, h: (62 * u) / CARD_RATIO };
  const pile = { w: 80 * u, h: (80 * u) / CARD_RATIO };
  const panel = { w: 196 * u, h: 62 * u };
  const cx = W / 2;

  // Nút Kết thúc lượt nằm ngang hàng, bên trái cụm nút gọi thoại (cố định ở góc dưới phải:
  // cách phải 24px, rộng ~254px, cao ~68px, cách đáy 24px).
  const corner = { x: W - 290 - 160, y: H - 100, w: 450, h: 100 };
  const handH = handCard.h * 0.8 + 18 * u;
  // Quạt 8 lá: lá đè 55% (1 + 7×0.45 lá) cộng phần góc lá xoay ±20° ở hai đầu; không lấn góc nút.
  const handW = Math.min(W * 0.6, handCard.w * 5.4, 2 * (corner.x - GAP - cx));
  const hand = { x: cx - handW / 2, y: H - handH, w: handW, h: handH };

  const stackH = cond.h * STACK_FACTOR;
  const meW = panel.w + GAP + cond.w * ROW_FACTOR + 16;
  const meH = stackH + 12;
  const me = { x: cx - meW / 2, y: hand.y - GAP - meH, w: meW, h: meH };

  // Giữa bàn chỉ còn chồng rút và chồng bỏ.
  const centerW = pile.w * 2 + 40 * u + 24 * u;
  const centerH = pile.h + 30 * u;

  // Ghế đối thủ chia ba dãy theo chiều kim đồng hồ từ bên trái bạn:
  // cột trái (dưới lên), hàng trên (trái sang phải), cột phải (trên xuống).
  const [L, T, R] = seatSplit(n - 1);
  for (let attempt = 0; attempt < 12; attempt++) {
    const s = seatScale(n) * Math.pow(0.93, attempt);
    const ps = Math.max(0.8, s);
    const unit = seatUnit(cond, panel, ps / s);
    const sideUnit = seatUnit(cond, panel, ps / s, true);
    // Toạ độ ghế là điểm trục (giữa hàng Thể Trạng, giữa chiều sâu cụm); khung bao tính quanh nó.
    const half = (unit.h * s) / 2;
    const back = (unit.w - unit.axis) * s; // phần cụm phía bên phải trục (cục bộ)
    const unitFront = unit.axis * s; // phần bên trái trục (có panel), ghế hàng trên
    const sideFront = sideUnit.axis * s; // như trên, ghế hai bên (panel gọn hơn)
    const boxAt = (x: number, y: number, rotation: number): Rect => {
      const front = rotation === 180 ? unitFront : sideFront;
      if (rotation === 180)
        return { x: x - back, y: y - half, w: back + front, h: half * 2 };
      if (rotation === 90)
        return { x: x - half, y: y - front, w: half * 2, h: back + front };
      if (rotation === -90)
        return { x: x - half, y: y - back, w: half * 2, h: back + front };
      return { x: x - front, y: y - half, w: back + front, h: half * 2 };
    };

    const topH = half * 2;
    const topBottom = T > 0 ? MARGIN + topH : MARGIN - GAP;
    const center = {
      x: cx - centerW / 2,
      y: Math.max(topBottom + GAP, (topBottom + me.y - centerH) / 2),
      w: centerW,
      h: centerH,
    };

    type Unit = { x: number; y: number; rotation: number };
    const units: Unit[] = [];
    const clampBox = (u: Unit, minX: number, minY: number) => {
      const b = boxAt(u.x, u.y, u.rotation);
      u.x += Math.max(0, minX - b.x) - Math.max(0, b.x + b.w - (W - MARGIN));
      u.y += Math.max(0, minY - b.y) - Math.max(0, b.y + b.h - (H - MARGIN));
    };
    // Hai cột dùng chung cao độ trục để bàn cân đối. Ghế trái có panel ở phía trên trục,
    // ghế phải có panel ở phía dưới, nên trục phải cách hai mép trên/dưới ít nhất `front`.
    // Ghế cột có thể lấn lên ngang hàng trên (nếu đụng ghế hàng trên thì vòng lặp tự co nhỏ).
    const columnYs = (k: number, bottom: number): number[] => {
      // Trục hàng Thể Trạng đặt đối xứng quanh giữa chiều cao bàn (H/2), đáy cột không vượt
      // `bottom` (cột phải dừng trên góc dành cho nút lượt).
      const lo = MARGIN + sideFront;
      const hi = bottom - sideFront;
      if (k === 1) return [Math.min(hi, Math.max(lo, H / 2))];
      // Nhiều ghế: ghế trên cùng không lấn lên hàng trên.
      const top = Math.max(lo, topBottom + GAP + sideFront);
      const need = sideFront + back + GAP;
      const room = Math.max(0, Math.min(H - 2 * top, 2 * hi - H));
      if (room / (k - 1) >= need) {
        const step = Math.min(
          room / (k - 1),
          Math.max(need, (H - 2 * MARGIN) / k),
        );
        return Array.from(
          { length: k },
          (_, j) => H / 2 + (j - (k - 1) / 2) * step,
        );
      }
      // Không đủ chỗ đối xứng: chia đều từ dưới hàng trên tới đáy cột.
      const gap = Math.max(need, (hi - top) / (k - 1));
      return Array.from({ length: k }, (_, j) => top + j * gap);
    };
    const column = (k: number, x: number, rotation: number) => {
      const ys = columnYs(
        k,
        rotation < 0 ? Math.min(H - MARGIN, corner.y - GAP) : H - MARGIN,
      );
      // Cột trái đi từ dưới lên, cột phải từ trên xuống (chiều kim đồng hồ).
      const order = rotation > 0 ? [...ys].reverse() : ys;
      for (const y of order) units.push({ x, y, rotation });
    };
    // Người bên trái: mặt quay sang phải (xoay 90°), bên phải xoay −90°, phía trên xoay 180°.
    column(L, MARGIN + half, 90);
    // Hàng trên: trục các ghế chia đều quanh giữa bàn; chừa góc trái cho nút Cài đặt và Nhật ký.
    const topLeft = 116;
    const spacing = (W - 2 * topLeft) / Math.max(1, T);
    for (let i = 0; i < T; i++) {
      const u = {
        x: cx + (i - (T - 1) / 2) * spacing,
        y: MARGIN + half,
        rotation: 180,
      };
      clampBox(u, topLeft, MARGIN);
      units.push(u);
    }
    column(R, W - MARGIN - half, -90);

    const seats: SeatPos[] = [
      {
        x: me.x + panel.w + GAP + (meW - panel.w - GAP) / 2,
        y: me.y + meH / 2,
        rotation: 0,
        scale: 1,
      },
    ];
    const panels = [{ x: me.x + 8 + panel.w / 2, y: me.y + meH / 2, scale: 1 }];
    const boxes: Rect[] = [me];
    for (const { x, y, rotation } of units) {
      seats.push({ x, y, rotation, scale: s });
      panels.push({ x, y, scale: ps });
      boxes.push(boxAt(x, y, rotation));
    }

    const reserved = [center, me, hand, corner];
    const clash = boxes
      .slice(1)
      .some(
        (b, i) =>
          reserved.some((r) => overlaps(b, r)) ||
          boxes.slice(i + 2).some((o) => overlaps(b, o)) ||
          b.x < 0 ||
          b.y < 0 ||
          b.x + b.w > W ||
          b.y + b.h > H,
      );
    if (!clash || attempt === 11) {
      return {
        compact: false,
        seats,
        panels,
        boxes,
        center,
        corner,
        mePanel: { x: 0, y: 0, w: 0, h: 0 },
        me,
        hand,
        card: { hand: handCard, cond, pile, mini: cond },
        panel,
      };
    }
  }
  throw new Error("unreachable");
}

/** Số ghế ở cột trái, hàng trên, cột phải cho `k` đối thủ. */
export function seatSplit(k: number): [number, number, number] {
  switch (k) {
    case 0:
      return [0, 0, 0];
    case 1:
      return [0, 1, 0];
    case 2:
      return [0, 2, 0];
    case 3:
      return [1, 1, 1];
    case 4:
      return [1, 2, 1];
    case 5:
      return [1, 3, 1];
    case 6:
      return [2, 2, 2];
    default:
      return [2, k - 4, 2];
  }
}

/**
 * Điện thoại xoay ngang: mọi đối thủ xếp một hàng ô trên cùng (tên, số lá, hàng lá Thể Trạng
 * thu nhỏ). Ít người thì hàng nằm giữa nút Cài đặt/Nhật ký (trái) và cụm thoại (phải), đông
 * người thì xuống dưới các nút đó để đủ rộng. Bên dưới: chồng bài bên trái, Thể Trạng của bạn ở
 * giữa, tay bài sát mép dưới, nút Kết thúc lượt ở góc dưới phải.
 */
function compactLayout(n: number, vp: Viewport): TableLayout {
  const W = vp.width;
  const H = vp.height;
  const k = Math.max(1, n - 1);
  const gap = 6;
  const btnLeft = 92;
  const btnRight = 172;
  const fitsBetween = (W - btnLeft - btnRight - gap * (k - 1)) / k >= 150;
  const bandX = fitsBetween ? btnLeft : 4;
  const bandW = fitsBetween ? W - btnLeft - btnRight : W - 8;
  const bandY = fitsBetween ? 4 : 46;
  const tileW = Math.min(230, (bandW - gap * (k - 1)) / k);
  // Ô: viền + đệm 12, dòng tên 24, hàng 4 lá vừa bề ngang ô.
  // Lá trong ô không cao quá 16% màn hình (10.5% khi hàng ô phải xuống dưới các nút) để chừa
  // chỗ cho Thể Trạng và tay bài của bạn.
  const miniCap = fitsBetween ? Math.min(70, H * 0.16) : H * 0.105;
  const miniW = Math.min(miniCap * CARD_RATIO, (tileW - 12 - 3 * 3) / 4);
  const mini = { w: miniW, h: miniW / CARD_RATIO };
  const tileH = 12 + 24 + 4 + mini.h;
  const rowW = tileW * k + gap * (k - 1);
  const x0 = bandX + (bandW - rowW) / 2;
  const tiles: Rect[] = Array.from({ length: n - 1 }, (_, i) => ({
    x: x0 + i * (tileW + gap),
    y: bandY,
    w: tileW,
    h: tileH,
  }));

  // Nút Kết thúc lượt ở góc dưới phải; tay bài nằm giữa, chừa hai bên bằng bề ngang nút.
  const btn = { w: 170, h: 46 };
  const corner = { x: W - 4 - btn.w, y: H - 4 - btn.h, w: btn.w, h: btn.h };
  const top = bandY + tileH + gap;
  const handCard = { w: 0, h: Math.min(136, Math.max(96, H * 0.34)) };
  handCard.w = handCard.h * CARD_RATIO;
  // Chừa 10px phía trên lá cho dòng trạng thái (chưa tới lượt, đã đánh 2/2…).
  const handH = handCard.h * HAND_SHOW + 10;
  // Khung tên của bạn ở góc dưới trái, đối xứng với nút Kết thúc lượt.
  const mePanel = { x: 4, y: H - 4 - 76, w: 200, h: 76 };
  const sideW = Math.max(btn.w, mePanel.w) + 4 + 8;
  const hand = { x: sideW, y: H - handH, w: W - 2 * sideW, h: handH };

  // Giữa: chồng bài bên trái, Thể Trạng của bạn chiếm phần còn lại.
  const midH = Math.max(60, hand.y - 4 - top);
  const pileH = Math.min(96, Math.max(48, midH - 18));
  const pile = { w: pileH * CARD_RATIO, h: pileH };
  const center = { x: 4, y: top, w: pile.w * 2 + 8 + 16, h: midH };
  const me = {
    x: center.x + center.w + 8,
    y: top,
    w: W - 4 - (center.x + center.w + 8),
    h: midH,
  };
  const condH = Math.min(
    110,
    (me.h - 4) / STACK_FACTOR,
    (me.w - 8) / ROW_FACTOR / CARD_RATIO,
  );
  const cond = { w: condH * CARD_RATIO, h: condH };

  const seats: SeatPos[] = [
    { x: me.x + me.w / 2, y: me.y + me.h / 2, rotation: 0, scale: 1 },
  ];
  const panels = [{ x: me.x + me.w / 2, y: me.y + 14, scale: 1 }];
  const boxes: Rect[] = [me];
  for (const t of tiles) {
    seats.push({ x: t.x + t.w / 2, y: t.y + t.h / 2, rotation: 0, scale: 1 });
    panels.push({ x: t.x + t.w / 2, y: t.y + t.h / 2, scale: 1 });
    boxes.push(t);
  }
  return {
    compact: true,
    seats,
    panels,
    boxes,
    center,
    corner,
    mePanel,
    me,
    hand,
    card: { hand: handCard, cond, pile, mini },
    panel: { w: tileW, h: tileH },
  };
}

/** Tay bài xoè quạt: vị trí từng lá (px so với tâm đáy tay bài) và góc xoay. */
export function fanLayout(
  count: number,
  cardW: number,
  hovered: number | null,
  /** Bề ngang tối đa của cả quạt: nhiều lá thì xếp sít lại. */
  maxWidth = Infinity,
  /** Tổng góc xoè tối đa (độ); điện thoại xoè hẹp hơn để lá hai đầu không văng ra ngoài. */
  spread = 40,
): { x: number; rotate: number }[] {
  const step = count > 1 ? Math.min(spread / (count - 1), 9) : 0;
  const spacing =
    count > 1
      ? Math.min(
          cardW * 0.45,
          Math.max(cardW * 0.2, (maxWidth - cardW * 1.2) / (count - 1)),
        )
      : 0;
  return Array.from({ length: count }, (_, i) => {
    const k = i - (count - 1) / 2;
    const push = hovered === null || i === hovered ? 0 : i < hovered ? -12 : 12;
    return { x: k * spacing + push, rotate: k * step };
  });
}
