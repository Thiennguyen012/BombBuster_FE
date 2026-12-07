/** Kiểu projection do ExplodingKittensEngine::view() trả về (đã lọc thông tin ẩn). */

export type EKPhase =
  | "TURN_ACTION"
  | "REACTION_WINDOW"
  | "AWAITING_FAVOR_CHOICE"
  | "AWAITING_DEFUSE"
  | "AWAITING_KITTEN_PLACEMENT"
  | "GAME_OVER";

export type EKPlayer = {
  id: string;
  seat: number;
  status: "ALIVE" | "EXPLODED" | "LEFT";
  handCount: number;
  graveyardCount: number;
  killedBy: string | null;
  placement: number | null;
};

export type EKPendingAction = {
  kind: "CARD" | "COMBO";
  /** Loại lá (vd. "ATTACK", "CAT_2"). */
  card: string;
  by: string;
  cardIds: string[];
  target: string | null;
  named: string | null;
};

export type EKPending = {
  action?: EKPendingAction;
  nopeChain?: { by: string; cardId: string }[];
  passes?: string[];
  /** Thứ tự người được hỏi lần lượt trong vòng phản ứng hiện tại. */
  order?: string[];
  /** Người đang được hỏi (tới lượt chọn Nope/Bỏ qua). */
  responder?: string | null;
  favor?: { from: string; to: string };
  defuse?: { player: string };
  placement?: { player: string; pileSize: number };
} | null;

export type EKLogEntry = { seq: number; type: string } & Record<
  string,
  string | number | boolean | null | undefined
>;

export type EKNotice =
  | { type: "RECEIVED"; cardId: string; from: string }
  | { type: "LOST"; cardId: string; to: string };

export type EKOptions = {
  fastVariant: boolean | null;
  combosEnabled: boolean;
  nopeWindowMs: number;
  turnTimeoutMs: number;
  favorTimeoutMs: number;
  defuseTimeoutMs: number;
  placementTimeoutMs: number;
};

export type EKView = {
  gameType: "exploding-kittens";
  phase: EKPhase;
  phaseDeadline: number | null;
  serverNow: number;
  options: EKOptions;
  you: string;
  hand: string[];
  peek: string[] | null;
  players: EKPlayer[];
  turn: { playerId: string; turnsRemaining: number; underAttack: boolean };
  drawCount: number;
  kittensLeft: number;
  discardPile: string[];
  pending: EKPending;
  log: EKLogEntry[];
  notices: EKNotice[];
  winnerId: string | null;
  finished: boolean;
};

export const EK_DEFAULT_OPTIONS: EKOptions = {
  fastVariant: null,
  combosEnabled: true,
  nopeWindowMs: 10000,
  turnTimeoutMs: 45000,
  favorTimeoutMs: 15000,
  defuseTimeoutMs: 15000,
  placementTimeoutMs: 15000,
};
