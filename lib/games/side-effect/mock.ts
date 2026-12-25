/**
 * State mẫu cho trang xem thử /dev/se?mock=2|4|6|8&s=<tình huống>.
 * Có Bệnh đã chữa và chưa chữa, người đang nghỉ lượt, và các tình huống hình phạt.
 * `mockReduce` mô phỏng sơ lược action để bấm thử giao diện (không thay engine thật).
 */
import { diseaseOf, kindOf, mayCauseOf } from "./cards";
import {
  SE_DEFAULT_OPTIONS,
  type SEConditionEntry,
  type SELogEntry,
  type SEPlayer,
  type SEView,
} from "./types";

export const MOCK_NAMES = [
  "Thiện",
  "Hùng",
  "Lan",
  "Vy",
  "Minh",
  "Trang",
  "Khoa",
  "Ngọc",
];
export const MOCK_IDS = MOCK_NAMES.map((_, i) => `p${i + 1}`);

export const MOCK_SCENARIOS = [
  "main",
  "other",
  "anxiety",
  "gambling",
  "tremors",
  "madness",
  "discard",
  "blocked",
  "win",
] as const;

const entry = (
  key: string,
  n: number,
  medicine: boolean,
): SEConditionEntry => ({
  cardId: `DIS_${key}_0${n}`,
  key,
  medicine: medicine ? `MED_${key}_0${n}` : null,
});

/** Thể Trạng mẫu theo ghế (ANOREXIA không có Thuốc nên luôn chưa chữa). */
const CONDITIONS: [string, boolean][][] = [
  [
    ["ANXIETY", false],
    ["DEPRESSION", true],
    ["TREMORS", false],
    ["ANOREXIA", false],
  ],
  [
    ["GAMBLING", false],
    ["MADNESS", true],
    ["SUICIDAL", false],
    ["IMPOTENCE", true],
  ],
  [
    ["ANXIETY", true],
    ["MADNESS", false],
    ["DEPRESSION", false],
  ],
  [
    ["TREMORS", false],
    ["GAMBLING", true],
    ["SUICIDAL", true],
    ["ANOREXIA", false],
  ],
];

export function susceptibleOf(condition: SEConditionEntry[]): string[] {
  return [
    ...new Set(
      condition.flatMap((c) => (c.medicine ? mayCauseOf(c.medicine) : [])),
    ),
  ];
}

