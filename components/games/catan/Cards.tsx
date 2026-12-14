"use client";

import React from "react";
import type { Cards, DevCard, Resource } from "../../../lib/games/catan/types";
import {
  DEV_NAME,
  RESOURCES,
  RESOURCE_NAME,
} from "../../../lib/games/catan/text";
import {
  devCardImage,
  diceImage,
  resourceCardImage,
} from "../../../lib/games/catan/assets";

/** Thẻ/chip tài nguyên dùng ảnh từ bộ asset. */
export function ResourceChip({
  resource,
  count,
  muted = false,
  size = "md",
}: {
  resource: Resource;
  count?: number;
  muted?: boolean;
  size?: "sm" | "md";
}) {
  return (
    <span
      className={`ct-chip ct-chip-${size} ${muted ? "is-muted" : ""}`}
      title={RESOURCE_NAME[resource]}
      aria-label={`${count ?? ""} ${RESOURCE_NAME[resource]}`.trim()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh nhỏ */}
      <img
        src={resourceCardImage(resource)}
        alt=""
        aria-hidden="true"
        className="ct-chip-img"
      />
      {count !== undefined && <b className="ct-chip-count">{count}</b>}
    </span>
  );
}

/** Dãy chip cho một bộ lá (bỏ loại bằng 0). */
export function CardsInline({
  cards,
  empty = "—",
}: {
  cards: Cards;
  empty?: string;
}) {
  const items = RESOURCES.filter((r) => (cards[r] ?? 0) > 0);
  if (!items.length) return <span className="text-slate-500">{empty}</span>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {items.map((r) => (
        <ResourceChip key={r} resource={r} count={cards[r]} size="sm" />
      ))}
    </span>
  );
}

/**
 * Chọn số lá từng loại. `max` giới hạn theo loại (vd. bài trên tay); `limit` giới hạn tổng.
 */
export function CardPicker({
  value,
  onChange,
  max,
  limit,
  testId,
}: {
  value: Cards;
  onChange: (next: Cards) => void;
  max?: Partial<Record<Resource, number>>;
  limit?: number;
  testId?: string;
}) {
  const total = RESOURCES.reduce((sum, r) => sum + (value[r] ?? 0), 0);
  const set = (r: Resource, n: number) => onChange({ ...value, [r]: n });
  return (
    <div className="ct-picker" data-testid={testId}>
      {RESOURCES.map((r) => {
        const n = value[r] ?? 0;
        const cap = max?.[r] ?? 19;
        const canAdd = n < cap && (limit === undefined || total < limit);
        return (
          <div key={r} className="ct-picker-col">
            <button
              type="button"
              className="ct-step"
              aria-label={`Thêm ${RESOURCE_NAME[r]}`}
              disabled={!canAdd}
              onClick={() => set(r, n + 1)}
            >
              +
            </button>
            <ResourceChip resource={r} count={n} muted={n === 0} />
            <button
              type="button"
              className="ct-step"
              aria-label={`Bớt ${RESOURCE_NAME[r]}`}
              disabled={n === 0}
              onClick={() => set(r, n - 1)}
            >
              −
            </button>
            {max && (
              <span className="text-[10px] tabular-nums text-slate-500">
                có {max[r] ?? 0}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Chọn một loại tài nguyên. */
export function ResourceChoice({
  value,
  onChange,
  disabled,
}: {
  value: Resource | null;
  onChange: (r: Resource) => void;
  disabled?: (r: Resource) => boolean;
}) {
  return (
    <div className="ct-choice" role="radiogroup">
      {RESOURCES.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          disabled={disabled?.(r)}
          className={`ct-choice-item ${value === r ? "is-on" : ""}`}
          onClick={() => onChange(r)}
        >
          <ResourceChip resource={r} />
          <span>{RESOURCE_NAME[r]}</span>
        </button>
      ))}
    </div>
  );
}

/** Lá phát triển trên tay. */
export function DevCardView({
  card,
  count,
  fresh,
  playable,
  onPlay,
}: {
  card: DevCard;
  count: number;
  fresh: number;
  playable: boolean;
  onPlay?: () => void;
}) {
  return (
    <button
      type="button"
      className={`ct-dev ct-dev-${card.toLowerCase()} ${playable ? "is-playable" : ""}`}
      disabled={!playable}
      onClick={onPlay}
      title={
        card === "VICTORY_POINT"
          ? "Tự tính vào điểm của bạn"
          : fresh >= count
            ? "Lá vừa mua, chơi được từ lượt sau"
            : DEV_NAME[card]
      }
      data-testid={`ct-dev-${card}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh nhỏ */}
      <img
        src={devCardImage(card)}
        alt=""
        aria-hidden="true"
        className="ct-dev-img"
      />
      <span className="ct-dev-name">{DEV_NAME[card]}</span>
      {count > 1 && <b className="ct-dev-count">×{count}</b>}
      {fresh > 0 && <span className="ct-dev-new">mới</span>}
    </button>
  );
}

/** Mặt xúc xắc. */
export function Die({ value }: { value: number }) {
  // Chưa tung: mặt trống.
  if (value < 1 || value > 6)
    return <span className="ct-die is-blank" aria-hidden="true" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh nhỏ, không cần tối ưu
    <img src={diceImage(value)} alt={`${value}`} className="ct-die" />
  );
}
