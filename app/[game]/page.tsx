import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GameApp from "../../components/GameApp";
import { CATALOG, gameByPath } from "../../lib/games/catalog";

/** Trang của từng game: /bomb-buster, /exploding-kitten … Đường dẫn lạ trả 404. */
export const dynamicParams = false;

export function generateStaticParams() {
  return CATALOG.map((game) => ({ game: game.path }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ game: string }>;
}): Promise<Metadata> {
  const { game } = await params;
  const info = gameByPath(game);
  return info
    ? {
        title: `${info.englishName} · tBoardgameRoom`,
        description: info.description,
      }
    : {};
}

export default async function GamePage({
  params,
}: {
  params: Promise<{ game: string }>;
}) {
  const { game } = await params;
  const info = gameByPath(game);
  if (!info) notFound();
  return <GameApp gameSlug={info.slug} />;
}
