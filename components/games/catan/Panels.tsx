"use client";

import PlayerFace from "../../PlayerFace";
import { VoiceAvatar } from "../../VoiceIndicator";
import React, { useCallback, useEffect, useState } from "react";
import { CardZoom, type ZoomTarget } from "./CardZoom";
import type {
  CatanLogEntry,
  CatanPlayer,
  CatanView,
  Cards,
  DevCard,
  Resource,
} from "../../../lib/games/catan/types";
import {
  DEV_NAME,
  DEV_TEXT,
  RESOURCES,
  describeCards,
  RESOURCE_COLOR,
  RESOURCE_NAME,
} from "../../../lib/games/catan/text";
import {
  devCardImage,
  resourceCardImage,
} from "../../../lib/games/catan/assets";

/** Biểu tượng tài nguyên vẽ phẳng (trắng trên nền màu loại). */
export function ResourceGlyph({
  resource,
  size = 16,
  color = "#fff",
}: {
  resource: Resource;
  size?: number;
  color?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      {resource === "BRICK" && (
        <g fill={color}>
          <rect x="3" y="6" width="8" height="5" rx="1" />
          <rect x="13" y="6" width="8" height="5" rx="1" />
          <rect x="7" y="13" width="10" height="5" rx="1" />
        </g>
      )}
      {resource === "WOOD" && (
        <g fill={color}>
          <path d="M12 3l6 8h-3.5l4.5 6H5l4.5-6H6z" />
          <rect x="11" y="17" width="2" height="4" />
        </g>
      )}
      {resource === "WOOL" && (
        <g fill={color}>
          <ellipse cx="11" cy="13" rx="7" ry="5" />
          <circle cx="18.5" cy="11" r="2.6" />
          <rect x="7" y="17" width="2" height="3" />
          <rect x="13" y="17" width="2" height="3" />
        </g>
      )}
      {resource === "WHEAT" && (
        <g stroke={color} strokeWidth="2" strokeLinecap="round" fill="none">
          <path d="M12 21V5" />
          <path d="M12 9l-4-3M12 9l4-3M12 13l-4-3M12 13l4-3M12 17l-4-3M12 17l4-3" />
        </g>
      )}
      {resource === "ORE" && <path d="M2 19l7-11 4 6 2-3 7 8z" fill={color} />}
    </svg>
  );
}

/** Ô vuông nhỏ màu loại tài nguyên (dùng cho chi phí trên nút xây). */
function CostDots({ cards }: { cards: Cards }) {
  return (
    <span className="ct-cost-dots" aria-hidden="true">
      {RESOURCES.flatMap((r) =>
        Array.from({ length: cards[r] ?? 0 }, (_, i) => (
          <span
            key={`${r}${i}`}
            className="ct-cost-dot"
            style={{ backgroundColor: RESOURCE_COLOR[r] }}
          >
            <ResourceGlyph resource={r} size={8} />
          </span>
        )),
      )}
    </span>
  );
}

export { CostDots };

type StatKind = "cards" | "dev" | "knight" | "route";

/** Biểu tượng nhỏ cho 4 chỉ số trên thẻ người chơi. */
function PlayerStatIcon({ kind }: { kind: StatKind }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === "cards" && (
        <>
          <rect x="8" y="3" width="11" height="14" rx="2" />
          <path d="M5 7v11a2 2 0 0 0 2 2h8" />
        </>
      )}
      {kind === "dev" && (
        <>
          <rect x="5" y="3" width="14" height="18" rx="2.5" />
          <path d="M12 8l1.1 2.3 2.5.4-1.8 1.8.4 2.5-2.2-1.2-2.2 1.2.4-2.5-1.8-1.8 2.5-.4z" />
        </>
      )}
      {kind === "knight" && (
        <path d="M12 21.5s7.5-3.6 7.5-9.5V5.5L12 2.5 4.5 5.5V12c0 5.9 7.5 9.5 7.5 9.5z" />
      )}
      {kind === "route" && <path d="M4 16l5-7 5.5 5.5L20 7" />}
    </svg>
  );
}

