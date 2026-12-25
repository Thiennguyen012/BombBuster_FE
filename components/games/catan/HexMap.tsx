"use client";

import React, { useMemo } from "react";
import type { CatanPort, CatanView } from "../../../lib/games/catan/types";
import { PORT_NAME, TERRAIN_NAME } from "../../../lib/games/catan/text";
import {
  ROBBER_CURSOR_IMAGE,
  ROBBER_IMAGE,
  SEA_HEX_IMAGE,
  harborImage,
  hexImage,
  numberTokenImage,
  pieceImage,
  pieceSet,
} from "../../../lib/games/catan/assets";
import { useMapZoom } from "./useMapZoom";

/** Đơn vị toạ độ BE (bán kính ô = 1) → đơn vị SVG. */
const S = 60;

export type MapTargets = {
  vertices?: string[];
  edges?: string[];
  hexes?: string[];
  /** Làng của mình có thể nâng lên thành phố. */
  cities?: string[];
  /** Chỗ hợp lệ nhưng chưa đủ nguyên liệu: hiện mờ, nhấn thì báo thiếu. */
  locked?: { edges?: string[]; vertices?: string[]; cities?: string[] };
};

export type BuildKind = "ROAD" | "SETTLEMENT" | "CITY";

/** Vị trí đang chờ xác nhận xây (hiện quân mờ + nút ✕/✓). */
export type PendingBuild = {
  kind: "ROAD" | "SETTLEMENT" | "CITY";
  id: string;
};

export type HexMapProps = {
  view: CatanView;
  targets: MapTargets;
  onVertex?: (id: string) => void;
  onEdge?: (id: string) => void;
  onHex?: (id: string) => void;
  onCity?: (id: string) => void;
  pending?: PendingBuild | null;
  onConfirm?: () => void;
  onCancel?: () => void;
  /** Nhấn vào chỗ chưa đủ nguyên liệu (toạ độ con trỏ trên màn hình). */
  onLocked?: (kind: BuildKind, clientX: number, clientY: number) => void;
  /** Nhấn vào cảng; `owned` = mình có làng/thành phố ở một trong hai góc của cảng. */
  onPort?: (
    port: CatanPort,
    owned: boolean,
    clientX: number,
    clientY: number,
  ) => void;
  /** Ẩn dấu chỗ xây (chỉ hiện khi rê chuột vào); vẫn bấm được. */
  quietTargets?: boolean;
  /** Ô vừa ra số (sáng lên một nhịp). */
  litNumber?: number | null;
  /** Công trình xây trong lượt hiện tại (góc / cạnh): có quầng sáng để dễ nhận ra. */
  fresh?: { vertices: Set<string>; edges: Set<string> };
  /** Có quyền dời Kẻ cướp: hiện nút "Ngẫu nhiên" trên đầu quân cướp. */
  onRandomRobber?: () => void;
  randomRobberBusy?: boolean;
};

