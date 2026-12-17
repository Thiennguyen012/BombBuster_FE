"use client";

import React from "react";
import { useGameStore } from "../store/gameStore";
import { AvatarFace } from "./AvatarPicker";

/** Avatar người chơi đã chọn ở phòng chờ (lấy từ danh sách người chơi của phòng). */
export function useRoomAvatar(playerId?: string | null): string | null {
  return useGameStore((state) =>
    playerId
      ? (state.room?.players.find((p) => p.id === playerId)?.avatar ?? null)
      : null,
  );
}

/**
 * Mặt avatar của một người chơi trong ván: ảnh avatar họ chọn ở phòng chờ, hoặc chữ cái đầu
 * của tên nếu chưa chọn. Khung tròn (kích thước, màu nền) do nơi dùng quyết định; khung cần
 * `overflow: hidden` để ảnh được cắt tròn.
 */
export default function PlayerFace({
  playerId,
  name,
}: {
  playerId?: string | null;
  name: string;
}) {
  const avatar = useRoomAvatar(playerId);
  return <AvatarFace avatar={avatar} nickname={name} />;
}
