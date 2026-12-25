"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferAttribute,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  type InstancedMesh,
  Matrix4,
} from "three";
import { between, tileRng } from "../../../../../lib/games/catan/3d/rng";
import {
  mesaEdge,
  pitRamp,
  polylineDistance,
} from "../../../../../lib/games/catan/3d/terrain";
import { WIND_DIR, windStrength } from "../../../../../lib/games/catan/3d/wind";
import {
  Bag,
  CLOCK,
  Instances,
  type Placement,
  type TileProps,
  insideHex,
  mergeColored,
  placementMatrix,
  std,
  useDisposable,
} from "../common";
import { useQuality } from "../quality/QualityContext";

const PUFFS = 5;
const SMOKE_S = 2.6;
const CHIMNEY_TOP = 0.2;
/** Chu kỳ xe goòng (giây): trong hầm → chạy ra → đổ quặng → chạy vào. */
const CART_S = 12;
/** Màu đất mặt bằng (khớp IslandBase) để váy đất quanh chân vật thể chuyển dần sang. */
const GROUND_RED = "#C8643A";

type Track = {
  pts: [number, number, number][];
  lens: number[];
  total: number;
  phase: number;
};
type Chimney = { x: number; y: number; z: number; phase: number };

const ease = (k: number) => k * k * (3 - 2 * k);

/** Điểm và hướng trên đường ray ở vị trí s ∈ [0, 1] theo chiều dài (xe nghiêng theo dốc). */
function along(track: Track, s: number) {
  let d = s * track.total;
  for (let i = 0; i < track.lens.length; i++) {
    if (d <= track.lens[i] || i === track.lens.length - 1) {
      const k = track.lens[i] ? Math.min(1, d / track.lens[i]) : 0;
      const a = track.pts[i];
      const b = track.pts[i + 1];
      return {
        p: [
          a[0] + (b[0] - a[0]) * k,
          a[1] + (b[1] - a[1]) * k,
          a[2] + (b[2] - a[2]) * k,
        ] as [number, number, number],
        ry: -Math.atan2(b[2] - a[2], b[0] - a[0]),
        rz: Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2])),
      };
    }
    d -= track.lens[i];
  }
  return { p: track.pts[0], ry: 0, rz: 0 };
}

/** Váy đất: vành nón cụt mỏng quanh chân vật thể, màu chuyển từ màu vật thể sang màu đất. */
function skirt(rTop: number, rBottom: number, top: string) {
  const g = new CylinderGeometry(rTop, rBottom, 0.018, 16, 1, true);
  g.translate(0, 0.009, 0);
  const pos = g.getAttribute("position");
  const a = new Color(top);
  const b = new Color(GROUND_RED);
  const c = new Color();
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    c.copy(b).lerp(a, pos.getY(i) / 0.018);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  return g;
}

/**
 * Đất đỏ: hình khối (mesa vách đứng, bậc thang, hố khai thác lõm có đường dốc xoắn, khe xói, hốc cửa
 * hầm) nằm hết trong hàm độ cao của mặt ô (terrain.ts). Ở đây chỉ có vật thể trang trí bám theo địa
 * hình: khung cửa hầm lọt trong hốc vách mesa có đèn lồng, đường ray từ cửa hầm men theo dốc xuống đáy
 * hố (tà vẹt nghiêng theo mặt đất, xe goòng nghiêng theo ray), lò gạch và chồng gạch trên mặt bằng có
 * váy đất quanh chân, đá vụn nhỏ dưới chân vách, vũng nước dưới đáy hố.
 */
