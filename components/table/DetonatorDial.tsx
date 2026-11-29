"use client";

import React from "react";
import { DetonatorDial as DialData } from "../../types/game";

export interface DetonatorDialProps {
  dial: DialData;
  size?: number;
}

export default function DetonatorDial({
  dial,
  size = 160,
}: DetonatorDialProps) {
  const { index, skullIndex } = dial;
  const safeSkull = Math.max(skullIndex, 1);
  const clampedIndex = Math.min(Math.max(index, 0), safeSkull);

  // Wheel span: -120 deg to +120 deg (total 240 deg arc)
  const startAngle = -120;
  const totalAngle = 240;
  const needleAngle = startAngle + (clampedIndex / safeSkull) * totalAngle;

  const center = size / 2;
  const radius = size * 0.42;

  return (
    <div
      style={{ width: `${size}px`, height: `${size}px` }}
      className="relative flex flex-col items-center justify-center select-none"
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        className="overflow-visible"
      >
        <defs>
          <radialGradient id="dial-rim" cx="50%" cy="50%" r="50%">
            <stop offset="70%" stopColor="#2c3a47" />
            <stop offset="90%" stopColor="#1e272e" />
            <stop offset="100%" stopColor="#0f1419" />
          </radialGradient>

          <radialGradient id="dial-plate" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="75%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </radialGradient>

          <filter
            id="needle-shadow"
            x="-30%"
            y="-30%"
            width="160%"
            height="160%"
          >
            <feDropShadow
              dx="1"
              dy="2"
              stdDeviation="2"
              floodColor="#000"
              floodOpacity="0.6"
            />
          </filter>
        </defs>

        {/* Outer Heavy Beveled Rim */}
        <circle
          cx={center}
          cy={center}
          r={radius + size * 0.06}
          fill="url(#dial-rim)"
          stroke="#1a232b"
          strokeWidth="2"
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="url(#dial-plate)"
          stroke="#94a3b8"
          strokeWidth="1.5"
        />

        {/* Dial Colored Track Arc Steps */}
        {Array.from({ length: safeSkull + 1 }).map((_, stepIdx) => {
          const stepAngle = startAngle + (stepIdx / safeSkull) * totalAngle;
          const rad = (stepAngle - 90) * (Math.PI / 180);
          const isSkull = stepIdx === safeSkull;
          const isPassed = stepIdx <= clampedIndex;

          const tickX = center + (radius - 12) * Math.cos(rad);
          const tickY = center + (radius - 12) * Math.sin(rad);

          // Color scale from green to red
          const ratio = stepIdx / safeSkull;
          const tickColor = isSkull
            ? "#dc2626"
            : ratio < 0.4
              ? "#22c55e"
              : ratio < 0.75
                ? "#eab308"
                : "#ef4444";

          return (
            <g key={stepIdx}>
              {/* Dot / Indicator on circle */}
              <circle
                cx={tickX}
                cy={tickY}
                r={isSkull ? 7 : isPassed ? 5 : 4}
                fill={isPassed ? tickColor : "#94a3b8"}
                stroke={isPassed ? "#0f172a" : "#cbd5e1"}
                strokeWidth={isSkull ? 1.5 : 1}
              />

              {/* Number or Skull text */}
              <text
                x={center + (radius - 23) * Math.cos(rad)}
                y={center + (radius - 23) * Math.sin(rad) + 3}
                textAnchor="middle"
                fontSize={isSkull ? 12 : 9}
                fontWeight="900"
                fill={isSkull ? "#dc2626" : "#334155"}
                fontFamily="system-ui, sans-serif"
              >
                {isSkull ? "💀" : stepIdx}
              </text>
            </g>
          );
        })}

        {/* DETONATOR Label */}
        <text
          x={center}
          y={center + radius * 0.52}
          textAnchor="middle"
          fontSize={size * 0.055}
          fontWeight="900"
          fill="#475569"
          letterSpacing="1.5"
          fontFamily="system-ui, sans-serif"
        >
          DETONATOR
        </text>

        {/* Rotating Needle (Smooth transition) */}
        <g
          transform={`rotate(${needleAngle}, ${center}, ${center})`}
          style={{
            transition: "transform 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)",
          }}
          filter="url(#needle-shadow)"
        >
          {/* Needle Base Arrow */}
          <polygon
            points={`${center - 4},${center + 12} ${center + 4},${center + 12} ${center + 1.5},${center - radius + 14} ${center - 1.5},${center - radius + 14}`}
            fill="#1e293b"
          />
          {/* Red Pointer Tip */}
          <polygon
            points={`${center - 3},${center - radius + 18} ${center + 3},${center - radius + 18} ${center},${center - radius + 7}`}
            fill="#ef4444"
          />
        </g>

        {/* Center Metal Cap */}
        <circle
          cx={center}
          cy={center}
          r={size * 0.07}
          fill="#334155"
          stroke="#64748b"
          strokeWidth="2"
        />
        <circle cx={center} cy={center} r={size * 0.03} fill="#0f172a" />
      </svg>
    </div>
  );
}
