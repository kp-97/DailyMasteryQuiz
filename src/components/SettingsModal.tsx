import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  Settings,
  X,
} from "lucide-react";
import {
  checkForAppUpdate,
  getAppVersion,
  relaunchApp,
  type AppUpdateInfo,
  type AppUpdateProgress,
} from "../api/updater";

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  fallbackVersion?: string;
  availableUpdate?: AppUpdateInfo | null;
  onUpdateDetected?: (update: AppUpdateInfo | null) => void;
}

type UpdateState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "up-to-date" }
  | { status: "available"; update: AppUpdateInfo }
  | { status: "downloading"; update: AppUpdateInfo; progress: AppUpdateProgress }
  | { status: "relaunching"; version: string }
  | { status: "error"; message: string };

function formatError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  if (typeof err === "string" && err.trim()) {
    return err;
  }
  return fallback;
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SettingsModal({
  isOpen,
  onClose,
  fallbackVersion,
  availableUpdate = null,
  onUpdateDetected,
}: SettingsModalProps) {
  const [currentVersion, setCurrentVersion] = useState<string | null>(
    fallbackVersion ?? null
  );
  const [updateState, setUpdateState] = useState<UpdateState>(() =>
    availableUpdate
      ? { status: "available", update: availableUpdate }
      : { status: "idle" }
  );

  useEffect(() => {
    if (availableUpdate) {
      setUpdateState((prev) => {
        if (
          prev.status === "checking" ||
          prev.status === "downloading" ||
          prev.status === "relaunching"
        ) {
          return prev;
        }
        return { status: "available", update: availableUpdate };
      });
    } else {
      setUpdateState((prev) =>
        prev.status === "available" ? { status: "idle" } : prev
      );
    }
  }, [availableUpdate, isOpen]);

  const isBusy =
    updateState.status === "checking" ||
    updateState.status === "downloading" ||
    updateState.status === "relaunching";

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    getAppVersion()
      .then((version) => {
        if (active) {
          setCurrentVersion(version);
        }
      })
      .catch(() => {
        if (active && fallbackVersion) {
          setCurrentVersion(fallbackVersion);
        }
      });

    return () => {
      active = false;
    };
  }, [isOpen, fallbackVersion]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBusy) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isBusy, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleCheckForUpdates = async () => {
    setUpdateState({ status: "checking" });
    try {
      const update = await checkForAppUpdate();
      if (update) {
        setUpdateState({ status: "available", update });
        onUpdateDetected?.(update);
      } else {
        setUpdateState({ status: "up-to-date" });
        onUpdateDetected?.(null);
      }
    } catch (err: unknown) {
      setUpdateState({
        status: "error",
        message: formatError(err, "Unable to check for updates right now."),
      });
    }
  };

  const handleInstallUpdate = async (update: AppUpdateInfo) => {
    setUpdateState({
      status: "downloading",
      update,
      progress: { downloadedBytes: 0, totalBytes: null, percent: null },
    });

    try {
      await update.downloadAndInstall((progress) => {
        setUpdateState({
          status: "downloading",
          update,
          progress,
        });
      });

      setUpdateState({ status: "relaunching", version: update.version });
      await relaunchApp();
    } catch (err: unknown) {
      setUpdateState({
        status: "error",
        message: formatError(err, "Failed to download and install the update."),
      });
    }
  };

  const displayVersion = currentVersion ?? fallbackVersion ?? "unknown";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Settings className="h-4 w-4" />
            </div>
            <h2
              id="settings-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              Settings
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 px-6 py-5">
          <section aria-labelledby="app-updates-heading" className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3
                  id="app-updates-heading"
                  className="text-sm font-semibold text-slate-900"
                >
                  App Updates
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Current version:{" "}
                  <span
                    data-testid="settings-current-version"
                    className="font-medium text-slate-700"
                  >
                    v{displayVersion}
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={handleCheckForUpdates}
                disabled={isBusy}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {updateState.status === "checking" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                    Checking...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4" />
                    Check for Updates
                  </>
                )}
              </button>
            </div>

            {updateState.status === "idle" && (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                Check GitHub Releases for the latest signed version of Daily Mastery
                Quiz.
              </p>
            )}

            {updateState.status === "up-to-date" && (
              <div
                role="status"
                className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>You&apos;re up to date (v{displayVersion}).</span>
              </div>
            )}

            {updateState.status === "available" && (
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-indigo-950">
                      Update available: v{updateState.update.version}
                    </p>
                    {updateState.update.date && (
                      <p className="mt-0.5 text-xs text-indigo-700">
                        Released {updateState.update.date}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleInstallUpdate(updateState.update)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
                  >
                    <Download className="h-4 w-4" />
                    Download &amp; Install
                  </button>
                </div>

                {updateState.update.body && (
                  <div className="max-h-36 overflow-y-auto rounded-lg border border-indigo-100 bg-white/80 p-3 text-xs whitespace-pre-wrap text-slate-700">
                    {updateState.update.body}
                  </div>
                )}
              </div>
            )}

            {updateState.status === "downloading" && (
              <div
                role="status"
                className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4"
              >
                <div className="flex items-center justify-between text-sm font-medium text-indigo-950">
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                    Downloading v{updateState.update.version}...
                  </span>
                  <span className="text-xs text-indigo-700">
                    {updateState.progress.percent !== null
                      ? `${updateState.progress.percent}%`
                      : formatMegabytes(updateState.progress.downloadedBytes)}
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={updateState.progress.percent ?? undefined}
                  className="h-2 w-full overflow-hidden rounded-full bg-indigo-100"
                >
                  <div
                    className={`h-full rounded-full bg-indigo-600 transition-all ${
                      updateState.progress.percent === null ? "w-1/2 animate-pulse" : ""
                    }`}
                    style={
                      updateState.progress.percent !== null
                        ? { width: `${updateState.progress.percent}%` }
                        : undefined
                    }
                  />
                </div>
              </div>
            )}

            {updateState.status === "relaunching" && (
              <div
                role="status"
                className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
              >
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-600" />
                <span>
                  Installed v{updateState.version}. Restarting Daily Mastery Quiz...
                </span>
              </div>
            )}

            {updateState.status === "error" && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{updateState.message}</span>
              </div>
            )}
          </section>
        </div>

        <div className="flex items-center justify-end border-t border-slate-100 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
