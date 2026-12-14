import type { ComponentType } from "react";
import ExplodingKittensBoard from "../../components/games/exploding-kittens/ExplodingKittensBoard";
import EkRoomPanel from "../../components/games/exploding-kittens/EkRoomPanel";
import CatanBoard from "../../components/games/catan/CatanBoard";
import CatanRoomPanel from "../../components/games/catan/CatanRoomPanel";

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
    minPlayers: 2,
    maxPlayers: 5,
  },
  {
    slug: "exploding-kittens",
    title: "Exploding Kitten",
    tagline: "Rút bài, tránh Exploding Kitten — người cuối cùng sống sót thắng",
    emoji: "😼",
    minPlayers: 2,
    maxPlayers: 5,
    Board: ExplodingKittensBoard,
    RoomPanel: EkRoomPanel,
  },
  {
    slug: "catan",
    title: "Catan",
    tagline: "Xây làng, mở đường, giao thương — đủ điểm trước thì thắng",
    emoji: "🏝️",
    minPlayers: 2,
    maxPlayers: 4,
    Board: CatanBoard,
    RoomPanel: CatanRoomPanel,
  },
];

export const DEFAULT_GAME = GAMES[0];

export function getGame(slug: string | null | undefined): GameModule {
  return GAMES.find((game) => game.slug === slug) ?? DEFAULT_GAME;
}
