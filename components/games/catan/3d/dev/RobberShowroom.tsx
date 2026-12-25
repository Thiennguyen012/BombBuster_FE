"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CatanView } from "../../../../../lib/games/catan/types";
import type { MapTargets } from "../../HexMap";
import {
  ROB_MS,
  RobberDirector,
  type RobberPref,
} from "../../../../../lib/games/catan/3d/robberCinematic";
import {
  DEFAULT_SETTINGS,
  type QualityPref,
  type View3DSettings,
} from "../../../../../lib/games/catan/3d/settings";
import { verticesOfHex } from "../../../../../lib/games/catan/3d/toWorld";
import { playerColor } from "../../../../../lib/games/catan/text";
import Catan3DView from "../Catan3DView";
import fixture from "../../../../../tests/unit/fixtures/catanView.json";

const NAMES = ["Hùng", "An", "Chi", "Dũng", "Hà", "Khoa"];

/** Bàn 7 ô: ô gần tâm nhất và 6 ô quanh nó (lọc từ bàn mẫu), giữ công trình trên các góc còn lại. */
function sevenHexView(full: boolean): CatanView {
  const v = structuredClone(fixture as unknown as CatanView);
  const base: CatanView = {
    ...v,
    phase: "MAIN",
    finished: false,
    log: v.log.slice(-20),
    serverNow: Date.now(),
  };
  if (full) return base;
  const hexes = v.board.hexes;
  const cx = hexes.reduce((s, h) => s + h.x, 0) / hexes.length;
  const cy = hexes.reduce((s, h) => s + h.y, 0) / hexes.length;
  const center = [...hexes].sort(
    (a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy),
  )[0];
  const kept = hexes.filter(
    (h) => Math.hypot(h.x - center.x, h.y - center.y) < 1.9,
  );
  const vertices = v.board.vertices.filter((p) =>
    kept.some((h) => Math.hypot(p.x - h.x, p.y - h.y) < 1.05),
  );
  const vid = new Set(vertices.map((p) => p.id));
  const edges = v.board.edges.filter((e) => vid.has(e.a) && vid.has(e.b));
  const eid = new Set(edges.map((e) => e.id));
  const desert = kept.find((h) => h.terrain === "DESERT");
  return {
    ...base,
    board: {
      ...v.board,
      hexes: kept,
      vertices,
      edges,
      ports: [],
      robberHex: desert?.id ?? center.id,
    },
    buildings: Object.fromEntries(
      Object.entries(v.buildings).filter(([id]) => vid.has(id)),
    ),
    roads: Object.fromEntries(
      Object.entries(v.roads).filter(([id]) => eid.has(id)),
    ),
  };
}

type Move = { from: string; to: string; by: string };

/**
 * Phòng thử phim dời Kẻ cướp (chỉ khi dev): bàn 7 ô, nút "Dời Cướp" rồi bấm một ô khác; thanh tua
 * 0–4700 ms giữ phim ở một mốc. Script chụp ảnh dùng `window.__ctRob`.
 * Tham số: ?q=low|medium|high, ?film=all|affected|off, ?board=full.
 */
