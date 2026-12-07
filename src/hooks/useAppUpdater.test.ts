import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as updaterApi from "../api/updater";
import {
  STARTUP_UPDATE_CHECK_DELAY_MS,
  UPDATE_POLL_INTERVAL_MS,
  useAppUpdater,
} from "./useAppUpdater";

function makeUpdate(version: string): updaterApi.AppUpdateInfo {
  return {
    version,
    currentVersion: "0.1.2",
    date: "2026-12-07",
    body: `Release notes for v${version}`,
    downloadAndInstall: vi.fn().mockResolvedValue(undefined),
  };
}

describe("useAppUpdater", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs a silent startup check shortly after mount and never auto-installs", async () => {
    const update = makeUpdate("0.2.0");
    const checkSpy = vi
      .spyOn(updaterApi, "checkForAppUpdate")
      .mockResolvedValue(update);
    const relaunchSpy = vi
      .spyOn(updaterApi, "relaunchApp")
      .mockResolvedValue(undefined);

    const { result } = renderHook(() => useAppUpdater());

    expect(checkSpy).not.toHaveBeenCalled();
    expect(result.current.availableUpdate).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTUP_UPDATE_CHECK_DELAY_MS);
    });

    expect(checkSpy).toHaveBeenCalledTimes(1);
    expect(result.current.availableUpdate).toEqual(update);
    expect(update.downloadAndInstall).not.toHaveBeenCalled();
    expect(relaunchSpy).not.toHaveBeenCalled();
  });

  it("polls for updates on a 24-hour interval", async () => {
    const firstUpdate = makeUpdate("0.2.0");
    const secondUpdate = makeUpdate("0.3.0");
    const checkSpy = vi
      .spyOn(updaterApi, "checkForAppUpdate")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(firstUpdate)
      .mockResolvedValueOnce(secondUpdate);

    const { result } = renderHook(() => useAppUpdater());

    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTUP_UPDATE_CHECK_DELAY_MS);
    });
    expect(checkSpy).toHaveBeenCalledTimes(1);
    expect(result.current.availableUpdate).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(UPDATE_POLL_INTERVAL_MS);
    });
    expect(checkSpy).toHaveBeenCalledTimes(2);
    expect(result.current.availableUpdate).toEqual(firstUpdate);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(UPDATE_POLL_INTERVAL_MS);
    });
    expect(checkSpy).toHaveBeenCalledTimes(3);
    expect(result.current.availableUpdate).toEqual(secondUpdate);
  });

  it("silently ignores offline/network errors during background checks", async () => {
    const update = makeUpdate("0.2.0");
    const checkSpy = vi
      .spyOn(updaterApi, "checkForAppUpdate")
      .mockRejectedValueOnce(new Error("Network offline"))
      .mockResolvedValueOnce(update)
      .mockRejectedValueOnce(new Error("DNS failure"));

    const { result } = renderHook(() => useAppUpdater());

    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTUP_UPDATE_CHECK_DELAY_MS);
    });
    expect(checkSpy).toHaveBeenCalledTimes(1);
    expect(result.current.availableUpdate).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(UPDATE_POLL_INTERVAL_MS);
    });
    expect(checkSpy).toHaveBeenCalledTimes(2);
    expect(result.current.availableUpdate).toEqual(update);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(UPDATE_POLL_INTERVAL_MS);
    });
    expect(checkSpy).toHaveBeenCalledTimes(3);
    expect(result.current.availableUpdate).toEqual(update);
  });

  it("cleans up startup and polling timers on unmount", async () => {
    const checkSpy = vi
      .spyOn(updaterApi, "checkForAppUpdate")
      .mockResolvedValue(null);

    const { unmount } = renderHook(() => useAppUpdater());
    unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(
        STARTUP_UPDATE_CHECK_DELAY_MS + UPDATE_POLL_INTERVAL_MS * 2
      );
    });

    expect(checkSpy).not.toHaveBeenCalled();
  });
});
