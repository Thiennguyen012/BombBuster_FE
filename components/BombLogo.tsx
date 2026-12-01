import React from "react";

export default function BombLogo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 84 90" aria-hidden="true">
      <path
        d="M43 25c-1-12 3-18 13-19"
        fill="none"
        stroke="#81929b"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path d="m64 1 2 6 6 1-5 4 1 6-5-3-5 3 1-6-4-4 6-1z" fill="#ffad12" />
      <rect x="32" y="18" width="18" height="12" rx="3" fill="#536670" />
      <circle cx="40" cy="52" r="31" fill="#151d24" />
      <circle cx="29" cy="40" r="7" fill="#53616c" />
      <circle cx="31" cy="53" r="2.5" fill="white" />
      <circle cx="48" cy="53" r="2.5" fill="white" />
      <path
        d="M32 63q8 7 16 0"
        fill="none"
        stroke="white"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
