// Quét fe/public/avatars và ghi danh sách avatar vào lib/avatars.generated.json.
// Chạy tự động trước dev/build/test (xem "predev", "prebuild", "pretest" trong package.json).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "public", "avatars");
const out = join(root, "lib", "avatars.generated.json");
// Tên hiển thị (tiếng Việt) theo mã avatar; thiếu tên thì dùng mã.
const namesFile = join(dir, "names.json");
const IMAGE = new Set([
  ".png",
  ".webp",
  ".jpg",
  ".jpeg",
  ".svg",
  ".gif",
  ".avif",
]);
const MAX_ID = 64;

/** Mã avatar từ tên file: bỏ dấu, chữ thường, chỉ còn a-z 0-9 - _. */
function toId(file) {
  return file
    .slice(0, -extname(file).length)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_ID);
}

let files = [];
try {
  files = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && IMAGE.has(extname(e.name).toLowerCase()))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
} catch {
  // Chưa có thư mục: danh sách rỗng.
}

let names = {};
try {
  names = JSON.parse(readFileSync(namesFile, "utf8"));
} catch {
  // Chưa có names.json: dùng mã làm tên.
}

const used = new Set();
const avatars = [];
for (const file of files) {
  const base = toId(file);
  if (!base) {
    console.warn(
      `[avatars] Bỏ qua "${file}": tên file không tạo được mã hợp lệ.`,
    );
    continue;
  }
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base.slice(0, MAX_ID - 4)}-${n}`;
  used.add(id);
  const name = typeof names[id] === "string" ? names[id] : id;
  if (name === id)
    console.warn(
      `[avatars] "${file}" chưa có tên trong names.json (mã "${id}").`,
    );
  avatars.push({ id, file, name });
}

const json = `${JSON.stringify(avatars, null, 2)}\n`;
let previous = "";
try {
  previous = readFileSync(out, "utf8");
} catch {
  // Lần đầu.
}
if (previous !== json) writeFileSync(out, json);
console.log(`[avatars] ${avatars.length} avatar.`);
