"use client";

import React from "react";
import Tile from "./Tile";
import InfoToken from "./InfoToken";
import {
  CutTileModel,
  StandModel,
  TableTileModel,
} from "../../lib/tableViewModel";

export interface TileStandProps {
  stand: StandModel;
  cutTiles?: CutTileModel[];
  onTileClick?: (slot: TableTileModel) => void;
  size?: "sm" | "md" | "lg";
}

export default function TileStand({
  stand,
  cutTiles = [],
  onTileClick,
  size = "md",
}: TileStandProps) {
  return (
    <div className="flex flex-col items-center gap-1.5 w-full">
      {/* AREA IN FRONT OF STAND (Facing the central board): Info Tokens & Face-up Cut Tiles */}
      <div className="flex items-end justify-center gap-2 min-h-[30px] w-full px-2">
        {/* Info Tokens positioned along slot columns */}
        <div className="flex items-end justify-center gap-1.5 sm:gap-2">
          {stand.slots.map((slot) => {
            const hasInfo = slot.infoToken !== undefined && !slot.isCut;
            return (
              <div
                key={slot.slotIndex}
                className={`flex items-center justify-center shrink-0 ${
                  size === "sm"
                    ? "w-[32px]"
                    : size === "lg"
                      ? "w-[48px]"
                      : "w-[40px]"
                }`}
              >
                {hasInfo && (
                  <InfoToken
                    tokenValue={slot.infoToken!}
                    size={size === "sm" ? "sm" : "md"}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* THE MAIN PHYSICAL TILE STAND RAIL */}
      <div className="relative p-2 sm:p-2.5 rounded-2xl bg-gradient-to-b from-[#1b222d] to-[#0c1015] border-2 border-[#2b3748] shadow-[0_10px_25px_rgba(0,0,0,0.85)] max-w-full">
        {/* Top Metallic Bevel Highlight */}
        <div className="absolute top-1 left-3 right-3 h-[2px] bg-gradient-to-r from-transparent via-slate-500/30 to-transparent pointer-events-none" />

        {/* Tiles Row (Single horizontal line, never wrap) */}
        <div className="flex items-end justify-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-1 px-1">
          {stand.slots.map((slot) => {
            return (
              <div
                key={slot.slotIndex}
                className="relative flex flex-col items-center shrink-0"
              >
                <Tile
                  color={slot.color}
                  value={slot.value}
                  isViewer={slot.isViewer}
                  isCut={slot.isCut}
                  isSelected={slot.isSelectedTarget || slot.isSelectedOwnWire}
                  isDetectorSelected={slot.isSelectedDetector}
                  onClick={() => onTileClick?.(slot)}
                  size={size}
                />
              </div>
            );
          })}
        </div>

        {/* Bottom Rail Base Feet */}
        <div className="absolute -bottom-1.5 left-6 right-6 h-1.5 bg-[#080b0f] rounded-b-md border-b border-[#1e2633]" />
      </div>

      {/* FACE-UP CUT TILES AREA (Displayed on table in front of rack) */}
      {cutTiles.length > 0 && (
        <div className="flex items-center gap-1 mt-1 p-1 px-2 rounded-lg bg-black/40 border border-slate-800/60 max-w-full overflow-x-auto">
          <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider shrink-0 mr-1">
            Đã cắt:
          </span>
          <div className="flex items-center gap-1">
            {cutTiles.map((tile, i) => (
              <div
                key={i}
                className={`flex items-center justify-center px-1.5 py-0.5 rounded text-[10px] font-black border ${
                  tile.color === "red"
                    ? "bg-red-950/80 border-red-500 text-red-200"
                    : tile.color === "yellow"
                      ? "bg-amber-950/80 border-amber-400 text-amber-200"
                      : "bg-blue-950/80 border-blue-400 text-blue-200"
                }`}
              >
                {tile.color === "yellow" ? "Y" : `#${tile.value}`}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
