"use client";

import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Bloom,
  EffectComposer,
  SMAA,
  Vignette,
} from "@react-three/postprocessing";
import { type Material, type Mesh } from "three";
import type { Cards, CatanView } from "../../../../lib/games/catan/types";
import type { HexMapProps, MapTargets } from "../HexMap";
import {
  type Quality,
  type View3DSettings,
  isCoarsePointer,
  nextDpr,
  tierFor,
  useReducedMotion,
} from "../../../../lib/games/catan/3d/settings";
import { boardSeed } from "../../../../lib/games/catan/3d/rng";
import { CineDirector } from "../../../../lib/games/catan/3d/cinematic";
import { RobberDirector } from "../../../../lib/games/catan/3d/robberCinematic";
import { TerrainField } from "../../../../lib/games/catan/3d/terrain";
import {
  type BoardGeometry,
  type Vec3,
  boardGeometry,
  edgePose,
  TILE_TOP,
  verticesOfHex,
} from "../../../../lib/games/catan/3d/toWorld";
import type { Terrain } from "../../../../lib/games/catan/types";
import { CLOCK, type TileProps, useDisposable } from "./common";
import type { PortFocus } from "./interaction/portRig";
import { type FadeTarget, FadeController } from "./readability";
import { QualityContext, type SceneQuality } from "./quality/QualityContext";
import { useAutoQuality } from "./quality/useAutoQuality";
import ColorGrade, { GradeToneMapping } from "./fx/ColorGrade";
import {
  NO_OVERRIDE,
  type PerfAcc,
  type PerfOverride,
  PerfOverlay,
  PerfProbe,
  applyOverride,
  createPerfAcc,
} from "./perf/PerfMonitor";
import SkyLights from "./scene/SkyLights";
import Ocean from "./scene/Ocean";
import { IslandBase, Shoreline } from "./scene/IslandBase";
import Ambient from "./scene/Ambient";
import ForestTile from "./tiles/ForestTile";
import PastureTile from "./tiles/PastureTile";
import FieldsTile from "./tiles/FieldsTile";
import HillsTile from "./tiles/HillsTile";
import MountainsTile from "./tiles/MountainsTile";
import DesertTile from "./tiles/DesertTile";
import NumberTokens, { TOKEN_R, TOKEN_Y } from "./tiles/NumberToken";
import Harbors from "./ports/HarborBoat";
import { PieceKitProvider } from "./pieces/kit";
import Pieces from "./pieces/Pieces";
import Robber, { type StealChoice } from "./pieces/Robber";
import { BuildTargets, HexPicking } from "./interaction/Targets";
import CameraRig, {
  type CameraCommand,
  type FocusRect,
} from "./interaction/CameraRig";
import DiceTray, { type DiceRoll } from "./fx/DiceTray";
import ResourceFlights from "./fx/ResourceFlight";
import BuildCinematic from "./cinematic/BuildCinematic";
import CineSkip from "./cinematic/CineSkip";
import { siteOf } from "./cinematic/stage";
import { RobberStage } from "./robber/robberStage";
import RobberOverlay from "./robber/RobberOverlay";
import "./catan3d.css";

export type Roll3D = {
  key: string;
  dice: [number, number];
  roller: string;
  /** Ra 7 trong lượt (không phải lần tung chọn người đi trước): cảnh báo Kẻ cướp. */
  robberOnSeven: boolean;
  onDone: () => void;
};

