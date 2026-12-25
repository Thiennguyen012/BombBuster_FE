"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Mesh,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from "three";
import type { CatanView } from "../../../../../lib/games/catan/types";
import {
  type BoardGeometry,
  TILE_TOP,
  edgePose,
} from "../../../../../lib/games/catan/3d/toWorld";
import { longestTrail } from "../../../../../lib/games/catan/3d/longestRoute";
import {
  CINE_T,
  type CineDirector,
  revealAt,
  seg,
} from "../../../../../lib/games/catan/3d/cinematic";
import { CLOCK, placementMatrix, useDisposable } from "../common";
import { useQuality } from "../quality/QualityContext";
import { type PieceKind, type PieceKit, usePieceKit } from "./kit";

const DROP_H = 1.3;
const GRAVITY = 12;
const FALL_S = Math.sqrt((2 * DROP_H) / GRAVITY);
const BOUNCE_S = 0.22;
const DUST_S = 0.5;
const DUST_N = 8;

/** Độ cao rơi tại thời điểm t (giây) kể từ lúc bắt đầu: rơi tự do, chạm đất, nảy nhẹ. */
export function dropHeight(t: number): number {
  if (t <= 0) return DROP_H;
  if (t < FALL_S) return DROP_H - 0.5 * GRAVITY * t * t;
  const b = t - FALL_S;
  if (b < BOUNCE_S) return Math.sin((b / BOUNCE_S) * Math.PI) * 0.07;
  return 0;
}

/** Bụi tung lên quanh chân quân lúc chạm đất. */
function Dust({ startAt }: { startAt: React.RefObject<number | null> }) {
  const kit = usePieceKit();
  const ref = useRef<InstancedMesh>(null);
  const m = useMemo(() => new Matrix4(), []);
  useFrame((state) => {
    const mesh = ref.current;
    const s = startAt.current;
    if (!mesh || s === null) return;
    const k = (CLOCK.value - s - FALL_S) / DUST_S;
    mesh.visible = k >= 0 && k < 1;
    if (!mesh.visible) return;
    for (let i = 0; i < DUST_N; i++) {
      const a = (i / DUST_N) * Math.PI * 2;
      const r = 0.06 + k * 0.2;
      mesh.setMatrixAt(
        i,
        placementMatrix(
          {
            p: [Math.cos(a) * r, 0.02 + k * 0.08, Math.sin(a) * r],
            s: (1 - k) * 1.2,
          },
          m,
        ),
      );
    }
    mesh.instanceMatrix.needsUpdate = true;
    state.invalidate();
  });
  return (
    <instancedMesh
      ref={ref}
      args={[kit.puff, kit.dust, DUST_N]}
      visible={false}
      frustumCulled={false}
      dispose={null}
    />
  );
}

type PieceMode = "pending" | "wait" | "film" | "drop" | "static";

/** Số quân tối đa mỗi (loại, màu) vẽ chung; luật cho 15 đường, 5 nhà, 4 thành phố mỗi người. */
const BATCH_CAP: Record<PieceKind, number> = {
  ROAD: 24,
  SETTLEMENT: 10,
  CITY: 8,
};
/** Bóng tròn giả (mức không có bóng thật) của mọi nhà / thành phố. */
const BLOB_CAP = 96;
const BLOB_OFFSET = new Matrix4().makeTranslation(0.03, 0.004, 0.03);

type BatchSlot = { mesh: InstancedMesh[]; owners: BatchHandle[] };
type BatchHandle = { slots: { slot: BatchSlot; i: number }[] };

/**
 * Quân đã đứng yên (không rơi, không đang chiếu phim) vẽ chung theo (loại, màu): một InstancedMesh
 * thân quân + một lớp xuyên vật cản, cùng bóng tròn giả. Số lệnh vẽ không tăng theo số quân trên bàn:
 * cuối ván ~60 quân × 2 lệnh vẽ (và 60 lượt bóng) trước đây là quá nặng với Safari trên điện thoại.
 */
class PieceBatch {
  readonly root = new Group();
  private groups = new Map<string, BatchSlot>();
  private blob: BatchSlot | null = null;
  private tmp = new Matrix4();

  constructor(private kit: PieceKit) {
    this.root.name = "piece-batch";
  }

  private make(
    geometry: InstancedMesh["geometry"],
    material: Material,
    cap: number,
  ) {
    const mesh = new InstancedMesh(geometry, material, cap);
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.root.add(mesh);
    return mesh;
  }