export function mockView(count: number, scenario = "main"): SEView {
  const n = Math.min(8, Math.max(2, count));
  const now = Date.now();
  const players: SEPlayer[] = MOCK_IDS.slice(0, n).map((id, seat) => {
    const condition = CONDITIONS[seat % CONDITIONS.length].map(([key, med]) =>
      entry(key, (seat % 8) + 1, med),
    );
    return {
      id,
      seat,
      status: "ALIVE",
      condition,
      susceptible: susceptibleOf(condition),
      handCount: [6, 4, 5, 3, 9, 2, 5, 4][seat],
      skipTurns: seat === 3 ? 1 : 0,
      noPlayTurns: seat === 2 ? 1 : 0,
      noDrawTurns: seat === 5 ? 1 : 0,
    };
  });
  const discardPile = [
    "SYMPTOM_06",
    "THERAPY_04",
    "MED_GAMBLING_04",
    "DIS_ANXIETY_05",
    "RESISTANCE_03",
    "SYMPTOM_05",
    "SYMPTOM_04",
  ];
  const base: SEView = {
    gameType: "side-effect",
    phase: "MAIN",
    phaseDeadline: now + 47000,
    serverNow: now,
    options: SE_DEFAULT_OPTIONS,
    you: "p1",
    hand: [
      "MED_ANXIETY_09",
      "DIS_SUICIDAL_09",
      "SYMPTOM_01",
      "THERAPY_01",
      "MISDIAGNOSIS_01",
      "RESISTANCE_01",
    ],
    players,
    turn: { playerId: "p1", played: 0, number: 3 },
    drawCount: 41,
    discardCount: discardPile.length,
    discardTop: discardPile.at(-1) ?? null,
    discardPile,
    pending: null,
    winnerId: null,
    finished: false,
    log: [
      { seq: 1, type: "TURN", player: "p2", drew: 2 },
      { seq: 2, type: "MEDICINE", player: "p2", disease: "MADNESS" },
      { seq: 3, type: "END_TURN", player: "p2" },
      { seq: 4, type: "TURN", player: "p1", drew: 2 },
    ],
    notices: [],
  };
  switch (scenario) {
    case "other":
      return {
        ...base,
        turn: { playerId: "p2", played: 1, number: 4 },
      };
    case "anxiety":
      return {
        ...base,
        phase: "RESOLVE_PENALTY",
        phaseDeadline: now + 20000,
        turn: { playerId: "p1", played: 1, number: 3 },
        pending: {
          type: "REVEAL_HAND_TAKE_1",
          attacker: "p1",
          victim: "p2",
          disease: "ANXIETY",
          victimHandCount: 4,
          victimHand: [
            "THERAPY_03",
            "MED_TREMORS_02",
            "SYMPTOM_07",
            "DIS_ANOREXIA_08",
          ],
        },
      };
    case "gambling":
      return {
        ...base,
        phase: "RESOLVE_PENALTY",
        phaseDeadline: now + 10000,
        turn: { playerId: "p1", played: 1, number: 3 },
        pending: {
          type: "STEAL_RANDOM_3",
          attacker: "p1",
          victim: "p2",
          disease: "GAMBLING",
          victimHandCount: 4,
        },
      };
    case "tremors":
      return {
        ...base,
        phase: "RESOLVE_PENALTY",
        phaseDeadline: now + 5000,
        turn: { playerId: "p2", played: 1, number: 4 },
        pending: {
          type: "DISCARD_3_OR_HAND",
          attacker: "p2",
          victim: "p1",
          disease: "TREMORS",
          victimHandCount: base.hand.length,
        },
      };
    case "discard":
      return {
        ...base,
        phase: "DISCARD_EXCESS",
        phaseDeadline: now + 15000,
        turn: { playerId: "p1", played: 2, number: 3 },
        hand: [...base.hand, "SYMPTOM_02", "THERAPY_02"],
      };
    case "blocked":
      return { ...base, turn: { ...base.turn, blocked: true } };
    case "win": {
      const healed = players.map((p) =>
        p.id === "p1"
          ? {
              ...p,
              condition: p.condition
                .filter((c) => c.key !== "ANOREXIA" && c.key !== "TREMORS")
                .map((c) => ({ ...c, medicine: `MED_${c.key}_01` })),
            }
          : p,
      );
      return {
        ...base,
        players: healed,
        phase: "GAME_OVER",
        phaseDeadline: null,
        finished: true,
        winnerId: "p1",
      };
    }
    default:
      return base;
  }
}

/** Bước kế tiếp của tình huống có hoạt ảnh tự chạy (vd. Điên Loạn: Thuốc bay vào chồng bỏ). */
export function mockFollowUp(scenario: string, view: SEView): SEView | null {
  if (scenario !== "madness") return null;
  const victim = view.players[1];
  const lost = victim.condition
    .filter((c) => c.medicine)
    .map((c) => c.medicine!);
  const seq = (view.log.at(-1)?.seq ?? 0) + 1;
  const discardPile = [...view.discardPile, "SYMPTOM_08", ...lost];
  return {
    ...view,
    players: view.players.map((p) =>
      p.id === victim.id
        ? {
            ...p,
            condition: p.condition.map((c) => ({ ...c, medicine: null })),
            susceptible: [],
          }
        : p,
    ),
    hand: view.hand.filter((id) => id !== "SYMPTOM_01"),
    turn: { ...view.turn, played: view.turn.played + 1 },
    discardPile,
    discardCount: discardPile.length,
    discardTop: discardPile.at(-1) ?? null,
    log: [
      ...view.log,
      {
        seq,
        type: "SYMPTOM",
        player: "p1",
        target: victim.id,
        disease: "MADNESS",
        penalty: "DISCARD_ALL_MEDICINES",
      },
      {
        seq: seq + 1,
        type: "MEDICINES_LOST",
        player: victim.id,
        count: lost.length,
      },
    ],
  };
}

type Action = { type: string } & Record<string, unknown>;

