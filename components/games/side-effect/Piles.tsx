"use client";

import React, { useState } from "react";
import {
  CARD_BACK_IMAGE,
  cardImage,
  cardTitle,
} from "../../../lib/games/side-effect/cards";
import type { Size } from "../../../lib/games/side-effect/seatLayout";
import { GameModal } from "../../ui/GameDialogs";
import { SeCard } from "./SeCard";

/** Góc nghiêng cố định theo mã lá (−6°…6°) để lá trên cùng không nhảy mỗi lần vẽ lại. */
export function tiltOf(cardId: string): number {
  let h = 0;
  for (const ch of cardId) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (Math.abs(h) % 13) - 6;
}

export function DrawPile({ count, card }: { count: number; card: Size }) {
  const layers = Math.min(4, Math.max(1, Math.ceil(count / 12)));
  return (
    <div
      className="se-pile"
      style={{ width: card.w + 6, height: card.h + 6 }}
      data-fly-id="pile:draw"
      aria-label={`Chồng rút còn ${count} lá`}
      role="img"
    >
      {count > 0 ? (
        Array.from({ length: layers }, (_, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- mặt sau lá bài
          <img
            key={i}
            src={CARD_BACK_IMAGE}
            alt=""
            draggable={false}
            style={{
              width: card.w,
              height: card.h,
              transform: `translate(${(layers - 1 - i) * 1.5}px, ${(layers - 1 - i) * -1.5}px)`,
            }}
          />
        ))
      ) : (
        <span
          className="se-pile-empty"
          style={{ width: card.w, height: card.h }}
        >
          Hết bài
        </span>
      )}
      <span className="se-pile-count">{count}</span>
    </div>
  );
}

export function DiscardPile({ pile, card }: { pile: string[]; card: Size }) {
  const [open, setOpen] = useState(false);
  const top = pile.at(-1) ?? null;
  return (
    <>
      <button
        type="button"
        className="se-pile se-pile-discard"
        style={{ width: card.w + 6, height: card.h + 6 }}
        data-fly-id="pile:discard"
        aria-label={`Chồng bỏ: ${pile.length} lá. Bấm để xem`}
        onClick={() => setOpen(true)}
        disabled={pile.length === 0}
      >
        {top ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh lá bài tĩnh
          <img
            src={cardImage(top)}
            alt={cardTitle(top)}
            draggable={false}
            style={{
              width: card.w,
              height: card.h,
              transform: `rotate(${tiltOf(top)}deg)`,
            }}
          />
        ) : (
          <span
            className="se-pile-empty"
            style={{ width: card.w, height: card.h }}
          >
            Chồng bỏ
          </span>
        )}
        {pile.length > 0 && (
          <span className="se-pile-count">{pile.length}</span>
        )}
      </button>
      {open && (
        <GameModal title={`Chồng bỏ (${pile.length} lá)`} wide>
          <p className="mb-2 text-sm text-slate-300">Lá mới bỏ nhất ở đầu.</p>
          <div className="se-picker se-discard-list">
            {[...pile].reverse().map((id, i) => (
              <SeCard key={`${id}-${i}`} cardId={id} />
            ))}
          </div>
          <div className="gu-actions">
            <button
              type="button"
              className="gu-primary"
              autoFocus
              onClick={() => setOpen(false)}
            >
              Đóng
            </button>
          </div>
        </GameModal>
      )}
    </>
  );
}
