"use client";

import React from "react";
import { WireColor } from "../../types/game";

export interface TileProps {
  color?: WireColor;
  value?: number | string;
  isViewer?: boolean;
  isCut?: boolean;
  isSelected?: boolean;
  isDetectorSelected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
}

export default function Tile({
  color,
  value,
  isViewer = false,
  isCut = false,
  isSelected = false,
  isDetectorSelected = false,
  onClick,
  disabled = false,
  size = "md",
}: TileProps) {
  // Dimensions
  const dimensions = {
    sm: { w: 32, h: 76, radius: 4, numSize: 11, labelSize: 7 },
    md: { w: 40, h: 96, radius: 6, numSize: 14, labelSize: 9 },
    lg: { w: 48, h: 114, radius: 8, numSize: 17, labelSize: 10 },
  }[size];

  const { w, h, radius, numSize, labelSize } = dimensions;

  if (isCut) {
    // Empty socket placeholder on stand
    return (
      <div
        style={{ width: `${w}px`, height: `${h}px` }}
        className="rounded-[6px] border border-dashed border-slate-700/50 bg-slate-900/30 flex items-center justify-center opacity-30 select-none pointer-events-none"
      >
        <div className="w-1.5 h-6 bg-slate-700/40 rounded-full" />
      </div>
    );
  }

  const isYellow = color === "yellow";
  const isRed = color === "red";
  const isBlue = color === "blue" || (!isYellow && !isRed && isViewer);

  // Colors & styling
  const wireStroke = isRed
    ? "#ef4444"
    : isYellow
      ? "#eab308"
      : isBlue
        ? "#38bdf8"
        : "#475569";

  const glowColor = isDetectorSelected
    ? "rgba(59, 130, 246, 0.9)"
    : isSelected
      ? "rgba(245, 158, 11, 0.95)"
      : "transparent";

  const isInteractive = !disabled && Boolean(onClick);

  return (
    <button
      type="button"
      onClick={isInteractive ? onClick : undefined}
      disabled={disabled}
      style={{
        width: `${w}px`,
        height: `${h}px`,
        boxShadow:
          isSelected || isDetectorSelected
            ? `0 -8px 20px ${glowColor}, 0 4px 12px rgba(0,0,0,0.8)`
            : "0 4px 8px rgba(0,0,0,0.6)",
        transform:
          isSelected || isDetectorSelected
            ? "translateY(-14px) scale(1.05)"
            : "translateY(0)",
      }}
      className={`relative group shrink-0 rounded-[6px] transition-transform duration-200 select-none outline-none ${
        isInteractive ? "cursor-pointer hover:-translate-y-2" : "cursor-default"
      }`}
    >
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width={w}
        height={h}
        className="w-full h-full block overflow-visible"
      >
        <defs>
          {/* Card Body Gradient */}
          <linearGradient
            id={`tile-bg-${size}`}
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
          >
            <stop offset="0%" stopColor="#1a2634" />
            <stop offset="50%" stopColor="#121b24" />
            <stop offset="100%" stopColor="#0b1117" />
          </linearGradient>

          {/* Wire highlight */}
          <filter id="wire-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Outer Tile Base */}
        <rect
          x="1"
          y="1"
          width={w - 2}
          height={h - 2}
          rx={radius}
          fill={`url(#tile-bg-${size})`}
          stroke={
            isSelected ? "#fbbf24" : isDetectorSelected ? "#60a5fa" : "#2d3f52"
          }
          strokeWidth={isSelected || isDetectorSelected ? 2.5 : 1.2}
        />

        {/* Inner Card Inset Line */}
        <rect
          x="3.5"
          y="3.5"
          width={w - 7}
          height={h - 7}
          rx={radius - 1.5}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="0.8"
        />

        {/* --- FRONT FACE (Viewer or face-up cut wire) --- */}
        {isViewer ? (
          <>
            {/* Curved circuit wire lines */}
            <path
              d={`M ${w * 0.3} 10 Q ${w * 0.7} ${h * 0.35} ${w * 0.3} ${h * 0.65} T ${w * 0.7} ${h - 10}`}
              fill="none"
              stroke={wireStroke}
              strokeWidth="2.2"
              strokeLinecap="round"
              filter="url(#wire-glow)"
            />
            <path
              d={`M ${w * 0.7} 10 Q ${w * 0.25} ${h * 0.4} ${w * 0.65} ${h * 0.7} T ${w * 0.3} ${h - 10}`}
              fill="none"
              stroke={wireStroke}
              strokeWidth="1.2"
              opacity="0.6"
              strokeLinecap="round"
            />

            {/* BLUE WIRE: Dual numbers at both ends */}
            {isBlue && (
              <>
                {/* Top Number */}
                <text
                  x={w / 2}
                  y={h * 0.22}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={numSize}
                  fontWeight="900"
                  fontFamily="system-ui, sans-serif"
                  style={{ textShadow: "0 1px 3px rgba(0,0,0,0.9)" }}
                >
                  {value}
                </text>

                {/* Bottom Inverted Number (180 deg) */}
                <text
                  x={w / 2}
                  y={-h * 0.78}
                  transform="scale(1, -1)"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={numSize}
                  fontWeight="900"
                  fontFamily="system-ui, sans-serif"
                  style={{ textShadow: "0 1px 3px rgba(0,0,0,0.9)" }}
                >
                  {value}
                </text>
              </>
            )}

            {/* RED WIRE: Big Red Dot and Label */}
            {isRed && (
              <>
                <circle
                  cx={w / 2}
                  cy={h / 2}
                  r={w * 0.28}
                  fill="#dc2626"
                  stroke="#ef4444"
                  strokeWidth="2"
                  filter="url(#wire-glow)"
                />
                <text
                  x={w / 2}
                  y={h * 0.24}
                  textAnchor="middle"
                  fill="#fca5a5"
                  fontSize={labelSize}
                  fontWeight="800"
                  fontFamily="monospace"
                  letterSpacing="1"
                >
                  RED
                </text>
                <text
                  x={w / 2}
                  y={-h * 0.76}
                  transform="scale(1, -1)"
                  textAnchor="middle"
                  fill="#fca5a5"
                  fontSize={labelSize}
                  fontWeight="800"
                  fontFamily="monospace"
                  letterSpacing="1"
                >
                  RED
                </text>
              </>
            )}

            {/* YELLOW WIRE: Yellow Square and Label */}
            {isYellow && (
              <>
                <rect
                  x={w * 0.24}
                  y={h * 0.5 - w * 0.26}
                  width={w * 0.52}
                  height={w * 0.52}
                  rx="3"
                  fill="#eab308"
                  stroke="#fef08a"
                  strokeWidth="2"
                  filter="url(#wire-glow)"
                />
                <text
                  x={w / 2}
                  y={h * 0.24}
                  textAnchor="middle"
                  fill="#fde047"
                  fontSize={labelSize - 1}
                  fontWeight="800"
                  fontFamily="monospace"
                  letterSpacing="0.5"
                >
                  YELLOW
                </text>
                <text
                  x={w / 2}
                  y={-h * 0.76}
                  transform="scale(1, -1)"
                  textAnchor="middle"
                  fill="#fde047"
                  fontSize={labelSize - 1}
                  fontWeight="800"
                  fontFamily="monospace"
                  letterSpacing="0.5"
                >
                  YELLOW
                </text>
              </>
            )}
          </>
        ) : (
          /* --- BACK FACE (Teammate Hidden Wire - NEVER reveal data) --- */
          <>
            {/* Pattern of neutral casing wires */}
            <path
              d={`M ${w * 0.35} 8 L ${w * 0.65} ${h * 0.4} L ${w * 0.35} ${h * 0.6} L ${w * 0.65} ${h - 8}`}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="1.8"
              opacity="0.45"
              strokeLinecap="round"
            />
            <path
              d={`M ${w * 0.65} 8 L ${w * 0.35} ${h * 0.4} L ${w * 0.65} ${h * 0.6} L ${w * 0.35} ${h - 8}`}
              fill="none"
              stroke="#64748b"
              strokeWidth="1.2"
              opacity="0.3"
              strokeLinecap="round"
            />
            {/* Center bomb logo icon outline */}
            <circle
              cx={w / 2}
              cy={h / 2}
              r={w * 0.2}
              fill="#182330"
              stroke="#38bdf8"
              strokeWidth="1.2"
              opacity="0.5"
            />
          </>
        )}
      </svg>
    </button>
  );
}