export type Catan3DProps = HexMapProps & {
  roll: Roll3D | null;
  /** Lá vừa chia của lần tung (gains của mục PRODUCE), để tài nguyên bay về người nhận. */
  produce: Record<string, Cards> | null;
  nameOf: (id: string) => string;
  colorOf: (id: string) => string;
  steal: StealChoice | null;
  settings: View3DSettings;
  camera: CameraCommand | null;
  /** Khung `.ct-map-wrap`: vùng trống của đảo (trừ cột người chơi theo biến --ct-map-inset). */
  frame: React.RefObject<HTMLElement | null>;
  /** Cảnh 3D đã vẽ xong mấy khung đầu: lúc này mới nên hiện bàn 3D. */
  onReady: () => void;
  /** Bàn 3D đang ẩn (người chơi về 2D) nhưng giữ lại để bật lại tức thì: dừng vẽ hẳn. */
  paused?: boolean;
  onFail: (reason: string) => void;
  onQuality?: (level: Quality) => void;
  /** Cạnh của cảng đang mở hộp đổi (camera bay tới thuyền); null = không. */
  portFocus?: string | null;
  /** Bấm ra mặt biển khi đang ở cảng: đóng hộp đổi. */
  onPortClose?: () => void;
  /** Người chơi đang thao tác (menu mở, đang chọn chỗ xây): phim của người khác không giành camera. */
  uiBusy?: boolean;
  /** Có hộp / menu đang mở: bỏ qua phim xây dựng đang chiếu. */
  menuOpen?: boolean;
  /** Tăng lên mỗi lần cần bỏ qua phim (bấm Kết thúc lượt…). */
  cineSkip?: number;
  /** Bộ điều phối phim dùng từ bên ngoài (phòng thử); mặc định tự tạo. */
  cineDirector?: CineDirector;
  /** Bộ điều phối phim dời Kẻ cướp dùng từ bên ngoài (phòng thử); mặc định tự tạo. */
  robberDirector?: RobberDirector;
};

/** Đang ở cảng: ẩn các chỗ xây (tránh bấm nhầm khi hộp đổi đang mở). */
const NO_TARGETS: MapTargets = {};

/**
 * Cập nhật đồng hồ chung của cảnh mỗi khung, chạy trước mọi useFrame khác. Cộng dồn thời gian giữa
 * hai khung thay vì đọc `clock.elapsedTime`: R3F đặt lại đồng hồ về 0 mỗi lần đổi `frameloop`
 * (về 2D, tắt chuyển động nền…), đồng hồ lùi làm quân đang rơi bị đẩy xuống dưới bàn rất lâu.
 */
export function SceneClock() {
  useFrame((_, dt) => {
    if (dt > 0) CLOCK.value += dt;
  }, -10);
  return null;
}

/** Đổi mức đồ hoạ: bật/tắt bóng đổ cần biên dịch lại vật liệu. */
export function QualityApplier({ shadows }: { shadows: boolean }) {
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    scene.traverse((o) => {
      const m = (o as Mesh).material as Material | Material[] | undefined;
      (Array.isArray(m) ? m : m ? [m] : []).forEach((x) => {
        x.needsUpdate = true;
      });
    });
    invalidate();
  }, [shadows, scene, invalidate]);
  return null;
}

function AutoQuality({
  enabled,
  level,
  coarse,
  onChange,
}: {
  enabled: boolean;
  level: Quality;
  coarse: boolean;
  onChange: (q: Quality) => void;
}) {
  useAutoQuality({
    enabled,
    level,
    // Điện thoại: mục tiêu 30 FPS, không tự nâng quá Trung bình (đỡ nóng máy).
    target: coarse ? 30 : 60,
    cap: coarse ? "medium" : "high",
    onChange,
  });
  return null;
}

/** Giây mỗi lần đo FPS của bộ chỉnh DPR; mỗi quyết định lấy trung bình DPR_SAMPLES lần đo. */
const DPR_WINDOW = 2;
const DPR_SAMPLES = 2;
/** Dưới mức này (màn 60 Hz) thì hạ DPR. */
const DPR_MIN_FPS = 50;
/**
 * Hạ DPR mà FPS tăng chưa tới 20% thì máy không nghẽn chủ yếu ở điểm ảnh: hình mờ đi không đáng,
 * trả lại độ nét cũ.
 */
const DPR_MIN_GAIN = 1.2;

/**
 * Điện thoại: hạ độ phân giải vẽ khi không giữ được ~50 FPS (GPU điện thoại thường nghẽn ở số
 * điểm ảnh), trước khi Tự động phải hạ cả mức đồ hoạ (dựng lại cảnh). Nấc mới ước theo FPS đo
 * được (`nextDpr`); hạ rồi mà FPS gần như không tăng thì trả lại nấc cũ và thôi. Không tự nâng
 * lại: máy nóng lên thì chậm dần, nâng lên rồi hạ xuống chỉ gây giật. Đổi mức đồ hoạ thì đo lại.
 *
 * DPR do cha giữ (`dpr` / `onDpr`) và đưa vào prop `dpr` của Canvas: R3F đặt lại DPR theo prop đó
 * mỗi lần Canvas render lại, gọi `setDpr` trực tiếp sẽ bị ghi đè ở nước đi kế tiếp.
 */
