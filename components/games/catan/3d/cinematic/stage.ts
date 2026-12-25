import {
  BoxGeometry,
  Color,
  type BufferGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
  Euler,
} from "three";
import {
  CINE_MAX_HITS,
  CINE_T,
  type CineDirector,
  type CineFrame,
  type CineKind,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  revealAt,
  seg,
} from "../../../../../lib/games/catan/3d/cinematic";
import {
  type BoardGeometry,
  TILE_TOP,
  edgePose,
} from "../../../../../lib/games/catan/3d/toWorld";
import { HIP, SHOULDER, WORKER_SCALE, type WorkerParts } from "./workerModel";
import { playCine } from "./sound";

/**
 * Sân khấu của phim xây dựng: công nhân (tối đa 3), giàn giáo hoặc cọc mốc (đường), bụi, tia lấp
 * lánh. Tất cả dựng sẵn một lần, mỗi khung chỉ đặt lại ma trận theo dòng thời gian của phim.
 */

/** Kích thước quân (toạ độ cục bộ, trục X dọc đường / bề ngang nhà). */
export const PIECE_SIZE: Record<
  CineKind,
  { x0: number; x1: number; hz: number; h: number }
> = {
  ROAD: { x0: -0.29, x1: 0.29, hz: 0.048, h: 0.07 },
  SETTLEMENT: { x0: -0.087, x1: 0.087, hz: 0.075, h: 0.165 },
  CITY: { x0: -0.142, x1: 0.1175, hz: 0.085, h: 0.3 },
};

export type Site = {
  kind: CineKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
};

/** Vị trí và hướng của quân trên bàn (giống Pieces). */
export function siteOf(
  geo: BoardGeometry,
  kind: CineKind,
  at: string,
): Site | null {
  if (kind === "ROAD") {
    const pose = edgePose(geo, at);
    return pose
      ? { kind, x: pose.pos[0], y: TILE_TOP, z: pose.pos[2], rotY: pose.rotY }
      : null;
  }
  const v = geo.vertex.get(at);
  if (!v) return null;
  return {
    kind,
    x: v.x,
    y: TILE_TOP,
    z: v.y,
    rotY: -Math.atan2(v.y - geo.center[1], v.x - geo.center[0]) + Math.PI / 2,
  };
}

export type StageEnv = {
  ground: (x: number, z: number) => number;
  onLand: (x: number, z: number) => boolean;
  siteOf: (kind: CineKind, at: string) => Site | null;
};

type WorkerPlan = {
  from: [number, number];
  spot: [number, number];
  /** Đường: lệch sang hai bên trục đường. */
  off: number;
};

type Plan = {
  seq: number;
  site: Site;
  /** Hướng dọc đường và vuông góc (mặt XZ). */
  d: [number, number];
  p: [number, number];
  workers: WorkerPlan[];
  /** Giàn giáo: tâm lệch theo X, nửa bề ngang / sâu, chiều cao. */
  ox: number;
  hx: number;
  hz: number;
  h: number;
  prevT: number;
  sparkled: boolean;
};

type Rig = {
  root: Group;
  armL: Group;
  armR: Group;
  legL: Group;
  legR: Group;
  /** Số nhát búa đã đếm (để biết lúc vừa đập xuống). */
  beat: number | null;
};

const TAU = Math.PI * 2;
const SCAFFOLD_N = 14;
const DUST_N = 64;
const SPARK_N = 18;
const WOOD = new Color("#b8874f");
const WOOD_DARK = new Color("#8d6236");
const FLAG = new Color("#e53935");
const STRING = new Color("#f3ecd8");

const m4 = new Matrix4();
const q4 = new Quaternion();
const e3 = new Euler();
const v3 = new Vector3();
const s3 = new Vector3();
const ZERO = new Matrix4().makeScale(0, 0, 0);

/** Một đám hạt dùng chung một InstancedMesh (bụi, tia lấp lánh). */
class Particles {
  mesh: InstancedMesh;
  private p = new Float32Array(0);
  private v = new Float32Array(0);
  private born: Float32Array;
  private life: Float32Array;
  private size: Float32Array;
  private next = 0;
  private alive = 0;

