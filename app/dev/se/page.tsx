import { notFound } from "next/navigation";
import SePreview from "./SePreview";

/**
 * Xem thử bàn Phòng Khám Loạn với state mẫu (chỉ khi dev):
 * /dev/se?mock=2|4|6|8&s=main|other|anxiety|gambling|tremors|madness|discard|blocked|win
 */
export default function DevSePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <SePreview />;
}
