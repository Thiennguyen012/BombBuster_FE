/** Kiểu projection do SideEffectEngine::view() trả về (đã lọc thông tin ẩn). */

export type SEPhase =
  "MAIN" | "DISCARD_EXCESS" | "RESOLVE_PENALTY" | "GAME_OVER";

export type SEConditionEntry = {
  cardId: string;
  key: string;
  /** Lá Thuốc đè lên (đã điều trị), null nếu chưa. */
  medicine: string | null;
};

export type SEPlayer = {
  id: string;
  seat: number;
  status: "ALIVE" | "LEFT";
  condition: SEConditionEntry[];
  /** Các Bệnh Lý người này đang dễ nhiễm (từ Thuốc trên Thể Trạng). */
  susceptible: string[];
  handCount: number;
  skipTurns: number;
  /** Số lượt tới không được đánh bài (Bất Lực). */
  noPlayTurns: number;
  /** Số lượt tới không được rút bài (Chán Ăn). */
  noDrawTurns: number;
};

export type SEPending = {
  type: "REVEAL_HAND_TAKE_1" | "STEAL_RANDOM_3" | "DISCARD_3_OR_HAND";
  attacker: string;
  victim: string;
  disease: string;
  victimHandCount: number;
  /** Chỉ kẻ tấn công nhận được (Rối Loạn Lo Âu). */
  victimHand?: string[];
} | null;

export type SELogEntry = { seq: number; type: string } & Record<
  string,
  string | number | boolean | null | undefined
>;

export type SENotice =
  | { type: "RECEIVED"; cardIds: string[]; from: string }
  | { type: "LOST"; cardIds: string[]; to: string };

export type SEOptions = {
  /** Số lá Gia Vị; null = toàn bộ. */
  spiceCards: number | null;
  turnSeconds: number;
  /** Người đi đầu; null = ngẫu nhiên. */
  firstPlayer: string | null;
};

export const SE_DEFAULT_OPTIONS: SEOptions = {
  spiceCards: null,
  turnSeconds: 60,
  firstPlayer: null,
};

export type SEView = {
  gameType: "side-effect";
  phase: SEPhase;
  phaseDeadline: number | null;
  serverNow: number;
  options: SEOptions;
  you: string;
  hand: string[];
  players: SEPlayer[];
  turn: {
    playerId: string;
    played: number;
    number: number;
    /** Lượt này không được đánh bài (Bất Lực). */
    blocked?: boolean;
  };
  drawCount: number;
  discardCount: number;
  discardTop: string | null;
  /** Toàn bộ chồng bỏ (bài ngửa, công khai), lá cuối là lá trên cùng. */
  discardPile: string[];
  pending: SEPending;
  winnerId: string | null;
  finished: boolean;
  log: SELogEntry[];
  notices: SENotice[];
};
