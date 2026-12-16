export type WireColor = "blue" | "red" | "yellow";

export type WireState = "hidden" | "info" | "cut" | "revealedRed";

export type SlotRef = {
  playerId: string;
  standIndex: number;
  slotIndex: number;
};

export type ProjectedSlot = {
  slotIndex: number;
  state: WireState;
  color?: WireColor;
  value?: number | string;
  sortKey?: number;
  infoToken?: number | string;
};

export type ProjectedPlayer = {
  id: string;
  isCaptain: boolean;
  personalEquipmentUsed: boolean;
  stands: ProjectedSlot[][];
};

export type BoardMarker = {
  color: string;
  position: number;
  known: boolean;
};

export type EquipmentSlot = {
  id: string;
  unlockValue: number | null;
  status: string;
};

export type DetonatorDial = {
  index: number;
  skullIndex: number;
};

export type BoardProjection = {
  markers: BoardMarker[];
  validation: number[];
  equipment: EquipmentSlot[];
  dial: DetonatorDial;
};

export type LegalActions = {
  revealPendingCut?: boolean;
  placeInitialInfo?: Array<{ standIndex: number; slotIndex: number }>;
  detectorChoices?: Array<{ standIndex: number; slotIndex: number }>;
  dualClaims?: Array<number | string>;
  soloClaims?: Array<number | string>;
  revealRed?: boolean;
  doubleDetector?: boolean;
};

export type GameStatus = "setup" | "playing" | "won" | "lost";

export type GameProjection = {
  status: GameStatus;
  turnTransition?: {
    until: number;
    serverTime: number;
    previousPlayerId: string;
    outcome: "success" | "wrong";
  } | null;
  lossReveal?: {
    targets: SlotRef[];
    players: Array<{
      id: string;
      stands: Array<
        Array<{ color: WireColor; value: number | string; sortKey: number }>
      >;
    }>;
  } | null;
  activePlayerId: string;
  pendingCut?: {
    actorId: string;
    type: "DUAL_CUT" | "USE_PERSONAL_EQUIPMENT";
    claim: number | string;
    targets: SlotRef[];
  } | null;
  players: ProjectedPlayer[];
  board: BoardProjection;
  legalActions: LegalActions;
};

export type RoomPlayer = {
  id: string;
  nickname: string;
  /** Mã avatar có sẵn (lib/avatars); null/thiếu = avatar chữ cái. */
  avatar?: string | null;
  ready?: boolean;
};

export type MissionSummary = {
  id: string;
  shortLabel: string;
  title: string;
  tier: string;
  implemented: boolean;
  blueCount: number;
  redCount: number;
  yellowCount: number;
  equipmentCount: number | string;
  specialRules: string[];
  minPlayers: number;
  maxPlayers: number;
};

export type DisconnectedPlayer = {
  playerId: string;
  nickname: string;
  disconnectedAt: string;
  reconnectDeadline: string;
  remainingSeconds: number;
};

export type RoomDetails = {
  roomId: number;
  code: string;
  hostId: string;
  /** Game của phòng (rooms.game_type); thiếu = bombbusters (BE cũ). */
  gameType?: string;
  /** Tùy chọn riêng của game do host chỉnh trong phòng chờ. */
  options?: Record<string, unknown>;
  /** Phòng đã được chủ phòng khóa bằng mật khẩu. */
  locked?: boolean;
  selectedMission?: string;
  readyCountdownEndsAt?: string | null;
  players: RoomPlayer[];
  gameId: number | null;
  disconnectedPlayers?: DisconnectedPlayer[];
  gameCancelledReason?: string;
};

export type ActionType =
  | "PLACE_INITIAL_INFO"
  | "DUAL_CUT"
  | "SOLO_CUT"
  | "REVEAL_RED"
  | "USE_EQUIPMENT"
  | "USE_PERSONAL_EQUIPMENT"
  | "REVEAL_PENDING_CUT"
  | "RESOLVE_DETECTOR";

export type ActionPayload = {
  type: ActionType;
  version: number;
  idempotencyKey: string;
  claim?: number | string;
  target?: SlotRef;
  ownWire?: SlotRef;
  slots?: SlotRef[];
};

/** Mục trong catalogue game do BE trả về (GET /api/games). */
export type GameCatalogEntry = {
  slug: string;
  title: string;
  minPlayers: number;
  maxPlayers: number;
  defaultOptions: Record<string, unknown>;
};

/**
 * Projection của game không phải Bomb Busters. FE lõi chỉ cần biết `finished`;
 * phần còn lại do module của từng game tự định nghĩa kiểu và đọc.
 */
export type GenericGameView = { finished?: boolean } & Record<string, unknown>;

/** Body action của game dùng chung: lõi chỉ thêm version + idempotencyKey. */
export type GenericActionBody = { type: string } & Record<string, unknown>;
