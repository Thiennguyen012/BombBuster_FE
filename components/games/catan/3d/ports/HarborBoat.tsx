"use client";

import React, { useMemo, useRef, useState } from "react";
import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { Html, useCursor } from "@react-three/drei";
import {
  BackSide,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  type Group,
  type Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  SRGBColorSpace,
} from "three";
import type {
  CatanPort,
  CatanView,
  Resource,
} from "../../../../../lib/games/catan/types";
import type {
  BoardGeometry,
  PortPlacement,
} from "../../../../../lib/games/catan/3d/toWorld";
import { waveSample } from "../../../../../lib/games/catan/3d/gerstner";
import { tileRng } from "../../../../../lib/games/catan/3d/rng";
import {
  RESOURCE_COLOR,
  RESOURCE_NAME,
} from "../../../../../lib/games/catan/text";
import { CLOCK, useDisposable } from "../common";
import { useQuality } from "../quality/QualityContext";
import {
  BOWSPRIT,
  MAST,
  SAIL,
  boatHull,
  cabinRoof,
  deckY,
  jibSail,
  pennant,
  squareSail,
} from "./boatGeometry";

/** Tên ngắn của cảng trên tooltip: "Cảng Len 2:1" / "Cảng 3:1". */
export const portShortName = (type: CatanPort["type"]) =>
  type === "GENERIC_3_1"
    ? "Cảng 3:1"
    : `Cảng ${RESOURCE_NAME[type.replace("_2_1", "") as Resource]} 2:1`;

const portResource = (type: CatanPort["type"]): Resource | null =>
  type === "GENERIC_3_1" ? null : (type.replace("_2_1", "") as Resource);

