import type { Metadata } from "next";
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
      </body>
    </html>
  );
}
