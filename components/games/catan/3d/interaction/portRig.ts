import { Vector3 } from "three";

/**
 * Hiệu ứng camera bay tới cảng khi mở hộp đổi ở cảng (bàn 3D): các hằng số và phép tính thuần.
 * Đơn vị: bán kính ô = 1 (như toạ độ thế giới của bàn).
 */

/** Cảng đang được camera nhắm tới: vị trí thuyền và hướng từ bờ ra biển (đơn vị, mặt XZ). */
export type PortFocus = {
  key: string;
  boat: readonly [number, number];
  out: readonly [number, number];
};

export const PORT_FLY_MS = 1300;
export const PORT_BACK_MS = 1100;
/** Giảm chuyển động: thay đường bay bằng mờ dần qua màu tối. */
export const PORT_FADE_MS = 300;
/** Độ nâng thêm của camera ở giữa đường bay (vòng cung). */
export const PORT_ARC = 1.2;

export const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

/** Màn hình nhỏ (điện thoại xoay ngang): hộp đổi chiếm ~46% bề ngang, camera lùi xa hơn 15%. */
export function isCompact(width: number, height: number) {
  return width < 700 || height <= 540;
}

/**
 * Phần bề ngang canvas bị hộp đổi che (bên phải), tính cả lề. Hộp rộng min(420px, 40vw) + lề 2%,
 * màn hình nhỏ thì 46%. `viewportW` là bề ngang cửa sổ (hộp đặt theo cửa sổ), `canvasW` của canvas.
 */
export function panelFraction(
  viewportW: number,
  canvasW: number,
  compact: boolean,
) {
  if (canvasW <= 0) return 0;
  const px = compact
    ? viewportW * 0.46
    : Math.min(420, viewportW * 0.4) + viewportW * 0.02;
  return Math.min(0.6, px / canvasW);
}

/**
 * Vị trí camera và điểm nhìn khi dừng ở cảng: camera đứng ngoài khơi, chếch sang một bên, nhìn chéo
 * vào thuyền với bờ đảo phía sau. `scale` > 1 thì lùi xa hơn (màn hình nhỏ). `avoid`: điểm cần tránh
 * (khay xúc xắc nổi trên biển): chếch sang phía xa điểm đó hơn để nó không chắn trước ống kính.
 */
export function portPose(
  f: PortFocus,
  scale: number,
  outPos: Vector3,
  outLook: Vector3,
  outSide?: Vector3,
  avoid?: readonly [number, number] | null,
) {
  const [bx, bz] = f.boat;
  const [dx, dz] = f.out;
  let sx = -dz;
  let sz = dx;
  const at = (k: number) => [
    bx + (dx * 2.6 + sx * 1.3 * k) * scale,
    bz + (dz * 2.6 + sz * 1.3 * k) * scale,
  ];
  if (avoid) {
    const [px, pz] = at(1);
    const [qx, qz] = at(-1);
    if (
      Math.hypot(qx - avoid[0], qz - avoid[1]) >
      Math.hypot(px - avoid[0], pz - avoid[1])
    ) {
      sx = -sx;
      sz = -sz;
    }
  }
  const [cx, cz] = at(1);
  outPos.set(cx, 1.55 * scale, cz);
  outLook.set(bx - dx * 0.35, 0.45, bz - dz * 0.35);
  outSide?.set(sx, 0, sz);
}
