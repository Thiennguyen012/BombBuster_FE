"use client";

import React, { useState } from "react";
import { diseaseName } from "../../../lib/games/side-effect/cards";
import type { SEView } from "../../../lib/games/side-effect/types";
import { GameModal } from "../../ui/GameDialogs";
import { SeCard } from "./SeCard";
import { TimerRing } from "./TurnHud";

export function useToggle(limit: number) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) =>
    setPicked((cur) =>
      cur.includes(id)
        ? cur.filter((x) => x !== id)
        : cur.length < limit
          ? [...cur, id]
          : cur,
    );
  return [picked, toggle] as const;
}

export function CardPicker({
  cards,
  picked,
  onToggle,
}: {
  cards: string[];
  picked: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="se-picker">
      {cards.map((id) => (
        <SeCard
          key={id}
          cardId={id}
          selected={picked.includes(id)}
          onClick={() => onToggle(id)}
        />
      ))}
      {cards.length === 0 && <p className="se-empty">Không có lá nào.</p>}
    </div>
  );
}

function Countdown({
  remaining,
  total,
}: {
  remaining: number | null;
  total: number;
}) {
  return (
    <div className="se-modal-timer">
      <TimerRing remaining={remaining} total={total} size={40} />
    </div>
  );
}

type Pending = NonNullable<SEView["pending"]>;

/**
 * Modal hình phạt cho người phải xử lý:
 * - Rối Loạn Lo Âu (kẻ tấn công): xem bài nạn nhân, lấy 0–1 lá, 20 giây.
 * - Nghiện Cờ Bạc (kẻ tấn công): chọn rút ngẫu nhiên 0–3 lá.
 * - Chứng Run (nạn nhân): chọn 3 lá để bỏ trước khi hết giờ.
 */
export function PenaltyModal({
  pending,
  you,
  hand,
  victimName,
  remaining,
  onTake,
  onSteal,
  onTremors,
}: {
  pending: Pending;
  you: string;
  hand: string[];
  victimName: string;
  remaining: number | null;
  onTake: (cardId: string | null) => void;
  onSteal: (count: number) => void;
  onTremors: (cardIds: string[]) => void;
}) {
  if (pending.type === "DISCARD_3_OR_HAND") {
    return pending.victim === you ? (
      <TremorsModal hand={hand} remaining={remaining} onDiscard={onTremors} />
    ) : null;
  }
  if (pending.attacker !== you) return null;
  if (pending.type === "REVEAL_HAND_TAKE_1") {
    return (
      <AnxietyModal
        pending={pending}
        victimName={victimName}
        remaining={remaining}
        onTake={onTake}
      />
    );
  }
  const max = Math.min(3, pending.victimHandCount);
  return (
    <GameModal title={`Rút bài của ${victimName}`}>
      <Countdown remaining={remaining} total={10} />
      <p className="mb-3 text-sm text-slate-300">
        {diseaseName(pending.disease)}: rút ngẫu nhiên tối đa 3 lá ({victimName}{" "}
        có {pending.victimHandCount} lá). Hết giờ thì rút đủ.
      </p>
      <div className="gu-actions">
        {Array.from({ length: max + 1 }, (_, n) => (
          <button
            key={n}
            type="button"
            className={n === max ? "gu-primary" : "gu-secondary"}
            onClick={() => onSteal(n)}
          >
            {n === 0 ? "Không rút" : `Rút ${n} lá`}
          </button>
        ))}
      </div>
    </GameModal>
  );
}

function AnxietyModal({
  pending,
  victimName,
  remaining,
  onTake,
}: {
  pending: Pending;
  victimName: string;
  remaining: number | null;
  onTake: (cardId: string | null) => void;
}) {
  const [picked, toggle] = useToggle(1);
  return (
    <GameModal title={`Bài trên tay của ${victimName}`} wide>
      <Countdown remaining={remaining} total={20} />
      <p className="mb-3 text-sm text-slate-300">
        {diseaseName(pending.disease)}: chỉ bạn thấy bài này. Lấy 1 lá hoặc bỏ
        qua.
      </p>
      <CardPicker
        cards={pending.victimHand ?? []}
        picked={picked}
        onToggle={toggle}
      />
      <div className="gu-actions">
        <button
          type="button"
          className="gu-secondary"
          onClick={() => onTake(null)}
        >
          Không lấy
        </button>
        <button
          type="button"
          className="gu-primary"
          disabled={picked.length !== 1}
          onClick={() => onTake(picked[0])}
        >
          Lấy lá này
        </button>
      </div>
    </GameModal>
  );
}

function TremorsModal({
  hand,
  remaining,
  onDiscard,
}: {
  hand: string[];
  remaining: number | null;
  onDiscard: (cardIds: string[]) => void;
}) {
  const [picked, toggle] = useToggle(3);
  return (
    <GameModal title="Chứng Run: bỏ 3 lá!" wide tone="red">
      <Countdown remaining={remaining} total={5} />
      <p className="mb-3 text-sm text-slate-300">
        Chọn thật nhanh 3 lá để bỏ. Không kịp thì mất cả bài trên tay.
      </p>
      <CardPicker cards={hand} picked={picked} onToggle={toggle} />
      <div className="gu-actions">
        <button
          type="button"
          className="gu-primary"
          disabled={picked.length !== 3}
          onClick={() => onDiscard(picked)}
          data-testid="se-tremors-confirm"
        >
          Bỏ {picked.length}/3 lá
        </button>
      </div>
    </GameModal>
  );
}

/** Bỏ bài dư cuối lượt (tay quá 6 lá). */
export function DiscardModal({
  hand,
  remaining,
  onDiscard,
}: {
  hand: string[];
  remaining: number | null;
  onDiscard: (cardIds: string[]) => void;
}) {
  const need = Math.max(0, hand.length - 6);
  const [picked, toggle] = useToggle(need);
  return (
    <GameModal title={`Bỏ ${need} lá`} wide>
      <Countdown remaining={remaining} total={15} />
      <p className="mb-3 text-sm text-slate-300">
        Cuối lượt chỉ được giữ 6 lá. Chọn {need} lá để bỏ; hết giờ thì bỏ ngẫu
        nhiên.
      </p>
      <CardPicker cards={hand} picked={picked} onToggle={toggle} />
      <div className="gu-actions">
        <button
          type="button"
          className="gu-primary"
          disabled={picked.length !== need}
          onClick={() => onDiscard(picked)}
        >
          Bỏ {picked.length}/{need} lá
        </button>
      </div>
    </GameModal>
  );
}