function DprGovernor({
  enabled,
  max,
  dpr,
  onDpr,
}: {
  enabled: boolean;
  /** Trần DPR của mức đồ hoạ đang dùng: đổi thì đo lại từ đầu. */
  max: number;
  dpr: number;
  onDpr: (dpr: number) => void;
}) {
  const st = useRef({
    t: 0,
    frames: 0,
    skip: 1,
    samples: [] as number[],
    prev: null as { dpr: number; fps: number } | null,
    done: false,
  });
  useEffect(() => {
    st.current = {
      t: 0,
      frames: 0,
      skip: 1,
      samples: [],
      prev: null,
      done: false,
    };
  }, [max]);
  useEffect(() => {
    if (enabled) return;
    st.current.t = 0;
    st.current.frames = 0;
    st.current.skip = 1;
    st.current.samples = [];
  }, [enabled]);
  useFrame((_, dt) => {
    const s = st.current;
    if (!enabled || s.done) return;
    // Khựng (biên dịch shader, ẩn ứng dụng…): bỏ mẫu đang đo.
    if (dt > 0.25) {
      s.t = 0;
      s.frames = 0;
      return;
    }
    s.t += dt;
    s.frames++;
    if (s.t < DPR_WINDOW) return;
    const window = s.frames / s.t;
    s.t = 0;
    s.frames = 0;
    // Bỏ lần đo đầu sau khi bật / đổi DPR (canvas vừa đổi kích thước).
    if (s.skip > 0) {
      s.skip--;
      return;
    }
    s.samples.push(window);
    if (s.samples.length < DPR_SAMPLES) return;
    const fps = s.samples.reduce((a, b) => a + b, 0) / s.samples.length;
    s.samples = [];
    const prev = s.prev;
    if (prev && fps < prev.fps * DPR_MIN_GAIN) {
      // Hạ DPR không giúp gì: không nghẽn ở điểm ảnh, giữ hình nét như trước.
      s.done = true;
      onDpr(prev.dpr);
      return;
    }
    if (fps >= DPR_MIN_FPS) {
      s.done = true;
      return;
    }
    const next = nextDpr(dpr, fps);
    if (next === null) {
      s.done = true;
      return;
    }
    s.prev = { dpr, fps };
    s.skip = 1;
    onDpr(next);
  });
  return null;
}

export const TERRAIN_SCENES: [Terrain, React.ComponentType<TileProps>][] = [
  ["FOREST", ForestTile],
  ["PASTURE", PastureTile],
  ["FIELDS", FieldsTile],
  ["HILLS", HillsTile],
  ["MOUNTAINS", MountainsTile],
  ["DESERT", DesertTile],
];

/** Vị trí hành động gần nhất của người khác (để camera lướt tới). */
function lastOtherAction(view: CatanView, geo: BoardGeometry) {
  for (let i = view.log.length - 1; i >= 0; i--) {
    const e = view.log[i];
    if (e.player === view.you) continue;
    let point: Vec3 | null = null;
    if (e.type === "ROBBER") {
      const h = geo.hex.get(String(e.hex));
      if (h) point = [h.x, TILE_TOP, h.y];
    } else if (
      e.type === "BUILD" ||
      e.type === "SETUP_SETTLEMENT" ||
      e.type === "SETUP_ROAD"
    ) {
      const at = String(e.at ?? e.vertex ?? e.edge ?? "");
      const v = geo.vertex.get(at);
      if (v) point = [v.x, TILE_TOP, v.y];
      else point = edgePose(geo, at)?.pos ?? null;
    } else continue;
    return point ? { key: `${e.seq}`, point } : null;
  }
  return null;
}

/**
 * Phần cảnh tĩnh (trời, biển, nền đảo, cảnh từng loại ô, thú vật trang trí). Bọc `memo` vì
 * CatanBoard render lại 4 lần/giây (đồng hồ đếm lượt) và mỗi lần nhận state mới: nếu không,
 * cả nghìn cây / cừu / ruộng bị React đối chiếu lại mỗi lần, gây khựng khi đang xoay camera.
 * Mọi prop ở đây đều ổn định giữa các lần render đó.
 */
