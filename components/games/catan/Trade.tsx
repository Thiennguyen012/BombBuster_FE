"use client";

import PlayerFace from "../../PlayerFace";
import React, { useEffect, useRef, useState } from "react";
import type {
  Cards,
  CatanView,
  Resource,
  TradeSession,
} from "../../../lib/games/catan/types";
import {
  RESOURCES,
  RESOURCE_NAME,
  cardTotal,
  playerColor,
} from "../../../lib/games/catan/text";
import { resourceCardImage } from "../../../lib/games/catan/assets";

type Perform = (
  action: { type: string } & Record<string, unknown>,
) => Promise<void>;

const clean = (cards: Cards): Cards =>
  Object.fromEntries(
    Object.entries(cards).filter(([, n]) => (n ?? 0) > 0),
  ) as Cards;

/** Chữ ký so sánh 2 bộ lá không phụ thuộc thứ tự key. */
const sig = (cards: Cards) => RESOURCES.map((r) => cards[r] ?? 0).join(",");

/** Chênh lệch từng loại giữa 2 bộ lá (chỉ giữ loại có thay đổi). */
const diff = (before: Cards, after: Cards): Cards =>
  Object.fromEntries(
    RESOURCES.map((r) => [r, (after[r] ?? 0) - (before[r] ?? 0)]).filter(
      ([, n]) => n !== 0,
    ),
  ) as Cards;

/** Huy hiệu "+n" / "−n" nổi trên lá khi số lượng vừa đổi. */
function DeltaBadge({ n, flashKey }: { n: number; flashKey: number }) {
  if (!n) return null;
  return (
    <span
      key={flashKey}
      className={`ct-trade-delta ${n > 0 ? "is-up" : "is-down"}`}
      aria-hidden="true"
    >
      {n > 0 ? `+${n}` : `−${-n}`}
    </span>
  );
}

const overlaps = (a: Cards, b: Cards) =>
  RESOURCES.some((r) => (a[r] ?? 0) > 0 && (b[r] ?? 0) > 0);

/**
 * Popup chọn người để mời mở phiên giao dịch 2 người (§7.1): bật ra ngay cạnh nút "Giao dịch",
 * sổ sang bên trái. Người hết bài hoặc không được mời lúc này hiện mờ kèm lý do.
 */
