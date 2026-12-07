"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CardBack, CardView } from "./CardView";
import type { EKView } from "../../../lib/games/exploding-kittens/types";

type Flight = { id: number; by: string; cardId: string | null };

type Props = {
  view: EKView;
  /** Lá của mình đang bay: ẩn nó trong tay cho tới khi hạ cánh. */
  onHide: (cardId: string) => void;
  onShow: (cardId: string) => void;
};

/**
 * Theo dõi log: mỗi DRAW mới (không phát lại lúc mở trang) thành một chuyến bay.
 * Với lượt rút của mình, lá mới xuất hiện trong tay chính là lá được lật cho mình xem.
 */
function useDrawFlights(
  view: EKView,
  onHide: Props["onHide"],
): [Flight[], React.Dispatch<React.SetStateAction<Flight[]>>] {
  const seen = useRef<number | null>(null);
  const prevHand = useRef<string[]>(view.hand);
  const [flights, setFlights] = useState<Flight[]>([]);
  const maxSeq = view.log.reduce((m, e) => Math.max(m, e.seq), 0);
  // Layout effect: ẩn lá mới trong tay trước khi trình duyệt vẽ, tránh nháy.
  useLayoutEffect(() => {
    const before = prevHand.current;
    prevHand.current = view.hand;
    if (seen.current === null) {
      seen.current = maxSeq;
      return;
    }
    const fresh = view.log.filter(
      (entry) => entry.seq > (seen.current ?? 0) && entry.type === "DRAW",
    );
    seen.current = Math.max(seen.current, maxSeq);
    if (fresh.length === 0) return;
    const added = view.hand.filter((id) => !before.includes(id));
    const next = fresh.map((entry): Flight => {
      const mine = String(entry.by) === view.you;
      const cardId = mine ? (added.shift() ?? null) : null;
      if (cardId) onHide(cardId);
      return { id: entry.seq, by: String(entry.by), cardId };
    });
    setFlights((current) => [...current, ...next]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxSeq]);
  return [flights, setFlights];
}

/**
 * Rút bài: lá úp rời đỉnh chồng rút, với lượt của mình thì lật dọc (quanh trục đứng) để lộ mặt,
 * dừng một nhịp rồi bay về đúng vị trí của nó trong tay. Lượt của người khác: lá úp bay về ghế họ.
 */
export default function DrawAnimation({ view, onHide, onShow }: Props) {
  const [flights, setFlights] = useDrawFlights(view, onHide);
  return (
    <>
      {flights.map((flight) => (
        <FlyingCard
          key={flight.id}
          flight={flight}
          onDone={() => {
            setFlights((current) => current.filter((f) => f.id !== flight.id));
            if (flight.cardId) onShow(flight.cardId);
          }}
        />
      ))}
    </>
  );
}

function FlyingCard({
  flight,
  onDone,
}: {
  flight: Flight;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const flip = inner.current;
    const from = document
      .querySelector('[data-ek="draw-pile"] [data-ek="pile-top"]')
      ?.getBoundingClientRect();
    const mine = flight.cardId !== null;
    const target = mine
      ? document.querySelector(`[data-card-id="${flight.cardId}"]`)
      : document.querySelector(`[data-testid="ek-seat-${flight.by}"]`);
    const to = target?.getBoundingClientRect();
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (
      !el ||
      !flip ||
      !from ||
      !to ||
      typeof el.animate !== "function" ||
      reduced
    ) {
      onDone();
      return;
    }
    const w = el.offsetWidth || 80;
    const h = el.offsetHeight || 112;
    const cx = from.left + from.width / 2;
    const cy = from.top + from.height / 2;
    el.style.left = `${cx - w / 2}px`;
    el.style.top = `${cy - h / 2}px`;
    const dx = to.left + to.width / 2 - cx;
    const dy = to.top + to.height / 2 - cy;
    const animations: Animation[] = [];
    if (mine) {
      // 0-18% nhấc lên · 18-48% lật · 48-68% giữ cho người chơi nhìn · 68-100% bay về tay.
      animations.push(
        el.animate(
          [
            { transform: "translate(0,0) scale(1)", offset: 0 },
            { transform: "translate(0,-40px) scale(1.7)", offset: 0.18 },
            { transform: "translate(0,-40px) scale(1.7)", offset: 0.68 },
            { transform: `translate(${dx}px, ${dy}px) scale(1)`, offset: 1 },
          ],
          {
            duration: 1700,
            easing: "cubic-bezier(.3,.7,.3,1)",
            fill: "forwards",
          },
        ),
        flip.animate(
          [
            { transform: "rotateY(0deg)", offset: 0 },
            { transform: "rotateY(0deg)", offset: 0.18 },
            { transform: "rotateY(180deg)", offset: 0.48 },
            { transform: "rotateY(180deg)", offset: 1 },
          ],
          { duration: 1700, easing: "ease-in-out", fill: "forwards" },
        ),
      );
    } else {
      animations.push(
        el.animate(
          [
            { transform: "translate(0,0) scale(1) rotate(0deg)", opacity: 1 },
            {
              transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 70}px) scale(1.15) rotate(10deg)`,
              opacity: 1,
              offset: 0.45,
            },
            {
              transform: `translate(${dx}px, ${dy}px) scale(0.45) rotate(0deg)`,
              opacity: 0.6,
            },
          ],
          {
            duration: 700,
            easing: "cubic-bezier(.25,.8,.3,1)",
            fill: "forwards",
          },
        ),
      );
    }
    const main = animations[0];
    main.onfinish = onDone;
    main.oncancel = onDone;
    return () => animations.forEach((a) => a.cancel());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={ref}
      className="pointer-events-none fixed z-[60] h-[calc(var(--c,96px)*1.4)] w-[var(--c,96px)]"
      style={{ left: -300, top: -300, perspective: 900 }}
      aria-hidden="true"
    >
      <div
        ref={inner}
        className="relative h-full w-full"
        style={{ transformStyle: "preserve-3d" }}
      >
        <div
          className="absolute inset-0"
          style={{ backfaceVisibility: "hidden" }}
        >
          <CardBack size="fluid" />
        </div>
        {flight.cardId && (
          <div
            className="absolute inset-0"
            style={{
              backfaceVisibility: "hidden",
              transform: "rotateY(180deg)",
            }}
          >
            <CardView cardId={flight.cardId} size="fluid" />
          </div>
        )}
      </div>
    </div>
  );
}
