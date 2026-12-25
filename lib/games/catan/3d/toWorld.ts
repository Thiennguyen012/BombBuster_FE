import { TRAY } from "./dice";
import type {
  Building,
  CatanEdge,
  CatanHex,
  CatanPort,
  CatanVertex,
  CatanView,
} from "../types";

/**
 * Chuyển hình học 2D của bàn (core_rule §3: toạ độ pixel của hex/vertex do BE sinh, đơn vị = cạnh ô,
 * ô đầu nhọn) sang toạ độ thế giới 3D. Không tự tính lại vị trí: x → x, y → z, mặt ô ở độ cao TILE_TOP.
 */

/** Mặt trên của ô đất (đơn vị thế giới). */
export const TILE_TOP = 0.35;
/** Mặt nền cát giữa các ô (lộ ra thành đường viền giữa hai ô, giống viền kem của bản 2D). */
export const GROUND_TOP = 0.24;
/** Mặt nước tĩnh. */
export const SEA_LEVEL = 0;
/** Bán kính mặt ô (đỉnh tới tâm), nhỏ hơn 1 một chút để lộ viền cát giữa các ô. */
export const PLATE_R = 0.95;
/** Vertex nằm trên ô khi cách tâm ô đúng 1 cạnh (giống robber.ts / StealPicker). */
export const ON_HEX = 1.05;
const SQRT3 = Math.sqrt(3);

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];

export const toWorld = (x: number, y: number, h = TILE_TOP): Vec3 => [x, h, y];

