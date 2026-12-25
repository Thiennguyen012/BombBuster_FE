import type { ComponentType } from "react";
import ExplodingKittensBoard from "../../components/games/exploding-kittens/ExplodingKittensBoard";
import EkRoomPanel from "../../components/games/exploding-kittens/EkRoomPanel";
import CatanBoard from "../../components/games/catan/CatanBoard";
import CatanRoomPanel from "../../components/games/catan/CatanRoomPanel";
import SideEffectBoard from "../../components/games/side-effect/SideEffectBoard";
import SeRoomPanel from "../../components/games/side-effect/SeRoomPanel";
import { playerLimits } from "./catalog";

/**
 * Module phía FE của một game. Hạ tầng dùng chung (lobby, phòng chờ, chat, voice, realtime,
 * store) chỉ gọi qua đây — thêm game mới = thêm một mục vào GAMES (+ BE: config/games.php).
 */
export type GameModule = {
  /** Trùng `slug()` của GameEngine bên BE. */
  slug: string;
  title: string;
  tagline: string;
  emoji: string;
  minPlayers: number;
  maxPlayers: number;
  /** Sức chứa phòng theo luật phòng hiện tại (khớp RoomSizeAware bên BE); thiếu thì là maxPlayers. */
  roomMaxPlayers?: (options: Record<string, unknown>) => number;
  /** Bàn chơi; thiếu nghĩa là game cũ do app/page.tsx tự render (Bomb Busters). */
  Board?: ComponentType;
  /** Panel thay cho khối "Nhiệm vụ" trong phòng chờ. */
  RoomPanel?: ComponentType;
};

export const GAMES: GameModule[] = [
  {
    slug: "bombbusters",
    title: "Bomb Busters",
    tagline: "Hợp tác gỡ bom bằng thông tin ẩn",
    emoji: "💣",
    ...playerLimits("bombbusters"),
  },
  {
    slug: "exploding-kittens",
    title: "Exploding Kitten",
    tagline: "Rút bài, tránh Exploding Kitten — người cuối cùng sống sót thắng",
    emoji: "😼",
    ...playerLimits("exploding-kittens"),
    Board: ExplodingKittensBoard,
    RoomPanel: EkRoomPanel,
  },
  {
    slug: "catan",
    title: "Catan",
    tagline: "Xây làng, mở đường, giao thương — đủ điểm trước thì thắng",
    emoji: "🏝️",
    ...playerLimits("catan"),
    // Bản gốc tối đa 4; bản mở rộng (hoặc bật tự chuyển khi có người thứ 5) tối đa 6.
    roomMaxPlayers: (options) =>
      options.ruleset === "EXT_5_6" || options.autoExpand !== false ? 6 : 4,
    Board: CatanBoard,
    RoomPanel: CatanRoomPanel,
  },
  {
    slug: "side-effect",
    title: "Phòng Khám Loạn",
    tagline: "Chữa khỏi hết bệnh trước — nhưng thuốc nào cũng có tác dụng phụ",
    emoji: "💊",
    ...playerLimits("side-effect"),
    Board: SideEffectBoard,
    RoomPanel: SeRoomPanel,
  },
];

export const DEFAULT_GAME = GAMES[0];

export function getGame(slug: string | null | undefined): GameModule {
  return GAMES.find((game) => game.slug === slug) ?? DEFAULT_GAME;
}
