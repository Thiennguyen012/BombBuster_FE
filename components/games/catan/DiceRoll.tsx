"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Xúc xắc lăn ~1,1 giây, dừng hiện kết quả 3 giây rồi mờ đi 0,3 giây. */
export const DICE_ROLL_MS = 1100 + 3000 + 300;
/** Sau khi xúc xắc tắt: thời gian hiệu ứng chia tài nguyên cho người được hưởng. */
export const PRODUCE_MS = 3000;

/**
 * Mặt nào nằm ở đâu trên khối: trước 1, sau 6, phải 3, trái 4, trên 2, dưới 5.
 * Góc xoay cuối để đưa mặt `v` ra phía trước.
 */
const FACE_TO_FRONT: Record<number, string> = {
  1: "rotateX(0deg) rotateY(0deg)",
  6: "rotateX(0deg) rotateY(180deg)",
  3: "rotateX(0deg) rotateY(-90deg)",
  4: "rotateX(0deg) rotateY(90deg)",
  2: "rotateX(-90deg) rotateY(0deg)",
  5: "rotateX(90deg) rotateY(0deg)",
};
const FACES: [number, string][] = [
  [1, "translateZ(var(--half))"],
  [6, "rotateY(180deg) translateZ(var(--half))"],
  [3, "rotateY(90deg) translateZ(var(--half))"],
  [4, "rotateY(-90deg) translateZ(var(--half))"],
  [2, "rotateX(90deg) translateZ(var(--half))"],
  [5, "rotateX(-90deg) translateZ(var(--half))"],
];

/** Ô có chấm trên lưới 3×3 (đánh số 1–9 theo hàng) của từng mặt. */
const PIPS: Record<number, number[]> = {
  1: [5],
  2: [3, 7],
  3: [3, 5, 7],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

function Face({ value, transform }: { value: number; transform: string }) {
  return (
    <span className="ct-roll-face" style={{ transform }}>
      {Array.from({ length: 9 }, (_, i) => (
        <span
          key={i}
          className={PIPS[value].includes(i + 1) ? "ct-roll-pip" : undefined}
        />
      ))}
    </span>
  );
}

/** Nhiễu cố định theo khoá lần tung để mỗi lần xoay một kiểu nhưng không đổi khi render lại. */
function seeded(key: string, salt: number) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

function Die3D({
  value,
  rollKey,
  index,
}: {
  value: number;
  rollKey: string;
  index: number;
}) {
  const r = (salt: number) => seeded(rollKey, salt + index * 31);
  // Xoay xuất phát nhiều vòng rồi dừng ở góc cho mặt `value`.
  const spin = {
    "--sx": `${720 + Math.round(r(1) * 360)}deg`,
    "--sy": `${-720 - Math.round(r(2) * 360)}deg`,
    "--sz": `${Math.round(r(3) * 180) - 90}deg`,
    "--final": FACE_TO_FRONT[value] ?? FACE_TO_FRONT[1],
    "--tilt": `${Math.round(r(4) * 24) - 12}deg`,
    animationDelay: `${index * 90}ms`,
  } as React.CSSProperties;
  return (
    <span className={`ct-roll-die is-${index === 0 ? "left" : "right"}`}>
      <span className="ct-roll-tilt" style={spin}>
        <span className="ct-roll-cube" style={spin}>
          {/* Lõi đặc: lấp khe ở các góc bo để cạnh xúc xắc không bị hở. */}
          <span className="ct-roll-core" />
          <span
            className="ct-roll-core"
            style={{ transform: "rotateY(90deg)" }}
          />
          <span
            className="ct-roll-core"
            style={{ transform: "rotateX(90deg)" }}
          />
          {FACES.map(([face, transform]) => (
            <Face key={face} value={face} transform={transform} />
          ))}
        </span>
      </span>
    </span>
  );
}

/**
 * Lớp phủ tung xúc xắc giữa màn hình: hai khối 3D bay vào, xoay rồi dừng đúng mặt máy chủ trả về,
 * sau đó hiện tổng. Nhấn để bỏ qua. Kết quả do máy chủ quyết; đây chỉ là hiệu ứng.
 */
export function DiceRollOverlay({
  rollKey,
  dice,
  roller,
  onDone,
}: {
  rollKey: string;
  dice: [number, number];
  roller: string;
  onDone: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  // Giữ onDone mới nhất mà không khởi động lại bộ hẹn giờ mỗi lần bàn render lại.
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    const fade = setTimeout(() => setLeaving(true), DICE_ROLL_MS - 300);
    const done = setTimeout(() => doneRef.current(), DICE_ROLL_MS);
    return () => {
      clearTimeout(fade);
      clearTimeout(done);
    };
  }, []);
  const total = dice[0] + dice[1];
  // Gắn thẳng vào body để không bị phần tử cha có transform/filter giam `position: fixed`.
  return createPortal(
    <div
      className={`ct-roll ${leaving ? "is-leaving" : ""}`}
      onClick={() => doneRef.current()}
      role="status"
      aria-live="polite"
      aria-label={`${roller} tung được ${dice[0]} và ${dice[1]}, tổng ${total}`}
      data-testid="ct-dice-roll"
    >
      <div className="ct-roll-stage" aria-hidden="true">
        <Die3D value={dice[0]} rollKey={rollKey} index={0} />
        <Die3D value={dice[1]} rollKey={rollKey} index={1} />
      </div>
      <div className={`ct-roll-total ${total === 7 ? "is-seven" : ""}`}>
        <small>{roller} tung</small>
        <b data-testid="ct-dice-roll-total">{total}</b>
        {total === 7 && <span>Kẻ cướp xuất hiện!</span>}
      </div>
    </div>,
    document.body,
  );
}
