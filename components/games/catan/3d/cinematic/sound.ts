/**
 * Tiếng của phim xây dựng, tổng hợp bằng WebAudio (không cần tệp âm thanh): vút (camera), lách cách
 * gỗ (giàn giáo), cộc (búa, cao độ lệch ±10%), gỗ đổ (tháo giàn), chuông (xong). Theo công tắc
 * hiệu ứng âm thanh chung của game (localStorage "bombbusters:sfx").
 */

export type CineSound = "whoosh" | "clack" | "hammer" | "fall" | "chime";

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function sfxOn() {
  try {
    return localStorage.getItem("bombbusters:sfx") !== "off";
  } catch {
    return true;
  }
}

function audio(): AudioContext | null {
  if (typeof window === "undefined" || !window.AudioContext) return null;
  if (ctx?.state === "closed") ctx = null;
  ctx ??= new window.AudioContext();
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx.state === "running" ? ctx : null;
}

function noiseBuffer(a: AudioContext) {
  if (noise && noise.sampleRate === a.sampleRate) return noise;
  const len = Math.floor(a.sampleRate * 0.6);
  noise = a.createBuffer(1, len, a.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

/** Một tiếng nhiễu lọc dải (gỗ, gió). */
function burst(
  a: AudioContext,
  at: number,
  dur: number,
  freq: number,
  q: number,
  vol: number,
  sweepTo?: number,
) {
  const src = a.createBufferSource();
  src.buffer = noiseBuffer(a);
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, at);
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, at + dur);
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.012, dur / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(filter).connect(gain).connect(a.destination);
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  src.start(at);
  src.stop(at + dur + 0.02);
}

/** Một nốt ngắn (thân gỗ, chuông). */
function tone(
  a: AudioContext,
  at: number,
  dur: number,
  freq: number,
  vol: number,
  type: OscillatorType = "sine",
  dropTo?: number,
) {
  const osc = a.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (dropTo) osc.frequency.exponentialRampToValueAtTime(dropTo, at + dur);
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(a.destination);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

/** Tạo sẵn AudioContext (gọi trong một thao tác của người dùng). */
export function primeCineAudio() {
  if (!sfxOn()) return;
  try {
    const a = audio();
    if (a) noiseBuffer(a);
  } catch {
    // Không có WebAudio.
  }
}

export function playCine(sound: CineSound) {
  if (!sfxOn()) return;
  try {
    const a = audio();
    if (!a) return;
    const now = a.currentTime + 0.005;
    switch (sound) {
      case "whoosh":
        burst(a, now, 0.62, 380, 0.9, 0.05, 1700);
        break;
      case "clack": {
        const f = 1500 + Math.random() * 500;
        burst(a, now, 0.06, f, 6, 0.09);
        tone(a, now, 0.07, f / 2.4, 0.05, "triangle");
        break;
      }
      case "hammer": {
        const k = 0.9 + Math.random() * 0.2;
        tone(a, now, 0.11, 330 * k, 0.11, "triangle", 170 * k);
        burst(a, now, 0.035, 2600 * k, 3, 0.06);
        break;
      }
      case "fall":
        for (let i = 0; i < 4; i++) {
          const at = now + i * 0.07 + Math.random() * 0.03;
          burst(a, at, 0.09, 700 + Math.random() * 500, 4, 0.08);
          tone(a, at, 0.1, 160 + Math.random() * 90, 0.05, "triangle");
        }
        burst(a, now + 0.28, 0.32, 240, 0.8, 0.05);
        break;
      case "chime":
        [1046.5, 1318.5, 1568].forEach((f, i) => {
          tone(a, now + i * 0.085, 0.75, f, 0.045);
          tone(a, now + i * 0.085, 0.4, f * 2, 0.012);
        });
        break;
    }
  } catch {
    // WebAudio bị chặn: im lặng.
  }
}
