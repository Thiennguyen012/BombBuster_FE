import React from "react";
import type { CharacterKind } from "../../lib/tableViewModel";

/** Original vector artwork; all characters share the same personal ability. */
export default function CharacterArt({ kind }: { kind: CharacterKind }) {
  return (
    <svg viewBox="0 0 80 100" className="character-art" aria-hidden="true">
      <rect width="80" height="100" rx="8" fill="#f7fafb" />
      {kind === "rabbit" && (
        <>
          <ellipse
            cx="29"
            cy="22"
            rx="8"
            ry="20"
            fill="#f8fafb"
            stroke="#263841"
            strokeWidth="3"
          />
          <ellipse
            cx="51"
            cy="22"
            rx="8"
            ry="20"
            fill="#f8fafb"
            stroke="#263841"
            strokeWidth="3"
          />
        </>
      )}
      {kind === "donkey" && (
        <>
          <ellipse cx="27" cy="20" rx="9" ry="20" fill="#ad8d76" />
          <ellipse cx="53" cy="20" rx="9" ry="20" fill="#ad8d76" />
        </>
      )}
      {kind === "owl" && (
        <>
          <path d="M18 16 23 2l13 14M62 16 57 2 44 16" fill="#aebbc3" />
        </>
      )}
      {kind === "dog" && (
        <>
          <ellipse cx="15" cy="38" rx="9" ry="18" fill="#a8764e" />
          <ellipse cx="65" cy="38" rx="9" ry="18" fill="#a8764e" />
        </>
      )}
      <circle
        cx="40"
        cy="35"
        r="24"
        fill={
          kind === "dog"
            ? "#e8c4a2"
            : kind === "donkey"
              ? "#c6a995"
              : kind === "owl"
                ? "#c9d2d7"
                : "#f7fafb"
        }
        stroke={kind === "rabbit" ? "#263841" : "none"}
        strokeWidth="2"
      />
      {kind === "captain" && (
        <>
          <path d="M17 24c1-17 12-23 23-23s22 6 23 23z" fill="#3188d5" />
          <path
            d="M13 24h54"
            stroke="#1c65aa"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === "owl" ? (
        <>
          <circle
            cx="31"
            cy="35"
            r="9"
            fill="#fff"
            stroke="#263841"
            strokeWidth="3"
          />
          <circle
            cx="49"
            cy="35"
            r="9"
            fill="#fff"
            stroke="#263841"
            strokeWidth="3"
          />
          <circle cx="31" cy="35" r="3" fill="#18252d" />
          <circle cx="49" cy="35" r="3" fill="#18252d" />
        </>
      ) : kind === "rabbit" ? (
        <>
          <rect x="21" y="29" width="16" height="12" rx="5" fill="#202b31" />
          <rect x="43" y="29" width="16" height="12" rx="5" fill="#202b31" />
          <path d="M37 34h6" stroke="#202b31" strokeWidth="3" />
        </>
      ) : kind === "donkey" ? (
        <>
          <circle cx="31" cy="34" r="7" fill="#49b9e4" />
          <circle cx="49" cy="34" r="7" fill="#49b9e4" />
        </>
      ) : (
        <>
          <circle cx="31" cy="35" r="3.5" fill="#18252d" />
          <circle cx="49" cy="35" r="3.5" fill="#18252d" />
        </>
      )}
      <ellipse
        cx="40"
        cy="45"
        rx="5"
        ry="3.5"
        fill={kind === "rabbit" ? "#e5838b" : "#263841"}
      />
      <path d="M10 80c3-18 14-25 30-25s27 7 30 25" fill="#ed3535" />
      <circle cx="40" cy="66" r="5" fill="#fff" />
      <path d="M0 75h80v17a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8z" fill="#f28c28" />
      <rect
        x="51"
        y="80"
        width="22"
        height="15"
        rx="3"
        fill="#c8d3d9"
        stroke="#83939b"
        strokeWidth="2"
      />
      <text
        x="62"
        y="91"
        textAnchor="middle"
        fontFamily="system-ui"
        fontSize="8"
        fontWeight="900"
        fill="#263841"
      >
        ×2
      </text>
      {kind === "captain" && (
        <>
          <rect x="0" y="0" width="20" height="16" rx="5" fill="#111" />
          <text
            x="10"
            y="12"
            textAnchor="middle"
            fontFamily="system-ui"
            fontSize="11"
            fill="#fff"
          >
            ★
          </text>
        </>
      )}
    </svg>
  );
}
