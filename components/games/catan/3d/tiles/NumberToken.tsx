"use client";

import React, { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  Points,
  PointsMaterial,
  SRGBColorSpace,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CatanHex } from "../../../../../lib/games/catan/types";
import { TILE_TOP } from "../../../../../lib/games/catan/3d/toWorld";
import { pips } from "../../../../../lib/games/catan/text";
import { CLOCK, std, useDisposable } from "../common";
import type { TokenFx } from "../robber/robberStage";

export const TOKEN_R = 0.25;
export const TOKEN_Y = TILE_TOP + 0.36;
const LIT_S = 1.4;
const SPARKS = 14;
const WOOD = "#d6ae76";
const PEG_H = TOKEN_Y - TILE_TOP;
const TMP = new Vector3();

/** Các số có thẻ (7 không có), theo thứ tự ô trong bộ ảnh mặt số. */
const NUMBERS = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12];
const CELL = 160;
const COLS = 4;
const ROWS = 3;
/** Ô trắng của bộ ảnh: thân đĩa lấy màu từ màu đỉnh, nhân với ô này. */
const WHITE_CELL = NUMBERS.length;

const cellCol = (i: number) => i % COLS;
const cellRow = (i: number) => Math.floor(i / COLS);

/** Một mặt thẻ số (6 và 8 màu đỏ, các chấm xác suất) vẽ vào ô (x, y) của bộ ảnh. */
function drawFace(
  ctx: CanvasRenderingContext2D,
  n: number,
  x: number,
  y: number,
) {
  const c = CELL / 2;
  // Nền ô màu gỗ: mép mặt số liền với vành đĩa, mipmap không loang màu ô bên cạnh.
  ctx.fillStyle = WOOD;
  ctx.fillRect(x, y, CELL, CELL);
  ctx.fillStyle = "#f3e2bd";
  ctx.beginPath();
  ctx.arc(x + c, y + c, c - 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#c39a5c";
  ctx.beginPath();
  ctx.arc(x + c, y + c, c - 8, 0, Math.PI * 2);
  ctx.stroke();
  const hot = n === 6 || n === 8;
  ctx.fillStyle = hot ? "#c62f25" : "#3a2716";
  ctx.font = `800 ${n >= 10 ? 66 : 76}px "Baloo 2 Variable", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(n), x + c, y + c - 10);
  const dots = pips(n);
  for (let i = 0; i < dots; i++) {
    ctx.beginPath();
    ctx.arc(x + c + (i - (dots - 1) / 2) * 15, y + c + 42, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Bộ ảnh mặt số của mọi số trong một texture (mọi thẻ dùng chung một vật liệu). */
function faceAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = CELL * COLS;
  canvas.height = CELL * ROWS;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    NUMBERS.forEach((n, i) =>
      drawFace(ctx, n, cellCol(i) * CELL, cellRow(i) * CELL),
    );
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(
      cellCol(WHITE_CELL) * CELL,
      cellRow(WHITE_CELL) * CELL,
      CELL,
      CELL,
    );
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Độ dời UV (trong bộ ảnh) từ ô đầu tới ô `i`; texture lật dọc nên hàng đi xuống là v giảm. */
const cellOffset = (i: number): [number, number] => [
  cellCol(i) / COLS,
  -cellRow(i) / ROWS,
];

/** Gán màu đỉnh, cờ mặt số và UV cho một phần của thẻ trước khi gộp. */
function paint(g: BufferGeometry, color: Color, face: boolean) {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const flag = new Float32Array(n).fill(face ? 1 : 0);
  for (let i = 0; i < n; i++) color.toArray(col, i * 3);
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.setAttribute("aFace", new Float32BufferAttribute(flag, 1));
  const uv = g.attributes.uv as BufferAttribute;
  for (let i = 0; i < n; i++) {
    if (face) {
      // Mặt số: cả hình tròn vào ô đầu (hàng trên cùng), từng thẻ dời tới ô số của mình.
      uv.setXY(i, uv.getX(i) / COLS, (ROWS - 1 + uv.getY(i)) / ROWS);
    } else {
      // Thân đĩa: giữa ô trắng.
      uv.setXY(
        i,
        (cellCol(WHITE_CELL) + 0.5) / COLS,
        1 - (cellRow(WHITE_CELL) + 0.5) / ROWS,
      );
    }
  }
}

/** Đĩa gỗ và mặt số gộp làm một hình (hệ toạ độ của nhóm nghiêng, mặt số hướng +Z). */
function tokenGeometry() {
  const discSrc = new CylinderGeometry(TOKEN_R, TOKEN_R, 0.045, 28);
  const faceSrc = new CircleGeometry(TOKEN_R * 0.93, 32);
  const disc = discSrc.toNonIndexed();
  const face = faceSrc.toNonIndexed();
  discSrc.dispose();
  faceSrc.dispose();
  disc.rotateX(Math.PI / 2);
  face.translate(0, 0, 0.026);
  paint(disc, new Color(WOOD), false);
  paint(face, new Color("#ffffff"), true);
  // Đĩa trước, mặt số sau: không kiểm tra độ sâu nên thứ tự vẽ quyết định mặt số nằm trên.
  const merged = mergeGeometries([disc, face]);
  disc.dispose();
  face.dispose();
  return merged;
}

/** Màu phát sáng khi ô ra đúng số (#ffcc33, tuyến tính). */
const GLOW = "vec3(1.0, 0.604, 0.033)";

/**
 * Vật liệu thẻ: mặt số lấy từ bộ ảnh theo ô của từng thẻ (`aCell`), thân đĩa sáng vàng khi ô ra số
 * (`aFx.x`), mặt số tối đi khi có Kẻ cướp (`aFx.y`, tối đa 55%). Vẽ đè mọi thứ để luôn đọc được.
 */
function tokenMaterial(map: CanvasTexture) {
  const m = new MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0,
    transparent: true,
    depthTest: false,
  });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 aCell;\nattribute vec2 aFx;\nattribute float aFace;\nvarying vec3 vTok;",
      )
      .replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\nvMapUv += aCell * aFace;\nvTok = vec3(aFx, aFace);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTok;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance += ${GLOW} * vTok.x * (1.0 - vTok.z);`,
      )
      .replace(
        "#include <colorspace_fragment>",
        "#include <colorspace_fragment>\ngl_FragColor.rgb *= 1.0 - 0.55 * vTok.y * vTok.z;",
      );
  };
  m.customProgramCacheKey = () => "ct-number-token";
  return m;
}

