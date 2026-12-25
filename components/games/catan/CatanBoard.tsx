"use client";

import React, {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useGameStore } from "../../../store/gameStore";
import type { DisconnectedPlayer } from "../../../types/game";
import type {
  Cards,
  CatanPlayer,
  CatanPort,
  CatanView,
  DevCard,
  Resource,
} from "../../../lib/games/catan/types";
import {
  COST,
  DEV_NAME,
  DEV_TEXT,
  PHASE_LABEL,
  PIECE_LIMIT_TEXT,
  PIECE_NAME,
  PORT_NAME,
  RESOURCES,
  RESOURCE_NAME,
  cardTotal,
  catanError,
  describeCards,
  describeLog,
  describeNotice,
  playerColor,
} from "../../../lib/games/catan/text";
import {
  SPECIAL_CARD_IMAGE,
  resourceCardImage,
} from "../../../lib/games/catan/assets";
import {
  desertHex,
  pickRandomRobberHex,
} from "../../../lib/games/catan/robber";
import {
  AlertBanner,
  ConfirmLeaveDialog,
  DisconnectPauseOverlay,
  GameModal,
} from "../../ui/GameDialogs";
import GameShell from "../../ui/GameShell";
import StealPicker from "./StealPicker";
import HexMap, {
  type BuildKind,
  type HexMapProps,
  type MapTargets,
  type PendingBuild,
} from "./HexMap";
import ViewTools from "./ViewTools";
import {
  type Quality,
  useView3DSettings,
  useWebGL2,
} from "../../../lib/games/catan/3d/settings";
import type { CameraCommand } from "./3d/interaction/CameraRig";
import { AwardsGroup, DevPlayedPanel, HandPanel, PlayerCard } from "./Panels";
import CatanRules from "./CatanRules";
import PlayerFace from "../../PlayerFace";
import { TradeBanner, TradePicker, TradeSessionModal } from "./Trade";
import { BankShop } from "./BankShop";
import { DiceRollOverlay, PRODUCE_MS } from "./DiceRoll";
import { CardPicker, Die, ResourceChoice } from "./Cards";
import "./catan.css";

/** Bàn 3D tải lười (three.js chỉ tải khi người chơi bật 3D); trong lúc tải vẫn hiện bàn 2D. */
const load3d = () => import("./3d/Catan3DView");
const Catan3DView = lazy(load3d);
/** Bàn 3D đã ẩn (về 2D) quá lâu thì giải phóng bộ nhớ đồ hoạ. */
const KEEP_3D_MS = 3 * 60_000;