/** Vẽ icon tài nguyên (hình đơn giản, tự vẽ) lên canvas, tâm (cx, cy), cỡ s. */
function drawIcon(
  ctx: CanvasRenderingContext2D,
  r: Resource | null,
  cx: number,
  cy: number,
  s: number,
  ink: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineWidth = s * 0.07;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const rect = (x: number, y: number, w: number, h: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, s * 0.04);
    ctx.fill();
  };
  switch (r) {
    case "BRICK":
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < 2; i++)
          rect(
            -s * 0.45 + i * s * 0.47 + (row % 2) * s * 0.12 - s * 0.06,
            -s * 0.36 + row * s * 0.26,
            s * 0.42,
            s * 0.2,
          );
      break;
    case "WOOD":
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.5);
      ctx.lineTo(s * 0.36, s * 0.1);
      ctx.lineTo(-s * 0.36, s * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.25);
      ctx.lineTo(s * 0.3, s * 0.3);
      ctx.lineTo(-s * 0.3, s * 0.3);
      ctx.closePath();
      ctx.fill();
      rect(-s * 0.06, s * 0.28, s * 0.12, s * 0.2);
      break;
    case "WOOL":
      for (const [x, y, rr] of [
        [-0.2, 0, 0.2],
        [0.05, -0.08, 0.22],
        [0.25, 0.04, 0.18],
        [-0.02, 0.12, 0.2],
      ]) {
        ctx.beginPath();
        ctx.arc(x * s, y * s, rr * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(s * 0.42, -s * 0.12, s * 0.11, 0, Math.PI * 2);
      ctx.fill();
      rect(-s * 0.2, s * 0.25, s * 0.07, s * 0.2);
      rect(s * 0.15, s * 0.25, s * 0.07, s * 0.2);
      break;
    case "WHEAT":
      ctx.beginPath();
      ctx.moveTo(0, s * 0.5);
      ctx.lineTo(0, -s * 0.15);
      ctx.moveTo(0, s * 0.5);
      ctx.lineTo(-s * 0.2, -s * 0.05);
      ctx.moveTo(0, s * 0.5);
      ctx.lineTo(s * 0.2, -s * 0.05);
      ctx.stroke();
      for (const [x, y] of [
        [0, -0.3],
        [-0.22, -0.2],
        [0.22, -0.2],
      ]) {
        ctx.beginPath();
        ctx.ellipse(x * s, y * s, s * 0.08, s * 0.2, x * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "ORE":
      ctx.beginPath();
      ctx.moveTo(-s * 0.42, s * 0.3);
      ctx.lineTo(-s * 0.25, -s * 0.15);
      ctx.lineTo(0, -s * 0.42);
      ctx.lineTo(s * 0.3, -s * 0.2);
      ctx.lineTo(s * 0.45, s * 0.3);
      ctx.closePath();
      ctx.fill();
      break;
    default:
      ctx.font = `800 ${s * 0.9}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", 0, s * 0.04);
  }
  ctx.restore();
}

/** Cánh buồm: màu tài nguyên (cảng 3:1 thì trắng), icon + tỉ lệ đổi. */
function sailTexture(type: CatanPort["type"]) {
  const r = portResource(type);
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 224;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = r ? RESOURCE_COLOR[r] : "#f7f3ea";
    ctx.fillRect(0, 0, 192, 224);
    // Đường may các khổ vải dọc buồm, viền dây mép buồm.
    ctx.strokeStyle = "#00000016";
    ctx.lineWidth = 2;
    for (let x = 32; x < 192; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 224);
      ctx.stroke();
    }
    ctx.strokeStyle = "#00000033";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 184, 216);
    const ink = r === "WHEAT" || r === "WOOL" || !r ? "#3a2a18" : "#fffaf0";
    // Nền tròn sáng sau icon cho dễ đọc.
    ctx.fillStyle = r ? "#ffffff38" : "#00000010";
    ctx.beginPath();
    ctx.arc(96, 86, 60, 0, Math.PI * 2);
    ctx.fill();
    drawIcon(
      ctx,
      r,
      96,
      86,
      92,
      r ? (r === "WOOL" ? "#ffffff" : ink) : "#3a2a18",
    );
    ctx.fillStyle = ink;
    ctx.font = "800 50px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(r ? "2:1" : "3:1", 96, 184);
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

type BoatKit = {
  hull: BufferGeometry;
  /** Vỏ ngoài thân (vẽ viền màu người chơi). */
  shell: BufferGeometry;
  mast: CylinderGeometry;
  nest: CylinderGeometry;
  spar: CylinderGeometry;
  sail: BufferGeometry;
  jib: BufferGeometry;
  flag: BufferGeometry;
  cabin: BoxGeometry;
  roof: BufferGeometry;
  crate: BoxGeometry;
  barrel: CylinderGeometry;
  plank: BoxGeometry;
  post: CylinderGeometry;
  hit: BoxGeometry;
  ring: RingGeometry;
  wood: MeshStandardMaterial;
  hullMat: MeshStandardMaterial;
  plankMat: MeshStandardMaterial;
  cabinMat: MeshStandardMaterial;
  roofMat: MeshStandardMaterial;
  jibMat: MeshStandardMaterial;
  hitMat: MeshBasicMaterial;
  /** Vòng sáng vàng dưới thuyền đang mở hộp đổi. */
  focusRing: RingGeometry;
  focusMat: MeshBasicMaterial;
  dispose: () => void;
};

const BOWSPRIT_LEN = Math.hypot(
  BOWSPRIT.to[0] - BOWSPRIT.from[0],
  BOWSPRIT.to[1] - BOWSPRIT.from[1],
);
const BOWSPRIT_TILT = Math.atan2(
  BOWSPRIT.to[1] - BOWSPRIT.from[1],
  BOWSPRIT.to[0] - BOWSPRIT.from[0],
);
const CABIN_X = -0.23;
const FLAT = { y: 0, dx: 0, dz: 0 };

function makeKit(): BoatKit {
  const { hull, shell } = boatHull();
  // Thanh tròn dài 1 theo trục x (xà buồm, sào mũi), co giãn khi dùng.
  const spar = new CylinderGeometry(1, 1, 1, 5);
  spar.rotateZ(Math.PI / 2);
  const kit = {
    hull,
    shell,
    mast: new CylinderGeometry(0.009, 0.012, MAST.top - MAST.base, 6),
    nest: new CylinderGeometry(0.03, 0.024, 0.032, 8),
    spar,
    sail: squareSail(),
    jib: jibSail(),
    flag: pennant(),
    cabin: new BoxGeometry(0.11, 0.05, 0.11),
    roof: cabinRoof(),
    crate: new BoxGeometry(0.042, 0.042, 0.042),
    barrel: new CylinderGeometry(0.018, 0.018, 0.04, 8),
    plank: new BoxGeometry(1, 0.025, 0.09),
    post: new CylinderGeometry(0.016, 0.016, 0.42, 5),
    hit: new BoxGeometry(0.75, 0.85, 0.45),
    ring: new RingGeometry(0.36, 0.42, 32).rotateX(-Math.PI / 2),
    wood: new MeshStandardMaterial({
      color: "#8a5a33",
      flatShading: true,
      roughness: 0.8,
    }),
    hullMat: new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.75,
    }),
    plankMat: new MeshStandardMaterial({
      color: "#b08257",
      flatShading: true,
      roughness: 0.9,
    }),
    cabinMat: new MeshStandardMaterial({
      color: "#eadfc4",
      flatShading: true,
      roughness: 0.85,
    }),
    roofMat: new MeshStandardMaterial({
      color: "#8f3a2b",
      flatShading: true,
      roughness: 0.8,
    }),
    // Vải buồm hơi tự sáng như ánh nắng xuyên qua, mặt khuất nắng không bị xám.
    jibMat: new MeshStandardMaterial({
      color: "#f3ead6",
      emissive: "#f3ead6",
      emissiveIntensity: 0.22,
      side: DoubleSide,
      roughness: 0.95,
    }),
    hitMat: new MeshBasicMaterial({ visible: false }),
    focusRing: new RingGeometry(0.46, 0.53, 40).rotateX(-Math.PI / 2),
    focusMat: new MeshBasicMaterial({
      color: "#F5B342",
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
      side: DoubleSide,
    }),
    dispose() {
      [
        this.hull,
        this.shell,
        this.mast,
        this.nest,
        this.spar,
        this.sail,
        this.jib,
        this.flag,
        this.cabin,
        this.roof,
        this.crate,
        this.barrel,
        this.plank,
        this.post,
        this.hit,
        this.ring,
        this.focusRing,
      ].forEach((g) => g.dispose());
      [
        this.wood,
        this.hullMat,
        this.plankMat,
        this.cabinMat,
        this.roofMat,
        this.jibMat,
        this.hitMat,
        this.focusMat,
      ].forEach((m) => m.dispose());
    },
  };
  return kit;
}

/** Cầu tàu: hai lối ván từ hai đỉnh cạnh bờ ra một bến nhỏ, có cọc cắm xuống nước. */
function Pier({ place, kit }: { place: PortPlacement; kit: BoatKit }) {
  const dock: [number, number] = [
    place.mid[0] + place.out[0] * 0.5,
    place.mid[1] + place.out[1] * 0.5,
  ];
  const planks = [place.a, place.b].map((v) => {
    const dx = dock[0] - v.x;
    const dz = dock[1] - v.y;
    const len = Math.hypot(dx, dz);
    return {
      key: v.id,
      pos: [(v.x + dock[0]) / 2, 0.21, (v.y + dock[1]) / 2] as [
        number,
        number,
        number,
      ],
      rotY: -Math.atan2(dz, dx),
      len,
      // Đầu trên bờ cao hơn đầu ngoài bến.
      tilt: Math.atan2(0.18, len),
    };
  });
  return (
    <group>
      {planks.map((p) => (
        <mesh
          key={p.key}
          geometry={kit.plank}
          material={kit.plankMat}
          position={p.pos}
          rotation={[0, p.rotY, -p.tilt]}
          scale={[p.len * 0.92, 1, 1]}
          castShadow
          receiveShadow
          dispose={null}
        />
      ))}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          geometry={kit.post}
          material={kit.wood}
          position={[
            dock[0] - place.out[1] * 0.08 * side,
            0.0,
            dock[1] + place.out[0] * 0.08 * side,
          ]}
          dispose={null}
        />
      ))}
    </group>
  );
}

function Boat({
  place,
  kit,
  owned,
  mineColor,
  onPort,
  focused,
}: {
  place: PortPlacement;
  kit: BoatKit;
  owned: boolean;
  mineColor: string;
  onPort?: (port: CatanPort, owned: boolean, x: number, y: number) => void;
  focused: boolean;
}) {
  const bob = useRef<Group>(null);
  const focusRing = useRef<Mesh>(null);
  const ownRing = useRef<Mesh>(null);
  const sail = useRef<Group>(null);
  const flag = useRef<Mesh>(null);
  const [hover, setHover] = useState(false);
  useCursor(hover && !!onPort);
  const r = portResource(place.port.type);
  const mats = useDisposable(() => {
    const tex = sailTexture(place.port.type);
    return {
      sail: new MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: "#ffffff",
        emissiveIntensity: 0.18,
        side: DoubleSide,
        roughness: 0.9,
      }),
      flag: new MeshStandardMaterial({
        color: r ? RESOURCE_COLOR[r] : "#ffffff",
        side: DoubleSide,
        flatShading: true,
      }),
      outline: new MeshBasicMaterial({ color: mineColor, side: BackSide }),
      ring: new MeshBasicMaterial({
        color: mineColor,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        side: DoubleSide,
      }),
      dispose() {
        tex.dispose();
        this.sail.dispose();
        this.flag.dispose();
        this.outline.dispose();
        this.ring.dispose();
      },
    };
  }, [place.port.type, mineColor]);
  const phase = useMemo(
    () => tileRng(7, place.port.edge)() * 10,
    [place.port.edge],
  );
  const heading = -Math.atan2(place.b.y - place.a.y, place.b.x - place.a.x);
  const [bx, bz] = place.boat;
  // Mức đồ hoạ thấp: mặt nước phẳng (không sóng trên GPU) nên thuyền cũng không nhấp nhô theo sóng.
  const calm = useQuality().tier.water === "simple";

  useFrame((state) => {
    const g = bob.current;
    if (!g) return;
    const t = CLOCK.value;
    const w = calm ? FLAT : waveSample(bx, bz, t);
    g.position.y = w.y + 0.02;
    g.rotation.x = -Math.atan(w.dz) * 1.4;
    g.rotation.z = Math.atan(w.dx) * 1.4 + Math.sin(t * 0.9 + phase) * 0.025;
    // Buồm quay mặt về camera quanh cột buồm cho dễ đọc.
    if (sail.current) {
      const cam = state.camera.position;
      const yaw = Math.atan2(cam.x - bx, cam.z - bz);
      sail.current.rotation.y = yaw - heading;
    }
    if (flag.current) flag.current.rotation.y = Math.sin(t * 6 + phase) * 0.45;
    mats.ring.opacity = 0.35 + 0.3 * Math.sin(t * 2.5);
    // Vòng dưới thuyền nằm sát và nghiêng theo mặt sóng tại chỗ neo, để mép vòng không bị sóng
    // (cao thấp khác nhau trong bán kính ~0.5) phủ mất một phần.
    for (const r of [ownRing.current, focusRing.current]) {
      if (!r) continue;
      r.position.y = w.y + 0.06;
      r.rotation.x = -Math.atan(w.dz);
      r.rotation.z = Math.atan(w.dx);
    }
    if (focusRing.current) {
      // Vòng vàng phập phồng nhẹ.
      focusRing.current.scale.setScalar(1 + Math.sin(t * 4) * 0.04);
      kit.focusMat.opacity = 0.84 + 0.12 * Math.sin(t * 4);
    }
  });

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 8 || !onPort) return;
    onPort(place.port, owned, e.nativeEvent.clientX, e.nativeEvent.clientY);
  };

  return (
    <group position={[bx, 0, bz]}>
      {focused && (
        <mesh
          ref={focusRing}
          geometry={kit.focusRing}
          material={kit.focusMat}
          renderOrder={3}
          dispose={null}
        />
      )}
      {owned && (
        <mesh
          ref={ownRing}
          geometry={kit.ring}
          material={mats.ring}
          position={[0, 0.05, 0]}
          dispose={null}
        />
      )}
      <group ref={bob}>
        <group rotation={[0, heading, 0]}>
          <mesh
            geometry={kit.hull}
            material={kit.hullMat}
            castShadow
            receiveShadow
            dispose={null}
          />
          {owned && (
            <mesh
              geometry={kit.shell}
              material={mats.outline}
              scale={[1.1, 1.25, 1.25]}
              dispose={null}
            />
          )}
          {/* Cabin mái đỏ ở đuôi, thùng hàng và thùng gỗ trên sàn mũi. */}
          <mesh
            geometry={kit.cabin}
            material={kit.cabinMat}
            position={[CABIN_X, deckY(CABIN_X) + 0.025, 0]}
            castShadow
            dispose={null}
          />
          <mesh
            geometry={kit.roof}
            material={kit.roofMat}
            position={[CABIN_X, deckY(CABIN_X) + 0.05, 0]}
            castShadow
            dispose={null}
          />
          <mesh
            geometry={kit.crate}
            material={kit.plankMat}
            position={[0.17, deckY(0.17) + 0.021, 0.02]}
            rotation={[0, 0.4, 0]}
            castShadow
            dispose={null}
          />
          <mesh
            geometry={kit.barrel}
            material={kit.wood}
            position={[0.1, deckY(0.1) + 0.02, -0.04]}
            castShadow
            dispose={null}
          />
          <mesh
            geometry={kit.mast}
            material={kit.wood}
            position={[MAST.x, (MAST.base + MAST.top) / 2, 0]}
            castShadow
            dispose={null}
          />
          <mesh
            geometry={kit.nest}
            material={kit.wood}
            position={[MAST.x, 0.6, 0]}
            castShadow
            dispose={null}
          />
          <mesh
            geometry={kit.spar}
            material={kit.wood}
            position={[
              (BOWSPRIT.from[0] + BOWSPRIT.to[0]) / 2,
              (BOWSPRIT.from[1] + BOWSPRIT.to[1]) / 2,
              0,
            ]}
            rotation={[0, 0, BOWSPRIT_TILT]}
            scale={[BOWSPRIT_LEN, 0.007, 0.007]}
            dispose={null}
          />
          <mesh
            geometry={kit.jib}
            material={kit.jibMat}
            castShadow
            dispose={null}
          />
          {/* Buồm vuông trên hai xà, cả cụm quay mặt về camera quanh cột buồm. */}
          <group ref={sail} position={[MAST.x, 0, 0]}>
            <mesh
              geometry={kit.sail}
              material={mats.sail}
              castShadow
              dispose={null}
            />
            {(
              [
                [SAIL.top, SAIL.halfTop],
                [SAIL.bottom, SAIL.halfBottom],
              ] as const
            ).map(([y, half]) => (
              <mesh
                key={y}
                geometry={kit.spar}
                material={kit.wood}
                position={[0, y, 0.014]}
                scale={[half * 2 + 0.03, 0.007, 0.007]}
                castShadow
                dispose={null}
              />
            ))}
          </group>
          <mesh
            ref={flag}
            geometry={kit.flag}
            material={mats.flag}
            position={[MAST.x, MAST.top, 0]}
            dispose={null}
          />
        </group>
        <mesh
          geometry={kit.hit}
          material={kit.hitMat}
          position={[0, 0.35, 0]}
          rotation={[0, heading, 0]}
          onClick={click}
          onPointerOver={(e) => {
            e.stopPropagation();
            if ((e.nativeEvent as PointerEvent).pointerType !== "touch")
              setHover(true);
          }}
          onPointerOut={() => setHover(false)}
          dispose={null}
        />
      </group>
      {hover && (
        <Html
          position={[0, 0.95, 0]}
          center
          zIndexRange={[25, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div className="ct3d-tip" role="tooltip">
            <b>{portShortName(place.port.type)}</b>
            {owned ? <span>Cảng của bạn · nhấn để đổi</span> : null}
          </div>
        </Html>
      )}
    </group>
  );
}

/** Cảng = thuyền buồm neo ngoài khơi trước cạnh bờ có cảng, kèm cầu tàu gỗ. */
export default function Harbors({
  view,
  geo,
  mineColor,
  onPort,
  focusEdge = null,
}: {
  view: CatanView;
  geo: BoardGeometry;
  mineColor: string;
  onPort?: (port: CatanPort, owned: boolean, x: number, y: number) => void;
  /** Cảng đang mở hộp đổi: vòng sáng vàng dưới thuyền. */
  focusEdge?: string | null;
}) {
  const kit = useDisposable(makeKit, []);
  return (
    <>
      {geo.ports.map((place) => {
        const owned = [place.a.id, place.b.id].some(
          (id) => view.buildings[id]?.owner === view.you,
        );
        return (
          <group key={place.port.edge}>
            <Pier place={place} kit={kit} />
            <Boat
              place={place}
              kit={kit}
              owned={owned}
              mineColor={mineColor}
              onPort={onPort}
              focused={focusEdge === place.port.edge}
            />
          </group>
        );
      })}
    </>
  );
}
