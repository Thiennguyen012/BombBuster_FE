"use client";

import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  cardImage,
  cardName,
  NAMEABLE_TYPES,
} from "../../../lib/games/exploding-kittens/cards";
import { IconX } from "./icons";

/** Bỏ dấu, chữ thường: gõ "meo" vẫn ra "Mèo". */
const fold = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

/**
 * Bộ ba: gọi tên 1 lá muốn lấy. Menu trượt ra từ cạnh phải: ô tìm + lưới ảnh 3 cột (cuộn xem thêm).
 * Gắn vào body vì nút mở nằm trong lá bài đang xoay (position: fixed sẽ lệch).
 */
export function NamePicker({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (type: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return q
      ? NAMEABLE_TYPES.filter((type) => fold(cardName(type)).includes(q))
      : NAMEABLE_TYPES;
  }, [query]);

  return createPortal(
    <div
      className="gu-overlay ek-name-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ek-name-title"
      data-testid="ek-name-picker"
      onClick={onClose}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div
        className="ek-name-panel"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ek-name-head">
          <h2 id="ek-name-title">Gọi tên 1 lá</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="ek-name-close"
          >
            <IconX size={16} />
          </button>
        </div>
        <input
          type="search"
          // Màn cảm ứng: không tự bật bàn phím che mất lưới lá.
          autoFocus={!window.matchMedia?.("(pointer: coarse)").matches}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && shown.length > 0) onPick(shown[0]);
          }}
          placeholder="Tìm lá..."
          aria-label="Tìm lá"
          className="ek-name-search"
        />
        {shown.length > 0 ? (
          <ul className="ek-name-grid" aria-label="Các lá có thể gọi tên">
            {shown.map((type) => {
              const image = cardImage(`${type}_01`);
              return (
                <li key={type}>
                  <button
                    type="button"
                    aria-pressed={value === type}
                    aria-label={cardName(type)}
                    onClick={() => onPick(type)}
                    className="ek-name-card"
                    style={
                      image ? { backgroundImage: `url("${image}")` } : undefined
                    }
                  >
                    <span>{cardName(type)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="ek-name-empty">Không có lá nào khớp</p>
        )}
      </div>
    </div>,
    document.body,
  );
}