export default function RobberShowroom() {
  const [robber] = useState(() => new RobberDirector());
  const params = useMemo(
    () =>
      typeof window === "undefined"
        ? new URLSearchParams()
        : new URLSearchParams(window.location.search),
    [],
  );
  const [view, setView] = useState<CatanView>(() =>
    sevenHexView(params.get("board") === "full"),
  );
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const [mover, setMover] = useState(view.you);
  const [picking, setPicking] = useState(false);
  const [hold, setHold] = useState(false);
  const [stolen, setStolen] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const seq = useRef(100000);
  const last = useRef<Move | null>(null);
  const [settings] = useState<View3DSettings>(() => ({
    ...DEFAULT_SETTINGS,
    mode: "3d",
    quality: (params.get("q") as QualityPref) ?? "high",
    robberFilm: (params.get("film") as RobberPref) ?? "all",
  }));

  const colorOf = useCallback(
    (id: string) =>
      playerColor(view.players.find((p) => p.id === id)?.seat ?? 0),
    [view.players],
  );
  const nameOf = useCallback(
    (id: string) => NAMES[Number(id.slice(1)) - 1] ?? id,
    [],
  );

  /** Dời Kẻ cướp: ghi mục nhật ký ROBBER như server (kèm ô cũ, mốc server; `late` = vào trễ). */
  const move = useCallback((to: string, by: string, late = 0) => {
    const v = viewRef.current;
    const from = v.board.robberHex;
    if (to === from) return false;
    seq.current += 1;
    const now = Date.now();
    last.current = { from, to, by };
    const hex = v.board.hexes.find((h) => h.id === to);
    const owners = new Set<string>();
    if (hex)
      for (const p of verticesOfHex(v.board.vertices, hex)) {
        const o = v.buildings[p.id]?.owner;
        if (o && o !== by) owners.add(o);
      }
    const victims = [...owners];
    const next: CatanView = {
      ...v,
      serverNow: now,
      phase: victims.length > 1 ? "STEAL" : "MAIN",
      turn: { ...v.turn, playerId: by },
      legal:
        victims.length > 1
          ? {
              ...(v.legal ?? { discard: 0, tradeWith: [] }),
              stealFrom: victims,
            }
          : v.legal,
      stealCandidates: victims.length > 1 ? victims : [],
      board: { ...v.board, robberHex: to },
      log: [
        ...v.log,
        {
          seq: seq.current,
          type: "ROBBER",
          player: by,
          hex: to,
          from,
          atMs: now - late,
        },
      ].slice(-80),
    };
    viewRef.current = next;
    setView(next);
    setStolen(null);
    return true;
  }, []);

  /** Đặt lại Kẻ cướp về chỗ cũ (không có mục nhật ký: không chiếu) rồi dời lại. */
  const replay = useCallback(() => {
    const m = last.current;
    if (!m) return;
    robber.skip();
    setView((v) => {
      const next = {
        ...v,
        phase: "MAIN" as const,
        board: { ...v.board, robberHex: m.from },
      };
      viewRef.current = next;
      return next;
    });
    setTimeout(() => move(m.to, m.by), 120);
  }, [move, robber]);

  /** Các ô dời tới được, gần tâm trước (script chọn theo thứ tự này). */
  const candidates = useCallback(() => {
    const v = viewRef.current;
    const hs = v.board.hexes;
    const cx = hs.reduce((s, h) => s + h.x, 0) / hs.length;
    const cy = hs.reduce((s, h) => s + h.y, 0) / hs.length;
    return hs
      .filter((h) => h.id !== v.board.robberHex)
      .sort(
        (a, b) =>
          Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy),
      )
      .map((h) => h.id);
  }, []);

  const targets = useMemo<MapTargets>(
    () =>
      picking
        ? {
            hexes: view.board.hexes
              .filter((h) => h.id !== view.board.robberHex)
              .map((h) => h.id),
          }
        : {},
    [picking, view.board],
  );

  // Đồng hồ + thanh tua chạy theo phim (khi không giữ).
  useEffect(() => {
    let id = 0;
    const loop = () => {
      const f = robber.current;
      const t = f ? Math.round(f.t) : null;
      if (clock.current)
        clock.current.textContent = t === null ? "—" : `${t} ms`;
      if (slider.current && t !== null && robber.scrub === null)
        slider.current.value = String(Math.min(ROB_MS, t));
      id = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(id);
  }, [robber]);

  // Hook cho script chụp ảnh.
  useEffect(() => {
    const w = window as unknown as { __ctRob?: unknown };
    w.__ctRob = {
      hexes: () => candidates(),
      robberHex: () => viewRef.current.board.robberHex,
      move: (to?: string, opts?: { late?: number; by?: string }) => {
        const id = to ?? candidates()[0];
        return id && move(id, opts?.by ?? viewRef.current.you, opts?.late)
          ? id
          : null;
      },
      t: () => robber.current?.t ?? null,
      filming: () => robber.filming,
      job: () => (robber.job ? { ...robber.job } : null),
      freeze: (ms: number) => robber.setScrub(ms, performance.now()),
      play: () => robber.setScrub(null, performance.now()),
      skip: () => robber.skip(),
    };
    return () => {
      delete w.__ctRob;
    };
  }, [candidates, move, robber]);

  const shown = useMemo(() => ({ ...view, you: mover }), [view, mover]);
  const stealOpen = view.phase === "STEAL" && view.turn.playerId === mover;
  const btn =
    "h-7 rounded-md border border-[#2c4a5f] bg-[#102231] px-2 font-bold";

  return (
    <div className="fixed inset-0 bg-[#07121b]">
      <div ref={frame} className="absolute inset-0">
        <Catan3DView
          view={shown}
          targets={targets}
          onHex={(id) => {
            setPicking(false);
            move(id, mover);
          }}
          roll={null}
          produce={null}
          nameOf={nameOf}
          colorOf={colorOf}
          steal={
            stealOpen
              ? {
                  onSteal: (id) => {
                    setStolen(id);
                    setView((v) => ({ ...v, phase: "MAIN" }));
                  },
                  nameOf,
                }
              : null
          }
          settings={settings}
          camera={null}
          frame={frame}
          onReady={() => undefined}
          onFail={(r) => console.error(r)}
          robberDirector={robber}
        />
      </div>
      <div
        className="fixed top-3 left-3 z-50 flex w-[300px] flex-col gap-2 rounded-xl border border-[#4a3a66] bg-[#120d1cf0] p-3 text-xs text-[#e3dcef]"
        data-testid="robber-showroom"
      >
        <b className="text-sm">Phim dời Cướp · phòng thử</b>
        <div className="flex flex-wrap gap-1">
          {view.players.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setMover(p.id)}
              className={`h-7 rounded-md border px-2 font-bold ${mover === p.id ? "border-amber-300" : "border-transparent"}`}
              style={{ background: colorOf(p.id), color: "#0b1822" }}
            >
              {nameOf(p.id)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`h-9 rounded-lg border font-bold ${picking ? "border-[#a879e0] bg-[#5b2a86] text-white" : "border-[#2e384b] bg-[#151b27]"}`}
          onClick={() => setPicking((p) => !p)}
          data-testid="robber-pick"
        >
          {picking ? "Chọn một ô khác…" : "Dời Cướp"}
        </button>
        <label className="flex items-center gap-2">
          <span className="w-16">Thời gian</span>
          <input
            ref={slider}
            type="range"
            min={0}
            max={ROB_MS}
            step={10}
            defaultValue={0}
            className="flex-1"
            onChange={(e) => {
              if (!hold) setHold(true);
              robber.setScrub(Number(e.target.value), performance.now());
            }}
          />
        </label>
        <div className="flex items-center gap-2">
          <span ref={clock} className="w-16 tabular-nums">
            —
          </span>
          <button
            type="button"
            className={btn}
            disabled={!hold}
            onClick={() => {
              setHold(false);
              robber.setScrub(null, performance.now());
            }}
          >
            Chạy tiếp
          </button>
          <button type="button" className={btn} onClick={replay}>
            Phát lại
          </button>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            className={`${btn} flex-1`}
            onClick={() => {
              const id = candidates()[1];
              if (id) move(id, mover, 1500);
            }}
          >
            Vào trễ 1,5 s
          </button>
          <button
            type="button"
            className={`${btn} flex-1`}
            onClick={() => {
              const id = candidates()[2];
              if (id) move(id, mover, 5000);
            }}
          >
            Vào trễ 5 s
          </button>
        </div>
        <small className="text-[#a99cc0]">
          {stolen
            ? `Đã chọn lấy bài của ${nameOf(stolen)}.`
            : "Ô có công trình của 2 người trở lên: chọn nạn nhân sau khi phim xong."}
        </small>
      </div>
    </div>
  );
}
