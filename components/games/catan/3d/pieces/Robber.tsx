"use client";

import React, { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import type { BufferGeometry, Group } from "three";
import type { CatanView } from "../../../../../lib/games/catan/types";
import {
  type BoardGeometry,
  GROUND_TOP,
  TILE_TOP,
  verticesOfHex,
} from "../../../../../lib/games/catan/3d/toWorld";
import type { TerrainField } from "../../../../../lib/games/catan/3d/terrain";
import type {
  RobberDirector,
  V3,
} from "../../../../../lib/games/catan/3d/robberCinematic";
import { playerColor } from "../../../../../lib/games/catan/text";
import PlayerFace from "../../../../PlayerFace";
import { useQuality } from "../quality/QualityContext";
import { TERRAIN_TOP } from "../scene/IslandBase";
import {
  type RobberStage,
  type RobberStageEnv,
  drapedHex,
  robberSpot,
} from "../robber/robberStage";
import { CLOCK } from "../common";

export type StealChoice = {
  onSteal: (playerId: string) => void;
  nameOf: (id: string) => string;
};

/** Địa hình cho Kẻ cướp: mặt đất, vật cản (núi), chỗ đứng và tấm phủ tối của từng ô (giữ sẵn). */
export function useRobberEnv(
  geo: BoardGeometry,
  field: TerrainField,
): RobberStageEnv {
  const env = useMemo(() => {
    const spots = new Map<string, V3>();
    const plates = new Map<string, BufferGeometry>();
    const nearest = (x: number, z: number) => {
      let best = null as BoardGeometry["hexes"][number] | null;
      let bd = Infinity;
      for (const h of geo.hexes) {
        const d = (h.x - x) ** 2 + (h.y - z) ** 2;
        if (d < bd) {
          bd = d;
          best = h;
        }
      }
      return { hex: best, d: Math.sqrt(bd) };
    };
    const outside = (d: number) => (d < 1.6 ? GROUND_TOP : 0.05);
    const env: RobberStageEnv & { dispose: () => void } = {
      ground: (x, z) => {
        const n = nearest(x, z);
        return n.hex && n.d < 1 ? field.y(n.hex, x, z) : outside(n.d);
      },
      obstacle: (x, z) => {
        const n = nearest(x, z);
        return n.hex && n.d < 1 ? field.peak(n.hex, x, z) : outside(n.d);
      },
      hex: (id) => geo.hex.get(id),
      spot: (id) => {
        let s = spots.get(id);
        if (!s) {
          const h = geo.hex.get(id);
          if (!h) return null;
          s = robberSpot(field, h);
          spots.set(id, s);
        }
        return s;
      },
      plate: (id) => {
        let g = plates.get(id);
        if (!g) {
          const h = geo.hex.get(id);
          if (!h) return null;
          g = drapedHex(field, h);
          plates.set(id, g);
        }
        return g;
      },
      soil: (id) => TERRAIN_TOP[geo.hex.get(id)?.terrain ?? "DESERT"],
      dispose: () => plates.forEach((g) => g.dispose()),
    };
    return env;
  }, [geo, field]);
  useEffect(() => () => env.dispose(), [env]);
  return env;
}

/**
 * Kẻ cướp: người trùm áo choàng tối, mắt tím phát sáng (robber/robberRig.ts). Ô có Kẻ cướp tối đi,
 * có mây đen phía trên. Dời ô thì chạy phim (robber/robberStage.ts) hoặc nhảy ngắn; đang chờ chọn ô
 * mới (ra 7 / Hiệp sĩ): lơ lửng và rung. Bước lấy bài: avatar các nạn nhân hiện trên ô, chỉ sau khi
 * phim xong (hoặc bấm Bỏ qua).
 */
export default function Robber({
  view,
  geo,
  field,
  waiting,
  onRandom,
  randomBusy,
  steal,
  director,
  stage,
}: {
  view: CatanView;
  geo: BoardGeometry;
  field: TerrainField;
  waiting: boolean;
  onRandom?: () => void;
  randomBusy?: boolean;
  steal: StealChoice | null;
  director: RobberDirector;
  stage: RobberStage;
}) {
  const { reduced } = useQuality();
  const hexId = view.board.robberHex;
  const hex = geo.hex.get(hexId);
  const env = useRobberEnv(geo, field);
  const anchor = useRef<Group>(null);
  const filming = useSyncExternalStore(
    director.subscribe,
    () => director.filming,
    () => false,
  );

  // Chạy trước camera trong mỗi khung: đồng hồ phim, kế hoạch góc máy, tư thế, hiệu ứng.
  useFrame((state, dt) => {
    const now = performance.now();
    const frame = director.tick(now);
    const cam = state.camera.position;
    const busy = stage.update({
      frame,
      director,
      env,
      hexId,
      now,
      time: CLOCK.value,
      dt: Math.min(dt, 0.1),
      camX: cam.x,
      camZ: cam.z,
      waiting: waiting && !reduced,
    });
    anchor.current?.position.set(...director.root);
    if (busy) state.invalidate();
  }, -1);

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
      <primitive object={stage.root} />
      <group ref={anchor}>
        {onRandom && (
          <Html position={[0, 0.78, 0]} center zIndexRange={[30, 0]}>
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
      {steal && victims.length > 0 && !filming && (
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
