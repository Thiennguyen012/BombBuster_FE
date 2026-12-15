/** Kiểu dữ liệu view của game Catan (khớp be/app/Games/Catan/Views/PlayerView.php). */

export type Resource = "BRICK" | "WOOD" | "WOOL" | "WHEAT" | "ORE";
export type Terrain =
  "HILLS" | "FOREST" | "PASTURE" | "FIELDS" | "MOUNTAINS" | "DESERT";
export type DevCard =
  "KNIGHT" | "VICTORY_POINT" | "ROAD_BUILDING" | "INVENTION" | "MONOPOLY";
export type Cards = Partial<Record<Resource, number>>;

export type CatanPhase =
  | "ROLL_ORDER"
  | "SETUP_SETTLEMENT"
  | "SETUP_ROAD"
  | "PRE_ROLL"
  | "DISCARD"
  | "MOVE_ROBBER"
  | "STEAL"
  | "MAIN"
  | "ROAD_BUILDING"
  | "PAIRED_ACTION"
  | "GAME_OVER";

export type CatanOptions = {
  vpToWin: number;
  discardLimit: number;
  friendlyRobber: boolean;
  mapMode: "VARIABLE_SPIRAL" | "RANDOM_BALANCED";
  hideBankCards: boolean;
  gameSpeed: "NORMAL" | "SLOW" | "RELAXED";
  /** BASE: bản gốc 2–4 người; EXT_5_6: mod mở rộng tới 6 người (rule 2.0 §16). */
  ruleset: CatanRuleset;
  /** Người thứ 5 vào phòng bản gốc thì tự chuyển sang mod. */
  autoExpand: boolean;
  /** Server tự tính khi bắt đầu ván (mod và ≥ 5 người); chỉ có trong state ván. */
  pairedTurns?: boolean;
};

export type CatanRuleset = "BASE" | "EXT_5_6";

export const CATAN_DEFAULT_OPTIONS: CatanOptions = {
  vpToWin: 10,
  discardLimit: 7,
  friendlyRobber: false,
  mapMode: "VARIABLE_SPIRAL",
  hideBankCards: true,
  gameSpeed: "NORMAL",
  ruleset: "BASE",
  autoExpand: true,
};

export type CatanHex = {
  id: string;
  q: number;
  r: number;
  x: number;
  y: number;
  terrain: Terrain;
  number: number | null;
};
export type CatanVertex = { id: string; x: number; y: number };
export type CatanEdge = { id: string; a: string; b: string };
export type PortType = "GENERIC_3_1" | `${Resource}_2_1`;
export type CatanPort = { edge: string; type: PortType };
export type Building = { owner: string; type: "SETTLEMENT" | "CITY" };

export type CatanPlayer = {
  id: string;
  seat: number;
  status: "ACTIVE" | "LEFT";
  handCount: number;
  devCount: number;
  devPlayed: DevCard[];
  knightsPlayed: number;
  publicVP: number;
  /** Chỉ có với chính mình hoặc khi ván đã xong. */
  vp: number | null;
  piecesLeft: { ROAD: number; SETTLEMENT: number; CITY: number };
  routeLength: number;
  stats: {
    received: number;
    stole: number;
    robbed: number;
    discarded: number;
  } | null;
};

export type TradeChatMessage = {
  seq: number;
  player: string;
  text: string;
  at: number;
};

export type TradeSession = {
  id: string;
  from: string;
  to: string;
  status: "INVITED" | "OPEN";
  expiresAt: number | null;
  /** Chỉ gửi cho 2 người trong phiên (from / to). */
  fromCards?: Cards;
  toCards?: Cards;
  fromReady?: boolean;
  toReady?: boolean;
  rev?: number;
  chat?: TradeChatMessage[];
};

export type CatanLogEntry = { seq: number; type: string } & Record<
  string,
  unknown
>;

export type OrderRollState = {
  round: number;
  contenders: string[];
  rolls: Record<string, [number, number]>;
  history: Record<string, [number, number]>[];
};

export type CatanLegal = {
  discard: number;
  /** Danh sách người chơi có thể mời giao dịch lúc này (rỗng nếu không được mời). */
  tradeWith: string[];
  /** Được bấm tung xúc xắc chọn người đi đầu trong pha ROLL_ORDER. */
  rollOrder?: boolean;
  setupVertices?: string[];
  setupEdges?: string[];
  roll?: boolean;
  robberHexes?: string[];
  stealFrom?: string[];
  roadEdges?: string[];
  roadBuildingLeft?: number;
  endTurn?: boolean;
  /** P2 kết thúc pha phụ của lượt đôi. */
  endPairedTurn?: boolean;
  trade?: boolean;
  bankRates?: Record<Resource, number>;
  build?: Record<"ROAD" | "SETTLEMENT" | "CITY" | "DEV_CARD", boolean>;
  settlementVertices?: string[];
  cityVertices?: string[];
  playDev?: DevCard[];
};

export type RankingRow = {
  playerId: string;
  vp: number;
  vpCards: number;
  status: "ACTIVE" | "LEFT";
  order: number;
};

export type CatanView = {
  gameType: "catan";
  phase: CatanPhase;
  phaseDeadline: number | null;
  serverNow: number;
  options: CatanOptions;
  you: string;
  board: {
    hexes: CatanHex[];
    vertices: CatanVertex[];
    edges: CatanEdge[];
    ports: CatanPort[];
    robberHex: string;
    /** Bàn gốc 19 ô hoặc bàn 30 ô của mod 5–6. */
    layout?: "BASE" | "EXT_5_6";
  };
  roads: Record<string, string>;
  buildings: Record<string, Building>;
  players: CatanPlayer[];
  order: string[];
  turn: {
    playerId: string;
    number: number;
    rolled: boolean;
    dice: [number, number] | null;
    playedDev: boolean;
    tradeExtended: boolean;
    /** Lượt đôi (mod 5–6): P1 tung xúc xắc, P2 chỉ có pha hành động. Lượt đơn thì p2 = null. */
    p1?: string | null;
    p2?: string | null;
    segment?: "P1" | "P2";
  };
  bank:
    | { hidden: true; total: number; empty: Resource[] }
    | { hidden: false; total: number; cards: Record<Resource, number> };
  devDeckCount: number;
  awards: { longestRoute: string | null; largestArmy: string | null };
  pendingDiscards: Record<string, number>;
  stealCandidates: string[];
  roadBuilding: { left: number; return: string } | null;
  trade: TradeSession | null;
  setup: { index: number; total: number; lastVertex: string | null };
  orderRoll?: OrderRollState | null;
  lastOrderRoll?: {
    seq: number;
    player: string;
    dice: [number, number];
  } | null;
  me: {
    hand: Record<Resource, number>;
    devCards: DevCard[];
    devBought: DevCard[];
    ports: string[];
  } | null;
  legal: CatanLegal | null;
  log: CatanLogEntry[];
  notices: CatanLogEntry[];
  rolls: Record<string, number>;
  winnerId: string | null;
  ranking: RankingRow[] | null;
  finished: boolean;
};
