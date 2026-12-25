import type { SELogEntry } from "./types";
import { diseaseName, errorText } from "./cards";

const EXTRA_ERRORS: Record<string, string> = {
  VERSION_CONFLICT: "Trạng thái vừa thay đổi, đang đồng bộ lại.",
  INVALID_OPTIONS: "Tùy chọn không hợp lệ.",
  INVALID_PLAYER_COUNT: "Game này cần từ 2 đến 8 người chơi.",
  HOST_ONLY: "Chỉ chủ phòng làm được việc này.",
};

export function seError(code: string | null): string | null {
  if (!code) return null;
  return EXTRA_ERRORS[code] ?? errorText(code);
}

const PENALTY_DONE: Record<string, string> = {
  SKIP_TURN: "bị nghỉ 1 lượt",
  DISCARD_ALL_MEDICINES: "mất hết Thuốc",
  DISCARD_HAND: "mất hết bài trên tay",
  REVEAL_HAND_TAKE_1: "phải lật bài cho xem",
  STEAL_RANDOM_3: "bị rút bài",
  NO_PLAY_ROUND: "không được đánh bài 1 vòng",
  NO_DRAW_ROUND: "không được rút bài 1 vòng",
  DISCARD_3_OR_HAND: "phải bỏ 3 lá thật nhanh",
};

/** Diễn giải một dòng log công khai (không lộ lá cụ thể trên tay ai). */
export function describeLog(
  e: SELogEntry,
  nameOf: (id: string | null | undefined) => string,
): string {
  const who = nameOf(e.player as string);
  const target = nameOf(e.target as string);
  const dz = diseaseName(e.disease as string);
  switch (e.type) {
    case "TURN":
      return `Lượt của ${who} (${e.noDraw ? "không được rút bài" : `rút ${e.drew} lá`}${e.blocked ? ", không được đánh bài" : ""})`;
    case "SKIPPED":
      return `${who} nghỉ lượt này`;
    case "END_TURN":
      return `${who} kết thúc lượt`;
    case "MEDICINE":
      return e.target && e.target !== e.player
        ? `${who} chữa ${dz} cho ${target}`
        : `${who} chữa ${dz}`;
    case "GIVE":
      return `${who} nhét ${dz} cho ${target}`;
    case "THERAPY":
      return `${who} dùng Liệu Pháp loại ${dz}`;
    case "SYMPTOM":
      return `${who} kích hoạt ${dz} của ${target}: ${target} ${PENALTY_DONE[e.penalty as string] ?? ""}`;
    case "SKIP_ADDED":
      return `${who} phải nghỉ ${e.total} lượt`;
    case "NO_PLAY_ADDED":
      return `${who} sẽ không được đánh bài ở lượt tới`;
    case "NO_DRAW_ADDED":
      return `${who} sẽ không được rút bài ở lượt tới`;
    case "TREMORS":
      return e.inTime
        ? `${who} bỏ ${e.count} lá vì run tay`
        : `Hết giờ: ${who} run tay làm rơi cả ${e.count} lá`;
    case "MEDICINES_LOST":
      return `${who} mất ${e.count} lá Thuốc`;
    case "HAND_LOST":
      return `${who} bỏ ${e.count} lá trên tay`;
    case "EMPTY_HAND":
      return `${who} không còn lá nào trên tay`;
    case "TAKE":
      return e.count
        ? `${who} lấy 1 lá của ${target}`
        : `${who} xem bài của ${target}, không lấy lá nào`;
    case "STEAL":
      return `${who} rút ${e.count} lá của ${target}`;
    case "MISDIAGNOSIS":
      return `${who} đổi ${diseaseName(e.from as string)} thành ${diseaseName(e.to as string)}`;
    case "RESISTANCE":
      return `${who} loại Thuốc trị ${dz} của ${target}`;
    case "DISCARD":
      return e.auto
        ? `Hết giờ: ${who} bị bỏ ngẫu nhiên ${e.count} lá`
        : `${who} bỏ ${e.count} lá dư`;
    case "RESHUFFLE":
      return `Xáo chồng bỏ thành chồng rút mới (${e.count} lá)`;
    case "LEFT":
      return `${who} rời bàn`;
    case "WIN":
      return e.player ? `${who} khỏi bệnh và thắng!` : "Ván kết thúc";
    default:
      return e.type;
  }
}
