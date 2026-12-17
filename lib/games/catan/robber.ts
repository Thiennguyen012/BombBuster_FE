import type { CatanView } from "./types";

/** Đỉnh nằm trên ô lục giác (khoảng cách tới tâm ô = 1 cạnh, đơn vị toạ độ của bàn). */
const ON_HEX = 1.05;

/** Mức ảnh hưởng của một công trình khi ô bị chặn: làng 1, thành phố 2. */
const WEIGHT = { SETTLEMENT: 1, CITY: 2 } as const;

type HexImpact = {
  hex: string;
  mine: number;
  /** Mức ảnh hưởng theo từng đối thủ có công trình trên ô. */
  others: Map<string, number>;
};

const pick = <T>(items: T[], rng: () => number): T =>
  items[Math.min(items.length - 1, Math.floor(rng() * items.length))];

/** Ô sa mạc của bàn (null nếu không có). */
export function desertHex(view: CatanView): string | null {
  return view.board.hexes.find((h) => h.terrain === "DESERT")?.id ?? null;
}

function impacts(view: CatanView, hexIds: string[]): HexImpact[] {
  const byId = new Map(view.board.hexes.map((h) => [h.id, h]));
  return hexIds.map((id) => {
    const hex = byId.get(id);
    if (!hex) throw new Error(`Unknown hex ${id}`);
    const result: HexImpact = { hex: id, mine: 0, others: new Map() };
    for (const v of view.board.vertices) {
      const building = view.buildings[v.id];
      if (!building || Math.hypot(v.x - hex.x, v.y - hex.y) >= ON_HEX) continue;
      const w = WEIGHT[building.type] ?? 1;
      if (building.owner === view.you) result.mine += w;
      else
        result.others.set(
          building.owner,
          (result.others.get(building.owner) ?? 0) + w,
        );
    }
    return result;
  });
}

/**
 * Chọn ô đặt Kẻ cướp ngẫu nhiên trong các ô hợp lệ:
 * 1. Không đặt vào ô có nhà của mình. Trong các ô còn lại, chọn ngẫu nhiên đều một đối thủ
 *    (không ưu tiên ai nhiều tài nguyên hơn) rồi chọn ngẫu nhiên một ô chạm vào người đó.
 * 2. Không ô nào chạm đối thủ: chọn ngẫu nhiên một ô không có nhà của mình.
 * 3. Ô nào cũng có nhà của mình: chọn ô mà đối thủ bị ảnh hưởng nhiều hơn mình nhất.
 * Lỗi bất kỳ hoặc không có ô hợp lệ: về ô sa mạc.
 */
export function pickRandomRobberHex(
  view: CatanView,
  rng: () => number = Math.random,
): string | null {
  const desert = desertHex(view);
  try {
    const legal = view.legal?.robberHexes ?? [];
    if (legal.length === 0) return desert;
    const all = impacts(view, legal);

    const free = all.filter((h) => h.mine === 0);
    const opponents = [...new Set(free.flatMap((h) => [...h.others.keys()]))];
    if (opponents.length > 0) {
      const victim = pick(opponents, rng);
      return pick(
        free.filter((h) => h.others.has(victim)),
        rng,
      ).hex;
    }
    if (free.length > 0) return pick(free, rng).hex;

    const score = (h: HexImpact) =>
      [...h.others.values()].reduce((a, b) => a + b, 0) - h.mine;
    const best = Math.max(...all.map(score));
    return pick(
      all.filter((h) => score(h) === best),
      rng,
    ).hex;
  } catch {
    return desert;
  }
}