  private group(kind: PieceKind, color: string): BatchSlot {
    const key = `${kind}|${color}`;
    let g = this.groups.get(key);
    if (!g) {
      const solid = this.make(
        this.kit.geometry[kind],
        this.kit.material(color),
        BATCH_CAP[kind],
      );
      solid.castShadow = true;
      solid.receiveShadow = true;
      // Phần bị núi / cây che vẫn hiện viền màu người chơi.
      const xray = this.make(
        this.kit.geometry[kind],
        this.kit.xrayMaterial(color),
        BATCH_CAP[kind],
      );
      xray.renderOrder = 20;
      g = { mesh: [solid, xray], owners: [] };
      this.groups.set(key, g);
    }
    return g;
  }

  private blobs(): BatchSlot {
    if (!this.blob)
      this.blob = {
        mesh: [this.make(this.kit.blob, this.kit.blobMat, BLOB_CAP)],
        owners: [],
      };
    return this.blob;
  }

  private push(slot: BatchSlot, matrix: Matrix4, handle: BatchHandle) {
    const i = slot.owners.length;
    if (i >= slot.mesh[0].instanceMatrix.count) return false;
    for (const m of slot.mesh) {
      m.setMatrixAt(i, matrix);
      m.count = i + 1;
      m.visible = true;
      m.instanceMatrix.needsUpdate = true;
    }
    slot.owners.push(handle);
    handle.slots.push({ slot, i });
    return true;
  }

  /** Thêm một quân đứng yên; hết chỗ thì null (quân tự vẽ như cũ). */
  add(
    kind: PieceKind,
    color: string,
    matrix: Matrix4,
    blob: boolean,
  ): BatchHandle | null {
    const handle: BatchHandle = { slots: [] };
    if (!this.push(this.group(kind, color), matrix, handle)) return null;
    if (
      blob &&
      !this.push(
        this.blobs(),
        this.tmp.multiplyMatrices(matrix, BLOB_OFFSET),
        handle,
      )
    ) {
      this.remove(handle);
      return null;
    }
    return handle;
  }

  /** Bỏ một quân: quân cuối dời vào chỗ trống. */
  remove(handle: BatchHandle) {
    for (const { slot, i } of handle.slots) {
      const last = slot.owners.length - 1;
      if (i !== last) {
        const moved = slot.owners[last];
        for (const m of slot.mesh) {
          m.getMatrixAt(last, this.tmp);
          m.setMatrixAt(i, this.tmp);
        }
        slot.owners[i] = moved;
        for (const s of moved.slots) if (s.slot === slot) s.i = i;
      }
      slot.owners.pop();
      for (const m of slot.mesh) {
        m.count = last;
        // Hết quân thì khỏi tốn lệnh vẽ rỗng.
        m.visible = last > 0;
        m.instanceMatrix.needsUpdate = true;
      }
    }
    handle.slots = [];
  }

  dispose() {
    this.root.traverse((o) => (o as InstancedMesh).dispose?.());
    this.root.clear();
  }
}

const BATCH_POS = new Vector3();
const BATCH_ROT = new Quaternion();
const BATCH_UP = new Vector3(0, 1, 0);
const BATCH_ONE = new Vector3(1, 1, 1);
const BATCH_M = new Matrix4();

/** Chiều cao quân / chiều dài đường: mặt cắt của phim xây dựng đi hết từ móng tới nóc. */
const PIECE_H: Record<PieceKind, number> = {
  ROAD: 0.07,
  SETTLEMENT: 0.165,
  CITY: 0.3,
};
const ROAD_LEN = 0.58;

/**
 * Quân đặt xuống bàn. Quân mới (`isNew`): nếu có phim xây dựng thì ẩn khi đang chờ trong hàng, lộ
 * dần theo mặt cắt khi phim chiếu, hiện hẳn khi phim xong / bị bỏ qua; không có phim thì rơi từ trên
 * xuống, nảy nhẹ, tung bụi (giảm chuyển động: hiện ngay).
 */
