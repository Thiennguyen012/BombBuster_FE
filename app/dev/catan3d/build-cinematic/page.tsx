import { notFound } from "next/navigation";
import BuildCinematicLoader from "./BuildCinematicLoader";

/**
 * Phòng thử phim xây dựng 3D (chỉ khi dev): /dev/catan3d/build-cinematic?q=low|medium|high|auto
 */
export default function DevBuildCinematicPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <BuildCinematicLoader />;
}