/** Trạng thái động của một thẻ giữa các khung. */
type TokenState = {
  hex: CatanHex;
  cell: [number, number];
  scale: number;
  litAt: number | null;
  sparks: Points;
  matrix: Matrix4;
  dist: number;
  glow: number;
  dark: number;
};

/** Khung xương tạm (ngoài cảnh) tính ma trận từng thẻ y như cây nhóm cũ: ngoài → nảy → lắc → nghiêng. */
function makeRig() {
  const outer = new Object3D();
  const group = new Object3D();
  const tilt = new Object3D();
  const lean = new Object3D();
  const peg = new Object3D();
  lean.rotation.x = -0.38;
  peg.position.y = -PEG_H / 2 - 0.02;
  outer.add(group, peg);
  group.add(tilt);
  tilt.add(lean);
  return { outer, group, tilt, lean, peg };
}

/**
 * Thẻ số: đĩa gỗ dựng hơi nghiêng giữa ô, luôn quay về camera. Ô ra đúng số: đĩa nảy, sáng vàng,
 * bắn hạt. Ô có Kẻ cướp: thẻ tối đi (có `fx`) hoặc ẩn hẳn.
 *
 * Mọi thẻ vẽ chung: một InstancedMesh cho đĩa + mặt số (mặt số lấy từ bộ ảnh), một cho cọc gỗ. Mỗi
 * lệnh vẽ trên Safari điện thoại tốn đáng kể, 18 thẻ × 3 lệnh trước đây là quá nhiều.
 */
