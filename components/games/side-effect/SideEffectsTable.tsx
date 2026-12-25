"use client";

import React from "react";
import type { TableLayout } from "../../../lib/games/side-effect/seatLayout";
import type { SEPlayer, SEView } from "../../../lib/games/side-effect/types";
import { Condition } from "./Condition";
import { Hand, type HandCardState } from "./Hand";
import { DiscardPile, DrawPile } from "./Piles";
import {
  MiniSeat,
  Seat,
  SeatPanel,
  parseMarks,
  type SeatHandlers,
  type SeatTimer,
} from "./Seat";

export type SeatTargets = {
  /** "DIS_A:target,…" */
  marks: string;
  medicine: boolean;
  give: boolean;
};

/** Thứ tự ghế: bạn trước, sau đó theo chiều kim đồng hồ (người đi sau bạn ngồi bên trái bạn). */
export function seatOrder(view: SEView): SEPlayer[] {
  const players = [...view.players].sort((a, b) => a.seat - b.seat);
  const mine = players.findIndex((p) => p.id === view.you);
  if (mine < 0) return players;
  return [...players.slice(mine), ...players.slice(0, mine)];
}

export function SideEffectsTable({
  tableRef,
  layout,
  view,
  order,
  nameOf,
  targets,
  handlers,
  hand,
  hidden,
  handNote,
  touch,
  controls,
  actorId,
  timer,
  onHandPick,
  onDragPick,
}: {
  tableRef: React.Ref<HTMLDivElement>;
  layout: TableLayout;
  view: SEView;
  order: SEPlayer[];
  nameOf: (id: string) => string;
  targets: Record<string, SeatTargets>;
  handlers: SeatHandlers;
  hand: HandCardState[];
  hidden: string | null;
  handNote: string | null;
  touch: boolean;
  /** Nút lượt; điện thoại đặt trong khu giữa, màn lớn tự cố định ở góc. */
  controls: React.ReactNode;
  /** Người đang phải thao tác (có đồng hồ trong khung tên). */
  actorId: string | null;
  timer: SeatTimer;
  onHandPick: (id: string) => void;
  onDragPick: (id: string) => void;
}) {
  const { compact } = layout;
  const turnOf = (p: SEPlayer) => view.turn.playerId === p.id && !view.finished;
  const me = order[0]?.id === view.you ? order[0] : null;
  const others = me ? order.slice(1) : order;
  const meTargets = me ? targets[me.id] : undefined;
  const picking = hand.some((c) => c.selected);

  return (
    <div
      ref={tableRef}
      className={`se-table ${compact ? "is-compact" : ""}`}
      style={
        {
          "--se-panel-w": `${layout.panel.w}px`,
          "--se-panel-h": `${layout.panel.h}px`,
        } as React.CSSProperties
      }
      data-testid="se-table"
    >
      {others.map((p, i) => {
        const k = me ? i + 1 : i;
        const t = targets[p.id];
        if (compact) {
          return (
            <MiniSeat
              key={p.id}
              player={p}
              name={nameOf(p.id)}
              box={layout.boxes[k]}
              mini={layout.card.mini}
              isTurn={turnOf(p)}
              picking={picking}
              marksKey={t?.marks ?? ""}
              medicineTarget={!!t?.medicine}
              giveTarget={!!t?.give}
              handlers={handlers}
              timer={actorId === p.id ? timer : null}
            />
          );
        }
        return (
          <Seat
            key={p.id}
            player={p}
            name={nameOf(p.id)}
            pos={layout.seats[k]}
            panel={layout.panels[k]}
            panelSize={layout.panel}
            card={layout.card.cond}
            isTurn={turnOf(p)}
            marksKey={t?.marks ?? ""}
            medicineTarget={!!t?.medicine}
            giveTarget={!!t?.give}
            handlers={handlers}
            timer={actorId === p.id ? timer : null}
          />
        );
      })}

      <div
        className="se-center"
        style={{
          left: layout.center.x,
          top: layout.center.y,
          width: layout.center.w,
          height: layout.center.h,
        }}
      >
        <div className="se-piles">
          <DrawPile count={view.drawCount} card={layout.card.pile} />
          <DiscardPile pile={view.discardPile} card={layout.card.pile} />
        </div>
      </div>
      {compact ? (
        <div
          className="se-corner"
          style={{
            left: layout.corner.x,
            top: layout.corner.y,
            width: layout.corner.w,
            height: layout.corner.h,
          }}
        >
          {controls}
        </div>
      ) : (
        controls
      )}

      {me && (
        <section
          className={`se-me ${turnOf(me) ? "is-turn" : ""}`}
          style={{
            left: layout.me.x,
            top: layout.me.y,
            width: layout.me.w,
            height: layout.me.h,
          }}
          data-testid="se-me"
          aria-label="Bạn"
        >
          <SeatPanel
            player={me}
            name="Bạn"
            isTurn={turnOf(me)}
            giveTarget={false}
            compact={compact}
            timer={actorId === me.id ? timer : null}
            style={
              compact
                ? {
                    // Điện thoại: khung tên ở góc dưới trái màn hình.
                    position: "absolute",
                    left: layout.mePanel.x - layout.me.x,
                    bottom:
                      layout.me.y +
                      layout.me.h -
                      (layout.mePanel.y + layout.mePanel.h),
                    width: layout.mePanel.w,
                  }
                : { position: "relative" }
            }
          />
          <Condition
            entries={me.condition}
            card={layout.card.cond}
            marks={parseMarks(meTargets?.marks ?? "")}
            medicineTarget={false}
            label="Thể Trạng của bạn"
            onPick={(entry) => handlers.onPickStack(me.id, entry)}
            onZoom={handlers.onZoom}
            dropProps={handlers.dropProps}
          />
        </section>
      )}

      <Hand
        cards={hand}
        zone={layout.hand}
        card={layout.card.hand}
        compact={compact}
        touch={touch}
        hidden={hidden}
        note={handNote}
        onPick={onHandPick}
        onDragPick={onDragPick}
      />
    </div>
  );
}
