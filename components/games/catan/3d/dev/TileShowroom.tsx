"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Mesh, type Material, Vector3 } from "three";
import type {
  CatanHex,
  CatanView,
  Terrain,
} from "../../../../../lib/games/catan/types";
import {
  QUALITY_TIERS,
  type Quality,
} from "../../../../../lib/games/catan/3d/settings";
import { TerrainField } from "../../../../../lib/games/catan/3d/terrain";
import {
  TILE_TOP,
  boardGeometry,
} from "../../../../../lib/games/catan/3d/toWorld";
import { QualityContext, type SceneQuality } from "../quality/QualityContext";
import { QualityApplier, SceneClock, TERRAIN_SCENES } from "../Catan3DView";
import SkyLights from "../scene/SkyLights";
import Ocean from "../scene/Ocean";
import { IslandBase, Shoreline } from "../scene/IslandBase";
import NumberTokens from "../tiles/NumberToken";
import "../catan3d.css";

const TERRAINS: Terrain[] = [
  "FOREST",
  "PASTURE",
  "FIELDS",
  "MOUNTAINS",
  "HILLS",
  "DESERT",
];
const LABEL: Record<Terrain, string> = {
  FOREST: "Rừng",
  PASTURE: "Đồng cỏ",
  FIELDS: "Ruộng lúa",
  MOUNTAINS: "Núi",
  HILLS: "Đất đỏ",
  DESERT: "Sa mạc",
};
type Cam = "far" | "mid" | "close";
/** Khoảng cách và góc nâng (radian) của 3 góc chụp. */
const CAMS: Record<Cam, { dist: number; elev: number }> = {
  far: { dist: 4.4, elev: 1.0 },
  mid: { dist: 2.7, elev: 0.82 },
  close: { dist: 1.55, elev: Math.PI / 4 },
};
const GRID_GAP = 2.6;

/** Bàn giả: một ô ở tâm, hoặc 6 ô tách rời xếp 3 × 2 (mỗi ô là một đảo riêng). */
function fakeBoard(t: Terrain | "grid"): CatanView["board"] {
  const list: Terrain[] = t === "grid" ? TERRAINS : [t];
  const hexes: CatanHex[] = list.map((terrain, i) => ({
    id: `h${i}`,
    q: i,
    r: 0,
    x: t === "grid" ? ((i % 3) - 1) * GRID_GAP : 0,
    y: t === "grid" ? (Math.floor(i / 3) - 0.5) * GRID_GAP : 0,
    terrain,
    number: terrain === "DESERT" ? null : [8, 5, 9, 6, 10][i % 5],
  }));
  return {
    hexes,
    vertices: [],
    edges: [],
    ports: [],
    robberHex: "none",
  } as unknown as CatanView["board"];
}

function useParams() {
  const [params, setParams] = useState(
    () =>
      new URLSearchParams(
        typeof window === "undefined" ? "" : window.location.search,
      ),
  );
  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => next.set(k, v));
    window.history.replaceState(null, "", `?${next.toString()}`);
    setParams(next);
  };
  return [params, set] as const;
}

/** Đặt camera theo góc chụp; người xem vẫn xoay / zoom tự do bằng chuột. */
function CameraPreset({
  target,
  cam,
  grid,
}: {
  target: Vector3;
  cam: Cam;
  grid: boolean;
}) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as {
    target: Vector3;
    update: () => void;
  } | null;
  useEffect(() => {
    const { dist, elev } = grid ? { dist: 9.5, elev: 0.95 } : CAMS[cam];
    const azim = 0.5;
    camera.position.set(
      target.x + dist * Math.cos(elev) * Math.sin(azim),
      target.y + dist * Math.sin(elev),
      target.z + dist * Math.cos(elev) * Math.cos(azim),
    );
    camera.lookAt(target);
    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
  }, [camera, controls, target, cam, grid]);
  return null;
}

/** "Lưới dây": bật wireframe cho mọi vật liệu đang có trong cảnh (kiểm tra mật độ lưới địa hình). */
function Wireframe({ on }: { on: boolean }) {
  const scene = useThree((s) => s.scene);
  useFrame(() => {
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mats = (
        Array.isArray(o.material) ? o.material : [o.material]
      ) as (Material & {
        wireframe?: boolean;
      })[];
      for (const m of mats)
        if ("wireframe" in m && m.wireframe !== on) m.wireframe = on;
    });
  });
  return null;
}

/** Số đo cho script: draw call, tam giác (khung trước), FPS trung bình 2 giây gần nhất. */
function Stats() {
  const gl = useThree((s) => s.gl);
  const frames = useRef<number[]>([]);
  useFrame(() => {
    const now = performance.now();
    frames.current.push(now);
    while (frames.current.length && frames.current[0] < now - 2000)
      frames.current.shift();
    (window as unknown as { __ctStats?: unknown }).__ctStats = {
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      fps: frames.current.length / 2,
      geometries: gl.info.memory.geometries,
    };
  });
  return null;
}

