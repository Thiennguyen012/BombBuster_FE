"use client";

import React from "react";
import { cardImage, diseaseName } from "../../../lib/games/side-effect/cards";
import {
  ROW_FACTOR,
  STACK_FACTOR,
  type Size,
} from "../../../lib/games/side-effect/seatLayout";
import type { SEConditionEntry } from "../../../lib/games/side-effect/types";

export type ZoomHandler = (cards: string[] | null, el?: HTMLElement) => void;

/** Cách tô sáng một Bệnh Lý khi đang chọn lá. */
export type StackMark = "target" | "symptom" | "swap" | null;

/**
 * Một Bệnh Lý trên Thể Trạng. Đã chữa thì lá Thuốc đè lên, lệch xuống 28% và sang phải 6%,
 * nghiêng 2°, để phần trên lá Bệnh (tên và hình phạt in ngược) vẫn lộ ra.
 */
export function DiseaseStack({
  entry,
  card,
  mark,
  medicineTarget,
  counterRotate = 0,
  onPick,
  onPickMedicine,
  onZoom,
  dropProps,
}: {
  entry: SEConditionEntry;
  card: Size;
  mark: StackMark;
  medicineTarget: boolean;
  /** Xoay ngược nhãn chữ để luôn đọc thẳng (ghế đã xoay). */
  counterRotate?: number;
  onPick?: () => void;
  onPickMedicine?: () => void;
  onZoom?: ZoomHandler;
  dropProps?: (onDrop: () => void) => React.HTMLAttributes<HTMLElement>;
}) {
  const name = diseaseName(entry.key);
  const treated = entry.medicine !== null;
  const pickable = (mark === "target" || mark === "symptom") && !!onPick;
  const DisTag = pickable ? "button" : "div";
  const MedTag = medicineTarget && onPickMedicine ? "button" : "div";
  const cards = treated ? [entry.cardId, entry.medicine!] : [entry.cardId];
  const zoomIn = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse") onZoom?.(cards, e.currentTarget);
  };
  const zoomOut = () => onZoom?.(null);
  return (
    <div
      className={`se-stack ${treated ? "is-treated" : ""} ${mark ? `is-${mark}` : ""}`}
      style={{
        width: card.w,
        height: treated ? card.h * STACK_FACTOR : card.h,
      }}
      data-stack-id={entry.cardId}
      data-fly-id={`stack:${entry.cardId}`}
      data-card-id={entry.cardId}
      onPointerEnter={zoomIn}
      onPointerLeave={zoomOut}
    >
      <DisTag
        {...(pickable
          ? {
              type: "button" as const,
              onClick: onPick,
              onFocus: (e: React.FocusEvent<HTMLElement>) =>
                onZoom?.(cards, e.currentTarget),
              onBlur: zoomOut,
              ...dropProps?.(onPick!),
            }
          : {})}
        className="se-stack-dis"
        aria-label={`${name}${treated ? " (đã điều trị)" : ""}`}
        style={{ width: card.w, height: card.h }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh */}
        <img src={cardImage(entry.cardId)} alt={name} draggable={false} />
      </DisTag>
      {treated && (
        <MedTag
          {...(MedTag === "button"
            ? {
                type: "button" as const,
                onClick: onPickMedicine,
                ...dropProps?.(onPickMedicine!),
              }
            : {})}
          className={`se-stack-med ${medicineTarget ? "is-target" : ""}`}
          aria-label={`Thuốc ${name}`}
          data-card-id={entry.medicine!}
          data-fly-id={`med:${entry.medicine}`}
          style={{
            width: card.w,
            height: card.h,
            top: card.h * (STACK_FACTOR - 1),
            left: card.w * 0.06,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh */}
          <img
            src={cardImage(entry.medicine!)}
            alt={`Trị ${name}`}
            draggable={false}
          />
        </MedTag>
      )}
      {!treated && (
        <span
          className="se-stack-badge"
          style={
            counterRotate
              ? { transform: `translateX(-50%) rotate(${counterRotate}deg)` }
              : undefined
          }
        >
          Chưa chữa
        </span>
      )}
    </div>
  );
}

/**
 * Hàng Thể Trạng: 3–4 lá cách nhau 8% chiều rộng; nhiều hơn 4 lá thì xếp chồng mép để
 * hàng không dài quá chỗ dành cho 4 lá.
 */
export function Condition({
  entries,
  card,
  marks,
  medicineTarget,
  counterRotate,
  label,
  onPick,
  onPickMedicine,
  onZoom,
  dropProps,
}: {
  entries: SEConditionEntry[];
  card: Size;
  marks: Record<string, StackMark>;
  medicineTarget: boolean;
  counterRotate?: number;
  label: string;
  onPick?: (entry: SEConditionEntry) => void;
  onPickMedicine?: (entry: SEConditionEntry) => void;
  onZoom?: ZoomHandler;
  dropProps?: (onDrop: () => void) => React.HTMLAttributes<HTMLElement>;
}) {
  const n = entries.length;
  const maxW = card.w * ROW_FACTOR;
  const natural = card.w * 0.08;
  const gap =
    n <= 4
      ? natural
      : Math.min(natural, (maxW - card.w * 1.06) / (n - 1) - card.w);
  return (
    <div
      className="se-condition"
      style={{ gap: `${gap}px` }}
      aria-label={label}
      role="group"
    >
      {entries.map((entry) => (
        <DiseaseStack
          key={entry.cardId}
          entry={entry}
          card={card}
          mark={marks[entry.cardId] ?? null}
          medicineTarget={medicineTarget}
          counterRotate={counterRotate}
          onPick={onPick ? () => onPick(entry) : undefined}
          onPickMedicine={
            onPickMedicine ? () => onPickMedicine(entry) : undefined
          }
          onZoom={onZoom}
          dropProps={dropProps}
        />
      ))}
      {n === 0 && <p className="se-healthy">Khỏe mạnh</p>}
    </div>
  );
}