/** Góc thứ i (0..5) của ô đầu nhọn tâm (cx, cy), cùng công thức với HexMap 2D. */
export function hexCorner(cx: number, cy: number, i: number, r = 1): Vec2 {
  const a = ((60 * i - 30) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

/** Cạnh i của ô nằm giữa góc i và góc i+1; pháp tuyến hướng ra ngoài có góc 60·i độ. */
export function sideNormal(i: number): Vec2 {
  const a = (60 * i * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a)];
}

export type CoastSide = { hex: CatanHex; side: number };

export type PortPlacement = {
  port: CatanPort;
  a: CatanVertex;
  b: CatanVertex;
  /** Ô đất chứa cạnh cảng. */
  hex: CatanHex;
  mid: Vec2;
  /** Hướng ra biển (đơn vị). */
  out: Vec2;
  /** Chỗ thuyền neo. */
  boat: Vec2;
};

export type BoardGeometry = {
  hexes: CatanHex[];
  hex: Map<string, CatanHex>;
  vertex: Map<string, CatanVertex>;
  edge: Map<string, CatanEdge>;
  /** Khung bao các ô (kể cả góc ô). */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  center: Vec2;
  halfW: number;
  halfD: number;
  coast: CoastSide[];
  ports: PortPlacement[];
  /** Chỗ đặt khay xúc xắc trên mặt biển (phía trước, bên phải). */
  tray: Vec2;
};

const near = (ax: number, ay: number, bx: number, by: number, d: number) =>
  Math.hypot(ax - bx, ay - by) < d;

/** Các cạnh ô giáp biển (không có ô nào ở phía bên kia). */
export function coastSides(hexes: readonly CatanHex[]): CoastSide[] {
  const out: CoastSide[] = [];
  for (const hex of hexes) {
    for (let side = 0; side < 6; side++) {
      const [nx, ny] = sideNormal(side);
      const ox = hex.x + nx * SQRT3;
      const oy = hex.y + ny * SQRT3;
      if (!hexes.some((h) => near(h.x, h.y, ox, oy, 0.2)))
        out.push({ hex, side });
    }
  }
  return out;
}

/** Các ô có vertex này làm góc (1–3 ô). */
export function hexesOfVertex(
  hexes: readonly CatanHex[],
  v: { x: number; y: number },
): CatanHex[] {
  return hexes.filter((h) => near(h.x, h.y, v.x, v.y, ON_HEX));
}

/** Các vertex là góc của ô. */
export function verticesOfHex(
  vertices: readonly CatanVertex[],
  hex: { x: number; y: number },
): CatanVertex[] {
  return vertices.filter((v) => near(hex.x, hex.y, v.x, v.y, ON_HEX));
}

/** Công trình quanh một ô (theo thứ tự góc trong danh sách vertex). */
export function buildingsAround(
  view: Pick<CatanView, "board" | "buildings">,
  hexId: string,
): { vertex: string; building: Building }[] {
  const hex = view.board.hexes.find((h) => h.id === hexId);
  if (!hex) return [];
  return verticesOfHex(view.board.vertices, hex)
    .filter((v) => view.buildings[v.id])
    .map((v) => ({ vertex: v.id, building: view.buildings[v.id] }));
}

export function portPlacement(
  hexes: readonly CatanHex[],
  vertex: Map<string, CatanVertex>,
  edge: Map<string, CatanEdge>,
  port: CatanPort,
): PortPlacement | null {
  const e = edge.get(port.edge);
  const a = e && vertex.get(e.a);
  const b = e && vertex.get(e.b);
  if (!a || !b) return null;
  const mid: Vec2 = [(a.x + b.x) / 2, (a.y + b.y) / 2];
  // Cạnh ven biển chỉ thuộc một ô: ô có cả hai đầu cạnh làm góc.
  const hex = hexes.find(
    (h) => near(h.x, h.y, a.x, a.y, ON_HEX) && near(h.x, h.y, b.x, b.y, ON_HEX),
  );
  if (!hex) return null;
  const dx = mid[0] - hex.x;
  const dy = mid[1] - hex.y;
  const len = Math.hypot(dx, dy) || 1;
  const out: Vec2 = [dx / len, dy / len];
  return {
    port,
    a,
    b,
    hex,
    mid,
    out,
    boat: [mid[0] + out[0] * 0.95, mid[1] + out[1] * 0.95],
  };
}

/**
 * Chỗ đặt khay xúc xắc: điểm biển phía sau đảo (phía trên màn hình, chỗ biển trống, không bị các
 * khung HUD che), gần giữa, cách mọi ô ≥ 2 và mọi thuyền ≥ 1.3.
 */
/** Khay xúc xắc nằm phía sau đảo (xa camera) nên phóng to cho dễ nhìn; hơi xoay quanh trục đứng. */
export const TRAY_SCALE = 1.5;
export const TRAY_YAW = -0.08;
/** Bãi cát dưới khay (toạ độ trong khay): elip bán trục x, z ở mặt trên, chân loe rộng ×1.3. */
export const TRAY_SAND = { x: TRAY.w + 0.24, z: TRAY.d + 0.26, flare: 1.3 };
/** Vài tảng đá quanh bãi cát (toạ độ trong khay: x, z, cỡ; khối đá dẹt dài ×1.3 theo x). */
export const TRAY_ROCKS: readonly (readonly [number, number, number])[] = [
  [-0.95, 0.42, 0.11],
  [-0.82, 0.55, 0.07],
  [0.98, -0.38, 0.13],
  [0.86, -0.52, 0.08],
  [0.35, -0.68, 0.07],
];
/** Khoảng trống (toạ độ thế giới) từ tâm thuyền tới mép cát / đá: nửa thân ~0.32 + chút nước. */
const BOAT_ROOM = 0.6;

/**
 * Thuyền ở `boat` có tránh được bãi cát và đá của khay đặt tại (x, z) không. Bãi cát xét ở ngang
 * mặt nước (rộng hơn mặt trên ~10%), mỗi tảng đá xét riêng, để thân thuyền không lẹm vào.
 */
export function trayClearOf(boat: Vec2, x: number, z: number): boolean {
  const c = Math.cos(TRAY_YAW);
  const s = Math.sin(TRAY_YAW);
  const dx = (boat[0] - x) / TRAY_SCALE;
  const dz = (boat[1] - z) / TRAY_SCALE;
  const lx = c * dx - s * dz;
  const lz = s * dx + c * dz;
  const room = BOAT_ROOM / TRAY_SCALE;
  const ax = TRAY_SAND.x * 1.1 + room;
  const az = TRAY_SAND.z * 1.1 + room;
  if ((lx / ax) ** 2 + (lz / az) ** 2 < 1) return false;
  return TRAY_ROCKS.every(
    ([rx, rz, size]) => Math.hypot(lx - rx, lz - rz) >= size * 1.3 + room,
  );
}

/**
 * Chỗ đặt khay: ngoài khơi phía sau đảo, cách các ô đủ xa và không chạm thuyền cảng nào.
 * Ưu tiên sát chỗ quen (giữa, cách mép đảo 1.2); nếu thuyền chắn thì lùi ra xa hoặc lệch sang bên.
 */
export function trayPlacement(
  hexes: readonly CatanHex[],
  boats: readonly Vec2[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): Vec2 {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const idealZ = bounds.minZ - 1.2;
  let best: Vec2 = [cx, idealZ];
  let bestScore = -Infinity;
  for (let i = 0; bounds.minX + i * 0.1 <= bounds.maxX + 0.01; i++) {
    const x = bounds.minX + i * 0.1;
    for (let j = 0; bounds.minZ - 3 + j * 0.1 <= cz; j++) {
      const z = bounds.minZ - 3 + j * 0.1;
      if (hexes.some((h) => near(h.x, h.y, x, z, 2.35))) continue;
      if (!boats.every((b) => trayClearOf(b, x, z))) continue;
      const score = -Math.abs(z - idealZ) * 2 - Math.abs(x - cx) * 0.9;
      if (score > bestScore) {
        bestScore = score;
        best = [x, z];
      }
    }
  }
  return best;
}

export function boardGeometry(board: CatanView["board"]): BoardGeometry {
  const hexes = board.hexes;
  const hex = new Map(hexes.map((h) => [h.id, h]));
  const vertex = new Map(board.vertices.map((v) => [v.id, v]));
  const edge = new Map(board.edges.map((e) => [e.id, e]));
  const xs = hexes.map((h) => h.x);
  const ys = hexes.map((h) => h.y);
  const minX = Math.min(...xs) - SQRT3 / 2;
  const maxX = Math.max(...xs) + SQRT3 / 2;
  const minZ = Math.min(...ys) - 1;
  const maxZ = Math.max(...ys) + 1;
  const ports = board.ports
    .map((p) => portPlacement(hexes, vertex, edge, p))
    .filter((p): p is PortPlacement => !!p);
  const bounds = { minX, maxX, minZ, maxZ };
  return {
    hexes,
    hex,
    vertex,
    edge,
    ...bounds,
    center: [(minX + maxX) / 2, (minZ + maxZ) / 2],
    halfW: (maxX - minX) / 2,
    halfD: (maxZ - minZ) / 2,
    coast: coastSides(hexes),
    ports,
    tray: trayPlacement(
      hexes,
      ports.map((p) => p.boat),
      bounds,
    ),
  };
}

/** Hai đầu của cạnh (toạ độ bàn), null nếu id không có. */
export function edgeEnds(
  geo: Pick<BoardGeometry, "edge" | "vertex">,
  id: string,
): [CatanVertex, CatanVertex] | null {
  const e = geo.edge.get(id);
  const a = e && geo.vertex.get(e.a);
  const b = e && geo.vertex.get(e.b);
  return a && b ? [a, b] : null;
}

/** Tâm và góc xoay (quanh trục Y, radian) của một cạnh trong không gian 3D. */
export function edgePose(
  geo: Pick<BoardGeometry, "edge" | "vertex">,
  id: string,
  h = TILE_TOP,
): { pos: Vec3; rotY: number; length: number } | null {
  const ends = edgeEnds(geo, id);
  if (!ends) return null;
  const [a, b] = ends;
  return {
    pos: [(a.x + b.x) / 2, h, (a.y + b.y) / 2],
    rotY: -Math.atan2(b.y - a.y, b.x - a.x),
    length: Math.hypot(b.x - a.x, b.y - a.y),
  };
}

/** Xác suất ra số của ô: số chấm / 36. */
export const rollChance = (n: number | null) =>
  n === null ? 0 : (6 - Math.abs(7 - n)) / 36;
