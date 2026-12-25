import type { CatanHex } from "../types";

/** FNV-1a 32 bit: cùng chuỗi cho cùng số ở mọi trình duyệt. */
export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Bộ sinh số giả ngẫu nhiên có seed (mulberry32), trả về số trong [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Seed của ván: lấy từ bố cục bàn (id, địa hình, số của từng ô). Mọi người trong cùng ván
 * có cùng bàn nên cùng seed, không cần thêm trường nào từ server.
 */
export function boardSeed(hexes: readonly CatanHex[]): number {
  return hashString(
    hexes.map((h) => `${h.id}:${h.terrain}:${h.number ?? 0}`).join("|"),
  );
}

/** Bộ sinh riêng của một ô: cố định theo seed của ván + id ô. */
export function tileRng(seed: number, id: string): () => number {
  return mulberry32((seed ^ hashString(id)) >>> 0);
}

export const between = (rng: () => number, min: number, max: number) =>
  min + (max - min) * rng();
