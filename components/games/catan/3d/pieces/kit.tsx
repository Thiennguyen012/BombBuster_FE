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
  RingGeometry,
  type ShaderMaterial,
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
    [this.dust, this.blobMat].forEach((m) => m.dispose());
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
