import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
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
  title: "Bomb Busters",
  description: "Trò chơi gỡ bom hợp tác Bomb Busters",
  applicationName: "Bomb Busters",
  // iPhone/iPad: "Thêm vào màn hình chính" sẽ mở như app, không có thanh Safari.
  appleWebApp: {
    capable: true,
    title: "Bomb Busters",
    statusBarStyle: "black",
  },
};

export const viewport: Viewport = {
  themeColor: "#020617",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={`${baloo.variable} h-full antialiased dark`}>
      <body className="min-h-full flex flex-col bg-slate-950 text-slate-100 selection:bg-amber-500 selection:text-black">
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
          <p>Xoay ngang điện thoại để chơi</p>
        </div>
      </body>
    </html>
  );
}
