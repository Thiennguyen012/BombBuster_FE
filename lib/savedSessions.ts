export type SavedSession = {
  id: string;
  token: string;
  playerId: string;
  nickname: string;
  roomId: number;
  roomCode: string;
  /** Game của phòng (để màn khôi phục hiện đúng icon trước khi tải xong phòng). */
  gameType?: string;
};

export const STORAGE_KEY = "bombbusters:sessions:v1";
const TAB_KEY = "bombbusters:session-id:v1";

export function readSessions(): SavedSession[] {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "[]",
    );
    if (!Array.isArray(value)) return [];
    return value.filter(
      (s): s is SavedSession =>
        s &&
        typeof s.id === "string" &&
        typeof s.token === "string" &&
        !!s.token &&
        typeof s.playerId === "string" &&
        typeof s.nickname === "string" &&
        typeof s.roomId === "number" &&
        typeof s.roomCode === "string",
    );
  } catch {
    return [];
  }
}

export function activeSessionId(): string | null {
  try {
    return sessionStorage.getItem(TAB_KEY);
  } catch {
    return null;
  }
}

export function selectSession(id: string): void {
  try {
    sessionStorage.setItem(TAB_KEY, id);
  } catch {
    /* Browser storage may be unavailable. */
  }
}

export function clearTabSession(): void {
  try {
    sessionStorage.removeItem(TAB_KEY);
  } catch {
    /* Browser storage may be unavailable. */
  }
}

export function saveSession(session: Omit<SavedSession, "id">): void {
  try {
    const id =
      activeSessionId() ??
      (typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ ...session, id }]));
    selectSession(id);
  } catch {
    /* The game remains playable even when browser storage is blocked. */
  }
}

/** Đổi tên trong phiên đang mở (sau khi đổi tên ở phòng chờ). */
export function renameActiveSession(nickname: string): void {
  try {
    const id = activeSessionId();
    if (!id) return;
    const next = readSessions().map((s) =>
      s.id === id ? { ...s, nickname } : s,
    );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* Browser storage may be unavailable. */
  }
}

export function removeSession(id: string): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(readSessions().filter((session) => session.id !== id)),
    );
    if (activeSessionId() === id) sessionStorage.removeItem(TAB_KEY);
  } catch {
    /* Browser storage may be unavailable. */
  }
}

/** Ghi nhớ game của phòng vào phiên đang dùng (phiên tạo bằng mã phòng chưa biết game lúc lưu). */
export function rememberGameType(gameType: string): void {
  try {
    const id = activeSessionId();
    const sessions = readSessions();
    if (!sessions.some((s) => s.id === id && s.gameType !== gameType)) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(
        sessions.map((s) => (s.id === id ? { ...s, gameType } : s)),
      ),
    );
  } catch {
    /* Browser storage may be unavailable. */
  }
}

/** Game của phiên lưu gần nhất (nếu đã biết). */
export function savedGameType(): string | undefined {
  return readSessions().at(-1)?.gameType;
}
