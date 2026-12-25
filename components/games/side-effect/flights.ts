/**
 * Hoạt ảnh lá bay (FLIP): tạo ảnh tạm ở vị trí đầu, transform tới vị trí cuối rồi xoá.
 * Thao tác DOM trực tiếp trong một lớp phủ cố định, không qua state React.
 */

export type Box = { left: number; top: number; width: number; height: number };

export const FLY_MS = 350;

const reducedMotion = () =>
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Khung cỡ một lá (w×h) đặt giữa `box`. */
export function cardBoxAt(box: Box, w: number, h: number): Box {
  return {
    left: box.left + box.width / 2 - w / 2,
    top: box.top + box.height / 2 - h / 2,
    width: w,
    height: h,
  };
}

export function rectOf(el: Element | null | undefined): Box | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

export function flyCard(
  layer: HTMLElement | null,
  src: string,
  from: Box | null,
  to: Box | null,
  { delay = 0, duration = FLY_MS }: { delay?: number; duration?: number } = {},
) {
  if (!layer || !from || !to || reducedMotion()) return;
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.className = "se-flyer";
  img.style.left = `${from.left}px`;
  img.style.top = `${from.top}px`;
  img.style.width = `${from.width}px`;
  img.style.height = `${from.height}px`;
  img.style.opacity = "0";
  layer.appendChild(img);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const scale = to.width / from.width;
  // Đọc layout để trình duyệt ghi nhận vị trí đầu trước khi đổi transform.
  void img.offsetWidth;
  img.style.transition = `transform ${duration}ms cubic-bezier(.2,.8,.2,1) ${delay}ms, opacity 80ms linear ${delay}ms`;
  img.style.opacity = "1";
  img.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
  window.setTimeout(() => img.remove(), delay + duration + 60);
}
