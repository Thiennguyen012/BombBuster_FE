"use client";

import React, { useEffect, useState } from "react";
import type { CatanView, Resource } from "../../../lib/games/catan/types";
import { COST, RESOURCES, RESOURCE_NAME } from "../../../lib/games/catan/text";
import {
  DEV_BACK_IMAGE,
  resourceCardImage,
} from "../../../lib/games/catan/assets";
import { CostDots } from "./Panels";

type Perform = (
  action: { type: string } & Record<string, unknown>,
) => Promise<void>;

type Pick = Resource | "DEV";

function CardThumb({
  resource,
  variant = "tile",
}: {
  resource: Resource;
  variant?: "tile" | "row";
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh lá tài nguyên tĩnh
    <img
      src={resourceCardImage(resource)}
      alt=""
      aria-hidden="true"
      className={variant === "row" ? "ct-shop-row-img" : "ct-shop-card-img"}
    />
  );
}

/**
 * Ngân hàng dạng cửa hàng: bên trái chọn lá muốn nhận (5 tài nguyên + lá phát triển),
 * bên phải chọn loại tài nguyên đưa theo tỉ lệ cảng và số lần đổi.
 */
export function BankShop({
  view,
  perform,
  canAct,
  onClose,
  initialGive = null,
  portLabel,
  onlyGive = null,
  docked = false,
  portOwned = true,
  onTraded,
}: {
  view: CatanView;
  perform: Perform;
  /** Đang là lượt MAIN của mình và bàn không tạm dừng. */
  canAct: boolean;
  onClose: () => void;
  /** Mở từ cảng 2:1: chọn sẵn loại tài nguyên đưa. */
  initialGive?: Resource | null;
  /** Mở từ một cảng: tên đầy đủ của cảng (PORT_NAME) hiện ở đầu hộp. */
  portLabel?: string;
  /** Mở từ cảng 2:1 của một loại: chỉ được đưa đúng loại đó (cảng đó không đổi loại khác). */
  onlyGive?: Resource | null;
  /** Bàn 3D: hộp nằm trong khung trượt bên phải (camera bay tới cảng), không phủ nền mờ. */
  docked?: boolean;
  /** Mở từ một cảng: người chơi có làng / thành phố ở cảng đó chưa. */
  portOwned?: boolean;
  /** Đổi xong (đã gửi action): mô tả để báo cho người chơi. */
  onTraded?: (text: string) => void;
}) {
  const hand = view.me?.hand;
  const rates = view.legal?.bankRates;
  const bank = view.bank;
  const [want, setWant] = useState<Pick | null>(null);
  const [give, setGive] = useState<Resource | null>(onlyGive ?? initialGive);
  const [lots, setLots] = useState(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  /** null = ngân hàng đang ẩn số lượng nhưng vẫn còn lá. */
  const stockOf = (r: Resource): number | null =>
    bank.hidden ? (bank.empty.includes(r) ? 0 : null) : bank.cards[r];
  const have = (r: Resource) => hand?.[r] ?? 0;
  const rateOf = (r: Resource) => rates?.[r] ?? 4;

  const wantRes = want && want !== "DEV" ? want : null;
  const giveOk = (r: Resource) =>
    (!onlyGive || r === onlyGive) && r !== wantRes && have(r) >= rateOf(r);
  const giveRows = onlyGive ? [onlyGive] : RESOURCES;
  const stock = wantRes ? stockOf(wantRes) : null;
  const max =
    wantRes && give && giveOk(give)
      ? Math.min(
          Math.floor(have(give) / rateOf(give)),
          stock ?? Number.POSITIVE_INFINITY,
        )
      : 0;
  const n = Math.max(1, Math.min(lots, max));
  const tradeOk = canAct && !busy && max > 0;

  const devCost = COST.DEV_CARD;
  const buyOk =
    canAct && !busy && !!view.legal?.build?.DEV_CARD && view.devDeckCount > 0;
  const run = async (action: { type: string } & Record<string, unknown>) => {
    setBusy(true);
    try {
      await perform(action);
    } finally {
      setBusy(false);
    }
  };

  const doTrade = () => {
    if (!tradeOk || !give || !wantRes) return;
    const text = `Đã đổi ${rateOf(give) * n} ${RESOURCE_NAME[give]} lấy ${n} ${RESOURCE_NAME[wantRes]}${portLabel ? ` tại ${portLabel}` : ""}`;
    void run({
      type: "BANK_TRADE",
      give: { [give]: rateOf(give) * n },
      want: { [wantRes]: n },
    }).then(() => {
      setGive(onlyGive);
      setLots(1);
      onTraded?.(text);
    });
  };

  const pickWant = (p: Pick) => {
    setWant(p);
    setLots(1);
    if (p !== "DEV" && give === p) setGive(null);
  };

  const box = (
    <div
      className={`ct-shop ${docked ? "is-docked" : ""}`}
      data-testid="ct-bank-shop"
      role={docked ? "dialog" : undefined}
      aria-label={docked ? (portLabel ?? "Ngân hàng") : undefined}
    >
      <header className="ct-shop-head">
        <div>
          <h2>
            {portLabel ?? "Ngân hàng"}
            {portLabel && (
              <span
                className={`ct-shop-port ${portOwned ? "" : "is-none"}`}
                data-testid="ct-shop-port"
              >
                {portOwned ? "cảng của bạn" : "chưa sở hữu"}
              </span>
            )}
          </h2>
          <p>
            {docked
              ? "Chọn lá muốn nhận · chọn lá đưa bên dưới"
              : "Chọn lá muốn nhận bên trái · chọn lá đưa bên phải"}
          </p>
        </div>
        <button
          type="button"
          className="ct-shop-close"
          onClick={onClose}
          aria-label="Đóng"
        >
          ×
        </button>
      </header>
      {portLabel && !portOwned && (
        <p className="ct-shop-warn" data-testid="ct-shop-port-warn">
          Bạn chưa có làng hoặc thành phố ở cảng này. Hãy xây ở một trong 2 đỉnh
          cạnh cầu tàu để dùng tỉ lệ này. Hiện bạn đổi theo tỉ lệ tốt nhất đang
          có.
        </p>
      )}

      <div className="ct-shop-body">
        {/* Trái: lá trong ngân hàng */}
        <section className="ct-shop-col">
          <h3>Lá trong ngân hàng</h3>
          <div className="ct-shop-grid">
            {RESOURCES.map((r) => {
              const s = stockOf(r);
              return (
                <button
                  key={r}
                  type="button"
                  className={`ct-shop-tile ${want === r ? "is-on" : ""}`}
                  disabled={s === 0 || r === onlyGive}
                  onClick={() => pickWant(r)}
                  aria-pressed={want === r}
                  data-testid={`ct-bank-want-${r}`}
                >
                  <CardThumb resource={r} />
                  <span className="ct-shop-tile-info">
                    <b>{RESOURCE_NAME[r]}</b>
                    <small>
                      {r === onlyGive
                        ? "đang đưa"
                        : s === 0
                          ? "hết"
                          : s === null
                            ? "kho ?"
                            : `kho ${s}`}
                    </small>
                  </span>
                </button>
              );
            })}
            {/* Lá phát triển chỉ mua ở ngân hàng (đúng giá), không đổi qua cảng. */}
            {!portLabel && (
              <button
                type="button"
                className={`ct-shop-tile is-dev ${want === "DEV" ? "is-on" : ""}`}
                disabled={view.devDeckCount === 0}
                onClick={() => pickWant("DEV")}
                aria-pressed={want === "DEV"}
                data-testid="ct-bank-want-DEV"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh mặt sau lá phát triển */}
                <img
                  src={DEV_BACK_IMAGE}
                  alt=""
                  aria-hidden="true"
                  className="ct-shop-card-img"
                />
                <span className="ct-shop-tile-info">
                  <b>Lá phát triển</b>
                  <CostDots cards={devCost} />
                  <small>còn {view.devDeckCount}</small>
                </span>
              </button>
            )}
          </div>
          {bank.hidden && (
            <p className="ct-shop-note">
              Tổng {bank.total} lá, số từng loại được ẩn.
            </p>
          )}
        </section>

        {/* Phải: tài nguyên của bạn */}
        {want === "DEV" ? (
          <section className="ct-shop-col">
            <h3>Chi phí từ tài nguyên của bạn</h3>
            <ul className="ct-shop-rows">
              {RESOURCES.map((r) => {
                const need = devCost[r] ?? 0;
                const ok = have(r) >= need;
                return (
                  <li
                    key={r}
                    className={`ct-shop-row ${need > 0 ? (ok ? "is-on" : "is-short") : "is-off"}`}
                  >
                    <CardThumb resource={r} variant="row" />
                    <span className="ct-shop-row-text">
                      <b>{RESOURCE_NAME[r]}</b>
                      <small>
                        {need === 0
                          ? "không cần"
                          : `cần ${need} · ${ok ? "đủ" : "thiếu"}`}
                      </small>
                    </span>
                    <span className="ct-shop-have">{have(r)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          <section className="ct-shop-col">
            <h3>
              {onlyGive
                ? `Cảng này chỉ nhận ${RESOURCE_NAME[onlyGive]}`
                : "Tài nguyên của bạn · chọn lá đưa"}
            </h3>
            <ul className="ct-shop-rows">
              {giveRows.map((r) => {
                const rate = rateOf(r);
                const ok = giveOk(r);
                return (
                  <li key={r}>
                    <button
                      type="button"
                      className={`ct-shop-row ${give === r ? "is-on" : ""}`}
                      disabled={!ok}
                      onClick={() => {
                        setGive(r);
                        setLots(1);
                      }}
                      aria-pressed={give === r}
                      data-testid={`ct-bank-give-${r}`}
                    >
                      <CardThumb resource={r} variant="row" />
                      <span className="ct-shop-row-text">
                        <b>{RESOURCE_NAME[r]}</b>
                        <small>
                          {r === wantRes
                            ? "đang chọn nhận"
                            : have(r) < rate
                              ? `chưa đủ ${rate}`
                              : `đổi ${rate} lấy 1`}
                        </small>
                      </span>
                      <span className="ct-shop-have">{have(r)}</span>
                      <span
                        className={`ct-shop-rate ${rate < 4 ? "is-port" : ""}`}
                      >
                        {rate}:1
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="ct-shop-stepper">
              <span>Số lần đổi</span>
              <button
                type="button"
                onClick={() => setLots(n - 1)}
                disabled={max === 0 || n <= 1}
                aria-label="Bớt một lần"
              >
                −
              </button>
              <b data-testid="ct-bank-lots">{max === 0 ? 0 : n}</b>
              <button
                type="button"
                onClick={() => setLots(n + 1)}
                disabled={max === 0 || n >= max}
                aria-label="Thêm một lần"
                data-testid="ct-bank-more"
              >
                +
              </button>
              <small>tối đa {max}</small>
            </div>
          </section>
        )}
      </div>

      <footer className="ct-shop-foot">
        {want === "DEV" ? (
          <>
            <p>
              Mua <b>1 lá phát triển</b> · trả{" "}
              {RESOURCES.filter((r) => (devCost[r] ?? 0) > 0)
                .map((r) => `${devCost[r]} ${RESOURCE_NAME[r]}`)
                .join(" + ")}
            </p>
            <button
              type="button"
              className="ct-shop-go is-dev"
              disabled={!buyOk}
              onClick={() => void run({ type: "BUY_DEV_CARD" })}
              data-testid="ct-bank-buy-dev"
            >
              Mua lá
            </button>
          </>
        ) : (
          <>
            <p>
              {!canAct ? (
                "Chỉ đổi hoặc mua được trong lượt của bạn."
              ) : wantRes && give && max > 0 ? (
                <>
                  Đưa{" "}
                  <b>
                    {rateOf(give) * n} {RESOURCE_NAME[give]}
                  </b>{" "}
                  → nhận{" "}
                  <b>
                    {n} {RESOURCE_NAME[wantRes]}
                  </b>
                </>
              ) : !wantRes ? (
                "Chọn lá muốn nhận."
              ) : (
                "Chọn loại tài nguyên đưa."
              )}
            </p>
            <button
              type="button"
              className="ct-shop-go"
              disabled={!tradeOk}
              onClick={doTrade}
              data-testid="ct-bank-trade"
            >
              Đổi
            </button>
          </>
        )}
      </footer>
    </div>
  );
  if (docked) return box;
  return (
    <div
      className="gu-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Ngân hàng"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {box}
    </div>
  );
}
