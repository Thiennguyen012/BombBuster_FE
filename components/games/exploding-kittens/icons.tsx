import React from "react";

/**
 * Bộ icon nét dùng riêng cho Mèo Nổ: khung 24, nét 1.5, đầu nét tròn.
 * Dự án chưa có thư viện icon nên vẽ tay, giữ cùng một kiểu nét cho mọi chỗ.
 */
type IconProps = {
  size?: number;
  className?: string;
  strokeWidth?: number;
};

function Svg({
  size = 18,
  className = "",
  strokeWidth = 1.5,
  children,
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {children}
    </svg>
  );
}

/** Đóng / bỏ chọn / bị Nope. */
export const IconX = (p: IconProps) => (
  <Svg {...p}>
    <path d="M18 6 6 18M6 6l12 12" />
  </Svg>
);

/** Đã áp dụng. */
export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 6 9 17l-5-5" />
  </Svg>
);

/** Đánh bài ra (thay cho tam giác ▶). */
export const IconPlay = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Svg>
);

/** Số lá trên tay. */
export const IconCards = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="6" width="12" height="15" rx="2" />
    <path d="M8 3h11a2 2 0 0 1 2 2v13" />
  </Svg>
);

/** Số lá Defuse (cái kìm cắt dây). */
export const IconDefuse = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="18" r="3" />
    <path d="M8.1 15.9 16 4M15.9 15.9 8 4" />
  </Svg>
);

/** Xem phóng to. */
export const IconZoom = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5M11 8v6M8 11h6" />
  </Svg>
);

/** Dấu mèo trên mặt sau lá bài. */
export const IconCat = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 20V9l3-5 3 4h4l3-4 3 5v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z" />
    <path d="M9 13v1M15 13v1M10.5 17h3" />
  </Svg>
);
