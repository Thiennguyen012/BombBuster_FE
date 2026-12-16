import {
  ActionPayload,
  GameCatalogEntry,
  GameProjection,
  GenericActionBody,
  MissionSummary,
  RoomDetails,
} from "../types/game";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorCode = (data && data.code) || "UNKNOWN_ERROR";
    const errorMessage =
      (data && data.message) || errorCode || "Yêu cầu thất bại";
    throw new ApiError(errorMessage, errorCode, response.status);
  }

  return data as T;
}

export type AuthResponse = {
  roomId: number;
  code: string;
  playerId: string;
  token: string;
};

export async function createRoom(
  nickname: string,
  gameType?: string,
  password?: string,
): Promise<AuthResponse> {
  return request<AuthResponse>("/api/rooms", {
    method: "POST",
    body: JSON.stringify({
      nickname,
      ...(gameType ? { gameType } : {}),
      ...(password ? { password } : {}),
    }),
  });
}

export async function getGames(): Promise<{ games: GameCatalogEntry[] }> {
  return request<{ games: GameCatalogEntry[] }>("/api/games");
}

export async function setRoomOptions(
  code: string,
  options: Record<string, unknown>,
  token: string,
): Promise<RoomDetails> {
  return request<RoomDetails>(
    `/api/rooms/${code.toUpperCase()}/options`,
    { method: "POST", body: JSON.stringify({ options }) },
    token,
  );
}

export async function joinRoom(
  code: string,
  nickname: string,
  password?: string,
): Promise<AuthResponse> {
  return request<AuthResponse>(`/api/rooms/${code.toUpperCase()}/join`, {
    method: "POST",
    body: JSON.stringify(password ? { nickname, password } : { nickname }),
  });
}

/** Người chơi chọn avatar có sẵn; null để về avatar chữ cái. */
export async function setPlayerAvatar(
  code: string,
  avatar: string | null,
  token: string,
): Promise<RoomDetails> {
  return request<RoomDetails>(
    `/api/rooms/${code.toUpperCase()}/avatar`,
    { method: "POST", body: JSON.stringify({ avatar }) },
    token,
  );
}

/** Người chơi đổi tên của mình trong phòng chờ. */
export async function renamePlayer(
  code: string,
  nickname: string,
  token: string,
): Promise<RoomDetails> {
  return request<RoomDetails>(
    `/api/rooms/${code.toUpperCase()}/nickname`,
    { method: "POST", body: JSON.stringify({ nickname }) },
    token,
  );
}

/** Chủ phòng khóa phòng bằng mật khẩu; null để mở khóa. */
export async function setRoomPassword(
  code: string,
  password: string | null,
  token: string,
): Promise<RoomDetails> {
  return request<RoomDetails>(
    `/api/rooms/${code.toUpperCase()}/password`,
    { method: "POST", body: JSON.stringify({ password }) },
    token,
  );
}

export async function getMissions(): Promise<{ missions: MissionSummary[] }> {
  return request<{ missions: MissionSummary[] }>("/api/missions");
}

export async function getRoom(
  code: string,
  token: string,
): Promise<RoomDetails> {
  return request<RoomDetails>(`/api/rooms/${code.toUpperCase()}`, {}, token);
}

export async function recordRoomActivity(
  code: string,
  token: string,
): Promise<void> {
  await request(
    `/api/rooms/${code.toUpperCase()}/activity`,
    { method: "POST" },
    token,
  );
}

export type VoiceSignal = {
  roomId: number;
  sender: string;
  type: "hello" | "ready" | "offer" | "answer" | "candidate" | "bye";
  sdp?: string;
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
};

export type ChatMessage = {
  id: number;
  senderId: string;
  nickname: string;
  text: string;
  createdAt: string;
};

export type SoundboardItem = {
  id: number;
  gameId: number | null;
  senderId: string;
  clipId: string;
  startsAt: number;
  endsAt: number;
};
export type SoundboardSnapshot = {
  items: SoundboardItem[];
  clips: Record<string, { label: string; durationMs: number }>;
  serverTime: number;
};

export function getSoundboard(code: string, token: string) {
  return request<SoundboardSnapshot>(
    `/api/rooms/${code.toUpperCase()}/soundboard`,
    {},
    token,
  );
}

export function queueSoundboard(
  code: string,
  clipId: string,
  token: string,
  gameId?: number | null,
) {
  return request<{ item: SoundboardItem; serverTime: number }>(
    `/api/rooms/${code.toUpperCase()}/soundboard`,
    { method: "POST", body: JSON.stringify({ gameId, clipId }) },
    token,
  );
}

export async function sendVoicePresence(
  code: string,
  token: string,
  state: "off" | "listening" | "muted" | "speaking",
): Promise<void> {
  await request(
    `/api/rooms/${encodeURIComponent(code)}/voice/presence`,
    { method: "POST", body: JSON.stringify({ state }) },
    token,
  );
}

