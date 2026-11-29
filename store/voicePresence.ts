import { create } from "zustand";

export type VoiceState = "off" | "listening" | "muted" | "speaking";
type VoicePresence = { state: VoiceState; updatedAt: number };

export const useVoicePresence = create<{
  players: Record<string, VoicePresence>;
  update: (playerId: string, state: VoiceState) => void;
  prune: () => void;
  clear: () => void;
}>((set) => ({
  players: {},
  update: (playerId, state) =>
    set((current) => ({
      players: {
        ...current.players,
        [playerId]: { state, updatedAt: Date.now() },
      },
    })),
  prune: () =>
    set((current) => ({
      players: Object.fromEntries(
        Object.entries(current.players).filter(
          ([, value]) => Date.now() - value.updatedAt < 15000,
        ),
      ),
    })),
  clear: () => set({ players: {} }),
}));
