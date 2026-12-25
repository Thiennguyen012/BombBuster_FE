"use client";

import React, { useMemo } from "react";
import { ConeGeometry, CylinderGeometry, IcosahedronGeometry } from "three";
import { riverDistance } from "../../../../../lib/games/catan/3d/terrain";
import { between, tileRng } from "../../../../../lib/games/catan/3d/rng";
import {
  Bag,
  Instances,
  type Placement,
  type TileProps,
  dense,
  mergeColored,
  scatter,
  std,
  useDisposable,
  withSway,
} from "../common";
import { useQuality } from "../quality/QualityContext";
import { withFade } from "../readability";
import River from "./River";

/** Số cây mỗi ô rừng ở mức Cao (mức thấp hơn nhân theo tier.density). */
export const FOREST_TREES: [number, number] = [35, 60];
/** Nhân màu từng cây (cùng vertex color), để rừng không một màu xanh. */
const TINTS = [
  "#ffffff",
  "#e3ecd9",
  "#f4ffd2",
  "#d2dccb",
  "#fff0cf",
  "#c9d8c4",
];

/**
 * Rừng: 35–60 cây thuộc 3 loại (thông tầng, cây lá rộng, bạch dương) cao thấp khác nhau, gốc cây,
 * khúc gỗ; một con sông chảy qua nối các ô rừng liền nhau và đổ ra biển. Tán cây nghiêng theo gió chung.
 */
