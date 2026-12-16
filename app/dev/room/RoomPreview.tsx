"use client";

import React, { useEffect, useState } from "react";
import { useGameStore } from "../../../store/gameStore";
import WaitingRoom from "../../../components/WaitingRoom";
import VoiceChat from "../../../components/VoiceChat";
import RoomChat from "../../../components/RoomChat";
import Soundboard from "../../../components/Soundboard";
import "../../../components/lobby.css";

/** Phòng chờ dựng từ dữ liệu giả để chỉnh giao diện mà không cần backend. */
export default function RoomPreview() {
  const [ready, setReady] = useState(false);
  const [game, setGame] = useState("bombbusters");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gameType = params.get("g") ?? "bombbusters";
    const count = Number(params.get("n") ?? 1);
    const names = ["sss", "Lan", "Hùng", "Vy", "Minh"];
    useGameStore.setState({
      playerId: "p1",
      isHost: true,
      roomCode: "TCJ1BA",
      gameType,
      screen: "room",
      error: null,
      room: {
        roomId: 1,
        code: "TCJ1BA",
        hostId: "p1",
        gameType,
        players: names.slice(0, count).map((nickname, i) => ({
          id: `p${i + 1}`,
          nickname,
          ready: i > 0,
        })),
        gameId: null,
      },
      fetchMissions: async () => undefined,
      fetchRoom: async () => undefined,
      // Xem trước khóa phòng không cần backend.
      setRoomPassword: async (password: string | null) => {
        const room = useGameStore.getState().room;
        if (room)
          useGameStore.setState({
            room: { ...room, locked: password !== null },
          });
        return true;
      },
      setAvatar: async (avatar: string | null) => {
        const room = useGameStore.getState().room;
        if (room)
          useGameStore.setState({
            room: {
              ...room,
              players: room.players.map((p) =>
                p.id === "p1" ? { ...p, avatar } : p,
              ),
            },
          });
        return true;
      },
      renameSelf: async (nickname: string) => {
        const room = useGameStore.getState().room;
        if (room)
          useGameStore.setState({
            room: {
              ...room,
              players: room.players.map((p) =>
                p.id === "p1" ? { ...p, nickname } : p,
              ),
            },
          });
        return true;
      },
    } as never);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGame(gameType);
    setReady(true);
  }, []);
  if (!ready) return null;
  return (
    <main className="flex w-full flex-1 flex-col justify-between py-6 phone:py-0">
      <div className={`room-background lobby-theme-${game}`} aria-hidden="true">
        <div className="lobby-decoration lobby-decoration-top" />
        <div className="lobby-decoration lobby-decoration-bottom" />
      </div>
      <div className="relative z-10 w-full">
        <WaitingRoom />
      </div>
      <div className="comms-shell comms-room">
        <VoiceChat />
        <RoomChat />
        <Soundboard />
      </div>
    </main>
  );
}
