import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AppRoutes } from "./App";
import * as tauriApi from "./api/tauri";

describe("AppShell and mode switching", () => {
  it("defaults to Student Mode and displays backend health status", async () => {
    vi.spyOn(tauriApi, "healthCheck").mockResolvedValue({
      status: "ok",
      version: "0.1.0",
    });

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
    vi.spyOn(tauriApi, "healthCheck").mockResolvedValue({
      status: "ok",
      version: "0.1.0",
    });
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
});
