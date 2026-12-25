import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  type CanvasTexture,
  DodecahedronGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
} from "three";
import type { Terrain } from "../../../../../lib/games/catan/types";
import {
  clamp01,
  easeInOutCubic,
  easeOutCubic,
  seg,
} from "../../../../../lib/games/catan/3d/cinematic";
import {
  IDLE_POSE,
  POSES,
  QUICK_H,
  ROB_MS,
  ROB_QUICK_MS,
  ROB_T,
  ROBBER_SCALE,
  type RobberDirector,
  type RobberEnv,
  type RobberFrame,
  type RobberJob,
  type RobberPlan,
  SPOT_OFFSET,
  type V3,
  mixPose,
  newPose,
  planRobberFilm,
  robberGlow,
  robberMotion,
  samplePose,
  copyPose,
} from "../../../../../lib/games/catan/3d/robberCinematic";
import {
  PLATE_R,
  TILE_TOP,
  hexCorner,
} from "../../../../../lib/games/catan/3d/toWorld";
import type { TerrainField } from "../../../../../lib/games/catan/3d/terrain";
import { IMPACT } from "../common";
import { type FadeTarget, xrayMaterial } from "../readability";
import { robberGeometry } from "../pieces/models";
import { playCine } from "../cinematic/sound";
import { RobberRig, glowTexture } from "./robberRig";

/** Thẻ số phản ứng theo Kẻ cướp (cảnh ghi mỗi khung, thẻ số đọc). */
export type TokenFx = {
  /** Mức tối của thẻ (0–1; 1 = tối đi 55%). */
  dark: Map<string, number>;
  /** Thẻ ô vừa bị đáp: bật lên, lắc lư (k: 0–1). */
  jolt: { hex: string; k: number } | null;
  /** Đang quay phim: chỉ hiện thẻ của các ô này. */
  only: Set<string> | null;
  /** Đang quay phim: thẻ bị che theo độ sâu (bình thường vẽ đè mọi thứ). */
  depth: boolean;
};

export const newTokenFx = (): TokenFx => ({
  dark: new Map(),
  jolt: null,
  only: null,
  depth: false,
});

export type StageHex = { id: string; x: number; y: number; terrain: Terrain };

export type RobberStageEnv = RobberEnv & {
  hex: (id: string) => StageHex | undefined;
  /** Chỗ Kẻ cướp đứng trên ô (bàn chân). */
  spot: (id: string) => V3 | null;
  /** Tấm phủ tối bám theo mặt đất của ô (giữ sẵn). */
  plate: (id: string) => BufferGeometry | null;
  /** Màu đất của ô (tô một phần đá văng). */
  soil: (id: string) => string;
};

/**
 * Chỗ đứng của Kẻ cướp trên ô: trước thẻ số, lệch ~0,35 về phía camera mặc định (+z); trong vài vị
 * trí quanh đó chọn chỗ bằng phẳng nhất, gần độ cao tâm ô (tránh vách núi, hố mỏ, lòng sông).
 */
export function robberSpot(
  field: TerrainField,
  hex: { id: string; x: number; y: number },
): V3 {
  const h0 = field.y(hex, hex.x, hex.y);
  let best: V3 = [hex.x, h0, hex.y + SPOT_OFFSET];
  let bestScore = Infinity;
  const e = 0.06;
  [0, 0.35, -0.35, 0.7, -0.7].forEach((a, ai) =>
    [SPOT_OFFSET, 0.3, 0.42].forEach((r, ri) => {
      const x = hex.x + Math.sin(a) * r;
      const z = hex.y + Math.cos(a) * r;
      const y = field.peak(hex, x, z);
      let slope = 0;
      for (const [ox, oz] of [
        [e, 0],
        [-e, 0],
        [0, e],
        [0, -e],
      ])
        slope = Math.max(slope, Math.abs(field.peak(hex, x + ox, z + oz) - y));
      const score =
        slope * 6 + Math.abs(y - h0) * 1.5 + ai * 0.012 + ri * 0.008;
      if (score < bestScore) {
        bestScore = score;
        best = [x, field.y(hex, x, z), z];
      }
    }),
  );
  return best;
}

/** Tấm phủ hình lục giác bám theo mặt đất của ô (6 tam giác chia lưới), nhô lên `lift`. */
export function drapedHex(
  field: TerrainField,
  hex: { id: string; x: number; y: number },
  rings = 12,
  lift = 0.012,
): BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (let s = 0; s < 6; s++) {
    const [ax, az] = hexCorner(hex.x, hex.y, s, PLATE_R);
    const [bx, bz] = hexCorner(hex.x, hex.y, (s + 1) % 6, PLATE_R);
    const base = pos.length / 3;
    const id = (i: number, j: number) => base + (i * (i + 1)) / 2 + j;
    for (let i = 0; i <= rings; i++)
      for (let j = 0; j <= i; j++) {
        const x = hex.x + ((ax - hex.x) * i + (bx - ax) * j) / rings;
        const z = hex.y + ((az - hex.y) * i + (bz - az) * j) / rings;
        pos.push(x, field.y(hex, x, z) + lift, z);
      }
    for (let i = 0; i < rings; i++)
      for (let j = 0; j <= i; j++) {
        index.push(id(i, j), id(i + 1, j + 1), id(i + 1, j));
        if (j < i) index.push(id(i, j), id(i, j + 1), id(i + 1, j + 1));
      }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  return g;
}