export function TradePicker({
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
  const [busy, setBusy] = useState(false);
  const targets = new Set(view.legal?.tradeWith ?? []);
  const pairedTurns = !!view.options.pairedTurns;
  const others = view.order
    .map((id) => view.players.find((p) => p.id === id))
    .filter(
      (p): p is CatanView["players"][number] =>
        !!p && p.id !== view.you && p.status === "ACTIVE",
    );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const invite = async (to: string) => {
    setBusy(true);
    try {
      await perform({ type: "TRADE_REQUEST", to });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="ct-trade-picker"
      role="dialog"
      aria-label="Chọn người để giao dịch"
      data-testid="ct-trade-picker"
    >
      <header className="ct-trade-picker-head">
        <b>Giao dịch với</b>
        <small>chạm 1 người để mở bảng đổi</small>
      </header>
      <ul className="ct-trade-picker-list">
        {others.map((p) => {
          const role = !pairedTurns
            ? ""
            : p.id === view.turn.p1
              ? " · Người 1"
              : p.id === view.turn.p2
                ? " · Người 2"
                : "";
          const reason =
            p.handCount === 0
              ? "Hết bài · không thể đổi"
              : !targets.has(p.id)
                ? "Chưa mời được lúc này"
                : null;
          const name = nameOf(p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                className="ct-trade-picker-row"
                disabled={busy || reason !== null}
                onClick={() => void invite(p.id)}
                data-testid={`ct-trade-invite-${p.id}`}
                style={{ "--pc": playerColor(p.seat) } as React.CSSProperties}
              >
                <span className="ct-trade-picker-avatar" aria-hidden="true">
                  <PlayerFace playerId={p.id} name={name} />
                </span>
                <span className="ct-trade-picker-who">
                  <b>
                    {name}
                    {role}
                  </b>
                  <small>{reason ?? `${p.publicVP} điểm`}</small>
                </span>
                <span
                  className="ct-trade-picker-cards"
                  title={`${p.handCount} lá tài nguyên`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="13"
                    height="13"
                    aria-hidden="true"
                  >
                    <rect
                      x="4"
                      y="6"
                      width="11"
                      height="15"
                      rx="2"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                    <path
                      d="M9 3h9a2 2 0 0 1 2 2v12"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                  <b>{p.handCount}</b>
                </span>
                <svg
                  className="ct-trade-picker-chev"
                  viewBox="0 0 24 24"
                  width="14"
                  height="14"
                  aria-hidden="true"
                >
                  <path
                    d="M9 6l6 6-6 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Thông báo nổi trên bản đồ cho lời mời đang chờ (INVITED) hoặc khi người ngoài xem 2 người khác đang giao dịch.
 */
export function TradeBanner({
  view,
  nameOf,
  perform,
  remainingMs,
  disabled,
}: {
  view: CatanView;
  nameOf: (id: string) => string;
  perform: Perform;
  remainingMs: number;
  disabled?: boolean;
}) {
  const trade = view.trade;
  if (!trade) return null;

  const isFrom = trade.from === view.you;
  const isTo = trade.to === view.you;
  const seconds = Math.ceil(remainingMs / 1000);

  // Phiên đang mở của chính mình -> hiển thị TradeSessionModal đầy đủ thay vì banner.
  if (trade.status === "OPEN" && (isFrom || isTo)) {
    return null;
  }

  // Người ngoài chỉ biết ai đang giao dịch với ai (§7.1).
  if (!isFrom && !isTo) {
    return (
      <section className="ct-offer is-watch" data-testid="ct-trade-watching">
        <header>
          <strong>
            {nameOf(trade.from)}{" "}
            {trade.status === "INVITED" ? "đang mời" : "đang giao dịch với"}{" "}
            {nameOf(trade.to)}
          </strong>
          {trade.status === "INVITED" && seconds > 0 && (
            <span className="tabular-nums text-slate-400">{seconds}s</span>
          )}
        </header>
      </section>
    );
  }

  // Chính mình đã gửi lời mời, đang chờ bên kia trả lời.
  if (isFrom) {
    return (
      <section className="ct-offer" data-testid="ct-trade-outgoing">
        <header>
          <strong>Đã mời {nameOf(trade.to)} giao dịch</strong>
          {seconds > 0 && (
            <span className="tabular-nums text-amber-300">{seconds}s</span>
          )}
        </header>
        <p className="text-xs text-slate-300">
          Đang chờ {nameOf(trade.to)} chấp nhận để mở phiên thương lượng…
        </p>
        <button
          type="button"
          className="ct-btn"
          disabled={disabled}
          onClick={() =>
            void perform({ type: "TRADE_CLOSE", tradeId: trade.id })
          }
          data-testid="ct-trade-cancel"
        >
          Huỷ lời mời
        </button>
      </section>
    );
  }

  // Chính mình nhận được lời mời giao dịch.
  return (
    <section className="ct-offer is-incoming" data-testid="ct-trade-incoming">
      <header>
        <strong>{nameOf(trade.from)} mời bạn giao dịch</strong>
        {seconds > 0 && (
          <span className="tabular-nums text-amber-300">{seconds}s</span>
        )}
      </header>
      <p className="text-xs text-slate-300">
        Chấp nhận để mở bàn trao đổi và trò chuyện riêng với{" "}
        {nameOf(trade.from)}.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="ct-btn ct-btn-go flex-1"
          disabled={disabled}
          onClick={() =>
            void perform({
              type: "TRADE_ANSWER",
              tradeId: trade.id,
              accept: true,
            })
          }
          data-testid="ct-trade-accept"
        >
          Chấp nhận
        </button>
        <button
          type="button"
          className="ct-btn flex-1"
          disabled={disabled}
          onClick={() =>
            void perform({
              type: "TRADE_ANSWER",
              tradeId: trade.id,
              accept: false,
            })
          }
          data-testid="ct-trade-decline"
        >
          Từ chối
        </button>
      </div>
    </section>
  );
}

/**
 * Phiên giao dịch trực tiếp 2 người (§7.1):
 * - Mỗi bên tự chỉnh số lá đưa ra (`TRADE_SET`).
 * - Chat thương lượng riêng (`TRADE_CHAT`).
 * - Cả hai cùng bấm Đồng ý (`TRADE_READY` kèm `rev`) thì server đổi bài nguyên tử.
 */
export function TradeSessionModal({
  view,
  trade,
  nameOf,
  perform,
  disabled,
}: {
  view: CatanView;
  trade: TradeSession;
  nameOf: (id: string) => string;
  perform: Perform;
  disabled?: boolean;
}) {
  const isFrom = trade.from === view.you;
  const otherId = isFrom ? trade.to : trade.from;
  const otherName = nameOf(otherId);
  const myCards: Cards = (isFrom ? trade.fromCards : trade.toCards) ?? {};
  const otherCards: Cards = (isFrom ? trade.toCards : trade.fromCards) ?? {};
  const myReady = !!(isFrom ? trade.fromReady : trade.toReady);
  const otherReady = !!(isFrom ? trade.toReady : trade.fromReady);
  const rev = trade.rev ?? 0;
  const chat = trade.chat ?? [];
  const hand = view.me?.hand;

  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");

  // Số lá mình đang chọn (chưa gửi). Bấm "Trao đổi" mới gửi cho bên kia (TRADE_SET).
  const myKey = sig(myCards);
  const [pick, setPick] = useState<Cards>(myCards);
  const [pickBase, setPickBase] = useState(myKey);
  if (pickBase !== myKey) {
    setPickBase(myKey);
    setPick(myCards);
  }
  const dirty = sig(pick) !== myKey;

  // +n / −n: mỗi khi số lá đưa ra của một bên đổi trên server.
  const serverKey = `${myKey}|${sig(otherCards)}`;
  const [seen, setSeen] = useState({
    key: serverKey,
    mine: myCards,
    other: otherCards,
  });
  const [flash, setFlash] = useState<{
    n: number;
    mine: Cards;
    other: Cards;
  } | null>(null);
  if (seen.key !== serverKey) {
    setSeen({ key: serverKey, mine: myCards, other: otherCards });
    setFlash({
      n: (flash?.n ?? 0) + 1,
      mine: diff(seen.mine, myCards),
      other: diff(seen.other, otherCards),
    });
  }
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 2600);
    return () => clearTimeout(timer);
  }, [flash]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [chat.length]);

  const hasMine = cardTotal(myCards) > 0;
  const hasOther = cardTotal(otherCards) > 0;
  const sameResource = overlaps(myCards, otherCards);
  const validShape = hasMine && hasOther && !sameResource && !dirty;

  const run = async (action: { type: string } & Record<string, unknown>) => {
    setBusy(true);
    try {
      await perform(action);
    } finally {
      setBusy(false);
    }
  };

  const sendOffer = () => {
    if (disabled || busy || !dirty) return;
    void run({
      type: "TRADE_SET",
      tradeId: trade.id,
      cards: clean(pick),
    });
  };

  const stepMyCard = (r: Resource, delta: number) => {
    const have = hand?.[r] ?? 0;
    const cur = pick[r] ?? 0;
    const next = Math.max(0, Math.min(have, cur + delta));
    if (next === cur) return;
    setPick({ ...pick, [r]: next });
  };

  const toggleReady = () => {
    if (disabled || busy) return;
    void run({
      type: "TRADE_READY",
      tradeId: trade.id,
      ready: !myReady,
      rev,
    });
  };

  const closeTrade = () => {
    if (disabled || busy) return;
    void run({ type: "TRADE_CLOSE", tradeId: trade.id });
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || disabled || busy) return;
    setDraft("");
    void run({ type: "TRADE_CHAT", tradeId: trade.id, text });
  };

  const hintText = dirty
    ? `Bấm "Trao đổi" để gửi số lá bạn chọn cho ${otherName}.`
    : !hasMine || !hasOther
      ? "Cả hai bên cần đặt ít nhất 1 lá (không được cho không)."
      : sameResource
        ? "Không được đổi cùng một loại tài nguyên."
        : myReady && !otherReady
          ? `Bạn đã đồng ý — đang chờ ${otherName} xác nhận.`
          : !myReady && otherReady
            ? `${otherName} đã đồng ý — nhấn Đồng ý để chốt giao dịch!`
            : "Đề nghị hợp lệ — hai bên cùng bấm Đồng ý để hoàn tất.";

  return (
    <div
      className="gu-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Giao dịch với ${otherName}`}
    >
      <div className="ct-trade-modal" data-testid="ct-trade-session">
        <header className="ct-shop-head">
          <div>
            <h2>Giao dịch với {otherName}</h2>
            <p>
              Mỗi lần đổi số lá sẽ huỷ trạng thái đồng ý của cả hai bên để đảm
              bảo công bằng.
            </p>
          </div>
          <button
            type="button"
            className="ct-shop-close"
            onClick={closeTrade}
            disabled={disabled || busy}
            aria-label="Đóng phiên giao dịch"
            data-testid="ct-trade-close-x"
          >
            ×
          </button>
        </header>

        <div className="ct-trade-body">
          {/* Cột trái: trên là tài nguyên đối phương đưa, dưới là tài nguyên của mình */}
          <div className="ct-trade-left">
            <section
              className={`ct-trade-section ${otherReady ? "is-ready" : ""}`}
              data-testid="ct-trade-partner"
            >
              <div className="ct-trade-side-head">
                <h3>
                  {otherName} đưa
                  {!hasOther && (
                    <span className="ct-trade-sub"> · chưa đặt lá nào</span>
                  )}
                </h3>
                <span
                  className={`ct-trade-pill ${otherReady ? "is-ready" : ""}`}
                >
                  {otherReady ? "✓ Đã đồng ý" : "Đang chọn…"}
                </span>
              </div>
              <div className="ct-trade-cards">
                {RESOURCES.map((r) => {
                  const qty = otherCards[r] ?? 0;
                  return (
                    <div
                      key={r}
                      className={`ct-trade-card ${qty > 0 ? "is-on" : "is-empty"}`}
                      data-testid={`ct-trade-other-${r}`}
                    >
                      <DeltaBadge
                        n={flash?.other[r] ?? 0}
                        flashKey={flash?.n ?? 0}
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá tài nguyên tĩnh */}
                      <img
                        src={resourceCardImage(r)}
                        alt=""
                        aria-hidden="true"
                        className="ct-shop-card-img"
                      />
                      {qty > 0 && (
                        <span className="ct-trade-card-qty">×{qty}</span>
                      )}
                      <span className="ct-shop-tile-info">
                        <b>{RESOURCE_NAME[r]}</b>
                        <small>{qty > 0 ? `nhận ${qty}` : "0"}</small>
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section
              className={`ct-trade-section ${myReady ? "is-ready" : ""}`}
              data-testid="ct-trade-mine"
            >
              <div className="ct-trade-side-head">
                <h3>Tài nguyên của bạn · chọn lá đưa</h3>
                <span className={`ct-trade-pill ${myReady ? "is-ready" : ""}`}>
                  {myReady ? "✓ Đã đồng ý" : "Chưa đồng ý"}
                </span>
              </div>
              <div className="ct-trade-cards" data-testid="ct-trade-my-picker">
                {RESOURCES.map((r) => {
                  const have = hand?.[r] ?? 0;
                  const qty = pick[r] ?? 0;
                  return (
                    <div
                      key={r}
                      className={`ct-trade-card is-pick ${qty > 0 ? "is-on" : ""} ${have === 0 ? "is-empty" : ""}`}
                      data-testid={`ct-trade-mine-${r}`}
                    >
                      <DeltaBadge
                        n={flash?.mine[r] ?? 0}
                        flashKey={flash?.n ?? 0}
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá tài nguyên tĩnh */}
                      <img
                        src={resourceCardImage(r)}
                        alt=""
                        aria-hidden="true"
                        className="ct-shop-card-img"
                      />
                      <button
                        type="button"
                        className="ct-trade-card-step is-minus"
                        disabled={disabled || busy || qty <= 0}
                        onClick={() => stepMyCard(r, -1)}
                        aria-label={`Bớt ${RESOURCE_NAME[r]}`}
                        data-testid={`ct-trade-minus-${r}`}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        className="ct-trade-card-step is-plus"
                        disabled={disabled || busy || qty >= have}
                        onClick={() => stepMyCard(r, 1)}
                        aria-label={`Thêm ${RESOURCE_NAME[r]}`}
                        data-testid={`ct-trade-plus-${r}`}
                      >
                        +
                      </button>
                      {qty > 0 && (
                        <span className="ct-trade-card-qty">×{qty}</span>
                      )}
                      <span className="ct-shop-tile-info">
                        <b>{RESOURCE_NAME[r]}</b>
                        <small>có {have}</small>
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="ct-trade-send">
                {dirty && (
                  <button
                    type="button"
                    className="ct-btn"
                    disabled={busy}
                    onClick={() => setPick(myCards)}
                  >
                    Hoàn tác
                  </button>
                )}
                <button
                  type="button"
                  className="ct-btn ct-btn-go"
                  disabled={disabled || busy || !dirty}
                  onClick={sendOffer}
                  data-testid="ct-trade-offer"
                >
                  Trao đổi
                </button>
              </div>
            </section>
          </div>

          {/* Cột phải: chỉ có chat riêng 2 người */}
          <aside className="ct-trade-right">
            <div className="ct-trade-side-head">
              <h3>Chat riêng</h3>
              <span className="ct-trade-pill">Chỉ 2 người thấy</span>
            </div>
            <div className="ct-trade-chat">
              <div className="ct-trade-chat-list" data-testid="ct-trade-chat">
                {chat.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Trao đổi nhanh với {otherName} tại đây…
                  </p>
                ) : (
                  chat.map((msg) => {
                    const mine = msg.player === view.you;
                    return (
                      <div
                        key={msg.seq}
                        className={`ct-trade-msg ${mine ? "is-mine" : ""}`}
                      >
                        <span className="ct-trade-msg-who">
                          {mine ? "Bạn" : otherName}
                        </span>
                        <span className="ct-trade-msg-text">{msg.text}</span>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>
              <form className="ct-trade-chat-form" onSubmit={sendChat}>
                <input
                  type="text"
                  value={draft}
                  maxLength={200}
                  disabled={disabled || busy}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Nhắn thương lượng…"
                  aria-label="Tin nhắn giao dịch"
                  data-testid="ct-trade-chat-input"
                />
                <button
                  type="submit"
                  className="ct-btn"
                  disabled={!draft.trim() || disabled || busy}
                  data-testid="ct-trade-chat-send"
                >
                  Gửi
                </button>
              </form>
            </div>
          </aside>
        </div>

        <footer className="ct-shop-foot">
          <p className={sameResource ? "text-amber-300" : ""}>{hintText}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="ct-btn"
              disabled={disabled || busy}
              onClick={closeTrade}
              data-testid="ct-trade-close"
            >
              Huỷ phiên
            </button>
            <button
              type="button"
              className={`ct-shop-go ${myReady ? "is-cancel" : ""}`}
              disabled={disabled || busy || (!myReady && !validShape)}
              onClick={toggleReady}
              data-testid="ct-trade-ready"
            >
              {myReady ? "Huỷ đồng ý" : "✓ Đồng ý giao dịch"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