function Piece({
  kind,
  color,
  pos,
  rotY = 0,
  isNew,
  fresh,
  cine,
  cineKey,
  batch,
}: {
  kind: PieceKind;
  color: string;
  pos: [number, number, number];
  rotY?: number;
  isNew: boolean;
  fresh: boolean;
  cine?: CineDirector | null;
  cineKey: string;
  batch: PieceBatch;
}) {
  const kit = usePieceKit();
  const { tier, reduced } = useQuality();
  const body = useRef<Group>(null);
  const solid = useRef<Mesh>(null);
  const xray = useRef<Mesh>(null);
  const old = useRef<Mesh>(null);
  const ring = useRef<Mesh>(null);
  const blob = useRef<Mesh>(null);
  const start = useRef<number | null>(null);
  const mode = useRef<PieceMode>(isNew ? "pending" : "static");
  const upgrade = isNew && kind === "CITY";
  const blobbed = tier.shadowMap === 0 && kind !== "ROAD";
  // Chỗ trong nhóm vẽ chung (quân đã đứng yên); null = đang tự vẽ.
  const handle = useRef<BatchHandle | null>(null);
  const [px, py, pz] = pos;
  useEffect(
    () => () => {
      // Đổi màu / vị trí / mức đồ hoạ hoặc gỡ quân: rời nhóm, khung sau vào lại nếu đứng yên.
      if (handle.current) batch.remove(handle.current);
      handle.current = null;
      if (solid.current) solid.current.visible = true;
      if (xray.current) xray.current.visible = true;
      if (blob.current) blob.current.visible = true;
    },
    [batch, kind, color, px, py, pz, rotY, blobbed],
  );

  useFrame((state) => {
    const m = mode.current;
    const g = body.current;
    if (!g) return;
    if (m === "static") {
      if (handle.current) return;
      const h = batch.add(
        kind,
        color,
        BATCH_M.compose(
          BATCH_POS.set(px, py, pz),
          BATCH_ROT.setFromAxisAngle(BATCH_UP, rotY),
          BATCH_ONE,
        ),
        blobbed,
      );
      if (!h) return;
      handle.current = h;
      if (solid.current) solid.current.visible = false;
      if (xray.current) xray.current.visible = false;
      if (blob.current) blob.current.visible = false;
      state.invalidate();
      return;
    }
    const st = cine?.status(cineKey) ?? null;
    const oldMesh = old.current;
    if (st?.state === "wait") {
      // Chờ tới lượt phim: chưa hiện (nâng cấp thì vẫn thấy nhà cũ).
      mode.current = "wait";
      g.visible = false;
      if (oldMesh) {
        oldMesh.visible = true;
        oldMesh.position.y = 0;
        oldMesh.scale.setScalar(1);
      }
      if (ring.current) ring.current.visible = false;
      return;
    }
    if (st?.state === "film") {
      if (m !== "film") {
        mode.current = "film";
        kit.clipMaterial.color.set(color);
        if (solid.current) solid.current.material = kit.clipMaterial;
        if (xray.current) xray.current.visible = false;
      }
      const t = st.t;
      const r = revealAt(t);
      const plane = kit.clipPlane;
      if (r >= 1) {
        plane.normal.set(0, -1, 0);
        plane.constant = 1e3;
      } else if (kind === "ROAD") {
        // Đường lộ dần dọc theo chiều dài (trục X cục bộ).
        const dx = Math.cos(rotY);
        const dz = -Math.sin(rotY);
        const front = -ROAD_LEN / 2 - 0.012 + r * (ROAD_LEN + 0.024);
        plane.normal.set(-dx, 0, -dz);
        plane.constant = dx * pos[0] + dz * pos[2] + front;
      } else {
        // Nhà / thành phố lộ dần từ móng lên.
        plane.normal.set(0, -1, 0);
        plane.constant = pos[1] - 0.003 + r * (PIECE_H[kind] + 0.015);
      }
      kit.clipEdge.value = r > 0.001 && r < 1 ? 1 : 0;
      g.visible = true;
      g.position.y = 0;
      const pop = seg(t, CINE_T.done, CINE_T.popEnd);
      g.scale.setScalar(1 + 0.08 * Math.sin(Math.PI * pop));
      if (oldMesh) {
        // Nhà cũ lún xuống, thu nhỏ rồi biến mất trước khi thành phố mọc lên.
        const k = seg(t, CINE_T.oldSink, CINE_T.oldSinkEnd);
        oldMesh.visible = k < 1;
        oldMesh.position.y = -0.12 * k * k;
        oldMesh.scale.setScalar(1 - 0.45 * k);
      }
      if (ring.current) ring.current.visible = t >= CINE_T.done;
      state.invalidate();
      return;
    }
    if (m === "film" || st?.state === "done" || (reduced && m !== "drop")) {
      // Phim xong / bị bỏ qua (hoặc giảm chuyển động): trả vật liệu chung, hiện ở trạng thái cuối.
      if (m === "film") kit.clipEdge.value = 0;
      mode.current = "static";
      g.visible = true;
      g.position.y = 0;
      g.scale.set(1, 1, 1);
      if (solid.current) solid.current.material = kit.material(color);
      if (xray.current) xray.current.visible = true;
      if (oldMesh) oldMesh.visible = false;
      if (ring.current) ring.current.visible = true;
      state.invalidate();
      return;
    }
    if (m !== "drop") {
      mode.current = "drop";
      start.current = CLOCK.value;
      g.visible = true;
      if (upgrade) g.scale.set(1, 0.001, 1);
      else g.position.y = DROP_H;
      if (ring.current) ring.current.visible = true;
    }
    // Đồng hồ không bao giờ lùi, nhưng vẫn chặn dưới 0 để quân không thể kẹt ngoài tầm nhìn.
    const t = Math.max(0, CLOCK.value - (start.current ?? CLOCK.value));
    if (upgrade) {
      // Nhà thu nhỏ biến mất, thành phố mọc lên từ mặt đất.
      const shrink = Math.max(0, 1 - t / 0.28);
      if (oldMesh) {
        oldMesh.scale.setScalar(shrink);
        oldMesh.visible = shrink > 0;
      }
      const k = Math.min(1, Math.max(0, (t - 0.15) / 0.5));
      const ease = 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;
      g.scale.set(1, Math.max(0.001, ease), 1);
      g.position.y = 0;
      if (t < 0.7) state.invalidate();
      else mode.current = "static";
      return;
    }
    g.position.y = dropHeight(t);
    if (t < FALL_S + Math.max(BOUNCE_S, DUST_S)) state.invalidate();
    else mode.current = "static";
  });

  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <group ref={body} visible={!isNew}>
        <mesh
          ref={solid}
          geometry={kit.geometry[kind]}
          material={kit.material(color)}
          castShadow
          receiveShadow
          dispose={null}
        />
        {/* Phần bị núi / cây che vẫn hiện viền màu người chơi. */}
        <mesh
          ref={xray}
          geometry={kit.geometry[kind]}
          material={kit.xrayMaterial(color)}
          renderOrder={20}
          dispose={null}
        />
      </group>
      {upgrade && (
        <mesh
          ref={old}
          geometry={kit.geometry.SETTLEMENT}
          material={kit.material(color)}
          castShadow
          dispose={null}
        />
      )}
      {isNew && !upgrade && <Dust startAt={start} />}
      {blobbed && (
        <mesh
          ref={blob}
          geometry={kit.blob}
          material={kit.blobMat}
          position={[0.03, 0.004, 0.03]}
          dispose={null}
        />
      )}
      {fresh && kind !== "ROAD" && (
        <mesh
          ref={ring}
          geometry={kit.ring}
          material={kit.glowMaterial(color)}
          position={[0, 0.006, 0]}
          dispose={null}
        />
      )}
    </group>
  );
}

