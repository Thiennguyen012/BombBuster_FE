export type SoundEffect =
  | "click"
  | "success"
  | "wrong"
  | "exploded"
  | "missionWon"
  | "missionLost"
  | "yourTurn"
  | "countdownTick"
  | "countdownGo";

let context: AudioContext | undefined;

// Short, one-shot effects only; no music or continuously scheduled audio.
export function playSound(effect: SoundEffect) {
  try {
    if (
      effect === "yourTurn" ||
      effect === "missionWon" ||
      effect === "missionLost" ||
      effect === "success" ||
      effect === "wrong"
    ) {
      const audio = new Audio(
        effect === "yourTurn"
          ? "/audio/next-turn.mp3"
          : effect === "missionWon"
            ? "/audio/victory.mp3"
            : effect === "missionLost"
              ? "/audio/failed.mp3"
              : effect === "success"
                ? "/audio/correct.mp3"
                : "/audio/incorrect.mp3",
      );
      audio.volume = 0.5;
      void audio.play().catch(() => {});
      return;
    }
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) return;
    if (context?.state === "closed") context = undefined;
    context ??= new AudioContextConstructor();
    const audio = context;
    if (audio.state === "suspended") {
      const requestedAt = Date.now();
      void audio
        .resume()
        .then(() => {
          if (audio.state === "running" && Date.now() - requestedAt < 2000) {
            playSound(effect);
          }
        })
        .catch(() => {});
      return;
    }
    if (effect === "countdownTick" || effect === "countdownGo") {
      const now = audio.currentTime;
      const isGo = effect === "countdownGo";
      const duration = isGo ? 0.42 : 0.18;
      const baseFreq = isGo ? 880 : 440;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = isGo ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(baseFreq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(isGo ? 0.08 : 0.07, now + 0.012);
      gain.gain.setValueAtTime(isGo ? 0.075 : 0.065, now + duration * 0.65);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(now);
      osc.stop(now + duration);
      return;
    }
    const tones = {
      click: [520, 350, 0.045],
      exploded: [150, 45, 0.4],
    } as const;
    const [start, end, duration] = tones[effect];
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    oscillator.type = effect === "exploded" ? "triangle" : "sine";
    oscillator.frequency.setValueAtTime(start, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
    oscillator.start(now);
    oscillator.stop(now + duration);
  } catch {
    // Sound is optional and must never block gameplay.
  }
}
