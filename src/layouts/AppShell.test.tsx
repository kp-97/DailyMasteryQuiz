import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as profilesApi from "../api/profiles";
import * as tauriApi from "../api/tauri";
import { StudentProfileProvider } from "../context/StudentProfileContext";
import { AppShell } from "./AppShell";

function renderAppShell(initialPath = "/student") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <StudentProfileProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/student" element={<div>Student View</div>} />
            <Route path="/educator" element={<div>Educator View</div>} />
          </Route>
        </Routes>
      </StudentProfileProvider>
    </MemoryRouter>
  );
}

describe("AppShell header layout", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    vi.spyOn(tauriApi, "healthCheck").mockResolvedValue({
      status: "ok",
      version: "0.1.2",
    });
    vi.spyOn(profilesApi, "listProfiles").mockResolvedValue([
      {
        id: "student-1",
        name: "Al",
        role: "student",
        createdAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "student-2",
        name: "Alexandria Bartholomew-Montgomery",
        role: "student",
        createdAt: "2026-01-02T00:00:00Z",
      },
    ]);
  });

  it("uses a symmetric 3-column grid so the Mode Switcher stays centered when switching modes", async () => {
    const user = userEvent.setup();
    renderAppShell("/student");

    const headerBar = screen.getByTestId("app-header-bar");
    const modeSwitcher = screen.getByRole("navigation", { name: "Mode Switcher" });

    expect(headerBar).toHaveClass("grid", "grid-cols-[1fr_auto_1fr]", "items-center", "gap-4");
    expect(headerBar.children).toHaveLength(3);

    const [brandSlot, centerSlot, rightSlot] = Array.from(headerBar.children);
    expect(brandSlot).toHaveClass("justify-self-start", "min-w-0");
    expect(centerSlot).toBe(modeSwitcher);
    expect(centerSlot).toHaveClass("justify-self-center", "shrink-0");
    expect(rightSlot).toHaveClass("justify-self-end", "min-w-0", "max-w-full");

    await waitFor(() => {
      expect(screen.getByTestId("backend-health-status")).toHaveTextContent("v0.1.2");
    });

    // Student Mode mounts ProfileSwitcher inside the right grid column.
    expect(screen.getByTestId("profile-selector-slot")).toBeInTheDocument();
    expect(rightSlot).toContainElement(screen.getByTestId("profile-selector-slot"));

    // Switch to Educator Mode: ProfileSwitcher unmounts, grid structure & center slot stay unchanged.
    await user.click(screen.getByRole("link", { name: /Educator Mode/i }));

    expect(screen.getByText("Educator View")).toBeInTheDocument();
    expect(screen.queryByTestId("profile-selector-slot")).not.toBeInTheDocument();
    expect(headerBar).toHaveClass("grid", "grid-cols-[1fr_auto_1fr]");
    expect(headerBar.children).toHaveLength(3);
    expect(headerBar.children[1]).toBe(modeSwitcher);
    expect(modeSwitcher).toHaveClass("justify-self-center", "shrink-0");

    // Switch back to Student Mode: ProfileSwitcher remounts without altering the center slot.
    await user.click(screen.getByRole("link", { name: /Student Mode/i }));

    expect(screen.getByText("Student View")).toBeInTheDocument();
    expect(screen.getByTestId("profile-selector-slot")).toBeInTheDocument();
    expect(headerBar.children[1]).toBe(modeSwitcher);
    expect(modeSwitcher).toHaveClass("justify-self-center", "shrink-0");
  });

  it("keeps the Mode Switcher centered and truncates long student profile names cleanly", async () => {
    const user = userEvent.setup();
    renderAppShell("/student");

    const headerBar = screen.getByTestId("app-header-bar");
    const modeSwitcher = screen.getByRole("navigation", { name: "Mode Switcher" });

    await waitFor(() => {
      expect(screen.getByTestId("profile-selector-slot")).toHaveTextContent("Al");
    });

    await user.click(screen.getByRole("button", { name: "Switch student profile" }));
    await user.click(
      screen.getByRole("button", { name: "Alexandria Bartholomew-Montgomery" })
    );

    const profileSlot = screen.getByTestId("profile-selector-slot");
    expect(profileSlot).toHaveClass("min-w-0");
    expect(profileSlot).toHaveTextContent("Alexandria Bartholomew-Montgomery");
    expect(screen.getByText("Alexandria Bartholomew-Montgomery")).toHaveClass(
      "truncate",
      "min-w-0",
      "max-w-[140px]"
    );
    expect(headerBar).toHaveClass("grid", "grid-cols-[1fr_auto_1fr]");
    expect(headerBar.children[1]).toBe(modeSwitcher);
  });
});