export default function ForestTile({ hexes, seed, field }: TileProps) {
  const { tier } = useQuality();
  const kit = useDisposable(
    () =>
      new Bag({
        pine: mergeColored([
          {
            geometry: new CylinderGeometry(0.014, 0.02, 0.07, 8).translate(
              0,
              0.035,
              0,
            ),
            color: "#5e4128",
          },
          {
            geometry: new ConeGeometry(0.085, 0.16, 10).translate(0, 0.13, 0),
            color: "#25603a",
          },
          {
            geometry: new ConeGeometry(0.066, 0.13, 10).translate(0, 0.21, 0),
            color: "#2f7343",
          },
          {
            geometry: new ConeGeometry(0.045, 0.1, 10).translate(0, 0.28, 0),
            color: "#3a874d",
          },
        ]),
        broad: mergeColored([
          {
            geometry: new CylinderGeometry(0.016, 0.022, 0.1, 8).translate(
              0,
              0.05,
              0,
            ),
            color: "#6d4b2c",
          },
          {
            geometry: new IcosahedronGeometry(0.085, 1)
              .scale(1, 0.85, 1)
              .translate(0, 0.16, 0),
            color: "#4a9440",
          },
          {
            geometry: new IcosahedronGeometry(0.055, 1).translate(
              0.04,
              0.22,
              0.02,
            ),
            color: "#5aa84b",
          },
          {
            geometry: new IcosahedronGeometry(0.05, 1).translate(
              -0.045,
              0.19,
              -0.02,
            ),
            color: "#3f8638",
          },
        ]),
        // Cây thay lá mùa thu: cùng dáng cây lá rộng, tán cam / đỏ.
        ...Object.fromEntries(
          [
            ["autumnA", ["#d9792b", "#eb9a3c", "#c4622a"]],
            ["autumnB", ["#b9402b", "#d4583a", "#a33526"]],
          ].map(([key, [a, b, c]]) => [
            key,
            mergeColored([
              {
                geometry: new CylinderGeometry(0.016, 0.022, 0.1, 8).translate(
                  0,
                  0.05,
                  0,
                ),
                color: "#6d4b2c",
              },
              {
                geometry: new IcosahedronGeometry(0.085, 1)
                  .scale(1, 0.85, 1)
                  .translate(0, 0.16, 0),
                color: a,
              },
              {
                geometry: new IcosahedronGeometry(0.055, 1).translate(
                  0.04,
                  0.22,
                  0.02,
                ),
                color: b,
              },
              {
                geometry: new IcosahedronGeometry(0.05, 1).translate(
                  -0.045,
                  0.19,
                  -0.02,
                ),
                color: c,
              },
            ]),
          ]),
        ),
        birch: mergeColored([
          {
            geometry: new CylinderGeometry(0.01, 0.014, 0.16, 8).translate(
              0,
              0.08,
              0,
            ),
            color: "#ece6da",
          },
          {
            geometry: new IcosahedronGeometry(0.06, 1)
              .scale(0.8, 1.35, 0.8)
              .translate(0, 0.2, 0),
            color: "#9ccb54",
          },
        ]),
        log: mergeColored([
          {
            geometry: new CylinderGeometry(0.018, 0.018, 0.13, 8)
              .rotateZ(Math.PI / 2)
              .translate(0, 0.018, 0),
            color: "#8a5a33",
          },
        ]),
        stump: mergeColored([
          {
            geometry: new CylinderGeometry(0.024, 0.03, 0.04, 7).translate(
              0,
              0.02,
              0,
            ),
            color: "#7a5230",
          },
        ]),
        sway: withFade(withSway(std("#ffffff", { vertexColors: true }), 0.09)),
        still: std("#ffffff", { vertexColors: true }),
      }),
    [],
  );

  const items = useMemo(() => {
    const pines: Placement[] = [];
    const broads: Placement[] = [];
    const birches: Placement[] = [];
    const autumn: Placement[][] = [[], []];
    const tints: Record<"pines" | "broads", string[]> = {
      pines: [],
      broads: [],
    };
    const logs: Placement[] = [];
    const stumps: Placement[] = [];
    for (const hex of hexes) {
      const rng = tileRng(seed, `forest:${hex.id}`);
      const f = field.feature(hex);
      const count = dense(
        Math.round(between(rng, FOREST_TREES[0], FOREST_TREES[1] + 0.99)),
        tier.density,
        12,
      );
      const spots = scatter(rng, count + 4, {
        gap: 0.085,
        minR: 0.28,
        maxR: 0.8,
        reject: (x, z) => riverDistance(f, x, z) < 0.085,
      });
      spots.forEach(([dx, dz], i) => {
        const x = hex.x + dx;
        const z = hex.y + dz;
        const p: [number, number, number] = [x, field.y(hex, x, z) - 0.005, z];
        if (i >= count) {
          (i % 2 ? stumps : logs).push({
            p,
            ry: rng() * Math.PI * 2,
            s: between(rng, 0.8, 1.2),
          });
          return;
        }
        // Cây cao thấp rõ rệt (0.6–1.4), cây xa tâm cao hơn một chút tạo tán rừng dày ở rìa.
        const s = between(rng, 0.6, 1.25) * (0.85 + Math.hypot(dx, dz) * 0.3);
        const placement: Placement = {
          p,
          ry: rng() * Math.PI * 2,
          s: [s, s * between(rng, 0.85, 1.35), s],
        };
        // 1–2 cây thu mỗi ô (cây thứ 2 và, ở mức chi tiết cao, cây thứ 7).
        if (i === 2 || (i === 7 && tier.density >= 0.6)) {
          autumn[i === 2 ? 0 : 1].push(placement);
          return;
        }
        const kind = rng();
        const key = kind < 0.5 ? "pines" : kind < 0.82 ? "broads" : null;
        if (!key) {
          birches.push(placement);
          return;
        }
        (key === "pines" ? pines : broads).push(placement);
        // Sắc xanh mỗi cây hơi khác (đậm, nhạt, ngả vàng).
        tints[key].push(TINTS[Math.floor(rng() * TINTS.length)]);
      });
    }
    return { pines, broads, birches, autumn, tints, logs, stumps };
  }, [hexes, seed, field, tier.density]);

  const { pine, broad, birch, autumnA, autumnB, log, stump, sway, still } =
    kit.items;
  return (
    <>
      <Instances
        geometry={pine}
        material={sway}
        items={items.pines}
        colors={items.tints.pines}
      />
      <Instances
        geometry={broad}
        material={sway}
        items={items.broads}
        colors={items.tints.broads}
      />
      <Instances geometry={autumnA} material={sway} items={items.autumn[0]} />
      <Instances geometry={autumnB} material={sway} items={items.autumn[1]} />
      <Instances geometry={birch} material={sway} items={items.birches} />
      <Instances geometry={log} material={still} items={items.logs} />
      <Instances geometry={stump} material={still} items={items.stumps} />
      <River field={field} />
    </>
  );
}