const StaticWorld = memo(function StaticWorld({
  geo,
  field,
  seed,
  segments,
  clarity,
  ambient,
}: {
  geo: BoardGeometry;
  field: TerrainField;
  seed: number;
  segments: number;
  clarity: boolean;
  ambient: boolean;
}) {
  const byTerrain = useMemo(() => {
    const map = new Map<Terrain, CatanView["board"]["hexes"]>();
    for (const h of geo.hexes)
      map.set(h.terrain, [...(map.get(h.terrain) ?? []), h]);
    return map;
  }, [geo]);
  return (
    <>
      <SkyLights geo={geo} />
      <Ocean geo={geo} />
      <IslandBase geo={geo} field={field} segments={segments} />
      <Shoreline geo={geo} />
      {!clarity &&
        TERRAIN_SCENES.map(([terrain, Tile]) => {
          const hexes = byTerrain.get(terrain);
          return hexes ? (
            <Tile key={terrain} hexes={hexes} seed={seed} field={field} />
          ) : null;
        })}
      {ambient && !clarity && <Ambient geo={geo} />}
    </>
  );
});

const MemoNumberTokens = memo(NumberTokens);

/**
 * Thẻ số; ẩn thêm khi camera đang bay theo phim xây dựng (thẻ gần ống kính che mất cảnh). Tự nghe
 * bộ điều phối để chỉ phần này render lại khi phim bắt đầu / kết thúc, không phải cả cảnh.
 */
function CineTokens({
  cine,
  hidden,
  ...rest
}: React.ComponentProps<typeof NumberTokens> & { cine: CineDirector }) {
  useSyncExternalStore(cine.subscribe, cine.getVersion, cine.getVersion);
  return (
    <MemoNumberTokens {...rest} hidden={!!hidden || !!cine.active?.camera} />
  );
}

