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
  CINE_MS,
  CineDirector,
  type CineKind,
} from "../../../../../lib/games/catan/3d/cinematic";
import {
  DEFAULT_SETTINGS,
  type QualityPref,
  type View3DSettings,
} from "../../../../../lib/games/catan/3d/settings";
import { playerColor } from "../../../../../lib/games/catan/text";
import Catan3DView from "../Catan3DView";
import fixture from "../../../../../tests/unit/fixtures/catanView.json";

const NAMES = ["Bình", "An", "Chi", "Dũng", "Hà", "Khoa"];
const KINDS: [CineKind, string][] = [
  ["ROAD", "Đường"],
  ["SETTLEMENT", "Nhà"],
  ["CITY", "Thành phố"],
];

type Built = { kind: CineKind; at: string; player: string };

function startView(): CatanView {
  const v = structuredClone(fixture as unknown as CatanView);
  return { ...v, phase: "MAIN", finished: false, log: v.log.slice(-40) };
}

/** Chỗ xây được cho từng loại, gần tâm đảo trước (script chụp ảnh chọn theo thứ tự này). */
function candidates(view: CatanView, kind: CineKind): string[] {
  const vx = new Map(view.board.vertices.map((v) => [v.id, v]));
  const cx =
    view.board.vertices.reduce((s, v) => s + v.x, 0) /
    Math.max(1, view.board.vertices.length);
  const cy =
    view.board.vertices.reduce((s, v) => s + v.y, 0) /
    Math.max(1, view.board.vertices.length);
  const dist = (x: number, y: number) => Math.hypot(x - cx, y - cy);
  if (kind === "ROAD")
    return view.board.edges
      .filter((e) => !view.roads[e.id])
      .map((e) => {
        const a = vx.get(e.a);
        const b = vx.get(e.b);
        return {
          id: e.id,
          d: a && b ? dist((a.x + b.x) / 2, (a.y + b.y) / 2) : 1e9,
        };
      })
      .sort((p, q) => p.d - q.d)
      .map((p) => p.id);
  const ids =
    kind === "SETTLEMENT"
      ? view.board.vertices
          .filter((v) => !view.buildings[v.id])
          .map((v) => v.id)
      : Object.entries(view.buildings)
          .filter(([, b]) => b.type === "SETTLEMENT")
          .map(([id]) => id);
  return ids
    .map((id) => {
      const v = vx.get(id);
      return { id, d: v ? dist(v.x, v.y) : 1e9 };
    })
    .sort((p, q) => p.d - q.d)
    .map((p) => p.id);
}

/**
 * Phòng thử phim xây dựng (chỉ khi dev): chọn màu người chơi, loại công trình, bấm chỗ trên bàn để
 * xây; thanh tua 0–5000 ms giữ phim ở một mốc. Script chụp ảnh dùng `window.__ctCine`.
 */
