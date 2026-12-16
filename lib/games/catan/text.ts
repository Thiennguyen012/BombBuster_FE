import type {
  CatanLogEntry,
  CatanPhase,
  Cards,
  DevCard,
  Resource,
  Terrain,
} from "./types";

/**
 * Nhãn hiển thị của . Engine giữ enum gốc (BRICK, KNIGHT…); chỉ lớp hiển thị
 * dùng tên và màu riêng của dự án.
 */
export const RESOURCES: Resource[] = ["BRICK", "WOOD", "WOOL", "WHEAT", "ORE"];

export const RESOURCE_NAME: Record<Resource, string> = {
  BRICK: "Gạch",
  WOOD: "Gỗ",
  WOOL: "Len",
  WHEAT: "Lúa",
  ORE: "Quặng",
};

export const RESOURCE_COLOR: Record<Resource, string> = {
  BRICK: "#c4673f",
  WOOD: "#3e8a4f",
  WOOL: "#9fd16a",
  WHEAT: "#e8c14f",
  ORE: "#8d97a8",
};

export const TERRAIN_NAME: Record<Terrain, string> = {
  HILLS: "Đồi đất sét",
  FOREST: "Rừng",
  PASTURE: "Đồng cỏ",
  FIELDS: "Ruộng lúa",
  MOUNTAINS: "Núi đá",
  DESERT: "Sa mạc",
};

export const TERRAIN_RESOURCE: Partial<Record<Terrain, Resource>> = {
  HILLS: "BRICK",
  FOREST: "WOOD",
  PASTURE: "WOOL",
  FIELDS: "WHEAT",
  MOUNTAINS: "ORE",
};

/** Màu nền và màu đậm (viền, hoạ tiết) của từng loại ô. */
export const TERRAIN_COLOR: Record<Terrain, { fill: string; ink: string }> = {
  HILLS: { fill: "#b9623d", ink: "#7c3a20" },
  FOREST: { fill: "#2f6f42", ink: "#173f24" },
  PASTURE: { fill: "#7fb84f", ink: "#4d7d2c" },
  FIELDS: { fill: "#d9b240", ink: "#9a7a1f" },
  MOUNTAINS: { fill: "#7b8494", ink: "#4a515e" },
  DESERT: { fill: "#d8c391", ink: "#a68f5b" },
};

export const DEV_NAME: Record<DevCard, string> = {
  KNIGHT: "Hiệp sĩ",
  VICTORY_POINT: "Điểm thắng",
  ROAD_BUILDING: "Làm đường",
  INVENTION: "Phát minh",
  MONOPOLY: "Độc quyền",
};

export const DEV_TEXT: Record<DevCard, string> = {
  KNIGHT: "Dời Kẻ cướp sang ô khác và lấy 1 lá của người có nhà kề ô đó.",
  VICTORY_POINT: "+1 điểm, giữ bí mật. Tự tính vào điểm của bạn.",
  ROAD_BUILDING: "Xây miễn phí 2 con đường.",
  INVENTION: "Lấy 2 lá tài nguyên bất kỳ từ ngân hàng.",
  MONOPOLY: "Gọi tên 1 loại tài nguyên. Mọi người đưa bạn hết lá loại đó.",
};

export const COST: Record<"ROAD" | "SETTLEMENT" | "CITY" | "DEV_CARD", Cards> =
  {
    ROAD: { BRICK: 1, WOOD: 1 },
    SETTLEMENT: { BRICK: 1, WOOD: 1, WOOL: 1, WHEAT: 1 },
    CITY: { ORE: 3, WHEAT: 2 },
    DEV_CARD: { ORE: 1, WOOL: 1, WHEAT: 1 },
  };

export const PIECE_NAME = {
  ROAD: "Đường",
  SETTLEMENT: "Làng",
  CITY: "Thành phố",
  DEV_CARD: "Lá phát triển",
} as const;

/** Số quân tối đa mỗi người (khớp CatanRules::PIECES bên BE; luật §8.2–8.3). */
export const PIECE_MAX = { ROAD: 15, SETTLEMENT: 5, CITY: 4 } as const;

/** Câu báo khi đã xây hết quân loại này mà vẫn nhấn vào chỗ định xây thêm. */
export const PIECE_LIMIT_TEXT = {
  ROAD: `Bạn đã xây tối đa ${PIECE_MAX.ROAD} đường, không xây thêm được.`,
  SETTLEMENT: `Bạn đã xây tối đa ${PIECE_MAX.SETTLEMENT} làng. Nâng một làng lên thành phố để lấy lại quân làng.`,
  CITY: `Bạn đã xây tối đa ${PIECE_MAX.CITY} thành phố, không nâng cấp thêm được.`,
} as const;

