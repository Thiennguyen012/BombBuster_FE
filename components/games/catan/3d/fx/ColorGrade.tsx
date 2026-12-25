"use client";

import { useEffect, useMemo } from "react";
import { BlendFunction, Effect } from "postprocessing";
import { Uniform } from "three";

/**
 * Chỉnh màu cuối (tương phản + bão hoà) gộp trong một hiệu ứng, thay cho BrightnessContrast +
 * HueSaturation của postprocessing.
 *
 * BrightnessContrast tăng tương phản bằng `(c - 0.5) / (1 - k) + 0.5`, nên điểm ảnh tối (bóng cây,
 * rãnh giữa các ô) bị đẩy xuống giá trị âm. Lúc đổi sang sRGB, `pow(âm, 1/2.4)` ra NaN và nhiều
 * GPU vẽ NaN thành chấm trắng (vệt "trắng hồng" quanh gốc cây và mép ô). Ở đây tương phản dùng
 * đường cong lũy thừa quanh điểm giữa: 0 vẫn là 0, không bao giờ âm, vùng tối giữ được chi tiết.
 * Kết quả cuối được kẹp về ≥ 0.
 */
const FRAGMENT = /* glsl */ `
uniform float contrast;
uniform float exposure;
uniform float saturation;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = max(inputColor.rgb * exposure, vec3(0.0));
  // Tương phản lũy thừa quanh 0.5: c' = 0.5 * (c / 0.5)^k, giữ c' >= 0.
  c = 0.5 * pow(c * 2.0 + vec3(1e-6), vec3(contrast));
  float avg = (c.r + c.g + c.b) / 3.0;
  c += (avg - c) * (1.0 - 1.0 / (1.001 - saturation));
  outputColor = vec4(max(c, vec3(0.0)), inputColor.a);
}
`;

class ColorGradeEffect extends Effect {
  constructor(contrast: number, exposure: number, saturation: number) {
    super("ColorGradeEffect", FRAGMENT, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, Uniform>([
        ["contrast", new Uniform(contrast)],
        ["exposure", new Uniform(exposure)],
        ["saturation", new Uniform(saturation)],
      ]),
    });
  }
}

/**
 * `contrast`: số mũ đường cong (1 = giữ nguyên, 1.16 ≈ tương phản +0.14 trước đây).
 * `exposure`: hệ số nhân sáng (0.96 ≈ độ sáng -0.02). `saturation`: như HueSaturation (0..1).
 */
export default function ColorGrade({
  contrast = 1.16,
  exposure = 0.96,
  saturation = 0.1,
}: {
  contrast?: number;
  exposure?: number;
  saturation?: number;
}) {
  const effect = useMemo(
    () => new ColorGradeEffect(contrast, exposure, saturation),
    [contrast, exposure, saturation],
  );
  useEffect(() => () => effect.dispose(), [effect]);
  return <primitive object={effect} dispose={null} />;
}
