import { notFound } from "next/navigation";
import EkPreview from "./EkPreview";

/** Xem thử bàn Mèo nổ với dữ liệu giả (chỉ khi dev): /dev/ek?s=turn|nope|defuse|place|boom|other */
export default function DevEkPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <EkPreview />;
}