/** Mô phỏng action trên state mẫu, đủ để thấy hoạt ảnh và chuyển màn. */
export function mockReduce(view: SEView, action: Action): SEView {
  const seq = (view.log.at(-1)?.seq ?? 0) + 1;
  const log = (e: Omit<SELogEntry, "seq">): SELogEntry[] => [
    ...view.log,
    { seq, ...e } as SELogEntry,
  ];
  const cardId = action.cardId as string | undefined;
  const hand = cardId ? view.hand.filter((id) => id !== cardId) : view.hand;
  const played = { ...view.turn, played: view.turn.played + 1 };
  const discard = (ids: string[]) => {
    const pile = [...view.discardPile, ...ids];
    return {
      discardPile: pile,
      discardCount: pile.length,
      discardTop: pile.at(-1) ?? null,
    };
  };
  const mapPlayer = (id: string, fn: (p: SEPlayer) => SEPlayer) =>
    view.players.map((p) => {
      if (p.id !== id) return p;
      const next = fn(p);
      return { ...next, susceptible: susceptibleOf(next.condition) };
    });
  const target = (action.targetId as string | undefined) ?? view.you;

  switch (action.type) {
    case "PLAY_MEDICINE":
      return {
        ...view,
        hand,
        turn: played,
        players: mapPlayer(target, (p) => ({
          ...p,
          condition: p.condition.map((c) =>
            c.cardId === action.onDiseaseCardId
              ? { ...c, medicine: cardId! }
              : c,
          ),
        })),
        log: log({
          type: "MEDICINE",
          player: view.you,
          target,
          disease: diseaseOf(cardId!),
        }),
      };
    case "GIVE_DISEASE":
      return {
        ...view,
        hand,
        turn: played,
        players: mapPlayer(target, (p) => ({
          ...p,
          handCount: p.handCount,
          condition: [
            ...p.condition,
            { cardId: cardId!, key: diseaseOf(cardId!)!, medicine: null },
          ],
        })),
        log: log({
          type: "GIVE",
          player: view.you,
          target,
          disease: diseaseOf(cardId!),
        }),
      };
    case "PLAY_THERAPY": {
      const me = view.players.find((p) => p.id === view.you)!;
      const removed = me.condition.find(
        (c) => c.cardId === action.onDiseaseCardId,
      );
      return {
        ...view,
        hand,
        turn: played,
        ...discard([cardId!, action.onDiseaseCardId as string]),
        players: mapPlayer(view.you, (p) => ({
          ...p,
          condition: p.condition.filter(
            (c) => c.cardId !== action.onDiseaseCardId,
          ),
        })),
        log: log({ type: "THERAPY", player: view.you, disease: removed?.key }),
      };
    }
    case "PLAY_SYMPTOM":
    case "PLAY_RESISTANCE":
    case "PLAY_MISDIAGNOSIS": {
      const medicine = action.medicineCardId as string | undefined;
      return {
        ...view,
        hand,
        turn: played,
        ...discard([cardId!, ...(medicine ? [medicine] : [])]),
        players: medicine
          ? mapPlayer(target, (p) => ({
              ...p,
              condition: p.condition.map((c) =>
                c.medicine === medicine ? { ...c, medicine: null } : c,
              ),
            }))
          : view.players,
        log: log({
          type: kindOf(cardId!),
          player: view.you,
          target,
          disease: medicine ? diseaseOf(medicine) : "ANXIETY",
        }),
      };
    }
    case "END_TURN": {
      const i = view.players.findIndex((p) => p.id === view.turn.playerId);
      const next = view.players[(i + 1) % view.players.length].id;
      return {
        ...view,
        turn: { playerId: next, played: 0, number: view.turn.number + 1 },
        phaseDeadline: Date.now() + 60000,
        log: [
          ...log({ type: "END_TURN", player: view.turn.playerId }),
          { seq: seq + 1, type: "TURN", player: next, drew: 2 },
        ],
      };
    }
    case "RESOLVE_TAKE":
    case "RESOLVE_STEAL": {
      const count =
        action.type === "RESOLVE_TAKE"
          ? action.cardId
            ? 1
            : 0
          : Number(action.count);
      const victim = view.pending?.victim ?? "p2";
      return {
        ...view,
        phase: "MAIN",
        pending: null,
        phaseDeadline: Date.now() + 40000,
        hand: [
          ...view.hand,
          ...(action.cardId ? [action.cardId as string] : []),
          ...Array.from(
            { length: action.type === "RESOLVE_STEAL" ? count : 0 },
            (_, i) => `SYMPTOM_1${i}`,
          ),
        ],
        players: mapPlayer(victim, (p) => ({
          ...p,
          handCount: Math.max(0, p.handCount - count),
        })),
        log: log({
          type: action.type === "RESOLVE_TAKE" ? "TAKE" : "STEAL",
          player: view.you,
          target: victim,
          count,
        }),
      };
    }
    case "RESOLVE_TREMORS":
    case "DISCARD": {
      const ids = (action.cardIds as string[]) ?? [];
      return {
        ...view,
        phase: "MAIN",
        pending: null,
        hand: view.hand.filter((id) => !ids.includes(id)),
        ...discard(ids),
        log: log({
          type: action.type === "DISCARD" ? "DISCARD" : "TREMORS",
          player: view.you,
          count: ids.length,
          inTime: true,
        }),
      };
    }
    default:
      return view;
  }
}
