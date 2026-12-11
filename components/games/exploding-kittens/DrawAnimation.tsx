"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CardBack, CardView } from "./CardView";
import { IconX } from "./icons";
import { drawnKitten } from "./KittenAlert";
import { cardName } from "../../../lib/games/exploding-kittens/cards";
import type { EKView } from "../../../lib/games/exploding-kittens/types";

/**
 * Một hiệu ứng bay:
 * - draw: lá từ chồng rút tới người rút (mình rút thì lật mặt cho xem rồi về tay).
 * - move: lá chuyển giữa hai người (đánh đôi/ba lấy bài, đưa bài cho Favor).
 * - miss: đánh ba gọi tên nhưng đối phương không có -> bong bóng "Không có".
 * - place: dùng Defuse xong nhét Exploding Kitten lại vào chồng rút (người nhét thấy mặt lá
 *   rồi úp lại; người khác chỉ thấy lá úp, vị trí vẫn bí mật).
 */
type Flight = {
  id: number;
  kind: "draw" | "move" | "miss" | "place";
  from: string; // "pile" hoặc id người chơi
  to: string;
  /** Lá thật (chỉ khi mình là người nhận); null = lá úp. */
  cardId: string | null;
  label?: string;
};

type Props = {
  view: EKView;
  /** Lá của mình đang bay: ẩn nó trong tay cho tới khi hạ cánh. */
  onHide: (cardId: string) => void;
  onShow: (cardId: string) => void;
};

const anchorOf = (id: string, you: string) =>
  id === "pile"
    ? document.querySelector('[data-ek="draw-pile"] [data-ek="pile-top"]')
    : id === you
      ? document.querySelector('[data-ek="hand"]')
      : document.querySelector(`[data-testid="ek-seat-${id}"]`);

/** Theo dõi log: mỗi mục mới (không phát lại lúc mở trang) thành một hiệu ứng. */
function useFlights(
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
    const fresh = view.log.filter((entry) => entry.seq > (seen.current ?? 0));
    seen.current = Math.max(seen.current, maxSeq);
    const added = view.hand.filter((id) => !before.includes(id));
    const next: Flight[] = [];
    // Lá mới vào tay mình: gán cho hiệu ứng đầu tiên đưa lá tới mình.
    const take = (to: string) => {
      if (to !== view.you) return null;
      const cardId = added.shift() ?? null;
      if (cardId) onHide(cardId);
      return cardId;
    };
    for (const entry of fresh) {
      const by = String(entry.by ?? "");
      if (entry.type === "DRAW") {
        next.push({
          id: entry.seq,
          kind: "draw",
          from: "pile",
          to: by,
          cardId: take(by),
        });
      } else if (entry.type === "COMBO_RESULT") {
        const target = String(entry.target ?? "");
        if (entry.success) {
          next.push({
            id: entry.seq,
            kind: "move",
            from: target,
            to: by,
            cardId: take(by),
          });
        } else {
          next.push({
            id: entry.seq,
            kind: "miss",
            from: by,
            to: target,
            cardId: null,
            label: entry.named
              ? `Không có ${cardName(String(entry.named))}`
              : "Không có bài",
          });
        }
      } else if (entry.type === "KITTEN_PLACED") {
        next.push({
          id: entry.seq,
          kind: "place",
          from: by,
          to: "pile",
          // Chỉ người nhét biết lá đó là Kitten (lá không nằm trong tay nên không cần ẩn).
          cardId: by === view.you ? drawnKitten(view, by) : null,
        });
      } else if (entry.type === "FAVOR_GIVEN") {
        const to = String(entry.to ?? "");
        next.push({
          id: entry.seq,
          kind: "move",
          from: by,
          to,
          cardId: take(to),
        });
      }
    }
    if (next.length === 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFlights((current) => [...current, ...next]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxSeq]);
  return [flights, setFlights];
}