/** Dải sáng chạy dọc các đoạn của Con đường dài nhất. */
function RouteGlow({ edges, geo }: { edges: string[]; geo: BoardGeometry }) {
  const bar = useDisposable(() => new BoxGeometry(0.5, 0.016, 0.03), []);
  const mats = useDisposable(() => {
    const list = edges.map(
      () =>
        new MeshBasicMaterial({
          color: "#ffd75e",
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
          toneMapped: false,
        }),
    );
    return { list, dispose: () => list.forEach((m) => m.dispose()) };
  }, [edges.length]);
  useFrame(() => {
    const t = CLOCK.value;
    mats.list.forEach((m, i) => {
      const wave = (Math.sin(t * 3.2 - i * 0.9) + 1) / 2;
      m.opacity = 0.18 + wave ** 2 * 0.75;
    });
  });
  return (
    <>
      {edges.map((id, i) => {
        const pose = edgePose(geo, id, TILE_TOP + 0.078);
        if (!pose || !mats.list[i]) return null;
        return (
          <mesh
            key={id}
            geometry={bar}
            material={mats.list[i]}
            position={pose.pos}
            rotation={[0, pose.rotY, 0]}
            dispose={null}
          />
        );
      })}
    </>
  );
}

/** Cờ hiệu Đạo quân mạnh nhất cắm trên công trình lớn nhất của người giữ. */
function ArmyFlag({
  pos,
  color,
}: {
  pos: [number, number, number];
  color: string;
}) {
  const kit = useDisposable(() => {
    const flag = new PlaneGeometry(0.16, 0.1, 6, 1).translate(0.08, 0, 0);
    return {
      pole: new CylinderGeometry(0.008, 0.008, 0.3, 5).translate(0, 0.15, 0),
      flag,
      base: flag.getAttribute("position").array.slice() as Float32Array,
      wood: new MeshStandardMaterial({ color: "#7a5534", flatShading: true }),
      cloth: new MeshStandardMaterial({
        color,
        emissive: "#ffcf4a",
        emissiveIntensity: 0.25,
        side: DoubleSide,
        flatShading: true,
      }),
      dispose() {
        this.pole.dispose();
        this.flag.dispose();
        this.wood.dispose();
        this.cloth.dispose();
      },
    };
  }, [color]);
  useFrame(() => {
    const pos2 = kit.flag.getAttribute("position");
    const t = CLOCK.value;
    for (let i = 0; i < pos2.count; i++) {
      const x = kit.base[i * 3];
      pos2.setZ(i, Math.sin(t * 5 + x * 30) * 0.02 * (x / 0.16));
    }
    pos2.needsUpdate = true;
  });
  return (
    <group position={[pos[0] + 0.02, pos[1] + 0.2, pos[2] - 0.02]}>
      <mesh geometry={kit.pole} material={kit.wood} castShadow dispose={null} />
      <mesh
        geometry={kit.flag}
        material={kit.cloth}
        position={[0.008, 0.25, 0]}
        castShadow
        dispose={null}
      />
    </group>
  );
}

