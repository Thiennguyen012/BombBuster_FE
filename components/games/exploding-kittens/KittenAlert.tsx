"use client";

import React, { useEffect, useRef, useState } from "react";
import { CardView } from "./CardView";
import { FuseTimer } from "./Fuse";
import type { EKView } from "../../../lib/games/exploding-kittens/types";

const FALLBACK_KITTEN = "EXPLODING_KITTEN_01";

/** Lá bay từ chồng rút tới người khác (~0.7s) / tới mình, có lật cho xem (~1.7s). */
export const EXPLODE_DELAY_OTHER_MS = 700;
export const EXPLODE_DELAY_SELF_MS = 1700;
/** Thời gian hiệu ứng nổ; xong mới hiện thông báo "đã bị con mèo". */
export const EXPLODE_FX_MS = 1100;
const EXPLODED_BANNER_MS = 2600;

/** Lá Kitten mà người chơi vừa rút (theo log KITTEN_DRAWN gần nhất của họ). */
export function drawnKitten(view: EKView, playerId: string | null | undefined) {
  for (let i = view.log.length - 1; i >= 0; i--) {
    const entry = view.log[i];
    if (entry.type === "KITTEN_DRAWN" && entry.by === playerId) {
      return typeof entry.kitten === "string" ? entry.kitten : FALLBACK_KITTEN;
    }
  }
  return FALLBACK_KITTEN;
}

const anchorOf = (playerId: string, you: string) =>
  playerId === you
    ? document.querySelector('[data-ek="hand"]')
    : document.querySelector(`[data-testid="ek-seat-${playerId}"]`);

type Blast = { key: number; x: number; y: number };
type Exploded = { key: number; by: string; kitten: string };

/**
 * Thông báo cho cả bàn khi có người rút trúng Exploding Kitten:
 * - Người khác đang cân nhắc Defuse / đang nhét Kitten lại: dải thông báo đứng yên kèm đồng hồ.
 * - Ai đó nổ (kể cả mình): hiệu ứng nổ ngay tại ghế / tay bài, xong mới báo "… đã bị con mèo!".
 * Theo log; không phát lại khi mở trang.
 */
