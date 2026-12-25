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
  /**
   * Số người chơi của game: chỗ duy nhất khai báo ở FE (nhãn trang chủ, phòng chờ, registry đều đọc từ đây).
   * Phải khớp playerRange() của engine bên BE.
   */
  minPlayers: number;
  maxPlayers: number;
  /** Nhãn hiện dưới mô tả (thể loại, thời lượng); nhãn số người sinh từ min/maxPlayers. */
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
    minPlayers: 2,
    maxPlayers: 5,
    tags: ["Hợp tác", "~30 phút"],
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
    minPlayers: 2,
    maxPlayers: 5,
    tags: ["Đối kháng", "~15 phút"],
    isNew: true,
    keywords: ["exploding kittens", "exploding kitten", "mèo nổ"],
  },
  {
    slug: "catan",
    path: "catan",
    name: "Catan",
    englishName: "Catan",
    banner: "CATAN",
    description:
      "Chiếm đất, xây làng, mở đường và mặc cả tài nguyên. Ai đủ điểm trước thì thắng.",
    categories: ["versus"],
    // Bản gốc 2–4 người, bản mở rộng tới 6 người.
    minPlayers: 2,
    maxPlayers: 6,
    tags: ["Đối kháng", "~60 phút"],
    isNew: true,
    keywords: ["catan", "khai hoang", "đảo", "xây làng", "giao thương"],
  },
  {
    slug: "side-effect",
    path: "phong-kham-loan",
    name: "Phòng Khám Loạn",
    englishName: "Clinic Chaos",
    banner: "PHÒNG KHÁM LOẠN",
    description:
      "Chữa hết bệnh của mình trước mọi người. Thuốc nào cũng có tác dụng phụ, và bạn bè sẵn sàng lây bệnh cho bạn.",
    categories: ["versus", "cards"],
    minPlayers: 2,
    maxPlayers: 8,
    tags: ["Đối kháng", "~20 phút"],
    isNew: true,
    keywords: ["tác dụng phụ", "thuốc", "bệnh", "phòng khám"],
  },
];

/** Nhãn số người, vd "2–5 người". */
export const playersLabel = (game: GameInfo) =>
  `${game.minPlayers}–${game.maxPlayers} người`;

/** Nhãn hiện dưới mô tả: thể loại, số người, rồi các nhãn còn lại. */
export const gameTags = (game: GameInfo) => [
  ...game.tags.slice(0, 1),
  playersLabel(game),
  ...game.tags.slice(1),
];

/** Số người chơi của game theo slug (game chưa có trong danh mục thì 2–5). */
export function playerLimits(slug: string): {
  minPlayers: number;
  maxPlayers: number;
} {
  const game = CATALOG.find((item) => item.slug === slug);
  return {
    minPlayers: game?.minPlayers ?? 2,
    maxPlayers: game?.maxPlayers ?? 5,
  };
}

export function gameByPath(path: string): GameInfo | undefined {
  return CATALOG.find((game) => game.path === path);
}

export function pathOfGame(slug: string | null | undefined): string {
  const game = CATALOG.find((item) => item.slug === slug) ?? CATALOG[0];
  return `/${game.path}`;
}

/** Tham số trên link mời: /<game>?room=MÃPHÒNG. */
export const INVITE_PARAM = "room";

/** Link mời vào phòng: mở ra sảnh của đúng game với mã phòng điền sẵn. */
export function inviteLink(
  slug: string | null | undefined,
  code: string,
  origin: string,
): string {
  return `${origin}${pathOfGame(slug)}?${INVITE_PARAM}=${encodeURIComponent(code)}`;
}

/** Mã phòng trong link mời (đúng 6 ký tự chữ/số), không có thì null. */
export function inviteCodeFrom(search: string): string | null {
  const code = new URLSearchParams(search)
    .get(INVITE_PARAM)
    ?.trim()
    .toUpperCase();
  return code && /^[A-Z0-9]{6}$/.test(code) ? code : null;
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
  return [
    game.name,
    game.description,
    ...gameTags(game),
    ...game.keywords,
  ].some((text) => normalizeSearch(text).includes(q));
}
