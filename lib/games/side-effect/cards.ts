/**
 * Dữ liệu hiển thị lá bài. Bản sao phía FE của be/app/Games/SideEffect/data/cards.json
 * (test `seCards.test.ts` kiểm tra hai bên khớp nhau). Chữ trên lá do dự án tự viết.
 */

export type DiseaseInfo = {
  key: string;
  name: string;
  /** Mã hình phạt; null = chưa có dữ liệu, lá Triệu Chứng không đánh vào được. */
  penalty: string | null;
  penaltyText: string;
  therapyCurable: boolean;
  hasMedicine: boolean;
  /** Màu nhấn của lá. */
  color: string;
};

export const DISEASES: DiseaseInfo[] = [
  {
    key: "ANXIETY",
    name: "Rối Loạn Lo Âu",
    penalty: "REVEAL_HAND_TAKE_1",
    penaltyText: "Cho kẻ tấn công xem bài trên tay; kẻ đó có thể lấy 1 lá",
    therapyCurable: true,
    hasMedicine: true,
    color: "#f59e0b",
  },
  {
    key: "DEPRESSION",
    name: "Trầm Cảm",
    penalty: "SKIP_TURN",
    penaltyText: "Nghỉ chơi 1 lượt",
    therapyCurable: true,
    hasMedicine: true,
    color: "#60a5fa",
  },
  {
    key: "GAMBLING",
    name: "Nghiện Cờ Bạc",
    penalty: "STEAL_RANDOM_3",
    penaltyText: "Kẻ tấn công có thể rút ngẫu nhiên tối đa 3 lá trên tay bạn",
    therapyCurable: true,
    hasMedicine: true,
    color: "#34d399",
  },
  {
    key: "MADNESS",
    name: "Điên Loạn",
    penalty: "DISCARD_ALL_MEDICINES",
    penaltyText: "Bỏ tất cả lá Thuốc trên Thể Trạng",
    therapyCurable: true,
    hasMedicine: true,
    color: "#f472b6",
  },
  {
    key: "SUICIDAL",
    name: "Suy Nghĩ Tiêu Cực",
    penalty: "DISCARD_HAND",
    penaltyText: "Bỏ tất cả bài trên tay",
    therapyCurable: true,
    hasMedicine: true,
    color: "#a78bfa",
  },
  {
    key: "IMPOTENCE",
    name: "Bất Lực",
    penalty: "NO_PLAY_ROUND",
    penaltyText: "Không được đánh bài 1 vòng",
    therapyCurable: true,
    hasMedicine: true,
    color: "#fb923c",
  },
  {
    key: "ANOREXIA",
    name: "Chán Ăn",
    penalty: "NO_DRAW_ROUND",
    penaltyText: "Không được rút bài 1 vòng",
    therapyCurable: true,
    hasMedicine: false,
    color: "#facc15",
  },
  {
    key: "TREMORS",
    name: "Chứng Run",
    penalty: "DISCARD_3_OR_HAND",
    penaltyText: "Bỏ 3 lá trong 5 giây, không kịp thì mất cả tay",
    therapyCurable: false,
    hasMedicine: true,
    color: "#22d3ee",
  },
];

/** Thuốc: MED_<BỆNH> điều trị <BỆNH>, kèm danh sách "Có thể gây ra". */
export const MAY_CAUSE: Record<string, string[]> = {
  MED_ANXIETY: ["SUICIDAL", "DEPRESSION", "MADNESS"],
  MED_DEPRESSION: ["IMPOTENCE", "SUICIDAL", "ANOREXIA"],
  MED_GAMBLING: ["IMPOTENCE"],
  MED_MADNESS: ["TREMORS"],
  MED_SUICIDAL: ["MADNESS"],
  MED_IMPOTENCE: ["ANXIETY"],
  MED_TREMORS: ["GAMBLING", "DEPRESSION", "MADNESS"],
};

/** Tên tệp ảnh của từng Bệnh Lý (fe/public/games/side-effect/cards/). */
const DISEASE_FILE: Record<string, string> = {
  ANXIETY: "anxiety",
  DEPRESSION: "depression",
  GAMBLING: "gambling_addiction",
  MADNESS: "madness",
  SUICIDAL: "suicidal_thought",
  IMPOTENCE: "impotence",
  ANOREXIA: "anorexia",
  TREMORS: "tremors",
};

const IMAGE_DIR = "/games/side-effect/cards";

export const CARD_BACK_IMAGE = `${IMAGE_DIR}/backcard.webp`;

/** Ảnh mặt trước của lá. */
export function cardImage(cardId: string): string {
  const key = diseaseOf(cardId) ?? "";
  let file: string;
  switch (kindOf(cardId)) {
    case "DISEASE":
      file = DISEASE_FILE[key] ?? "backcard";
      break;
    case "MEDICINE":
      file = key === "TREMORS" ? "treat_tremor" : `treat_${DISEASE_FILE[key]}`;
      break;
    case "SYMPTOM":
      file = "having_episode";
      break;
    case "THERAPY":
      file = "therapy";
      break;
    case "MISDIAGNOSIS":
      file = "misdiagnose";
      break;
    case "RESISTANCE":
      file = "high_tolerance";
      break;
  }
  return `${IMAGE_DIR}/${file}.webp`;
}

