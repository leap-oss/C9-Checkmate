import { beforeEach, describe, expect, it } from "vitest";
import { useWarRoomStore } from "@/store/warroom-store";
import { getUnfilledRolesForSide } from "@/engine/fearless-rules";

describe("draft history", () => {
  beforeEach(() => {
    useWarRoomStore.setState({
      opponentTeamId: "47363",
      c9Side: "BLUE",
      currentGameNumber: 1,
      seriesFinished: false,
      fearlessLockedChampions: [],
      completedGames: [],
      completedActions: [],
      undoStack: [],
      redoStack: [],
      clockEnabled: false,
      clockSeconds: 28,
      lastActionToast: null,
    });
  });

  it("undoes and redoes a draft action", () => {
    const store = useWarRoomStore.getState();
    store.autoSimulateNextTurn();
    expect(useWarRoomStore.getState().completedActions).toHaveLength(1);

    useWarRoomStore.getState().undo();
    expect(useWarRoomStore.getState().completedActions).toHaveLength(0);
    expect(useWarRoomStore.getState().redoStack).toHaveLength(1);

    useWarRoomStore.getState().redo();
    expect(useWarRoomStore.getState().completedActions).toHaveLength(1);
  });

  it("undoes and redoes a game advance across the game boundary", () => {
    const store = useWarRoomStore.getState();
    store.autoCompleteFullGame();
    expect(useWarRoomStore.getState().completedActions).toHaveLength(20);

    useWarRoomStore.getState().finalizeGameAndAdvanceBo5();
    expect(useWarRoomStore.getState().currentGameNumber).toBe(2);
    expect(useWarRoomStore.getState().completedActions).toHaveLength(0);

    useWarRoomStore.getState().undo();
    expect(useWarRoomStore.getState().currentGameNumber).toBe(1);
    expect(useWarRoomStore.getState().completedActions).toHaveLength(20);

    useWarRoomStore.getState().redo();
    expect(useWarRoomStore.getState().currentGameNumber).toBe(2);
    expect(useWarRoomStore.getState().completedGames).toHaveLength(1);
  });

  it("completes all five drafts, records Game 5, and keeps five role slots filled", () => {
    for (let game = 1; game <= 5; game++) {
      useWarRoomStore.getState().autoCompleteFullGame();
      const beforeFinalize = useWarRoomStore.getState();
      expect(beforeFinalize.currentGameNumber).toBe(game);
      expect(beforeFinalize.completedActions).toHaveLength(20);

      for (const side of ["BLUE", "RED"] as const) {
        const picks = beforeFinalize.completedActions
          .filter((action) => action.side === side && action.action === "PICK")
          .map((action) => action.championId);
        expect(picks).toHaveLength(5);
        expect(getUnfilledRolesForSide(picks)).toEqual([]);
        expect(new Set(picks).size).toBe(5);
      }

      useWarRoomStore.getState().finalizeGameAndAdvanceBo5();
    }

    const finished = useWarRoomStore.getState();
    expect(finished.seriesFinished).toBe(true);
    expect(finished.currentGameNumber).toBe(5);
    expect(finished.completedGames).toHaveLength(5);
    expect(finished.fearlessLockedChampions).toHaveLength(50);

    finished.undo();
    expect(useWarRoomStore.getState().seriesFinished).toBe(false);
    expect(useWarRoomStore.getState().completedGames).toHaveLength(4);
    expect(useWarRoomStore.getState().completedActions).toHaveLength(20);

    useWarRoomStore.getState().redo();
    expect(useWarRoomStore.getState().seriesFinished).toBe(true);
    expect(useWarRoomStore.getState().completedGames).toHaveLength(5);
  });

  it("resets the completed Game 5 draft without clearing earlier games", () => {
    for (let game = 1; game <= 5; game++) {
      useWarRoomStore.getState().autoCompleteFullGame();
      useWarRoomStore.getState().finalizeGameAndAdvanceBo5();
    }

    useWarRoomStore.getState().resetCurrentGameDraft();

    const reset = useWarRoomStore.getState();
    expect(reset.currentGameNumber).toBe(5);
    expect(reset.seriesFinished).toBe(false);
    expect(reset.completedActions).toHaveLength(0);
    expect(reset.completedGames).toHaveLength(4);
    expect(reset.fearlessLockedChampions).toHaveLength(40);

    reset.undo();
    expect(useWarRoomStore.getState().seriesFinished).toBe(true);
    expect(useWarRoomStore.getState().completedGames).toHaveLength(5);
  });

  it("resets the entire series and allows undo", () => {
    for (let game = 1; game <= 5; game++) {
      useWarRoomStore.getState().autoCompleteFullGame();
      useWarRoomStore.getState().finalizeGameAndAdvanceBo5();
    }

    useWarRoomStore.getState().resetFullSeries();

    const reset = useWarRoomStore.getState();
    expect(reset.currentGameNumber).toBe(1);
    expect(reset.seriesFinished).toBe(false);
    expect(reset.completedActions).toHaveLength(0);
    expect(reset.completedGames).toHaveLength(0);
    expect(reset.fearlessLockedChampions).toHaveLength(0);

    reset.undo();
    expect(useWarRoomStore.getState().seriesFinished).toBe(true);
    expect(useWarRoomStore.getState().completedGames).toHaveLength(5);
    expect(useWarRoomStore.getState().fearlessLockedChampions).toHaveLength(50);
  });
});