export default function BuildCinematicShowroom() {
  const [cine] = useState(() => new CineDirector());
  const [view, setView] = useState<CatanView>(startView);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const [player, setPlayer] = useState(view.you);
  const [kind, setKind] = useState<CineKind>("SETTLEMENT");
  const [hold, setHold] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const seq = useRef(100000);
  const last = useRef<Built | null>(null);
  const [settings] = useState<View3DSettings>(() => {
    const q =
      typeof window === "undefined"
        ? null
        : new URLSearchParams(window.location.search).get("q");
    return {
      ...DEFAULT_SETTINGS,
      mode: "3d",
      quality: (q as QualityPref) ?? "high",
      cinematic:
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("cine") === "off"
          ? "off"
          : "all",
    };
  });

  const colorOf = useCallback(
    (id: string) =>
      playerColor(view.players.find((p) => p.id === id)?.seat ?? 0),
    [view.players],
  );
  const nameOf = useCallback(
    (id: string) => NAMES[Number(id.slice(1)) - 1] ?? id,
    [],
  );

  const build = useCallback((b: Built) => {
    seq.current += 1;
    const n = seq.current;
    last.current = b;
    setView((v) => {
      const next: CatanView = {
        ...v,
        buildings: { ...v.buildings },
        roads: { ...v.roads },
        log: [
          ...v.log,
          { seq: n, type: "BUILD", player: b.player, piece: b.kind, at: b.at },
        ].slice(-80),
      };
      if (b.kind === "ROAD") next.roads[b.at] = b.player;
      else next.buildings[b.at] = { owner: b.player, type: b.kind };
      return next;
    });
  }, []);

  const unbuild = useCallback((b: Built) => {
    setView((v) => {
      const next: CatanView = {
        ...v,
        buildings: { ...v.buildings },
        roads: { ...v.roads },
      };
      if (b.kind === "ROAD") delete next.roads[b.at];
      else if (b.kind === "SETTLEMENT") delete next.buildings[b.at];
      else next.buildings[b.at] = { owner: b.player, type: "SETTLEMENT" };
      return next;
    });
  }, []);

  const replay = useCallback(() => {
    const b = last.current;
    if (!b) return;
    cine.skip();
    unbuild(b);
    setTimeout(() => build(b), 80);
  }, [build, unbuild, cine]);

  const targets = useMemo<MapTargets>(() => {
    const ids = candidates(view, kind);
    if (kind === "ROAD") return { edges: ids };
    if (kind === "SETTLEMENT") return { vertices: ids };
    return { cities: ids };
  }, [view, kind]);

  // Đồng hồ + thanh tua chạy theo phim (khi không giữ).
  useEffect(() => {
    let id = 0;
    const loop = () => {
      const f = cine.current;
      const t = f ? Math.round(f.t) : null;
      if (clock.current)
        clock.current.textContent = t === null ? "—" : `${t} ms`;
      if (slider.current && t !== null && cine.scrub === null)
        slider.current.value = String(t);
      id = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(id);
  }, [cine]);

  // Hook cho script chụp ảnh.
  useEffect(() => {
    const w = window as unknown as { __ctCine?: unknown };
    w.__ctCine = {
      candidates: (k: CineKind) => candidates(viewRef.current, k),
      build: (k: CineKind, at?: string, who?: string) => {
        const id = at ?? candidates(viewRef.current, k)[0];
        if (id) build({ kind: k, at: id, player: who ?? viewRef.current.you });
        return id ?? null;
      },
      t: () => cine.current?.t ?? null,
      pending: () => cine.pending,
      freeze: (ms: number) => cine.setScrub(ms, performance.now()),
      play: () => cine.setScrub(null, performance.now()),
      skip: () => cine.skip(),
      // Giả lập người chơi đang thao tác: phim của người khác chạy tại chỗ (mũi tên chỉ tới).
      busy: (on: boolean) => cine.configure({ busy: on, followOthers: true }),
    };
    return () => {
      delete w.__ctCine;
    };
  }, [build, cine]);

  const shown = useMemo(() => ({ ...view, you: player }), [view, player]);
  const add = (at: string) => build({ kind, at, player });

  return (
    <div className="fixed inset-0 bg-[#07121b]">
      <div ref={frame} className="absolute inset-0">
        <Catan3DView
          view={shown}
          targets={targets}
          onVertex={add}
          onEdge={add}
          onCity={add}
          roll={null}
          produce={null}
          nameOf={nameOf}
          colorOf={colorOf}
          steal={null}
          settings={settings}
          camera={null}
          frame={frame}
          onReady={() => undefined}
          onFail={(r) => console.error(r)}
          cineDirector={cine}
        />
      </div>
      <div
        className="fixed top-3 left-3 z-50 flex w-[300px] flex-col gap-2 rounded-xl border border-[#355971] bg-[#0b1822f0] p-3 text-xs text-[#dbe6ee]"
        data-testid="cine-showroom"
      >
        <b className="text-sm">Phim xây dựng · phòng thử</b>
        <div className="flex flex-wrap gap-1">
          {view.players.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPlayer(p.id)}
              className={`h-7 rounded-md border px-2 font-bold ${player === p.id ? "border-amber-300" : "border-transparent"}`}
              style={{ background: colorOf(p.id), color: "#0b1822" }}
            >
              {nameOf(p.id)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1">
          {KINDS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`h-7 rounded-md border font-bold ${kind === k ? "border-amber-300 bg-[#3a2f12] text-amber-100" : "border-[#2c4a5f] bg-[#102231]"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <small className="text-[#8aa0b0]">
          Bấm chỗ trống trên bàn để xây (thành phố: bấm vào nhà có sẵn).
        </small>
        <label className="flex items-center gap-2">
          <span className="w-16">Thời gian</span>
          <input
            ref={slider}
            type="range"
            min={0}
            max={CINE_MS}
            step={10}
            defaultValue={0}
            className="flex-1"
            onChange={(e) => {
              const t = Number(e.target.value);
              if (!hold) setHold(true);
              cine.setScrub(t, performance.now());
            }}
          />
        </label>
        <div className="flex items-center gap-2">
          <span ref={clock} className="w-16 tabular-nums">
            —
          </span>
          <button
            type="button"
            className="h-7 rounded-md border border-[#2c4a5f] bg-[#102231] px-2 font-bold"
            onClick={() => {
              setHold(false);
              cine.setScrub(null, performance.now());
            }}
            disabled={!hold}
          >
            Chạy tiếp
          </button>
          <button
            type="button"
            className="h-7 rounded-md border border-[#2c4a5f] bg-[#102231] px-2 font-bold"
            onClick={replay}
          >
            Phát lại
          </button>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            className="h-7 flex-1 rounded-md border border-[#2c4a5f] bg-[#102231] font-bold"
            onClick={() => {
              const ids = candidates(viewRef.current, "ROAD");
              ids
                .slice(3, 5)
                .forEach((id) => build({ kind: "ROAD", at: id, player }));
            }}
          >
            2 đường liền
          </button>
          <button
            type="button"
            className="h-7 flex-1 rounded-md border border-[#2c4a5f] bg-[#102231] font-bold"
            onClick={() => {
              const ids = candidates(viewRef.current, "ROAD");
              ids
                .slice(6, 11)
                .forEach((id) => build({ kind: "ROAD", at: id, player }));
            }}
          >
            5 đường (quá hàng)
          </button>
        </div>
      </div>
    </div>
  );
}