/** Thêm độ trong suốt riêng từng bản sao (thuộc tính aAlpha) cho vật liệu chuẩn / cơ bản. */
function withInstanceAlpha<M extends Material>(m: M): M {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float aAlpha;\nvarying float vAlpha;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvAlpha = aAlpha;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vAlpha;")
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.a *= vAlpha;",
      );
  };
  m.customProgramCacheKey = () => "inst-alpha";
  return m;
}

/** Bộ sinh số giả ngẫu nhiên theo hạt (hiệu ứng tua lại vẫn giống hệt). */
function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hashId = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Một cụm bụi: sinh ở t0, bay ra theo v (easeOut), phồng s0 → s1, mờ dần. */
type Puff = {
  t0: number;
  life: number;
  o: V3;
  v: V3;
  s0: number;
  s1: number;
  a0: number;
  square: boolean;
};

type Rock = {
  a: number;
  sp: number;
  vy: number;
  s: number;
  wx: number;
  wy: number;
};

type Cloud = { o: V3; r: number }[];

const DUST_MAX = 64;
const TRAIL_MAX = 12;
const ROCKS = 24;
const CRACKS = 9;
const CRACK_SEG = 5;
const CLOUD_BLOBS = 9;
const G = 6.5;

/** Vết nứt toả ra từ điểm đáp: dải hẹp gồ ghề bám mặt đất, lan dần (shader cắt theo độ dài). */
class Cracks {
  readonly mesh: Mesh;
  private readonly geo: BufferGeometry;
  private readonly mat: ShaderMaterial;
  private readonly grow: number[] = new Array(CRACKS).fill(0);

