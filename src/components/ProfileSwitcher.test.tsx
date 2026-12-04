import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as profilesApi from "../api/profiles";
import type { Profile } from "../api/profiles";
import {
  ACTIVE_STUDENT_STORAGE_KEY,
  StudentProfileProvider,
} from "../context/StudentProfileContext";
import { ProfileSwitcher } from "./ProfileSwitcher";

vi.mock("../api/profiles", () => ({
  listProfiles: vi.fn(),
  createProfile: vi.fn(),
  deleteProfile: vi.fn(),
}));

const demoStudent: Profile = {
  id: "p-1",
  name: "Demo Student",
  role: "student",
  createdAt: "2026-05-01T00:00:00Z",
};

const aliceProfile: Profile = {
  id: "p-2",
  name: "Alice",
  role: "student",
  createdAt: "2026-05-02T00:00:00Z",
};

const bobProfile: Profile = {
  id: "p-3",
  name: "Bob",
  role: "student",
  createdAt: "2026-05-03T00:00:00Z",
};

function renderSwitcher() {
  return render(
    <StudentProfileProvider>
      <ProfileSwitcher />
    </StudentProfileProvider>
  );
}

describe("ProfileSwitcher", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("renders the active student and restores the last selected profile from localStorage", async () => {
    window.localStorage.setItem(ACTIVE_STUDENT_STORAGE_KEY, aliceProfile.id);
    vi.mocked(profilesApi.listProfiles).mockResolvedValue([
      demoStudent,
      aliceProfile,
    ]);

    renderSwitcher();

    await waitFor(() => {
      expect(screen.getByTestId("profile-selector-slot")).toHaveTextContent(
        "Alice"
      );
    });
  });

  it("switches profiles and persists the selected student ID to localStorage", async () => {
    vi.mocked(profilesApi.listProfiles).mockResolvedValue([
      demoStudent,
      aliceProfile,
    ]);
    const user = userEvent.setup();

    renderSwitcher();

    await waitFor(() => {
      expect(screen.getByTestId("profile-selector-slot")).toHaveTextContent(
        "Demo Student"
      );
    });

    await user.click(
      screen.getByRole("button", { name: "Switch student profile" })
    );
    await user.click(screen.getByRole("button", { name: "Alice" }));

    expect(screen.getByTestId("profile-selector-slot")).toHaveTextContent(
      "Alice"
    );
    expect(window.localStorage.getItem(ACTIVE_STUDENT_STORAGE_KEY)).toBe(
      aliceProfile.id
    );
  });

  it("creates a new student profile inline and selects it", async () => {
    vi.mocked(profilesApi.listProfiles).mockResolvedValue([demoStudent]);
    vi.mocked(profilesApi.createProfile).mockResolvedValue(bobProfile);
    const user = userEvent.setup();

    renderSwitcher();

    await waitFor(() => {
      expect(screen.getByTestId("profile-selector-slot")).toHaveTextContent(
        "Demo Student"
      );
    });

    await user.click(
      screen.getByRole("button", { name: "Switch student profile" })
    );
    await user.type(screen.getByLabelText("New student name"), "Bob");
    await user.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => {
      expect(profilesApi.createProfile).toHaveBeenCalledWith("Bob", "student");
    });

    expect(screen.getByTestId("profile-selector-slot")).toHaveTextContent(
      "Bob"
    );
    expect(window.localStorage.getItem(ACTIVE_STUDENT_STORAGE_KEY)).toBe(
      bobProfile.id
    );
  });

  it("deletes a student profile after inline confirmation and updates active selection", async () => {
    window.localStorage.setItem(ACTIVE_STUDENT_STORAGE_KEY, aliceProfile.id);
    vi.mocked(profilesApi.listProfiles)
      .mockResolvedValueOnce([demoStudent, aliceProfile])
      .mockResolvedValueOnce([demoStudent]);
    vi.mocked(profilesApi.deleteProfile).mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderSwitcher();

    await waitFor(() => {
      expect(screen.getByTestId("profile-selector-slot")).toHaveTextContent(
        "Alice"
      );
    });

    await user.click(
      screen.getByRole("button", { name: "Switch student profile" })
    );
    await user.click(screen.getByRole("button", { name: "Delete Alice" }));
    await user.click(
      screen.getByRole("button", { name: "Confirm delete Alice" })
    );

    await waitFor(() => {
      expect(profilesApi.deleteProfile).toHaveBeenCalledWith(aliceProfile.id);
    });

    await waitFor(() => {
      expect(screen.getByTestId("profile-selector-slot")).toHaveTextContent(
        "Demo Student"
      );
    });
    expect(window.localStorage.getItem(ACTIVE_STUDENT_STORAGE_KEY)).toBe(
      demoStudent.id
    );
    // Delete button for the last remaining profile should be disabled.
    expect(
      screen.getByRole("button", { name: "Delete Demo Student" })
    ).toBeDisabled();
  });
});
