"use client";

import React, { useState } from "react";
import type { Cards, CatanView } from "../../../lib/games/catan/types";
import { RESOURCES, cardTotal } from "../../../lib/games/catan/text";
import { GameModal } from "../../ui/GameDialogs";
import { CardPicker, CardsInline } from "./Cards";

type Perform = (
  action: { type: string } & Record<string, unknown>,
) => Promise<void>;

const clean = (cards: Cards): Cards =>
  Object.fromEntries(
    Object.entries(cards).filter(([, n]) => (n ?? 0) > 0),
  ) as Cards;

const overlaps = (a: Cards, b: Cards) =>
  RESOURCES.some((r) => (a[r] ?? 0) > 0 && (b[r] ?? 0) > 0);

/** Hộp giao dịch của người đang tới lượt: mời người chơi khác (đổi với ngân hàng nằm ở BankShop). */
export function TradeDialog({
  view,
  nameOf,
  perform,
  onClose,
}: {
  view: CatanView;
  nameOf: (id: string) => string;
  perform: Perform;
  onClose: () => void;
}) {
  const hand = view.me?.hand;
  const [give, setGive] = useState<Cards>({});
  const [want, setWant] = useState<Cards>({});
  const [to, setTo] = useState<string>("");
  const others = view.players.filter(
    (p) => p.id !== view.you && p.status === "ACTIVE",
  );

  const validOffer =
    cardTotal(give) > 0 && cardTotal(want) > 0 && !overlaps(give, want);
  const sendOffer = async () => {
    await perform({
      type: "OFFER_TRADE",
      give: clean(give),
      want: clean(want),
      to: to || null,
    });
    onClose();
  };
  return (
    <GameModal title="Giao dịch với người chơi" wide>
      <div className="space-y-3 text-left">
        <div>
          <p className="ct-label">Bạn đưa</p>
          <CardPicker
            value={give}
            onChange={setGive}
            max={hand}
            testId="ct-offer-give"
          />
        </div>
        <div>
          <p className="ct-label">Bạn muốn nhận</p>
          <CardPicker value={want} onChange={setWant} testId="ct-offer-want" />
        </div>
        <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
          Gửi tới
          <select
            className="rounded-lg border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          >
            <option value="">Mọi người</option>
            {others.map((p) => (
              <option key={p.id} value={p.id}>
                {nameOf(p.id)}
              </option>
            ))}
          </select>
        </label>
        {overlaps(give, want) && (
          <p className="text-xs text-amber-300">
            Không đổi cùng một loại tài nguyên.
          </p>
        )}
        <div className="gu-actions">
          <button type="button" onClick={onClose}>
            Đóng
          </button>
          <button
            type="button"
            className="gu-primary"
            disabled={!validOffer}
            onClick={() => void sendOffer()}
            data-testid="ct-send-offer"
          >
            Gửi lời mời
          </button>
        </div>
      </div>
    </GameModal>
  );
}

/**
 * Lời mời đang mở. Người mời: xem trả lời, chốt hoặc huỷ. Người khác: đồng ý, từ chối hoặc trả giá.
 * Bên nhận thấy offer theo phía của mình: "Bạn đưa" = `want` của người mời.
 */
