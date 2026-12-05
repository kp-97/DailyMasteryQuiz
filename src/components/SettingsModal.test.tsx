import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as updaterApi from "../api/updater";
import { SettingsModal } from "./SettingsModal";

describe("SettingsModal", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(updaterApi, "getAppVersion").mockResolvedValue("0.1.1");
  });

  it("displays the current version and shows up-to-date when no update exists", async () => {
    const user = userEvent.setup();
    vi.spyOn(updaterApi, "checkForAppUpdate").mockResolvedValue(null);

    render(<SettingsModal isOpen onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId("settings-current-version")).toHaveTextContent("v0.1.1");
    });

    await user.click(screen.getByRole("button", { name: /Check for Updates/i }));

    await waitFor(() => {
      expect(screen.getByText(/You're up to date \(v0\.1\.1\)/i)).toBeInTheDocument();
    });
  });

  it("shows available update details and downloads, installs, and relaunches", async () => {
    const user = userEvent.setup();
    const downloadAndInstall = vi.fn(
      async (onProgress?: (progress: updaterApi.AppUpdateProgress) => void) => {
        onProgress?.({ downloadedBytes: 512_000, totalBytes: 1_024_000, percent: 50 });
        onProgress?.({ downloadedBytes: 1_024_000, totalBytes: 1_024_000, percent: 100 });
      }
    );
    const relaunchSpy = vi.spyOn(updaterApi, "relaunchApp").mockResolvedValue();

    vi.spyOn(updaterApi, "checkForAppUpdate").mockResolvedValue({
      version: "0.2.0",
      currentVersion: "0.1.1",
      date: "2026-12-06",
      body: "Added in-app updates.",
      downloadAndInstall,
    });

    render(<SettingsModal isOpen onClose={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /Check for Updates/i }));

    await waitFor(() => {
      expect(screen.getByText(/Update available: v0\.2\.0/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Added in-app updates\./i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Download & Install/i }));

    await waitFor(() => {
      expect(downloadAndInstall).toHaveBeenCalledTimes(1);
      expect(relaunchSpy).toHaveBeenCalledTimes(1);
    });
    expect(
      screen.getByText(/Installed v0\.2\.0\. Restarting Daily Mastery Quiz/i)
    ).toBeInTheDocument();
  });

  it("displays an error alert when checking for updates fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(updaterApi, "checkForAppUpdate").mockRejectedValue(
      new Error("Network offline")
    );

    render(<SettingsModal isOpen onClose={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /Check for Updates/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Network offline");
    });
  });
});
