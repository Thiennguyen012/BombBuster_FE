"use client";

import { useEffect } from "react";

/**
 * iOS (nhất là PWA mở từ màn hình chính) đôi khi giữ lại kích thước / độ cuộn của màn dọc sau
 * khi xoay ngang: các khối `position: fixed` cao 100dvh bị dời xuống và thấp đi cho tới khi mở
 * lại app. Sau mỗi lần xoay / đổi cỡ: cuộn về đầu trang và ghi chiều cao thật vào --app-h
 * (các màn toàn màn hình dùng `var(--app-h, 100dvh)`).
 */
export default function ViewportSync() {
  useEffect(() => {
    const root = document.documentElement;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const sync = () => {
      const height = window.visualViewport?.height ?? window.innerHeight;
      root.style.setProperty("--app-h", `${Math.round(height)}px`);
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    };
    // iOS báo kích thước mới trễ sau sự kiện xoay: đo lại vài lần.
    const schedule = () => {
      sync();
      for (const delay of [100, 300, 700]) timers.push(setTimeout(sync, delay));
    };
    sync();
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
    };
  }, []);
  return null;
}
