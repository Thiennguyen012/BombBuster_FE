import { cardName } from "./cards";
import type { EKLogEntry } from "./types";

/** Mã lỗi BE → câu tiếng Việt. */
export const EK_ERRORS: Record<string, string> = {
  NOT_YOUR_TURN: "Chưa tới lượt của bạn.",
  INVALID_PHASE: "Lúc này không thể thực hiện hành động đó.",
  CARD_NOT_IN_HAND: "Lá bài này không còn trên tay bạn.",
  CARD_NOT_PLAYABLE: "Lá bài này không đánh được ở thời điểm này.",
  INVALID_TARGET: "Đối tượng không hợp lệ.",
  TARGET_HAS_NO_CARDS: "Người này không còn lá nào trên tay.",
  INVALID_COMBO: "Combo phải gồm 2 hoặc 3 lá cùng tên.",
  INVALID_NAMED_CARD: "Hãy chọn tên lá muốn lấy.",
  COMBOS_DISABLED: "Phòng này đã tắt combo.",
  INVALID_POSITION: "Vị trí đặt Mèo Nổ không hợp lệ.",
  PLAYER_EXPLODED: "Bạn đã nổ và không thể thao tác.",
  GAME_OVER: "Ván đấu đã kết thúc.",
  NOT_FAVOR_TARGET: "Bạn không phải người được nhờ.",
  NOT_YOUR_REACTION: "Chưa tới lượt bạn phản ứng.",
  STALE_REACTION: "Tình huống đã thay đổi, hãy thử lại.",
  VERSION_CONFLICT: "Trạng thái vừa thay đổi, đang đồng bộ lại.",
  INVALID_OPTIONS: "Tùy chọn không hợp lệ.",
  INVALID_PLAYER_COUNT: "Exploding Kitten cần từ 2 đến 5 người chơi.",
  HOST_ONLY: "Chỉ chủ phòng làm được việc này.",
};

export function ekError(codeOrMessage: string | null): string | null {
  if (!codeOrMessage) return null;
  return EK_ERRORS[codeOrMessage] ?? codeOrMessage;
}

/** Diễn giải một dòng log công khai. `nameOf` đổi id người chơi → nickname. */
export function describeLog(
  entry: EKLogEntry,
  nameOf: (id: string | null | undefined) => string,
): string {
  const by = nameOf(entry.by as string | undefined);
  const target = nameOf(entry.target as string | undefined);
  switch (entry.type) {
    case "TURN":
      return `Lượt của ${by}${Number(entry.turns) > 1 ? `, chơi ${entry.turns} lượt` : ""}`;
    case "SHUFFLED":
      return entry.by ? `${by} xáo chồng rút` : "Chồng rút đã được xáo";
    case "PLAY_CARD":
      return `${by} đánh ${cardName(String(entry.card))}${entry.target ? ` lên ${target}` : ""}`;
    case "PLAY_COMBO":
      return `${by} đánh ${entry.count} lá ${cardName(String(entry.card))} lên ${target}${entry.named ? `, gọi "${cardName(String(entry.named))}"` : ""}`;
    case "NOPE":
      return `${by} đánh Nope, lần thứ ${entry.chain}`;
    case "ACTION_CANCELLED":
      return `Nope huỷ lá ${cardName(String(entry.card))} của ${by}`;
    case "DRAW":
      return `${by} rút một lá`;
    case "KITTEN_DRAWN":
      return `${by} rút trúng Mèo Nổ!`;
    case "DEFUSED":
      return `${by} đã gỡ bom`;
    case "KITTEN_PLACED":
      return `${by} bí mật đặt Mèo Nổ lại vào chồng rút`;
    case "EXPLODED":
      return `${by} đã nổ`;
    case "LEFT":
      return `${by} đã rời bàn`;
    case "FAVOR_GIVEN":
      return `${by} đưa cho ${nameOf(entry.to as string | undefined)} một lá`;
    case "COMBO_RESULT":
      if (entry.named) {
        const named = cardName(String(entry.named));
        return entry.success
          ? `${by} gọi tên "${named}" và lấy được từ ${target}`
          : `${by} gọi tên "${named}" nhưng ${target} không có. ${by} mất trắng 3 lá`;
      }
      return entry.success
        ? `${by} lấy ngẫu nhiên 1 lá từ ${target}`
        : `${by} không lấy được gì từ ${target}`;
    case "GAME_OVER":
      return `${nameOf(entry.winner as string | undefined)} thắng ván này`;
    default:
      return entry.type;
  }
}

export function phaseLabel(phase: string): string {
  switch (phase) {
    case "TURN_ACTION":
      return "Đến lượt";
    case "REACTION_WINDOW":
      return "Chờ đồng ý";
    case "AWAITING_FAVOR_CHOICE":
      return "Chờ đưa bài";
    case "AWAITING_DEFUSE":
      return "Defuse";
    case "AWAITING_KITTEN_PLACEMENT":
      return "Nhét mèo lại";
    default:
      return "Kết thúc";
  }
}