/** Màu quân của người chơi theo ghế (khớp màu ảnh quân, xem assets.ts). */
export const PLAYER_COLORS = [
  "#D7263D",
  "#2D7DD2",
  "#F2EEE8",
  "#F28C28",
  "#3FA34D",
  "#8E4FC9",
];
export const playerColor = (seat: number) =>
  PLAYER_COLORS[seat % PLAYER_COLORS.length];

/** Tên cảng dễ hiểu: "Cảng đổi 2 Lúa : 1 tài nguyên bất kì" / "Cảng đổi 3 tài nguyên cùng loại : 1 tài nguyên bất kì". */
export const PORT_NAME = (type: string): string => {
  if (type === "GENERIC_3_1")
    return "Cảng đổi 3 tài nguyên cùng loại : 1 tài nguyên bất kì";
  const resource = type.replace("_2_1", "") as Resource;
  return `Cảng đổi 2 ${RESOURCE_NAME[resource] ?? ""} : 1 tài nguyên bất kì`;
};

/** Số chấm xác suất của thẻ số (2 và 12: 1 chấm … 6 và 8: 5 chấm). */
export const pips = (n: number | null) =>
  n === null ? 0 : 6 - Math.abs(7 - n);

export const cardTotal = (cards: Cards | undefined | null) =>
  Object.values(cards ?? {}).reduce((sum, n) => sum + (n ?? 0), 0);

export function describeCards(cards: Cards | undefined | null): string {
  const parts = RESOURCES.filter((r) => (cards?.[r] ?? 0) > 0).map(
    (r) => `${cards?.[r]} ${RESOURCE_NAME[r]}`,
  );
  return parts.length ? parts.join(", ") : "không gì";
}

export const PHASE_LABEL: Record<CatanPhase, string> = {
  ROLL_ORDER: "Tung xúc xắc chọn người đi đầu",
  SETUP_SETTLEMENT: "Đặt làng khởi đầu",
  SETUP_ROAD: "Đặt đường khởi đầu",
  PRE_ROLL: "Tung xúc xắc",
  DISCARD: "Bỏ bớt bài",
  MOVE_ROBBER: "Dời Kẻ cướp",
  STEAL: "Chọn người để lấy bài",
  MAIN: "Xây dựng và giao dịch",
  PAIRED_ACTION: "Lượt phụ: đổi với ngân hàng và xây dựng",
  ROAD_BUILDING: "Xây đường miễn phí",
  GAME_OVER: "Ván đã kết thúc",
};

/** Mã lỗi BE → câu tiếng Việt. */
export const CATAN_ERRORS: Record<string, string> = {
  NOT_YOUR_TURN: "Chưa tới lượt của bạn.",
  ALREADY_ROLLED: "Bạn đã tung xúc xắc ở vòng này rồi.",
  WRONG_PHASE: "Lúc này không thể làm việc đó.",
  INVALID_VERTEX: "Không đặt được ở góc này.",
  INVALID_EDGE: "Không đặt đường được ở cạnh này.",
  INVALID_HEX: "Kẻ cướp không đến ô này được.",
  INVALID_TARGET: "Người chơi không hợp lệ.",
  NOT_ENOUGH_RESOURCES: "Bạn không đủ tài nguyên.",
  NOT_ENOUGH_CARDS: "Không đủ lá để giao dịch.",
  NO_PIECES: "Bạn đã hết quân loại này.",
  DEV_DECK_EMPTY: "Đã hết lá phát triển.",
  DEV_ALREADY_PLAYED: "Mỗi lượt chỉ được chơi 1 lá phát triển.",
  DEV_NOT_PLAYABLE: "Lá này chưa chơi được (lá vừa mua phải đợi lượt sau).",
  INVALID_RESOURCE: "Loại tài nguyên không hợp lệ.",
  INVALID_TRADE: "Giao dịch phải có cả hai chiều và không đổi cùng loại.",
  INVALID_TRADE_RATE: "Sai tỉ lệ đổi với ngân hàng.",
  BANK_EMPTY: "Ngân hàng không còn đủ lá đó.",
  TRADE_GONE: "Phiên giao dịch đã hết hạn hoặc bị đóng.",
  NOT_YOUR_TRADE: "Phiên giao dịch này không dành cho bạn.",
  TRADE_NOT_ALLOWED: "Chỉ người đang đến lượt mới được mời giao dịch.",
  TRADE_BUSY: "Đang có phiên giao dịch khác trên bàn.",
  TRADE_CHANGED: "Đề nghị vừa thay đổi, hãy xem lại rồi bấm đồng ý.",
  TRADE_NOT_OPEN: "Phiên giao dịch chưa được mở.",
  INVALID_MESSAGE: "Tin nhắn không hợp lệ (tối đa 200 ký tự).",
  TRADE_NOT_ACCEPTED: "Người này chưa đồng ý giao dịch.",
  INVALID_RESPONSE: "Câu trả lời không hợp lệ.",
  WRONG_DISCARD_COUNT: "Số lá bỏ chưa đúng.",
  NOTHING_TO_DISCARD: "Bạn không cần bỏ bài.",
  INVALID_CARDS: "Bộ lá không hợp lệ.",
  INVALID_INPUT: "Thiếu thông tin cho hành động.",
  NOT_IN_GAME: "Bạn không còn trong ván này.",
  GAME_OVER: "Ván đấu đã kết thúc.",
  INVALID_ACTION: "Hành động không hợp lệ.",
  INVALID_OPTIONS: "Tùy chọn không hợp lệ.",
  INVALID_PLAYER_COUNT:
    "Cần từ 2 đến 4 người (bản gốc) hoặc 3 đến 6 người (bản mở rộng).",
  RULESET_REQUIRES_EXT_5_6: "Phòng có 5–6 người nên chỉ chơi được bản mở rộng.",
  RULESET_EXT_NEEDS_3: "Bản mở rộng cần ít nhất 3 người chơi.",
  VERSION_CONFLICT: "Trạng thái vừa thay đổi, đang đồng bộ lại.",
  HOST_ONLY: "Chỉ chủ phòng làm được việc này.",
};