/** Hiệu ứng rút bài / chuyển bài giữa người chơi (đọc từ log ván). */
export default function DrawAnimation({ view, onHide, onShow }: Props) {
  const [flights, setFlights] = useFlights(view, onHide);
  return (
    <>
      {flights.map((flight) => {
        const done = () => {
          setFlights((current) => current.filter((f) => f.id !== flight.id));
          if (flight.cardId) onShow(flight.cardId);
        };
        return flight.kind === "miss" ? (
          <MissBubble
            key={flight.id}
            flight={flight}
            you={view.you}
            onDone={done}
          />
        ) : (
          <FlyingCard
            key={flight.id}
            flight={flight}
            you={view.you}
            onDone={done}
          />
        );
      })}
    </>
  );
}

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function FlyingCard({
  flight,
  you,
  onDone,
}: {
  flight: Flight;
  you: string;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const flip = inner.current;
    const from = anchorOf(flight.from, you)?.getBoundingClientRect();
    const target =
      flight.cardId && flight.kind !== "place"
        ? document.querySelector(`[data-card-id="${flight.cardId}"]`)
        : anchorOf(flight.to, you);
    const to = target?.getBoundingClientRect();
    if (
      !el ||
      !flip ||
      !from ||
      !to ||
      typeof el.animate !== "function" ||
      reducedMotion()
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
    const mine = flight.cardId !== null;
    // Lá về tay mình đáp đúng cỡ lá trên tay (tay bài to hơn lá bay).
    const land = mine && to.width > 0 ? to.width / w : 1;
    const animations: Animation[] = [];
    if (flight.kind === "place") {
      // Nhét Kitten lại: nhấc lên, (người nhét: lật úp lại), bay vào chồng rút rồi lẫn vào chồng.
      const pileScale = to.width > 0 ? to.width / w : 1;
      if (mine) flip.style.transform = "rotateY(180deg)";
      animations.push(
        el.animate(
          [
            { transform: "translate(0,0) scale(0.7)", opacity: 0.6 },
            {
              transform: `translate(${dx * 0.3}px, ${dy * 0.3 - 70}px) scale(1.3) rotate(-8deg)`,
              opacity: 1,
              offset: 0.35,
            },
            {
              transform: `translate(${dx}px, ${dy}px) scale(${pileScale}) rotate(0deg)`,
              opacity: 1,
              offset: 0.85,
            },
            {
              transform: `translate(${dx}px, ${dy}px) scale(${pileScale}) rotate(0deg)`,
              opacity: 0,
            },
          ],
          {
            duration: 1400,
            easing: "cubic-bezier(0.22,1,0.36,1)",
            fill: "forwards",
          },
        ),
      );
      if (mine) {
        animations.push(
          flip.animate(
            [
              { transform: "rotateY(180deg)" },
              { transform: "rotateY(180deg)", offset: 0.3 },
              { transform: "rotateY(0deg)", offset: 0.6 },
              { transform: "rotateY(0deg)" },
            ],
            { duration: 1400, easing: "ease-in-out", fill: "forwards" },
          ),
        );
      }
    } else if (flight.kind === "draw" && mine) {
      // Rút: 0-18% nhấc lên · 18-48% lật · 48-68% giữ cho xem · 68-100% bay về tay.
      animations.push(
        el.animate(
          [
            { transform: "translate(0,0) scale(1)", offset: 0 },
            { transform: "translate(0,-40px) scale(1.7)", offset: 0.18 },
            { transform: "translate(0,-40px) scale(1.7)", offset: 0.68 },
            {
              transform: `translate(${dx}px, ${dy}px) scale(${land})`,
              offset: 1,
            },
          ],
          {
            duration: 1700,
            easing: "cubic-bezier(0.22,1,0.36,1)",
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
      // Chuyển bài: lá bay vòng cung từ người đưa sang người nhận (mình nhận thì thấy mặt lá).
      const endScale = flight.to === you ? land : 0.55;
      if (mine) {
        flip.style.transform = "rotateY(180deg)";
      }
      animations.push(
        el.animate(
          [
            {
              transform: "translate(0,0) scale(0.55) rotate(0deg)",
              opacity: 0.4,
            },
            {
              transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 90}px) scale(1.2) rotate(${dx > 0 ? 12 : -12}deg)`,
              opacity: 1,
              offset: 0.5,
            },
            {
              transform: `translate(${dx}px, ${dy}px) scale(${endScale}) rotate(0deg)`,
              opacity: mine ? 1 : 0.7,
            },
          ],
          {
            duration: flight.kind === "draw" ? 700 : 1000,
            easing: "cubic-bezier(0.22,1,0.36,1)",
            fill: "forwards",
          },
        ),
      );
    }
    const main = animations[0];
    main.onfinish = () => {
      // Chồng rút nhún nhẹ khi lá được nhét vào.
      const pile = flight.kind === "place" ? anchorOf("pile", you) : null;
      if (pile && typeof pile.animate === "function") {
        pile.animate(
          [
            { transform: "none" },
            { transform: "translateY(6px) scale(0.96, 1.03)", offset: 0.4 },
            { transform: "none" },
          ],
          { duration: 360, easing: "ease-out" },
        );
      }
      onDone();
    };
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
      data-testid={`ek-flight-${flight.kind}`}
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
            <CardView cardId={flight.cardId} size="fluid" zoomable={false} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Bong bóng "Không có …" nảy lên trên ghế người bị gọi tên rồi mờ đi. */
function MissBubble({
  flight,
  you,
  onDone,
}: {
  flight: Flight;
  you: string;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const at = anchorOf(flight.to, you)?.getBoundingClientRect();
    if (!el || !at || typeof el.animate !== "function") {
      const timer = setTimeout(onDone, 1800);
      return () => clearTimeout(timer);
    }
    el.style.left = `${at.left + at.width / 2}px`;
    el.style.top = `${at.top}px`;
    const animation = el.animate(
      [
        { transform: "translate(-50%, 0) scale(0.6)", opacity: 0 },
        {
          transform: "translate(-50%, -24px) scale(1.1)",
          opacity: 1,
          offset: 0.2,
        },
        {
          transform: "translate(-50%, -30px) scale(1)",
          opacity: 1,
          offset: 0.8,
        },
        { transform: "translate(-50%, -44px) scale(1)", opacity: 0 },
      ],
      { duration: reducedMotion() ? 1 : 1800, fill: "forwards" },
    );
    animation.onfinish = onDone;
    animation.oncancel = onDone;
    return () => animation.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={ref}
      role="status"
      className="pointer-events-none fixed z-[60] flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#e5484d]/50 bg-[#1d1011]/95 px-3 py-1.5 text-sm font-medium text-[#f2a5a6] shadow-lg shadow-black/40"
      style={{ left: -300, top: -300 }}
      data-testid="ek-flight-miss"
    >
      <IconX size={16} />
      {flight.label}
    </div>
  );
}