  constructor(
    geometry: BufferGeometry,
    material: Material,
    private n: number,
    private gravity: number,
    private drag: number,
    private twinkle = false,
  ) {
    this.mesh = new InstancedMesh(geometry, material, n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.born = new Float32Array(n).fill(-1);
    this.life = new Float32Array(n).fill(1);
    this.size = new Float32Array(n);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, ZERO);
  }

  spawn(
    now: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
  ) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.born[i] = now;
    this.life[i] = life;
    this.size[i] = size;
    this.alive = this.n;
    this.mesh.visible = true;
  }

  /** Tung `count` hạt quanh (x, y, z) theo vòng tròn bán kính `r`. */
  puff(
    now: number,
    x: number,
    y: number,
    z: number,
    count: number,
    r = 0.02,
    speed = 0.18,
    size = 0.6,
  ) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + Math.random() * 0.8;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const k = speed * (0.6 + Math.random() * 0.6);
      this.spawn(
        now,
        x + c * r,
        y,
        z + s * r,
        c * k,
        0.08 + Math.random() * 0.12,
        s * k,
        0.45 + Math.random() * 0.35,
        size * (0.7 + Math.random() * 0.6),
      );
    }
  }

  update(now: number, dt: number) {
    if (this.alive === 0) return false;
    let any = false;
    const damp = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.n; i++) {
      const b = this.born[i];
      if (b < 0) continue;
      const k = (now - b) / this.life[i];
      if (k >= 1) {
        this.born[i] = -1;
        this.mesh.setMatrixAt(i, ZERO);
        continue;
      }
      any = true;
      const j = i * 3;
      this.v[j] *= damp;
      this.v[j + 2] *= damp;
      this.v[j + 1] = this.v[j + 1] * damp - this.gravity * dt;
      this.p[j] += this.v[j] * dt;
      this.p[j + 1] = Math.max(this.p[j + 1] + this.v[j + 1] * dt, 0);
      this.p[j + 2] += this.v[j + 2] * dt;
      const s = this.twinkle
        ? this.size[i] * (1 - k) * (0.6 + 0.4 * Math.sin(now * 30 + i * 1.7))
        : this.size[i] * Math.sin(Math.min(1, k * 3) * Math.PI * 0.5) * (1 - k);
      m4.makeScale(s, s, s).setPosition(
        this.p[j],
        this.p[j + 1],
        this.p[j + 2],
      );
      this.mesh.setMatrixAt(i, m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!any) {
      this.alive = 0;
      this.mesh.visible = false;
    }
    return any;
  }

  clear() {
    this.born.fill(-1);
    for (let i = 0; i < this.n; i++) this.mesh.setMatrixAt(i, ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.alive = 0;
    this.mesh.visible = false;
  }
}

/** Góc lệch nhỏ nhất giữa hai hướng (radian). */
const angGap = (a: number, b: number) => {
  const d = Math.abs(((((a - b + Math.PI) % TAU) + TAU) % TAU) - Math.PI);
  return d;
};