function Scene({
  props,
  geo,
  seed,
  focus,
  zoomTo,
  setZoomTo,
  autoCamera,
  onSettled,
  q,
  level,
  coarse,
  setAutoLevel,
  fade,
  cine,
  arrow,
  robber,
  perf,
  dpr,
  onDpr,
}: {
  props: Catan3DProps;
  geo: BoardGeometry;
  seed: number;
  focus: FocusRect | null;
  zoomTo: Vec3 | null;
  setZoomTo: (p: Vec3 | null) => void;
  autoCamera: boolean;
  onSettled: (key: string) => void;
  q: SceneQuality;
  level: Quality;
  coarse: boolean;
  setAutoLevel: (q: Quality) => void;
  fade: React.RefObject<HTMLDivElement | null>;
  cine: CineDirector;
  arrow: React.RefObject<HTMLDivElement | null>;
  robber: RobberDirector;
  /** Bảng đo hiệu năng đang bật: nơi ghi số đo, và các ghi đè khoá mức / DPR. */
  perf: { acc: PerfAcc; override: PerfOverride } | null;
  /** DPR đang vẽ, và nơi bộ tự chỉnh DPR (điện thoại) báo nấc mới. */
  dpr: number;
  onDpr: (dpr: number) => void;
}) {
  const { view } = props;
  // Phim xây dựng: nhận công trình mới từ nhật ký trước khi khung hình kế tiếp được vẽ (quân mới
  // đọc trạng thái phim ngay khung đầu). Bàn 3D đang ẩn thì không xếp phim.
  const cinePref = props.paused ? "off" : props.settings.cinematic;
  useLayoutEffect(() => {
    cine.ingest(view.log, {
      you: view.you,
      pref: cinePref,
      reduced: q.reduced,
    });
  }, [cine, view.log, view.you, cinePref, q.reduced]);
  // Phim dời Kẻ cướp: nhận lần dời mới (kèm mốc server để mọi người xem cùng lúc). Bàn 3D đang ẩn
  // thì chỉ nhảy ngắn.
  const robberPref = props.paused ? "off" : props.settings.robberFilm;
  const robberStage = useDisposable(() => new RobberStage(), []);
  useLayoutEffect(() => {
    robber.ingest(view.log, view.board.robberHex, {
      you: view.you,
      pref: robberPref,
      reduced: q.reduced,
      serverNow: view.serverNow,
      now: performance.now(),
      touches: (id) => {
        const h = geo.hex.get(id);
        return (
          !!h &&
          verticesOfHex(view.board.vertices, h).some(
            (v) => view.buildings[v.id]?.owner === view.you,
          )
        );
      },
    });
  }, [
    robber,
    view.log,
    view.board.robberHex,
    view.board.vertices,
    view.buildings,
    view.you,
    view.serverNow,
    robberPref,
    q.reduced,
    geo,
  ]);
  // Công trường đang chiếu phim, Kẻ cướp (cả lúc bay) và chỗ đáp: cây, núi phía trước mờ đi
  // (đọc mỗi khung).
  const extraFade = useCallback((): FadeTarget[] => {
    const out = robberStage.fadeTargets(robber);
    const job = cine.active;
    const s = job ? siteOf(geo, job.kind, job.at) : null;
    if (s) out.push({ x: s.x, y: TILE_TOP + 0.12, z: s.z, r: 0.38 });
    return out;
  }, [cine, geo, robber, robberStage]);
  const portEdge = props.portFocus ?? null;
  const portTarget = useMemo<PortFocus | null>(() => {
    const place = portEdge
      ? geo.ports.find((p) => p.port.edge === portEdge)
      : null;
    return place ? { key: portEdge!, boat: place.boat, out: place.out } : null;
  }, [geo, portEdge]);
  const glideTo = useMemo(() => lastOtherAction(view, geo), [view, geo]);
  const mine = props.colorOf(view.you);
  const roll = props.roll;
  const diceRoll = useMemo<DiceRoll | null>(
    () =>
      roll
        ? {
            key: roll.key,
            dice: roll.dice,
            onSettled: () => onSettled(roll.key),
            onDone: roll.onDone,
          }
        : null,
    [roll, onSettled],
  );
  const field = useMemo(() => new TerrainField(seed, geo.hexes), [seed, geo]);
  const clarity = props.settings.clarity;
  // Mục tiêu cần nhìn thấy: thẻ số, nhà / thành phố (Kẻ cướp đọc mỗi khung ở extraFade). Vật cản
  // phía trước chúng tự mờ đi.
  const fadeTargets = useMemo<FadeTarget[]>(() => {
    const out: FadeTarget[] = [];
    for (const h of geo.hexes)
      if (h.number !== null)
        out.push({ x: h.x, y: TOKEN_Y, z: h.y, r: TOKEN_R * 1.5 });
    for (const id of Object.keys(view.buildings)) {
      const v = geo.vertex.get(id);
      if (v) out.push({ x: v.x, y: TILE_TOP + 0.1, z: v.y, r: 0.2 });
    }
    return out;
  }, [geo, view.buildings]);
  const waitingRobber =
    view.phase === "MOVE_ROBBER" && !props.roll && !view.finished;

  return (
    <>
      <SceneClock />
      <QualityApplier shadows={q.tier.shadowMap > 0} />
      {perf && <PerfProbe acc={perf.acc} override={perf.override} />}
      <AutoQuality
        enabled={
          props.settings.quality === "auto" &&
          q.ambient &&
          !props.paused &&
          !perf?.override.level
        }
        level={level}
        coarse={coarse}
        onChange={setAutoLevel}
      />
      {coarse && (
        <DprGovernor
          enabled={q.ambient && !props.paused && perf?.override.dpr == null}
          max={q.tier.dpr}
          dpr={dpr}
          onDpr={onDpr}
        />
      )}
      <StaticWorld
        geo={geo}
        field={field}
        seed={seed}
        segments={q.tier.terrainSeg}
        clarity={clarity}
        ambient={q.ambient}
      />
      <FadeController
        targets={fadeTargets}
        enabled={!clarity}
        extra={extraFade}
      />
      <CineTokens
        cine={cine}
        hexes={geo.hexes}
        robberHex={view.board.robberHex}
        litNumber={props.litNumber ?? null}
        hidden={!!portEdge}
        fx={robberStage.tokens}
      />
      <PieceKitProvider>
        <Harbors
          view={view}
          geo={geo}
          mineColor={mine}
          onPort={props.onPort}
          focusEdge={props.portFocus ?? null}
        />
        <Pieces
          view={view}
          geo={geo}
          colorOf={props.colorOf}
          fresh={props.fresh}
          cine={cine}
        />
        <BuildCinematic
          director={cine}
          geo={geo}
          field={field}
          colorOf={props.colorOf}
          arrow={arrow}
        />
        <Robber
          view={view}
          geo={geo}
          field={field}
          waiting={waitingRobber}
          onRandom={props.onRandomRobber}
          randomBusy={props.randomRobberBusy}
          steal={props.steal}
          director={robber}
          stage={robberStage}
        />
        {/* Đang ở cảng: bỏ vùng bắt chuột của ô đất để bấm ra ngoài thuyền là đóng hộp đổi. */}
        {!portEdge && (
          <HexPicking
            view={view}
            geo={geo}
            robberTargets={props.targets.hexes ?? []}
            onHex={props.onHex}
            nameOf={props.nameOf}
            colorOf={props.colorOf}
          />
        )}
        <BuildTargets
          geo={geo}
          targets={props.portFocus ? NO_TARGETS : props.targets}
          quiet={!!props.quietTargets}
          pending={props.pending ?? null}
          color={mine}
          handlers={props}
          onFocus={setZoomTo}
        />
      </PieceKitProvider>
      <DiceTray
        at={geo.tray}
        roll={diceRoll}
        resting={props.roll ? null : view.turn.dice}
      />
      <ResourceFlights
        view={view}
        geo={geo}
        litNumber={props.litNumber ?? null}
        produce={props.produce}
        reduced={q.reduced}
      />
      <CameraRig
        geo={geo}
        focus={focus}
        command={props.camera}
        glideTo={glideTo}
        zoomTo={zoomTo}
        autoCamera={autoCamera}
        port={portTarget}
        reduced={q.reduced}
        fade={fade}
        cine={cine}
        robber={robber}
      />
      {q.tier.post ? (
        <EffectComposer multisampling={0}>
          {/* Không dùng N8AO: tốn thêm lượt vẽ độ sâu/pháp tuyến mỗi khung và bản nửa độ phân giải
              để lại viền răng cưa quanh mép ô, thân cây. Bóng thật + màu đỉnh đã đủ khối. */}
          <Bloom
            mipmapBlur
            luminanceThreshold={0.88}
            luminanceSmoothing={0.2}
            intensity={0.45}
          />
          {/* Chỉnh màu: tăng tương phản, bão hoà nhẹ (không đẩy điểm ảnh tối xuống âm → NaN). */}
          <ColorGrade />
          <Vignette offset={0.28} darkness={0.42} />
          <SMAA />
        </EffectComposer>
      ) : (
        <GradeToneMapping />
      )}
    </>
  );
}

