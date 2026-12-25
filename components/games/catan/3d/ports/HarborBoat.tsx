"use client";

import React, { useMemo, useRef, useState } from "react";
import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { Html, useCursor } from "@react-three/drei";
import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  type BufferAttribute,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  type Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  type Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  RingGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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
  RESOURCES,
} from "../../../../../lib/games/catan/text";
import { CLOCK, mergeColored, useDisposable } from "../common";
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
import { pierGeometry, woodGrainTexture } from "./pierGeometry";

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
function sailCanvas(type: CatanPort["type"]) {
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
  return canvas;
}

const SAIL_W = 192;
const SAIL_H = 224;
/** Lề quanh mỗi buồm trong bộ ảnh (mipmap không loang màu buồm bên cạnh). */
const SAIL_PAD = 6;
const SAIL_COLS = 3;
const SAIL_ROWS = 2;
const SAIL_CW = SAIL_W + SAIL_PAD * 2;
const SAIL_CH = SAIL_H + SAIL_PAD * 2;
const SAIL_AW = SAIL_CW * SAIL_COLS;
const SAIL_AH = SAIL_CH * SAIL_ROWS;
/** Các loại cảng theo thứ tự ô trong bộ ảnh buồm. */
const SAIL_TYPES: CatanPort["type"][] = [
  "GENERIC_3_1",
  ...RESOURCES.map((r) => `${r}_2_1` as const),
];

/** UV của buồm trong ô đầu (trên cùng bên trái) của bộ ảnh; texture lật dọc nên v = 1 là mép trên. */
const sailUv = (u: number, v: number): [number, number] => [
  (SAIL_PAD + u * SAIL_W) / SAIL_AW,
  1 - (SAIL_PAD + (1 - v) * SAIL_H) / SAIL_AH,
];

/** Độ dời UV từ ô đầu tới ô `i` của bộ ảnh buồm. */
const sailCell = (i: number): [number, number] => [
  ((i % SAIL_COLS) * SAIL_CW) / SAIL_AW,
  -(Math.floor(i / SAIL_COLS) * SAIL_CH) / SAIL_AH,
];

/** Buồm của mọi loại cảng trong một texture: mọi thuyền dùng chung một vật liệu buồm. */
function sailAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = SAIL_AW;
  canvas.height = SAIL_AH;
  const ctx = canvas.getContext("2d");
  if (ctx)
    SAIL_TYPES.forEach((type, i) => {
      const x = (i % SAIL_COLS) * SAIL_CW;
      const y = Math.floor(i / SAIL_COLS) * SAIL_CH;
      const one = sailCanvas(type);
      // Kéo giãn chính ảnh đó phủ kín lề rồi vẽ đúng cỡ ở giữa: mép buồm liền màu với lề.
      ctx.drawImage(one, x, y, SAIL_CW, SAIL_CH);
      ctx.drawImage(one, x + SAIL_PAD, y + SAIL_PAD);
    });
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