export function catanError(codeOrMessage: string | null): string | null {
  if (!codeOrMessage) return null;
  return CATAN_ERRORS[codeOrMessage] ?? codeOrMessage;
}

const asCards = (value: unknown): Cards =>
  value && typeof value === "object" ? (value as Cards) : {};

/**
 * Đổi với ngân hàng hay qua cảng: theo tỉ lệ log ghi lại (`rates`: 4 = ngân hàng, 3 = cảng 3:1,
 * 2 = cảng 2:1 của loại đó). Log cũ không có `rates` thì suy ra khi chỉ đưa 1 loại (số lá đưa / số lá nhận).
 */
function bankTradeVia(entry: CatanLogEntry): string {
  const give = asCards(entry.give);
  let rates = (entry.rates ?? null) as Partial<Record<Resource, number>> | null;
  if (!rates) {
    const types = RESOURCES.filter((r) => (give[r] ?? 0) > 0);
    const got = cardTotal(asCards(entry.want));
    if (types.length === 1 && got > 0) {
      rates = { [types[0]]: (give[types[0]] ?? 0) / got };
    }
  }
  const used = RESOURCES.filter((r) => rates?.[r] !== undefined).map((r) => ({
    resource: r,
    rate: rates?.[r] as number,
  }));
  if (!used.length || used.every((u) => u.rate >= 4)) return "với ngân hàng";
  const ports = [
    ...new Set(
      used
        .filter((u) => u.rate < 4)
        .map((u) =>
          u.rate <= 2
            ? `cảng đổi 2 ${RESOURCE_NAME[u.resource]} : 1`
            : "cảng đổi 3 : 1",
        ),
    ),
  ];
  const viaBank = used.some((u) => u.rate >= 4) ? " và ngân hàng" : "";
  return `qua ${ports.join(", ")}${viaBank}`;
}

