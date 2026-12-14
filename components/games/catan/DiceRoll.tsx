"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Xúc xắc lăn ~1,1 giây, dừng hiện kết quả 3 giây rồi mờ đi 0,3 giây. */
export const DICE_ROLL_MS = 1100 + 3000 + 300;
/** Sau khi xúc xắc tắt: thời gian hiệu ứng chia tài nguyên cho người được hưởng. */
export const PRODUCE_MS = 3000;

const SPIN_MS = 1000;

/** Ô có chấm trên lưới 3×3 (đánh số 1–9 theo hàng) của từng mặt. */
const PIPS: Record<number, number[]> = {
  1: [5],
  2: [3, 7],
  3: [3, 5, 7],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

/** Nhiễu cố định theo khoá lần tung để mỗi lần xoay một kiểu nhưng không đổi khi render lại. */
function seeded(key: string, salt: number) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

function RollingDie({
  value,
  rollKey,
  index,
}: {
  value: number;
  rollKey: string;
  index: number;
}) {
  const r = (salt: number) => seeded(rollKey, salt + index * 31);
  const [step, setStep] = useState(0);
  const [landed, setLanded] = useState(false);

  // Đổi mặt liên tục trong lúc đang lăn rồi chốt đúng mặt máy chủ trả về.
  useEffect(() => {
    const startDelay = index * 90;
    const stopAt = startDelay + SPIN_MS;
    const start = Date.now();
    const tick = setInterval(() => {
      const elapsed = Date.now() - start;
      if (elapsed >= stopAt) {
        setLanded(true);
        clearInterval(tick);
        return;
      }
      setStep((s) => s + 1);
    }, 75);
    const finish = setTimeout(() => {
      setLanded(true);
      clearInterval(tick);
    }, stopAt);
    return () => {
      clearInterval(tick);
      clearTimeout(finish);
    };
  }, [index]);

  const shown = landed
    ? value
    : (Math.floor(seeded(`${rollKey}:${step}`, index * 17 + 3) * 6) % 6) + 1;

  const spin = {
    "--rot-start": `${(index === 0 ? -1 : 1) * (540 + Math.round(r(1) * 180))}deg`,
    "--tilt": `${Math.round(r(4) * 20) - 10}deg`,
    animationDelay: `${index * 90}ms`,
  } as React.CSSProperties;

  return (
    <span className={`ct-roll-die is-${index === 0 ? "left" : "right"}`}>
      <span
        className={`ct-roll-face-2d ${landed ? "is-landed" : ""}`}
        style={spin}
      >
        {Array.from({ length: 9 }, (_, i) => (
          <span
            key={i}
            className={
              (PIPS[shown] ?? PIPS[1]).includes(i + 1)
                ? "ct-roll-pip"
                : undefined
            }
          />
        ))}
      </span>
    </span>
  );
}

/**
 * Lớp phủ tung xúc xắc giữa màn hình: hai viên xúc xắc bay vào, xoay 2D mượt mà rồi dừng đúng mặt
 * máy chủ trả về, sau đó hiện tổng. Không dùng CSS preserve-3d để tránh lỗi vỡ hình GPU trên Chromium.
 */
export function DiceRollOverlay({
  rollKey,
  dice,
  roller,
  onDone,
  robberOnSeven = true,
}: {
  rollKey: string;
  dice: [number, number];
  roller: string;
  onDone: () => void;
  /** Tắt cảnh báo Kẻ cướp khi tung chọn người đi trước (ROLL_ORDER). */
  robberOnSeven?: boolean;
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
  const isRobber = robberOnSeven && total === 7;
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
        <RollingDie value={dice[0]} rollKey={rollKey} index={0} />
        <RollingDie value={dice[1]} rollKey={rollKey} index={1} />
      </div>
      <div className={`ct-roll-total ${isRobber ? "is-seven" : ""}`}>
        <small>{roller} tung</small>
        <b data-testid="ct-dice-roll-total">{total}</b>
        {isRobber && <span>Kẻ cướp xuất hiện!</span>}
      </div>
    </div>,
    document.body,
  );
}