type BoatKit = {
  /** Phần đứng yên của thuyền gộp một khối (màu theo đỉnh). */
  body: BufferGeometry;
  /** Vỏ ngoài thân (vẽ viền màu người chơi). */
  shell: BufferGeometry;
  /** Hai xà buồm vuông (quay cùng buồm). */
  rods: BufferGeometry;
  sail: BufferGeometry;
  jib: BufferGeometry;
  flag: BufferGeometry;
  hit: BoxGeometry;
  ring: RingGeometry;
  wood: MeshStandardMaterial;
  /** Vân gỗ cầu tàu và vật liệu cầu tàu (màu từng thanh theo đỉnh × vân gỗ). */
  grain: CanvasTexture;
  pierMat: MeshStandardMaterial;
  hullMat: MeshStandardMaterial;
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
const WOOD = "#8a5a33";

/** Đặt khối theo vị trí / góc xoay (Euler) / tỉ lệ, trả lại chính khối đó. */
function placed<T extends BufferGeometry>(
  g: T,
  p: readonly [number, number, number],
  r: readonly [number, number, number] = [0, 0, 0],
  s: readonly [number, number, number] = [1, 1, 1],
): T {
  return g.applyMatrix4(
    new Matrix4().compose(
      new Vector3(...p),
      new Quaternion().setFromEuler(new Euler(...r)),
      new Vector3(...s),
    ),
  );
}

/** Thanh tròn dài 1 theo trục x (xà buồm, sào mũi), co giãn khi dùng. */
const spar = () => new CylinderGeometry(1, 1, 1, 5).rotateZ(Math.PI / 2);

/**
 * Phần đứng yên của thuyền (vỏ, cabin, mái, thùng hàng, thùng gỗ, cột buồm, chòi, sào mũi) gộp
 * thành một khối tô màu theo đỉnh: một lượt vẽ (và một lượt bóng) thay vì tám, chung cho mọi thuyền.
 */
function boatBody(hull: BufferGeometry): BufferGeometry {
  const parts = mergeColored([
    {
      geometry: placed(new BoxGeometry(0.11, 0.05, 0.11), [
        CABIN_X,
        deckY(CABIN_X) + 0.025,
        0,
      ]),
      color: "#eadfc4",
    },
    {
      geometry: placed(cabinRoof(), [CABIN_X, deckY(CABIN_X) + 0.05, 0]),
      color: "#8f3a2b",
    },
    {
      geometry: placed(
        new BoxGeometry(0.042, 0.042, 0.042),
        [0.17, deckY(0.17) + 0.021, 0.02],
        [0, 0.4, 0],
      ),
      color: "#b08257",
    },
    {
      geometry: placed(new CylinderGeometry(0.018, 0.018, 0.04, 8), [
        0.1,
        deckY(0.1) + 0.02,
        -0.04,
      ]),
      color: WOOD,
    },
    {
      geometry: placed(
        new CylinderGeometry(0.009, 0.012, MAST.top - MAST.base, 6),
        [MAST.x, (MAST.base + MAST.top) / 2, 0],
      ),
      color: WOOD,
    },
    {
      geometry: placed(new CylinderGeometry(0.03, 0.024, 0.032, 8), [
        MAST.x,
        0.6,
        0,
      ]),
      color: WOOD,
    },
    {
      geometry: placed(
        spar(),
        [
          (BOWSPRIT.from[0] + BOWSPRIT.to[0]) / 2,
          (BOWSPRIT.from[1] + BOWSPRIT.to[1]) / 2,
          0,
        ],
        [0, 0, BOWSPRIT_TILT],
        [BOWSPRIT_LEN, 0.007, 0.007],
      ),
      color: WOOD,
    },
  ]);
  const body = mergeGeometries([hull, parts], false) ?? new BufferGeometry();
  parts.dispose();
  return body;
}

/** Hai xà của buồm vuông (toạ độ trong nhóm buồm) gộp một khối. */
function sailRods(): BufferGeometry {
  const rods = (
    [
      [SAIL.top, SAIL.halfTop],
      [SAIL.bottom, SAIL.halfBottom],
    ] as const
  ).map(([y, half]) =>
    placed(spar(), [0, y, 0.014], [0, 0, 0], [half * 2 + 0.03, 0.007, 0.007]),
  );
  const merged = mergeGeometries(rods, false) ?? new BufferGeometry();
  rods.forEach((g) => g.dispose());
  return merged;
}

function makeKit(): BoatKit {
  const { hull, shell } = boatHull();
  const body = boatBody(hull);
  hull.dispose();
  const grain = woodGrainTexture();
  const kit = {
    body,
    shell,
    rods: sailRods(),
    sail: squareSail(),
    jib: jibSail(),
    flag: pennant(),
    hit: new BoxGeometry(0.75, 0.85, 0.45),
    ring: new RingGeometry(0.36, 0.42, 32).rotateX(-Math.PI / 2),
    wood: new MeshStandardMaterial({
      color: WOOD,
      flatShading: true,
      roughness: 0.8,
    }),
    grain,
    pierMat: new MeshStandardMaterial({
      map: grain,
      vertexColors: true,
      flatShading: true,
      roughness: 0.85,
    }),
    hullMat: new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.75,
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
        this.body,
        this.shell,
        this.rods,
        this.sail,
        this.jib,
        this.flag,
        this.hit,
        this.ring,
        this.focusRing,
      ].forEach((g) => g.dispose());
      [
        this.wood,
        this.grain,
        this.pierMat,
        this.hullMat,
        this.jibMat,
        this.hitMat,
        this.focusMat,
      ].forEach((m) => m.dispose());
    },
  };
  return kit;
}