export function OfferPanel({
  view,
  nameOf,
  perform,
  remainingMs,
}: {
  view: CatanView;
  nameOf: (id: string) => string;
  perform: Perform;
  remainingMs: number;
}) {
  const offer = view.tradeOffer;
  const [countering, setCountering] = useState(false);
  const [cGive, setCGive] = useState<Cards>({});
  const [cWant, setCWant] = useState<Cards>({});
  if (!offer) return null;
  const mine = offer.from === view.you;
  const hand = view.me?.hand;
  const myResponse = offer.responses[view.you];
  const seconds = Math.ceil(remainingMs / 1000);
  const canAfford = (cards: Cards) =>
    RESOURCES.every((r) => (hand?.[r] ?? 0) >= (cards[r] ?? 0));

  if (mine) {
    const responders = view.players.filter(
      (p) =>
        p.id !== view.you &&
        p.status === "ACTIVE" &&
        (offer.to === null || offer.to === p.id),
    );
    return (
      <section className="ct-offer" data-testid="ct-offer-mine">
        <header>
          <strong>Lời mời của bạn</strong>
          <span className="tabular-nums text-slate-400">{seconds}s</span>
        </header>
        <p className="ct-offer-line">
          Đưa <CardsInline cards={offer.give} /> · nhận{" "}
          <CardsInline cards={offer.want} />
        </p>
        <ul className="space-y-1">
          {responders.map((p) => {
            const r = offer.responses[p.id];
            return (
              <li key={p.id} className="ct-offer-row">
                <span className="truncate">{nameOf(p.id)}</span>
                {!r ? (
                  <span className="text-slate-500">đang xem…</span>
                ) : r.status === "DECLINE" ? (
                  <span className="text-slate-400">từ chối</span>
                ) : (
                  <>
                    {r.status === "COUNTER" ? (
                      <span className="text-xs text-amber-200">
                        trả giá: bạn đưa <CardsInline cards={r.give} />, nhận{" "}
                        <CardsInline cards={r.want} />
                      </span>
                    ) : (
                      <span className="text-emerald-300">đồng ý</span>
                    )}
                    <button
                      type="button"
                      className="ct-btn ct-btn-go"
                      disabled={
                        !canAfford(r.status === "COUNTER" ? r.give : offer.give)
                      }
                      onClick={() =>
                        void perform({
                          type: "CONFIRM_TRADE",
                          offerId: offer.id,
                          withPlayer: p.id,
                        })
                      }
                      data-testid={`ct-confirm-${p.id}`}
                    >
                      Chốt
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          className="ct-btn"
          onClick={() =>
            void perform({ type: "CANCEL_TRADE", offerId: offer.id })
          }
        >
          Huỷ lời mời
        </button>
      </section>
    );
  }

  if (!view.legal?.respondTrade) return null;
  return (
    <section className="ct-offer" data-testid="ct-offer-incoming">
      <header>
        <strong>{nameOf(offer.from)} mời đổi</strong>
        <span className="tabular-nums text-slate-400">{seconds}s</span>
      </header>
      <p className="ct-offer-line">
        Bạn đưa <CardsInline cards={offer.want} /> · nhận{" "}
        <CardsInline cards={offer.give} />
      </p>
      {myResponse && (
        <p className="text-xs text-slate-400">
          Bạn đã{" "}
          {myResponse.status === "ACCEPT"
            ? "đồng ý"
            : myResponse.status === "DECLINE"
              ? "từ chối"
              : "trả giá"}
          . Có thể đổi ý trước khi người mời chốt.
        </p>
      )}
      {countering ? (
        <div className="space-y-2">
          <p className="ct-label">Bạn đưa</p>
          <CardPicker value={cGive} onChange={setCGive} max={hand} />
          <p className="ct-label">Bạn nhận</p>
          <CardPicker value={cWant} onChange={setCWant} />
          <div className="flex gap-2">
            <button
              type="button"
              className="ct-btn"
              onClick={() => setCountering(false)}
            >
              Thôi
            </button>
            <button
              type="button"
              className="ct-btn ct-btn-go"
              disabled={
                cardTotal(cGive) === 0 ||
                cardTotal(cWant) === 0 ||
                overlaps(cGive, cWant)
              }
              onClick={() => {
                // BE nhận give/want theo phía người mời: họ đưa cái bạn nhận.
                void perform({
                  type: "RESPOND_TRADE",
                  offerId: offer.id,
                  response: "COUNTER",
                  give: clean(cWant),
                  want: clean(cGive),
                });
                setCountering(false);
              }}
            >
              Gửi trả giá
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="ct-btn ct-btn-go"
            disabled={!canAfford(offer.want)}
            onClick={() =>
              void perform({
                type: "RESPOND_TRADE",
                offerId: offer.id,
                response: "ACCEPT",
              })
            }
            data-testid="ct-accept"
          >
            Đồng ý
          </button>
          <button
            type="button"
            className="ct-btn"
            onClick={() =>
              void perform({
                type: "RESPOND_TRADE",
                offerId: offer.id,
                response: "DECLINE",
              })
            }
          >
            Từ chối
          </button>
          <button
            type="button"
            className="ct-btn"
            onClick={() => {
              setCGive(offer.want);
              setCWant(offer.give);
              setCountering(true);
            }}
          >
            Trả giá
          </button>
        </div>
      )}
    </section>
  );
}
