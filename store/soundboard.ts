import { create } from "zustand";

export const useSoundboard = create<{
  playingPlayerId: string | null;
  setPlayingPlayerId: (id: string | null) => void;
}>((set) => ({
  playingPlayerId: null,
  setPlayingPlayerId: (playingPlayerId) => set({ playingPlayerId }),
}));
