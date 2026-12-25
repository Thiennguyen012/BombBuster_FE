import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  MeshStandardMaterial,
  SphereGeometry,
} from "three";
import { mergeColored } from "../common";

/**
 * Công nhân low-poly thiết kế riêng cho phim xây dựng: mũ cứng vàng có vành, mặt màu da, áo phản quang
 * có sọc trắng, quần sẫm, ủng nâu, búa ở tay phải. Dựng theo chiều cao ~1 rồi thu nhỏ bằng
 * WORKER_SCALE (≈ nửa chiều cao ngôi nhà). Tay, chân là khối riêng xoay quanh vai / hông.
 */

export const WORKER_SCALE = 0.095;
/** Vai và hông (toạ độ mô hình, trước khi thu nhỏ). */
export const SHOULDER = { x: 0.215, y: 0.75 };
export const HIP = { x: 0.085, y: 0.44 };

/** Màu áo phản quang của từng công nhân. */
export const VESTS = ["#ff7a1a", "#2f7fe0", "#f4d21f"] as const;

const SKIN = "#f0c08e";
const HAT = "#f6c21c";
const SHIRT = "#d8d3c6";
const PANTS = "#2e3644";
const BOOTS = "#6b4326";
const STRIPE = "#f4f4ee";

/** Góc cán búa so với cánh tay: cổ tay gập để lúc tay đưa ra trước, đầu búa đập xuống. */
const HAMMER_ANGLE = Math.atan2(0.54, -0.84);

function body(vest: string): BufferGeometry {
  const hatDome = new SphereGeometry(
    0.128,
    10,
    5,
    0,
    Math.PI * 2,
    0,
    Math.PI / 2,
  );
  hatDome.translate(0, 0.925, 0);
  return mergeColored([
    {
      geometry: new BoxGeometry(0.34, 0.34, 0.2).translate(0, 0.61, 0),
      color: vest,
    },
    {
      geometry: new BoxGeometry(0.352, 0.036, 0.212).translate(0, 0.575, 0),
      color: STRIPE,
    },
    {
      geometry: new BoxGeometry(0.352, 0.03, 0.212).translate(0, 0.66, 0),
      color: STRIPE,
    },
    {
      geometry: new BoxGeometry(0.33, 0.035, 0.205).translate(0, 0.455, 0),
      color: "#3b2f25",
    },
    {
      geometry: new BoxGeometry(0.08, 0.05, 0.08).translate(0, 0.8, 0),
      color: SKIN,
    },
    {
      geometry: new IcosahedronGeometry(0.108, 1).translate(0, 0.885, 0),
      color: SKIN,
    },
    {
      geometry: new BoxGeometry(0.02, 0.022, 0.01).translate(-0.04, 0.9, 0.103),
      color: "#2a2a2a",
    },
    {
      geometry: new BoxGeometry(0.02, 0.022, 0.01).translate(0.04, 0.9, 0.103),
      color: "#2a2a2a",
    },
    { geometry: hatDome, color: HAT },
    {
      geometry: new CylinderGeometry(0.158, 0.158, 0.02, 12).translate(
        0,
        0.93,
        0.018,
      ),
      color: HAT,
    },
    {
      geometry: new BoxGeometry(0.03, 0.03, 0.22).translate(0, 1.045, 0),
      color: "#e0ad12",
    },
  ]);
}

/** Cánh tay treo từ vai (gốc toạ độ ở khớp vai), có thể cầm búa. */
function arm(hammer: boolean): BufferGeometry {
  const parts = [
    {
      geometry: new BoxGeometry(0.105, 0.22, 0.11).translate(0, -0.1, 0),
      color: SHIRT,
    },
    {
      geometry: new BoxGeometry(0.09, 0.12, 0.095).translate(0, -0.26, 0),
      color: SHIRT,
    },
    {
      geometry: new BoxGeometry(0.085, 0.075, 0.09).translate(0, -0.345, 0),
      color: SKIN,
    },
  ];
  if (hammer) {
    const dy = Math.cos(HAMMER_ANGLE);
    const dz = Math.sin(HAMMER_ANGLE);
    parts.push(
      {
        geometry: new BoxGeometry(0.036, 0.27, 0.036)
          .rotateX(HAMMER_ANGLE)
          .translate(0, -0.345 + dy * 0.12, dz * 0.12),
        color: "#8b5a2b",
      },
      {
        geometry: new BoxGeometry(0.065, 0.065, 0.17)
          .rotateX(HAMMER_ANGLE)
          .translate(0, -0.345 + dy * 0.27, dz * 0.27),
        color: "#59616b",
      },
    );
  }
  return mergeColored(parts);
}

/** Chân treo từ hông (gốc toạ độ ở khớp hông), ủng mũi hướng ra trước (+z). */
function leg(): BufferGeometry {
  return mergeColored([
    {
      geometry: new BoxGeometry(0.125, 0.36, 0.135).translate(0, -0.18, 0),
      color: PANTS,
    },
    {
      geometry: new BoxGeometry(0.135, 0.075, 0.2).translate(0, -0.405, 0.03),
      color: BOOTS,
    },
  ]);
}

/** Hình khối + vật liệu dùng chung cho cả nhóm công nhân. */
export class WorkerParts {
  body = VESTS.map((v) => body(v));
  arm = arm(false);
  armHammer = arm(true);
  leg = leg();
  material = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.72,
    metalness: 0,
  });

  dispose() {
    [...this.body, this.arm, this.armHammer, this.leg].forEach((g) =>
      g.dispose(),
    );
    this.material.dispose();
  }
}
