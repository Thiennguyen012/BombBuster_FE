import {
  BoardProjection,
  GameProjection,
  LegalActions,
  ProjectedPlayer,
  ProjectedSlot,
  RoomPlayer,
  SlotRef,
  WireColor,
  WireState,
} from "../types/game";

export type SeatPosition =
  "bottom" | "top" | "left" | "right" | "top-left" | "top-right";

export type CharacterKind = "captain" | "owl" | "rabbit" | "dog" | "donkey";

export interface TableTileModel {
  playerId: string;
  standIndex: number;
  slotIndex: number;
  state: WireState;
  isViewer: boolean;
  isPublicFace?: boolean;
  color?: WireColor;
  value?: number | string;
  sortKey?: number;
  infoToken?: number | string;
  isCut: boolean;
  isSelectedTarget?: boolean;
  isSelectedOwnWire?: boolean;
  isSelectedDetector?: boolean;
  isPendingCut?: boolean;
  isDetectorChoice?: boolean;
  isMatchingClaim?: boolean;
  isInitialInfoOption?: boolean;
}

export interface CutTileModel {
  standIndex: number;
  slotIndex: number;
  color?: WireColor;
  value?: number | string;
}

export interface StandModel {
  standIndex: number;
  slots: TableTileModel[];
}

export interface PlayerStationModel {
  id: string;
  nickname: string;
  isViewer: boolean;
  isCaptain: boolean;
  personalEquipmentUsed: boolean;
  characterKind: CharacterKind;
  isActiveTurn: boolean;
  isOutOfWires: boolean;
  position: SeatPosition;
  stands: StandModel[];
  cutTiles: CutTileModel[];
}

export interface TableViewModel {
  status: "setup" | "playing" | "won" | "lost";
  activePlayerId: string;
  activePlayerNickname: string;
  isViewerTurn: boolean;
  viewer: PlayerStationModel | null;
  teammates: PlayerStationModel[];
  board: BoardProjection;
  legalActions: LegalActions;
}

