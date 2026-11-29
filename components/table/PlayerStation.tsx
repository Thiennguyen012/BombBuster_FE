"use client";

import React from "react";
import { PlayerStationModel, TableTileModel } from "../../lib/tableViewModel";
import TileStand from "./TileStand";

export interface PlayerStationProps {
  station: PlayerStationModel;
  onTileClick?: (slot: TableTileModel) => void;
  size?: "sm" | "md" | "lg";
}

export default function PlayerStation({
  station,
  onTileClick,
  size = "md",
}: PlayerStationProps) {
  const {
    nickname,
    isViewer,
    isCaptain,
    personalEquipmentUsed,
    isActiveTurn,
    isOutOfWires,
    stands,
    cutTiles,
  } = station;

  return (
    <div
      className={`relative flex flex-col items-center transition-all duration-300 max-w-full ${
        isActiveTurn ? "scale-[1.02]" : ""
      } ${isOutOfWires ? "opacity-45" : ""}`}
    >
      {/* Active Turn Halo Ring */}
      {isActiveTurn && (
        <div className="absolute -inset-2.5 rounded-3xl bg-amber-400/15 border-2 border-amber-400/70 animate-pulse pointer-events-none -z-10 shadow-[0_0_30px_rgba(245,158,11,0.35)]" />
      )}

      {/* PLAYER INFO BADGE & CHARACTER CARD */}
      <div className="flex items-center gap-2 mb-2 p-1.5 px-3 rounded-full bg-slate-900/90 border border-slate-700/80 shadow-md">
        {/* Avatar */}
        <div className="w-6 h-6 rounded-full bg-slate-800 flex items-center justify-center text-xs border border-slate-600">
          {isCaptain ? "⭐" : "🎖️"}
        </div>

        {/* Nickname */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-black text-white truncate max-w-[120px]">
            {nickname}
          </span>
          {isViewer && (
            <span className="text-[10px] text-amber-400 font-bold">(Bạn)</span>
          )}
        </div>

        {/* Captain Badge */}
        {isCaptain && (
          <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30">
            Captain
          </span>
        )}

        {/* Personal Equipment (Double Detector) Status */}
        <span
          title="Thiết bị cá nhân (Double Detector)"
          className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
            personalEquipmentUsed
              ? "bg-slate-800 text-slate-500 line-through"
              : "bg-blue-950/80 text-blue-300 border border-blue-500/40"
          }`}
        >
          {personalEquipmentUsed ? "Dò: Đã dùng" : "Dò: Sẵn sàng"}
        </span>

        {/* Out of wires badge */}
        {isOutOfWires && (
          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-800 text-slate-400">
            Hết dây
          </span>
        )}

        {/* Active Turn Indicator */}
        {isActiveTurn && (
          <span className="text-[10px] font-black text-amber-400 animate-bounce">
            👉 Lượt
          </span>
        )}
      </div>

      {/* STANDS (If player has 2 stands, placed side by side in ONE hand block) */}
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 max-w-full">
        {stands.map((stand) => (
          <TileStand
            key={stand.standIndex}
            stand={stand}
            cutTiles={
              stands.length === 1
                ? cutTiles
                : stand.standIndex === 0
                  ? cutTiles
                  : []
            }
            onTileClick={onTileClick}
            size={size}
          />
        ))}
      </div>
    </div>
  );
}