  constructor() {
    const joints = CRACK_SEG + 1;
    const n = CRACKS * joints * 2;
    this.geo = new BufferGeometry();
    const pos = new BufferAttribute(new Float32Array(n * 3), 3);
    pos.setUsage(DynamicDrawUsage);
    this.geo.setAttribute("position", pos);
    const crack = new Float32Array(n * 2);
    const index: number[] = [];
    for (let c = 0; c < CRACKS; c++)
      for (let j = 0; j < joints; j++) {
        const v = (c * joints + j) * 2;
        crack.set([j / CRACK_SEG, c, j / CRACK_SEG, c], v * 2);
        if (j < CRACK_SEG) index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
      }
    this.geo.setAttribute("aCrack", new BufferAttribute(crack, 2));
    this.geo.setIndex(index);
    this.mat = new ShaderMaterial({
      uniforms: {
        uGrow: { value: this.grow },
        uColor: { value: new Color("#2a1e14") },
        uOpacity: { value: 0.85 },
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      vertexShader: /* glsl */ `
attribute vec2 aCrack;
uniform float uGrow[${CRACKS}];
varying float vCut;
varying float vDist;
void main() {
  int i = int(aCrack.y + 0.5);
  vCut = uGrow[i] - aCrack.x;
  vDist = aCrack.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vCut;
varying float vDist;
void main() {
  if (vCut < 0.0) discard;
  gl_FragColor = vec4(uColor, uOpacity * (1.0 - 0.4 * vDist));
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
  }

  /** Dựng lại 9 vết nứt quanh `p` (bám mặt đất), theo hạt `seed`. */
  place(p: V3, seed: number, ground: (x: number, z: number) => number) {
    const r = rng(seed);
    const pos = this.geo.getAttribute("position") as BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let c = 0; c < CRACKS; c++) {
      const a = (c / CRACKS) * Math.PI * 2 + r() * 0.4;
      const len = 0.25 + r() * 0.35;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      let jx = 0;
      for (let j = 0; j <= CRACK_SEG; j++) {
        const k = j / CRACK_SEG;
        if (j > 0) jx += (r() - 0.5) * 0.05;
        const cx = p[0] + dx * len * k - dz * jx;
        const cz = p[2] + dz * len * k + dx * jx;
        const w = 0.009 * (1 - 0.7 * k) + 0.002;
        const v = (c * (CRACK_SEG + 1) + j) * 2;
        for (const [side, vi] of [
          [1, v],
          [-1, v + 1],
        ]) {
          const x = cx - dz * w * side;
          const z = cz + dx * w * side;
          arr.set([x, ground(x, z) + 0.012, z], vi * 3);
        }
      }
    }
    pos.needsUpdate = true;
    this.geo.computeBoundingSphere();
  }

  /** τ: ms sau lúc đáp; < 0 thì ẩn. */
  update(tau: number) {
    if (tau < 0 || tau > 3200) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    for (let c = 0; c < CRACKS; c++)
      this.grow[c] = easeOutCubic(seg(tau, 0, 256 + c * 16));
    this.mat.uniforms.uOpacity.value = 0.85 * (1 - seg(tau, 1920, 3200));
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}

/**
 * Dựng cảnh của Kẻ cướp: quân Cướp có khung xương, hiệu ứng phim (sóng xung kích, đá văng, bụi,
 * vệt bóng tím, vết nứt, mây đen, ô tối dần) và trạng thái thẻ số. Mọi thứ tính lại từ `t` mỗi
 * khung (tua được); hạt bụi / đá dùng InstancedMesh cố định, không tạo vật liệu mới trong phim.
 */
export class RobberStage {
  readonly root = new Group();
  readonly rig: RobberRig;
  readonly tokens = newTokenFx();
  private readonly glowMap: CanvasTexture;
  private readonly xray: Mesh;
  private readonly pool: Mesh;
  private readonly dust: InstancedMesh;
  private readonly dustAlpha: InstancedBufferAttribute;
  private readonly trail: InstancedMesh;
  private readonly trailAlpha: InstancedBufferAttribute;
  private readonly rocks: InstancedMesh;
  private readonly rings: [Mesh, Mesh];
  private readonly cracks = new Cracks();
  private readonly clouds: InstancedMesh;
  private readonly cloudAlpha: InstancedBufferAttribute;
  private readonly plates: [Mesh, Mesh];
  private readonly owned: { dispose: () => void }[] = [];
  private readonly obj = new Object3D();
  private readonly m4 = new Matrix4();
  private readonly pose = newPose();
  private readonly pose2 = newPose();
  private readonly motion = { u: 0, lift: 0, flip: 0, stretch: 1 };
  private readonly cloudShapes = new Map<string, Cloud>();
  /** Phim đang dựng (số thứ tự nhật ký). */
  private seq = -1;
  private puffs: Puff[] = [];
  private rockSpec: Rock[] = [];
  private trailPts: { t0: number; p: V3 }[] = [];
  private lastT = 0;
  private hover = 0;
  private hoverAtStart = 0;
  private yaw = 0;
  private impactSet = false;
  private readonly rockColors = [
    new Color("#7a6a58"),
    new Color("#5e5246"),
    new Color(),
  ];
  private readonly only = new Set<string>();
  private dustN = 0;
  private trailN = 0;

  constructor() {
    this.glowMap = glowTexture();
    this.rig = new RobberRig(this.glowMap);
    this.root.add(this.rig.root);

    // Bóng viền xuyên vật cản (chỉ lúc đứng yên): khối đơn giản cùng dáng.
    this.xray = new Mesh(
      this.own(robberGeometry()),
      this.own(xrayMaterial("#9b6bff")),
    );
    this.xray.renderOrder = 20;
    this.xray.scale.setScalar(1.85);
    this.root.add(this.xray);

    // Vệt sáng tím trên đất trước mặt (ánh mắt).
    const poolMat = this.own(
      new MeshBasicMaterial({
        map: this.glowMap,
        color: "#9b6bff",
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    this.pool = new Mesh(
      this.own(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
      poolMat,
    );
    this.pool.renderOrder = 4;
    this.root.add(this.pool);

    const alphaAttr = (n: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(n), 1);
      a.setUsage(DynamicDrawUsage);
      return a;
    };

    // Bụi (xoáy chân, bật nhảy, đáp đất): một InstancedMesh, mỗi cụm mờ riêng.
    const dustGeo = this.own(new IcosahedronGeometry(1, 1));
    this.dustAlpha = alphaAttr(DUST_MAX);
    dustGeo.setAttribute("aAlpha", this.dustAlpha);
    this.dust = new InstancedMesh(
      dustGeo,
      this.own(
        withInstanceAlpha(
          new MeshStandardMaterial({
            color: "#cdb894",
            roughness: 1,
            transparent: true,
            depthWrite: false,
          }),
        ),
      ),
      DUST_MAX,
    );
    this.dust.frustumCulled = false;
    this.dust.count = 0;
    this.root.add(this.dust);

    // Vệt bóng tím phía sau khi bay.
    const trailGeo = this.own(new SphereGeometry(1, 8, 6));
    this.trailAlpha = alphaAttr(TRAIL_MAX);
    trailGeo.setAttribute("aAlpha", this.trailAlpha);
    this.trail = new InstancedMesh(
      trailGeo,
      this.own(
        withInstanceAlpha(
          new MeshBasicMaterial({
            color: "#b07cff",
            transparent: true,
            depthWrite: false,
          }),
        ),
      ),
      TRAIL_MAX,
    );
    this.trail.frustumCulled = false;
    this.trail.count = 0;
    this.root.add(this.trail);

    // Đá văng: 24 mảnh 12 mặt, 3 màu (2 màu đá, 1 màu đất của ô).
    this.rocks = new InstancedMesh(
      this.own(new DodecahedronGeometry(0.03, 0)),
      this.own(new MeshStandardMaterial({ roughness: 0.9, flatShading: true })),
      ROCKS,
    );
    this.rocks.castShadow = true;
    this.rocks.frustumCulled = false;
    for (let i = 0; i < ROCKS; i++)
      this.rocks.setColorAt(i, this.rockColors[0]);
    this.rocks.visible = false;
    this.root.add(this.rocks);

    // Sóng xung kích: vòng kem và vòng tím sát mặt đất.
    const ring = (inner: number, color: string, opacity: number) => {
      const m = new Mesh(
        this.own(new RingGeometry(inner, 1, 40).rotateX(-Math.PI / 2)),
        this.own(
          new MeshBasicMaterial({
            color,
            transparent: true,
            opacity,
            side: DoubleSide,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -4,
            polygonOffsetUnits: -4,
          }),
        ),
      );
      m.visible = false;
      m.renderOrder = 5;
      this.root.add(m);
      return m;
    };
    this.rings = [ring(0.85, "#f4e6c8", 0.85), ring(0.9, "#b07cff", 0.7)];

    this.root.add(this.cracks.mesh);
    this.owned.push(this.cracks);

    // Mây đen: ô hiện tại và ô cũ (đang tan), 9 khối mỗi đám.
    const cloudGeo = this.own(new IcosahedronGeometry(1, 0));
    this.cloudAlpha = alphaAttr(CLOUD_BLOBS * 2);
    cloudGeo.setAttribute("aAlpha", this.cloudAlpha);
    this.clouds = new InstancedMesh(
      cloudGeo,
      this.own(
        withInstanceAlpha(
          new MeshStandardMaterial({
            color: "#3a3346",
            roughness: 1,
            flatShading: true,
            transparent: true,
          }),
        ),
      ),
      CLOUD_BLOBS * 2,
    );
    this.clouds.castShadow = true;
    this.clouds.frustumCulled = false;
    this.root.add(this.clouds);

    // Ô bị chặn tối dần sang #2E2A36 (45%), ô cũ sáng lại.
    const plate = () => {
      const m = new Mesh(
        undefined,
        this.own(
          new MeshBasicMaterial({
            color: "#2e2a36",
            transparent: true,
            opacity: 0,
            depthWrite: false,
            side: DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        ),
      );
      m.visible = false;
      m.renderOrder = 3;
      this.root.add(m);
      return m;
    };
    this.plates = [plate(), plate()];
  }

  private own<T extends { dispose: () => void }>(x: T): T {
    this.owned.push(x);
    return x;
  }

  /** Dựng sẵn hạt bụi, đá, vệt bóng cho phim mới (xác định theo số thứ tự). */
  private prepare(job: RobberJob, plan: RobberPlan, env: RobberStageEnv) {
    const r = rng(job.seq * 7919 + 17);
    const { p0, p1 } = plan;
    const puffs: Puff[] = [];
    const ring = (
      t0: number,
      at: V3,
      n: number,
      size: number,
      radius: number,
      life: number,
    ) => {
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2;
        const b = r() * Math.PI * 2;
        const ox = at[0] + Math.cos(a) * radius;
        const oz = at[2] + Math.sin(a) * radius;
        const sp = (0.1 + r() * 0.25) * size;
        const s = 0.025 * size * (0.6 + r() * 0.8);
        puffs.push({
          t0,
          life,
          o: [ox, env.ground(ox, oz) + 0.02, oz],
          v: [Math.cos(b) * sp, 0.08 + r() * 0.15 * size, Math.sin(b) * sp],
          s0: s,
          s1: s,
          a0: 0.8,
          square: false,
        });
      }
    };
    if (job.film) {
      for (let t0 = ROB_T.swirl; t0 < ROB_T.launch; t0 += ROB_T.swirlGap)
        ring(t0, p0, 3, 0.7, 0.14, 550);
      ring(ROB_T.launch, p0, 16, 1.4, 0, 550);
      for (let i = 0; i < 26; i++) {
        const a = r() * Math.PI * 2;
        const sp = 0.3 + r() * 0.35;
        const g = 0.6 + r() * 1.1;
        puffs.push({
          t0: ROB_T.impact,
          life: 1300,
          o: [p1[0], p1[1] + 0.03, p1[2]],
          v: [Math.cos(a) * sp, 0.15 + r() * 0.35, Math.sin(a) * sp],
          s0: 0.06 * 0.5,
          s1: 0.06 * (0.5 + g),
          a0: 0.7,
          square: true,
        });
      }
      this.rockSpec = Array.from({ length: ROCKS }, () => ({
        a: r() * Math.PI * 2,
        sp: 0.6 + r() * 1.1,
        vy: 1.4 + r() * 1.6,
        s: 0.6 + r() * 1.2,
        wx: r() * 10,
        wy: r() * 10,
      }));
      this.rockColors[2].set(env.soil(job.to)).multiplyScalar(0.8);
      for (let i = 0; i < ROCKS; i++)
        this.rocks.setColorAt(i, this.rockColors[i % 3]);
      if (this.rocks.instanceColor) this.rocks.instanceColor.needsUpdate = true;
      // Vệt bóng: vị trí thân ở từng mốc 45 ms khi bay.
      this.trailPts = [];
      for (let t0 = ROB_T.launch; t0 < ROB_T.impact; t0 += ROB_T.trailGap) {
        const m = robberMotion(t0);
        const x = p0[0] + (p1[0] - p0[0]) * m.u;
        const z = p0[2] + (p1[2] - p0[2]) * m.u;
        const g = p0[1] + (p1[1] - p0[1]) * m.u;
        this.trailPts.push({ t0, p: [x, g + m.lift + 0.28, z] });
      }
      this.cracks.place(p1, job.seq * 31 + 7, env.ground);
    } else ring(ROB_QUICK_MS, p1, 12, 1, 0.05, 550);
    this.puffs = puffs;
  }

  private cloudShape(id: string): Cloud {
    let c = this.cloudShapes.get(id);
    if (!c) {
      const r = rng(hashId(id));
      c = Array.from({ length: CLOUD_BLOBS }, () => ({
        o: [(r() - 0.5) * 0.55, r() * 0.08, (r() - 0.5) * 0.35] as V3,
        r: 0.11 + r() * 0.08,
      }));
      this.cloudShapes.set(id, c);
    }
    return c;
  }

  /** Đặt một đám mây vào vị trí `slot` (0 / 1). */
  private setCloud(
    slot: number,
    hex: { id: string; x: number; y: number } | undefined,
    scale: number,
    alpha: number,
    time: number,
  ) {
    const base = slot * CLOUD_BLOBS;
    const on = !!hex && scale > 0.01 && alpha > 0.02;
    const shape = hex ? this.cloudShape(hex.id) : null;
    const spin = time * 0.3 + slot;
    const c = Math.cos(spin);
    const s = Math.sin(spin);
    for (let i = 0; i < CLOUD_BLOBS; i++) {
      const o = this.obj;
      if (on && shape && hex) {
        const b = shape[i];
        const x = (b.o[0] * c - b.o[2] * s) * scale;
        const z = (b.o[0] * s + b.o[2] * c) * scale;
        o.position.set(
          hex.x + x,
          TILE_TOP + 1 + Math.sin(time * 1.3 + slot) * 0.03 + b.o[1] * scale,
          hex.y + z,
        );
        o.rotation.set(0, spin, 0);
        o.scale.set(b.r * 1.3 * scale, b.r * 0.8 * scale, b.r * scale);
      } else o.scale.setScalar(0);
      o.updateMatrix();
      this.clouds.setMatrixAt(base + i, o.matrix);
      this.cloudAlpha.setX(base + i, on ? alpha : 0);
    }
  }

  private setPlate(
    slot: number,
    id: string | null,
    dark: number,
    env: RobberStageEnv,
  ) {
    const m = this.plates[slot];
    const g = id && dark > 0.01 ? env.plate(id) : null;
    m.visible = !!g;
    if (g) {
      m.geometry = g;
      (m.material as MeshBasicMaterial).opacity = 0.45 * dark;
    }
    if (id)
      this.tokens.dark.set(id, Math.max(this.tokens.dark.get(id) ?? 0, dark));
  }

  /** Hiệu ứng theo t của phim / cú nhảy ngắn. */
  private effects(t: number, job: RobberJob | null, plan: RobberPlan | null) {
    // Bụi.
    let n = 0;
    for (const p of this.puffs) {
      const k = (t - p.t0) / p.life;
      if (k < 0 || k >= 1 || n >= DUST_MAX) continue;
      const e = easeOutCubic(k);
      const o = this.obj;
      o.position.set(
        p.o[0] + p.v[0] * e,
        p.o[1] + p.v[1] * e,
        p.o[2] + p.v[2] * e,
      );
      o.rotation.set(p.t0, p.t0 * 1.7, 0);
      o.scale.setScalar(p.s0 + (p.s1 - p.s0) * e);
      o.updateMatrix();
      this.dust.setMatrixAt(n, o.matrix);
      this.dustAlpha.setX(n, p.a0 * (p.square ? (1 - k) * (1 - k) : 1 - k));
      n++;
    }
    this.dust.count = n;
    if (n || this.dustN) {
      this.dust.instanceMatrix.needsUpdate = true;
      this.dustAlpha.needsUpdate = true;
    }
    this.dustN = n;

    const film = !!job?.film && !!plan;
    // Vệt bóng tím.
    n = 0;
    if (film)
      for (const p of this.trailPts) {
        const k = (t - p.t0) / ROB_T.trailLife;
        if (k < 0 || k >= 1 || n >= TRAIL_MAX) continue;
        const o = this.obj;
        o.position.set(...p.p);
        o.rotation.set(0, 0, 0);
        o.scale.setScalar(0.07 * (1 - k * 0.7));
        o.updateMatrix();
        this.trail.setMatrixAt(n, o.matrix);
        this.trailAlpha.setX(n, 0.35 * (1 - k));
        n++;
      }
    this.trail.count = n;
    if (n || this.trailN) {
      this.trail.instanceMatrix.needsUpdate = true;
      this.trailAlpha.needsUpdate = true;
    }
    this.trailN = n;

    // Sóng xung kích (nhỏ ở điểm bật, lớn khi đáp).
    const [cream, violet] = this.rings;
    cream.visible = false;
    violet.visible = false;
    if (film && plan) {
      const wave = (start: number, at: V3, sc: number) => {
        const k = seg(t, start, start + 700);
        if (t < start || k >= 1) return false;
        const s1 = (0.05 + easeOutCubic(k) * 1.1) * sc;
        const s2 = (0.05 + easeOutCubic(k) * 0.75) * sc;
        cream.position.set(at[0], at[1] + 0.015, at[2]);
        violet.position.copy(cream.position);
        cream.scale.setScalar(s1);
        violet.scale.setScalar(s2);
        (cream.material as MeshBasicMaterial).opacity = 0.85 * (1 - k);
        (violet.material as MeshBasicMaterial).opacity = 0.7 * (1 - k);
        cream.visible = true;
        violet.visible = true;
        return true;
      };
      if (!wave(ROB_T.impact, plan.p1, 1)) wave(ROB_T.launch, plan.p0, 0.55);
    }

    // Đá văng có nảy một lần (tính giải tích theo thời gian, tua được).
    const tau = (t - ROB_T.impact) / 1000;
    this.rocks.visible = film && tau >= 0 && tau < 1.8;
    if (this.rocks.visible && plan) {
      const [x0, gy, z0] = plan.p1;
      const y0 = gy + 0.03;
      const yg = gy + 0.015;
      this.rockSpec.forEach((r, i) => {
        const vx = Math.cos(r.a) * r.sp;
        const vz = Math.sin(r.a) * r.sp;
        const t1 = (r.vy + Math.sqrt(r.vy * r.vy + 2 * G * (y0 - yg))) / G;
        let x: number;
        let y: number;
        let z: number;
        let spin: number;
        if (tau < t1) {
          x = x0 + vx * tau;
          z = z0 + vz * tau;
          y = y0 + r.vy * tau - (G * tau * tau) / 2;
          spin = tau;
        } else {
          const vb = -(r.vy - G * t1) * 0.35;
          const t2 = (2 * vb) / G;
          const d = Math.min(tau - t1, t2);
          x = x0 + vx * t1 + vx * 0.5 * d;
          z = z0 + vz * t1 + vz * 0.5 * d;
          y = yg + vb * d - (G * d * d) / 2;
          spin = t1 + d;
        }
        const o = this.obj;
        o.position.set(x, Math.max(y, this.groundAt(x, z) + 0.015), z);
        o.rotation.set(r.wx * spin, r.wy * spin, 0);
        o.scale.setScalar(r.s * (1 - seg(tau / 1.8, 0.75, 1)));
        o.updateMatrix();
        this.rocks.setMatrixAt(i, o.matrix);
      });
      this.rocks.instanceMatrix.needsUpdate = true;
    }

    this.cracks.update(film ? t - ROB_T.impact : -1);
  }

  private groundAt: (x: number, z: number) => number = () => TILE_TOP;

  /**
   * Cập nhật mỗi khung (trước camera). Trả về true khi cần vẽ tiếp (phim / chuyển cảnh đang chạy).
   * `camX/camZ`: vị trí camera (chọn phía quay); `time`: đồng hồ cảnh (giây); `waiting`: đang chờ
   * chọn ô mới (lơ lửng, rung).
   */
  update(opts: {
    frame: RobberFrame | null;
    director: RobberDirector;
    env: RobberStageEnv;
    hexId: string;
    now: number;
    time: number;
    dt: number;
    camX: number;
    camZ: number;
    waiting: boolean;
  }): boolean {
    const { frame, director, env, now, time, dt } = opts;
    this.groundAt = env.ground;
    const job = frame?.job ?? null;
    const t = frame?.t ?? 0;
    const R = this.rig;
    const tok = this.tokens;
    tok.dark.clear();
    tok.jolt = null;
    tok.only = null;
    tok.depth = false;

    // Lơ lửng khi chờ chọn ô (mượt khi bật / tắt).
    this.hover += ((opts.waiting ? 1 : 0) - this.hover) * Math.min(1, dt * 6);

    let plan: RobberPlan | null = null;
    if (job) {
      if (job.seq !== this.seq) {
        this.seq = job.seq;
        const p0 = env.spot(job.from);
        const p1 = env.spot(job.to);
        if (p0 && p1) {
          director.plan = planRobberFilm(p0, p1, opts.camX, opts.camZ, env);
          this.prepare(job, director.plan, env);
        } else director.plan = null;
        this.hoverAtStart = this.hover;
        this.impactSet = false;
        this.lastT = job.late > 300 ? t : -1;
      }
      plan = director.plan;
    } else if (this.seq !== -1) {
      this.seq = -1;
      this.puffs = [];
    }

    // Âm thanh khi dòng thời gian đi qua các mốc (bỏ qua mốc đã qua lúc vào trễ).
    if (job?.film && frame) {
      const cross = (mark: number) => this.lastT < mark && t >= mark;
      if (!job.skipped || t >= ROB_T.impact) {
        if (!job.skipped && cross(0)) playCine("whoosh");
        if (!job.skipped && cross(ROB_T.launch)) playCine("whoosh");
        if (!job.skipped && cross(ROB_T.flip)) playCine("wind");
        if (cross(ROB_T.impact)) {
          playCine("boom");
          playCine("rubble");
        }
        if (cross(ROB_T.impact + 300)) playCine("thunder");
      }
      if (!this.impactSet && t >= ROB_T.impact && plan) {
        // Cây, cỏ, cừu trên ô giật nảy (đồng hồ cảnh tính bằng giây).
        this.impactSet = true;
        IMPACT.value.set(
          plan.p1[0],
          plan.p1[2],
          time - (t - ROB_T.impact) / 1000,
          1,
        );
      }
    }
    if (frame) this.lastT = t;

    // ----- Quân Cướp -----
    const hexId = director.hex ?? opts.hexId;
    let root: V3;
    let lift = 0;
    let pelvisFlip = 0;
    let stretch = 1;
    let yawGoal = Math.sin(time * 0.6) * 0.4;
    let glow = {
      eyes: 2.2 + 0.4 * Math.sin(time * 3),
      light: 0.6 + 0.3 * Math.sin(time * 3),
    };
    let flutter = 0.25;
    let yawRate = 4;
    let ground: number;
    if (job && plan) {
      const { p0, p1, dir } = plan;
      const facing = Math.atan2(dir[0], dir[1]);
      if (job.film && !job.skipped) {
        const m = robberMotion(t, this.motion);
        const g = p0[1] + (p1[1] - p0[1]) * m.u;
        root = [
          p0[0] + (p1[0] - p0[0]) * m.u,
          g + m.lift,
          p0[2] + (p1[2] - p0[2]) * m.u,
        ];
        root[1] += this.hoverAtStart * 0.28 * (1 - seg(t, 0, ROB_T.antic + 70));
        ground = g;
        lift = m.lift;
        pelvisFlip = m.flip;
        stretch = m.stretch;
        samplePose(t, this.pose);
        if (t >= ROB_MS)
          mixPose(
            this.pose,
            IDLE_POSE,
            seg(t, ROB_MS, ROB_MS + 500),
            this.pose,
          );
        // Gồng lực: thân rung nhẹ.
        if (t > 400 && t < ROB_T.launch) {
          const ch = seg(t, ROB_T.charge, ROB_T.launch);
          root[0] += Math.sin(t * 1.7) * 0.004 * ch;
          root[2] += Math.cos(t * 2.3) * 0.004 * ch;
        }
        glow = robberGlow(t);
        flutter = t > ROB_T.launch && t < ROB_T.impact ? 1 : 0.25;
        // Quay nhanh về hướng nhảy trong lúc lấy đà.
        yawGoal = facing;
        yawRate = 14;
        if (t >= 300) this.yaw = facing;
      } else if (job.film) {
        // Đã bỏ qua: đứng ở chỗ mới, tư thế đứng thẳng rồi về đứng yên.
        root = [p1[0], p1[1], p1[2]];
        ground = p1[1];
        mixPose(
          POSES.proud,
          IDLE_POSE,
          seg(now - job.skipAt, 0, 500),
          this.pose,
        );
        yawGoal = facing;
      } else {
        // Nhảy ngắn 0,5 giây (tắt phim / giảm chuyển động).
        const k = seg(t, 0, ROB_QUICK_MS);
        const e = easeInOutCubic(k);
        const g = p0[1] + (p1[1] - p0[1]) * e;
        root = [
          p0[0] + (p1[0] - p0[0]) * e,
          g + Math.sin(Math.PI * k) * QUICK_H,
          p0[2] + (p1[2] - p0[2]) * e,
        ];
        ground = g;
        lift = root[1] - g;
        mixPose(IDLE_POSE, POSES.open, Math.sin(Math.PI * k) * 0.7, this.pose);
        if (k < 1) yawGoal = facing;
      }
    } else {
      const spot = env.spot(hexId);
      root = spot ? [spot[0], spot[1], spot[2]] : [0, TILE_TOP, 0];
      ground = root[1];
      copyPose(IDLE_POSE, this.pose);
    }
    if (!job || !job.film || job.skipped || t >= ROB_MS) {
      // Đứng yên: thở nhẹ, lơ lửng + rung khi đang chờ chọn ô.
      if (this.hover > 0.001) {
        root[1] += this.hover * (0.28 + Math.sin(time * 3) * 0.05);
        root[0] += Math.sin(time * 41) * 0.012 * this.hover;
        root[2] += Math.cos(time * 37) * 0.012 * this.hover;
        lift = Math.max(lift, root[1] - ground);
      }
      this.pose.lean += Math.sin(time * 2.4) * 0.03;
      this.pose.head += -0.1 + Math.sin(time * 1.1) * 0.05;
      stretch *= 1 + 0.015 * Math.sin(time * 2.4);
    }
    // Hướng nhìn: theo hướng nhảy trong phim, đứng yên thì quay dần về phía camera mặc định.
    let d = yawGoal - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * yawRate);
    R.applyPose(this.pose);
    R.pelvis.rotation.x = pelvisFlip;
    R.root.position.set(root[0], root[1], root[2]);
    R.root.rotation.y = this.yaw;
    R.root.scale.set(
      ROBBER_SCALE / Math.sqrt(stretch),
      ROBBER_SCALE * stretch,
      ROBBER_SCALE / Math.sqrt(stretch),
    );
    R.setGlow(glow.eyes, glow.light);
    R.flutter(now, flutter);
    director.root[0] = root[0];
    director.root[1] = root[1];
    director.root[2] = root[2];
    director.rootGround = ground;
    director.env = env;

    const live = !!frame?.live;
    this.xray.visible = !live && lift < 0.05;
    this.xray.position.set(root[0], root[1], root[2]);
    // Vệt sáng tím trên đất trước mặt, nhạt đi khi bay cao.
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const px = root[0] + fx * 0.16;
    const pz = root[2] + fz * 0.16;
    this.pool.position.set(px, env.ground(px, pz) + 0.014, pz);
    this.pool.scale.setScalar(0.34 + 0.08 * Math.min(1, glow.light / 3));
    (this.pool.material as MeshBasicMaterial).opacity =
      Math.min(1, glow.light / 3.5) * 0.4 * clamp01(1 - lift * 1.5);

    // ----- Mây đen, ô bị chặn, thẻ số -----
    const hexOf = (id: string | null) => (id ? env.hex(id) : undefined);
    if (job && plan) {
      const from = job.from;
      const to = job.to;
      // Mốc đổi ô: lúc đáp (phim) hoặc lúc chạm đất (nhảy ngắn).
      const tau = job.film ? t - ROB_T.impact : t - ROB_QUICK_MS + 250;
      const grow = easeOutCubic(seg(tau, 250, job.film ? 1150 : 550));
      const fade = 1 - seg(tau, 0, job.film ? 700 : 300);
      this.setCloud(0, hexOf(to), Math.max(0.001, grow), 0.9, time);
      this.setCloud(1, hexOf(from), 1, 0.9 * fade, time);
      this.setPlate(0, to, seg(tau, 250, 1150), env);
      this.setPlate(1, from, 1 - seg(tau, 0, 900), env);
      if (job.film && tau >= 0 && tau < 600)
        tok.jolt = { hex: to, k: tau / 600 };
      if (live && job.camera) {
        // Cận cảnh: chỉ hiện thẻ số hai ô liên quan; lúc camera bay về thì hiện lại tất cả.
        if (t < ROB_T.back) {
          this.only.clear();
          this.only.add(from).add(to);
          tok.only = this.only;
        }
        tok.depth = true;
      }
    } else {
      this.setCloud(0, hexOf(hexId), 1, 0.9, time);
      this.setCloud(1, undefined, 0, 0, time);
      this.setPlate(0, hexId, 1, env);
      this.setPlate(1, null, 0, env);
    }
    this.clouds.instanceMatrix.needsUpdate = true;
    this.cloudAlpha.needsUpdate = true;

    this.effects(t, job, plan);
    return !!job || this.hover > 0.001;
  }

  /** Vật cản phía trước Kẻ cướp (và chỗ đáp khi đang quay) tự mờ đi. */
  fadeTargets(director: RobberDirector): FadeTarget[] {
    const r = director.root;
    const out: FadeTarget[] = [{ x: r[0], y: r[1] + 0.3, z: r[2], r: 0.34 }];
    const p = director.plan;
    if (director.filming && p)
      out.push({ x: p.p1[0], y: p.p1[1] + 0.25, z: p.p1[2], r: 0.4 });
    return out;
  }

  dispose() {
    this.rig.dispose();
    this.glowMap.dispose();
    this.owned.forEach((o) => o.dispose());
    this.dust.dispose();
    this.trail.dispose();
    this.rocks.dispose();
    this.clouds.dispose();
  }
}
