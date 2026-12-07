import { useEffect, useState } from "react";
import { checkForAppUpdate, type AppUpdateInfo } from "../api/updater";

export const STARTUP_UPDATE_CHECK_DELAY_MS = 3_000;
export const UPDATE_POLL_INTERVAL_MS = 24 * 60 * 60 * 1_000;

export interface UseAppUpdaterOptions {
  startupDelayMs?: number;
  pollIntervalMs?: number;
}

export interface UseAppUpdaterResult {
  availableUpdate: AppUpdateInfo | null;
  setAvailableUpdate: (update: AppUpdateInfo | null) => void;
}

export function useAppUpdater(
  options: UseAppUpdaterOptions = {}
): UseAppUpdaterResult {
  const {
    startupDelayMs = STARTUP_UPDATE_CHECK_DELAY_MS,
    pollIntervalMs = UPDATE_POLL_INTERVAL_MS,
  } = options;

  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(
    null
  );

  useEffect(() => {
    let active = true;
    let checking = false;

    const runSilentCheck = async () => {
      if (!active || checking) {
        return;
      }
      checking = true;
      try {
        const update = await checkForAppUpdate();
        if (active) {
          setAvailableUpdate(update);
        }
      } catch {
        // Silently ignore network/offline or updater errors during background checks.
      } finally {
        checking = false;
      }
    };

    const startupTimer = window.setTimeout(() => {
      void runSilentCheck();
    }, startupDelayMs);

    const pollTimer = window.setInterval(() => {
      void runSilentCheck();
    }, pollIntervalMs);

    return () => {
      active = false;
      window.clearTimeout(startupTimer);
      window.clearInterval(pollTimer);
    };
  }, [startupDelayMs, pollIntervalMs]);

  return {
    availableUpdate,
    setAvailableUpdate,
  };
}