export class CineStage {
  root = new Group();
  /** Gốc toạ độ của công trường (tâm quân, xoay theo quân): giàn giáo đặt theo toạ độ cục bộ. */
  private siteGroup = new Group();
  private scaffold: InstancedMesh;
  private dust: Particles;
  private sparks: Particles;
  private rigs: Rig[];
  private plan: Plan | null = null;
  private scaffoldGeo = new BoxGeometry(1, 1, 1);
  private scaffoldMat = new MeshStandardMaterial({
    roughness: 0.85,
    flatShading: true,
  });
  private sparkGeo = new OctahedronGeometry(0.014, 0);
  /** Bụi mờ hơn bụi rơi quân (khối hạt dùng chung hình của bộ quân cờ). */
  private dustMat = new MeshStandardMaterial({
    color: "#efe6d2",
    roughness: 1,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  private sparkMat = new MeshBasicMaterial({
    color: "#ffd75e",
    toneMapped: false,
  });

  /** Quân mẫu dùng vật liệu cắt, chỉ vẽ trong lúc khởi động. */
  private probe: Mesh;

  constructor(
    parts: WorkerParts,
    dustGeo: BufferGeometry,
    probeGeo: BufferGeometry,
    probeMat: Material,
  ) {
    this.probe = new Mesh(probeGeo, probeMat);
    this.probe.castShadow = true;
    this.probe.receiveShadow = true;
    this.probe.scale.setScalar(0.001);
    this.probe.visible = false;
    this.root.name = "build-cinematic";
    this.root.visible = false;
    this.scaffold = new InstancedMesh(
      this.scaffoldGeo,
      this.scaffoldMat,
      SCAFFOLD_N,
    );
    this.scaffold.castShadow = true;
    this.scaffold.frustumCulled = false;
    for (let i = 0; i < SCAFFOLD_N; i++) {
      this.scaffold.setMatrixAt(i, ZERO);
      this.scaffold.setColorAt(i, WOOD);
    }
    this.siteGroup.add(this.scaffold);
    this.root.add(this.siteGroup);
    this.dust = new Particles(dustGeo, this.dustMat, DUST_N, 0.35, 2.6);
    this.sparks = new Particles(
      this.sparkGeo,
      this.sparkMat,
      SPARK_N,
      1.1,
      0.8,
      true,
    );
    this.root.add(this.dust.mesh, this.sparks.mesh, this.probe);
    this.rigs = [0, 1, 2].map((i) => {
      const root = new Group();
      root.scale.setScalar(WORKER_SCALE);
      root.visible = false;
      const mesh = (g: BufferGeometry) => {
        const m = new Mesh(g, parts.material);
        m.castShadow = true;
        return m;
      };
      root.add(mesh(parts.body[i % parts.body.length]));
      const limb = (g: BufferGeometry, x: number, y: number) => {
        const pivot = new Group();
        pivot.position.set(x, y, 0);
        pivot.add(mesh(g));
        root.add(pivot);
        return pivot;
      };
      const rig: Rig = {
        root,
        armL: limb(parts.arm, -SHOULDER.x, SHOULDER.y),
        armR: limb(parts.armHammer, SHOULDER.x, SHOULDER.y),
        legL: limb(parts.leg, -HIP.x, HIP.y),
        legR: limb(parts.leg, HIP.x, HIP.y),
        beat: null,
      };
      this.root.add(root);
      return rig;
    });
  }

  /** Còn hạt bụi / tia sáng đang bay (cần vẽ tiếp dù phim đã hết). */
  private particlesLive = false;

  /**
   * Cập nhật theo khung phim. `now`: giây (đồng hồ cảnh), `dt`: giây; `camX/camZ`: vị trí camera
   * (để công nhân đứng phía camera). Trả về true khi còn gì cần vẽ tiếp.
   */
  update(
    frame: CineFrame | null,
    director: CineDirector,
    env: StageEnv,
    now: number,
    dt: number,
    view: [number, number],
  ): boolean {
    const dusty = this.dust.update(now, dt);
    const sparkly = this.sparks.update(now, dt);
    this.particlesLive = dusty || sparkly;
    if (!frame) {
      if (this.plan) {
        this.plan = null;
        this.hideActors();
      }
      this.root.visible = this.particlesLive;
      return this.particlesLive;
    }
    const { job, t } = frame;
    if (!this.plan || this.plan.seq !== job.seq) {
      const site = env.siteOf(job.kind, job.at);
      if (!site) {
        this.root.visible = this.particlesLive;
        return this.particlesLive;
      }
      this.plan = this.makePlan(job.seq, site, env, view);
      this.plan.prevT = t;
      this.hideActors();
      this.setupScaffoldColors(site.kind);
      if (!job.short && job.camera) playCine("whoosh");
    }
    const plan = this.plan;
    const prev = plan.prevT;
    // Chỉ phát tiếng / tung bụi khi phim chạy tới (không phải lúc tua ngược hay nhảy cóc).
    const forward = t > prev && t - prev < 400;
    const crossed = (a: number) => forward && prev < a && t >= a;
    this.root.visible = true;
    const { site } = plan;
    this.siteGroup.position.set(site.x, site.y, site.z);
    this.siteGroup.rotation.set(0, site.rotY, 0);
    this.siteGroup.updateMatrixWorld();

    if (site.kind === "ROAD") this.updateStakes(plan, t, now, crossed);
    else this.updateScaffold(plan, t, now, crossed);
    this.updateWorkers(plan, t, now, env, director, forward);

    if (crossed(CINE_T.done) && !plan.sparkled) {
      plan.sparkled = true;
      const top = site.y + PIECE_SIZE[site.kind].h * 0.8;
      for (let i = 0; i < SPARK_N; i++) {
        const a = (i / SPARK_N) * TAU + Math.random() * 0.3;
        const k = 0.35 + Math.random() * 0.35;
        this.sparks.spawn(
          now,
          site.x + Math.cos(a) * 0.03,
          top,
          site.z + Math.sin(a) * 0.03,
          Math.cos(a) * k,
          0.55 + Math.random() * 0.4,
          Math.sin(a) * k,
          0.75 + Math.random() * 0.35,
          0.9 + Math.random() * 0.5,
        );
      }
      playCine("chime");
    }
    plan.prevT = t;
    return true;
  }

  private hideActors() {
    for (let i = 0; i < SCAFFOLD_N; i++) this.scaffold.setMatrixAt(i, ZERO);
    this.scaffold.instanceMatrix.needsUpdate = true;
    for (const r of this.rigs) {
      r.root.visible = false;
      r.beat = null;
    }
  }

  private setupScaffoldColors(kind: CineKind) {
    for (let i = 0; i < SCAFFOLD_N; i++) {
      let c = WOOD;
      if (kind === "ROAD") c = i < 2 ? WOOD_DARK : i < 4 ? FLAG : STRING;
      else if (i >= 12) c = WOOD_DARK;
      this.scaffold.setColorAt(i, c);
    }
    if (this.scaffold.instanceColor)
      this.scaffold.instanceColor.needsUpdate = true;
  }

  private makePlan(
    seq: number,
    site: Site,
    env: StageEnv,
    view: [number, number],
  ): Plan {
    const size = PIECE_SIZE[site.kind];
    const d: [number, number] = [Math.cos(site.rotY), -Math.sin(site.rotY)];
    const p: [number, number] = [Math.sin(site.rotY), Math.cos(site.rotY)];
    const workers: WorkerPlan[] = [];
    const at = (u: number, w: number): [number, number] => [
      site.x + d[0] * u + p[0] * w,
      site.z + d[1] * u + p[1] * w,
    ];
    if (site.kind === "ROAD") {
      // Hai người hai bên đường, đi theo mép đang xây; bên nào là biển thì dồn sang bên kia.
      let offs = [0.1, -0.1];
      const land = (w: number) => env.onLand(...at(0, w * 1.3));
      if (!land(0.1)) offs = [-0.1, -0.19];
      else if (!land(-0.1)) offs = [0.1, 0.19];
      for (const off of offs)
        workers.push({
          from: at(size.x0 - 0.36, off * 1.5),
          spot: at(size.x0 + 0.03, off),
          off,
        });
    } else {
      // Đứng phía camera, toả ra khoảng ±50°; tránh chỗ là biển và tránh đứng sát nhau.
      const a0 = Math.atan2(view[0], view[1]);
      const offs = site.kind === "CITY" ? [-0.87, 0.87, 1.95] : [-0.87, 0.87];
      const r = site.kind === "CITY" ? 0.215 : 0.17;
      const used: number[] = [];
      for (const off of offs) {
        let pick = a0 + off;
        for (let s = 0; s <= 8; s++) {
          const delta = (s % 2 === 0 ? 1 : -1) * Math.ceil(s / 2) * 0.35;
          const a = a0 + off + delta;
          const x = site.x + Math.sin(a) * r;
          const z = site.z + Math.cos(a) * r;
          if (env.onLand(x, z) && used.every((u) => angGap(u, a) > 0.65)) {
            pick = a;
            break;
          }
        }
        used.push(pick);
        const side = off >= 0 ? 1 : -1;
        const af = pick + side * 0.65;
        workers.push({
          from: [
            site.x + Math.sin(af) * (r + 0.42),
            site.z + Math.cos(af) * (r + 0.42),
          ],
          spot: [site.x + Math.sin(pick) * r, site.z + Math.cos(pick) * r],
          off: 0,
        });
      }
    }
    const m = site.kind === "CITY" ? 0.035 : 0.03;
    return {
      seq,
      site,
      d,
      p,
      workers,
      ox: (size.x0 + size.x1) / 2,
      hx: (size.x1 - size.x0) / 2 + m,
      hz: size.hz + m,
      h: size.h + 0.06,
      prevT: 0,
      sparkled: false,
    };
  }

  /** Đặt một thanh gỗ (khối đơn vị) theo tâm, kích thước, góc xoay cục bộ. */
  private put(
    i: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    rz = 0,
  ) {
    if (sx <= 1e-4 || sy <= 1e-4 || sz <= 1e-4) {
      this.scaffold.setMatrixAt(i, ZERO);
      return;
    }
    q4.setFromEuler(e3.set(rx, 0, rz));
    m4.compose(v3.set(x, y, z), q4, s3.set(sx, sy, sz));
    this.scaffold.setMatrixAt(i, m4);
  }

  /**
   * Cột nghiêng quanh chân (bx, bz): trục đứng xoay (rx, rz) rồi đặt tâm ở nửa chiều cao.
   */
  private putPole(
    i: number,
    bx: number,
    bz: number,
    h: number,
    w: number,
    rx: number,
    rz: number,
    lift = 0,
  ) {
    q4.setFromEuler(e3.set(rx, 0, rz));
    v3.set(0, h / 2, 0).applyQuaternion(q4);
    this.put(i, bx + v3.x, lift + v3.y, bz + v3.z, w, h, w, rx, rz);
  }

  private updateScaffold(
    plan: Plan,
    t: number,
    now: number,
    crossed: (a: number) => boolean,
  ) {
    const { ox, hx, hz, h } = plan;
    const corners: [number, number][] = [
      [ox - hx, hz],
      [ox + hx, hz],
      [ox + hx, -hz],
      [ox - hx, -hz],
    ];
    const tear = (i: number) =>
      seg(
        t,
        CINE_T.teardown + (i % 4) * 55,
        CINE_T.teardown + 420 + (i % 4) * 55,
      );
    // 4 cột: mọc lên (vọt quá rồi về), lệch nhau 90 ms; tháo: nghiêng ra ngoài, thu nhỏ, biến mất.
    corners.forEach(([cx, cz], i) => {
      const a = CINE_T.scaffold + i * CINE_T.poleGap;
      const e = t < a ? 0 : easeOutBack(seg(t, a, a + CINE_T.poleRise));
      const k = tear(i);
      const s = 1 - k;
      this.putPole(
        i,
        cx,
        cz,
        h * e * s,
        0.014 * Math.min(1, e * 3) * s,
        Math.sign(cz) * k * 1.1,
        -Math.sign(cx - ox) * k * 1.1,
      );
      if (crossed(a + CINE_T.poleRise * 0.55)) {
        this.worldPuff(now, plan, cx, cz, 4, 0.5);
        playCine("clack");
      }
    });
    // Ván ngang 2 tầng × 4 mặt, nối dần từ góc này sang góc kia; 2 thanh chéo ở mặt trước / sau.
    const levels = [0.42, 0.88];
    let idx = 4;
    for (let lv = 0; lv < 2; lv++) {
      for (let side = 0; side < 4; side++) {
        const [ax, az] = corners[side];
        const [bx, bz] = corners[(side + 1) % 4];
        const a = CINE_T.planks + (lv * 4 + side) * 35;
        const e = easeOutCubic(seg(t, a, a + 240));
        const k = tear(side + lv);
        const len = Math.hypot(bx - ax, bz - az) * e * (1 - k);
        const ux = (bx - ax) / Math.hypot(bx - ax, bz - az);
        const uz = (bz - az) / Math.hypot(bx - ax, bz - az);
        // Ván nằm ngoài cột một chút.
        const nx = uz;
        const nz = -ux;
        const y = h * levels[lv] * (1 - k * 0.9);
        const cx = ax + (ux * len) / 2 + nx * 0.012;
        const cz = az + (uz * len) / 2 + nz * 0.012;
        const alongX = Math.abs(ux) > 0.5;
        this.put(
          idx++,
          cx,
          y,
          cz,
          alongX ? len : 0.024 * (1 - k),
          0.009 * (1 - k),
          alongX ? 0.024 * (1 - k) : len,
          alongX ? 0 : k * 0.8,
          alongX ? k * 0.8 : 0,
        );
      }
    }
    for (let b = 0; b < 2; b++) {
      const z = (b === 0 ? hz : -hz) + (b === 0 ? 0.016 : -0.016);
      const e = easeOutCubic(seg(t, 1560 + b * 60, 1800));
      const k = tear(b + 2);
      const x0 = ox - hx;
      const y0 = 0.03;
      const dx = 2 * hx;
      const dy = h * 0.86 - y0;
      const full = Math.hypot(dx, dy);
      const len = full * e * (1 - k);
      const ang = Math.atan2(dy, dx);
      this.put(
        12 + b,
        x0 + (Math.cos(ang) * len) / 2,
        y0 + (Math.sin(ang) * len) / 2,
        z,
        len,
        0.008 * (1 - k),
        0.012 * (1 - k),
        0,
        ang,
      );
    }
    this.scaffold.instanceMatrix.needsUpdate = true;
    if (crossed(CINE_T.teardown + 60)) {
      for (const [cx, cz] of corners)
        this.worldPuff(now, plan, cx, cz, 4, 0.8, 0.3);
      this.worldPuff(now, plan, ox, 0, 6, 0.9, 0.35);
      playCine("fall");
    }
  }

  /** Đường: 2 cọc mốc cờ đỏ ở hai đầu + dây căng giữa hai cọc. */
  private updateStakes(
    plan: Plan,
    t: number,
    now: number,
    crossed: (a: number) => boolean,
  ) {
    const size = PIECE_SIZE.ROAD;
    const H = 0.13;
    const ends = [size.x0 - 0.035, size.x1 + 0.035];
    ends.forEach((x, i) => {
      const a = CINE_T.scaffold + i * 160;
      const e = t < a ? 0 : easeOutBack(seg(t, a, a + 300));
      const k = seg(
        t,
        CINE_T.teardown + 120 + i * 80,
        CINE_T.teardown + 450 + i * 80,
      );
      const s = 1 - k;
      const lift = k * 0.12;
      // Cọc cắm từ trên xuống (rơi rồi nảy).
      const drop = (1 - Math.min(1, e)) * 0.15;
      if (e <= 0 || s <= 0) {
        this.put(i, 0, 0, 0, 0, 0, 0);
        this.put(2 + i, 0, 0, 0, 0, 0, 0);
      } else {
        this.put(i, x, H / 2 + drop + lift, 0, 0.012 * s, H * s, 0.012 * s);
        this.put(
          2 + i,
          x + 0.024 * s,
          H - 0.018 + drop + lift,
          0,
          0.046 * s,
          0.028 * s,
          0.004,
        );
      }
      if (crossed(a + 160)) {
        this.worldPuff(now, plan, x, 0, 4, 0.5);
        playCine("clack");
      }
    });
    // Dây căng: kéo từ cọc đầu sang cọc cuối, tháo thì cuộn lại trước khi nhổ cọc.
    const e =
      easeOutCubic(seg(t, 1380, 1700)) *
      (1 - seg(t, CINE_T.teardown, CINE_T.teardown + 160));
    const len = (ends[1] - ends[0]) * e;
    this.put(4, ends[0] + len / 2, H * 0.72, 0, len, 0.0035, 0.0035);
    for (let i = 5; i < SCAFFOLD_N; i++) this.scaffold.setMatrixAt(i, ZERO);
    this.scaffold.instanceMatrix.needsUpdate = true;
    if (crossed(CINE_T.teardown + 140)) playCine("fall");
  }

  /** Tung bụi ở điểm cục bộ (x, z) của công trường. */
  private worldPuff(
    now: number,
    plan: Plan,
    lx: number,
    lz: number,
    count: number,
    size: number,
    r = 0.02,
  ) {
    const { site, d, p } = plan;
    // Trục X cục bộ = hướng dọc d, trục Z cục bộ = p (xoay rotY quanh trục đứng).
    const x = site.x + d[0] * lx + p[0] * lz;
    const z = site.z + d[1] * lx + p[1] * lz;
    this.dust.puff(now, x, site.y + 0.01, z, count, r, 0.16, size);
  }

  private updateWorkers(
    plan: Plan,
    t: number,
    now: number,
    env: StageEnv,
    director: CineDirector,
    forward: boolean,
  ) {
    const { site } = plan;
    const ts = t / 1000;
    const road = site.kind === "ROAD";
    const size = PIECE_SIZE[site.kind];
    const r = revealAt(t);
    const front = size.x0 + 0.03 + r * (size.x1 - size.x0 - 0.06);
    const moving = road && forward && revealAt(t - 60) < r;
    plan.workers.forEach((w, i) => {
      const rig = this.rigs[i];
      const tIn = CINE_T.walkIn + i * CINE_T.workerGap;
      const tArr = tIn + CINE_T.walkDur;
      if (t < tIn || t >= 4990) {
        rig.root.visible = false;
        rig.beat = null;
        return;
      }
      // Chỗ đứng lúc xây (đường: theo mép đang xây).
      const spot: [number, number] = road
        ? [
            site.x + plan.d[0] * front + plan.p[0] * w.off,
            site.z + plan.d[1] * front + plan.p[1] * w.off,
          ]
        : w.spot;
      // Mặt hướng vào công trình (đường: vào trục đường, hơi chếch về phía trước).
      const faceIn: [number, number] = road
        ? [
            -plan.p[0] * Math.sign(w.off) + plan.d[0] * 0.35,
            -plan.p[1] * Math.sign(w.off) + plan.d[1] * 0.35,
          ]
        : [site.x - spot[0], site.z - spot[1]];
      let x = spot[0];
      let z = spot[1];
      let face = faceIn;
      let mode: "walk" | "idle" | "hammer" | "cheer" = "idle";
      if (t < tArr) {
        const k = easeInOutCubic(seg(t, tIn, tArr));
        x = w.from[0] + (w.spot[0] - w.from[0]) * k;
        z = w.from[1] + (w.spot[1] - w.from[1]) * k;
        face = [w.spot[0] - w.from[0], w.spot[1] - w.from[1]];
        mode = "walk";
      } else if (t < CINE_T.build) {
        x = w.spot[0];
        z = w.spot[1];
        mode = "idle";
      } else if (t < CINE_T.buildEnd) {
        mode = "hammer";
      } else if (t < CINE_T.leave) {
        mode = "cheer";
      } else {
        // Rời đi: đường thì bước ra xa trục đường, nhà thì quay về chỗ xuất phát.
        const k = easeInOutCubic(seg(t, CINE_T.leave + i * 60, 4950));
        const out: [number, number] = road
          ? [
              spot[0] + plan.p[0] * Math.sign(w.off) * 0.45,
              spot[1] + plan.p[1] * Math.sign(w.off) * 0.45,
            ]
          : w.from;
        x = spot[0] + (out[0] - spot[0]) * k;
        z = spot[1] + (out[1] - spot[1]) * k;
        face = [out[0] - spot[0], out[1] - spot[1]];
        mode = "walk";
      }
      const yaw = Math.atan2(face[0], face[1]);
      let lift = 0;
      const ph = ts * 16 + i * 1.3;
      const sw = Math.sin(ph);
      rig.armL.rotation.set(0, 0, 0);
      rig.armR.rotation.set(0, 0, 0);
      rig.legL.rotation.set(0, 0, 0);
      rig.legR.rotation.set(0, 0, 0);
      if (mode === "walk" || (mode === "hammer" && moving)) {
        rig.legL.rotation.x = sw * 0.6;
        rig.legR.rotation.x = -sw * 0.6;
        lift = Math.abs(sw) * 0.004;
        if (mode === "walk") {
          rig.armL.rotation.x = -sw * 0.5;
          rig.armR.rotation.x = sw * 0.5 - 0.2;
        }
      }
      if (mode === "idle") rig.armR.rotation.x = -0.35;
      if (mode === "hammer") {
        const hp = ts * 13 + i * 2.1;
        rig.armR.rotation.x = -1.6 + Math.sin(hp) * 0.9;
        rig.armL.rotation.x = -0.4;
        // Đếm nhát búa: lúc tay xuống thấp nhất (sin = 1) là lúc đập.
        const beat = Math.floor((hp - Math.PI / 2) / TAU);
        if (
          rig.beat !== null &&
          beat > rig.beat &&
          forward &&
          director.hits < CINE_MAX_HITS
        ) {
          director.hits += 1;
          const fl = Math.hypot(face[0], face[1]) || 1;
          const hx = x + (face[0] / fl) * 0.06;
          const hz = z + (face[1] / fl) * 0.06;
          this.dust.puff(
            now,
            hx,
            env.ground(hx, hz) + 0.02,
            hz,
            4,
            0.01,
            0.1,
            0.4,
          );
          playCine("hammer");
        }
        rig.beat = beat;
      } else rig.beat = null;
      if (mode === "cheer") {
        const c = Math.sin(ts * 14 + i) * 0.12;
        rig.armL.rotation.set(-2.85 + c, 0, -0.3);
        rig.armR.rotation.set(-2.85 - c, 0, 0.3);
        lift = Math.abs(Math.sin(ts * 9 + i * 0.8)) * 0.022;
      }
      rig.root.visible = true;
      rig.root.position.set(x, env.ground(x, z) + lift, z);
      rig.root.rotation.set(0, yaw, 0);
    });
    for (let i = plan.workers.length; i < this.rigs.length; i++)
      this.rigs[i].root.visible = false;
  }

  /**
   * Khởi động: vẽ thật mọi thứ của sân khấu (thu nhỏ, giấu dưới mặt đất ở `at`) trong vài khung đầu
   * để shader (kể cả biến thể bóng đổ, hậu kỳ, mặt cắt) biên dịch lúc dựng cảnh, không phải ở khung đầu
   * của phim đầu tiên. Trả về true khi còn đang khởi động.
   */
  private warmFrames = 3;

  warmup(at: [number, number, number]): boolean {
    if (this.warmFrames <= 0) return false;
    this.warmFrames -= 1;
    const done = this.warmFrames === 0;
    this.root.visible = !done;
    this.probe.visible = !done;
    this.probe.position.set(at[0], at[1] - 0.3, at[2]);
    for (const r of this.rigs) {
      r.root.visible = !done;
      r.root.position.set(at[0], at[1] - 0.3, at[2]);
      r.root.scale.setScalar(done ? WORKER_SCALE : 0.001);
    }
    this.dust.mesh.visible = !done;
    this.sparks.mesh.visible = !done;
    return true;
  }

  dispose() {
    this.scaffoldGeo.dispose();
    this.scaffoldMat.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.dustMat.dispose();
    this.scaffold.dispose();
    this.dust.mesh.dispose();
    this.sparks.mesh.dispose();
  }
}
