"use client";

import React, { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import {
  BackSide,
  type Group,
  IcosahedronGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from "three";
import type { CatanView } from "../../../../../lib/games/catan/types";
import {
  type BoardGeometry,
  TILE_TOP,
  verticesOfHex,
} from "../../../../../lib/games/catan/3d/toWorld";
import { playerColor } from "../../../../../lib/games/catan/text";
import PlayerFace from "../../../../PlayerFace";
import { CLOCK, useDisposable } from "../common";
import { useQuality } from "../quality/QualityContext";
import { usePieceKit } from "./kit";

const HOP_S = 0.9;
const HOP_H = 1.1;

export type StealChoice = {
  onSteal: (playerId: string) => void;
  nameOf: (id: string) => string;
};

/**
 * Kẻ cướp: hình bóng áo choàng tối viền tím mờ. Dời sang ô mới thì nhảy theo vòng cung. Ô có
 * Kẻ cướp tối đi 40%, có đám mây đen nhỏ phía trên. Đang chờ chọn ô mới (ra 7 / Hiệp sĩ): lơ lửng
 * và rung. Đến bước lấy bài: avatar các nạn nhân hiện ngay trên ô.
 */
export default function Robber({
  view,
  geo,
  waiting,
  onRandom,
  randomBusy,
  steal,
}: {
  view: CatanView;
  geo: BoardGeometry;
  waiting: boolean;
  onRandom?: () => void;
  randomBusy?: boolean;
  steal: StealChoice | null;
}) {
  const kit = usePieceKit();
  const { reduced } = useQuality();
  const hexId = view.board.robberHex;
  const hex = geo.hex.get(hexId);
  const [hop, setHop] = useState({
    hex: hexId,
    from: null as string | null,
    n: 0,
  });
  if (hop.hex !== hexId) setHop({ hex: hexId, from: hop.hex, n: hop.n + 1 });
  const hopStart = useRef<{ n: number; at: number } | null>(null);
  const figure = useRef<Group>(null);
  const cloud = useRef<Group>(null);

  const mats = useDisposable(
    () => ({
      body: new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.7,
        emissive: "#3b1d5c",
        emissiveIntensity: 0.25,
      }),
      rim: new MeshBasicMaterial({
        color: "#a274ff",
        transparent: true,
        opacity: 0.35,
        side: BackSide,
        depthWrite: false,
      }),
      shade: new MeshBasicMaterial({
        color: "#0b0712",
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      }),
      cloud: new MeshStandardMaterial({
        color: "#3d3f4a",
        roughness: 1,
        transparent: true,
        opacity: 0.92,
      }),
      puff: new IcosahedronGeometry(0.16, 0),
      dispose() {
        this.body.dispose();
        this.rim.dispose();
        this.shade.dispose();
        this.cloud.dispose();
        this.puff.dispose();
      },
    }),
    [],
  );

  useFrame((state) => {
    const g = figure.current;
    if (!g || !hex) return;
    const t = CLOCK.value;
    let x = hex.x;
    let z = hex.y;
    let y = TILE_TOP;
    const from = hop.from ? geo.hex.get(hop.from) : null;
    if (from && !reduced) {
      if (hopStart.current?.n !== hop.n) hopStart.current = { n: hop.n, at: t };
      const k = Math.min(1, (t - hopStart.current.at) / HOP_S);
      if (k < 1) {
        const e = k * k * (3 - 2 * k);
        x = from.x + (hex.x - from.x) * e;
        z = from.y + (hex.y - from.y) * e;
        y += Math.sin(Math.PI * k) * HOP_H;
        state.invalidate();
      }
    }
    if (waiting && !reduced) {
      y += 0.28 + Math.sin(t * 3) * 0.05;
      x += Math.sin(t * 41) * 0.012;
      z += Math.cos(t * 37) * 0.012;
    }
    g.position.set(x, y, z);
    g.rotation.y = Math.sin(t * 0.6) * 0.4;
    if (cloud.current) cloud.current.rotation.y = t * 0.15;
  });

  const victims = useMemo(() => {
    if (!steal || !hex) return [];
    const candidates = new Set(view.legal?.stealFrom ?? []);
    const owners = new Set<string>();
    for (const v of verticesOfHex(view.board.vertices, hex)) {
      const owner = view.buildings[v.id]?.owner;
      if (owner && owner !== view.you) owners.add(owner);
    }
    candidates.forEach((id) => owners.add(id));
    return view.order
      .filter((id) => owners.has(id))
      .map((id) => ({
        player: view.players.find((p) => p.id === id),
        can: candidates.has(id),
      }))
      .filter((v) => !!v.player);
  }, [steal, hex, view]);

  if (!hex) return null;
  return (
    <>
      {/* Ô bị chiếm: tối đi, mây đen nhỏ phía trên. */}
      <mesh
        geometry={kit.hexPlate}
        material={mats.shade}
        position={[hex.x, TILE_TOP + 0.012, hex.y]}
        renderOrder={3}
        dispose={null}
      />
      <group ref={cloud} position={[hex.x, TILE_TOP + 1.05, hex.y]}>
        {[
          [0, 0, 0, 1],
          [0.17, -0.03, 0.05, 0.8],
          [-0.16, -0.02, -0.04, 0.85],
          [0.04, 0.07, -0.12, 0.7],
        ].map(([px, py, pz, s], i) => (
          <mesh
            key={i}
            geometry={mats.puff}
            material={mats.cloud}
            position={[px, py, pz]}
            scale={[s * 1.3, s * 0.8, s]}
            castShadow
            dispose={null}
          />
        ))}
      </group>
      <group ref={figure} position={[hex.x, TILE_TOP, hex.y]}>
        <mesh
          geometry={kit.robber}
          material={mats.body}
          scale={1.25}
          castShadow
          dispose={null}
        />
        <mesh
          geometry={kit.robber}
          material={mats.rim}
          scale={1.36}
          dispose={null}
        />
        <mesh
          geometry={kit.robber}
          material={kit.xrayMaterial("#9b6bff")}
          scale={1.25}
          renderOrder={20}
          dispose={null}
        />
        {onRandom && (
          <Html position={[0, 0.65, 0]} center zIndexRange={[30, 0]}>
            <button
              type="button"
              className={`ct3d-chip-btn ${randomBusy ? "is-busy" : ""}`}
              onClick={randomBusy ? undefined : onRandom}
              aria-label="Đặt Kẻ cướp ngẫu nhiên"
              aria-disabled={randomBusy || undefined}
              title="Đặt Kẻ cướp ngẫu nhiên"
              data-testid="ct-robber-random"
            >
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                aria-hidden="true"
              >
                <path
                  d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22M18 2l4 4-4 4M2 6h1.9c1.5 0 2.9.9 3.6 2.2M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8M18 14l4 4-4 4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </Html>
        )}
      </group>
      {steal && victims.length > 0 && (
        <Html
          position={[hex.x, TILE_TOP + 1.6, hex.y]}
          center
          zIndexRange={[35, 0]}
        >
          <div
            className="ct3d-victims"
            role="dialog"
            aria-label="Chọn người để lấy 1 lá"
            data-testid="ct-steal-picker"
          >
            <b>Cướp của</b>
            <div className="ct3d-victims-row">
              {victims.map(({ player, can }) =>
                player ? (
                  <button
                    key={player.id}
                    type="button"
                    disabled={!can}
                    onClick={() => steal.onSteal(player.id)}
                    data-testid={`ct-steal-${player.id}`}
                    style={
                      {
                        "--pc": playerColor(player.seat),
                      } as React.CSSProperties
                    }
                    title={
                      can
                        ? `${steal.nameOf(player.id)} · ${player.handCount} lá`
                        : `${steal.nameOf(player.id)} hết bài`
                    }
                  >
                    <span className="ct3d-victim-face" aria-hidden="true">
                      <PlayerFace
                        playerId={player.id}
                        name={steal.nameOf(player.id)}
                      />
                    </span>
                    <small>{steal.nameOf(player.id)}</small>
                    <em>{can ? `${player.handCount} lá` : "hết bài"}</em>
                  </button>
                ) : null,
              )}
            </div>
          </div>
        </Html>
      )}
    </>
  );
}
