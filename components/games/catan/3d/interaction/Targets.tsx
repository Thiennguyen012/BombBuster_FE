"use client";

import React, { useMemo, useState } from "react";
import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { Html, useCursor } from "@react-three/drei";
import {
  BoxGeometry,
  DoubleSide,
  MeshBasicMaterial,
  RingGeometry,
  SphereGeometry,
} from "three";
import type { CatanView } from "../../../../../lib/games/catan/types";
import {
  type BoardGeometry,
  TILE_TOP,
  type Vec3,
  edgePose,
  rollChance,
  verticesOfHex,
} from "../../../../../lib/games/catan/3d/toWorld";
import { PIECE_NAME, TERRAIN_NAME } from "../../../../../lib/games/catan/text";
import type { BuildKind, MapTargets, PendingBuild } from "../../HexMap";
import { CLOCK, useDisposable } from "../common";
import { type PieceKind, usePieceKit } from "../pieces/kit";
import { useQuality } from "../quality/QualityContext";

type Mark = { kind: PieceKind; id: string; locked: boolean };

export type PickHandlers = {
  onVertex?: (id: string) => void;
  onEdge?: (id: string) => void;
  onCity?: (id: string) => void;
  onHex?: (id: string) => void;
  onConfirm?: () => void;
  onCancel?: () => void;
  onLocked?: (kind: BuildKind, clientX: number, clientY: number) => void;
};

/** Toạ độ màn hình và loại con trỏ của một lần nhấn. */
const pointerOf = (e: ThreeEvent<MouseEvent>) => ({
  x: e.nativeEvent.clientX,
  y: e.nativeEvent.clientY,
  touch: (e.nativeEvent as PointerEvent).pointerType === "touch",
});

/** Kéo xoay camera rồi thả thì không tính là nhấn. */
const isTap = (e: ThreeEvent<MouseEvent>) => e.delta <= 8;

function markList(targets: MapTargets): Mark[] {
  const lock = targets.locked ?? {};
  const list = (
    kind: PieceKind,
    open: string[] | undefined,
    locked: string[] | undefined,
  ): Mark[] => {
    const openSet = new Set(open ?? []);
    return [
      ...[...openSet].map((id) => ({ kind, id, locked: false })),
      ...(locked ?? [])
        .filter((id) => !openSet.has(id))
        .map((id) => ({ kind, id, locked: true })),
    ];
  };
  return [
    ...list("ROAD", targets.edges, lock.edges),
    ...list("SETTLEMENT", targets.vertices, lock.vertices),
    ...list("CITY", targets.cities, lock.cities),
  ];
}

/** Vị trí (thế giới) của một chỗ xây. */
export function markPose(
  geo: BoardGeometry,
  kind: PieceKind,
  id: string,
): { pos: Vec3; rotY: number } | null {
  if (kind === "ROAD") return edgePose(geo, id);
  const v = geo.vertex.get(id);
  if (!v) return null;
  return {
    pos: [v.x, TILE_TOP, v.y],
    rotY: -Math.atan2(v.y - geo.center[1], v.x - geo.center[0]) + Math.PI / 2,
  };
}

/**
 * Chỗ xây hợp lệ (đúng danh sách engine trả về trong `targets`, không tự tính) hiện thành quân
 * bóng ma mờ màu người chơi, nhấp nháy nhẹ; rê chuột thì đậm lên; nhấn thì chọn (hiện nút ✓/✕).
 * Chạm (điện thoại): lần 1 chọn và phóng to tới chỗ đó, lần 2 vào đúng quân đang chờ thì xác nhận.
 */
