/**
 * Bể trình phát âm thanh cho soundboard.
 *
 * Safari trên iPhone/iPad chỉ cho một thẻ <audio> phát khi lần phát đầu tiên của chính thẻ đó
 * nằm trong một thao tác của người dùng (chạm, bấm phím). Tạo `new Audio()` cho mỗi tiếng
 * soundboard của người khác vì vậy luôn bị chặn. Ở đây: lần chạm đầu tiên "mở khoá" sẵn vài
 * thẻ (phát một đoạn im lặng), sau đó dùng lại các thẻ này để phát tiếng tới từ người khác.
 */

const POOL_SIZE = 6;

type Slot = { el: HTMLAudioElement; busy: boolean; ready: boolean };
const pool: Slot[] = [];
let silentUrl: string | null = null;

/** WAV im lặng rất ngắn (0,05s), tạo một lần. */
function silent(): string {
  if (silentUrl) return silentUrl;
  const samples = 400;
  const rate = 8000;
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  const text = (at: number, s: string) =>
    [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples * 2, true);
  let binary = "";
  for (const byte of new Uint8Array(buffer))
    binary += String.fromCharCode(byte);
  silentUrl = `data:audio/wav;base64,${btoa(binary)}`;
  return silentUrl;
}

/** Đã có thẻ nào được mở khoá chưa. */
export function soundboardAudioReady(): boolean {
  return pool.some((slot) => slot.ready);
}

/**
 * Gọi trong một thao tác của người dùng: mở khoá các thẻ chưa mở khoá trong bể.
 * Thẻ đang phát hoặc đã mở khoá thì bỏ qua (không phát lại đoạn im lặng).
 */
export function unlockSoundboardAudio(): void {
  if (typeof Audio === "undefined") return;
  while (pool.length < POOL_SIZE)
    pool.push({ el: new Audio(), busy: false, ready: false });
  for (const slot of pool) {
    if (slot.busy || slot.ready) continue;
    try {
      slot.el.src = silent();
      const played = slot.el.play();
      void Promise.resolve(played)
        .then(() => {
          slot.ready = true;
          if (!slot.busy) slot.el.pause();
        })
        .catch(() => {});
    } catch {
      /* Trình duyệt không hỗ trợ: dùng new Audio() như cũ. */
    }
  }
}

/** Lấy một trình phát cho `src`: thẻ đã mở khoá còn rảnh, nếu không có thì tạo mới. */
export function acquireSoundboardAudio(src: string): HTMLAudioElement {
  const slot = pool.find((s) => s.ready && !s.busy);
  if (!slot) return new Audio(src);
  slot.busy = true;
  slot.el.src = src;
  return slot.el;
}

/** Dừng và trả trình phát về bể (thẻ tạo mới thì chỉ dừng). */
export function releaseSoundboardAudio(el: HTMLAudioElement): void {
  el.pause();
  const slot = pool.find((s) => s.el === el);
  if (slot) slot.busy = false;
}

/** Trình duyệt chặn một thẻ trong bể: lần chạm sau mở khoá lại thẻ đó. */
export function markSoundboardAudioBlocked(el: HTMLAudioElement): void {
  const slot = pool.find((s) => s.el === el);
  if (slot) {
    slot.ready = false;
    slot.busy = false;
  }
}

/** Chỉ dùng trong test: xoá bể để mỗi test bắt đầu như lần đầu vào trang. */
export function resetSoundboardAudioForTests(): void {
  pool.length = 0;
}