export type CardKind =
  | "DISEASE"
  | "MEDICINE"
  | "SYMPTOM"
  | "THERAPY"
  | "MISDIAGNOSIS"
  | "RESISTANCE";

/** Loại lá: bỏ hậu tố số (vd. DIS_ANXIETY_03 → DIS_ANXIETY). */
export const typeOf = (cardId: string) => cardId.replace(/_\d+$/, "");

export function kindOf(cardId: string): CardKind {
  const type = typeOf(cardId);
  if (type.startsWith("DIS_")) return "DISEASE";
  if (type.startsWith("MED_")) return "MEDICINE";
  return type as CardKind;
}

/** Bệnh Lý của lá Bệnh Lý / Bệnh Lý mà lá Thuốc điều trị. */
export function diseaseOf(cardId: string): string | null {
  const type = typeOf(cardId);
  return type.startsWith("DIS_") || type.startsWith("MED_")
    ? type.slice(4)
    : null;
}

export const disease = (key: string | null | undefined) =>
  DISEASES.find((d) => d.key === key);

export const diseaseName = (key: string | null | undefined) =>
  disease(key)?.name ?? String(key ?? "");

export const mayCauseOf = (medicineCardId: string) =>
  MAY_CAUSE[typeOf(medicineCardId)] ?? [];

export const KIND_LABEL: Record<CardKind, string> = {
  DISEASE: "Bệnh Lý",
  MEDICINE: "Thuốc",
  SYMPTOM: "Triệu Chứng",
  THERAPY: "Liệu Pháp",
  MISDIAGNOSIS: "Chẩn Đoán Sai",
  RESISTANCE: "Kháng Thuốc",
};

/** Tên ngắn của lá. */
export function cardTitle(cardId: string): string {
  const kind = kindOf(cardId);
  if (kind === "DISEASE") return diseaseName(diseaseOf(cardId));
  if (kind === "MEDICINE") return `Trị ${diseaseName(diseaseOf(cardId))}`;
  return KIND_LABEL[kind];
}

/** Dòng mô tả cách dùng lá. */
export function cardHint(cardId: string): string {
  switch (kindOf(cardId)) {
    case "DISEASE":
      return "Nhét cho người đang dễ nhiễm bệnh này.";
    case "MEDICINE":
      return `Đặt lên ${diseaseName(diseaseOf(cardId))} của bạn.`;
    case "SYMPTOM":
      return "Kích hoạt hình phạt trên Bệnh Lý chưa điều trị của người khác.";
    case "THERAPY":
      return "Loại 1 Bệnh Lý của bạn (trừ Chứng Run).";
    case "MISDIAGNOSIS":
      return "Đổi 1 Bệnh Lý chưa điều trị của bạn lấy 1 Bệnh Lý trên tay.";
    case "RESISTANCE":
      return "Chọn 1 lá Thuốc của người khác để loại bỏ.";
  }
}

/** Màu nhấn của lá theo loại. */
export function cardColor(cardId: string): string {
  switch (kindOf(cardId)) {
    case "DISEASE":
      return disease(diseaseOf(cardId))?.color ?? "#94a3b8";
    case "MEDICINE":
      return "#0f766e";
    case "SYMPTOM":
      return "#ef4444";
    case "THERAPY":
      return "#a855f7";
    case "MISDIAGNOSIS":
      return "#14b8a6";
    case "RESISTANCE":
      return "#f97316";
  }
}

const ERRORS: Record<string, string> = {
  NOT_YOUR_TURN: "Chưa tới lượt bạn.",
  PLAY_LIMIT_REACHED: "Mỗi lượt chỉ đánh được 2 lá.",
  WRONG_DISEASE: "Thuốc này không chữa Bệnh Lý đó.",
  ALREADY_TREATED: "Bệnh Lý này đã được điều trị.",
  NOT_SUSCEPTIBLE: "Người này không dễ nhiễm Bệnh Lý đó.",
  DUPLICATE_DISEASE: "Thể Trạng đã có Bệnh Lý này.",
  TREMORS_THERAPY_FORBIDDEN: "Liệu Pháp không loại được Chứng Run.",
  TARGET_TREATED: "Bệnh Lý đã điều trị thì không kích hoạt được.",
  CANNOT_TARGET_SELF: "Không chọn chính mình được.",
  NO_MEDICINE_TO_REMOVE: "Người này không có lá Thuốc đó.",
  PENDING_RESOLUTION: "Đang xử lý hình phạt, chờ một chút.",
  PENALTY_UNKNOWN: "Bệnh Lý này chưa có hình phạt.",
  CANNOT_TREAT_OTHERS: "Thuốc chỉ chữa được cho chính bạn.",
  CARD_NOT_IN_HAND: "Lá này không còn trên tay.",
  WRONG_DISCARD_COUNT: "Chọn đúng số lá cần bỏ.",
  CANNOT_PLAY_THIS_ROUND: "Bạn đang bị Bất Lực: vòng này không được đánh bài.",
  NOT_VICTIM: "Chỉ người bị Chứng Run mới chọn lá bỏ.",
};

export const errorText = (code: string | null | undefined) =>
  code ? (ERRORS[code] ?? code) : "";
