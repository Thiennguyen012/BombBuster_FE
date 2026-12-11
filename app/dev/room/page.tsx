import { notFound } from "next/navigation";
import RoomPreview from "./RoomPreview";

/** Xem thử phòng chờ với dữ liệu giả (chỉ khi dev): /dev/room?g=bombbusters|exploding-kittens */
export default function DevRoomPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <RoomPreview />;
}