/**
 * Mọi thuyền vẽ chung: mỗi bộ phận (thân, buồm tam giác, xà, buồm vuông, cờ) một InstancedMesh, mỗi
 * thuyền một chỗ. 9 thuyền × 5 lượt vẽ trước đây là quá nhiều với Safari trên điện thoại.
 */
type Fleet = {
  body: InstancedMesh;
  jib: InstancedMesh;
  rods: InstancedMesh;
  sail: InstancedMesh;
  flag: InstancedMesh;
  dispose: () => void;
};

function makeFleet(kit: BoatKit, ports: readonly PortPlacement[]): Fleet {
  const n = Math.max(1, ports.length);
  const atlas = sailAtlas();
  const sailGeo = kit.sail.clone();
  const uv = sailGeo.attributes.uv as BufferAttribute;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, ...sailUv(uv.getX(i), uv.getY(i)));
  const cells = new InstancedBufferAttribute(new Float32Array(n * 2), 2);
  ports.forEach((p, i) =>
    cells.setXY(i, ...sailCell(Math.max(0, SAIL_TYPES.indexOf(p.port.type)))),
  );
  sailGeo.setAttribute("aCell", cells);
  // Vải buồm hơi tự sáng như ánh nắng xuyên qua; mỗi thuyền lấy ô buồm của loại cảng mình.
  const sailMat = new MeshStandardMaterial({
    map: atlas,
    emissiveMap: atlas,
    emissive: "#ffffff",
    emissiveIntensity: 0.18,
    side: DoubleSide,
    roughness: 0.9,
  });
  sailMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aCell;")
      .replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\nvMapUv += aCell;\nvEmissiveMapUv += aCell;",
      );
  };
  sailMat.customProgramCacheKey = () => "ct-sail-atlas";
  const flagMat = new MeshStandardMaterial({
    color: "#ffffff",
    side: DoubleSide,
    flatShading: true,
  });
  const make = (
    g: BufferGeometry,
    m: MeshStandardMaterial,
    shadow: boolean,
  ) => {
    const mesh = new InstancedMesh(g, m, n);
    mesh.count = ports.length;
    mesh.castShadow = shadow;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    return mesh;
  };
  const body = make(kit.body, kit.hullMat, true);
  body.receiveShadow = true;
  const jib = make(kit.jib, kit.jibMat, true);
  const rods = make(kit.rods, kit.wood, true);
  const sail = make(sailGeo, sailMat, true);
  const flag = make(kit.flag, flagMat, false);
  const color = new Color();
  ports.forEach((p, i) => {
    const r = portResource(p.port.type);
    flag.setColorAt(i, color.set(r ? RESOURCE_COLOR[r] : "#ffffff"));
  });
  return {
    body,
    jib,
    rods,
    sail,
    flag,
    dispose() {
      atlas.dispose();
      sailGeo.dispose();
      sailMat.dispose();
      flagMat.dispose();
      [body, jib, rods, sail, flag].forEach((m) => m.dispose());
    },
  };
}

const SLOT = new Matrix4();
const PARENT_INV = new Matrix4();
const IDENTITY = new Matrix4();

