"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import type { DevCard, Resource } from "../../../lib/games/catan/types";
import {
  COST,
  DEV_NAME,
  DEV_TEXT,
  PIECE_NAME,
  RESOURCE_NAME,
  TERRAIN_NAME,
  TERRAIN_RESOURCE,
} from "../../../lib/games/catan/text";
import {
  devCardImage,
  resourceCardImage,
} from "../../../lib/games/catan/assets";

export type ZoomTarget =
  { kind: "RESOURCE"; resource: Resource } | { kind: "DEV"; card: DevCard };

/** Lá tài nguyên lấy từ ô nào và dùng để xây gì (suy ra từ bảng giá, không viết tay). */
function resourceText(resource: Resource) {
  const terrain = Object.entries(TERRAIN_RESOURCE).find(
    ([, r]) => r === resource,
  )?.[0] as keyof typeof TERRAIN_NAME | undefined;
  const uses = (Object.keys(COST) as (keyof typeof COST)[])
    .filter((piece) => (COST[piece][resource] ?? 0) > 0)
    .map((piece) => `${PIECE_NAME[piece]} (${COST[piece][resource]})`);
  return {
    source: terrain
      ? `Nhận từ ô ${TERRAIN_NAME[terrain]} khi xúc xắc ra đúng số của ô có nhà bạn kề bên.`
      : "",
    uses: uses.length ? `Dùng để: ${uses.join(", ")}.` : "",
  };
}

const DEV_EXTRA: Partial<Record<DevCard, string>> = {
  KNIGHT: "Mỗi Hiệp sĩ đã chơi tính vào Đạo quân mạnh nhất (cần ít nhất 3).",
};

/**
 * Xem lá phóng to kèm giải thích (giống cách xem lá của Mèo nổ): nền tối, lá to bên trái,
 * tên và chức năng bên cạnh. Nhấn ra ngoài hoặc Esc để đóng.
 */
export function CardZoom({
  target,
  count,
  playable = false,
  note,
  caption,
  onPlay,
  onClose,
}: {
  target: ZoomTarget;
  count: number;
  playable?: boolean;
  /** Lý do chưa chơi được (vd. vừa mua). */
  note?: string;
  /** Thay cho dòng "Bạn đang có N lá" (vd. "Dorayaki đã chơi lá này"). */
  caption?: string;
  onPlay?: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isDev = target.kind === "DEV";
  const name = isDev ? DEV_NAME[target.card] : RESOURCE_NAME[target.resource];
  const image = isDev
    ? devCardImage(target.card)
    : resourceCardImage(target.resource);
  const res = isDev ? null : resourceText(target.resource);

  return createPortal(
    <div
      className="ct-zoom-layer"
      role="dialog"
      aria-modal="true"
      aria-label={`Xem lá ${name}`}
      data-testid="ct-card-zoom"
      onClick={onClose}
    >
      <div className="ct-zoom-body" onClick={(e) => e.stopPropagation()}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá trong bộ asset */}
        <img src={image} alt="" className="ct-zoom-card" />
        <div className="ct-zoom-info">
          <small>{isDev ? "Lá phát triển" : "Lá tài nguyên"}</small>
          <h2>{name}</h2>
          <p className="ct-zoom-count">
            {caption ?? (
              <>
                Bạn đang có <b>{count}</b> lá
              </>
            )}
          </p>
          {isDev ? (
            <>
              <p>{DEV_TEXT[target.card]}</p>
              {DEV_EXTRA[target.card] && (
                <p className="ct-zoom-muted">{DEV_EXTRA[target.card]}</p>
              )}
              {target.card !== "VICTORY_POINT" && (
                <p className="ct-zoom-muted">
                  Mỗi lượt chỉ chơi 1 lá phát triển; lá vừa mua phải chờ lượt
                  sau.
                </p>
              )}
            </>
          ) : (
            <>
              {res?.source && <p>{res.source}</p>}
              {res?.uses && <p>{res.uses}</p>}
              <p className="ct-zoom-muted">
                Đổi với ngân hàng theo tỉ lệ 4:1, hoặc rẻ hơn nếu bạn có cảng.
              </p>
            </>
          )}
          {note && <p className="ct-zoom-note">{note}</p>}
          <div className="ct-zoom-actions">
            {isDev && playable && onPlay && (
              <button
                type="button"
                className="ct-zoom-play"
                onClick={() => {
                  onPlay();
                  onClose();
                }}
                data-testid="ct-zoom-play"
              >
                Chơi lá này
              </button>
            )}
            <button type="button" className="ct-zoom-close" onClick={onClose}>
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
