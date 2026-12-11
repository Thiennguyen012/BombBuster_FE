"use client";

import React from "react";
import { cardType } from "../../../lib/games/exploding-kittens/cards";
import { CardView } from "./CardView";

/**
 * Vừa đánh See the Future: 3 lá trên cùng chồng rút hiện ở giữa màn hình (chỉ mình thấy),
 * bấm OK để đóng. Xem lại ở ô "See the Future" (cột bên / ngăn kéo cạnh nút cài đặt).
 */
export function PeekModal({
  cards,
  onClose,
}: {
  cards: string[];
  onClose: () => void;
}) {
  const kitten = cards.some((id) => cardType(id) === "EXPLODING_KITTEN");
  return (
    <div
      className="gu-overlay ek-peek-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ek-peek-title"
      data-testid="ek-peek-modal"
      onClick={onClose}
    >
      <div
        className="ek-peek-panel"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="ek-peek-title">See the Future</h2>
        <p className="ek-peek-sub">Chỉ bạn thấy · lá #1 là lá rút tiếp theo</p>
        <ol className="ek-peek-cards">
          {cards.map((id, index) => (
            <li key={`${id}-${index}`}>
              <CardView cardId={id} size="fluid" />
              <span>#{index + 1}</span>
            </li>
          ))}
        </ol>
        {kitten && <p className="ek-peek-warn">Có Mèo Nổ trong 3 lá này</p>}
        <button
          type="button"
          className="ek-peek-ok"
          autoFocus
          onClick={onClose}
        >
          OK
        </button>
      </div>
    </div>
  );
}