export function BuildTargets({
  geo,
  targets,
  quiet,
  pending,
  color,
  handlers,
  onFocus,
}: {
  geo: BoardGeometry;
  targets: MapTargets;
  quiet: boolean;
  pending: PendingBuild | null;
  color: string;
  handlers: PickHandlers;
  onFocus: (point: Vec3 | null) => void;
}) {
  const kit = usePieceKit();
  const { reduced } = useQuality();
  const [hover, setHover] = useState<string | null>(null);
  useCursor(!!hover);
  const marks = useMemo(() => markList(targets), [targets]);
  const hit = useDisposable(
    () => ({
      edge: new BoxGeometry(0.62, 0.22, 0.24),
      vertex: new SphereGeometry(0.17, 10, 8),
      city: new SphereGeometry(0.21, 10, 8),
      mat: new MeshBasicMaterial({ visible: false }),
      dispose() {
        this.edge.dispose();
        this.vertex.dispose();
        this.city.dispose();
        this.mat.dispose();
      },
    }),
    [],
  );

  useFrame((state) => {
    if (marks.length === 0 && !pending) return;
    const t = CLOCK.value;
    for (const m of kit.ghosts()) {
      const base = m.userData.base as number;
      const pulse = reduced ? 1 : 0.68 + 0.32 * Math.sin(t * 3.4);
      m.opacity = base > 0.75 ? base : base * pulse;
    }
    if (!reduced) state.invalidate();
  });

  const click = (mark: Mark) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!isTap(e)) return;
    const p = pointerOf(e);
    if (mark.locked) {
      handlers.onLocked?.(mark.kind, p.x, p.y);
      return;
    }
    if (pending && pending.id === mark.id && pending.kind === mark.kind) {
      handlers.onConfirm?.();
      onFocus(null);
      return;
    }
    if (mark.kind === "ROAD") handlers.onEdge?.(mark.id);
    else if (mark.kind === "CITY") handlers.onCity?.(mark.id);
    else handlers.onVertex?.(mark.id);
    if (p.touch) onFocus(markPose(geo, mark.kind, mark.id)?.pos ?? null);
  };

  const pendingPose = pending ? markPose(geo, pending.kind, pending.id) : null;

  return (
    <>
      {marks.map((mark) => {
        const pose = markPose(geo, mark.kind, mark.id);
        if (!pose) return null;
        const key = `${mark.kind}:${mark.id}`;
        const isPending = pending?.id === mark.id && pending.kind === mark.kind;
        const state = mark.locked
          ? "locked"
          : isPending
            ? "pending"
            : hover === key
              ? "hover"
              : quiet
                ? "quiet"
                : "idle";
        const hitGeometry =
          mark.kind === "ROAD"
            ? hit.edge
            : mark.kind === "CITY"
              ? hit.city
              : hit.vertex;
        return (
          <group key={key} position={pose.pos} rotation={[0, pose.rotY, 0]}>
            {(state !== "quiet" || hover === key) && (
              <mesh
                geometry={kit.geometry[mark.kind]}
                material={kit.ghostMaterial(color, state)}
                scale={mark.kind === "CITY" ? 1.08 : 1}
                renderOrder={4}
                dispose={null}
              />
            )}
            {state === "quiet" && (
              <mesh
                geometry={kit.ring}
                material={kit.ghostMaterial(color, "quiet")}
                scale={mark.kind === "ROAD" ? 0.5 : 0.6}
                position={[0, 0.01, 0]}
                dispose={null}
              />
            )}
            <mesh
              geometry={hitGeometry}
              material={hit.mat}
              position={[0, 0.07, 0]}
              onClick={click(mark)}
              onPointerOver={(e) => {
                e.stopPropagation();
                if (!pointerOf(e).touch) setHover(key);
              }}
              onPointerOut={() => setHover((h) => (h === key ? null : h))}
              dispose={null}
            />
          </group>
        );
      })}
      {pending && pendingPose && (
        <Html
          position={[
            pendingPose.pos[0],
            pendingPose.pos[1] + 0.55,
            pendingPose.pos[2],
          ]}
          center
          zIndexRange={[40, 0]}
        >
          <div className="ct3d-confirm" data-testid="ct-pending">
            <button
              type="button"
              className="is-no"
              onClick={() => {
                handlers.onCancel?.();
                onFocus(null);
              }}
              aria-label="Huỷ"
              data-testid="ct-build-cancel"
            >
              ✕
            </button>
            <button
              type="button"
              className="is-yes"
              onClick={() => {
                handlers.onConfirm?.();
                onFocus(null);
              }}
              aria-label={
                pending.kind === "ROAD"
                  ? "Xác nhận xây đường"
                  : pending.kind === "CITY"
                    ? "Xác nhận nâng lên thành phố"
                    : "Xác nhận xây làng"
              }
              data-testid="ct-build-confirm"
            >
              ✓
            </button>
          </div>
        </Html>
      )}
    </>
  );
}

/**
 * Ô đất: rê chuột hiện tooltip (địa hình, số, xác suất, ai có công trình quanh ô). Khi dời Kẻ cướp:
 * ô hợp lệ (đúng danh sách engine trả về) có viền sáng, nhấn để dời.
 */
