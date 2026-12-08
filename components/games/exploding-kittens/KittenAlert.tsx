"use client";

import React, { useEffect, useRef, useState } from "react";
import { CardView } from "./CardView";
import type { EKView } from "../../../lib/games/exploding-kittens/types";

type Alert = {
  key: number;
  by: string;
  kind: "drawn" | "exploded";
  kitten: string;
};

/** Chờ lá rút bay tới ghế rồi mới báo. */
const ALERT_DELAY_MS = 700;
const ALERT_MS = 2600;
const SHAKE_MS = 1200;

/**
 * Báo cho cả bàn khi một người KHÁC rút trúng Exploding Kitten: ghế người đó rung đỏ và
 * một dải thông báo lớn hiện ra ("A bốc trúng mèo nổ!" / "A đã bị con mèo!").
 * Theo log (KITTEN_DRAWN, EXPLODED); không phát lại khi mở trang.
 */
export default function KittenAlert({
  view,
  nameOf,
}: {
  view: EKView;
  nameOf: (id: string | null | undefined) => string;
}) {
  const [alert, setAlert] = useState<Alert | null>(null);
  const lastSeq = useRef<number | null>(null);
  // Hẹn giờ không gắn với lần chạy effect: log có mục mới (vd. "đã gỡ mìn") ngay sau đó
  // không được huỷ việc hiện/ẩn thông báo. Chỉ huỷ khi rời bàn.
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
    // Một lần rút có thể sinh cả KITTEN_DRAWN lẫn EXPLODED: lấy kết quả cuối cùng.
    let next: Alert | null = null;
    for (const entry of fresh) {
      const by = typeof entry.by === "string" ? entry.by : null;
      if (!by || by === view.you) continue;
      if (entry.type === "KITTEN_DRAWN") {
        next = {
          key: entry.seq,
          by,
          kind: "drawn",
          kitten: "EXPLODING_KITTEN_01",
        };
      } else if (entry.type === "EXPLODED") {
        next = {
          key: entry.seq,
          by,
          kind: "exploded",
          kitten:
            typeof entry.kitten === "string"
              ? entry.kitten
              : "EXPLODING_KITTEN_01",
        };
      }
    }
    if (!next) return;
    const found = next;
    later(() => {
      setAlert(found);
      const seat = document.querySelector(
        `[data-testid="ek-seat-${found.by}"]`,
      );
      seat?.classList.add("ek-seat-boom");
      later(() => seat?.classList.remove("ek-seat-boom"), SHAKE_MS);
    }, ALERT_DELAY_MS);
    later(
      () =>
        setAlert((current) => (current?.key === found.key ? null : current)),
      ALERT_DELAY_MS + ALERT_MS,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxSeq]);

  if (!alert) return null;
  const exploded = alert.kind === "exploded";
  return (
    <div
      key={alert.key}
      className={`ek-kitten-alert ${exploded ? "is-exploded" : ""}`}
      role="status"
      data-testid="ek-kitten-alert"
    >
      <div className="ek-kitten-alert-card">
        <CardView cardId={alert.kitten} size="md" zoomable={false} />
      </div>
      <strong>
        {exploded
          ? `💥 ${nameOf(alert.by)} đã bị con mèo!`
          : `💣 ${nameOf(alert.by)} bốc trúng mèo nổ!`}
      </strong>
    </div>
  );
}
