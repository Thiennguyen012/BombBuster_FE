import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Bàn 3D (React Three Fiber): vật liệu, hình khối, camera của three.js được sửa trực tiếp mỗi
    // khung hình trong useFrame / effect — đúng cách dùng của R3F, nên tắt rule này riêng ở đây.
    files: ["components/games/catan/3d/**"],
    rules: { "react-hooks/immutability": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