/**
 * Bố cục bàn (ô, đỉnh, cạnh, cảng) không đổi trong ván, nhưng mỗi lần nhận state từ server
 * `view.board` là object mới. Giữ lại object cũ khi bố cục giống hệt, để hình học đảo, địa hình và
 * cảnh các ô không bị dựng lại từ đầu sau mỗi nước đi (khựng cả giây).
 */
function useStableBoard(board: CatanView["board"]): CatanView["board"] {
  const key = useMemo(
    () =>
      JSON.stringify([
        board.hexes,
        board.vertices,
        board.edges,
        board.ports,
        board.layout ?? null,
      ]),
    [board],
  );
  const [stable, setStable] = useState({ key, board });
  if (stable.key !== key) setStable({ key, board });
  return stable.key === key ? stable.board : board;
}

/**
 * Bàn Catan 3D: chỉ đọc state (view) và gọi đúng các handler của bản 2D (HexMap), nên mọi action
 * gửi lên server giống hệt. Canvas phủ cả bàn; các khung 2D (người chơi, xúc xắc, tay bài…) nằm
 * đè lên như HUD.
 */
/**
 * Báo bàn 3D đã sẵn sàng khi cảnh đã vẽ xong vài khung hình đầu (shader đã biên dịch, hình đã có),
 * chứ không phải ngay lúc vừa tạo WebGL: bên ngoài chỉ đổi giao diện sang 3D khi đã có hình.
 */
function ReadySignal({ onReady }: { onReady: () => void }) {
  const frames = useRef(0);
  const done = useRef(onReady);
  useEffect(() => {
    done.current = onReady;
  }, [onReady]);
  useFrame(({ invalidate }) => {
    if (frames.current >= 3) return;
    frames.current += 1;
    if (frames.current === 3) done.current();
    else invalidate();
  });
  return null;
}