export async function getRoomMessages(
  code: string,
  token: string,
): Promise<{ messages: ChatMessage[] }> {
  return request(`/api/rooms/${encodeURIComponent(code)}/chat`, {}, token);
}

export async function sendRoomMessage(
  code: string,
  token: string,
  message: string,
): Promise<{ message: ChatMessage }> {
  return request(
    `/api/rooms/${encodeURIComponent(code)}/chat`,
    { method: "POST", body: JSON.stringify({ message }) },
    token,
  );
}

export async function getVoiceConfig(
  code: string,
  token: string,
): Promise<{ iceServers: RTCIceServer[]; ttl: number }> {
  return request(
    `/api/rooms/${encodeURIComponent(code)}/voice/config`,
    {},
    token,
  );
}

export async function getVoiceSession(
  code: string,
  token: string,
): Promise<{ url: string; token: string }> {
  return request(
    `/api/rooms/${encodeURIComponent(code)}/voice/session`,
    { method: "POST" },
    token,
  );
}

export async function sendVoiceSignal(
  code: string,
  token: string,
  signal: Omit<VoiceSignal, "roomId" | "sender"> & { recipient: string },
): Promise<void> {
  await request(
    `/api/rooms/${encodeURIComponent(code)}/voice/signal`,
    { method: "POST", body: JSON.stringify(signal) },
    token,
  );
}

export async function checkRoomSession(
  code: string,
  token: string,
): Promise<{ roomId: number }> {
  return request(`/api/rooms/${code.toUpperCase()}/session`, {}, token);
}

export async function selectMission(
  code: string,
  mission: string,
  token: string,
): Promise<RoomDetails> {
  return request<RoomDetails>(
    `/api/rooms/${code.toUpperCase()}/mission`,
    {
      method: "POST",
      body: JSON.stringify({ mission }),
    },
    token,
  );
}

export async function setReady(
  code: string,
  ready: boolean,
  token: string,
): Promise<RoomDetails> {
  return request<RoomDetails>(
    `/api/rooms/${code.toUpperCase()}/ready`,
    {
      method: "POST",
      body: JSON.stringify({ ready }),
    },
    token,
  );
}

export async function kickPlayer(
  code: string,
  playerId: string,
  token: string,
): Promise<RoomDetails> {
  return request<RoomDetails>(
    `/api/rooms/${code.toUpperCase()}/kick`,
    {
      method: "POST",
      body: JSON.stringify({ playerId }),
    },
    token,
  );
}

export async function transferHost(
  code: string,
  playerId: string,
  token: string,
): Promise<RoomDetails> {
  return request<RoomDetails>(
    `/api/rooms/${code.toUpperCase()}/transfer-host`,
    {
      method: "POST",
      body: JSON.stringify({ playerId }),
    },
    token,
  );
}

export async function leaveRoom(code: string, token: string): Promise<void> {
  await request(
    `/api/rooms/${code.toUpperCase()}/leave`,
    { method: "POST" },
    token,
  );
}

export function disconnectRoom(code: string, token: string): void {
  try {
    void fetch(`${BASE_URL}/api/rooms/${code.toUpperCase()}/disconnect`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      keepalive: true,
    });
  } catch {
    // Ignore unload network errors
  }
}

export async function disbandRoom(code: string, token: string): Promise<void> {
  await request(
    `/api/rooms/${code.toUpperCase()}`,
    { method: "DELETE" },
    token,
  );
}

export async function startGame(
  code: string,
  mission: string | undefined,
  token: string,
): Promise<{ gameId: number; version: number }> {
  return request<{ gameId: number; version: number }>(
    `/api/rooms/${code.toUpperCase()}/start`,
    {
      method: "POST",
      body: JSON.stringify(mission ? { mission } : {}),
    },
    token,
  );
}

export async function getGameState(
  gameId: number,
  token: string,
): Promise<{
  gameId: number;
  gameType?: string;
  version: number;
  state: GameProjection;
}> {
  return request<{
    gameId: number;
    gameType?: string;
    version: number;
    state: GameProjection;
  }>(`/api/games/${gameId}/state`, {}, token);
}

export async function sendGameAction(
  gameId: number,
  payload: ActionPayload,
  token: string,
): Promise<{
  gameId: number;
  version: number;
  state: GameProjection;
  replayed?: boolean;
  resultVersion?: number;
}> {
  return request<{
    gameId: number;
    version: number;
    state: GameProjection;
    replayed?: boolean;
    resultVersion?: number;
  }>(
    `/api/games/${gameId}/actions`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    token,
  );
}

/** Gửi action của game không phải Bomb Busters (payload do module game quyết định). */
export async function sendRawGameAction(
  gameId: number,
  payload: GenericActionBody & { version: number; idempotencyKey: string },
  token: string,
): Promise<{
  gameId: number;
  gameType?: string;
  version: number;
  state: unknown;
  replayed?: boolean;
}> {
  return request(
    `/api/games/${gameId}/actions`,
    { method: "POST", body: JSON.stringify(payload) },
    token,
  );
}
