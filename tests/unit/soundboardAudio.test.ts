import { afterEach, expect, it, vi } from "vitest";
import {
  acquireSoundboardAudio,
  markSoundboardAudioBlocked,
  releaseSoundboardAudio,
  resetSoundboardAudioForTests,
  unlockSoundboardAudio,
} from "../../lib/soundboardAudio";

class FakeAudio {
  src = "";
  play = vi.fn().mockResolvedValue(undefined);
  pause = vi.fn();
  constructor(src?: string) {
    if (src) this.src = src;
    created.push(this);
  }
}
const created: FakeAudio[] = [];

afterEach(() => {
  resetSoundboardAudioForTests();
  created.length = 0;
  vi.unstubAllGlobals();
});

it("reuses audio elements unlocked by a tap for sounds that arrive later", async () => {
  vi.stubGlobal("Audio", FakeAudio);
  // Chưa chạm: tạo trình phát mới như cũ.
  const before = acquireSoundboardAudio("/a.mp3") as unknown as FakeAudio;
  expect(before.src).toBe("/a.mp3");

  unlockSoundboardAudio();
  const pooled = created.slice(1);
  expect(pooled).toHaveLength(6);
  expect(pooled.every((a) => a.play.mock.calls.length === 1)).toBe(true);
  await Promise.resolve();
  await Promise.resolve();

  // Tiếng tới sau (không trong thao tác của người dùng) dùng lại thẻ đã mở khoá.
  const count = created.length;
  const el = acquireSoundboardAudio("/b.mp3");
  expect(created).toHaveLength(count);
  expect(pooled).toContain(el);
  expect(el.src).toBe("/b.mp3");

  // Trả về bể rồi lấy lại được; bị chặn thì lần chạm sau mở khoá lại.
  releaseSoundboardAudio(el);
  expect(acquireSoundboardAudio("/c.mp3")).toBe(el);
  markSoundboardAudioBlocked(el);
  unlockSoundboardAudio();
  expect((el as unknown as FakeAudio).play).toHaveBeenCalledTimes(2);
});