/** Bật lại sau khi tạm dừng vẽ: vẽ ngay một khung (chế độ "demand" không tự vẽ lại). */
function ResumeRender({ paused }: { paused: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (paused) return;
    invalidate();
    const id = requestAnimationFrame(() => invalidate());
    return () => cancelAnimationFrame(id);
  }, [paused, invalidate]);
  return null;
}

export default function Catan3DView(props: Catan3DProps) {
  const { view, settings, frame, onFail, onReady, onQuality } = props;
  const [ownCine] = useState(() => new CineDirector());
  const cine = props.cineDirector ?? ownCine;
  const [ownRobber] = useState(() => new RobberDirector());
  const robber = props.robberDirector ?? ownRobber;
  const cineArrow = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [coarse] = useState(isCoarsePointer);
  const [autoLevel, setAutoLevel] = useState<Quality>(
    coarse ? "medium" : "high",
  );
  // Bảng đo hiệu năng: bật trong cài đặt hoặc `?perf=1`; công tắc thử nhanh ghi đè mức / bóng / DPR.
  const [perfUrl] = useState(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("perf") === "1",
  );
  const perfOn = settings.perf || perfUrl;
  const [perfAcc] = useState(createPerfAcc);
  const [perfOverride, setPerfOverride] = useState<PerfOverride>(NO_OVERRIDE);
  const ov = perfOn ? perfOverride : NO_OVERRIDE;
  const level: Quality =
    ov.level ?? (settings.quality === "auto" ? autoLevel : settings.quality);
  const baseTier = tierFor(level, coarse);
  const tier = useMemo(
    () =>
      applyOverride(baseTier, {
        ...ov,
        dpr: ov.dpr !== null && ov.dpr < 0 ? window.devicePixelRatio : ov.dpr,
      }),
    [baseTier, ov],
  );
  const perf = useMemo(
    () => (perfOn ? { acc: perfAcc, override: perfOverride } : null),
    [perfOn, perfAcc, perfOverride],
  );
  // DPR do bộ tự chỉnh (điện thoại) hạ, gắn với trần DPR của mức lúc hạ: đổi mức / ghi đè DPR thì bỏ.
  const [governed, setGoverned] = useState<{ max: number; dpr: number } | null>(
    null,
  );
  const dpr =
    coarse && ov.dpr === null && governed?.max === tier.dpr
      ? Math.min(governed.dpr, tier.dpr)
      : tier.dpr;
  const onDpr = useCallback(
    (d: number) => setGoverned({ max: tier.dpr, dpr: d }),
    [tier.dpr],
  );
  const ambient = (ov.ambient ?? settings.ambient) && !reduced;
  const autoCamera = settings.autoCamera && !reduced;
  const q = useMemo<SceneQuality>(
    () => ({ level, tier, ambient, reduced }),
    [level, tier, ambient, reduced],
  );
  useEffect(() => onQuality?.(level), [level, onQuality]);
  // Phim của người khác chỉ giành camera khi mình không đang thao tác và bật Camera tự động.
  useEffect(() => {
    cine.configure({ busy: !!props.uiBusy, followOthers: autoCamera });
  }, [cine, props.uiBusy, autoCamera]);
  // Không bao giờ chặn HUD: mở hộp / menu, bấm Kết thúc lượt, về 2D thì bỏ qua phim ngay.
  const skipN = props.cineSkip ?? 0;
  const cineOff = !!props.menuOpen || !!props.paused;
  useEffect(() => {
    if (cineOff || skipN) {
      cine.skip();
      robber.skip();
    }
  }, [cine, robber, cineOff, skipN]);
  // Phim dời Kẻ cướp ưu tiên: đang chiếu phim xây dựng thì bỏ qua phim đó.
  useEffect(
    () =>
      robber.subscribe(() => {
        if (robber.filming) cine.skip();
      }),
    [robber, cine],
  );

  const board = useStableBoard(view.board);
  const geo = useMemo(() => boardGeometry(board), [board]);
  const seed = useMemo(() => boardSeed(board.hexes), [board.hexes]);

  // Vùng trống cho đảo: khung bản đồ trừ cột người chơi (biến CSS --ct-map-inset).
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<FocusRect | null>(null);
  useEffect(() => {
    const el = frame.current;
    if (!host || !el) return;
    const measure = () => {
      const r = host.getBoundingClientRect();
      const m = el.getBoundingClientRect();
      const inset =
        parseFloat(getComputedStyle(el).getPropertyValue("--ct-map-inset")) ||
        0;
      setFocus({
        x: m.left - r.left + inset,
        y: m.top - r.top,
        w: Math.max(80, m.width - inset),
        h: Math.max(80, m.height),
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    ro.observe(el);
    return () => ro.disconnect();
  }, [host, frame]);

  // Chạm lần 1 trên điện thoại: phóng tới chỗ chọn; bỏ chọn (huỷ / xác nhận / đổi lượt) thì trở về.
  const [zoomTo, setZoomTo] = useState<Vec3 | null>(null);
  if (zoomTo && !props.pending) setZoomTo(null);

  const [settledKey, setSettledKey] = useState<string | null>(null);
  const roll = props.roll;
  const settled = !!roll && settledKey === roll.key;
  const total = roll ? roll.dice[0] + roll.dice[1] : 0;
  const seven = settled && roll.robberOnSeven && total === 7;
  const alert =
    seven || (view.phase === "MOVE_ROBBER" && !roll && !view.finished);

  return (
    <div
      className="ct3d"
      ref={setHost}
      data-testid="ct-board-3d"
      data-quality={level}
    >
      <Canvas
        frameloop={props.paused ? "never" : ambient ? "always" : "demand"}
        dpr={[1, dpr]}
        shadows={tier.shadowMap > 0 ? "percentage" : false}
        camera={{ fov: 38, near: 0.1, far: 500, position: [0, 9, 9] }}
        onPointerMissed={() => {
          if (props.portFocus) props.onPortClose?.();
        }}
        gl={{ antialias: !tier.post, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          // Phim xây dựng: công trình lộ dần theo mặt cắt riêng của vật liệu.
          gl.localClippingEnabled = true;
          gl.domElement.addEventListener(
            "webglcontextlost",
            (e) => {
              e.preventDefault();
              onFail("Mất kết nối đồ hoạ 3D (WebGL), đã chuyển về bàn 2D.");
            },
            { once: true },
          );
        }}
      >
        <QualityContext.Provider value={q}>
          <Scene
            props={props}
            geo={geo}
            seed={seed}
            focus={focus}
            zoomTo={zoomTo}
            setZoomTo={setZoomTo}
            autoCamera={autoCamera}
            onSettled={setSettledKey}
            q={q}
            level={level}
            coarse={coarse}
            setAutoLevel={setAutoLevel}
            fade={fadeRef}
            cine={cine}
            arrow={cineArrow}
            robber={robber}
            perf={perf}
            dpr={dpr}
            onDpr={onDpr}
          />
          <ReadySignal onReady={onReady} />
          <ResumeRender paused={!!props.paused} />
        </QualityContext.Provider>
      </Canvas>
      {/* Giảm chuyển động: camera đổi góc tới / rời cảng bằng mờ dần qua lớp này thay cho bay. */}
      <div className="ct3d-veil" ref={fadeRef} aria-hidden="true" />
      {alert && <div className="ct3d-alert" aria-hidden="true" />}
      {/* Phim chạy tại chỗ (camera không bay tới): mũi tên chỉ về công trường. */}
      <div className="ct3d-cine-arrow" ref={cineArrow} aria-hidden="true">
        <svg viewBox="0 0 36 36">
          <path
            d="M6 13h14V6l12 12-12 12v-7H6z"
            fill="currentColor"
            stroke="#0b1822"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <RobberOverlay robber={robber} focus={focus} />
      {perfOn && (
        <PerfOverlay
          acc={perfAcc}
          override={perfOverride}
          onOverride={setPerfOverride}
          level={level}
          tier={tier}
        />
      )}
      <CineSkip cine={cine} focus={focus} />
      {roll && (
        <div
          className={`ct3d-roll ${seven ? "is-seven" : ""}`}
          role="status"
          aria-live="polite"
          data-testid="ct-dice-roll"
          style={
            focus
              ? { left: focus.x + focus.w / 2, top: focus.y + 14 }
              : undefined
          }
        >
          {settled ? (
            <>
              <small>{roll.roller} tung</small>
              <b data-testid="ct-dice-roll-total">{total}</b>
              {seven && <span>Kẻ cướp xuất hiện!</span>}
            </>
          ) : (
            <small>{roll.roller} đang tung…</small>
          )}
        </div>
      )}
    </div>
  );
}
