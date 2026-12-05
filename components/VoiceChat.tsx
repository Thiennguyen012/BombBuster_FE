"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createEcho } from "../lib/echo";
import {
  ApiError,
  getVoiceConfig,
  sendVoiceSignal,
  sendVoicePresence,
  type VoiceSignal,
} from "../lib/api";
import { useGameStore } from "../store/gameStore";
import { useVoicePresence, type VoiceState } from "../store/voicePresence";
import { useSoundboard } from "../store/soundboard";
import "./voice.css";

type Peer = {
  connection: RTCPeerConnection;
  pending: RTCIceCandidateInit[];
  sentCandidates: Omit<VoiceSignal, "sender" | "roomId">[];
  offering: boolean;
  audio?: HTMLAudioElement;
};

export default function VoiceChat() {
  const { roomCode, roomId, playerId, token, room } = useGameStore();
  const playingSound = useSoundboard(
    (state) => !!playerId && state.playingPlayerIds.includes(playerId),
  );
  const [status, setStatus] = useState<"off" | "connecting" | "on">("off");
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState<string[]>([]);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const deafenedRef = useRef(false);
  const mutedRef = useRef(false);
  const presenceTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const voiceContext = useRef<AudioContext | null>(null);
  const peers = useRef(new Map<string, Peer>());
  const stream = useRef<MediaStream | null>(null);
  const echo = useRef<ReturnType<typeof createEcho>>(null);
  const generation = useRef(0);
  const connectTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const members = useRef<string[]>([]);
  const announced = useRef(new Set<string>());

  const send = useCallback(
    async (
      recipient: string,
      signal: Omit<VoiceSignal, "sender" | "roomId">,
    ) => {
      if (!roomCode || !token) return;
      await sendVoiceSignal(roomCode, token, { ...signal, recipient });
    },
    [roomCode, token],
  );

  const cleanup = useCallback(
    (notify: boolean) => {
      generation.current++;
      if (presenceTimer.current) clearInterval(presenceTimer.current);
      presenceTimer.current = null;
      if (retryTimer.current) clearInterval(retryTimer.current);
      retryTimer.current = null;
      if (voiceContext.current)
        void voiceContext.current.close().catch(() => {});
      voiceContext.current = null;
      if (stream.current && roomCode && token && playerId) {
        useVoicePresence.getState().update(playerId, "off");
        void sendVoicePresence(roomCode, token, "off").catch(() => {});
      }
      if (connectTimeout.current) clearTimeout(connectTimeout.current);
      connectTimeout.current = null;
      if (notify && stream.current)
        for (const id of members.current)
          if (id !== playerId) void send(id, { type: "bye" }).catch(() => {});
      for (const peer of peers.current.values()) {
        peer.connection.close();
        if (peer.audio) {
          peer.audio.pause();
          peer.audio.srcObject = null;
          peer.audio.remove();
        }
      }
      peers.current.clear();
      announced.current.clear();
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      echo.current?.disconnect();
      echo.current = null;
      setConnected([]);
      setAudioBlocked(false);
      setMuted(false);
      mutedRef.current = false;
      setDeafened(false);
      deafenedRef.current = false;
      setStatus("off");
    },
    [playerId, send, roomCode, token],
  );

  useEffect(() => () => cleanup(true), [cleanup, roomId]);
  useEffect(() => {
    members.current = (room?.players ?? []).map((p) => p.id);
    for (const id of announced.current) {
      if (!members.current.includes(id)) announced.current.delete(id);
    }
    if (status === "on") {
      for (const id of members.current) {
        if (id !== playerId && !announced.current.has(id)) {
          announced.current.add(id);
          void send(id, { type: "hello" }).catch(() =>
            setError("Không gửi được tín hiệu voice. Hãy thử kết nối lại."),
          );
        }
      }
    }
    for (const [id, peer] of peers.current) {
      if (!members.current.includes(id)) {
        peer.connection.close();
        peer.audio?.remove();
        peers.current.delete(id);
        setConnected((current) => current.filter((value) => value !== id));
      }
    }
  }, [room?.players, status, playerId, send]);

  const join = async () => {
    if (!roomCode || !roomId || !playerId || !token || status !== "off") return;
    const currentGeneration = ++generation.current;
    setError("");
    setStatus("connecting");
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error(
          "Trình duyệt không hỗ trợ microphone hoặc trang không dùng HTTPS.",
        );
      const config = await getVoiceConfig(roomCode, token);
      if (generation.current !== currentGeneration) return;
      const media = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      if (generation.current !== currentGeneration) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      const client = createEcho(token);
      if (!client) throw new Error("Không thể kết nối voice chat.");
      echo.current = client;
      const announce = () => {
        if (generation.current !== currentGeneration) return;
        if (connectTimeout.current) clearTimeout(connectTimeout.current);
        connectTimeout.current = null;
        setError("");
        setStatus("on");
        if (!presenceTimer.current) {
          let analyser: AnalyserNode | null = null;
          try {
            const context = new AudioContext();
            voiceContext.current = context;
            analyser = context.createAnalyser();
            analyser.fftSize = 512;
            context.createMediaStreamSource(media).connect(analyser);
          } catch {
            /* Voice remains available without a speaking indicator. */
          }
          let lastState: VoiceState = "off";
          let lastSent = 0;
          const sample = () => {
            let speaking = false;
            if (analyser && !mutedRef.current) {
              const values = new Uint8Array(analyser.fftSize);
              analyser.getByteTimeDomainData(values);
              speaking =
                Math.sqrt(
                  values.reduce(
                    (sum, value) => sum + ((value - 128) / 128) ** 2,
                    0,
                  ) / values.length,
                ) > 0.04;
            }
            const state: VoiceState = mutedRef.current
              ? "muted"
              : speaking
                ? "speaking"
                : "listening";
            const now = Date.now();
            if (
              (state !== lastState && now - lastSent >= 1500) ||
              now - lastSent >= 5000
            ) {
              lastState = state;
              lastSent = now;
              useVoicePresence.getState().update(playerId, state);
              void sendVoicePresence(roomCode, token, state).catch(() => {});
            }
          };
          sample();
          presenceTimer.current = setInterval(sample, 500);
        }
        for (const id of members.current)
          if (id !== playerId) {
            announced.current.add(id);
            void send(id, { type: "hello" }).catch(() =>
              setError("Không gửi được tín hiệu voice. Hãy thử kết nối lại."),
            );
          }
        if (!retryTimer.current) {
          retryTimer.current = setInterval(() => {
            if (generation.current !== currentGeneration) return;
            for (const id of members.current) {
              if (
                id !== playerId &&
                peers.current.get(id)?.connection.connectionState !==
                  "connected"
              ) {
                void send(id, { type: "hello" }).catch(() => {});
              }
            }
          }, 8000);
        }
      };
      const closePeer = (id: string) => {
        const peer = peers.current.get(id);
        if (!peer) return;
        peer.connection.close();
        if (peer.audio) {
          peer.audio.pause();
          peer.audio.srcObject = null;
          peer.audio.remove();
        }
        peers.current.delete(id);
        setConnected((current) => current.filter((value) => value !== id));
      };
      const getPeer = (id: string): Peer => {
        const existing = peers.current.get(id);
        if (existing) return existing;
        const connection = new RTCPeerConnection({
          iceServers: config.iceServers,
          iceTransportPolicy: "relay",
        });
        const peer: Peer = {
          connection,
          pending: [],
          sentCandidates: [],
          offering: false,
        };
        peers.current.set(id, peer);
        media.getTracks().forEach((track) => connection.addTrack(track, media));
        connection.onicecandidate = (event) => {
          if (
            event.candidate &&
            /\btyp\s+relay\b/i.test(event.candidate.candidate)
          ) {
            const signal: Omit<VoiceSignal, "sender" | "roomId"> = {
              type: "candidate",
              candidate: event.candidate.candidate.replace(
                /\s+raddr\s+\S+\s+rport\s+\d+/i,
                " raddr 0.0.0.0 rport 0",
              ),
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
            };
            peer.sentCandidates.push(signal);
            void send(id, signal).catch(() =>
              setError("Không gửi được tín hiệu voice."),
            );
          }
        };
        connection.ontrack = (event) => {
          if (!peer.audio) {
            peer.audio = document.createElement("audio");
            peer.audio.autoplay = true;
            peer.audio.setAttribute("playsinline", "");
            document.body.appendChild(peer.audio);
          }
          peer.audio.srcObject =
            event.streams[0] ?? new MediaStream([event.track]);
          peer.audio.muted = deafenedRef.current;
          void peer.audio.play().catch(() => setAudioBlocked(true));
        };
        connection.onconnectionstatechange = () => {
          if (connection.connectionState === "connected")
            setConnected((current) =>
              current.includes(id) ? current : [...current, id],
            );
          if (["failed", "closed"].includes(connection.connectionState)) {
            closePeer(id);
            if (connection.connectionState === "failed")
              setError("Kết nối voice bị gián đoạn. Hãy kết nối lại.");
          }
        };
        return peer;
      };
      const strippedSdp = (sdp: string) =>
        sdp
          .split(/\r?\n/)
          .filter(
            (line) =>
              !/^a=(candidate|end-of-candidates|remote-candidates):?/i.test(
                line,
              ),
          )
          .join("\r\n");
      const resendCandidates = (id: string, peer: Peer) => {
        for (const candidate of peer.sentCandidates)
          void send(id, candidate).catch(() => {});
      };
      const onSignal = async (message: VoiceSignal) => {
        if (
          generation.current !== currentGeneration ||
          message.roomId !== roomId ||
          !members.current.includes(message.sender) ||
          message.sender === playerId
        )
          return;
        const id = message.sender;
        if (message.type === "bye") {
          closePeer(id);
          return;
        }
        const peer = getPeer(id);
        try {
          if (message.type === "hello") await send(id, { type: "ready" });
          if (
            (message.type === "hello" || message.type === "ready") &&
            peer.connection.connectionState !== "connected"
          ) {
            resendCandidates(id, peer);
          }
          if (
            (message.type === "hello" || message.type === "ready") &&
            BigInt(playerId) < BigInt(id) &&
            peer.connection.signalingState === "stable" &&
            !peer.offering &&
            !peer.connection.localDescription
          ) {
            peer.offering = true;
            try {
              const offer = await peer.connection.createOffer();
              await peer.connection.setLocalDescription(offer);
              await send(id, {
                type: "offer",
                sdp: strippedSdp(offer.sdp ?? ""),
              });
            } finally {
              peer.offering = false;
            }
          } else if (
            message.type === "ready" &&
            BigInt(playerId) < BigInt(id) &&
            peer.connection.signalingState === "have-local-offer" &&
            peer.connection.localDescription?.sdp
          ) {
            await send(id, {
              type: "offer",
              sdp: strippedSdp(peer.connection.localDescription.sdp),
            });
          } else if (message.type === "offer" && message.sdp) {
            if (
              peer.connection.remoteDescription?.type === "offer" &&
              strippedSdp(
                peer.connection.remoteDescription.sdp ?? "",
              ).trimEnd() === message.sdp.trimEnd() &&
              peer.connection.localDescription?.type === "answer"
            ) {
              await send(id, {
                type: "answer",
                sdp: strippedSdp(peer.connection.localDescription.sdp ?? ""),
              });
              resendCandidates(id, peer);
              return;
            }
            await peer.connection.setRemoteDescription({
              type: "offer",
              sdp: `${message.sdp.trimEnd()}\r\n`,
            });
            for (const candidate of peer.pending.splice(0))
              await peer.connection.addIceCandidate(candidate);
            const answer = await peer.connection.createAnswer();
            await peer.connection.setLocalDescription(answer);
            await send(id, {
              type: "answer",
              sdp: strippedSdp(answer.sdp ?? ""),
            });
          } else if (message.type === "answer" && message.sdp) {
            if (
              peer.connection.signalingState === "stable" &&
              peer.connection.remoteDescription
            )
              return;
            await peer.connection.setRemoteDescription({
              type: "answer",
              sdp: `${message.sdp.trimEnd()}\r\n`,
            });
            for (const candidate of peer.pending.splice(0))
              await peer.connection.addIceCandidate(candidate);
          } else if (
            message.type === "candidate" &&
            message.candidate &&
            /\btyp\s+relay\b/i.test(message.candidate)
          ) {
            const candidate = {
              candidate: message.candidate,
              sdpMid: message.sdpMid,
              sdpMLineIndex: message.sdpMLineIndex,
            };
            if (peer.connection.remoteDescription)
              await peer.connection.addIceCandidate(candidate);
            else peer.pending.push(candidate);
          }
        } catch {
          setError(
            "Không thể kết nối voice với một người chơi. Hãy thử kết nối lại.",
          );
        }
      };
      connectTimeout.current = setTimeout(() => {
        if (generation.current !== currentGeneration) return;
        cleanup(false);
        setError(
          "Không kết nối được tín hiệu voice. Hãy kiểm tra mạng và thử lại.",
        );
      }, 15000);
      client
        .private(`rooms.${roomId}.players.${playerId}`)
        .listen(
          ".voice.signal",
          (message: VoiceSignal) => void onSignal(message),
        )
        .subscribed(announce);
      client.connector.onConnectionChange((state) => {
        if (
          generation.current === currentGeneration &&
          state === "disconnected"
        )
          setError("Mất kết nối tín hiệu voice, đang thử kết nối lại.");
      });
    } catch (cause) {
      if (generation.current !== currentGeneration) return;
      cleanup(false);
      setError(
        cause instanceof ApiError && cause.code === "VOICE_NOT_CONFIGURED"
          ? "Voice chat chưa được cấu hình trên server."
          : cause instanceof DOMException && cause.name === "NotAllowedError"
            ? "Bạn chưa cấp quyền microphone."
            : cause instanceof Error
              ? cause.message
              : "Không thể kết nối voice chat.",
      );
    }
  };

  if (!roomCode || !token || !roomId || !playerId) return null;
  return (
    <section className="voice-panel" aria-label="Trò chuyện bằng giọng nói">
      <div className="voice-controls">
        {status === "off" ? (
          <button
            type="button"
            className={`comms-button ${playingSound ? "soundboard-speaking" : ""}`}
            aria-label="Vào voice"
            title="Vào voice"
            onClick={() => void join()}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="9" y="3" width="6" height="12" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6" />
            </svg>
          </button>
        ) : (
          <>
            <button
              type="button"
              className={`comms-button ${muted ? "comms-muted" : "voice-on"} ${playingSound ? "soundboard-speaking" : ""}`}
              aria-label={muted ? "Bật mic" : "Tắt mic"}
              title={muted ? "Bật mic" : "Tắt mic"}
              disabled={status !== "on"}
              aria-pressed={muted}
              onClick={() => {
                const next = !muted;
                mutedRef.current = next;
                stream.current?.getAudioTracks().forEach((track) => {
                  track.enabled = !next;
                });
                setMuted(next);
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="9" y="3" width="6" height="12" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6" />
                {muted && <path d="M3 3l18 18" />}
              </svg>
            </button>
          </>
        )}
        <button
          type="button"
          className={`comms-button ${deafened ? "comms-muted" : ""}`}
          aria-label={deafened ? "Bật tai nghe" : "Tắt tai nghe"}
          title={deafened ? "Bật tai nghe" : "Tắt tai nghe"}
          aria-pressed={deafened}
          onClick={() => {
            const next = !deafened;
            deafenedRef.current = next;
            setDeafened(next);
            for (const peer of peers.current.values())
              if (peer.audio) peer.audio.muted = next;
          }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H4zm13 0h3v5h-3z" />
            {deafened && <path d="M3 3l18 18" />}
          </svg>
        </button>
      </div>
      {status !== "off" && (
        <div className="voice-detail">
          <span role="status">
            {status === "connecting"
              ? "Đang kết nối voice..."
              : `Voice · ${connected.length + 1} người`}
          </span>
          <button type="button" onClick={() => cleanup(true)}>
            Rời voice
          </button>
        </div>
      )}
      {audioBlocked && (
        <button
          type="button"
          onClick={() => {
            for (const peer of peers.current.values())
              if (peer.audio)
                void peer.audio
                  .play()
                  .then(() => setAudioBlocked(false))
                  .catch(() => {});
          }}
        >
          Bật âm thanh voice
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
