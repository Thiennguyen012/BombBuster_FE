"use client";

import PlayerFace from "../../PlayerFace";
import React, { useEffect, useState } from "react";
import type { CatanView } from "../../../lib/games/catan/types";
import { playerColor } from "../../../lib/games/catan/text";

const POPUP_W = 180;
const GAP = 12;

/** Đỉnh nằm trên ô lục giác (khoảng cách tới tâm ô = 1 cạnh, đơn vị toạ độ của bàn). */
const ON_HEX = 1.05;

/**
 * Popup nhỏ cạnh ô Kẻ cướp vừa đặt (§6.1): liệt kê người có làng/thành phố trên ô đó,
 * chạm vào một người để lấy 1 lá của họ. Người hết bài hiện mờ, không chọn được.
 */
export default function StealPicker({
  view,
  nameOf,
  onSteal,
}: {
  view: CatanView;
  nameOf: (id: string) => string;
  onSteal: (playerId: string) => void;
}) {
  const hexId = view.board.robberHex;
  const candidates = new Set(view.legal?.stealFrom ?? []);

  // Chủ các công trình trên ô (trừ mình), theo thứ tự đi.
  const hex = view.board.hexes.find((h) => h.id === hexId);
  const owners = new Set<string>();
  if (hex) {
    for (const v of view.board.vertices) {
      const owner = view.buildings[v.id]?.owner;
      if (
        owner &&
        owner !== view.you &&
        Math.hypot(v.x - hex.x, v.y - hex.y) < ON_HEX
      ) {
        owners.add(owner);
      }
    }
  }
  for (const id of candidates) owners.add(id);
  const players = view.order
    .filter((id) => owners.has(id))
    .map((id) => view.players.find((p) => p.id === id))
    .filter((p): p is CatanView["players"][number] => !!p);

  // Vị trí trên màn hình: bên phải ô Kẻ cướp (sát mép phải thì lật sang trái), đo sau khi vẽ.
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = document.querySelector(`[data-testid="ct-hex-${hexId}"]`);
        if (!el) return;
        const r = el.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let left = r.right + GAP;
        if (left + POPUP_W > vw - 8) left = Math.max(8, r.left - GAP - POPUP_W);
        const top = Math.min(
          Math.max(8, r.top + r.height / 2 - 60),
          Math.max(8, vh - 200),
        );
        setPos({ left, top });
      });
    };
    place();
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", place);
    };
  }, [hexId]);

  return (
    <div
      className="ct-trade-picker ct-steal-picker"
      role="dialog"
      aria-label="Chọn người để lấy 1 lá"
      data-testid="ct-steal-picker"
      style={
        pos
          ? { left: pos.left, top: pos.top }
          : { left: "50%", top: "40%", transform: "translateX(-50%)" }
      }
    >
      <header className="ct-trade-picker-head">
        <b>Cướp tài nguyên của</b>
      </header>
      <ul className="ct-trade-picker-list">
        {players.map((p) => {
          const name = nameOf(p.id);
          const can = candidates.has(p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                className="ct-trade-picker-row"
                disabled={!can}
                onClick={() => onSteal(p.id)}
                data-testid={`ct-steal-${p.id}`}
                style={{ "--pc": playerColor(p.seat) } as React.CSSProperties}
              >
                <span className="ct-trade-picker-avatar" aria-hidden="true">
                  <PlayerFace playerId={p.id} name={name} />
                </span>
                <span className="ct-trade-picker-who">
                  <b>{name}</b>
                  <small>
                    {can ? `${p.publicVP} điểm` : "Hết bài · không lấy được"}
                  </small>
                </span>
                <span
                  className="ct-trade-picker-cards"
                  title={`${p.handCount} lá tài nguyên`}
                >
                  <b>{p.handCount}</b> lá
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
