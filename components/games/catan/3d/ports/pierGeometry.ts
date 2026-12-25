import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Matrix4,
  RepeatWrapping,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PortPlacement } from "../../../../../lib/games/catan/3d/toWorld";
import { GROUND_TOP } from "../../../../../lib/games/catan/3d/toWorld";
import { hashString, mulberry32 } from "../../../../../lib/games/catan/3d/rng";

/**
 * Cầu tàu gỗ của cảng: hai lối ván từ hai đỉnh cảng chạy xuống một bến nhỏ trên cọc. Mọi thanh gỗ
 * gộp thành một khối (một lần vẽ mỗi cảng), tô màu theo đỉnh và phủ chung một texture vân gỗ; mỗi
 * thanh lấy một vùng vân khác nhau nên không thanh nào giống thanh nào.
 */

/**
 * Đầu lối ván (toạ độ cục bộ của cạnh cảng: u dọc bờ tính từ giữa cạnh, v ra biển, y thế giới):
 * ngoài vùng quân đường / nhà, thấp hơn mặt ô.
 */
export const PIER_START = { u: 0.32, v: 0.1, y: GROUND_TOP - 0.025 } as const;

/** Một chu kỳ texture vân gỗ ứng với bao nhiêu đơn vị thế giới (dọc thớ / ngang thớ). */
const GRAIN_U = 0.35;
const GRAIN_V = 0.085;

const W = 512;
const H = 128;

/**
 * Texture vân gỗ (xám ấm, nhân với màu từng thanh): vòng năm uốn lượn theo thớ, vài mắt gỗ làm vân
 * cong quanh, thêm sợi gỗ mảnh. Lặp liền mạch theo cả hai chiều.
 */