export default function TileShowroom() {
  const [params, set] = useParams();
  const t = (params.get("t") ?? "FOREST") as Terrain | "grid";
  const cam = (params.get("cam") ?? "mid") as Cam;
  const level = (params.get("q") ?? "high") as Quality;
  const density = Number(params.get("density") ?? QUALITY_TIERS[level].density);
  const seedParam = Number(params.get("seed") ?? 1);
  const grid = t === "grid";
  /** "Chỉ địa hình": ẩn mọi vật thể (cảnh trang trí, thẻ số), chỉ còn lưới mặt ô. */
  const terrainOnly = params.get("terrain") === "1";
  const wire = params.get("wire") === "1";

  const board = useMemo(() => fakeBoard(t), [t]);
  const geo = useMemo(() => boardGeometry(board), [board]);
  const seed = seedParam * 7919 + 17;
  const field = useMemo(() => new TerrainField(seed, geo.hexes), [seed, geo]);
  const tier = useMemo(
    () => ({ ...QUALITY_TIERS[level], density }),
    [level, density],
  );
  const q = useMemo<SceneQuality>(
    () => ({ level, tier, ambient: true, reduced: false }),
    [level, tier],
  );
  const byTerrain = useMemo(() => {
    const m = new Map<Terrain, CatanHex[]>();
    for (const h of geo.hexes)
      m.set(h.terrain, [...(m.get(h.terrain) ?? []), h]);
    return m;
  }, [geo]);
  const target = useMemo(
    () => new Vector3(geo.center[0], TILE_TOP + 0.15, geo.center[1]),
    [geo],
  );

  return (
    <div
      style={{ position: "fixed", inset: 0, background: "#0b1520" }}
      data-testid="ct-showroom"
    >
      <Canvas
        shadows={tier.shadowMap > 0 ? "percentage" : false}
        dpr={[1, tier.dpr]}
        camera={{ fov: 38, near: 0.05, far: 500, position: [0, 4, 4] }}
        gl={{ antialias: true }}
      >
        <QualityContext.Provider value={q}>
          <SceneClock />
          <QualityApplier shadows={tier.shadowMap > 0} />
          <SkyLights geo={geo} />
          <Ocean geo={geo} />
          <IslandBase geo={geo} field={field} segments={tier.terrainSeg} />
          <Shoreline geo={geo} />
          {!terrainOnly &&
            TERRAIN_SCENES.map(([terrain, Tile]) => {
              const hexes = byTerrain.get(terrain);
              return hexes ? (
                <Tile key={terrain} hexes={hexes} seed={seed} field={field} />
              ) : null;
            })}
          {!terrainOnly && (
            <NumberTokens hexes={geo.hexes} robberHex="none" litNumber={null} />
          )}
          <Wireframe on={wire} />
          <OrbitControls makeDefault enableDamping={false} />
          <CameraPreset target={target} cam={cam} grid={grid} />
          <Stats />
        </QualityContext.Provider>
      </Canvas>
      <div
        style={{
          position: "absolute",
          top: 10,
          left: 10,
          display: "flex",
          flexWrap: "wrap",
          gap: 6,
          maxWidth: 760,
          padding: 8,
          borderRadius: 10,
          background: "#0c1823e6",
          color: "#e6edf2",
          font: "600 12px system-ui",
        }}
      >
        {[...TERRAINS, "grid" as const].map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => set({ t: k })}
            aria-pressed={t === k}
            style={{ fontWeight: t === k ? 800 : 500 }}
          >
            {k === "grid" ? "Lưới 6 ô" : LABEL[k]}
          </button>
        ))}
        <span style={{ width: 12 }} />
        {(Object.keys(CAMS) as Cam[]).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => set({ cam: c })}
            aria-pressed={cam === c}
            disabled={grid}
          >
            {c === "far" ? "Xa" : c === "mid" ? "Trung" : "Cận 45°"}
          </button>
        ))}
        <button
          type="button"
          onClick={() => set({ terrain: terrainOnly ? "0" : "1" })}
          aria-pressed={terrainOnly}
          data-testid="ct-terrain-only"
          style={{ fontWeight: terrainOnly ? 800 : 500 }}
        >
          Chỉ địa hình
        </button>
        <button
          type="button"
          onClick={() => set({ wire: wire ? "0" : "1" })}
          aria-pressed={wire}
          data-testid="ct-wire"
          style={{ fontWeight: wire ? 800 : 500 }}
        >
          Lưới dây
        </button>
        <label>
          {" "}
          Chất lượng{" "}
          <select
            value={level}
            onChange={(e) =>
              set({
                q: e.target.value,
                density: String(
                  QUALITY_TIERS[e.target.value as Quality].density,
                ),
              })
            }
          >
            <option value="low">Thấp</option>
            <option value="medium">Trung bình</option>
            <option value="high">Cao</option>
          </select>
        </label>
        <label>
          {" "}
          Mật độ {density.toFixed(2)}{" "}
          <input
            type="range"
            min={0.2}
            max={1.5}
            step={0.05}
            value={density}
            onChange={(e) => set({ density: e.target.value })}
          />
        </label>
        <label>
          {" "}
          Seed {seedParam}{" "}
          <input
            type="range"
            min={1}
            max={50}
            step={1}
            value={seedParam}
            onChange={(e) => set({ seed: e.target.value })}
          />
        </label>
      </div>
    </div>
  );
}
