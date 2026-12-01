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
    const Audio = window.AudioContext;
    if (!Audio) return;
    if (context?.state === "closed") context = undefined;
    context ??= new Audio();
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
      success: [520, 820, 0.14],
      wrong: [300, 170, 0.18],
      exploded: [150, 45, 0.4],
    } as const;
    if (
      effect === "missionWon" ||
      effect === "missionLost" ||
      effect === "yourTurn"
    ) {
      const notes =
        effect === "yourTurn"
          ? [660, 880]
          : effect === "missionWon"
            ? [523, 659, 784, 1047]
            : [392, 330, 262, 196];
      notes.forEach((frequency, index) => {
        const start = audio.currentTime + index * 0.14;
        const duration = index === notes.length - 1 ? 0.32 : 0.2;
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = effect === "missionLost" ? "triangle" : "sine";
        oscillator.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(
          effect === "yourTurn" ? 0.1 : 0.055,
          start + 0.015,
        );
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        oscillator.connect(gain);
        gain.connect(audio.destination);
        oscillator.onended = () => {
          oscillator.disconnect();
          gain.disconnect();
        };
        oscillator.start(start);
        oscillator.stop(start + duration);
      });
      return;
    }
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
