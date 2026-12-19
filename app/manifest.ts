import type { MetadataRoute } from "next";

/** Cài web thành app (PWA): mở từ màn hình chính sẽ chạy toàn màn hình, không có thanh trình duyệt. */
export default function manifest(): MetadataRoute.Manifest & {
  handle_links?: "auto" | "preferred" | "not-preferred";
} {
  return {
    id: "/",
    name: "tBoardgameRoom",
    short_name: "tBoardgameRoom",
    description: "Board game online cho nhóm bạn: không cần cài đặt",
    lang: "vi",
    start_url: "/",
    scope: "/",
    display: "fullscreen",
    display_override: ["fullscreen", "standalone"],
    orientation: "landscape",
    // Android (Chrome): bấm link mời trong app khác thì mở thẳng app đã cài, dùng lại cửa sổ
    // đang mở. iOS không hỗ trợ: link luôn mở bằng Safari.
    handle_links: "preferred",
    launch_handler: { client_mode: ["navigate-existing", "auto"] },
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
