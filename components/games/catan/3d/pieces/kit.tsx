"use client";

import React, { createContext, useContext } from "react";
import {
  type BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  IcosahedronGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Plane,
  RingGeometry,
  type ShaderMaterial,
  Vector3,
} from "three";
import { useDisposable } from "../common";
import { xrayMaterial } from "../readability";
import {
  cityGeometry,
  robberGeometry,
  roadGeometry,
  settlementGeometry,
} from "./models";

export type PieceKind = "ROAD" | "SETTLEMENT" | "CITY";

/** Bộ hình khối + vật liệu dùng chung cho quân cờ, bóng ma, bụi… của một cảnh. */
export class PieceKit {
  geometry: Record<PieceKind, BufferGeometry> = {
    ROAD: roadGeometry(),
    SETTLEMENT: settlementGeometry(),
    CITY: cityGeometry(),
  };
  robber = robberGeometry();
  puff = new IcosahedronGeometry(0.035, 0);
  ring = new RingGeometry(0.13, 0.18, 28).rotateX(-Math.PI / 2);
  blob = new CircleGeometry(0.15, 20).rotateX(-Math.PI / 2);
  hexPlate = new CylinderGeometry(0.95, 0.95, 0.02, 6);
  dust = new MeshStandardMaterial({
    color: "#efe3c8",
    roughness: 1,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  blobMat = new MeshBasicMaterial({
    color: "#000000",
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: DoubleSide,
  });
  /**
   * Phim xây dựng: mặt cắt dùng chung (mỗi lúc chỉ một công trình đang lộ dần) và vật liệu quân bị cắt
   * theo mặt đó, kèm viền vàng phát sáng ở mép cắt (`clipEdge` 0..1). Một bản cho mọi màu (đổi
   * `color` khi bắt đầu phim) để chỉ biên dịch shader một lần.
   */
  clipPlane = new Plane(new Vector3(0, -1, 0), 0);
  clipEdge = { value: 0 };
  clipMaterial = (() => {
    const m = new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.55,
      metalness: 0.05,
      clippingPlanes: [this.clipPlane],
      clipShadows: true,
      // Mặt trong lộ ra ở chỗ cắt tô màu gỗ mới: trông như khối đặc chứ không rỗng ruột.
      side: DoubleSide,
    });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uCineEdge = this.clipEdge;
      shader.fragmentShader =
        `uniform float uCineEdge;\n${shader.fragmentShader}`
          .replace(
            "#include <emissivemap_fragment>",
            `#include <emissivemap_fragment>
#if NUM_CLIPPING_PLANES > 0
  float cineCut = clippingPlanes[ 0 ].w - dot( vClipPosition, clippingPlanes[ 0 ].xyz );
  // Chỉ mép cắt trên mặt cắt ngang qua (tường), không phải mặt song song với mặt cắt (đỉnh tường).
  float cineSide = smoothstep( 0.15, 0.7, 1.0 - abs( dot( normal, clippingPlanes[ 0 ].xyz ) ) );
  totalEmissiveRadiance += vec3( 1.0, 0.78, 0.3 ) * 1.6 * uCineEdge * cineSide * ( 1.0 - smoothstep( 0.0, 0.007, cineCut ) );
#endif`,
          )
          .replace(
            "#include <dithering_fragment>",
            `#include <dithering_fragment>
  if ( ! gl_FrontFacing ) gl_FragColor.rgb = mix( vec3( 0.5, 0.33, 0.18 ), vec3( 0.95, 0.74, 0.4 ), 0.12 + 0.3 * uCineEdge );`,
          );
    };
    m.customProgramCacheKey = () => "cine-clip";
    return m;
  })();
  private solid = new Map<string, MeshStandardMaterial>();
  private ghost = new Map<string, MeshStandardMaterial>();
  private glow = new Map<string, MeshBasicMaterial>();
  private xray = new Map<string, ShaderMaterial>();

  /** Bóng viền màu người chơi, chỉ hiện ở phần quân bị vật cản che. */
  xrayMaterial(color: string) {
    let m = this.xray.get(color);
    if (!m) {
      m = xrayMaterial(color);
      this.xray.set(color, m);
    }
    return m;
  }

  /** Vật liệu quân thật theo màu người chơi. */
  material(color: string) {
    let m = this.solid.get(color);
    if (!m) {
      m = new MeshStandardMaterial({
        color,
        vertexColors: true,
        flatShading: true,
        roughness: 0.55,
        metalness: 0.05,
      });
      this.solid.set(color, m);
    }
    return m;
  }

  /** Vật liệu bóng ma (vị trí xây được): trong mờ, tự phát sáng nhẹ. Mỗi trạng thái một bản riêng. */
  ghostMaterial(
    color: string,
    state: "idle" | "quiet" | "hover" | "pending" | "locked",
  ) {
    const key = `${color}|${state}`;
    let m = this.ghost.get(key);
    if (!m) {
      const locked = state === "locked";
      const c = new Color(locked ? "#c9d5de" : color);
      m = new MeshStandardMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: locked ? 0.05 : 0.35,
        vertexColors: true,
        flatShading: true,
        transparent: true,
        depthWrite: false,
        opacity:
          state === "hover"
            ? 0.85
            : state === "pending"
              ? 0.8
              : locked
                ? 0.18
                : 0.4,
      });
      m.userData.base = m.opacity;
      this.ghost.set(key, m);
    }
    return m;
  }

  /** Vòng sáng phẳng (công trình mới xây, viền cảng của mình…). */
  glowMaterial(color: string) {
    let m = this.glow.get(color);
    if (!m) {
      m = new MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        side: DoubleSide,
      });
      this.glow.set(color, m);
    }
    return m;
  }

  /** Mọi vật liệu bóng ma (để nhấp nháy cùng nhịp). */
  ghosts() {
    return this.ghost.values();
  }

  glows() {
    return this.glow.values();
  }

  dispose() {
    Object.values(this.geometry).forEach((g) => g.dispose());
    [this.robber, this.puff, this.ring, this.blob, this.hexPlate].forEach((g) =>
      g.dispose(),
    );
    [this.dust, this.blobMat, this.clipMaterial].forEach((m) => m.dispose());
    [
      ...this.solid.values(),
      ...this.ghost.values(),
      ...this.glow.values(),
      ...this.xray.values(),
    ].forEach((m) => m.dispose());
  }
}

const KitContext = createContext<PieceKit | null>(null);

export function PieceKitProvider({ children }: { children: React.ReactNode }) {
  const kit = useDisposable(() => new PieceKit(), []);
  return <KitContext.Provider value={kit}>{children}</KitContext.Provider>;
}

export function usePieceKit(): PieceKit {
  const kit = useContext(KitContext);
  if (!kit) throw new Error("PieceKitProvider missing");
  return kit;
}
