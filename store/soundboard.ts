import { create } from "zustand";

export const useSoundboard = create<{
  playingPlayerIds: string[];
  setPlayingPlayerIds: (ids: string[]) => void;
}>((set) => ({
  playingPlayerIds: [],
  setPlayingPlayerIds: (playingPlayerIds) => set({ playingPlayerIds }),
}));
