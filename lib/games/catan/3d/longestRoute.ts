import type { Building, CatanEdge } from "../types";

/**
 * Các cạnh của trail dài nhất của một người, chỉ để tô sáng trên bàn 3D (server vẫn là nơi tính
 * danh hiệu). Cách đếm theo core_rule §10.2: không đi lại một cạnh, được qua lại một vertex,
 * không đi xuyên vertex có công trình của đối thủ (được dừng ở đó).
 */
export function longestTrail(
  edges: readonly CatanEdge[],
  roads: Record<string, string>,
  buildings: Record<string, Building>,
  player: string,
): string[] {
  const mine = edges.filter((e) => roads[e.id] === player);
  if (mine.length === 0) return [];
  const byVertex = new Map<string, CatanEdge[]>();
  for (const e of mine) {
    for (const v of [e.a, e.b]) {
      const list = byVertex.get(v) ?? [];
      list.push(e);
      byVertex.set(v, list);
    }
  }
  const blocked = (v: string) => {
    const b = buildings[v];
    return !!b && b.owner !== player;
  };

  let best: string[] = [];
  const used = new Set<string>();
  const path: string[] = [];
  const walk = (at: string) => {
    if (path.length > best.length) best = [...path];
    for (const e of byVertex.get(at) ?? []) {
      if (used.has(e.id)) continue;
      const next = e.a === at ? e.b : e.a;
      used.add(e.id);
      path.push(e.id);
      if (blocked(next)) {
        if (path.length > best.length) best = [...path];
      } else walk(next);
      path.pop();
      used.delete(e.id);
    }
  };
  for (const v of byVertex.keys()) walk(v);
  return best;
}