/** Mọi quân trên bàn: đường, nhà, thành phố; danh hiệu Con đường dài nhất / Đạo quân mạnh nhất. */
export default function Pieces({
  view,
  geo,
  colorOf,
  fresh,
  cine,
}: {
  view: CatanView;
  geo: BoardGeometry;
  colorOf: (playerId: string) => string;
  fresh?: { vertices: Set<string>; edges: Set<string> };
  /** Bộ điều phối phim xây dựng (null = không có phim, chỉ hiệu ứng rơi). */
  cine?: CineDirector | null;
}) {
  const kit = usePieceKit();
  const batch = useDisposable(() => new PieceBatch(kit), [kit]);
  // Quân có sẵn lúc mở bàn thì không chạy hiệu ứng rơi; chỉ quân mới xây sau đó mới rơi.
  const [initial] = useState(
    () =>
      new Set([
        ...Object.keys(view.roads).map((e) => `r:${e}`),
        ...Object.entries(view.buildings).map(([v, b]) => `b:${v}:${b.type}`),
      ]),
  );
  const routeHolder = view.awards.longestRoute;
  const route = useMemo(
    () =>
      routeHolder
        ? longestTrail(
            view.board.edges,
            view.roads,
            view.buildings,
            routeHolder,
          )
        : [],
    [routeHolder, view.board.edges, view.roads, view.buildings],
  );
  const armyHolder = view.awards.largestArmy;
  const armyAt = useMemo(() => {
    if (!armyHolder) return null;
    const own = Object.entries(view.buildings).filter(
      ([, b]) => b.owner === armyHolder,
    );
    const best = own.find(([, b]) => b.type === "CITY") ?? own[0];
    const v = best && geo.vertex.get(best[0]);
    return v ? ([v.x, TILE_TOP, v.y] as [number, number, number]) : null;
  }, [armyHolder, view.buildings, geo]);

  return (
    <>
      <primitive object={batch.root} />
      {Object.entries(view.roads).map(([edgeId, owner]) => {
        const pose = edgePose(geo, edgeId);
        if (!pose) return null;
        const key = `r:${edgeId}`;
        return (
          <Piece
            key={key}
            kind="ROAD"
            color={colorOf(owner)}
            pos={pose.pos}
            rotY={pose.rotY}
            isNew={!initial.has(key)}
            fresh={!!fresh?.edges.has(edgeId)}
            cine={cine}
            cineKey={key}
            batch={batch}
          />
        );
      })}
      {Object.entries(view.buildings).map(([vertexId, b]) => {
        const v = geo.vertex.get(vertexId);
        if (!v) return null;
        const key = `b:${vertexId}:${b.type}`;
        // Quay mặt nhà ra xa tâm đảo cho dễ nhìn.
        const rotY =
          -Math.atan2(v.y - geo.center[1], v.x - geo.center[0]) + Math.PI / 2;
        return (
          <Piece
            key={key}
            kind={b.type}
            color={colorOf(b.owner)}
            pos={[v.x, TILE_TOP, v.y]}
            rotY={rotY}
            isNew={!initial.has(key)}
            fresh={!!fresh?.vertices.has(vertexId)}
            cine={cine}
            cineKey={key}
            batch={batch}
          />
        );
      })}
      {route.length > 0 && <RouteGlow edges={route} geo={geo} />}
      {armyAt && armyHolder && (
        <ArmyFlag pos={armyAt} color={colorOf(armyHolder)} />
      )}
    </>
  );
}