/** Diễn giải một dòng log công khai. */
export function describeLog(
  entry: CatanLogEntry,
  nameOf: (id: string | null | undefined) => string,
): string {
  const who = nameOf(entry.player as string | undefined);
  switch (entry.type) {
    case "ORDER_ROLL": {
      const dice = (entry.dice as number[] | undefined) ?? [];
      return `${who} tung ${dice.join(" + ")} = ${entry.total} để chọn lượt`;
    }
    case "ORDER_TIE":
      return `Hoà điểm cao nhất (${entry.best}) — những người bằng điểm tung lại!`;
    case "START": {
      const winner = entry.winner
        ? nameOf(entry.winner as string)
        : Array.isArray(entry.order) && entry.order[0]
          ? nameOf(entry.order[0] as string)
          : null;
      return winner
        ? `${winner} đi đầu tiên — bắt đầu đặt làng khởi đầu.`
        : "Ván bắt đầu. Đặt làng khởi đầu.";
    }
    case "SETUP_SETTLEMENT": {
      const gains = asCards(entry.gains);
      return cardTotal(gains)
        ? `${who} đặt làng khởi đầu, nhận ${describeCards(gains)}`
        : `${who} đặt làng khởi đầu`;
    }
    case "SETUP_ROAD":
      return `${who} đặt đường khởi đầu`;
    case "TURN":
      return `Lượt ${entry.number} của ${who}`;
    case "PAIRED_TURN":
      return `Lượt phụ của ${who}: chỉ đổi với ngân hàng, xây và dùng lá phát triển`;
    case "ROLL": {
      const dice = (entry.dice as number[] | undefined) ?? [];
      return `${who} tung ${dice.join(" + ")} = ${entry.total}`;
    }
    case "PRODUCE": {
      const gains = (entry.gains ?? {}) as Record<string, Cards>;
      const parts = Object.entries(gains).map(
        ([id, cards]) => `${nameOf(id)} +${describeCards(cards)}`,
      );
      return parts.length
        ? `Sản xuất: ${parts.join("; ")}`
        : "Không ai nhận được tài nguyên";
    }
    case "DISCARD":
      return `${who} bỏ ${entry.count} lá`;
    case "ROBBER":
      return `${who} dời Kẻ cướp`;
    case "STEAL":
      return `${nameOf(entry.thief as string)} lấy 1 lá của ${nameOf(entry.victim as string)}`;
    case "BUILD": {
      const piece = PIECE_NAME[entry.piece as keyof typeof PIECE_NAME] ?? "";
      return `${who} xây ${piece.toLowerCase()}${entry.free ? " (miễn phí)" : ""}`;
    }
    case "BUY_DEV":
      return `${who} mua 1 lá phát triển`;
    case "PLAY_DEV": {
      const card = DEV_NAME[entry.card as DevCard] ?? "lá phát triển";
      if (entry.card === "MONOPOLY")
        return `${who} chơi ${card} ${RESOURCE_NAME[entry.resource as Resource] ?? ""}, gom được ${entry.count} lá`;
      if (entry.card === "INVENTION")
        return `${who} chơi ${card}, nhận ${describeCards(asCards(entry.gains))}`;
      return `${who} chơi ${card}`;
    }
    case "TRADE_BANK":
      return `${who} đổi ${describeCards(asCards(entry.give))} lấy ${describeCards(asCards(entry.want))} ${bankTradeVia(entry)}`;
    case "OFFER":
      return `${who} mời đổi ${describeCards(asCards(entry.give))} lấy ${describeCards(asCards(entry.want))}${entry.to ? ` với ${nameOf(entry.to as string)}` : ""}`;
    case "TRADE":
      return `${nameOf(entry.from as string)} đổi ${describeCards(asCards(entry.give))} lấy ${describeCards(asCards(entry.want))} với ${nameOf(entry.to as string)}`;
    case "AWARD": {
      const award =
        entry.award === "LONGEST_ROUTE"
          ? "Đường dài nhất"
          : "Đạo quân mạnh nhất";
      return entry.player
        ? `${who} nhận thẻ ${award}`
        : `Thẻ ${award} trở về ngân hàng`;
    }
    case "TIMEOUT":
      return `${who} hết giờ, game tự xử lý`;
    case "LEFT":
      return `${who} đã rời ván`;
    case "WIN":
      return `${who} thắng với ${entry.vp} điểm!`;
    default:
      return entry.type;
  }
}

/** Ghi chú riêng (chỉ mình thấy). */
export function describeNotice(
  entry: CatanLogEntry,
  nameOf: (id: string | null | undefined) => string,
): string {
  const resource = RESOURCE_NAME[entry.resource as Resource] ?? "";
  switch (entry.type) {
    case "STOLE":
      return `Bạn lấy được 1 ${resource} của ${nameOf(entry.victim as string)}`;
    case "STOLEN":
      return `${nameOf(entry.thief as string)} lấy mất 1 ${resource} của bạn`;
    case "DEV_BOUGHT":
      return `Bạn mua được lá ${DEV_NAME[entry.card as DevCard] ?? ""}`;
    case "TRADE_DECLINED":
      return `${nameOf(entry.player as string)} đã từ chối lời mời giao dịch`;
    case "TRADE_CLOSED":
      return `${nameOf(entry.player as string)} đã đóng phiên giao dịch`;
    default:
      return entry.type;
  }
}
