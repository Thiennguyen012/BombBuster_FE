"use client";

import dynamic from "next/dynamic";

const TileShowroom = dynamic(
  () => import("../../../../components/games/catan/3d/dev/TileShowroom"),
  {
    ssr: false,
  },
);

export default function TileShowroomLoader() {
  return <TileShowroom />;
}