export default function NumberTokens({
  hexes,
  robberHex,
  litNumber,
  hidden = false,
  fx,
}: {
  hexes: CatanHex[];
  robberHex: string;
  litNumber: number | null;
  /** Ẩn dần (camera đang cận cảnh cảng: thẻ số vẽ đè mọi thứ, che khung hình). */
  hidden?: boolean;
  /**
   * Kẻ cướp (bàn 3D): thẻ ô bị chặn vẫn hiện nhưng tối đi, bật lên khi Cướp đáp; đang quay phim thì
   * chỉ hiện thẻ ô liên quan và bị che theo độ sâu. Không có: ẩn hẳn thẻ ô có Kẻ cướp.
   */
  fx?: TokenFx;
}) {
  const numbered = useMemo(
    () => hexes.filter((h) => h.number !== null && NUMBERS.includes(h.number)),
    [hexes],
  );

  const kit = useDisposable(() => {
    const n = Math.max(1, numbered.length);
    const atlas = faceAtlas();
    const geometry = tokenGeometry();
    const cells = new InstancedBufferAttribute(new Float32Array(n * 2), 2);
    const fxAttr = new InstancedBufferAttribute(new Float32Array(n * 2), 2);
    cells.setUsage(DynamicDrawUsage);
    fxAttr.setUsage(DynamicDrawUsage);
    geometry.setAttribute("aCell", cells);
    geometry.setAttribute("aFx", fxAttr);
    const material = tokenMaterial(atlas);
    const tokens = new InstancedMesh(geometry, material, n);
    tokens.count = numbered.length;
    tokens.renderOrder = 31;
    tokens.castShadow = true;
    tokens.frustumCulled = false;
    tokens.instanceMatrix.setUsage(DynamicDrawUsage);

    const pegGeo = new CylinderGeometry(0.018, 0.018, PEG_H, 8);
    const wood = std(WOOD, { roughness: 0.75 });
    const pegs = new InstancedMesh(pegGeo, wood, n);
    pegs.count = numbered.length;
    pegs.castShadow = true;
    pegs.frustumCulled = false;
    pegs.instanceMatrix.setUsage(DynamicDrawUsage);

    const spark = new PointsMaterial({
      color: "#ffe27a",
      size: 0.07,
      transparent: true,
      depthWrite: false,
    });
    const sparkRoot = new Group();
    const states: TokenState[] = numbered.map((hex) => {
      const g = new BufferGeometry();
      g.setAttribute(
        "position",
        new Float32BufferAttribute(new Float32Array(SPARKS * 3), 3),
      );
      const sparks = new Points(g, spark);
      sparks.visible = false;
      sparks.matrixAutoUpdate = false;
      sparks.frustumCulled = false;
      // Hạt bắn ra vẽ sau thẻ (thẻ vẽ đè mọi thứ), như khi còn nằm trên đĩa.
      sparks.renderOrder = 32;
      sparkRoot.add(sparks);
      return {
        hex,
        cell: cellOffset(NUMBERS.indexOf(hex.number as number)),
        scale: 1,
        litAt: null,
        sparks,
        matrix: new Matrix4(),
        dist: 0,
        glow: 0,
        dark: 0,
      };
    });
    return {
      tokens,
      pegs,
      material,
      sparkRoot,
      states,
      order: states.slice(),
      rig: makeRig(),
      dispose: () => {
        atlas.dispose();
        geometry.dispose();
        material.dispose();
        pegGeo.dispose();
        wood.dispose();
        spark.dispose();
        tokens.dispose();
        pegs.dispose();
        for (const s of states) s.sparks.geometry.dispose();
      },
    };
  }, [numbered]);

  useFrame((state, dt) => {
    const { rig, states, tokens, pegs, material } = kit;
    // Đang quay phim Kẻ cướp: thẻ bị che theo độ sâu (bình thường vẽ đè mọi thứ để luôn đọc được).
    material.depthTest = !!fx?.depth;
    const cam = state.camera.position;
    let busy = false;
    states.forEach((s, i) => {
      const { hex } = s;
      // Không có `fx`: thẻ ô có Kẻ cướp ẩn hẳn ngay.
      const gone = !fx && hex.id === robberHex;
      // Thu nhỏ dần rồi ẩn (đang xem cận cảnh cảng), hiện lại khi thôi.
      const goal = gone || hidden || (fx?.only && !fx.only.has(hex.id)) ? 0 : 1;
      if (gone) s.scale = 0;
      else if (Math.abs(s.scale - goal) > 0.002) {
        const next = s.scale + (goal - s.scale) * Math.min(1, dt * 9);
        s.scale = Math.abs(next - goal) < 0.01 ? goal : next;
        busy = true;
      }
      const lit = litNumber === hex.number;
      if (lit && s.litAt === null) s.litAt = CLOCK.value;
      if (!lit) s.litAt = null;
      const k = s.litAt === null ? 1 : (CLOCK.value - s.litAt) / LIT_S;
      const on = k < 1;
      const bounce = on
        ? Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k) * 0.22
        : 0;
      // Kẻ cướp đáp xuống ô: thẻ bật lên 0,18, lắc lư rồi rơi lại chỗ cũ.
      const jolt = fx?.jolt?.hex === hex.id ? fx.jolt.k : -1;
      const jy =
        jolt >= 0 ? Math.sin(jolt * Math.PI) * 0.18 * (1 - jolt * 0.5) : 0;

      rig.outer.position.set(hex.x, TOKEN_Y, hex.y);
      rig.outer.scale.setScalar(s.scale > 0.01 ? s.scale : 0);
      // Luôn quay mặt về camera trên trục Y, nghiêng nhẹ ra sau cho dễ đọc từ trên.
      rig.group.rotation.y = Math.atan2(cam.x - hex.x, cam.z - hex.y);
      rig.group.position.y = TOKEN_Y + bounce + jy;
      rig.tilt.rotation.z =
        jolt >= 0 ? Math.sin(jolt * 18) * 0.25 * (1 - jolt) : 0;
      rig.outer.updateMatrixWorld(true);
      s.matrix.copy(rig.lean.matrixWorld);
      pegs.setMatrixAt(i, rig.peg.matrixWorld);
      s.dist = cam.distanceToSquared(rig.group.getWorldPosition(TMP));

      s.glow = lit ? (on ? 1.6 * (1 - k) + 0.5 : 0.5) : 0;
      s.dark = fx?.dark.get(hex.id) ?? 0;

      const p = s.sparks;
      p.visible = on && s.scale > 0.01;
      if (p.visible) {
        p.matrix.copy(rig.group.matrixWorld);
        p.matrixWorldNeedsUpdate = true;
        const pos = p.geometry.getAttribute("position") as BufferAttribute;
        for (let j = 0; j < SPARKS; j++) {
          const a = (j / SPARKS) * Math.PI * 2;
          const r = 0.1 + k * 0.45;
          pos.setXYZ(
            j,
            Math.cos(a) * r,
            Math.sin(a * 2) * 0.08 + k * 0.25,
            Math.sin(a) * r,
          );
        }
        pos.needsUpdate = true;
        (p.material as PointsMaterial).opacity = 1 - k;
      }
      if (on) busy = true;
    });
    // Không kiểm tra độ sâu: vẽ thẻ xa trước, thẻ gần sau để thẻ gần nằm trên khi chồng nhau.
    const order = kit.order;
    order.sort((a, b) => b.dist - a.dist);
    const cells = tokens.geometry.getAttribute(
      "aCell",
    ) as InstancedBufferAttribute;
    const fxAttr = tokens.geometry.getAttribute(
      "aFx",
    ) as InstancedBufferAttribute;
    order.forEach((s, slot) => {
      tokens.setMatrixAt(slot, s.matrix);
      cells.setXY(slot, s.cell[0], s.cell[1]);
      fxAttr.setXY(slot, s.glow, s.dark);
    });
    tokens.instanceMatrix.needsUpdate = true;
    pegs.instanceMatrix.needsUpdate = true;
    cells.needsUpdate = true;
    fxAttr.needsUpdate = true;
    if (busy) state.invalidate();
  });

  return (
    <>
      <primitive object={kit.pegs} />
      <primitive object={kit.tokens} />
      <primitive object={kit.sparkRoot} />
    </>
  );
}