/** Lỗi bất kỳ trong bàn 3D (vd. không tạo được WebGL): báo lên để chuyển về 2D. */
class Scene3DBoundary extends Component<
  { onError: (message: string) => void; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError(
      "Không mở được bàn 3D trên máy này, đã chuyển về bàn 2D.",
    );
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Perform = (
  action: { type: string } & Record<string, unknown>,
) => Promise<void>;

const NO_DISCONNECTED: DisconnectedPlayer[] = [];
/** Tung chọn người đi trước: giữ dải điểm sau khi xúc xắc cuối dừng, rồi mới báo người đi trước. */
const FIRST_PAUSE_MS = 2000;
const FIRST_NOTICE_MS = 3000;

/** Giây còn lại hiển thị và trạng thái quá hạn theo từng mốc: chỉ khi chúng đổi mới cần render lại. */
function clockShape(t: number, deadlines: readonly number[]) {
  return deadlines
    .map((d) => `${Math.ceil((d - t) / 1000)}${t >= d + OVERDUE_MS ? "!" : ""}`)
    .join("|");
}
const OVERDUE_MS = 150;

/**
 * Giờ server ước lượng (bù lệch đồng hồ), giữ ngoài React. Đo mỗi 250 ms nhưng chỉ báo khi số giây
 * hiển thị (hoặc trạng thái quá hạn) đổi. Chỉ các ô đếm ngược đăng ký nghe (`useClockNow`): cả bàn
 * (HUD + cảnh 3D) không phải render lại mỗi giây, vốn làm khựng một khung mỗi giây trên điện thoại.
 */
class ServerClock {
  private server: number;
  private local = Date.now();
  private deadlines: number[] = [];
  private shape = "";
  private listeners = new Set<() => void>();
  now: number;

  constructor(serverNow: number) {
    this.server = serverNow;
    this.now = serverNow;
  }

  sync(serverNow: number) {
    this.server = serverNow;
    this.local = Date.now();
    this.tick();
  }

  watch(deadlines: number[]) {
    this.deadlines = deadlines;
    this.tick();
  }

  tick() {
    const t = this.server + (Date.now() - this.local);
    const shape = clockShape(t, this.deadlines);
    if (shape === this.shape) return;
    this.shape = shape;
    this.now = t;
    this.listeners.forEach((l) => l());
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getNow = () => this.now;
}

/** Giờ server hiện tại (cập nhật khi số giây hiển thị đổi): chỉ dùng trong ô đếm ngược nhỏ. */
function useClockNow(clock: ServerClock) {
  return useSyncExternalStore(clock.subscribe, clock.getNow, clock.getNow);
}

/** Đồng hồ server của bàn + hỏi lại state khi quá hạn để server xử lý timeout. */
function useServerClock(view: CatanView, fetchGameState: () => Promise<void>) {
  const [clock] = useState(() => new ServerClock(view.serverNow));
  const deadlines = [view.phaseDeadline, view.trade?.expiresAt ?? null].filter(
    (d): d is number => d !== null,
  );
  const deadlineKey = deadlines.join("|");
  const next = deadlines.length ? Math.min(...deadlines) : null;
  useEffect(() => {
    clock.watch(deadlineKey ? deadlineKey.split("|").map(Number) : []);
  }, [clock, deadlineKey]);
  useEffect(() => {
    clock.sync(view.serverNow);
  }, [clock, view.serverNow]);
  useEffect(() => {
    const timer = setInterval(() => clock.tick(), 250);
    return () => clearInterval(timer);
  }, [clock]);
  // Chỉ render lại bàn khi trạng thái quá hạn đổi (không phải mỗi giây).
  const overdue = useSyncExternalStore(
    clock.subscribe,
    () => next !== null && clock.now >= next + OVERDUE_MS,
    () => false,
  );
  useEffect(() => {
    if (!overdue || view.finished) return;
    void fetchGameState();
    const timer = setInterval(() => void fetchGameState(), 1000);
    return () => clearInterval(timer);
  }, [overdue, view.finished, fetchGameState]);
  return clock;
}

/** Số giây còn lại của lượt (ô nhỏ trong khung lượt). */
function TurnTimer({
  clock,
  deadline,
}: {
  clock: ServerClock;
  deadline: number;
}) {
  const remaining = Math.max(0, deadline - useClockNow(clock));
  return (
    <span
      className={`ct-timer ${remaining < 10_000 ? "is-low" : ""}`}
      data-testid="ct-timer"
    >
      {Math.ceil(remaining / 1000)}s
    </span>
  );
}

/** Thanh mời giao dịch kèm thời gian còn lại (tự đếm, không kéo cả bàn render lại). */
function LiveTradeBanner({
  clock,
  ...props
}: Omit<React.ComponentProps<typeof TradeBanner>, "remainingMs"> & {
  clock: ServerClock;
}) {
  const now = useClockNow(clock);
  const expires = props.view.trade?.expiresAt;
  return (
    <TradeBanner
      {...props}
      remainingMs={expires ? Math.max(0, expires - now) : 0}
    />
  );
}

/** Cảng 2:1 của mình: chỉ đưa đúng loại của cảng; cảng 3:1 hoặc chưa sở hữu: tự chọn. */
function portDockGive(p: { port: CatanPort; owned: boolean }): Resource | null {
  return p.owned && p.port.type !== "GENERIC_3_1"
    ? (p.port.type.replace("_2_1", "") as Resource)
    : null;
}

export default function CatanBoard() {
  const view = useGameStore((s) => s.genericState) as CatanView | null;
  const room = useGameStore((s) => s.room);
  const error = useGameStore((s) => s.error);
  const clearError = useGameStore((s) => s.clearError);
  const perform = useGameStore((s) => s.performGameAction);
  const fetchGameState = useGameStore((s) => s.fetchGameState);
  const returnToRoom = useGameStore((s) => s.returnToRoom);
  const leaveRoom = useGameStore((s) => s.leaveRoom);
  const fetchRoom = useGameStore((s) => s.fetchRoom);
  // Người đã rời phòng không còn trong room.players; giữ lại tên để log/bảng xếp hạng vẫn đọc được.
  const [knownNames, setKnownNames] = useState<Record<string, string>>({});
  const roomPlayers = room?.players ?? [];
  if (roomPlayers.some((p) => knownNames[p.id] !== p.nickname)) {
    setKnownNames({
      ...knownNames,
      ...Object.fromEntries(roomPlayers.map((p) => [p.id, p.nickname])),
    });
  }
  if (!view || view.gameType !== "catan") {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-slate-300">
        Đang tải bàn chơi...
      </div>
    );
  }
  return (
    <Table
      view={view}
      roomCode={room?.code ?? ""}
      nicknames={knownNames}
      disconnected={room?.disconnectedPlayers ?? NO_DISCONNECTED}
      error={error}
      clearError={clearError}
      perform={perform}
      fetchGameState={fetchGameState}
      fetchRoom={fetchRoom}
      returnToRoom={returnToRoom}
      leaveRoom={leaveRoom}
    />
  );
}

type TableProps = {
  view: CatanView;
  roomCode: string;
  nicknames: Record<string, string>;
  disconnected: DisconnectedPlayer[];
  error: string | null;
  clearError: () => void;
  perform: Perform;
  fetchGameState: () => Promise<void>;
  fetchRoom: () => Promise<void>;
  returnToRoom: (message?: string) => void;
  leaveRoom: () => Promise<void>;
};

function Table({
  view,
  roomCode,
  nicknames,
  disconnected,
  error,
  clearError,
  perform,
  fetchGameState,
  fetchRoom,
  returnToRoom,
  leaveRoom,
}: TableProps) {
  const clock = useServerClock(view, fetchGameState);
  const [pending, setPending] = useState<PendingBuild | null>(null);
  const [trading, setTrading] = useState(false);
  const closeTrading = useCallback(() => setTrading(false), []);
  // Hộp ngân hàng: mở từ khung Ngân hàng (không cảng) hoặc từ một cảng của mình.
  const [shop, setShop] = useState<{
    give: Resource | null;
    port?: string;
    /** Cảng 2:1 một loại: chỉ đưa được loại đó. */
    only?: boolean;
  } | null>(null);
  const closeShop = useCallback(() => setShop(null), []);
  // Bàn 3D: nhấn thuyền cảng → camera bay tới cảng, hộp đổi trượt vào từ bên phải.
  const [portFocus, setPortFocus] = useState<{
    port: CatanPort;
    owned: boolean;
  } | null>(null);
  const closePort = useCallback(() => setPortFocus(null), []);
  // Nội dung hộp giữ lại thêm một lúc sau khi đóng để kịp trượt ra.
  const [portDock, setPortDock] = useState(portFocus);
  if (portFocus && portDock !== portFocus) setPortDock(portFocus);
  useEffect(() => {
    if (portFocus || !portDock) return;
    const timer = setTimeout(() => setPortDock(null), 450);
    return () => clearTimeout(timer);
  }, [portFocus, portDock]);
  const [portToast, setPortToast] = useState<{
    key: number;
    text: string;
  } | null>(null);
  useEffect(() => {
    if (!portToast) return;
    const timer = setTimeout(() => setPortToast(null), 2600);
    return () => clearTimeout(timer);
  }, [portToast]);
  const onPortTraded = useCallback((text: string) => {
    // perform không ném lỗi: lỗi nằm trong store, chỉ báo + đóng khi đổi thành công.
    if (useGameStore.getState().error) return;
    setPortToast({ key: Date.now(), text });
    setPortFocus(null);
  }, []);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [devPick, setDevPick] = useState<"INVENTION" | "MONOPOLY" | null>(null);
  const [showCosts, setShowCosts] = useState(false);
  // Phim xây dựng (bàn 3D): mở hộp / menu hay bấm Kết thúc lượt thì bỏ qua ngay, không chặn HUD.
  const [cineSkip, setCineSkip] = useState(0);
  const menuOpen = trading || !!shop || !!devPick || !!portFocus || showCosts;
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [resultsClosed, setResultsClosed] = useState(false);

  const nameOf = (id: string | null | undefined) =>
    id ? (nicknames[id] ?? "Người chơi") : "Ai đó";
  const playerById = useMemo(
    () => Object.fromEntries(view.players.map((p) => [p.id, p])),
    [view.players],
  );
  const colorOf = (id: string) => playerColor(playerById[id]?.seat ?? 0);
  const me = playerById[view.you] as CatanPlayer | undefined;
  const legal = view.legal;
  const myTurn = view.turn.playerId === view.you && !view.finished;
  const paused = disconnected.length > 0 && !view.finished;
  // Lượt đôi (mod 5–6): PAIRED_ACTION là pha phụ của P2, hành động như MAIN nhưng không giao dịch với người.
  const pairedPhase = view.phase === "PAIRED_ACTION";
  const actionPhase = view.phase === "MAIN" || pairedPhase;
  const pairedTurns = !!view.options.pairedTurns;
  const pairP1 = pairedTurns ? (view.turn.p1 ?? null) : null;
  const pairP2 = pairedTurns ? (view.turn.p2 ?? null) : null;
  const inPairedSegment = view.turn.segment === "P2" && !view.finished;

  // "Lượt của bạn" khoảng 2 giây mỗi khi tới lượt mình (như Mèo nổ / Bomb Busters).
  // Khoá lượt: lượt thường theo mục log TURN; lượt đặt quân khởi đầu theo setup.index
  // (tăng sau khi đặt xong đường). Nhớ trong sessionStorage để tải lại trang không báo lại.
  const [turnBanner, setTurnBanner] = useState(false);
  const inSetup =
    view.phase === "SETUP_SETTLEMENT" || view.phase === "SETUP_ROAD";
  const lastTurnSeq =
    [...view.log]
      .reverse()
      .find((e) => e.type === "TURN" || e.type === "PAIRED_TURN")?.seq ?? 0;
  // Công trình xây trong lượt (pha) hiện tại: mục BUILD sau mục TURN / PAIRED_TURN gần nhất.
  const fresh = useMemo(() => {
    const vertices = new Set<string>();
    const edges = new Set<string>();
    if (view.finished) return { vertices, edges };
    for (const e of view.log) {
      if (e.type !== "BUILD" || e.seq <= lastTurnSeq) continue;
      const at = String(e.at ?? "");
      if (e.piece === "ROAD") edges.add(at);
      else vertices.add(at);
    }
    return { vertices, edges };
  }, [view.log, view.finished, lastTurnSeq]);
  // Đặt quân theo thứ tự xuôi rồi ngược: người cuối đặt 2 lượt liền (index total/2 - 1 và total/2)
  // nên dùng chung một khoá, chỉ báo "Lượt của bạn" một lần.
  const setupRun =
    view.setup.index === view.setup.total / 2
      ? view.setup.index - 1
      : view.setup.index;
  const turnKey = `${roomCode}:${inSetup ? `s${setupRun}` : lastTurnSeq}`;
  // Lượt đặt quân đầu tiên (người đi trước) không báo: đã có thông báo "Bạn là người đi trước".
  const firstSetupTurn = inSetup && view.setup.index === 0;
  useEffect(() => {
    if (!myTurn || paused || view.phase === "ROLL_ORDER" || firstSetupTurn) {
      const reset = setTimeout(() => setTurnBanner(false), 0);
      return () => clearTimeout(reset);
    }
    const storageKey = "ct-turn-announced";
    let announced: string | null = null;
    try {
      announced = sessionStorage.getItem(storageKey);
    } catch {
      // sessionStorage có thể bị chặn: chỉ không nhớ được qua lần tải lại.
    }
    if (announced === turnKey) return;
    const show = setTimeout(() => {
      try {
        sessionStorage.setItem(storageKey, turnKey);
      } catch {
        // bỏ qua
      }
      setTurnBanner(true);
    }, 0);
    return () => clearTimeout(show);
  }, [myTurn, paused, turnKey, view.phase, firstSetupTurn]);
  // Tắt thông báo sau 1,9s. Effect riêng: đổi pha trong lúc đang hiện (vd. đặt làng xong sang
  // đặt đường) không được huỷ bộ đếm này, nếu không thông báo sẽ đứng mãi.
  useEffect(() => {
    if (!turnBanner) return;
    const hide = setTimeout(() => setTurnBanner(false), 1900);
    return () => clearTimeout(hide);
  }, [turnBanner]);

  // Vị trí chờ xác nhận chỉ có nghĩa trong phase/lượt hiện tại; đổi thì bỏ.
  const modeKey = `${view.phase}|${view.turn.playerId}`;
  const [modeFor, setModeFor] = useState(modeKey);
  if (modeFor !== modeKey) {
    setModeFor(modeKey);
    setPending(null);
    setDevPick(null);
  }

  const act = (action: { type: string } & Record<string, unknown>) =>
    void perform(action);

  // Chế độ xem 2D ⇄ 3D (lưu localStorage). Máy không có WebGL2 hoặc bàn 3D lỗi: tự về 2D, báo 1 dòng.
  const [view3d, setView3d] = useView3DSettings();
  const webgl = useWebGL2(view3d.mode === "3d");
  const [fail3d, setFail3d] = useState<string | null>(null);
  const want3d = view3d.mode === "3d" && webgl && !fail3d;
  // ready3d: cảnh 3D đã dựng và vẽ xong. Dựng xong một lần thì giữ lại khi về 2D (ẩn, dừng vẽ) để
  // lần sau bật 3D hiện ngay, trừ khi bàn 3D lỗi hoặc đã ẩn quá KEEP_3D_MS.
  const [ready3d, setReady3d] = useState(false);
  if (fail3d && ready3d) setReady3d(false);
  const mount3d = want3d || ready3d;
  const use3d = want3d && ready3d;
  useEffect(() => {
    if (!ready3d || want3d) return;
    const t = setTimeout(() => setReady3d(false), KEEP_3D_MS);
    return () => clearTimeout(t);
  }, [ready3d, want3d]);
  // Màn chuyển 2D ⇄ 3D: trong lúc dựng cảnh 3D (cảnh còn ẩn) phủ bàn bằng màn chờ; dựng xong, hoặc
  // đổi qua lại giữa hai bàn đã có, màn che mờ dần ra thay vì đổi bụp (không lộ nền trời 3D sau
  // giao diện 2D).
  const loading3d = want3d && !ready3d;
  const [veilOut, setVeilOut] = useState<"loaded" | "swap" | null>(null);
  const [shownMode, setShownMode] = useState({ use3d, loading3d });
  if (shownMode.use3d !== use3d || shownMode.loading3d !== loading3d) {
    if (shownMode.loading3d && !loading3d) setVeilOut("loaded");
    else if (shownMode.use3d !== use3d) setVeilOut("swap");
    setShownMode({ use3d, loading3d });
  }
  useEffect(() => {
    if (!veilOut) return;
    const t = setTimeout(() => setVeilOut(null), 450);
    return () => clearTimeout(t);
  }, [veilOut]);
  if (portFocus && (!use3d || view.finished)) setPortFocus(null);
  const note3d =
    view3d.mode === "3d" && !webgl
      ? "Máy không hỗ trợ WebGL2, đang dùng bàn 2D."
      : fail3d;
  const [cameraCmd, setCameraCmd] = useState<CameraCommand | null>(null);
  const [level3d, setLevel3d] = useState<Quality | null>(null);
  const mapWrap = useRef<HTMLDivElement>(null);
  const updateView3d = (patch: Parameters<typeof setView3d>[0]) => {
    if (patch.mode) setFail3d(null);
    setView3d(patch);
  };

  // Mục tiêu trên bản đồ theo phase. Trong MAIN: mọi chỗ hợp lệ mà mình đủ tài nguyên để xây.
  const canBuild = actionPhase && myTurn && !paused;
  const targets: MapTargets = {};
  if (legal?.setupVertices) targets.vertices = legal.setupVertices;
  if (legal?.setupEdges) targets.edges = legal.setupEdges;
  if (legal?.robberHexes) targets.hexes = legal.robberHexes;
  if (view.phase === "ROAD_BUILDING" && legal?.roadEdges)
    targets.edges = legal.roadEdges;
  if (canBuild && legal?.build) {
    // Xây được: sáng, nhấn để xây. Thiếu nguyên liệu hoặc đã hết quân: mờ, nhấn thì báo lý do.
    targets.locked = {};
    if (legal.build.ROAD) targets.edges = legal.roadEdges;
    else targets.locked.edges = legal.roadEdges;
    if (legal.build.SETTLEMENT) targets.vertices = legal.settlementVertices;
    else targets.locked.vertices = legal.settlementVertices;
    if (legal.build.CITY) targets.cities = legal.cityVertices;
    else targets.locked.cities = legal.cityVertices;
  }
  // Mục tiêu đang chờ đã không còn hợp lệ (vd. vừa tiêu tài nguyên) thì bỏ.
  const pendingLive =
    pending &&
    (pending.kind === "ROAD"
      ? targets.edges?.includes(pending.id)
      : pending.kind === "CITY"
        ? targets.cities?.includes(pending.id)
        : targets.vertices?.includes(pending.id))
      ? pending
      : null;

  useEffect(() => {
    if (!showCosts) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowCosts(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showCosts]);

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPending(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending]);

  // Thông báo "không đủ nguyên liệu" ngay tại con trỏ.
  const [tip, setTip] = useState<{
    key: number;
    x: number;
    y: number;
    text: string;
  } | null>(null);
  useEffect(() => {
    if (!tip) return;
    const timer = setTimeout(() => setTip(null), 2200);
    return () => clearTimeout(timer);
  }, [tip]);
  const onLocked = (kind: BuildKind, x: number, y: number) => {
    setPending(null);
    // Hết quân loại này: báo đã xây tối đa thay vì báo thiếu nguyên liệu.
    if ((me?.piecesLeft[kind] ?? 1) <= 0) {
      setTip({ key: Date.now(), x, y, text: PIECE_LIMIT_TEXT[kind] });
      return;
    }
    const have = view.me?.hand;
    const missing = Object.fromEntries(
      Object.entries(COST[kind])
        .map(([r, n]) => [r, (n ?? 0) - (have?.[r as Resource] ?? 0)])
        .filter(([, n]) => (n as number) > 0),
    ) as Cards;
    setTip({
      key: Date.now(),
      x,
      y,
      text: `Không đủ nguyên liệu để ${kind === "CITY" ? "nâng lên thành phố" : `xây ${PIECE_NAME[kind].toLowerCase()}`} · thiếu ${describeCards(missing)}`,
    });
  };

  // Nhấn cảng: cảng của mình thì mở ngân hàng theo tỉ lệ cảng; không thì báo tại con trỏ.
  const onPort = (port: CatanPort, owned: boolean, x: number, y: number) => {
    const label = PORT_NAME(port.type);
    const say = (text: string) => setTip({ key: Date.now(), x, y, text });
    if (!owned) {
      say(
        `${label}: cần làng hoặc thành phố ở một trong hai góc của cảng mới đổi được.`,
      );
      return;
    }
    if (!canAct || paused) {
      say(
        `${label} (của bạn): chỉ đổi được trong lượt của bạn, sau khi tung xúc xắc.`,
      );
      return;
    }
    setPending(null);
    setShop({
      give:
        port.type === "GENERIC_3_1"
          ? null
          : (port.type.replace("_2_1", "") as Resource),
      port: label,
      only: port.type !== "GENERIC_3_1",
    });
  };

  // Bàn 3D: mọi cảng đều mở hộp đổi (cảng chưa sở hữu thì báo và đổi theo tỉ lệ đang có).
  const onPort3d = (port: CatanPort, owned: boolean) => {
    setPending(null);
    setTrading(false);
    setPortFocus((cur) =>
      cur?.port.edge === port.edge ? cur : { port, owned },
    );
  };

  const onVertex = (id: string) => setPending({ kind: "SETTLEMENT", id });
  const onEdge = (id: string) => setPending({ kind: "ROAD", id });
  const onCity = (id: string) => setPending({ kind: "CITY", id });
  const confirmBuild = () => {
    const p = pendingLive;
    setPending(null);
    if (!p) return;
    if (p.kind === "CITY") act({ type: "BUILD_CITY", vertex: p.id });
    else if (p.kind === "SETTLEMENT")
      act(
        view.phase === "SETUP_SETTLEMENT"
          ? { type: "PLACE_SETUP_SETTLEMENT", vertex: p.id }
          : { type: "BUILD_SETTLEMENT", vertex: p.id },
      );
    else
      act(
        view.phase === "SETUP_ROAD"
          ? { type: "PLACE_SETUP_ROAD", edge: p.id }
          : { type: "BUILD_ROAD", edge: p.id },
      );
  };
  const onHex = (hex: string) => act({ type: "MOVE_ROBBER", hex });

  // Đặt Kẻ cướp ngẫu nhiên (luật chọn ô ở lib/games/catan/robber.ts). Lỗi bất kỳ: về ô sa mạc.
  const [robberBusy, setRobberBusy] = useState(false);
  const canRandomRobber =
    myTurn && !paused && (legal?.robberHexes?.length ?? 0) > 0;
  const onRandomRobber = async () => {
    if (robberBusy) return;
    const legalHexes = legal?.robberHexes ?? [];
    const desert = desertHex(view);
    const fallback =
      desert && desert !== view.board.robberHex
        ? desert
        : (legalHexes[0] ?? null);
    let hex: string | null = null;
    try {
      hex = pickRandomRobberHex(view);
    } catch {
      hex = null;
    }
    if (!hex || hex === view.board.robberHex) hex = fallback;
    if (!hex) return;
    setRobberBusy(true);
    try {
      await perform({ type: "MOVE_ROBBER", hex });
      // Bị từ chối (vẫn đang chờ mình dời Kẻ cướp mà nó chưa tới ô đã chọn): đặt lại về sa mạc.
      const after = useGameStore.getState().genericState as CatanView | null;
      if (
        fallback &&
        fallback !== hex &&
        after?.phase === "MOVE_ROBBER" &&
        after.turn.playerId === view.you &&
        after.board.robberHex !== hex
      ) {
        await perform({ type: "MOVE_ROBBER", hex: fallback });
      }
    } catch {
      if (fallback && fallback !== hex)
        await perform({ type: "MOVE_ROBBER", hex: fallback }).catch(() => {});
    } finally {
      setRobberBusy(false);
    }
  };

  // Lần tung mới (cả tung chọn người đi trước và tung trong lượt): chiếu hiệu ứng xúc xắc 3D giữa màn hình.
  // Lần tung đã có sẵn khi mở bàn (tải lại trang) thì coi như đã xem.
  // Chỉ dùng `lastOrderRoll` trong giai đoạn chuẩn bị (ROLL_ORDER / SETUP_*) để không lặp lại khi sang lượt mới.
  const inSetupOrOrder =
    view.phase === "ROLL_ORDER" ||
    view.phase === "SETUP_SETTLEMENT" ||
    view.phase === "SETUP_ROAD";
  const orderRollEvent = inSetupOrOrder ? (view.lastOrderRoll ?? null) : null;
  const isOrderRoll = !view.turn.dice && !!orderRollEvent;
  const activeDice = view.turn.dice ?? orderRollEvent?.dice ?? null;
  const activeRoller = view.turn.dice
    ? view.turn.playerId
    : (orderRollEvent?.player ?? view.turn.playerId);
  const diceKey = view.turn.dice
    ? `${view.turn.number}:${view.turn.dice}`
    : orderRollEvent
      ? `o:${orderRollEvent.seq}:${orderRollEvent.dice}`
      : "";
  const [rollSeen, setRollSeen] = useState(diceKey);
  const rolling = !!diceKey && diceKey !== rollSeen && !!activeDice;
  const [lit, setLit] = useState<number | null>(null);
  const diceTotalNow = (view.turn.dice ?? [0, 0]).reduce((a, b) => a + b, 0);
  // Sản lượng của lần tung này: dòng PRODUCE ngay sau dòng ROLL cuối trong log công khai.
  const produceGains = useMemo(() => {
    let rollAt = -1;
    view.log.forEach((e, i) => {
      if (e.type === "ROLL") rollAt = i;
    });
    const entry = view.log.slice(rollAt + 1).find((e) => e.type === "PRODUCE");
    return (entry?.gains ?? {}) as Record<string, Cards>;
  }, [view.log]);
  // Xúc xắc tắt xong mới tới bước chia tài nguyên (PRODUCE_MS): ô trùng số sáng, "+n" bay lên.
  const [produce, setProduce] = useState<Record<string, Cards> | null>(null);
  const finishRoll = useCallback(() => {
    setRollSeen(diceKey);
    if (!isOrderRoll) {
      setLit(diceTotalNow);
      setProduce(produceGains);
    }
  }, [diceKey, isOrderRoll, diceTotalNow, produceGains]);

  // Thông báo ngắn khi mới vào pha tung xúc xắc chọn người đi trước (hoặc vòng hoà).
  const orderRound =
    view.phase === "ROLL_ORDER" ? (view.orderRoll?.round ?? 1) : 0;
  const [orderNotice, setOrderNotice] = useState(orderRound > 0);
  const [seenOrderRound, setSeenOrderRound] = useState(orderRound);
  if (orderRound !== seenOrderRound) {
    setSeenOrderRound(orderRound);
    setOrderNotice(orderRound > 0);
  }
  useEffect(() => {
    // Đợi xúc xắc dừng hẳn rồi mới đếm giờ (thông báo chỉ hiện khi không còn tung).
    if (!orderNotice || rolling) return;
    const timer = setTimeout(() => setOrderNotice(false), 2600);
    return () => clearTimeout(timer);
  }, [orderNotice, orderRound, rolling]);

  // Có kết quả chung cuộc (mục log START): xúc xắc cuối dừng → giữ dải điểm thêm ~2s cho mọi
  // người xem điểm ("pause") → báo ai đi trước ("notice", 3s). Mục START đã có sẵn lúc mở bàn
  // (tải lại trang) thì không báo lại.
  const startEntry = [...view.log].reverse().find((e) => e.type === "START");
  const startSeq = startEntry?.seq ?? 0;
  const firstPlayer = String(startEntry?.winner ?? view.order[0] ?? "");
  const [startSeen, setStartSeen] = useState(startSeq);
  const [firstStage, setFirstStage] = useState<"idle" | "pause" | "notice">(
    "idle",
  );
  if (startSeq !== startSeen && !rolling) {
    setStartSeen(startSeq);
    setFirstStage(startSeq > 0 ? "pause" : "idle");
  }
  const firstNotice = firstStage === "notice";
  // Đang hiện thông báo giữa màn hình (lượt của bạn / hoà / người đi trước): chưa cho tung xúc xắc.
  const announcing = turnBanner || orderNotice || firstNotice;
  useEffect(() => {
    if (firstStage === "idle") return;
    const timer = setTimeout(
      () => setFirstStage(firstStage === "pause" ? "notice" : "idle"),
      firstStage === "pause" ? FIRST_PAUSE_MS : FIRST_NOTICE_MS,
    );
    return () => clearTimeout(timer);
  }, [firstStage]);

  // Dải điểm tung chọn người đi trước. Trong lúc xúc xắc của một lần tung còn quay: giữ nguyên
  // vòng của lần tung đó (server có thể đã sang vòng hoà hoặc bước đặt quân) và chưa hiện điểm
  // của người đang tung; xúc xắc dừng mới hiện điểm.
  const orderStrip = useMemo(() => {
    if ((rolling || firstStage === "pause") && isOrderRoll && orderRollEvent) {
      const rollEntry = view.log.find(
        (e) => e.type === "ORDER_ROLL" && e.seq === orderRollEvent.seq,
      );
      const round = Number(rollEntry?.round ?? view.orderRoll?.round ?? 1);
      // Còn cùng vòng: điểm lấy từ vòng tung hiện tại; server đã sang vòng khác: dựng lại từ log.
      const sameRound = view.orderRoll?.round === round;
      const rolls: Record<string, [number, number]> = sameRound
        ? { ...view.orderRoll!.rolls }
        : {};
      if (!sameRound)
        for (const e of view.log) {
          if (
            e.type === "ORDER_ROLL" &&
            Number(e.round) === round &&
            e.seq <= orderRollEvent.seq
          )
            rolls[String(e.player)] = e.dice as [number, number];
        }
      const contenders = sameRound
        ? view.orderRoll!.contenders
        : Object.keys(rolls);
      return {
        round,
        contenders,
        rolls,
        rollingPlayer: rolling ? orderRollEvent.player : null,
      };
    }
    if (view.phase === "ROLL_ORDER" && view.orderRoll)
      return {
        round: view.orderRoll.round,
        contenders: view.orderRoll.contenders,
        rolls: view.orderRoll.rolls,
        rollingPlayer: null as string | null,
      };
    return null;
  }, [
    rolling,
    firstStage,
    isOrderRoll,
    orderRollEvent,
    view.log,
    view.orderRoll,
    view.phase,
  ]);

  useEffect(() => {
    if (lit === null && produce === null) return;
    const timer = setTimeout(() => {
      setLit(null);
      setProduce(null);
    }, PRODUCE_MS);
    return () => clearTimeout(timer);
  }, [lit, produce]);

  const current = nameOf(view.turn.playerId);
  const hint = (() => {
    if (view.finished) return "Ván đã kết thúc.";
    // Xúc xắc chưa lăn xong: không để lộ kết quả (vd. "Ra 7!", "Chọn ô để dời Kẻ cướp").
    if (rolling && !isOrderRoll)
      return myTurn ? "Đang tung xúc xắc…" : `${current} đang tung xúc xắc…`;
    if (view.phase === "DISCARD")
      return (legal?.discard ?? 0) > 0
        ? `Ra 7! Bạn phải bỏ ${legal?.discard} lá.`
        : "Ra 7! Đang chờ mọi người bỏ bớt bài.";
    if (!myTurn) return `${current}: ${PHASE_LABEL[view.phase]}.`;
    switch (view.phase) {
      case "ROLL_ORDER":
        return "Tung xúc xắc để quyết định người đi trước.";
      case "SETUP_SETTLEMENT":
        return "Chọn một góc sáng để đặt làng khởi đầu.";
      case "SETUP_ROAD":
        return "Đặt một đường nối vào làng vừa đặt.";
      case "PRE_ROLL":
        return "Tung xúc xắc để bắt đầu lượt (có thể chơi Hiệp sĩ trước).";
      case "MOVE_ROBBER":
        return "Chọn ô để dời Kẻ cướp tới.";
      case "STEAL":
        return "Chọn người để lấy 1 lá.";
      case "ROAD_BUILDING":
        return `Xây miễn phí: còn ${legal?.roadBuildingLeft ?? 0} đường.`;
      case "MAIN":
        return pendingLive
          ? `Xác nhận ${pendingLive.kind === "CITY" ? "nâng lên thành phố" : `xây ${PIECE_NAME[pendingLive.kind].toLowerCase()}`} (✓) hoặc huỷ (✕).`
          : "Nhấn chỗ sáng trên bản đồ để xây, hoặc giao dịch / kết thúc lượt.";
      case "PAIRED_ACTION":
        return pendingLive
          ? `Xác nhận ${pendingLive.kind === "CITY" ? "nâng lên thành phố" : `xây ${PIECE_NAME[pendingLive.kind].toLowerCase()}`} (✓) hoặc huỷ (✕).`
          : "Lượt phụ: chỉ đổi với ngân hàng/cảng, xây hoặc dùng lá phát triển.";
      default:
        return "";
    }
  })();

  // Cột trái: bạn đứng đầu, sau đó các đối thủ theo thứ tự đi.
  const seated = useMemo(() => {
    const at = Math.max(0, view.order.indexOf(view.you));
    return [...view.order.slice(at), ...view.order.slice(0, at)]
      .map((id) => playerById[id])
      .filter((p): p is CatanPlayer => !!p);
  }, [view.order, view.you, playerById]);
  const playDev = (card: DevCard) => {
    if (card === "KNIGHT") act({ type: "PLAY_KNIGHT" });
    else if (card === "ROAD_BUILDING") act({ type: "PLAY_ROAD_BUILDING" });
    else if (card === "INVENTION" || card === "MONOPOLY") setDevPick(card);
  };

  const build = legal?.build;
  const hand = view.me?.hand;
  const showResults = view.finished && !resultsClosed;
  const tradeWith = legal?.tradeWith ?? [];
  const canTradeWithPlayer =
    view.phase === "MAIN" &&
    myTurn &&
    !view.finished &&
    !paused &&
    tradeWith.length > 0;
  const openTradeSession =
    view.trade &&
    view.trade.status === "OPEN" &&
    (view.trade.from === view.you || view.trade.to === view.you)
      ? view.trade
      : null;
  const canAct = actionPhase && myTurn && !!build;
  // Khung xúc xắc ở cột phải chỉ hiện kết quả khi hiệu ứng tung giữa màn hình đã xong.
  const shownDice = rolling
    ? null
    : (view.turn.dice ??
      (view.phase === "ROLL_ORDER" ? (orderRollEvent?.dice ?? null) : null));
  const diceTotal = shownDice ? shownDice[0] + shownDice[1] : null;

  // Props chung của bàn 2D (HexMap) và bàn 3D: cùng mục tiêu, cùng handler, nên cùng action.
  const mapProps: HexMapProps = {
    view,
    targets: myTurn && !paused && !rolling ? targets : {},
    onVertex,
    onEdge,
    onCity,
    onHex,
    pending: myTurn && !paused ? pendingLive : null,
    onConfirm: confirmBuild,
    onCancel: () => setPending(null),
    onLocked,
    quietTargets: actionPhase,
    onPort: view.me ? onPort : undefined,
    litNumber: lit,
    fresh,
    onRandomRobber:
      canRandomRobber && !rolling ? () => void onRandomRobber() : undefined,
    randomRobberBusy: robberBusy,
  };
  const stealOpen =
    myTurn && view.phase === "STEAL" && !!legal?.stealFrom && !paused;

  // Nhật ký: cột phải trên màn lớn; trên điện thoại nằm trong ngăn kéo mở bằng nút (như Mèo nổ).
  const renderLog = (testId: string) => (
    <ol className="ct-log" data-testid={testId}>
      {[
        ...view.log.map((e) => ({ ...e, mine: false })),
        ...view.notices.map((e) => ({ ...e, mine: true })),
      ]
        .sort((a, b) => b.seq - a.seq || Number(b.mine) - Number(a.mine))
        .slice(0, 30)
        .map((entry) => {
          const data = entry as Record<string, unknown>;
          const actor = (data.player ?? data.thief ?? data.from) as
            string | undefined;
          return (
            <li
              key={`${entry.mine ? "n" : "l"}${entry.seq}-${entry.type}`}
              className={entry.mine ? "is-mine" : ""}
            >
              <span
                className="ct-log-dot"
                style={{
                  backgroundColor: actor ? colorOf(actor) : "#567",
                }}
                aria-hidden="true"
              />
              <span>
                {entry.mine
                  ? describeNotice(entry, nameOf)
                  : describeLog(entry, nameOf)}
              </span>
            </li>
          );
        })}
    </ol>
  );

  return (
    <GameShell
      testId="catan-board"
      title="Catan"
      subtitle={`Phòng #${roomCode} · ${view.players.length} người · ${view.options.vpToWin} điểm để thắng`}
      rules={<CatanRules />}
      onLeave={view.finished ? undefined : () => setConfirmLeave(true)}
      sidebarPhoneOnly
      sidebarLabel="Nhật ký ván"
      sidebar={
        <section
          className="ct-panel ct-log-drawer"
          aria-label="Nhật ký ván đấu (điện thoại)"
        >
          <header className="ct-panel-head">
            <h2>Nhật ký</h2>
          </header>
          {renderLog("ct-log-drawer")}
        </section>
      }
    >
      {error && (
        <div className="fixed left-16 right-4 top-3 z-[90] mx-auto max-w-xl">
          <AlertBanner
            message={catanError(error)}
            onClose={clearError}
            autoDismissMs={5000}
          />
        </div>
      )}

      {/* Thông báo giữa màn hình còn hiện: khoá mọi thao tác trên bàn (bản đồ, bài, nút hành động). */}
      <section
        className={`ct-table ${announcing ? "is-announcing" : ""} ${use3d ? "is-3d" : ""} ${portFocus ? "is-port-focus" : ""}`}
        data-testid="ct-table"
        inert={announcing}
        aria-busy={announcing || undefined}
      >
        {/* Cột trái: người chơi */}
        <ul
          className="ct-col-players"
          style={{ "--n": seated.length } as React.CSSProperties}
          aria-label="Người chơi"
        >
          {seated.map((p) => {
            const pendingGain = rolling ? cardTotal(produceGains[p.id]) : 0;
            const shownPlayer =
              pendingGain > 0
                ? { ...p, handCount: Math.max(0, p.handCount - pendingGain) }
                : p;
            return (
              <PlayerCard
                key={p.id}
                player={shownPlayer}
                name={nameOf(p.id)}
                color={colorOf(p.id)}
                isYou={p.id === view.you}
                isTurn={view.turn.playerId === p.id && !view.finished}
                discarding={view.pendingDiscards[p.id] ?? 0}
                longestRoute={view.awards.longestRoute === p.id}
                largestArmy={view.awards.largestArmy === p.id}
                pairBadge={
                  p.id === pairP1 ? "1" : p.id === pairP2 ? "2" : undefined
                }
                gain={produce?.[p.id]}
                onTrade={
                  tradeWith.includes(p.id) && !paused && !view.finished
                    ? () => act({ type: "TRADE_REQUEST", to: p.id })
                    : undefined
                }
              />
            );
          })}
        </ul>

        {/* Bàn 3D: canvas phủ cả bàn, các khung 2D nằm đè lên như HUD. */}
        {mount3d && (
          <div
            className={`ct-scene ${use3d ? "" : ready3d ? "is-hidden" : "is-loading"}`}
          >
            <Scene3DBoundary onError={setFail3d}>
              <Suspense fallback={null}>
                <Catan3DView
                  {...mapProps}
                  roll={
                    rolling && activeDice && use3d
                      ? {
                          key: diceKey,
                          dice: activeDice,
                          roller:
                            activeRoller === view.you
                              ? "Bạn"
                              : nameOf(activeRoller),
                          robberOnSeven: !isOrderRoll,
                          onDone: finishRoll,
                        }
                      : null
                  }
                  produce={produce}
                  nameOf={nameOf}
                  colorOf={colorOf}
                  steal={
                    stealOpen && use3d
                      ? {
                          onSteal: (id) =>
                            act({ type: "STEAL_FROM", targetPlayerId: id }),
                          nameOf,
                        }
                      : null
                  }
                  settings={view3d}
                  camera={cameraCmd}
                  frame={mapWrap}
                  paused={ready3d && !use3d}
                  onReady={() => setReady3d(true)}
                  onFail={setFail3d}
                  onQuality={setLevel3d}
                  onPort={view.me ? onPort3d : undefined}
                  portFocus={portFocus?.port.edge ?? null}
                  onPortClose={closePort}
                  uiBusy={menuOpen || !!pending}
                  menuOpen={menuOpen}
                  cineSkip={cineSkip}
                />
              </Suspense>
            </Scene3DBoundary>
          </div>
        )}

        {(loading3d || veilOut) && (
          <div
            className={`ct-switch-veil ${loading3d ? "is-in" : "is-out"}`}
            data-testid="ct-switch-veil"
          >
            {(loading3d || veilOut === "loaded") && (
              <div className="ct-switch-card" role="status">
                <span className="ct-switch-spin" aria-hidden="true" />
                <b>Đang dựng bàn 3D…</b>
                <span>Lần đầu có thể mất vài giây.</span>
                {loading3d && (
                  <button
                    type="button"
                    className="ct-switch-cancel"
                    onClick={() => updateView3d({ mode: "2d" })}
                  >
                    Dùng bàn 2D
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Giữa: bản đồ */}
        <div className="ct-map-wrap" ref={mapWrap}>
          {!use3d && <HexMap {...mapProps} />}
          <ViewTools
            settings={view3d}
            update={updateView3d}
            active3d={use3d}
            level={level3d}
            onPreload3d={() => void load3d()}
            onCamera={(kind) =>
              setCameraCmd((c) => ({ kind, n: (c?.n ?? 0) + 1 }))
            }
          />
          {note3d && (
            <div className="ct-view-note" role="status">
              {note3d}
            </div>
          )}
          {orderStrip ? (
            <div
              className="ct-setup-progress ct-order-strip"
              data-testid="ct-order-strip"
            >
              <span>
                {orderStrip.round > 1
                  ? `Tung lại (vòng ${orderStrip.round})`
                  : "Chọn người đi trước"}
              </span>
              {orderStrip.contenders.map((id) => {
                const r =
                  id === orderStrip.rollingPlayer
                    ? undefined
                    : orderStrip.rolls[id];
                const total = r ? r[0] + r[1] : null;
                const active = orderStrip.rollingPlayer ?? view.turn.playerId;
                return (
                  <span
                    key={id}
                    className={`ct-order-chip ${id === active ? "is-turn" : ""}`}
                    data-testid={`ct-order-chip-${id}`}
                  >
                    <i style={{ backgroundColor: colorOf(id) }} />
                    {id === view.you ? "Bạn" : nameOf(id)}:{" "}
                    <b>{total ?? "…"}</b>
                  </span>
                );
              })}
            </div>
          ) : view.phase === "SETUP_SETTLEMENT" ||
            view.phase === "SETUP_ROAD" ? (
            <div className="ct-setup-progress">
              Đặt quân khởi đầu{" "}
              {Math.min(view.setup.index + 1, view.setup.total)}/
              {view.setup.total}
            </div>
          ) : null}
          <LiveTradeBanner
            clock={clock}
            view={view}
            nameOf={nameOf}
            perform={perform}
            disabled={paused}
          />
        </div>

        {/* Cột phải: xúc xắc, ngân hàng, danh hiệu, nhật ký */}
        <div className="ct-col-info">
          <section
            className={`ct-panel ct-dice-panel ${myTurn ? "is-mine" : ""}`}
            aria-label="Xúc xắc và lượt"
          >
            <div className="ct-dice-row">
              <div
                className="ct-dice"
                aria-label={
                  diceTotal === null ? "Chưa tung" : `Xúc xắc: ${diceTotal}`
                }
                data-testid="ct-dice"
              >
                <Die value={shownDice?.[0] ?? 0} />
                <Die value={shownDice?.[1] ?? 0} />
              </div>
              {legal?.roll || legal?.rollOrder ? (
                <button
                  type="button"
                  className="ct-btn ct-btn-go ct-roll-inline"
                  onClick={() =>
                    act({ type: legal?.rollOrder ? "ROLL_ORDER" : "ROLL_DICE" })
                  }
                  disabled={paused || rolling || announcing}
                  data-testid="ct-roll"
                >
                  Tung xúc xắc
                </button>
              ) : (
                <div className="ct-dice-total">
                  <small>Tổng</small>
                  <b>{diceTotal ?? "–"}</b>
                </div>
              )}
            </div>
            {/* Lượt phụ (P2): dòng trạng thái thay bằng thông báo lượt phụ, không thêm dòng để khung không bị tràn. */}
            <div className="ct-status" role="status" data-testid="ct-status">
              {inPairedSegment && !pendingLive ? (
                <span
                  className="ct-paired-banner"
                  data-testid="ct-paired-banner"
                >
                  <span className="ct-pair-badge is-p2" aria-hidden="true">
                    2
                  </span>
                  {myTurn
                    ? "Lượt phụ của bạn: chỉ đổi với ngân hàng"
                    : `Lượt phụ của ${current}: chỉ đổi với ngân hàng`}
                </span>
              ) : (
                <>
                  {myTurn && (
                    <strong className="ct-status-you">
                      {pairedPhase ? "Lượt phụ của bạn · " : "Lượt của bạn · "}
                    </strong>
                  )}
                  <span>{hint}</span>
                </>
              )}
              {view.phaseDeadline !== null && !view.finished && (
                <TurnTimer clock={clock} deadline={view.phaseDeadline} />
              )}
            </div>
          </section>

          <DevPlayedPanel
            log={view.log}
            nameOf={nameOf}
            colorOf={colorOf}
            you={view.you}
          />

          <section
            className="ct-panel ct-log-panel"
            aria-label="Nhật ký ván đấu"
          >
            <header className="ct-panel-head">
              <h2>Nhật ký</h2>
            </header>
            {renderLog("ct-log")}
          </section>
          {/* Lối vào ngân hàng (shop): luôn mở được để xem; đổi/mua chỉ trong lượt mình. */}
          <button
            type="button"
            className="ct-bank-btn"
            onClick={() => setShop({ give: null })}
            data-testid="ct-trade-bank"
          >
            <span className="ct-bank-btn-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20">
                <path
                  d="M4 9.5 5.6 4h12.8L20 9.5M4 9.5h16M4 9.5c0 1.4 1.1 2.5 2.7 2.5S9.3 10.9 9.3 9.5c0 1.4 1.2 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1.1 2.5 2.6 2.5S20 10.9 20 9.5M5.5 12v8h13v-8M10 20v-4.5h4V20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="ct-bank-btn-label">Trao đổi ngân hàng</span>
            <span className="ct-bank-btn-arrow" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18">
                <path
                  d="M9 5l7 7-7 7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>
          {/* Cuối cột phải: 3 nút hành động trên 1 hàng */}
          <section className="ct-panel ct-actions" aria-label="Hành động">
            {trading && canTradeWithPlayer && (
              <>
                {/* Chạm ra ngoài để đóng popup chọn người giao dịch. */}
                <div
                  className="ct-trade-picker-backdrop"
                  aria-hidden="true"
                  onClick={() => setTrading(false)}
                />
                <TradePicker
                  view={view}
                  nameOf={nameOf}
                  perform={perform}
                  onClose={closeTrading}
                />
              </>
            )}
            <div className="ct-action-bar">
              <button
                type="button"
                className={`ct-btn ct-action-btn ${trading && canTradeWithPlayer ? "is-open" : ""}`}
                disabled={!canTradeWithPlayer}
                onClick={() => setTrading((open) => !open)}
                aria-expanded={trading && canTradeWithPlayer}
                aria-haspopup="dialog"
                title="Giao dịch với người chơi khác"
                data-testid="ct-trade"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4 8h14l-3.5-3.5" />
                  <path d="M20 16H6l3.5 3.5" />
                </svg>
                <span>Giao dịch</span>
              </button>
              <button
                type="button"
                className="ct-btn ct-action-btn"
                onClick={() => setShowCosts(true)}
                title="Bảng công thức xây dựng"
                data-testid="ct-building-costs-btn"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" />
                  <path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" />
                </svg>
                <span>Công thức</span>
              </button>
              {view.phase === "ROAD_BUILDING" && myTurn ? (
                <button
                  type="button"
                  className="ct-btn ct-btn-go ct-action-btn"
                  onClick={() => act({ type: "FINISH_ROAD_BUILDING" })}
                  title="Dừng xây đường miễn phí"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Dừng xây</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="ct-btn ct-btn-go ct-action-btn"
                  disabled={!canAct || paused}
                  onClick={() => {
                    setCineSkip((n) => n + 1);
                    act({
                      type: pairedPhase ? "END_PAIRED_TURN" : "END_TURN",
                    });
                  }}
                  title={pairedPhase ? "Kết thúc lượt phụ" : "Kết thúc lượt"}
                  data-testid="ct-end-turn"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 12h11" />
                    <path d="M11 7l5 5-5 5" />
                    <path d="M20 6v12" />
                  </svg>
                  <span>{pairedPhase ? "Hết lượt phụ" : "Hết lượt"}</span>
                </button>
              )}
            </div>
          </section>
        </div>

        {/* Dưới: bài trên tay */}
        {view.me ? (
          <HandPanel
            hand={hand}
            devCards={view.me.devCards}
            devBought={view.me.devBought}
            playable={(card) => !!legal?.playDev?.includes(card) && !paused}
            onPlay={playDev}
            rollKey={diceKey}
            revealKey={rollSeen}
          >
            <AwardsGroup view={view} nameOf={nameOf} />
          </HandPanel>
        ) : (
          <div className="ct-hand" />
        )}
      </section>

      {rolling && activeDice && !use3d && (
        <DiceRollOverlay
          key={diceKey}
          rollKey={diceKey}
          dice={activeDice}
          roller={activeRoller === view.you ? "Bạn" : nameOf(activeRoller)}
          robberOnSeven={!isOrderRoll}
          onDone={finishRoll}
        />
      )}

      {orderNotice && !rolling && (
        <div
          className="ct-turn-overlay"
          role="status"
          data-testid="ct-order-banner"
          onClick={() => setOrderNotice(false)}
        >
          <div className="ct-turn-banner ct-order-banner">
            <strong>
              {orderRound > 1
                ? "Hoà điểm cao nhất — tung lại!"
                : "Tung xúc xắc quyết định người đi trước"}
            </strong>
          </div>
        </div>
      )}

      {firstNotice && !rolling && firstPlayer && (
        <div
          className="ct-turn-overlay"
          role="status"
          data-testid="ct-first-banner"
          onClick={() => setFirstStage("idle")}
        >
          <div className="ct-turn-banner">
            <span
              className="ct-turn-avatar"
              style={{ "--pc": colorOf(firstPlayer) } as React.CSSProperties}
              aria-hidden="true"
            >
              <PlayerFace playerId={firstPlayer} name={nameOf(firstPlayer)} />
            </span>
            <strong>
              {firstPlayer === view.you
                ? "Bạn là người đi trước"
                : `${nameOf(firstPlayer)} là người đi trước`}
            </strong>
          </div>
        </div>
      )}

      {turnBanner && !orderNotice && !firstNotice && (
        <div
          className="ct-turn-overlay"
          role="status"
          data-testid="ct-turn-banner"
        >
          <div className="ct-turn-banner">
            <span
              className="ct-turn-avatar"
              style={{ "--pc": colorOf(view.you) } as React.CSSProperties}
              aria-hidden="true"
            >
              <PlayerFace playerId={view.you} name={nameOf(view.you)} />
            </span>
            <strong>{pairedPhase ? "Lượt phụ của bạn" : "Lượt của bạn"}</strong>
          </div>
        </div>
      )}

      {tip && (
        <div
          key={tip.key}
          className="ct-cursor-tip"
          style={{ left: tip.x, top: tip.y }}
          role="status"
          data-testid="ct-cursor-tip"
        >
          {tip.text}
        </div>
      )}

      {/* Bỏ bài khi ra 7 (chờ xúc xắc lăn xong mới hiện) */}
      {(legal?.discard ?? 0) > 0 &&
        view.phase === "DISCARD" &&
        !rolling &&
        hand && (
          <DiscardDialog
            key={view.turn.number}
            need={legal!.discard}
            hand={hand}
            onSubmit={(cards) => act({ type: "DISCARD", cards })}
          />
        )}

      {/* Chọn người để lấy bài: popup nhỏ ngay cạnh ô Kẻ cướp */}
      {stealOpen && !use3d && (
        <StealPicker
          view={view}
          nameOf={nameOf}
          onSteal={(id) => act({ type: "STEAL_FROM", targetPlayerId: id })}
        />
      )}

      {devPick && (
        <DevPickDialog
          card={devPick}
          onCancel={() => setDevPick(null)}
          onSubmit={(payload) => {
            act(payload);
            setDevPick(null);
          }}
        />
      )}

      {openTradeSession && !view.finished && (
        <TradeSessionModal
          view={view}
          trade={openTradeSession}
          nameOf={nameOf}
          perform={perform}
          disabled={paused}
        />
      )}

      {showCosts && (
        <div
          className="gu-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Bảng công thức xây dựng"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowCosts(false);
          }}
        >
          <div className="ct-costs-modal" data-testid="ct-building-costs-modal">
            <button
              type="button"
              className="ct-shop-close ct-costs-close"
              onClick={() => setShowCosts(false)}
              aria-label="Đóng bảng công thức"
            >
              ×
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh thẻ bảng công thức tĩnh */}
            <img
              src={SPECIAL_CARD_IMAGE.BUILDING_COSTS}
              alt="Bảng công thức xây dựng Catan"
              className="ct-costs-img"
            />
            <div className="ct-costs-info">
              <small>Chi phí &amp; quy tắc xây dựng</small>
              <h2>Bảng công thức</h2>
              <ul className="ct-costs-list">
                <li>
                  <div className="ct-costs-row-head">
                    <b>Đường (Road)</b>
                    <span>0 điểm</span>
                  </div>
                  <p className="ct-costs-req">1 Gạch · 1 Gỗ</p>
                  <p>
                    Nối tiếp đường hoặc công trình của bạn (tối đa 15). Đạt từ 5
                    đoạn liên tiếp dài nhất nhận danh hiệu Đường dài nhất (+2
                    điểm).
                  </p>
                </li>
                <li>
                  <div className="ct-costs-row-head">
                    <b>Làng (Settlement)</b>
                    <span>+1 điểm</span>
                  </div>
                  <p className="ct-costs-req">1 Gạch · 1 Gỗ · 1 Len · 1 Lúa</p>
                  <p>
                    Đặt ở góc nối với đường của bạn, cách công trình khác ít
                    nhất 2 cạnh; nhận 1 tài nguyên khi ô kề ra số (tối đa 5).
                  </p>
                </li>
                <li>
                  <div className="ct-costs-row-head">
                    <b>Thành phố (City)</b>
                    <span>+2 điểm</span>
                  </div>
                  <p className="ct-costs-req">2 Lúa · 3 Quặng</p>
                  <p>
                    Nâng cấp trực tiếp từ một làng đã có (trả quân làng về kho);
                    nhận 2 tài nguyên mỗi khi ô kề ra số (tối đa 4).
                  </p>
                </li>
                <li>
                  <div className="ct-costs-row-head">
                    <b>Lá phát triển (Dev Card)</b>
                    <span>? điểm</span>
                  </div>
                  <p className="ct-costs-req">1 Len · 1 Lúa · 1 Quặng</p>
                  <p>
                    Mua trong mục Trao đổi ngân hàng. Mỗi lượt chơi tối đa 1 lá
                    và không chơi lá vừa mua trong lượt đó (trừ lá Điểm thắng).
                  </p>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {portDock && (
        <aside
          className={`ct-port-dock ${portFocus ? "is-open" : "is-closing"}`}
          data-testid="ct-port-dock"
          onTouchStart={(e) => {
            const t = e.touches[0];
            swipe.current = t ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchEnd={(e) => {
            const s0 = swipe.current;
            const t = e.changedTouches[0];
            swipe.current = null;
            if (!s0 || !t) return;
            const dx = t.clientX - s0.x;
            // Vuốt sang phải để đóng (điện thoại).
            if (dx > 60 && Math.abs(t.clientY - s0.y) < dx * 0.6) closePort();
          }}
        >
          <BankShop
            key={portDock.port.edge}
            docked
            view={view}
            perform={perform}
            canAct={canAct && !paused}
            onClose={closePort}
            initialGive={portDockGive(portDock)}
            portLabel={PORT_NAME(portDock.port.type)}
            portOwned={portDock.owned}
            onlyGive={portDockGive(portDock)}
            onTraded={onPortTraded}
          />
        </aside>
      )}
      {portToast && (
        <div
          key={portToast.key}
          className="ct-port-toast"
          role="status"
          data-testid="ct-port-toast"
        >
          {portToast.text}
        </div>
      )}

      {shop && !view.finished && (
        <BankShop
          view={view}
          perform={perform}
          canAct={canAct && !paused}
          onClose={closeShop}
          initialGive={shop.give}
          portLabel={shop.port}
          onlyGive={shop.only ? shop.give : null}
        />
      )}

      {confirmLeave && !view.finished && (
        <ConfirmLeaveDialog
          message={
            me?.status === "ACTIVE"
              ? "Bạn bị loại khỏi ván và rời phòng. Bài trên tay trả về ngân hàng, công trình vẫn nằm trên đảo. Những người còn lại chơi tiếp."
              : "Bạn sẽ rời phòng. Những người còn lại chơi tiếp."
          }
          onCancel={() => setConfirmLeave(false)}
          onConfirm={async () => {
            await leaveRoom();
            return useGameStore.getState().screen === "lobby";
          }}
        />
      )}

      {paused && (
        <DisconnectPauseOverlay
          key={disconnected
            .map((p) => `${p.playerId}:${p.reconnectDeadline}`)
            .join("|")}
          variant="page"
          disconnectedPlayers={disconnected}
          onTimeoutReached={() => void fetchRoom()}
        />
      )}

      {showResults && (
        <GameModal
          title={
            view.winnerId === view.you
              ? "Bạn thắng!"
              : `${nameOf(view.winnerId)} thắng`
          }
          tone={view.winnerId === view.you ? "emerald" : "amber"}
        >
          <ol className="mb-4 space-y-1 text-left" data-testid="ct-ranking">
            {(view.ranking ?? []).map((row, index) => {
              const p = playerById[row.playerId];
              return (
                <li
                  key={row.playerId}
                  className="flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <span className="tabular-nums">#{index + 1}</span>
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: colorOf(row.playerId) }}
                    />
                    {nameOf(row.playerId)}
                    {row.playerId === view.you ? " (bạn)" : ""}
                  </span>
                  <span className="text-xs text-slate-300">
                    {row.vp} điểm
                    {row.vpCards > 0 ? ` (${row.vpCards} lá Điểm thắng)` : ""}
                    {row.status === "LEFT" ? " · đã rời" : ""}
                    {p?.stats ? ` · nhận ${p.stats.received} lá` : ""}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="gu-actions">
            <button type="button" onClick={() => setResultsClosed(true)}>
              Xem bàn
            </button>
            <button
              type="button"
              className="gu-primary"
              onClick={() => returnToRoom()}
            >
              Về phòng chờ
            </button>
          </div>
        </GameModal>
      )}
      {view.finished && resultsClosed && (
        <button
          type="button"
          className="ct-btn ct-btn-go fixed bottom-4 right-4 z-[60]"
          onClick={() => returnToRoom()}
        >
          Về phòng chờ
        </button>
      )}
    </GameShell>
  );
}

function DiscardDialog({
  need,
  hand,
  onSubmit,
}: {
  need: number;
  hand: Record<Resource, number>;
  onSubmit: (cards: Cards) => void;
}) {
  const [cards, setCards] = useState<Cards>({});
  const total = cardTotal(cards);
  const ready = total === need;

  const step = (r: Resource, delta: number) => {
    const have = hand[r] ?? 0;
    const cur = cards[r] ?? 0;
    const maxAllowed = Math.min(have, cur + Math.max(0, need - total));
    const next = Math.max(0, Math.min(maxAllowed, cur + delta));
    if (next === cur) return;
    const updated: Cards = { ...cards };
    if (next > 0) updated[r] = next;
    else delete updated[r];
    setCards(updated);
  };

  return (
    <div
      className="gu-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Bỏ ${need} lá`}
    >
      <div className="ct-discard-modal" data-testid="ct-discard-modal">
        <header className="ct-shop-head">
          <div>
            <h2>Bỏ {need} lá bài</h2>
            <p>
              Ra 7 và bạn đang cầm quá giới hạn. Chọn {need} lá trả về ngân
              hàng.
            </p>
          </div>
          <span className={`ct-trade-pill ${ready ? "is-ready" : ""}`}>
            {total}/{need} lá
          </span>
        </header>

        <div className="ct-discard-body">
          <div className="ct-trade-cards" data-testid="ct-discard-picker">
            {RESOURCES.map((r) => {
              const have = hand[r] ?? 0;
              const qty = cards[r] ?? 0;
              return (
                <div
                  key={r}
                  className={`ct-trade-card is-pick ${qty > 0 ? "is-on" : ""} ${have === 0 ? "is-empty" : ""}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- ảnh lá tài nguyên tĩnh */}
                  <img
                    src={resourceCardImage(r)}
                    alt=""
                    aria-hidden="true"
                    className="ct-shop-card-img"
                  />
                  <button
                    type="button"
                    className="ct-trade-card-step is-minus"
                    disabled={qty <= 0}
                    onClick={() => step(r, -1)}
                    aria-label={`Bớt ${RESOURCE_NAME[r]}`}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="ct-trade-card-step is-plus"
                    disabled={qty >= have || total >= need}
                    onClick={() => step(r, 1)}
                    aria-label={`Thêm ${RESOURCE_NAME[r]}`}
                  >
                    +
                  </button>
                  {qty > 0 && <span className="ct-trade-card-qty">×{qty}</span>}
                  <span className="ct-shop-tile-info">
                    <b>{RESOURCE_NAME[r]}</b>
                    <small>có {have}</small>
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <footer className="ct-shop-foot">
          <p>
            {ready
              ? `Đã chọn đủ ${need} lá — nhấn xác nhận để bỏ.`
              : `Còn cần chọn thêm ${need - total} lá.`}
          </p>
          <button
            type="button"
            className="ct-shop-go is-danger"
            disabled={!ready}
            onClick={() => onSubmit(cards)}
            data-testid="ct-discard-submit"
          >
            Bỏ {total}/{need} lá
          </button>
        </footer>
      </div>
    </div>
  );
}

function DevPickDialog({
  card,
  onCancel,
  onSubmit,
}: {
  card: "INVENTION" | "MONOPOLY";
  onCancel: () => void;
  onSubmit: (payload: { type: string } & Record<string, unknown>) => void;
}) {
  const [picks, setPicks] = useState<Cards>({});
  const [resource, setResource] = useState<Resource | null>(null);
  const invention = card === "INVENTION";
  const ready = invention ? cardTotal(picks) === 2 : resource !== null;
  return (
    <GameModal title={DEV_NAME[card]}>
      <p>{DEV_TEXT[card]}</p>
      {invention ? (
        <CardPicker value={picks} onChange={setPicks} limit={2} />
      ) : (
        <ResourceChoice value={resource} onChange={setResource} />
      )}
      <div className="gu-actions">
        <button type="button" onClick={onCancel}>
          Thôi
        </button>
        <button
          type="button"
          className="gu-primary"
          disabled={!ready}
          onClick={() =>
            onSubmit(
              invention
                ? {
                    type: "PLAY_INVENTION",
                    resources: RESOURCES.flatMap((r) =>
                      Array.from({ length: picks[r] ?? 0 }, () => r),
                    ),
                  }
                : { type: "PLAY_MONOPOLY", resource },
            )
          }
          data-testid="ct-dev-submit"
        >
          Chơi lá
        </button>
      </div>
    </GameModal>
  );
}