export function woodGrainTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const img = ctx.createImageData(W, H);
    const rnd = mulberry32(7331);
    const knots = Array.from({ length: 5 }, () => ({
      x: rnd(),
      y: rnd(),
      r: 0.018 + rnd() * 0.025,
    }));
    // Sợi gỗ: nhiễu theo hàng (đổi chậm dọc thớ).
    const fiber = Array.from({ length: H }, () => rnd());
    const TAU = Math.PI * 2;
    for (let py = 0; py < H; py++) {
      const ny = py / H;
      for (let px = 0; px < W; px++) {
        const nx = px / W;
        let d =
          ny * 7 +
          0.22 * Math.sin(nx * TAU * 2 + Math.sin(ny * TAU) * 0.8) +
          0.09 * Math.sin(nx * TAU * 5 + ny * TAU * 2);
        let knot = 0;
        for (const k of knots) {
          let dx = Math.abs(nx - k.x);
          dx = Math.min(dx, 1 - dx) * (W / H);
          let dy = Math.abs(ny - k.y);
          dy = Math.min(dy, 1 - dy);
          const q = (dx * dx) / 4 + dy * dy;
          const f = (k.r * k.r) / (q + k.r * k.r);
          d += f * 1.6 * Math.sign(ny - k.y || 1);
          knot = Math.max(knot, f);
        }
        const ring = d - Math.floor(d);
        // Vạch vân sẫm, mép trước sắc, phai dần về sau (giống vòng gỗ sớm / muộn).
        const line = Math.pow(Math.max(0, 1 - ring * 3.2), 2.2) * 0.85;
        const fib = (fiber[py] - 0.5) * 0.09;
        const v = Math.max(
          0.45,
          0.95 - line * 0.42 + fib - Math.max(0, knot - 0.55) * 0.5,
        );
        const i = (py * W + px) * 4;
        img.data[i] = 255 * v;
        img.data[i + 1] = 244 * v;
        img.data[i + 2] = 226 * v;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

const C = {
  deck: "#bb8b5c",
  slat: "#b4845a",
  beam: "#7a4f30",
  pile: "#6a4429",
  rope: "#d6c193",
};

type Part = BufferGeometry;

/** Toạ độ texture theo mặt hộp: mặt trên / dưới và hai mạn dài chạy dọc thớ (trục x của hộp). */
function boxUV(g: BufferGeometry, ou: number, ov: number) {
  const pos = g.getAttribute("position");
  const nor = g.getAttribute("normal");
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = Math.abs(nor.getY(i));
    const nx = Math.abs(nor.getX(i));
    uv[i * 2] = (nx > 0.5 ? z * 0.3 : x) / GRAIN_U + ou;
    uv[i * 2 + 1] = (ny > 0.5 ? z : y) / GRAIN_V + ov;
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
}

/** Toạ độ texture cho cọc tròn: thớ chạy dọc thân cọc. */
function poleUV(g: BufferGeometry, ou: number, ov: number) {
  const pos = g.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    uv[i * 2] = pos.getY(i) / GRAIN_U + ou;
    uv[i * 2 + 1] = (a / (Math.PI * 2)) * 0.6 + ov;
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
}

function paint(g: BufferGeometry, color: Color) {
  const n = g.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([color.r, color.g, color.b], i * 3);
  g.setAttribute("color", new BufferAttribute(col, 3));
}

/** Dựng hình học cầu tàu (toạ độ thế giới) cho một cảng. */
export function pierGeometry(place: PortPlacement): BufferGeometry {
  const rnd = mulberry32(hashString(`pier:${place.port.edge}`));
  const parts: Part[] = [];
  const UP = new Vector3(0, 1, 0);
  // Hệ trục cục bộ: v = hướng ra biển, u = dọc bờ (u = up × v để hệ trục thuận).
  const V = new Vector3(place.out[0], 0, place.out[1]).normalize();
  const U = new Vector3().crossVectors(UP, V).normalize();
  const O = new Vector3(place.mid[0], 0, place.mid[1]);
  const at = (u: number, y: number, v: number) =>
    O.clone().addScaledVector(U, u).addScaledVector(V, v).setY(y);
  const tint = (hex: string, k = 0.07) => {
    const c = new Color(hex);
    return c.multiplyScalar(1 + (rnd() - 0.5) * 2 * k);
  };
  const m4 = new Matrix4();
  const z = new Vector3();

  /** Hộp dài `len` theo trục `x`, dày `th` theo `y`, rộng `wid` theo x × y, tâm `c`. */
  const box = (
    c: Vector3,
    x: Vector3,
    y: Vector3,
    len: number,
    th: number,
    wid: number,
    color: Color,
  ) => {
    const g = new BoxGeometry(len, th, wid).toNonIndexed();
    boxUV(g, rnd(), rnd());
    z.crossVectors(x, y).normalize();
    m4.makeBasis(x, y, z).setPosition(c);
    g.applyMatrix4(m4);
    paint(g, color);
    parts.push(g);
  };

  /** Cọc tròn đứng từ `y0` tới `y1`. */
  const pole = (
    p: Vector3,
    r: number,
    y0: number,
    y1: number,
    color: Color,
  ) => {
    const g = new CylinderGeometry(r, r * 1.08, y1 - y0, 7).toNonIndexed();
    poleUV(g, rnd(), rnd());
    g.translate(p.x, (y0 + y1) / 2, p.z);
    paint(g, color);
    parts.push(g);
  };

  /** Vòng dây quấn quanh cọc. */
  const band = (p: Vector3, r: number, y: number) => {
    const g = new CylinderGeometry(r, r, 0.014, 8).toNonIndexed();
    poleUV(g, rnd(), rnd());
    g.translate(p.x, y, p.z);
    paint(g, new Color(C.rope));
    parts.push(g);
  };

  // ---- Bến: 5 tấm ván dọc bờ, 3 dầm đỡ, 4 cọc góc (2 cọc ngoài cao làm cọc buộc thuyền). ----
  const DECK = 0.14;
  const V0 = 0.46;
  const V1 = 0.72;
  const HALF = 0.18;
  const BOARDS = 5;
  const pitch = (V1 - V0) / BOARDS;
  for (let i = 0; i < BOARDS; i++) {
    const v = V0 + pitch * (i + 0.5);
    const c = at((rnd() - 0.5) * 0.012, DECK - 0.008, v);
    box(c, U, UP, HALF * 2 + 0.02, 0.016, pitch - 0.006, tint(C.deck));
  }
  for (const u of [-HALF + 0.02, 0, HALF - 0.02]) {
    const c = at(u, DECK - 0.016 - 0.011, (V0 + V1) / 2);
    box(c, V, UP, V1 - V0 + 0.01, 0.022, 0.018, tint(C.beam, 0.04));
  }
  for (const [u, v, top] of [
    [-HALF + 0.01, V0 + 0.012, DECK + 0.02],
    [HALF - 0.01, V0 + 0.012, DECK + 0.02],
    [-HALF + 0.01, V1 - 0.012, DECK + 0.06],
    [HALF - 0.01, V1 - 0.012, DECK + 0.06],
  ]) {
    const p = at(u, 0, v);
    pole(p, 0.017, -0.35, top, tint(C.pile, 0.05));
    if (top > DECK + 0.04) band(p, 0.0195, DECK + 0.03);
  }
  // Cuộn dây thừng trên sàn bến.
  {
    const g = new TorusGeometry(0.022, 0.0065, 5, 12).toNonIndexed();
    g.rotateX(Math.PI / 2);
    poleUV(g, rnd(), rnd());
    const p = at(HALF - 0.07, DECK + 0.006, V1 - 0.06);
    g.translate(p.x, p.y, p.z);
    paint(g, new Color(C.rope));
    parts.push(g);
  }

  // ---- Hai lối ván từ phía hai đỉnh cảng xuống bến. ----
  // Đầu lối ván tựa vào vách bờ, ngoài chỗ đặt quân: quân đường nằm dọc cạnh bờ (rộng ±0,05) và
  // nhà / thành phố ở hai đỉnh (bán kính ~0,14) không bao giờ đè lên cầu.
  for (const s of [-1, 1]) {
    const p0 = at(s * PIER_START.u, PIER_START.y, PIER_START.v);
    const p1 = at(s * 0.12, DECK, V0 + 0.01);
    const dir = new Vector3().subVectors(p1, p0);
    const len = dir.length();
    dir.normalize();
    const side = new Vector3().crossVectors(dir, UP).normalize();
    const up = new Vector3().crossVectors(side, dir).normalize();
    // Phía ngoài (xa lối ván kia) để đặt tay vịn.
    const outer = side.clone().multiplyScalar(side.dot(U) * s > 0 ? 1 : -1);
    const along = (t: number, lift: number, off = 0) =>
      p0
        .clone()
        .addScaledVector(dir, t * len)
        .addScaledVector(up, lift)
        .addScaledVector(outer, off);
    const flat = new Vector3(dir.x, 0, dir.z).normalize();

    // Thanh ngang: đều nhau, có khe hở, lệch rất nhẹ cho có vẻ đóng tay.
    const n = Math.max(6, Math.round(len / 0.05));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const yaw = (rnd() - 0.5) * 0.04;
      const x = side.clone().applyAxisAngle(up, yaw).normalize();
      const c = along(t, -0.006 + (rnd() - 0.5) * 0.002);
      box(c, x, up, 0.1, 0.012, (len / n) * 0.82, tint(C.slat));
    }
    // Hai dầm dọc dưới thanh ngang.
    for (const off of [-0.038, 0.038]) {
      const c = along(0.5, -0.012 - 0.011, off);
      box(c, dir, up, len + 0.02, 0.022, 0.012, tint(C.beam, 0.04));
    }
    // Đầu bờ: xà ngang trên cặp cọc cắm vào vách cát; giữa lối ván thêm một cặp cọc nữa.
    const cap = along(0.04, -0.012 - 0.022 - 0.008);
    box(cap, side, UP, 0.12, 0.016, 0.03, tint(C.beam, 0.04));
    for (const [t, y] of [
      [0.04, cap.y - 0.008],
      [0.6, along(0.6, -0.034).y],
    ]) {
      for (const off of [-0.038, 0.038]) {
        const p = along(t, 0, off);
        pole(p, 0.011, -0.35, y, tint(C.pile, 0.05));
      }
    }
    // Tay vịn phía ngoài: 3 trụ nhỏ và một thanh vịn.
    const RAIL_H = 0.075;
    for (const t of [0.1, 0.5, 0.9]) {
      const c = along(t, RAIL_H / 2 - 0.004, 0.047);
      box(c, UP, flat, RAIL_H, 0.012, 0.012, tint(C.beam, 0.04));
    }
    box(
      along(0.5, RAIL_H, 0.047),
      dir,
      up,
      len * 0.84,
      0.012,
      0.016,
      tint(C.slat),
    );
  }

  const merged = mergeGeometries(parts, false) ?? new BufferGeometry();
  parts.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}
