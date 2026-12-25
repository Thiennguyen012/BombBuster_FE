"use client";

import dynamic from "next/dynamic";

const BuildCinematicShowroom = dynamic(
  () =>
    import("../../../../components/games/catan/3d/dev/BuildCinematicShowroom"),
  { ssr: false },
);

export default function BuildCinematicLoader() {
  return <BuildCinematicShowroom />;
}
