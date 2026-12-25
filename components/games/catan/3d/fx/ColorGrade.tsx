"use client";

import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { BlendFunction, Effect } from "postprocessing";
import { CustomToneMapping, ShaderChunk, Uniform } from "three";

/** Thông số chỉnh màu mặc định (dùng chung cho hậu kỳ và tone mapping khi không có hậu kỳ). */
export const GRADE = { contrast: 1.16, exposure: 0.96, saturation: 0.1 };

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
  contrast = GRADE.contrast,
  exposure = GRADE.exposure,
  saturation = GRADE.saturation,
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

const STOCK_CUSTOM = "vec3 CustomToneMapping( vec3 color ) { return color; }";
const f = (x: number) => x.toFixed(4);
/** Cùng công thức với FRAGMENT ở trên, chạy trong bước tone mapping của từng vật liệu. */
const GRADED_CUSTOM = /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
  vec3 c = max( color * ${f(GRADE.exposure)}, vec3( 0.0 ) );
  c = 0.5 * pow( c * 2.0 + vec3( 1e-6 ), vec3( ${f(GRADE.contrast)} ) );
  float avg = ( c.r + c.g + c.b ) / 3.0;
  c += ( avg - c ) * ${f(1 - 1 / (1.001 - GRADE.saturation))};
  return max( c, vec3( 0.0 ) );
}`;

/** Thay hàm CustomToneMapping (mặc định không làm gì) của three bằng hàm chỉnh màu. Gọi nhiều lần được. */
export function installGradeToneMapping(): boolean {
  const chunk = ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes(GRADED_CUSTOM)) return true;
  if (!chunk.includes(STOCK_CUSTOM)) return false;
  ShaderChunk.tonemapping_pars_fragment = chunk.replace(
    STOCK_CUSTOM,
    GRADED_CUSTOM,
  );
  return true;
}

/**
 * Không có hậu kỳ (điện thoại, mức Thấp): chỉnh màu ngay trong shader vật liệu qua tone mapping,
 * giữ cùng tông màu với mức có hậu kỳ mà không tốn thêm lượt vẽ toàn màn hình.
 */
export function GradeToneMapping() {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!installGradeToneMapping()) return;
    const before = gl.toneMapping;
    gl.toneMapping = CustomToneMapping;
    invalidate();
    return () => {
      if (gl.toneMapping === CustomToneMapping) gl.toneMapping = before;
      invalidate();
    };
  }, [gl, invalidate]);
  return null;
}
