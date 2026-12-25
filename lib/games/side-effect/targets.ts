/**
 * Mục tiêu hợp lệ của lá đang chọn (§10 core_rule) và action tương ứng (§13).
 * Hàm thuần: dùng cho tô sáng, làm mờ lá không có mục tiêu, bấm chọn và kéo thả.
 */
import { disease, diseaseOf, kindOf } from "./cards";
import type { SEConditionEntry, SEPlayer, SEView } from "./types";

export type Action = { type: string } & Record<string, unknown>;

export type TargetCtx = {
  view: SEView;
  /** Lá đang chọn trên tay (đã kiểm tra còn được đánh). */
  selected: string | null;
  /** Chẩn Đoán Sai: Bệnh Lý đã chọn trong Thể Trạng, chờ chọn Bệnh Lý trên tay. */
  swapFrom: string | null;
};

const alive = (p: SEPlayer) => p.status === "ALIVE";

/** Bệnh Lý `entry` của `owner` có phải mục tiêu của lá `cardId` không. */
export function isDiseaseTarget(
  view: SEView,
  cardId: string | null,
  owner: SEPlayer,
  entry: SEConditionEntry,
  swapFrom: string | null = null,
): boolean {
  if (!cardId || !alive(owner)) return false;
  const mine = owner.id === view.you;
  switch (kindOf(cardId)) {
    case "MEDICINE":
      return mine && entry.key === diseaseOf(cardId) && entry.medicine === null;
    case "THERAPY":
      return mine && disease(entry.key)?.therapyCurable !== false;
    case "SYMPTOM":
      return !mine && entry.medicine === null && !!disease(entry.key)?.penalty;
    case "MISDIAGNOSIS":
      return mine && entry.medicine === null && swapFrom === null;
    default:
      return false;
  }
}

/** Lá Thuốc trên Thể Trạng của `owner` có bị Kháng Thuốc nhắm được không. */
export const isMedicineTarget = (
  view: SEView,
  cardId: string | null,
  owner: SEPlayer,
) =>
  !!cardId &&
  kindOf(cardId) === "RESISTANCE" &&
  owner.id !== view.you &&
  alive(owner);

/** Có nhét được Bệnh Lý `cardId` cho `owner` không. */
export function isPlayerTarget(
  view: SEView,
  cardId: string | null,
  owner: SEPlayer,
): boolean {
  if (!cardId || kindOf(cardId) !== "DISEASE") return false;
  const key = diseaseOf(cardId);
  return (
    owner.id !== view.you &&
    alive(owner) &&
    !!key &&
    owner.susceptible.includes(key) &&
    !owner.condition.some((c) => c.key === key)
  );
}

/** Bước 2 của Chẩn Đoán Sai: Bệnh Lý trên tay đổi vào được không. */
export function isHandTarget(
  view: SEView,
  selected: string | null,
  swapFrom: string | null,
  cardId: string,
): boolean {
  if (!selected || kindOf(selected) !== "MISDIAGNOSIS" || !swapFrom) {
    return false;
  }
  const me = view.players.find((p) => p.id === view.you);
  const key = diseaseOf(cardId);
  if (!me || kindOf(cardId) !== "DISEASE" || !key) return false;
  return !me.condition.some((c) => c.cardId !== swapFrom && c.key === key);
}

/** Lá có ít nhất một mục tiêu hợp lệ không (không có thì làm mờ, không chọn được). */
export function hasAnyTarget(view: SEView, cardId: string): boolean {
  const players = view.players;
  if (kindOf(cardId) === "MISDIAGNOSIS") {
    const me = players.find((p) => p.id === view.you);
    if (!me) return false;
    // Cần 1 Bệnh Lý chưa chữa của mình và 1 Bệnh Lý trên tay đổi vào được.
    return me.condition.some(
      (entry) =>
        entry.medicine === null &&
        view.hand.some((h) => isHandTarget(view, cardId, entry.cardId, h)),
    );
  }
  return players.some(
    (p) =>
      isPlayerTarget(view, cardId, p) ||
      (isMedicineTarget(view, cardId, p) &&
        p.condition.some((c) => c.medicine)) ||
      p.condition.some((entry) => isDiseaseTarget(view, cardId, p, entry)),
  );
}

/** Action khi đánh `cardId` vào Bệnh Lý `entry` của `owner` (null = bước chọn trung gian). */
export function diseaseAction(
  view: SEView,
  cardId: string,
  owner: SEPlayer,
  entry: SEConditionEntry,
): Action | null {
  switch (kindOf(cardId)) {
    case "MEDICINE":
      return {
        type: "PLAY_MEDICINE",
        cardId,
        onDiseaseCardId: entry.cardId,
        ...(owner.id !== view.you ? { targetId: owner.id } : {}),
      };
    case "THERAPY":
      return { type: "PLAY_THERAPY", cardId, onDiseaseCardId: entry.cardId };
    case "SYMPTOM":
      return {
        type: "PLAY_SYMPTOM",
        cardId,
        targetId: owner.id,
        onDiseaseCardId: entry.cardId,
      };
    default:
      return null;
  }
}