export default function HillsTile({ hexes, seed, field }: TileProps) {
  const { tier, ambient } = useQuality();
  const kit = useDisposable(() => {
    const bricks = [];
    for (let layer = 0; layer < 3; layer++)
      for (let i = 0; i < 2; i++)
        bricks.push({
          geometry: new BoxGeometry(0.06, 0.022, 0.028).translate(
            0,
            0.011 + layer * 0.023,
            (i - 0.5) * 0.031,
          ),
          color: layer % 2 ? "#b5532f" : "#c4673f",
        });
    const wheels = [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) => ({
        geometry: new CylinderGeometry(0.009, 0.009, 0.006, 8)
          .rotateX(Math.PI / 2)
          .translate(sx * 0.017, 0.009, sz * 0.018),
        color: "#2f2a28",
      })),
    );
    return new Bag({
      mine: mergeColored([
        // Lòng hầm tối lọt trong hốc + khung gỗ chống ở miệng hốc.
        {
          geometry: new BoxGeometry(0.07, 0.08, 0.06).translate(0, 0.04, -0.01),
          color: "#0d0907",
        },
        {
          geometry: new BoxGeometry(0.012, 0.09, 0.012).translate(
            -0.04,
            0.045,
            0.024,
          ),
          color: "#7a5230",
        },
        {
          geometry: new BoxGeometry(0.012, 0.09, 0.012).translate(
            0.04,
            0.045,
            0.024,
          ),
          color: "#7a5230",
        },
        {
          geometry: new BoxGeometry(0.104, 0.014, 0.016).translate(
            0,
            0.094,
            0.024,
          ),
          color: "#8a5e36",
        },
        {
          geometry: new BoxGeometry(0.004, 0.02, 0.004).translate(
            0.03,
            0.078,
            0.036,
          ),
          color: "#3b3330",
        },
      ]),
      lantern: mergeColored([
        {
          geometry: new BoxGeometry(0.014, 0.018, 0.014).translate(
            0,
            -0.012,
            0,
          ),
          color: "#ffffff",
        },
      ]),
      sleeper: mergeColored([
        {
          geometry: new BoxGeometry(0.012, 0.006, 0.05).translate(0, 0.003, 0),
          color: "#6b4a2b",
        },
      ]),
      rail: mergeColored([
        {
          geometry: new BoxGeometry(1, 0.006, 0.005).translate(
            0.5,
            0.008,
            0.015,
          ),
          color: "#8d949c",
        },
        {
          geometry: new BoxGeometry(1, 0.006, 0.005).translate(
            0.5,
            0.008,
            -0.015,
          ),
          color: "#8d949c",
        },
      ]),
      cart: mergeColored([
        {
          geometry: new CylinderGeometry(0.03, 0.022, 0.03, 4, 1)
            .rotateY(Math.PI / 4)
            .scale(1.2, 1, 1)
            .translate(0, 0.03, 0),
          color: "#5b5f66",
        },
        {
          geometry: new IcosahedronGeometry(0.016, 1).translate(
            -0.008,
            0.048,
            0.004,
          ),
          color: "#b4532e",
        },
        {
          geometry: new IcosahedronGeometry(0.014, 1).translate(
            0.012,
            0.046,
            -0.006,
          ),
          color: "#c9683d",
        },
        ...wheels,
      ]),
      kiln: mergeColored([
        {
          geometry: new BoxGeometry(0.13, 0.1, 0.11).translate(0, 0.05, 0),
          color: "#9c4a2c",
        },
        {
          geometry: new BoxGeometry(0.05, 0.045, 0.004).translate(
            0,
            0.04,
            0.056,
          ),
          color: "#2b1b15",
        },
        {
          geometry: new CylinderGeometry(0.02, 0.026, 0.13, 8).translate(
            0.035,
            CHIMNEY_TOP - 0.065,
            -0.02,
          ),
          color: "#6e3420",
        },
      ]),
      kilnSkirt: skirt(0.08, 0.125, "#9c4a2c"),
      bricks: mergeColored(bricks),
      brickSkirt: skirt(0.042, 0.07, "#b5532f"),
      rubble: mergeColored([
        {
          geometry: new DodecahedronGeometry(0.025, 0).translate(0, 0.01, 0),
          color: "#a5512c",
        },
      ]),
      puddle: new CircleGeometry(1, 18).rotateX(-Math.PI / 2),
      puff: new IcosahedronGeometry(0.03, 1),
      mat: std("#ffffff", { vertexColors: true }),
      rough: std("#ffffff", {
        vertexColors: true,
        flatShading: true,
        roughness: 0.95,
      }),
      water: std("#38525c", { roughness: 0.06, metalness: 0.35 }),
      glow: std("#ffffff", {
        vertexColors: true,
        color: "#ffd27a",
        emissive: "#ffb347",
        emissiveIntensity: 1.6,
      }),
      smoke: std("#ece8e2", {
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    });
  }, []);

  const scene = useMemo(() => {
    const mines: Placement[] = [];
    const lanterns: Placement[] = [];
    const sleepers: Placement[] = [];
    const rails: Placement[] = [];
    const tracks: Track[] = [];
    const kilns: Placement[] = [];
    const bricks: Placement[] = [];
    const rubble: Placement[] = [];
    const puddles: Placement[] = [];
    const chimneys: Chimney[] = [];
    for (const hex of hexes) {
      const f = field.feature(hex);
      const H = f.hills;
      if (!H) continue;
      const rng = tileRng(seed, `hills:${hex.id}`);
      const height = (dx: number, dz: number) => field.height(hex, dx, dz);
      const at = (
        dx: number,
        dz: number,
        lift = 0,
      ): [number, number, number] => [
        hex.x + dx,
        field.y(hex, hex.x + dx, hex.y + dz) + lift,
        hex.y + dz,
      ];
      /** Độ dốc kiểu prompt: 1 − normal.y. */
      const slope = (dx: number, dz: number) => {
        const e = 0.02;
        const gx = (height(dx + e, dz) - height(dx - e, dz)) / (2 * e);
        const gz = (height(dx, dz + e) - height(dx, dz - e)) / (2 * e);
        return 1 - 1 / Math.hypot(1, gx, gz);
      };

      // Cửa hầm lọt trong hốc khoét ở chân vách mesa, quay ra +z (camera mặc định).
      const { niche, pit } = H;
      const floorY = field.y(hex, hex.x + niche.x, hex.y + niche.z - 0.04);
      const entrance: [number, number, number] = [
        hex.x + niche.x,
        floorY - 0.004,
        hex.y + niche.z - 0.012,
      ];
      mines.push({ p: entrance, ry: 0 });
      lanterns.push({
        p: [entrance[0] + 0.03, entrance[1] + 0.085, entrance[2] + 0.04],
        ry: 0,
      });

      // Đường ray: từ cửa hầm ra trước một đoạn, cong về mép hố, rồi men theo đường dốc xoắn xuống đáy.
      const sx = niche.x;
      const sz = niche.z + 0.02;
      const cx = niche.x;
      const cz = niche.z + 0.17;
      const [ex, ez] = [
        pit.x + Math.cos(pit.a0) * pit.r * 1.08,
        pit.z + Math.sin(pit.a0) * pit.r * 1.08,
      ];
      const flat: [number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const q = i / 8;
        flat.push([
          (1 - q) ** 2 * sx + 2 * (1 - q) * q * cx + q * q * ex,
          (1 - q) ** 2 * sz + 2 * (1 - q) * q * cz + q * q * ez,
        ]);
      }
      for (let i = 0; i <= 12; i++)
        flat.push(pitRamp(pit, (i / 12) * Math.PI * 1.3));
      const pts = flat.map(([x, z]) => at(x, z, 0.003));
      const lens = pts
        .slice(1)
        .map((p, i) =>
          Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]),
        );
      tracks.push({
        pts,
        lens,
        total: lens.reduce((a, b) => a + b, 0),
        phase: rng() * CART_S,
      });
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const ry = -Math.atan2(b[2] - a[2], b[0] - a[0]);
        const rz = Math.atan2(
          b[1] - a[1],
          Math.hypot(b[0] - a[0], b[2] - a[2]),
        );
        rails.push({ p: a, ry, rz, s: [lens[i], 1, 1] });
        const n = Math.max(1, Math.round(lens[i] / 0.03));
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          const x = a[0] + (b[0] - a[0]) * t;
          const z = a[2] + (b[2] - a[2]) * t;
          // Tà vẹt lấy độ cao và độ nghiêng từ mặt đất ngay dưới nó.
          sleepers.push({ p: [x, field.y(hex, x, z) - 0.002, z], ry, rz });
        }
      }

      // Đá vụn nhỏ (≤ 0.08) dưới chân vách mesa, chìm một phần xuống đất.
      const trackNear = (x: number, z: number, d: number) =>
        polylineDistance(flat, x, z) < d;
      H.mesas.forEach((m) => {
        const n = tier.density >= 0.6 ? 6 : 3;
        for (let k = 0; k < n; k++) {
          const a = rng() * Math.PI * 2;
          let r = 0.05;
          while (
            r < 0.5 &&
            mesaEdge(m, m.x + Math.cos(a) * r, m.z + Math.sin(a) * r) < 1.05
          )
            r += 0.005;
          const x = m.x + Math.cos(a) * (r + between(rng, 0, 0.03));
          const z = m.z + Math.sin(a) * (r + between(rng, 0, 0.03));
          if (!insideHex(x, z, 0.74) || trackNear(x, z, 0.05)) continue;
          if (Math.hypot(x - niche.x, z - niche.z) < 0.08) continue;
          const s = between(rng, 0.6, 1.5);
          rubble.push({
            p: at(x, z, -0.012 * s),
            ry: rng() * 6.28,
            rx: rng(),
            s,
          });
        }
      });
      // Đáy hố: vài cục quặng và vũng nước nhỏ.
      for (let k = 0; k < 3; k++) {
        const a = rng() * Math.PI * 2;
        const r = between(rng, 0, pit.r * 0.15);
        rubble.push({
          p: at(pit.x + Math.cos(a) * r, pit.z + Math.sin(a) * r, -0.01),
          ry: rng() * 6.28,
          s: between(rng, 0.7, 1.2),
        });
      }
      for (let k = 0; k < 2; k++) {
        const a = rng() * Math.PI * 2;
        const r = between(rng, 0.01, pit.r * 0.12);
        const x = pit.x + Math.cos(a) * r;
        const z = pit.z + Math.sin(a) * r;
        const s = between(rng, 0.018, 0.028);
        puddles.push({ p: at(x, z, 0.003), s: [s * 1.3, 1, s] });
      }

      // Lò gạch và chồng gạch: chỉ trên mặt bằng (slope < 0.15), tránh hố, mesa, ray và nhau.
      const spots: [number, number][] = [];
      const want = 1 + (tier.density >= 0.6 ? 3 : 1);
      for (let k = 0; k < 400 && spots.length < want; k++) {
        const x = between(rng, -0.72, 0.72);
        const z = between(rng, -0.72, 0.72);
        if (!insideHex(x, z, 0.68) || Math.hypot(x, z) < 0.32) continue;
        if (Math.hypot(x - pit.x, z - pit.z) < pit.r * 1.35) continue;
        if (H.mesas.some((m) => mesaEdge(m, x, z) < 1.7)) continue;
        if (trackNear(x, z, 0.1)) continue;
        if (spots.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.15))
          continue;
        const h = height(x, z);
        if (h > 0.1 || h < -0.01 || slope(x, z) > 0.15) continue;
        spots.push([x, z]);
      }
      spots.forEach(([dx, dz], i) => {
        const p = at(dx, dz, -0.012);
        const ry = rng() * Math.PI * 2;
        if (i === 0) {
          kilns.push({ p, ry });
          const ox = 0.035 * Math.cos(ry) + -0.02 * Math.sin(ry);
          const oz = -0.035 * Math.sin(ry) + -0.02 * Math.cos(ry);
          chimneys.push({
            x: p[0] + ox,
            y: p[1],
            z: p[2] + oz,
            phase: rng() * SMOKE_S,
          });
        } else bricks.push({ p, ry, s: between(rng, 0.9, 1.15) });
      });
    }
    return {
      mines,
      lanterns,
      sleepers,
      rails,
      tracks,
      kilns,
      bricks,
      rubble,
      puddles,
      chimneys,
    };
  }, [hexes, seed, field, tier.density]);

  const cartPose = (track: Track, t: number): Placement => {
    const k = ((t + track.phase) % CART_S) / CART_S;
    // 0–0.08 trong hầm, ra tới 0.42, đứng đổ quặng tới 0.58, chạy vào tới 0.92, trong hầm tiếp.
    const s =
      k < 0.08
        ? 0
        : k < 0.42
          ? ease((k - 0.08) / 0.34)
          : k < 0.58
            ? 1
            : k < 0.92
              ? 1 - ease((k - 0.58) / 0.34)
              : 0;
    const pose = along(track, s);
    return { p: pose.p, ry: pose.ry, rz: pose.rz, s: s < 0.02 ? 0 : 1 };
  };
  const cartItems = useMemo(
    () => scene.tracks.map((tr) => cartPose(tr, 0)),

    [scene],
  );
  const cartRef = useRef<InstancedMesh>(null);
  const smoke = useRef<InstancedMesh>(null);
  const matrix = useMemo(() => new Matrix4(), []);
  const puffItems = useMemo(
    () =>
      scene.chimneys.flatMap((c) =>
        Array.from({ length: PUFFS }, (_, i): Placement => ({
          p: [c.x, c.y + CHIMNEY_TOP + i * 0.06, c.z],
          s: 0.6 + i * 0.2,
        })),
      ),
    [scene.chimneys],
  );

  const { glow } = kit.items;
  useFrame(() => {
    if (!ambient) return;
    const t = CLOCK.value;
    glow.emissiveIntensity =
      1.3 + Math.sin(t * 13) * 0.15 + Math.sin(t * 7.3) * 0.2;
    scene.tracks.forEach((tr, i) =>
      cartRef.current?.setMatrixAt(i, placementMatrix(cartPose(tr, t), matrix)),
    );
    if (cartRef.current) cartRef.current.instanceMatrix.needsUpdate = true;
    const mesh = smoke.current;
    if (!mesh) return;
    scene.chimneys.forEach((c, ci) => {
      const w = windStrength(c.x, c.z, t);
      for (let i = 0; i < PUFFS; i++) {
        const k = ((t + c.phase + (i * SMOKE_S) / PUFFS) % SMOKE_S) / SMOKE_S;
        const s = k < 0.85 ? 0.5 + k * 1.4 : ((1 - k) / 0.15) * 1.7;
        // Khói bốc lên rồi ngả theo gió.
        const drift = k * k * (0.06 + 0.16 * w);
        mesh.setMatrixAt(
          ci * PUFFS + i,
          placementMatrix(
            {
              p: [
                c.x + WIND_DIR[0] * drift + Math.sin(t * 2 + i) * 0.01,
                c.y + CHIMNEY_TOP + k * 0.36,
                c.z + WIND_DIR[1] * drift,
              ],
              s,
            },
            matrix,
          ),
        );
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  const k = kit.items;
  return (
    <>
      <Instances geometry={k.mine} material={k.mat} items={scene.mines} />
      <Instances
        geometry={k.lantern}
        material={glow}
        items={scene.lanterns}
        castShadow={false}
      />
      <Instances
        geometry={k.sleeper}
        material={k.mat}
        items={scene.sleepers}
        castShadow={false}
      />
      <Instances
        geometry={k.rail}
        material={k.mat}
        items={scene.rails}
        castShadow={false}
      />
      <Instances
        geometry={k.cart}
        material={k.mat}
        items={cartItems}
        meshRef={cartRef}
      />
      <Instances geometry={k.kiln} material={k.mat} items={scene.kilns} />
      <Instances
        geometry={k.kilnSkirt}
        material={k.mat}
        items={scene.kilns}
        castShadow={false}
        receiveShadow
      />
      <Instances geometry={k.bricks} material={k.mat} items={scene.bricks} />
      <Instances
        geometry={k.brickSkirt}
        material={k.mat}
        items={scene.bricks}
        castShadow={false}
        receiveShadow
      />
      <Instances geometry={k.rubble} material={k.rough} items={scene.rubble} />
      <Instances
        geometry={k.puddle}
        material={k.water}
        items={scene.puddles}
        castShadow={false}
        receiveShadow
      />
      <Instances
        geometry={k.puff}
        material={k.smoke}
        items={puffItems}
        castShadow={false}
        meshRef={smoke}
      />
    </>
  );
}