function Boat({
  place,
  kit,
  fleet,
  slot,
  owned,
  mineColor,
  onPort,
  focused,
}: {
  place: PortPlacement;
  kit: BoatKit;
  fleet: Fleet;
  slot: number;
  owned: boolean;
  mineColor: string;
  onPort?: (port: CatanPort, owned: boolean, x: number, y: number) => void;
  focused: boolean;
}) {
  const bob = useRef<Group>(null);
  const head = useRef<Group>(null);
  const focusRing = useRef<Mesh>(null);
  const ownRing = useRef<Mesh>(null);
  const sail = useRef<Group>(null);
  const flag = useRef<Group>(null);
  const [hover, setHover] = useState(false);
  useCursor(hover && !!onPort);
  const mats = useDisposable(
    () => ({
      outline: new MeshBasicMaterial({ color: mineColor, side: BackSide }),
      ring: new MeshBasicMaterial({
        color: mineColor,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        side: DoubleSide,
      }),
      dispose() {
        this.outline.dispose();
        this.ring.dispose();
      },
    }),
    [mineColor],
  );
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
    // Ghi vị trí thân / buồm / cờ của thuyền này vào chỗ của nó trong các InstancedMesh chung.
    const h = head.current;
    const s = sail.current;
    const f = flag.current;
    if (!h || !s || !f) return;
    h.updateWorldMatrix(true, true);
    const inv = PARENT_INV.copy(
      fleet.body.parent?.matrixWorld ?? IDENTITY,
    ).invert();
    SLOT.multiplyMatrices(inv, h.matrixWorld);
    fleet.body.setMatrixAt(slot, SLOT);
    fleet.jib.setMatrixAt(slot, SLOT);
    SLOT.multiplyMatrices(inv, s.matrixWorld);
    fleet.rods.setMatrixAt(slot, SLOT);
    fleet.sail.setMatrixAt(slot, SLOT);
    SLOT.multiplyMatrices(inv, f.matrixWorld);
    fleet.flag.setMatrixAt(slot, SLOT);
    for (const m of [fleet.body, fleet.jib, fleet.rods, fleet.sail, fleet.flag])
      m.instanceMatrix.needsUpdate = true;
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
        {/* Thân, buồm, cờ vẽ trong các InstancedMesh chung (Fleet); ở đây chỉ giữ khung vị trí. */}
        <group ref={head} rotation={[0, heading, 0]}>
          {owned && (
            <mesh
              geometry={kit.shell}
              material={mats.outline}
              scale={[1.1, 1.25, 1.25]}
              dispose={null}
            />
          )}
          {/* Buồm vuông trên hai xà, cả cụm quay mặt về camera quanh cột buồm. */}
          <group ref={sail} position={[MAST.x, 0, 0]} />
          <group ref={flag} position={[MAST.x, MAST.top, 0]} />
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
  const fleet = useDisposable(
    () => makeFleet(kit, geo.ports),
    [kit, geo.ports],
  );
  // Cầu tàu (hai lối ván, bến trên cọc, cọc buộc thuyền) của mọi cảng gộp một khối đứng yên.
  const piers = useDisposable(() => {
    const parts = geo.ports.map((p) => pierGeometry(p));
    const merged =
      (parts.length ? mergeGeometries(parts, false) : null) ??
      new BufferGeometry();
    parts.forEach((g) => g.dispose());
    return merged;
  }, [geo.ports]);
  return (
    <>
      <mesh
        geometry={piers}
        material={kit.pierMat}
        castShadow
        receiveShadow
        dispose={null}
      />
      <primitive object={fleet.body} />
      <primitive object={fleet.jib} />
      <primitive object={fleet.rods} />
      <primitive object={fleet.sail} />
      <primitive object={fleet.flag} />
      {geo.ports.map((place, i) => {
        const owned = [place.a.id, place.b.id].some(
          (id) => view.buildings[id]?.owner === view.you,
        );
        return (
          <Boat
            key={place.port.edge}
            place={place}
            kit={kit}
            fleet={fleet}
            slot={i}
            owned={owned}
            mineColor={mineColor}
            onPort={onPort}
            focused={focusEdge === place.port.edge}
          />
        );
      })}
    </>
  );
}