/** Thẻ người chơi ở cột trái: tên, trạng thái, điểm và 4 ô số liệu. */
export function PlayerCard({
  player,
  name,
  color,
  isYou,
  isTurn,
  discarding,
  longestRoute,
  largestArmy,
  gain,
  onTrade,
  pairBadge,
}: {
  player: CatanPlayer;
  name: string;
  color: string;
  isYou: boolean;
  isTurn: boolean;
  discarding: number;
  longestRoute: boolean;
  largestArmy: boolean;
  /** Tài nguyên vừa nhận từ lần tung (hiện "+n" trong lúc chia tài nguyên). */
  gain?: Cards;
  /** Có thì nhấn vào thẻ sẽ hiện menu "Trao đổi" để mời người này giao dịch. */
  onTrade?: () => void;
  /** Lượt đôi (mod 5–6): huy hiệu "1" cho người tung xúc xắc, "2" cho người có lượt phụ. */
  pairBadge?: "1" | "2";
}) {
  const [menu, setMenu] = useState(false);
  const menuOpen = menu && !!onTrade;
  const left = player.status === "LEFT";
  const status = left
    ? "Đã rời bàn"
    : discarding > 0
      ? `Đang bỏ ${discarding} lá`
      : isTurn
        ? "Đang đến lượt"
        : pairBadge === "1"
          ? "Người chơi chính"
          : pairBadge === "2"
            ? "Chờ lượt phụ"
            : "Đang chờ";
  const stats: [StatKind, number, string][] = [
    ["cards", player.handCount, "Lá tài nguyên"],
    ["dev", player.devCount, "Lá phát triển"],
    ["knight", player.knightsPlayed, "Hiệp sĩ"],
    ["route", player.routeLength, "Đường"],
  ];
  return (
    <li
      className={`ct-pcard ${isTurn ? "is-turn" : ""} ${pairBadge ? "is-pair" : ""} ${left ? "is-left" : ""} ${onTrade ? "is-tradable" : ""}`}
      style={{ "--pc": color } as React.CSSProperties}
      data-testid={`ct-player-${player.id}`}
      onClick={onTrade ? () => setMenu((v) => !v) : undefined}
      onMouseLeave={() => setMenu(false)}
      onKeyDown={(e) => {
        if (!onTrade) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setMenu((v) => !v);
        } else if (e.key === "Escape") setMenu(false);
      }}
      tabIndex={onTrade ? 0 : undefined}
      title={onTrade ? "Nhấn để mời giao dịch" : undefined}
    >
      {menuOpen && (
        <div className="ct-pcard-menu" role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={(e) => {
              e.stopPropagation();
              setMenu(false);
              onTrade?.();
            }}
            data-testid={`ct-player-trade-${player.id}`}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Trao đổi
          </button>
        </div>
      )}
      {/* Lượt đôi: khung vàng cho cả 2 người, số 1 (chính) / 2 (phụ) ở góc thẻ. */}
      {pairBadge && (
        <span
          className={`ct-pair-badge ct-pcard-pairnum ${pairBadge === "1" ? "is-p1" : "is-p2"}`}
          title={
            pairBadge === "1"
              ? "Người chơi chính (1): tung xúc xắc, giao dịch, xây dựng"
              : "Người chơi phụ (2): có lượt phụ, chỉ đổi với ngân hàng"
          }
          role="img"
          aria-label={pairBadge === "1" ? "Người chơi chính" : "Người chơi phụ"}
          data-testid={`ct-pair-${pairBadge}-${player.id}`}
        >
          {pairBadge}
        </span>
      )}
      <div className="ct-pcard-head">
        <span className="ct-avatar-wrap">
          {/* Đang nói (voice) hoặc phát soundboard: viền avatar nhấp nháy. */}
          <VoiceAvatar playerId={player.id} className="ct-avatar">
            <PlayerFace playerId={player.id} name={name} />
          </VoiceAvatar>
        </span>
        <span className="ct-pcard-who">
          <span className="ct-pcard-name">
            {name}
            {isYou ? " (bạn)" : ""}
          </span>
          <span className="ct-pcard-status">{status}</span>
        </span>
        {(longestRoute || largestArmy) && (
          <span className="ct-pcard-awards">
            {longestRoute && (
              <span
                title="Đường dài nhất (+2 điểm)"
                aria-label="Đường dài nhất"
                role="img"
                data-testid={`ct-pcard-award-ROUTE-${player.id}`}
              >
                <AwardBadge kind="ROUTE" size={26} />
              </span>
            )}
            {largestArmy && (
              <span
                title="Đạo quân mạnh nhất (+2 điểm)"
                aria-label="Đạo quân mạnh nhất"
                role="img"
                data-testid={`ct-pcard-award-ARMY-${player.id}`}
              >
                <AwardBadge kind="ARMY" size={26} />
              </span>
            )}
          </span>
        )}
        <span className="ct-pcard-vp">
          <b data-testid={`ct-vp-${player.id}`}>
            {player.vp ?? player.publicVP}
          </b>
          <small>điểm</small>
        </span>
      </div>
      <div className="ct-pcard-stats">
        {stats.map(([kind, value, label]) => (
          <span
            key={kind}
            title={`${label}: ${value}`}
            aria-label={`${value} ${label}`}
          >
            <PlayerStatIcon kind={kind} />
            <b>{value}</b>
          </span>
        ))}
      </div>
      {gain && RESOURCES.some((r) => (gain[r] ?? 0) > 0) && (
        <div className="ct-pgain" data-testid={`ct-pgain-${player.id}`}>
          {RESOURCES.filter((r) => (gain[r] ?? 0) > 0).map((r) => (
            <span
              key={r}
              className="ct-pgain-chip"
              style={{ backgroundColor: RESOURCE_COLOR[r] }}
              title={RESOURCE_NAME[r]}
            >
              +{gain[r]}
              <ResourceGlyph resource={r} size={12} />
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

/** Huy hiệu lục giác của danh hiệu (vẽ SVG): xanh = đường dài nhất, đỏ = đạo quân mạnh nhất. */
export function AwardBadge({
  kind,
  size = 64,
}: {
  kind: "ROUTE" | "ARMY";
  size?: number;
}) {
  const hex = (r: number) =>
    [0, 1, 2, 3, 4, 5]
      .map((i) => {
        const a = ((60 * i - 90) * Math.PI) / 180;
        return `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`;
      })
      .join(" ");
  const route = kind === "ROUTE";
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <polygon
        points={hex(48)}
        fill="#ffc53d"
        stroke="#7a5a0a"
        strokeWidth="3"
      />
      <polygon
        points={hex(39)}
        fill={route ? "#1f5a34" : "#16233d"}
        stroke="#7a5a0a"
        strokeWidth="2"
      />
      {route ? (
        <g>
          <path d="M33 40l3-6 3 6zM62 64l3-6 3 6z" fill="#2e7d48" />
          <path
            d="M24 66c10-4 12-14 24-14s14-12 27-16"
            fill="none"
            stroke="#6b4a1f"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M24 66c10-4 12-14 24-14s14-12 27-16"
            fill="none"
            stroke="#e7c78f"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M24 66c10-4 12-14 24-14s14-12 27-16"
            fill="none"
            stroke="#fff6dc"
            strokeWidth="1.4"
            strokeDasharray="3 3"
          />
          <path
            d="M18 70v-7l6-5 6 5v7z M70 40v-7l6-5 6 5v7z"
            fill="#f0ede6"
            stroke="#3a2a10"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </g>
      ) : (
        <g>
          <path
            d="M30 30l40 40M70 30L30 70"
            stroke="#d9dee4"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="30" cy="70" r="3.5" fill="#ffc53d" />
          <circle cx="70" cy="70" r="3.5" fill="#ffc53d" />
          {/* Khiên chia đôi xanh / cam, viền vàng */}
          <path d="M50 30c-7 4-13 4-17 4v13c0 12 8 19 17 23z" fill="#2f86de" />
          <path d="M50 30c7 4 13 4 17 4v13c0 12-8 19-17 23z" fill="#f39130" />
          <path d="M50 30v40" stroke="#ffc53d" strokeWidth="1.6" />
          <path
            d="M50 30c7 4 13 4 17 4v13c0 12-8 19-17 23-9-4-17-11-17-23V34c4 0 10 0 17-4z"
            fill="none"
            stroke="#ffc53d"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M50 27.5c7.5 4.2 13.5 4.3 19.5 4.3v15.2c0 13.5-9 21-19.5 25.5C39.5 68 30.5 60.5 30.5 47V31.8c6 0 12-.1 19.5-4.3z"
            fill="none"
            stroke="#3a2a10"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </g>
      )}
      <circle
        cx="50"
        cy="84"
        r="11"
        fill="#ffc53d"
        stroke="#7a5a0a"
        strokeWidth="3"
      />
      <text
        x="50"
        y="89"
        textAnchor="middle"
        fontSize="14"
        fontWeight="800"
        fill="#3a2a10"
      >
        2
      </text>
    </svg>
  );
}

/** Nhóm danh hiệu dưới cùng, bên phải lá phát triển. */
export function AwardsGroup({
  view,
  nameOf,
}: {
  view: CatanView;
  nameOf: (id: string) => string;
}) {
  const items = [
    {
      kind: "ROUTE" as const,
      title: "Đường dài nhất",
      holder: view.awards.longestRoute,
      detail: (p: CatanPlayer) => `${p.routeLength} đoạn`,
      empty: "Chưa ai · cần ≥ 5 đoạn",
    },
    {
      kind: "ARMY" as const,
      title: "Đạo quân mạnh nhất",
      holder: view.awards.largestArmy,
      detail: (p: CatanPlayer) => `${p.knightsPlayed} hiệp sĩ`,
      empty: "Chưa ai · cần ≥ 3 hiệp sĩ",
    },
  ];
  // Khung luôn có; bên trong chỉ hiện danh hiệu mình đang giữ (không giữ thì để trống).
  const held = items.filter((it) => it.holder === view.you);
  return (
    <div className="ct-hand-group is-awards" data-testid="ct-awards">
      <h2>Danh hiệu</h2>
      <div className="ct-hand-row">
        {held.map((it) => {
          const p = it.holder
            ? view.players.find((x) => x.id === it.holder)
            : undefined;
          const mine = !!p && p.id === view.you;
          const sub = p
            ? `${mine ? "Bạn" : nameOf(p.id)} · ${it.detail(p)}`
            : it.empty;
          return (
            <div
              key={it.kind}
              className={`ct-award-badge ${p ? "is-held" : ""} ${mine ? "is-mine" : ""}`}
              data-testid={`ct-award-${it.kind}`}
              title={`${it.title} (+2 điểm) · ${sub}`}
              aria-label={`${it.title} (+2 điểm) · ${sub}`}
              tabIndex={0}
            >
              <AwardBadge kind={it.kind} size={64} />
              <span className="ct-award-tip" role="tooltip">
                <b>{it.title} (+2 điểm)</b>
                <small>{sub}</small>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const DEV_ORDER: DevCard[] = [
  "KNIGHT",
  "ROAD_BUILDING",
  "INVENTION",
  "MONOPOLY",
  "VICTORY_POINT",
];
const DEV_COLOR: Record<DevCard, string> = {
  KNIGHT: "#d9443f",
  ROAD_BUILDING: "#e08a3c",
  INVENTION: "#3aa39a",
  MONOPOLY: "#8b5cc7",
  VICTORY_POINT: "#e8c14f",
};

/** Bài trên tay: mỗi loại một lá (có bóng chồng lá) kèm số lượng. */
export function HandPanel({
  hand,
  devCards,
  devBought,
  playable,
  onPlay,
  rollKey = "",
  revealKey,
  children,
}: {
  hand: Record<Resource, number> | undefined;
  devCards: DevCard[];
  devBought: DevCard[];
  playable: (card: DevCard) => boolean;
  onPlay: (card: DevCard) => void;
  /** Khoá của lần tung xúc xắc gần nhất (lượt + mặt xúc xắc); đổi = vừa tung. */
  rollKey?: string;
  /** Lần tung đã chiếu xong hiệu ứng; "+n" chờ tới khi khớp (bỏ trống = hiện ngay). */
  revealKey?: string;
  /** Nhóm thêm bên phải (danh hiệu). */
  children?: React.ReactNode;
}) {
  // Mỗi khi số lượng tài nguyên thay đổi (tung xúc xắc, xây, đổi, bỏ bài, cướp...):
  // hiện "+n" (xanh) hoặc "-n" (đỏ) bay lên trên thẻ tài nguyên tương ứng.
  // Khi đến từ lần tung xúc xắc, giữ nguyên số bài cũ cho đến khi xúc xắc lăn xong.
  const [delta, setDelta] = useState<{
    id: number;
    waitRoll: string | null;
    prevHand: Record<Resource, number> | null;
    cards: Partial<Record<Resource, number>>;
  } | null>(null);
  // So với lần render trước ngay trong lúc render (không setState trong effect).
  const [seen, setSeen] = useState({ roll: rollKey, hand });
  if (seen.roll !== rollKey || seen.hand !== hand) {
    const rollChanged = seen.roll !== rollKey && !!rollKey;
    const prevHand = seen.hand;
    setSeen({ roll: rollKey, hand });
    if (prevHand && hand) {
      const cards: Partial<Record<Resource, number>> = {};
      for (const r of RESOURCES) {
        const d = (hand[r] ?? 0) - (prevHand[r] ?? 0);
        if (d !== 0) cards[r] = d;
      }
      if (Object.keys(cards).length > 0) {
        setDelta((prev) => ({
          id: (prev?.id ?? 0) + 1,
          waitRoll: rollChanged ? rollKey : null,
          prevHand: rollChanged ? prevHand : null,
          cards,
        }));
      }
    }
  }
  const waiting =
    delta !== null &&
    delta.waitRoll !== null &&
    revealKey !== undefined &&
    delta.waitRoll !== revealKey;
  useEffect(() => {
    if (!delta || waiting) return;
    const timer = setTimeout(() => setDelta(null), 3000);
    return () => clearTimeout(timer);
  }, [delta, waiting]);
  const displayHand = waiting && delta?.prevHand ? delta.prevHand : hand;
  const total = RESOURCES.reduce((s, r) => s + (displayHand?.[r] ?? 0), 0);
  const shown = delta && !waiting ? delta : null;
  const [zoom, setZoom] = useState<ZoomTarget | null>(null);
  const closeZoom = useCallback(() => setZoom(null), []);
  const groups = DEV_ORDER.map((card) => ({
    card,
    count: devCards.filter((c) => c === card).length,
    fresh: devBought.filter((c) => c === card).length,
  })).filter((g) => g.count > 0);
  return (
    <section
      className="ct-hand"
      aria-label="Bài trên tay"
      data-testid="ct-hand"
    >
      <div className="ct-hand-group">
        <h2>
          Tài nguyên <small>· {total} lá</small>
        </h2>
        <div className="ct-hand-row">
          {RESOURCES.map((r) => {
            const n = displayHand?.[r] ?? 0;
            const diff = shown?.cards[r] ?? 0;
            return (
              <button
                type="button"
                key={r}
                className={`ct-card ${n === 0 ? "is-empty" : ""} ${n > 1 ? "is-stack" : ""} ${diff > 0 ? "is-gain" : diff < 0 ? "is-loss" : ""}`}
                style={{ "--card": RESOURCE_COLOR[r] } as React.CSSProperties}
                aria-label={`${n} ${RESOURCE_NAME[r]}`}
                title={`${RESOURCE_NAME[r]} · nhấn để xem`}
                onClick={() => setZoom({ kind: "RESOURCE", resource: r })}
                data-testid={`ct-res-${r}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá tài nguyên */}
                <img
                  src={resourceCardImage(r)}
                  alt=""
                  aria-hidden="true"
                  className="ct-card-img"
                />
                <span className="ct-card-name">{RESOURCE_NAME[r]}</span>
                <b className="ct-card-count">{n}</b>
                {diff !== 0 && (
                  <b
                    key={shown?.id}
                    className={`ct-gain ${diff < 0 ? "is-loss" : ""}`}
                    aria-hidden="true"
                    data-testid={`ct-gain-${r}`}
                  >
                    {diff > 0 ? `+${diff}` : diff}
                  </b>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="ct-hand-group is-dev">
        <h2>
          Lá phát triển <small>· {devCards.length} lá</small>
        </h2>
        <div className="ct-hand-row">
          {groups.length === 0 && (
            <p className="ct-panel-note">Chưa có lá phát triển.</p>
          )}
          {groups.map(({ card, count, fresh }) => {
            const allFresh = fresh >= count;
            const canPlay = playable(card);
            return (
              <span key={card} className="ct-devcard-wrap">
                <button
                  type="button"
                  className={`ct-card ct-devcard ${canPlay ? "is-playable" : ""} ${count > 1 ? "is-stack" : ""}`}
                  style={{ "--card": DEV_COLOR[card] } as React.CSSProperties}
                  // Chơi được: nhấn là chơi. Chưa chơi được: nhấn để xem phóng to.
                  aria-disabled={!canPlay}
                  onClick={() =>
                    canPlay ? onPlay(card) : setZoom({ kind: "DEV", card })
                  }
                  title={`${DEV_NAME[card]}: ${DEV_TEXT[card]}`}
                  data-testid={`ct-dev-${card}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá phát triển */}
                  <img
                    src={devCardImage(card)}
                    alt=""
                    aria-hidden="true"
                    className="ct-card-img"
                  />
                  <span className="ct-card-name">{DEV_NAME[card]}</span>
                  {card !== "VICTORY_POINT" && allFresh && (
                    <span className="ct-devcard-note">Mới mua</span>
                  )}
                  {count > 1 && <b className="ct-card-count">{count}</b>}
                </button>
                <button
                  type="button"
                  className="ct-card-zoom"
                  aria-label={`Phóng to ${DEV_NAME[card]}`}
                  title="Xem phóng to"
                  onClick={() => setZoom({ kind: "DEV", card })}
                  data-testid={`ct-zoom-${card}`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="13"
                    height="13"
                    aria-hidden="true"
                  >
                    <circle
                      cx="10.5"
                      cy="10.5"
                      r="6"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                    />
                    <path
                      d="M15 15l5 5"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </span>
            );
          })}
        </div>
      </div>
      {children}
      {zoom && (
        <CardZoom
          target={zoom}
          count={
            zoom.kind === "RESOURCE"
              ? (hand?.[zoom.resource] ?? 0)
              : devCards.filter((c) => c === zoom.card).length
          }
          playable={zoom.kind === "DEV" && playable(zoom.card)}
          note={
            zoom.kind === "DEV" &&
            zoom.card !== "VICTORY_POINT" &&
            !playable(zoom.card) &&
            devBought.filter((c) => c === zoom.card).length >=
              devCards.filter((c) => c === zoom.card).length
              ? "Lá này vừa mua, chơi được từ lượt sau."
              : undefined
          }
          onPlay={zoom.kind === "DEV" ? () => onPlay(zoom.card) : undefined}
          onClose={closeZoom}
        />
      )}
    </section>
  );
}

/** Thời gian lá vừa được chơi hiện giữa màn hình. */
export const DEV_PLAY_POPUP_MS = 3000;

/** Hiệu quả của một lần chơi lá (lấy từ mục log PLAY_DEV). */
function devPlayDetail(entry: CatanLogEntry): string {
  if (entry.card === "MONOPOLY") {
    const name = RESOURCE_NAME[entry.resource as Resource] ?? "";
    return `gom được ${Number(entry.count ?? 0)} ${name}`;
  }
  if (entry.card === "INVENTION") {
    return `nhận ${describeCards((entry.gains ?? {}) as Cards)}`;
  }
  if (entry.card === "ROAD_BUILDING") return "xây 2 đường miễn phí";
  if (entry.card === "KNIGHT") return "dời Kẻ cướp";
  return "";
}

/**
 * Lá phát triển người chơi vừa chơi (công khai, theo log PLAY_DEV): lá mới nhất to kèm người chơi
 * và hiệu quả, các lá trước đó thành dãy lá nhỏ. Nhấn lá để xem phóng to.
 */
/** Số lá hiện trong chồng lá phát triển đã chơi (lá trên cùng là lá vừa chơi). */
const STACK_SIZE = 4;

export function DevPlayedPanel({
  log,
  nameOf,
  colorOf,
  you,
}: {
  log: CatanLogEntry[];
  nameOf: (id: string) => string;
  colorOf: (id: string) => string;
  you: string;
}) {
  const [zoom, setZoom] = useState<CatanLogEntry | null>(null);
  // auto = lá vừa có người chơi tự bật lên giữa màn hình, tự tắt sau DEV_PLAY_POPUP_MS.
  const [auto, setAuto] = useState(false);
  const closeZoom = useCallback(() => {
    setZoom(null);
    setAuto(false);
  }, []);
  const plays = log
    .filter((e) => e.type === "PLAY_DEV" && typeof e.card === "string")
    .reverse()
    .slice(0, 7);
  const latest = plays[0];
  const who = (id: unknown) => (id === you ? "Bạn" : nameOf(String(id ?? "")));

  // Chỉ báo lá chơi sau khi đã vào bàn (lá cũ trong log lúc tải trang thì không bật lại).
  const latestSeq = latest?.seq ?? 0;
  const [seenSeq, setSeenSeq] = useState(latestSeq);
  if (latestSeq > seenSeq) {
    setSeenSeq(latestSeq);
    setZoom(latest);
    setAuto(true);
  }
  useEffect(() => {
    if (!auto) return;
    const timer = setTimeout(closeZoom, DEV_PLAY_POPUP_MS);
    return () => clearTimeout(timer);
  }, [auto, zoom, closeZoom]);

  return (
    <section
      className="ct-panel ct-devplayed"
      aria-label="Lá phát triển đã chơi"
      data-testid="ct-dev-played"
    >
      <header className="ct-panel-head">
        <h2>Lá phát triển đã chơi</h2>
      </header>
      {!latest ? (
        <div className="ct-devplayed-empty">
          <p className="ct-panel-note">Chưa ai chơi lá phát triển.</p>
        </div>
      ) : (
        <div className="ct-devplayed-body">
          <div
            className="ct-devplayed-latest"
            style={
              { "--pc": colorOf(String(latest.player)) } as React.CSSProperties
            }
            data-testid="ct-dev-played-latest"
          >
            {/* Chồng bài: lá vừa chơi nằm trên cùng, các lá chơi trước lùi xuống dưới và ló mép ra sau. */}
            <ul className="ct-devplayed-stack" aria-label="Các lá đã chơi">
              {[...plays.slice(0, STACK_SIZE)].reverse().map((e) => {
                const depth = plays.indexOf(e);
                const label = `${who(e.player)} chơi ${DEV_NAME[e.card as DevCard]}`;
                return (
                  <li
                    key={e.seq}
                    className={`ct-devplayed-card ${depth === 0 ? "is-top" : ""}`}
                    style={{ "--i": depth } as React.CSSProperties}
                  >
                    <button
                      type="button"
                      title={label}
                      aria-label={label}
                      onClick={() => setZoom(e)}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá phát triển tĩnh */}
                      <img
                        src={devCardImage(e.card as DevCard)}
                        alt=""
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              key={latest.seq}
              className="ct-devplayed-text"
              onClick={() => setZoom(latest)}
            >
              <span className="ct-devplayed-who">{who(latest.player)}</span>
              <b>{DEV_NAME[latest.card as DevCard]}</b>
              <small>{devPlayDetail(latest)}</small>
            </button>
          </div>
        </div>
      )}
      {zoom && (
        <CardZoom
          target={{ kind: "DEV", card: zoom.card as DevCard }}
          count={0}
          caption={`${who(zoom.player)} ${auto ? "vừa chơi" : "đã chơi"} lá này${devPlayDetail(zoom) ? ` · ${devPlayDetail(zoom)}` : ""}`}
          onClose={closeZoom}
        />
      )}
    </section>
  );
}
