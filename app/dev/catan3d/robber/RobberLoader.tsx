"use client";

import dynamic from "next/dynamic";

const RobberShowroom = dynamic(
  () => import("../../../../components/games/catan/3d/dev/RobberShowroom"),
  { ssr: false },
);

export default function RobberLoader() {
  return <RobberShowroom />;
}
