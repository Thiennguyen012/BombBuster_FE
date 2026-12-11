import type { MetadataRoute } from "next";

/** Cài web thành app (PWA): mở từ màn hình chính sẽ chạy toàn màn hình, không có thanh trình duyệt. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "tBoardgameRoom",
    short_name: "tBoardgameRoom",
    description:
      "Board game online cho nhóm bạn: không cần cài đặt",
    lang: "vi",
    start_url: "/",
    scope: "/",
    display: "fullscreen",
    display_override: ["fullscreen", "standalone"],
    orientation: "landscape",
    background_color: "#020617",
    theme_color: "#020617",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
