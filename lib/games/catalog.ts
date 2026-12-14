/**
 * Danh mục game hiển thị ở trang chủ tBoardgameRoom (chỉ dữ liệu, không import component,
 * để dùng được cả ở server route). `slug` trùng GameModule.slug / GameEngine::slug() bên BE;
 * `path` là đường dẫn trang của game (domain.com/<path>).
 */
export type GameCategory = "coop" | "versus" | "cards" | "quick";

export type GameInfo = {
  slug: string;
  path: string;
  /** Tên hiện trên thẻ game. */
  name: string;
  /** Tên tiếng Anh (gốc) của game, dùng cho tiêu đề tab trình duyệt. */
  englishName: string;
  /** Chữ lớn trên ảnh bìa thẻ. */
  banner: string;
  description: string;
  categories: GameCategory[];
  /** Nhãn hiện dưới mô tả (thể loại, số người, thời lượng). */
  tags: string[];
  isNew?: boolean;
  /** Từ khoá tìm kiếm thêm (tên tiếng Anh, tên gọi khác). */
  keywords: string[];
};

export const CATEGORY_FILTERS: { id: GameCategory | "all"; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "coop", label: "Hợp tác" },
  { id: "versus", label: "Đối kháng" },
  { id: "cards", label: "Game bài" },
  { id: "quick", label: "Dưới 20 phút" },
];

export const CATALOG: GameInfo[] = [
  {
    slug: "bombbusters",
    path: "bomb-buster",
    name: "Bomb Buster",
    englishName: "Bomb Busters",
    banner: "BOMB BUSTER",
    description: "Cùng đồng đội cắt đúng dây để gỡ bom. Nói ít, đoán nhiều.",
    categories: ["coop"],
    tags: ["Hợp tác", "2–5 người", "~30 phút"],
    keywords: ["bomb busters", "gỡ bom", "cắt dây"],
  },
  {
    slug: "exploding-kittens",
    path: "exploding-kitten",
    name: "Mèo Nổ",
    englishName: "Exploding Kittens",
    banner: "MÈO NỔ",
    description:
      "Rút bài, né Mèo Nổ, chơi xấu bạn bè. Người cuối cùng còn sống thắng.",
    categories: ["versus", "cards", "quick"],
    tags: ["Đối kháng", "2–5 người", "~15 phút"],
    isNew: true,
    keywords: ["exploding kittens", "exploding kitten", "mèo nổ"],
  },
  {
    slug: "catan",
    path: "khai-hoang",
    name: "",
    englishName: "Pioneer Isle",
    banner: "KHAI HOANG",
    description:
      "Chiếm đất, xây làng, mở đường và mặc cả tài nguyên. Ai đủ điểm trước thì thắng.",
    categories: ["versus"],
    tags: ["Đối kháng", "2–4 người", "~60 phút"],
    isNew: true,
    keywords: ["khai hoang", "đảo", "xây làng", "giao thương", "pioneer isle"],
  },
];

export function gameByPath(path: string): GameInfo | undefined {
  return CATALOG.find((game) => game.path === path);
}

export function pathOfGame(slug: string | null | undefined): string {
  const game = CATALOG.find((item) => item.slug === slug) ?? CATALOG[0];
  return `/${game.path}`;
}

/** Bỏ dấu tiếng Việt + chữ thường, để "meo no" tìm ra "Mèo Nổ". */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function matchesSearch(game: GameInfo, query: string): boolean {
  const q = normalizeSearch(query);
  if (!q) return true;
  return [game.name, game.description, ...game.tags, ...game.keywords].some(
    (text) => normalizeSearch(text).includes(q),
  );
}
