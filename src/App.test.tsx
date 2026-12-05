import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "./App";
import * as profilesApi from "./api/profiles";
import * as quizzesApi from "./api/quizzes";
import * as sessionsApi from "./api/sessions";
import * as tauriApi from "./api/tauri";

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
});
