/**
 * Chụp ảnh phòng xem thử ô địa hình Catan 3D (/dev/catan3d/tiles) ở 3 góc + lưới 6 ô, kèm số đo.
 *
 *   npm run dev            (cổng mặc định 3000, hoặc đặt BASE_URL)
 *   node scripts/catan3d-tiles-shots.mjs [TERRAIN ...] [--q=high] [--seed=1] [--out=../artifacts/tiles]
 *     [--modes=full,terrain] [--name=hills-v3] [--wire]
 *
 * Mặc định chụp cả 6 ô + lưới. Ảnh: <out>/<ô>-<góc>.png (1280×720); số đo: <out>/stats-<q>.json.
 * --modes: thêm chế độ "Chỉ địa hình" (terrain), ảnh thành <tên>-<góc>-<chế độ>.png; --name đổi
 * phần tên đầu ảnh (mặc định là tên ô); --wire bật lưới dây.
 * Chạy được trên máy không có GPU nhờ SwiftShader (chậm hơn, FPS đo được khi đó không có ý nghĩa).
 */
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const opt = (k, d) =>
  args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1] ?? d;
const ALL = ["FOREST", "PASTURE", "FIELDS", "MOUNTAINS", "HILLS", "DESERT"];
const terrains = args.filter((a) => !a.startsWith("--"));
const list = terrains.length ? terrains : [...ALL, "grid"];
const q = opt("q", "high");
const seed = opt("seed", "1");
const out = resolve(opt("out", "../artifacts/tiles"));
const base = process.env.BASE_URL ?? "http://localhost:3000";
const gpu = process.env.GPU === "1";
const modes = opt("modes", "").split(",").filter(Boolean);
const nameOpt = opt("name", "");
const wire = args.includes("--wire");
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: "chrome",
  args: gpu
    ? []
    : [
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
      ],
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const stats = {};
for (const t of list) {
  const cams = t === "grid" ? ["grid"] : ["far", "mid", "close"];
  for (const cam of cams)
    for (const mode of modes.length ? modes : [""]) {
      const url = `${base}/dev/catan3d/tiles?t=${t}&cam=${cam === "grid" ? "mid" : cam}&q=${q}&seed=${seed}${mode === "terrain" ? "&terrain=1" : ""}${wire ? "&wire=1" : ""}`;
      await page.goto(url, { waitUntil: "networkidle", timeout: 240000 });
      await page.waitForSelector("[data-testid=ct-showroom] canvas", {
        timeout: 120000,
      });
      await page.waitForTimeout(Number(process.env.WAIT ?? 4500));
      const name =
        (t === "grid" ? "grid" : `${nameOpt || t.toLowerCase()}-${cam}`) +
        (mode ? `-${mode}` : "") +
        (wire ? "-wire" : "");
      await page.screenshot({ path: `${out}/${name}.png` });
      stats[name] = await page.evaluate(() => window.__ctStats ?? null);
      console.log(name, JSON.stringify(stats[name]));
    }
}
writeFileSync(`${out}/stats-${q}.json`, JSON.stringify(stats, null, 2));
if (errors.length) console.error("Lỗi trang:\n" + errors.join("\n"));
await browser.close();
