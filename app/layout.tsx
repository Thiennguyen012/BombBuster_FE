import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import ViewportSync from "../components/ViewportSync";
import "./globals.css";

const baloo = localFont({
  src: [
    {
      path: "../node_modules/@fontsource-variable/baloo-2/files/baloo-2-latin-wght-normal.woff2",
      weight: "400 800",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource-variable/baloo-2/files/baloo-2-vietnamese-wght-normal.woff2",
      weight: "400 800",
      style: "normal",
    },
  ],
  variable: "--font-baloo",
});

export const metadata: Metadata = {
  title: "tBoardgameRoom",
  description: "Board game online cho nhóm bạn: không cần cài đặt.",
  applicationName: "tBoardgameRoom",
  // iPhone/iPad: "Thêm vào màn hình chính" sẽ mở như app, không có thanh Safari.
  appleWebApp: {
    capable: true,
    title: "tBoardgameRoom",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#020617",
  width: "device-width",
  // Giữ tỉ lệ 1:1 khi xoay máy (iOS không giữ lại mức zoom cũ sau khi xoay ngang).
  initialScale: 1,
  maximumScale: 1,
  // Trải kín màn hình iPhone (không còn dải đen hai bên khi xoay ngang); các màn tự chừa
  // tai thỏ / thanh vuốt bằng env(safe-area-inset-*).
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={`${baloo.variable} h-full antialiased dark`}>
      <body className="min-h-full flex flex-col bg-slate-950 text-slate-100 selection:bg-amber-500 selection:text-black">
        <ViewportSync />
        {children}
        <div className="rotate-hint" role="alert">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <rect
              x="18"
              y="6"
              width="28"
              height="52"
              rx="6"
              fill="none"
              stroke="#fbbf24"
              strokeWidth="4"
            />
            <circle cx="32" cy="50" r="2.5" fill="#fbbf24" />
          </svg>
          <p>Vui lòng xoay ngang thiết bị</p>
        </div>
      </body>
    </html>
  );
}
