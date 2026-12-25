import { notFound } from "next/navigation";
import RobberLoader from "./RobberLoader";

/**
 * Phòng thử phim dời Kẻ cướp 3D (chỉ khi dev):
 * /dev/catan3d/robber?q=low|medium|high&film=all|affected|off&board=full
 */
export default function DevRobberPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <RobberLoader />;
}