export function toTableViewModel(
  projection: GameProjection,
  viewerId: string | null,
  roomPlayers: RoomPlayer[],
  selection: {
    target: SlotRef | null;
    ownWire: SlotRef | null;
    detectorSlots: SlotRef[];
    claim?: number | string | null;
  },
  lossPhase?: "target" | "all" | "result",
): TableViewModel {
  const { status, activePlayerId, players, board, legalActions } = projection;
  const isViewerTurn = activePlayerId === viewerId;

  const getNickname = (id: string) =>
    roomPlayers.find((p) => p.id === id)?.nickname || `Đặc vụ ${id}`;

  const activePlayerNickname = getNickname(activePlayerId);
  // The projection does not yet carry character IDs. Use the shared player
  // order for a consistent cosmetic assignment across every player's view.
  const normalCharacters: CharacterKind[] = ["owl", "rabbit", "dog", "donkey"];
  const normalPlayerIds = players
    .filter((player) => !player.isCaptain)
    .map((player) => player.id);

  // Find viewer index in clockwise array
  const viewerIdx = players.findIndex((p) => p.id === viewerId);
  const safeViewerIdx = viewerIdx >= 0 ? viewerIdx : 0;

  // Relative clockwise ordering starting from viewer
  const orderedPlayers: ProjectedPlayer[] = [];
  for (let i = 0; i < players.length; i++) {
    const idx = (safeViewerIdx + i) % players.length;
    orderedPlayers.push(players[idx]);
  }

  // Assign positions based on player count
  const teammateCount = players.length - 1;
  const getTeammatePosition = (index: number): SeatPosition => {
    if (teammateCount === 1) return "top";
    if (teammateCount === 2) return index === 0 ? "left" : "right";
    if (teammateCount === 3) {
      if (index === 0) return "left";
      if (index === 1) return "top";
      return "right";
    }
    // 5 players (4 teammates)
    if (index === 0) return "left";
    if (index === 1) return "top-left";
    if (index === 2) return "top-right";
    return "right";
  };

  const mapPlayerToStation = (
    player: ProjectedPlayer,
    position: SeatPosition,
    isViewer: boolean,
  ): PlayerStationModel => {
    let remainingWiresCount = 0;
    const cutTiles: CutTileModel[] = [];

    const stands: StandModel[] = player.stands.map((stand, sIdx) => {
      const slots: TableTileModel[] = stand.map((slot: ProjectedSlot) => {
        const isCut = slot.state === "cut" || slot.state === "revealedRed";
        const isLossTarget =
          projection.lossReveal?.targets.some(
            (target) =>
              target.playerId === player.id &&
              target.standIndex === sIdx &&
              target.slotIndex === slot.slotIndex,
          ) ?? false;
        const isPublicFace =
          status === "lost" &&
          (lossPhase === "all" ||
            lossPhase === "result" ||
            (lossPhase === "target" && isLossTarget));
        const revealed = isPublicFace
          ? projection.lossReveal?.players.find((item) => item.id === player.id)
              ?.stands[sIdx]?.[slot.slotIndex]
          : undefined;
        if (!isCut) {
          remainingWiresCount++;
        } else {
          cutTiles.push({
            standIndex: sIdx,
            slotIndex: slot.slotIndex,
            color: slot.color,
            value: slot.value,
          });
        }

        const isSelectedTarget =
          selection.target?.playerId === player.id &&
          selection.target.standIndex === sIdx &&
          selection.target.slotIndex === slot.slotIndex;

        const isSelectedOwnWire =
          selection.ownWire?.playerId === player.id &&
          selection.ownWire.standIndex === sIdx &&
          selection.ownWire.slotIndex === slot.slotIndex;

        const isSelectedDetector = selection.detectorSlots.some(
          (d) =>
            d.playerId === player.id &&
            d.standIndex === sIdx &&
            d.slotIndex === slot.slotIndex,
        );

        return {
          playerId: player.id,
          standIndex: sIdx,
          slotIndex: slot.slotIndex,
          state: slot.state,
          isViewer,
          isPublicFace: !!revealed,
          // ONLY pass color & value if it's viewer OR if already cut
          color:
            revealed?.color ?? (isViewer || isCut ? slot.color : undefined),
          value:
            revealed?.value ?? (isViewer || isCut ? slot.value : undefined),
          sortKey:
            revealed?.sortKey ?? (isViewer || isCut ? slot.sortKey : undefined),
          infoToken:
            slot.state === "info"
              ? (slot.infoToken ?? (isViewer ? slot.value : undefined))
              : undefined,
          isCut,
          isSelectedTarget,
          isSelectedOwnWire,
          isSelectedDetector,
          isPendingCut:
            (status === "lost" && lossPhase === "target" && isLossTarget) ||
            !!projection.pendingCut?.targets.some(
              (target) =>
                target.playerId === player.id &&
                target.standIndex === sIdx &&
                target.slotIndex === slot.slotIndex,
            ),
          isDetectorChoice:
            isViewer &&
            !!legalActions.detectorChoices?.some(
              (choice) =>
                choice.standIndex === sIdx &&
                choice.slotIndex === slot.slotIndex,
            ),
          isInitialInfoOption:
            status === "setup" &&
            isViewer &&
            !!legalActions.placeInitialInfo?.some(
              (choice) =>
                choice.standIndex === sIdx &&
                choice.slotIndex === slot.slotIndex,
            ),
          isMatchingClaim:
            isViewer &&
            !isCut &&
            selection.claim != null &&
            (slot.color === "blue"
              ? slot.value
              : slot.color === "yellow"
                ? "yellow"
                : null) === selection.claim,
        };
      });

      return {
        standIndex: sIdx,
        slots,
      };
    });

    return {
      id: player.id,
      nickname: getNickname(player.id),
      isViewer,
      isCaptain: player.isCaptain,
      personalEquipmentUsed: player.personalEquipmentUsed,
      characterKind: player.isCaptain
        ? "captain"
        : (normalCharacters[normalPlayerIds.indexOf(player.id)] ?? "owl"),
      isActiveTurn: status === "playing" && player.id === activePlayerId,
      isOutOfWires: remainingWiresCount === 0,
      position,
      stands,
      cutTiles,
    };
  };

  const viewerStation =
    orderedPlayers.length > 0
      ? mapPlayerToStation(orderedPlayers[0], "bottom", true)
      : null;

  const teammateStations = orderedPlayers
    .slice(1)
    .map((p, idx) => mapPlayerToStation(p, getTeammatePosition(idx), false));

  return {
    status,
    activePlayerId,
    activePlayerNickname,
    isViewerTurn,
    viewer: viewerStation,
    teammates: teammateStations,
    board,
    legalActions,
  };
}