export default function KittenAlert({
  view,
  nameOf,
  remaining,
  total,
}: {
  view: EKView;
  nameOf: (id: string | null | undefined) => string;
  remaining: number | null;
  /** Tổng thời gian của bước đang chờ, để vẽ dây cháy. */
  total: number;
}) {
  const [blasts, setBlasts] = useState<Blast[]>([]);
  const [exploded, setExploded] = useState<Exploded | null>(null);
  const lastSeq = useRef<number | null>(null);
  // Hẹn giờ không gắn với lần chạy effect (log có mục mới ngay sau đó không được huỷ chúng).
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) clearTimeout(timer);
      pending.clear();
    };
  }, []);
  const later = (fn: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      fn();
    }, ms);
    timers.current.add(timer);
  };
  const maxSeq = view.log.reduce((max, entry) => Math.max(max, entry.seq), 0);

  useEffect(() => {
    if (lastSeq.current === null) {
      lastSeq.current = maxSeq;
      return;
    }
    const fresh = view.log.filter((entry) => entry.seq > lastSeq.current!);
    lastSeq.current = Math.max(lastSeq.current, maxSeq);
    for (const entry of fresh) {
      if (entry.type !== "EXPLODED" || typeof entry.by !== "string") continue;
      const by = entry.by;
      const kitten =
        typeof entry.kitten === "string" ? entry.kitten : FALLBACK_KITTEN;
      const self = by === view.you;
      const delay = self ? EXPLODE_DELAY_SELF_MS : EXPLODE_DELAY_OTHER_MS;
      later(() => {
        const rect = anchorOf(by, view.you)?.getBoundingClientRect();
        if (rect) {
          const blast = {
            key: entry.seq,
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          };
          setBlasts((current) => [...current, blast]);
          later(
            () =>
              setBlasts((current) =>
                current.filter((b) => b.key !== blast.key),
              ),
            EXPLODE_FX_MS,
          );
        }
        const seat = anchorOf(by, view.you);
        seat?.classList.add("ek-seat-boom");
        later(() => seat?.classList.remove("ek-seat-boom"), EXPLODE_FX_MS);
      }, delay);
      // Mình nổ: màn hình "BÙM!" của bàn chơi lo phần thông báo.
      if (!self) {
        const banner = { key: entry.seq, by, kitten };
        later(() => setExploded(banner), delay + EXPLODE_FX_MS);
        later(
          () =>
            setExploded((current) =>
              current?.key === banner.key ? null : current,
            ),
          delay + EXPLODE_FX_MS + EXPLODED_BANNER_MS,
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxSeq]);

  // Người khác đang cân nhắc Defuse / nhét Kitten lại: dải thông báo đứng yên tới khi xong.
  const pending = view.pending;
  const waitingDefuse =
    view.phase === "AWAITING_DEFUSE" &&
    pending?.defuse?.player &&
    pending.defuse.player !== view.you
      ? pending.defuse.player
      : null;
  const waitingPlace =
    view.phase === "AWAITING_KITTEN_PLACEMENT" &&
    pending?.placement?.player &&
    pending.placement.player !== view.you
      ? pending.placement.player
      : null;
  return (
    <>
      {blasts.map((blast) => (
        <div
          key={blast.key}
          className="ek-blast"
          style={{ left: blast.x, top: blast.y }}
          aria-hidden="true"
          data-testid="ek-blast"
        >
          <span className="ek-blast-flash" />
          <span className="ek-blast-ring" />
          {Array.from({ length: 12 }).map((_, i) => (
            <span
              key={i}
              className="ek-blast-spark"
              style={{ "--a": `${i * 30}deg` } as React.CSSProperties}
            />
          ))}
          <strong className="ek-blast-text">BÙM!</strong>
        </div>
      ))}

      {exploded ? (
        <KittenBanner
          key={`x${exploded.key}`}
          tone="exploded"
          cardId={exploded.kitten}
          title={`${nameOf(exploded.by)} đã bị con mèo!`}
          text={`${nameOf(exploded.by)} không còn Defuse và bị loại khỏi ván.`}
        />
      ) : waitingDefuse ? (
        <KittenBanner
          key={`d${waitingDefuse}`}
          tone="danger"
          cardId={drawnKitten(view, waitingDefuse)}
          title={`${nameOf(waitingDefuse)} rút trúng Mèo Nổ`}
          text={`Đang chờ ${nameOf(waitingDefuse)} quyết định có dùng Defuse hay không.`}
          remaining={remaining}
          total={total}
          delayed
        />
      ) : waitingPlace ? (
        <KittenBanner
          key={`p${waitingPlace}`}
          tone="safe"
          cardId="DEFUSE_01"
          title={`${nameOf(waitingPlace)} đã gỡ bom`}
          text="Đang bí mật đặt Mèo Nổ lại vào chồng rút."
          remaining={remaining}
          total={total}
        />
      ) : null}
    </>
  );
}

function KittenBanner({
  tone,
  cardId,
  title,
  text,
  remaining = null,
  total = 0,
  delayed = false,
}: {
  tone: "danger" | "exploded" | "safe";
  cardId: string;
  title: string;
  text: string;
  remaining?: number | null;
  total?: number;
  /** Chờ lá rút bay tới ghế rồi mới hiện. */
  delayed?: boolean;
}) {
  return (
    <div
      className={`ek-kitten-alert is-${tone} ${delayed ? "is-delayed" : ""}`}
      role="status"
      data-testid="ek-kitten-alert"
    >
      <div className="ek-kitten-alert-card">
        <CardView cardId={cardId} size="sm" zoomable={false} />
      </div>
      <div className="min-w-0 flex-1">
        <strong>{title}</strong>
        <p>{text}</p>
        {remaining !== null && (
          <FuseTimer remaining={remaining} total={total} className="mt-2" />
        )}
      </div>
    </div>
  );
}
