import { notFound } from "next/navigation";
import CatanPreview from "./CatanPreview";

/** Xem thử bàn  với dữ liệu giả (chỉ khi dev): /dev/catan?s=main|setup|robber|offer|end */
export default function DevCatanPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <CatanPreview />;
}