const corner = (cx: number, cy: number, r: number, i: number) => {
  const a = ((60 * i - 30) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
};

const hexPoints = (cx: number, cy: number, r: number) =>
  [0, 1, 2, 3, 4, 5]
    .map((i) => corner(cx, cy, r, i))
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");

/** Khung nhìn gốc: đảo + biển + cảng. */
const EXTENT = 5.45 * S;
const BASE_BOX = {
  x: -EXTENT,
  y: -EXTENT * 0.93,
  w: EXTENT * 2,
  h: EXTENT * 1.86,
};

/**
 * Bàn 30 ô của mod 5–6 (hàng 3-4-5-6-5-4-3): tâm lệch trái nửa ô (x = -√3/2), rộng hơn bàn gốc
 * khoảng 6/5 lần. Biển là lục giác đầu bằng kéo giãn: nửa rộng SEA_W, nửa cao SEA_H (đơn vị = cạnh ô).
 */
const EXT_CX = -Math.sqrt(3) / 2;
const EXT_SEA = { w: 6.3, h: 6.0 };
const EXT_BOX = {
  x: (EXT_CX - 6.38) * S,
  y: -6.1 * S,
  w: 12.76 * S,
  h: 12.2 * S,
};

/** Lục giác đầu bằng tâm (cx, 0), nửa rộng w, nửa cao h, cạnh xiên 60°. */
const seaPoints = (cx: number, w: number, h: number) => {
  const d = h / Math.sqrt(3);
  return [
    [w, 0],
    [w - d, h],
    [-w + d, h],
    [-w, 0],
    [-w + d, -h],
    [w - d, -h],
  ]
    .map(([x, y]) => `${((cx + x) * S).toFixed(1)},${(y * S).toFixed(1)}`)
    .join(" ");
};

/** Kẻ cướp: ảnh meeple trong bộ asset. */
function Robber() {
  return (
    <g data-testid="ct-robber" pointerEvents="none">
      <ellipse cx="0" cy="16" rx="11" ry="3.5" fill="#0008" />
      <image href={ROBBER_IMAGE} x="-15" y="-15" width="30" height="30" />
    </g>
  );
}

export default function HexMap({
  view,
  targets,
  onVertex,
  onEdge,
  onHex,
  onCity,
  pending,
  onConfirm,
  onCancel,
  onLocked,
  quietTargets = false,
  onPort,
  litNumber,
  fresh,
  onRandomRobber,
  randomRobberBusy = false,
}: HexMapProps) {
  const {
    ref: mapRef,
    viewBox,
    scale,
    zoomIn,
    zoomOut,
    reset,
    handlers,
  } = useMapZoom(view.board.layout === "EXT_5_6" ? EXT_BOX : BASE_BOX);
  const { board } = view;
  const ext = board.layout === "EXT_5_6";
  // Tâm bàn (đơn vị ô): cảng đặt ra phía ngoài tính từ tâm này.
  const centerX = ext ? EXT_CX : 0;
  const vertex = useMemo(
    () => Object.fromEntries(board.vertices.map((v) => [v.id, v])),
    [board.vertices],
  );
  const edge = useMemo(
    () => Object.fromEntries(board.edges.map((e) => [e.id, e])),
    [board.edges],
  );
  const tokenFileByHex = useMemo(() => {
    const counts: Record<number, number> = {};
    const map: Record<string, string> = {};
    for (const hex of board.hexes) {
      if (hex.number === null) continue;
      const occ = counts[hex.number] ?? 0;
      counts[hex.number] = occ + 1;
      map[hex.id] = numberTokenImage(hex.number, occ);
    }
    return map;
  }, [board.hexes]);

  const vTargets = new Set(targets.vertices ?? []);
  const eTargets = new Set(targets.edges ?? []);
  const hTargets = new Set(targets.hexes ?? []);
  const cTargets = new Set(targets.cities ?? []);
  const lock = targets.locked ?? {};
  const edgeMarks: [string, boolean][] = [
    ...[...eTargets].map((id): [string, boolean] => [id, false]),
    ...(lock.edges ?? [])
      .filter((id) => !eTargets.has(id))
      .map((id): [string, boolean] => [id, true]),
  ];
  const vertexMarks: [string, boolean][] = [
    ...[...vTargets].map((id): [string, boolean] => [id, false]),
    ...(lock.vertices ?? [])
      .filter((id) => !vTargets.has(id))
      .map((id): [string, boolean] => [id, true]),
  ];
  const cityMarks: [string, boolean][] = [
    ...[...cTargets].map((id): [string, boolean] => [id, false]),
    ...(lock.cities ?? [])
      .filter((id) => !cTargets.has(id))
      .map((id): [string, boolean] => [id, true]),
  ];
  const seatOf = useMemo(
    () => Object.fromEntries(view.players.map((p) => [p.id, p.seat])),
    [view.players],
  );
  const setOf = (playerId: string) => pieceSet(seatOf[playerId] ?? 0);
  const P = (x: number, y: number) => [x * S, y * S] as const;

  const box = ext ? EXT_BOX : BASE_BOX;

  // Kích thước ảnh ô lục giác (tỉ lệ 478×540, đầu nhọn).
  const hexW = S * Math.sqrt(3) * 1.01;
  const hexH = S * 2.02;

  return (
    <>
      <svg
        ref={mapRef}
        viewBox={viewBox}
        className={`ct-map ${scale > 1 ? "is-zoomed" : ""} ${quietTargets ? "is-quiet" : ""}`}
        role="img"
        aria-label="Bản đồ đảo"
        data-testid="ct-map"
        {...handlers}
      >
        <defs>
          <clipPath id="ct-hex-clip">
            <polygon points={hexPoints(0, 0, S * 0.985)} />
          </clipPath>
          <clipPath id="ct-port-clip">
            <circle r="21" />
          </clipPath>
          <pattern
            id="ct-sea-pattern"
            width="68"
            height="68"
            patternUnits="userSpaceOnUse"
          >
            <rect width="68" height="68" fill="#52b4cc" />
            <image
              href={SEA_HEX_IMAGE}
              x="-36"
              y="-42"
              width="140"
              height="156"
              preserveAspectRatio="xMidYMid slice"
            />
          </pattern>
        </defs>

        {/* Biển: lục giác lớn đầu bằng bao quanh đảo. */}
        <polygon
          points={
            ext
              ? seaPoints(centerX, EXT_SEA.w, EXT_SEA.h)
              : seaPoints(0, 5.38, 5.38 * (Math.sqrt(3) / 2))
          }
          fill="url(#ct-sea-pattern)"
          className="ct-sea"
        />

        {/* Cảng */}
        {board.ports.map((port) => {
          const e = edge[port.edge];
          if (!e) return null;
          const a = vertex[e.a];
          const b = vertex[e.b];
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const len = Math.hypot(mx - centerX, my) || 1;
          const px = mx + ((mx - centerX) / len) * 0.56;
          const py = my + (my / len) * 0.56;
          const [cx, cy] = P(px, py);
          const owned = [a.id, b.id].some(
            (id) => view.buildings[id]?.owner === view.you,
          );
          return (
            <g
              key={port.edge}
              data-testid={`ct-port-${port.edge}`}
              className={`ct-port ${owned ? "is-mine" : ""} ${onPort ? "is-clickable" : ""}`}
              data-owned={owned || undefined}
              onClick={
                onPort
                  ? (ev) => onPort(port, owned, ev.clientX, ev.clientY)
                  : undefined
              }
              role={onPort ? "button" : undefined}
              aria-label={
                onPort
                  ? `${PORT_NAME(port.type)}${owned ? " (của bạn, nhấn để đổi)" : ""}`
                  : undefined
              }
            >
              <title>{PORT_NAME(port.type)}</title>
              {[a, b].map((v) => (
                <line
                  key={v.id}
                  x1={v.x * S}
                  y1={v.y * S}
                  x2={cx}
                  y2={cy}
                  className="ct-pier"
                />
              ))}
              <g transform={`translate(${cx} ${cy})`} className="ct-port-img">
                <circle r="21" fill="#52b4cc" />
                <image
                  href={harborImage(port.type)}
                  x="-22"
                  y="-22"
                  width="44"
                  height="46"
                  preserveAspectRatio="xMidYMid slice"
                  clipPath="url(#ct-port-clip)"
                />
                <circle r="21" fill="none" stroke="#e9dcb8" strokeWidth="2.5" />
                {owned && <circle r="25" className="ct-port-ring" />}
              </g>
            </g>
          );
        })}

        {/* Ô địa hình */}
        {board.hexes.map((hex) => {
          const [cx, cy] = P(hex.x, hex.y);
          const robbed = board.robberHex === hex.id;
          const target = hTargets.has(hex.id);
          const lit = litNumber != null && hex.number === litNumber && !robbed;
          return (
            <g
              key={hex.id}
              data-testid={`ct-hex-${hex.id}`}
              className={`ct-hex ${target ? "is-target" : ""} ${lit ? "is-lit" : ""}`}
              onClick={target ? () => onHex?.(hex.id) : undefined}
              role={target ? "button" : undefined}
              aria-label={
                target
                  ? `Dời Kẻ cướp tới ${TERRAIN_NAME[hex.terrain]}${hex.number ? ` số ${hex.number}` : ""}`
                  : undefined
              }
            >
              <title>{`${TERRAIN_NAME[hex.terrain]}${hex.number ? ` · số ${hex.number}` : ""}`}</title>
              <g transform={`translate(${cx} ${cy})`}>
                <image
                  href={hexImage(hex.terrain)}
                  x={-hexW / 2}
                  y={-hexH / 2}
                  width={hexW}
                  height={hexH}
                  preserveAspectRatio="xMidYMid slice"
                  clipPath="url(#ct-hex-clip)"
                  className="ct-hex-img"
                />
                <polygon
                  points={hexPoints(0, 0, S * 0.985)}
                  fill="none"
                  stroke="#e9dcb8"
                  strokeWidth="2.2"
                />
                {hex.number !== null && (
                  <g className={robbed ? "ct-token is-robbed" : "ct-token"}>
                    <image
                      href={tokenFileByHex[hex.id]}
                      x="-18"
                      y="-18"
                      width="36"
                      height="36"
                      className="ct-token-img"
                    />
                  </g>
                )}
                {robbed && (
                  <g transform={hex.number !== null ? "translate(20 -16)" : ""}>
                    <Robber />
                  </g>
                )}
                {target && (
                  <>
                    <polygon
                      points={hexPoints(0, 0, S * 0.86)}
                      className="ct-hex-ring"
                    />
                    <image
                      href={ROBBER_CURSOR_IMAGE}
                      x="-14"
                      y="-14"
                      width="28"
                      height="28"
                      className="ct-robber-hint"
                      pointerEvents="none"
                    />
                  </>
                )}
              </g>
            </g>
          );
        })}

        {/* Đường */}
        {Object.entries(view.roads).map(([edgeId, owner]) => {
          const e = edge[edgeId];
          if (!e) return null;
          const a = vertex[e.a];
          const b = vertex[e.b];
          // Ảnh đường (120×24) nằm ngang, xoay theo cạnh và chừa chỗ cho công trình ở hai đầu.
          const len = Math.hypot(b.x - a.x, b.y - a.y) * S * 0.66;
          const h = len * 0.24;
          const mx = ((a.x + b.x) / 2) * S;
          const my = ((a.y + b.y) / 2) * S;
          const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
          const isFresh = !!fresh?.edges.has(edgeId);
          return (
            <g
              key={edgeId}
              data-testid={`ct-road-${edgeId}`}
              data-fresh={isFresh || undefined}
              transform={`translate(${mx.toFixed(1)} ${my.toFixed(1)}) rotate(${angle.toFixed(1)})`}
              className={`ct-road ${isFresh ? "is-fresh" : ""}`}
            >
              <image
                href={pieceImage(setOf(owner), "ROAD")}
                x={-len / 2}
                y={-h / 2}
                width={len}
                height={h}
                preserveAspectRatio="none"
              />
            </g>
          );
        })}

        {/* Cạnh có thể xây */}
        {edgeMarks.map(([edgeId, locked]) => {
          const e = edge[edgeId];
          if (!e) return null;
          const a = vertex[e.a];
          const b = vertex[e.b];
          return (
            <g
              key={edgeId}
              className={`ct-edge-target ${locked ? "is-locked" : ""}`}
              onClick={(ev) =>
                locked
                  ? onLocked?.("ROAD", ev.clientX, ev.clientY)
                  : onEdge?.(edgeId)
              }
              role="button"
              aria-label={`Xây đường ở ${edgeId}${locked ? " (chưa xây được)" : ""}`}
              data-testid={`ct-edge-${edgeId}`}
              data-locked={locked || undefined}
            >
              <line
                x1={a.x * S}
                y1={a.y * S}
                x2={b.x * S}
                y2={b.y * S}
                className="ct-edge-hit"
              />
              <line
                x1={(a.x * 0.8 + b.x * 0.2) * S}
                y1={(a.y * 0.8 + b.y * 0.2) * S}
                x2={(b.x * 0.8 + a.x * 0.2) * S}
                y2={(b.y * 0.8 + a.y * 0.2) * S}
                className="ct-edge-mark"
              />
            </g>
          );
        })}

        {/* Công trình */}
        {Object.entries(view.buildings).map(([vertexId, building]) => {
          const v = vertex[vertexId];
          if (!v) return null;
          const isFresh = !!fresh?.vertices.has(vertexId);
          return (
            <g
              key={vertexId}
              transform={`translate(${v.x * S} ${v.y * S})`}
              data-testid={`ct-building-${vertexId}`}
              data-type={building.type}
              data-fresh={isFresh || undefined}
              className={isFresh ? "is-fresh" : undefined}
            >
              {building.type === "CITY" ? (
                <image
                  key="CITY"
                  href={pieceImage(setOf(building.owner), "CITY")}
                  x="-19"
                  y="-14"
                  width="38"
                  height="27.6"
                  className="ct-piece"
                />
              ) : (
                <image
                  key="SETTLEMENT"
                  href={pieceImage(setOf(building.owner), "SETTLEMENT")}
                  x="-13"
                  y="-14"
                  width="26"
                  height="26"
                  className="ct-piece"
                />
              )}
            </g>
          );
        })}

        {/* Góc có thể đặt */}
        {vertexMarks.map(([vertexId, locked]) => {
          const v = vertex[vertexId];
          if (!v) return null;
          return (
            <g
              key={vertexId}
              className={`ct-vertex-target ${locked ? "is-locked" : ""}`}
              transform={`translate(${v.x * S} ${v.y * S})`}
              onClick={(ev) =>
                locked
                  ? onLocked?.("SETTLEMENT", ev.clientX, ev.clientY)
                  : onVertex?.(vertexId)
              }
              role="button"
              aria-label={`Chọn góc ${vertexId}${locked ? " (chưa xây được)" : ""}`}
              data-testid={`ct-vertex-${vertexId}`}
              data-locked={locked || undefined}
            >
              <circle r="16" className="ct-vertex-hit" />
              <circle r="7.5" className="ct-vertex-mark" />
            </g>
          );
        })}

        {/* Làng có thể nâng lên thành phố */}
        {cityMarks.map(([vertexId, locked]) => {
          const v = vertex[vertexId];
          if (!v) return null;
          return (
            <g
              key={vertexId}
              className={`ct-city-target ${locked ? "is-locked" : ""}`}
              transform={`translate(${v.x * S} ${v.y * S})`}
              onClick={(ev) =>
                locked
                  ? onLocked?.("CITY", ev.clientX, ev.clientY)
                  : onCity?.(vertexId)
              }
              role="button"
              aria-label={`Nâng làng ${vertexId} lên thành phố${locked ? " (chưa xây được)" : ""}`}
              data-testid={`ct-city-${vertexId}`}
              data-locked={locked || undefined}
            >
              <circle r="19" className="ct-city-ring" />
              <circle r="19" className="ct-vertex-hit" />
            </g>
          );
        })}

        {pending &&
          (() => {
            const mine = setOf(view.you);
            let x = 0;
            let y = 0;
            let ghost: React.ReactNode = null;
            if (pending.kind === "ROAD") {
              const e = edge[pending.id];
              if (!e) return null;
              const a = vertex[e.a];
              const b = vertex[e.b];
              const len = Math.hypot(b.x - a.x, b.y - a.y) * S * 0.66;
              const h = len * 0.24;
              x = ((a.x + b.x) / 2) * S;
              y = ((a.y + b.y) / 2) * S;
              const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
              ghost = (
                <g transform={`translate(${x} ${y}) rotate(${angle})`}>
                  <image
                    href={pieceImage(mine, "ROAD")}
                    x={-len / 2}
                    y={-h / 2}
                    width={len}
                    height={h}
                    preserveAspectRatio="none"
                  />
                </g>
              );
            } else {
              const v = vertex[pending.id];
              if (!v) return null;
              x = v.x * S;
              y = v.y * S;
              ghost =
                pending.kind === "CITY" ? (
                  <image
                    href={pieceImage(mine, "CITY")}
                    x={x - 19}
                    y={y - 14}
                    width="38"
                    height="27.6"
                  />
                ) : (
                  <image
                    href={pieceImage(mine, "SETTLEMENT")}
                    x={x - 13}
                    y={y - 14}
                    width="26"
                    height="26"
                  />
                );
            }
            // Nút nằm phía trên vị trí; sát mép trên thì lật xuống dưới.
            const top = box.y;
            const dy = y - 46 < top + 20 ? 44 : -44;
            return (
              <g className="ct-pending" data-testid="ct-pending">
                <g className="ct-pending-ghost" pointerEvents="none">
                  {ghost}
                </g>
                <g transform={`translate(${x} ${y + dy})`}>
                  <rect
                    x="-40"
                    y="-19"
                    width="80"
                    height="38"
                    rx="19"
                    className="ct-pending-bg"
                  />
                  <g
                    className="ct-pending-btn is-no"
                    transform="translate(-19 0)"
                    onClick={onCancel}
                    role="button"
                    aria-label="Huỷ"
                    data-testid="ct-build-cancel"
                  >
                    <circle r="15" />
                    <path d="M-5.5 -5.5L5.5 5.5M5.5 -5.5L-5.5 5.5" />
                  </g>
                  <g
                    className="ct-pending-btn is-yes"
                    transform="translate(19 0)"
                    onClick={onConfirm}
                    role="button"
                    aria-label={
                      pending.kind === "ROAD"
                        ? "Xác nhận xây đường"
                        : pending.kind === "CITY"
                          ? "Xác nhận nâng lên thành phố"
                          : "Xác nhận xây làng"
                    }
                    data-testid="ct-build-confirm"
                  >
                    <circle r="15" />
                    <path d="M-6 0.5L-2 4.5L6.5 -4.5" />
                  </g>
                </g>
              </g>
            );
          })()}

        {/* Nút đặt Kẻ cướp ngẫu nhiên, trên đầu quân cướp (sát mép trên thì lật xuống dưới). */}
        {onRandomRobber &&
          (() => {
            const hex = board.hexes.find((h) => h.id === board.robberHex);
            if (!hex) return null;
            const [hx, hy] = P(hex.x, hex.y);
            const x = hx + (hex.number !== null ? 20 : 0);
            const y = hy + (hex.number !== null ? -16 : 0);
            const dy = y - 50 < box.y + 20 ? 46 : -46;
            return (
              <g
                transform={`translate(${x} ${y + dy})`}
                className={`ct-robber-random ${randomRobberBusy ? "is-busy" : ""}`}
                onClick={randomRobberBusy ? undefined : onRandomRobber}
                role="button"
                aria-label="Đặt Kẻ cướp ngẫu nhiên"
                aria-disabled={randomRobberBusy || undefined}
                data-testid="ct-robber-random"
              >
                <title>Đặt Kẻ cướp ngẫu nhiên</title>
                <g className="ct-robber-random-body">
                  <circle r="17" />
                  {/* Biểu tượng trộn ngẫu nhiên (hai mũi tên bắt chéo). */}
                  <path
                    className="ct-robber-random-icon"
                    transform="translate(-10.2 -10.2) scale(0.85)"
                    d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22M18 2l4 4-4 4M2 6h1.9c1.5 0 2.9.9 3.6 2.2M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8M18 14l4 4-4 4"
                  />
                </g>
              </g>
            );
          })()}
      </svg>
      <div className="ct-zoom" role="group" aria-label="Phóng to bản đồ">
        <button
          type="button"
          onClick={zoomIn}
          aria-label="Phóng to"
          data-testid="ct-zoom-in"
        >
          +
        </button>
        <button
          type="button"
          onClick={zoomOut}
          disabled={scale <= 1}
          aria-label="Thu nhỏ"
          data-testid="ct-zoom-out"
        >
          −
        </button>
        <button
          type="button"
          onClick={reset}
          disabled={scale <= 1}
          aria-label="Về khung ban đầu"
          title="Về khung ban đầu"
        >
          ⟲
        </button>
      </div>
    </>
  );
}
