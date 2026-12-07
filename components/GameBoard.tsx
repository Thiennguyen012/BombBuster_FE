"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useGameStore } from "../store/gameStore";
import { toTableViewModel, type TableTileModel } from "../lib/tableViewModel";
import GameStage, { type StageMode } from "./table/GameStage";
import GamePresentation from "./table/GamePresentation";
import { DisconnectPauseOverlay } from "./ui/GameDialogs";
import type { SlotRef } from "../types/game";

export default function GameBoard() {
  const [mode, setMode] = useState<StageMode>("dual");
  const [finishedTransition, setFinishedTransition] = useState<number | null>(
    null,
  );
  const [lossPhase, setLossPhase] = useState<"target" | "all" | "result">(
    "target",
  );
  const {
    gameState,
    gameId,
    playerId,
    room,
    missions,
    selectedMission,
    fetchMissions,
    fetchRoom,
    performAction,
    selectedTarget,
    selectTarget,
    selectedOwnWire,
    selectOwnWire,
    selectedClaim,
    selectClaim,
    selectedDetectorSlots,
    toggleDetectorSlot,
    clearActionSelection,
    actionOutcome,
    actionMessage,
    isLoading,
    returnToRoom,
    leaveRoom,
    error,
    clearError,
  } = useGameStore();
  const transition = gameState?.turnTransition;
  const transitionUntil = transition?.until;
  const transitionServerTime = transition?.serverTime;
  useEffect(() => {
    if (transitionUntil === undefined || transitionServerTime === undefined)
      return;
    const remaining = Math.max(0, transitionUntil - transitionServerTime);
    const timer = setTimeout(
      () => setFinishedTransition(transitionUntil),
      remaining,
    );
    return () => clearTimeout(timer);
  }, [transitionUntil, transitionServerTime]);
  const isTransition =
    !!transition &&
    transition.until > transition.serverTime &&
    transition.until !== finishedTransition;
  useEffect(() => {
    if (missions.length === 0) void fetchMissions();
  }, [missions.length, fetchMissions]);
  useEffect(() => {
    if (!actionMessage) return;
    const timer = setTimeout(
      () => useGameStore.setState({ actionOutcome: null, actionMessage: null }),
      3000,
    );
    return () => clearTimeout(timer);
  }, [actionMessage]);
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(clearError, 3000);
    return () => clearTimeout(timer);
  }, [error, clearError]);
  useEffect(() => {
    if (gameState?.status === "lost") {
      const reveal = setTimeout(() => setLossPhase("all"), 1800);
      const result = setTimeout(() => setLossPhase("result"), 4200);
      return () => {
        clearTimeout(reveal);
        clearTimeout(result);
      };
    }
    if (gameState?.status === "won") return;
    const reset = setTimeout(() => setLossPhase("target"), 0);
    return () => clearTimeout(reset);
  }, [gameState?.status, gameId]);
  const canSolo =
    gameState?.status === "playing" &&
    gameState.activePlayerId === playerId &&
    !!gameState.legalActions.soloClaims?.length;
  useEffect(() => {
    if (mode !== "solo") return;
    const unsubscribe = useGameStore.subscribe((state) => {
      const game = state.gameState;
      if (
        game?.status === "playing" &&
        game.activePlayerId === state.playerId &&
        game.legalActions.soloClaims?.length
      )
        return;
      unsubscribe();
      setMode("dual");
      state.clearActionSelection();
    });
    return unsubscribe;
  }, [mode]);

  const disconnectedPlayers = useMemo(
    () => room?.disconnectedPlayers ?? [],
    [room?.disconnectedPlayers],
  );
  const isPausedByDisconnect =
    disconnectedPlayers.length > 0 &&
    (gameState?.status === "setup" || gameState?.status === "playing");

  if (!gameState || !playerId)
    return (
      <div className="stage-viewport" role="status" aria-label="Đang tải" />
    );
  const model = toTableViewModel(
    isTransition
      ? { ...gameState, activePlayerId: transition.previousPlayerId }
      : gameState,
    playerId,
    room?.players ?? [],
    {
      target: selectedTarget,
      ownWire: selectedOwnWire,
      detectorSlots: selectedDetectorSlots,
      claim: selectedClaim,
    },
    lossPhase,
  );
  if (isTransition) model.isViewerTurn = false;
  const legal = model.legalActions;
  const currentMode =
    (mode === "detector" && !legal.doubleDetector) ||
    (mode === "solo" && !canSolo)
      ? "dual"
      : mode;
  const matchingOwn =
    selectedClaim === null
      ? []
      : (model.viewer?.stands ?? [])
          .flatMap((stand) => stand.slots)
          .filter(
            (slot) =>
              !slot.isCut &&
              (slot.color === "blue"
                ? slot.value
                : slot.color === "yellow"
                  ? "yellow"
                  : null) === selectedClaim,
          );
  const selectedMatch = matchingOwn.find(
    (slot) =>
      slot.standIndex === selectedOwnWire?.standIndex &&
      slot.slotIndex === selectedOwnWire?.slotIndex,
  );
  const ownWire: SlotRef | undefined = selectedMatch
    ? {
        playerId,
        standIndex: selectedMatch.standIndex,
        slotIndex: selectedMatch.slotIndex,
      }
    : matchingOwn.length === 1
      ? {
          playerId,
          standIndex: matchingOwn[0].standIndex,
          slotIndex: matchingOwn[0].slotIndex,
        }
      : undefined;

  const changeMode = (next: StageMode) => {
    clearActionSelection();
    setMode(next);
  };
  const onTile = (slot: TableTileModel) => {
    if (
      slot.isCut ||
      isLoading ||
      isPausedByDisconnect ||
      isTransition ||
      gameState.pendingCut
    )
      return;
    const ref = {
      playerId: slot.playerId,
      standIndex: slot.standIndex,
      slotIndex: slot.slotIndex,
    };
    if (
      slot.isViewer &&
      legal.detectorChoices?.some(
        (choice) =>
          choice.standIndex === slot.standIndex &&
          choice.slotIndex === slot.slotIndex,
      )
    ) {
      void performAction({ type: "RESOLVE_DETECTOR", target: ref }).catch(
        () => {},
      );
      return;
    }
    if (gameState.status === "setup") {
      if (
        slot.isViewer &&
        legal.placeInitialInfo?.some(
          (choice) =>
            choice.standIndex === slot.standIndex &&
            choice.slotIndex === slot.slotIndex,
        )
      )
        selectOwnWire(ref);
      return;
    }
    if (!model.isViewerTurn) return;
    if (slot.isViewer) {
      if (
        matchingOwn.some(
          (candidate) =>
            candidate.standIndex === slot.standIndex &&
            candidate.slotIndex === slot.slotIndex,
        )
      )
        selectOwnWire(ref);
      return;
    }
    if (currentMode === "detector" && legal.doubleDetector) {
      const first = selectedDetectorSlots[0];
      if (
        first &&
        (first.playerId !== ref.playerId || first.standIndex !== ref.standIndex)
      )
        useGameStore.setState({ selectedDetectorSlots: [] });
      toggleDetectorSlot(ref);
      selectTarget(ref);
    } else if (currentMode === "dual" && legal.dualClaims?.length)
      selectTarget(ref);
  };
  const canConfirm =
    !isLoading &&
    !isPausedByDisconnect &&
    (gameState.status === "setup"
      ? !!selectedOwnWire
      : currentMode === "solo"
        ? selectedClaim !== null && !!legal.soloClaims?.includes(selectedClaim)
        : selectedClaim !== null &&
          !!legal.dualClaims?.includes(selectedClaim) &&
          !!ownWire &&
          (currentMode === "detector"
            ? selectedDetectorSlots.length === 2
            : !!selectedTarget));
  const onConfirm = () => {
    if (!canConfirm) return;
    if (gameState.status === "setup" && selectedOwnWire)
      void performAction({
        type: "PLACE_INITIAL_INFO",
        target: selectedOwnWire,
      }).catch(() => {});
    else if (currentMode === "solo" && selectedClaim !== null)
      void performAction({ type: "SOLO_CUT", claim: selectedClaim }).catch(
        () => {},
      );
    else if (currentMode === "detector" && selectedClaim !== null && ownWire)
      void performAction({
        type: "USE_PERSONAL_EQUIPMENT",
        claim: selectedClaim,
        ownWire,
        slots: selectedDetectorSlots,
      }).catch(() => {});
    else if (selectedTarget && selectedClaim !== null && ownWire)
      void performAction({
        type: "DUAL_CUT",
        claim: selectedClaim,
        target: selectedTarget,
        ownWire,
      }).catch(() => {});
  };
  return (
    <GamePresentation
      key={`${gameId}:${playerId}`}
      gameId={gameId}
      playerId={playerId}
      model={model}
      order={gameState.players.map((player) => player.id)}
    >
      {(overlay, musicReady) => (
        <GameStage
          model={model}
          musicReady={musicReady}
          lossPhase={lossPhase}
          turnTransition={isTransition ? transition : null}
          mission={missions.find(
            (mission) =>
              mission.id === (room?.selectedMission ?? selectedMission),
          )}
          pendingCut={gameState.pendingCut}
          pendingActorName={
            room?.players.find(
              (player) => player.id === gameState.pendingCut?.actorId,
            )?.nickname
          }
          pendingTargetName={
            room?.players.find(
              (player) =>
                player.id === gameState.pendingCut?.targets[0]?.playerId,
            )?.nickname
          }
          onRevealPending={() =>
            void performAction({ type: "REVEAL_PENDING_CUT" }).catch(() => {})
          }
          overlay={
            isPausedByDisconnect ? (
              <DisconnectPauseOverlay
                key={disconnectedPlayers
                  .map((p) => `${p.playerId}:${p.reconnectDeadline}`)
                  .join("|")}
                disconnectedPlayers={disconnectedPlayers}
                onTimeoutReached={() => void fetchRoom()}
              />
            ) : (
              overlay
            )
          }
          mode={currentMode}
          selectedClaim={selectedClaim}
          showClaims={
            !gameState.pendingCut &&
            !isPausedByDisconnect &&
            !isTransition &&
            (gameState.status === "setup"
              ? !!selectedOwnWire
              : currentMode === "solo"
                ? !!legal.soloClaims?.length
                : currentMode === "detector"
                  ? selectedDetectorSlots.length === 2
                  : !!selectedTarget)
          }
          canConfirm={canConfirm}
          busy={isLoading || isPausedByDisconnect || isTransition}
          outcome={actionOutcome}
          hasError={!!error}
          onTile={onTile}
          onMode={changeMode}
          onDismissClaims={() => changeMode("dual")}
          onClaim={(claim) => {
            selectClaim(claim);
            selectOwnWire(null);
          }}
          onConfirm={onConfirm}
          onReveal={() => {
            if (!isPausedByDisconnect && legal.revealRed)
              void performAction({ type: "REVEAL_RED" }).catch(() => {});
          }}
          onExit={() => returnToRoom()}
          onLeaveRoom={async () => {
            await leaveRoom();
            return useGameStore.getState().screen === "lobby";
          }}
          onClearError={clearError}
        />
      )}
    </GamePresentation>
  );
}
