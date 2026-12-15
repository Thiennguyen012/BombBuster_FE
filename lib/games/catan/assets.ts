import type { DevCard, Resource, Terrain } from "./types";

/** Đường dẫn ảnh trong fe/public/games/catan/catan-assets (xem manifest.json ở đó). */

const BASE = "/games/catan/catan-assets/catan-assets";

/** Bộ màu quân theo ghế; thứ tự khớp PLAYER_COLORS trong text.ts. */
export const PIECE_SETS = [
  "red",
  "blue",
  "white",
  "orange",
  "green",
  "purple",
] as const;
export type PieceSet = (typeof PIECE_SETS)[number];

export const pieceSet = (seat: number): PieceSet =>
  PIECE_SETS[seat % PIECE_SETS.length];

export const pieceImage = (
  set: PieceSet,
  kind: "ROAD" | "SETTLEMENT" | "CITY",
) => `${BASE}/pieces/${kind.toLowerCase()}_${set}.svg`;

export const ROBBER_IMAGE = `${BASE}/robber/robber.png`;
export const ROBBER_CURSOR_IMAGE = `${BASE}/robber/robber_cursor.png`;

export const diceImage = (value: number) => `${BASE}/dice/dice_${value}.png`;

export const SEA_HEX_IMAGE = `${BASE}/hexes/sea.png`;

export const hexImage = (terrain: Terrain) =>
  `${BASE}/hexes/${terrain.toLowerCase()}.png`;

export const HARBOR_BACK_IMAGE = `${BASE}/harbors/back.png`;

export const harborImage = (type: string) =>
  `${BASE}/harbors/${type.toLowerCase()}.png`;

const NUMBER_TOKEN_FILES: Record<number, readonly string[]> = {
  2: ["token_B_2.png"],
  3: ["token_D_3.png", "token_Q_3.png"],
  4: ["token_J_4.png", "token_N_4.png"],
  5: ["token_A_5.png", "token_O_5.png"],
  6: ["token_C_6.png", "token_P_6.png"],
  8: ["token_E_8.png", "token_K_8.png"],
  9: ["token_G_9.png", "token_M_9.png"],
  10: ["token_F_10.png", "token_L_10.png"],
  11: ["token_I_11.png", "token_R_11.png"],
  12: ["token_H_12.png"],
};

export const NUMBER_TOKEN_BACK_IMAGE = `${BASE}/number_tokens/token_back.png`;

export const numberTokenImage = (num: number, occurrence = 0) => {
  const files = NUMBER_TOKEN_FILES[num];
  if (!files?.length) return NUMBER_TOKEN_BACK_IMAGE;
  return `${BASE}/number_tokens/${files[occurrence % files.length]}`;
};

export const RESOURCE_BACK_IMAGE = `${BASE}/cards/resources/back.png`;

export const resourceCardImage = (resource: Resource) =>
  `${BASE}/cards/resources/${resource.toLowerCase()}.png`;

export const DEV_BACK_IMAGE = `${BASE}/cards/development/back.png`;

const VP_CARD_FILES = [
  "victory_point_chapel.png",
  "victory_point_library.png",
  "victory_point_market.png",
  "victory_point_palace.png",
  "victory_point_university.png",
] as const;

export const devCardImage = (card: DevCard, index = 0) => {
  if (card === "VICTORY_POINT") {
    return `${BASE}/cards/development/${VP_CARD_FILES[index % VP_CARD_FILES.length]}`;
  }
  return `${BASE}/cards/development/${card.toLowerCase()}.png`;
};

export const SPECIAL_CARD_IMAGE = {
  LARGEST_ARMY: `${BASE}/cards/special/largest_army.png`,
  LONGEST_ROUTE: `${BASE}/cards/special/longest_route.png`,
  BUILDING_COSTS: `${BASE}/cards/special/building_costs.png`,
} as const;
