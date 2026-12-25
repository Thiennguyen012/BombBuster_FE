import { notFound } from "next/navigation";
import TileShowroomLoader from "./TileShowroomLoader";

/**
 * Phòng xem thử từng ô địa hình 3D (chỉ khi dev):
 * /dev/catan3d/tiles?t=FOREST|PASTURE|FIELDS|HILLS|MOUNTAINS|DESERT|grid&cam=far|mid|close&seed=1&density=1&q=high
 */
export default function DevCatan3DTilesPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <TileShowroomLoader />;
}