export function HexPicking({
  view,
  geo,
  robberTargets,
  onHex,
  nameOf,
  colorOf,
}: {
  view: CatanView;
  geo: BoardGeometry;
  robberTargets: string[];
  onHex?: (id: string) => void;
  nameOf: (id: string) => string;
  colorOf: (id: string) => string;
}) {
  const kit = usePieceKit();
  const { reduced } = useQuality();
  const [hover, setHover] = useState<string | null>(null);
  const targets = useMemo(() => new Set(robberTargets), [robberTargets]);
  useCursor(!!hover && targets.has(hover));
  const res = useDisposable(
    () => ({
      ring: new RingGeometry(0.74, 0.9, 6, 1, Math.PI / 6).rotateX(
        -Math.PI / 2,
      ),
      ringMat: new MeshBasicMaterial({
        color: "#ffd75e",
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        toneMapped: false,
        side: DoubleSide,
      }),
      ringHot: new MeshBasicMaterial({
        color: "#fff1a8",
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        toneMapped: false,
      }),
      hitMat: new MeshBasicMaterial({ visible: false }),
      dispose() {
        this.ring.dispose();
        this.ringMat.dispose();
        this.ringHot.dispose();
        this.hitMat.dispose();
      },
    }),
    [],
  );
  useFrame((state) => {
    if (targets.size === 0) return;
    res.ringMat.opacity = reduced
      ? 0.7
      : 0.45 + 0.35 * Math.sin(CLOCK.value * 3.4);
    if (!reduced) state.invalidate();
  });

  const hovered = hover ? geo.hex.get(hover) : null;
  const around = useMemo(() => {
    if (!hovered) return [];
    return verticesOfHex(view.board.vertices, hovered)
      .map((v) => ({ id: v.id, b: view.buildings[v.id] }))
      .filter((x) => !!x.b);
  }, [hovered, view.board.vertices, view.buildings]);

  return (
    <>
      {geo.hexes.map((hex) => {
        const isTarget = targets.has(hex.id);
        return (
          <group key={hex.id} position={[hex.x, TILE_TOP, hex.y]}>
            <mesh
              geometry={kit.hexPlate}
              material={res.hitMat}
              scale={[1, 4, 1]}
              position={[0, 0.03, 0]}
              onPointerOver={(e) => {
                if (pointerOf(e).touch) return;
                setHover(hex.id);
              }}
              onPointerOut={() => setHover((h) => (h === hex.id ? null : h))}
              onClick={(e) => {
                if (!isTarget || !isTap(e)) return;
                e.stopPropagation();
                onHex?.(hex.id);
              }}
              dispose={null}
            />
            {isTarget && (
              <mesh
                geometry={res.ring}
                material={hover === hex.id ? res.ringHot : res.ringMat}
                position={[0, 0.02, 0]}
                renderOrder={4}
                dispose={null}
              />
            )}
          </group>
        );
      })}
      {hovered && (
        <Html
          position={[hovered.x, TILE_TOP + 0.95, hovered.y]}
          center
          zIndexRange={[25, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div className="ct3d-tip" role="tooltip" data-testid="ct3d-hex-tip">
            <b>
              {TERRAIN_NAME[hovered.terrain]}
              {hovered.number !== null ? ` · số ${hovered.number}` : ""}
            </b>
            {hovered.number !== null && (
              <span>
                Xác suất {Math.round(rollChance(hovered.number) * 36)}/36 (~
                {Math.round(rollChance(hovered.number) * 100)}%)
              </span>
            )}
            {view.board.robberHex === hovered.id && (
              <span>Kẻ cướp đang chặn ô này</span>
            )}
            {targets.has(hovered.id) && (
              <span>Nhấn để dời Kẻ cướp tới đây</span>
            )}
            {around.length > 0 ? (
              <ul>
                {around.map(({ id, b }) => (
                  <li key={id}>
                    <i style={{ background: colorOf(b.owner) }} />
                    {b.owner === view.you ? "Bạn" : nameOf(b.owner)} ·{" "}
                    {PIECE_NAME[b.type].toLowerCase()}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="is-muted">Chưa ai xây quanh ô này</span>
            )}
          </div>
        </Html>
      )}
    </>
  );
}
