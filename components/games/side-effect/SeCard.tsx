"use client";

import React from "react";
import {
  CARD_BACK_IMAGE,
  KIND_LABEL,
  cardHint,
  cardImage,
  cardTitle,
  disease,
  diseaseName,
  diseaseOf,
  kindOf,
  mayCauseOf,
} from "../../../lib/games/side-effect/cards";

/** Mô tả đầy đủ của lá (tooltip, trình đọc màn hình): ảnh lá chữ nhỏ, khó đọc khi thu nhỏ. */
export function cardDescription(cardId: string): string {
  const kind = kindOf(cardId);
  const title = cardTitle(cardId);
  if (kind === "DISEASE") {
    const info = disease(diseaseOf(cardId));
    return `${KIND_LABEL[kind]} ${title}: ${info?.penaltyText ?? ""}`;
  }
  if (kind === "MEDICINE") {
    return `${title}. Có thể gây ra: ${mayCauseOf(cardId).map(diseaseName).join(", ")}`;
  }
  return `${title}: ${cardHint(cardId)}`;
}

/**
 * Một lá bài (ảnh mặt trước). `size="sm"` dùng trên Thể Trạng, `"md"` trên tay.
 */
export function SeCard({
  cardId,
  size = "md",
  selected = false,
  target = false,
  dim = false,
  onClick,
  label,
  testId,
}: {
  cardId: string;
  size?: "sm" | "md";
  selected?: boolean;
  target?: boolean;
  dim?: boolean;
  onClick?: () => void;
  label?: string;
  testId?: string;
}) {
  const kind = kindOf(cardId);
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={`se-card se-card-${size} se-kind-${kind.toLowerCase()} ${selected ? "is-selected" : ""} ${target ? "is-target" : ""} ${dim ? "is-dim" : ""}`}
      data-card-id={cardId}
      data-testid={testId}
      title={cardDescription(cardId)}
      aria-label={label ?? cardTitle(cardId)}
      aria-pressed={onClick && selected ? true : undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh */}
      <img
        src={cardImage(cardId)}
        alt={cardTitle(cardId)}
        draggable={false}
        className="se-card-img"
      />
    </Tag>
  );
}

export function CardBack({ count }: { count: number }) {
  return (
    <div className="se-card se-card-md se-card-back" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh mặt sau tĩnh */}
      <img
        src={CARD_BACK_IMAGE}
        alt=""
        draggable={false}
        className="se-card-img"
      />
      <span className="se-back-count">{count}</span>
    </div>
  );
}
