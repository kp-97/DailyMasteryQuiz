import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "./App";
import * as profilesApi from "./api/profiles";
import * as quizzesApi from "./api/quizzes";
import * as sessionsApi from "./api/sessions";
import * as tauriApi from "./api/tauri";
import * as updaterApi from "./api/updater";
import { STARTUP_UPDATE_CHECK_DELAY_MS } from "./hooks/useAppUpdater";

describe("AppShell and mode switching", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    vi.spyOn(tauriApi, "healthCheck").mockResolvedValue({
      status: "ok",
      version: "0.1.0",
    });
    vi.spyOn(profilesApi, "listProfiles").mockResolvedValue([
      {
        id: "student-1",
        name: "Demo Student",
        role: "student",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.spyOn(quizzesApi, "listQuizzes").mockResolvedValue([]);
    vi.spyOn(sessionsApi, "getStudentDashboard").mockResolvedValue([]);
    vi.spyOn(updaterApi, "getAppVersion").mockResolvedValue("0.1.0");
    vi.spyOn(updaterApi, "checkForAppUpdate").mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("defaults to Student Mode and displays backend health status", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "Student Dashboard" })).toBeInTheDocument();
    expect(screen.getByTestId("profile-selector-slot")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId("backend-health-status")).toHaveTextContent("v0.1.0");
    });
  });

  it("switches to Educator Mode and hides the student profile selector", async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/student"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await user.click(screen.getByRole("link", { name: /Educator Mode/i }));

    expect(screen.getByRole("heading", { name: "Educator Studio" })).toBeInTheDocument();
    expect(screen.queryByTestId("profile-selector-slot")).not.toBeInTheDocument();
  });

  it("opens the Settings modal from the header", async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/student"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await user.click(screen.getByRole("button", { name: /Open Settings/i }));

    expect(screen.getByRole("dialog", { name: /Settings/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Check for Updates/i })).toBeInTheDocument();
  });

  it("shows an update badge on the Settings button after startup check and displays the update in SettingsModal", async () => {
    vi.useFakeTimers();
    const detectedUpdate: updaterApi.AppUpdateInfo = {
      version: "0.2.0",
      currentVersion: "0.1.0",
      date: "2026-12-07",
      body: "Automatic update check notes.",
      downloadAndInstall: vi.fn().mockResolvedValue(undefined),
    };
    const checkSpy = vi
      .spyOn(updaterApi, "checkForAppUpdate")
      .mockResolvedValue(detectedUpdate);

    render(
      <MemoryRouter initialEntries={["/student"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.queryByTestId("settings-update-badge")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Open Settings" })
    ).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTUP_UPDATE_CHECK_DELAY_MS);
    });

    expect(checkSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("settings-update-badge")).toBeInTheDocument();
    const settingsButton = screen.getByRole("button", {
      name: "Settings - Update v0.2.0 available",
    });
    expect(settingsButton).toHaveAttribute(
      "title",
      "Settings - Update v0.2.0 available"
    );

    await act(async () => {
      fireEvent.click(settingsButton);
      await Promise.resolve();
    });

    expect(screen.getByRole("dialog", { name: /Settings/i })).toBeInTheDocument();
    expect(screen.getByText(/Update available: v0\.2\.0/i)).toBeInTheDocument();
    expect(screen.getByText(/Automatic update check notes\./i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Download & Install/i })
    ).toBeInTheDocument();
    expect(checkSpy).toHaveBeenCalledTimes(1);
  });

  it("silently ignores offline errors during startup update check", async () => {
    vi.useFakeTimers();
    vi.spyOn(updaterApi, "checkForAppUpdate").mockRejectedValue(
      new Error("Network offline")
    );

    render(
      <MemoryRouter initialEntries={["/student"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTUP_UPDATE_CHECK_DELAY_MS);
    });

    expect(screen.queryByTestId("settings-update-badge")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("syncs the Settings badge when manual check finds an update and later finds up-to-date", async () => {
    const user = userEvent.setup();
    const detectedUpdate: updaterApi.AppUpdateInfo = {
      version: "0.2.1",
      currentVersion: "0.1.0",
      body: "Manual check update.",
      downloadAndInstall: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(updaterApi, "checkForAppUpdate")
      .mockResolvedValueOnce(detectedUpdate)
      .mockResolvedValueOnce(null);

    render(
      <MemoryRouter initialEntries={["/student"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.queryByTestId("settings-update-badge")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open Settings" }));
    await user.click(screen.getByRole("button", { name: /Check for Updates/i }));

    await waitFor(() => {
      expect(screen.getByText(/Update available: v0\.2\.1/i)).toBeInTheDocument();
    });
    expect(screen.getByTestId("settings-update-badge")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Check for Updates/i }));

    await waitFor(() => {
      expect(screen.getByText(/You're up to date \(v0\.1\.0\)/i)).toBeInTheDocument();
    });
    expect(screen.queryByTestId("settings-update-badge")).not.toBeInTheDocument();
  });
});
