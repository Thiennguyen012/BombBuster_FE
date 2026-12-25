import {
  AdditiveBlending,
  BoxGeometry,
  type BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
} from "three";
import {
  ARM,
  LEG,
  type Pose,
  pelvisHeight,
} from "../../../../../lib/games/catan/3d/robberCinematic";
import { mergeColored } from "../common";

/** Bảng màu quân Cướp (thiết kế riêng: người trùm áo choàng tối, mặt chìm trong bóng, mắt tím). */
const C = {
  cloak: "#2a2238",
  rim: "#1a1424",
  belt: "#6b4a2b",
  buckle: "#c9a25a",
  pants: "#3a2f4a",
  boot: "#5a3d26",
  glove: "#14101c",
  face: "#07060b",
  sack: "#9c7a4a",
  sackTie: "#5e4426",
  cape: "#3a2e4e",
};

const cyl = (r1: number, r2: number, h: number, open = false) =>
  new CylinderGeometry(r1, r2, h, 7, 1, open);

/** Quầng sáng tròn mờ dần (mắt phát sáng, vệt sáng tím trên đất). */
export function glowTexture(): CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.45)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return new CanvasTexture(canvas);
}

/**
 * Quân Cướp có khung xương bằng các Group lồng nhau: root (bàn chân, theo quỹ đạo) → pelvis (độ cao
 * hông tự tính để chân thấp nhất chạm đất) → hông / gối, thân → đầu, vai / khuỷu, túi đồ, tấm áo
 * choàng (lưới 4×6 biến dạng theo gió). Mỗi khớp là một khối gộp màu đỉnh (một vật liệu), mắt dùng
 * vật liệu phát sáng riêng. Đơn vị dựng hình: trước khi nhân ROBBER_SCALE ở root.
 */
export class RobberRig {
  readonly root = new Group();
  readonly pelvis = new Group();
  readonly torso = new Group();
  readonly head = new Group();
  readonly hips: Group[] = [];
  readonly knees: Group[] = [];
  readonly shoulders: Group[] = [];
  readonly elbows: Group[] = [];
  readonly hands: Group[] = [];
  /** Nắm đấm / bàn tay mở (đổi theo tư thế). */
  private readonly fists: Mesh[] = [];
  private readonly flats: Mesh[] = [];
  readonly cape: Mesh;
  readonly eyeMaterial: MeshStandardMaterial;
  readonly glow: Sprite;
  private readonly capeBase: Float32Array;
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];

  constructor(glowMap: CanvasTexture) {
    const body = this.keep(
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        flatShading: true,
        // Váy áo choàng để hở đáy: nhìn từ góc thấp vẫn thấy mặt trong.
        side: DoubleSide,
      }),
    );
    // Viền sáng tím theo góc nhìn: áo choàng tối vẫn tách khỏi nền khi quay cận.
    body.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
  float rimF = 1.0 - abs(dot(normal, normalize(vViewPosition)));
  totalEmissiveRadiance += vec3(0.42, 0.3, 0.78) * pow(rimF, 3.0) * 0.55;`,
      );
    };
    body.customProgramCacheKey = () => "robber-rim";
    this.eyeMaterial = this.keep(
      new MeshStandardMaterial({
        color: "#e6c8ff",
        emissive: "#b07cff",
        emissiveIntensity: 2.2,
        roughness: 0.4,
      }),
    );
    const capeMat = this.keep(
      new MeshStandardMaterial({
        color: C.cape,
        roughness: 0.9,
        flatShading: true,
        side: DoubleSide,
      }),
    );
    const mesh = (geometry: BufferGeometry, material: Material = body) => {
      this.geometries.push(geometry);
      const m = new Mesh(geometry, material);
      m.castShadow = true;
      return m;
    };

    const thigh = mergeColored([
      {
        geometry: cyl(0.022, 0.019, LEG.thigh).translate(0, -LEG.thigh / 2, 0),
        color: C.pants,
      },
    ]);
    const shin = mergeColored([
      { geometry: new SphereGeometry(0.019, 6, 5), color: C.pants },
      {
        geometry: cyl(0.018, 0.015, LEG.shin).translate(0, -LEG.shin / 2, 0),
        color: C.pants,
      },
      {
        geometry: new BoxGeometry(0.034, 0.024, 0.055).translate(
          0,
          -LEG.shin + 0.012,
          0.012,
        ),
        color: C.boot,
      },
    ]);
    const upper = mergeColored([
      { geometry: new SphereGeometry(0.022, 6, 5), color: C.cloak },
      {
        geometry: cyl(0.018, 0.015, ARM.upper).translate(0, -ARM.upper / 2, 0),
        color: C.cloak,
      },
    ]);
    const fore = mergeColored([
      {
        geometry: cyl(0.015, 0.013, ARM.fore).translate(0, -ARM.fore / 2, 0),
        color: C.cloak,
      },
    ]);
    const fist = mergeColored([
      {
        geometry: new SphereGeometry(0.019, 6, 5).translate(0, -0.01, 0),
        color: C.glove,
      },
    ]);
    // Bàn tay mở: lòng bàn tay, 4 ngón thẳng hơi xoè, ngón cái áp cạnh (hai bên đối xứng).
    const flatHand = (s: number) =>
      mergeColored([
        {
          geometry: new BoxGeometry(0.034, 0.042, 0.011).translate(
            0,
            -0.021,
            0,
          ),
          color: C.glove,
        },
        ...[0, 1, 2, 3].map((f) => ({
          geometry: new BoxGeometry(0.007, 0.036, 0.008)
            .translate(0, -0.018, 0)
            .rotateZ((f - 1.5) * 0.1)
            .translate((f - 1.5) * 0.0085, -0.041, 0),
          color: C.glove,
        })),
        {
          geometry: new BoxGeometry(0.01, 0.024, 0.009)
            .rotateZ(0.45 * s)
            .translate(-0.02 * s, -0.016, 0.004),
          color: C.glove,
        },
      ]);
    const flatL = flatHand(-1);
    const flatR = flatHand(1);
    // Chân / tay trái phải dùng chung hình (dispose một lần).
    const limb = (g: BufferGeometry) => {
      const m = new Mesh(g, body);
      m.castShadow = true;
      return m;
    };
    this.geometries.push(thigh, shin, upper, fore, fist, flatL, flatR);

    this.root.add(this.pelvis);
    for (const s of [-1, 1]) {
      const hip = new Group();
      hip.position.set(0.035 * s, 0, 0);
      hip.add(limb(thigh));
      const knee = new Group();
      knee.position.y = -LEG.thigh;
      knee.add(limb(shin));
      hip.add(knee);
      this.pelvis.add(hip);
      this.hips.push(hip);
      this.knees.push(knee);
    }

    // Thân (xoay quanh hông): váy áo choàng, ngực, đai lưng có khoá, túi đồ ăn trộm sau lưng.
    this.pelvis.add(this.torso);
    this.torso.add(
      mesh(
        mergeColored([
          {
            geometry: new CylinderGeometry(
              0.066,
              0.104,
              0.1,
              8,
              1,
              true,
            ).translate(0, -0.01, 0),
            color: C.cloak,
          },
          {
            geometry: cyl(0.058, 0.068, 0.13).translate(0, 0.1, 0),
            color: C.cloak,
          },
          {
            geometry: new TorusGeometry(0.068, 0.011, 5, 12)
              .rotateX(Math.PI / 2)
              .translate(0, 0.045, 0),
            color: C.belt,
          },
          {
            geometry: new BoxGeometry(0.026, 0.02, 0.012).translate(
              0,
              0.045,
              0.074,
            ),
            color: C.buckle,
          },
          {
            geometry: new SphereGeometry(0.055, 8, 6)
              .scale(1, 1.15, 1)
              .translate(-0.05, 0.12, -0.085),
            color: C.sack,
          },
          {
            geometry: new ConeGeometry(0.022, 0.035, 6).translate(
              -0.05,
              0.19,
              -0.085,
            ),
            color: C.sackTie,
          },
        ]),
      ),
    );

    // Đầu: mũ trùm có chóp gập ra sau, viền mũ, khuôn mặt tối, hai mắt tím.
    this.head.position.y = 0.2;
    this.torso.add(this.head);
    this.head.add(
      mesh(
        mergeColored([
          {
            geometry: new SphereGeometry(0.08, 10, 8).scale(1, 1.12, 1.05),
            color: C.cloak,
          },
          {
            geometry: new ConeGeometry(0.046, 0.1, 6)
              .rotateX(-0.8)
              .translate(0, 0.075, -0.05),
            color: C.cloak,
          },
          {
            geometry: new TorusGeometry(0.05, 0.012, 5, 14)
              .scale(0.95, 1.08, 1)
              .translate(0, -0.006, 0.07),
            color: C.rim,
          },
          {
            geometry: new SphereGeometry(0.056, 10, 8)
              .scale(0.9, 0.95, 0.55)
              .translate(0, -0.008, 0.06),
            color: C.face,
          },
        ]),
      ),
    );
    const eyes = mergeColored([
      {
        geometry: new SphereGeometry(0.011, 6, 5).translate(-0.021, 0, 0.086),
        color: "#ffffff",
      },
      {
        geometry: new SphereGeometry(0.011, 6, 5).translate(0.021, 0, 0.086),
        color: "#ffffff",
      },
    ]);
    const eyeMesh = mesh(eyes, this.eyeMaterial);
    eyeMesh.castShadow = false;
    this.head.add(eyeMesh);
    // Quầng sáng tím trước mặt (thay cho đèn điểm: không phải biên dịch lại mọi vật liệu của bàn).
    const glowMat = this.keep(
      new SpriteMaterial({
        map: glowMap,
        color: "#b07cff",
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    this.glow = new Sprite(glowMat);
    this.glow.position.set(0, 0, 0.11);
    this.glow.scale.setScalar(0.2);
    this.head.add(this.glow);

    for (const s of [-1, 1]) {
      const shoulder = new Group();
      shoulder.position.set(0.075 * s, 0.15, 0);
      shoulder.add(limb(upper));
      const elbow = new Group();
      elbow.position.y = -ARM.upper;
      elbow.add(limb(fore));
      shoulder.add(elbow);
      const hand = new Group();
      hand.position.y = -ARM.fore;
      const fistMesh = limb(fist);
      const flatMesh = limb(s < 0 ? flatL : flatR);
      flatMesh.visible = false;
      hand.add(fistMesh, flatMesh);
      elbow.add(hand);
      this.torso.add(shoulder);
      this.shoulders.push(shoulder);
      this.elbows.push(elbow);
      this.hands.push(hand);
      this.fists.push(fistMesh);
      this.flats.push(flatMesh);
    }

    // Tấm áo choàng sau lưng: lưới 4×6, mép dưới bay theo gió.
    const capeGeo = new PlaneGeometry(0.2, 0.26, 4, 6);
    const pos = capeGeo.getAttribute("position") as BufferAttribute;
    pos.setUsage(DynamicDrawUsage);
    this.capeBase = (pos.array as Float32Array).slice();
    this.cape = mesh(capeGeo, capeMat);
    this.cape.position.set(0, 0.06, -0.075);
    this.torso.add(this.cape);
  }

  private keep<M extends Material>(m: M): M {
    this.materials.push(m);
    return m;
  }

  applyPose(p: Pose) {
    for (let i = 0; i < 2; i++) {
      this.hips[i].rotation.x = p.h[i];
      this.knees[i].rotation.x = p.k[i];
      this.shoulders[i].position.copy(p.sp[i]);
      this.shoulders[i].quaternion.copy(p.qs[i]);
      this.elbows[i].quaternion.copy(p.qe[i]);
      this.hands[i].quaternion.copy(p.qh[i]);
      this.fists[i].visible = !p.flat;
      this.flats[i].visible = !!p.flat;
    }
    this.torso.rotation.set(p.lean, p.twist, 0);
    this.head.rotation.set(p.head, p.hy, 0);
    this.pelvis.position.y = pelvisHeight(p);
  }

  /** Mắt phát sáng (emissive) và quầng sáng trước mặt. */
  setGlow(eyes: number, light: number) {
    this.eyeMaterial.emissiveIntensity = eyes;
    const m = this.glow.material;
    m.opacity = Math.min(0.75, light / 4);
    this.glow.scale.setScalar(0.1 + 0.04 * Math.min(1, light / 3));
  }

  /** Áo choàng lay theo gió: `amount` 1 khi đang bay, 0,25 khi đứng. */
  flutter(timeMs: number, amount: number) {
    const pos = this.cape.geometry.getAttribute("position") as BufferAttribute;
    const arr = pos.array as Float32Array;
    const base = this.capeBase;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      arr[i * 3 + 2] =
        -Math.max(0, 0.13 - y) *
        0.7 *
        amount *
        (0.5 + 0.5 * Math.sin(timeMs / 70 + x * 20 + y * 15));
    }
    pos.needsUpdate = true;
  }

  dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
