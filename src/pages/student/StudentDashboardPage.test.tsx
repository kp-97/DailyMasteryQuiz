import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "../../api/profiles";
import * as sessionsApi from "../../api/sessions";
import type { StudentQuizCard } from "../../api/sessions";
import * as profileContext from "../../context/StudentProfileContext";
import { StudentDashboardPage } from "./StudentDashboardPage";

vi.mock("../../api/sessions", () => ({
  getStudentDashboard: vi.fn(),
  resetQuizMastery: vi.fn(),
  startQuizSession: vi.fn(),
  submitAnswer: vi.fn(),
  completeSession: vi.fn(),
}));

vi.mock("../../context/StudentProfileContext", () => ({
  useStudentProfile: vi.fn(),
}));

const mockedSessionsApi = vi.mocked(sessionsApi);
const mockedUseStudentProfile = vi.mocked(profileContext.useStudentProfile);

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: "student-1",
    name: "Demo Student",
    role: "student",
    createdAt: "2026-05-01T10:00:00Z",
    ...overrides,
  };
}

function makeCard(overrides: Partial<StudentQuizCard> = {}): StudentQuizCard {
  return {
    quizId: "quiz-1",
    title: "Cell Biology",
    description: "Organelles, mitosis, and cellular respiration.",
    totalQuestions: 10,
    masteredCount: 4,
    activeCount: 6,
    dailyQuestionCount: 5,
    masteryRequiredCorrect: 3,
    masteryWindowSize: 4,
    doneToday: false,
    currentStreak: 3,
    ...overrides,
  };
}

function mockProfileState(
  activeProfile: Profile | null,
  loading = false
): void {
  mockedUseStudentProfile.mockReturnValue({
    profiles: activeProfile ? [activeProfile] : [],
    activeProfile,
    loading,
    error: null,
    selectProfile: vi.fn(),
    addProfile: vi.fn(),
    removeProfile: vi.fn(),
    refreshProfiles: vi.fn(),
  });
}

describe("StudentDashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockProfileState(makeProfile());
  });

  it("renders quiz cards with mastery progress bars, streak badges, status pills, and action links", async () => {
    mockedSessionsApi.getStudentDashboard.mockResolvedValue([
      makeCard({
        quizId: "quiz-ready",
        title: "Cell Biology",
        totalQuestions: 10,
        masteredCount: 4,
        activeCount: 6,
        dailyQuestionCount: 5,
        doneToday: false,
        currentStreak: 3,
      }),
      makeCard({
        quizId: "quiz-done",
        title: "Organic Chemistry",
        totalQuestions: 8,
        masteredCount: 2,
        activeCount: 6,
        dailyQuestionCount: 4,
        doneToday: true,
        currentStreak: 5,
      }),
      makeCard({
        quizId: "quiz-mastered",
        title: "Linear Algebra",
        totalQuestions: 6,
        masteredCount: 6,
        activeCount: 0,
        dailyQuestionCount: 3,
        doneToday: true,
        currentStreak: 7,
      }),
      makeCard({
        quizId: "quiz-empty",
        title: "Empty Draft",
        totalQuestions: 0,
        masteredCount: 0,
        activeCount: 0,
        dailyQuestionCount: 5,
        doneToday: false,
        currentStreak: 0,
      }),
    ]);

    render(
      <MemoryRouter>
        <StudentDashboardPage />
      </MemoryRouter>
    );

    expect(
      await screen.findByRole("heading", { name: "Student Dashboard" })
    ).toBeInTheDocument();
    expect(screen.getByText(/Welcome back, Demo Student/i)).toBeInTheDocument();

    // Header summary stats
    expect(screen.getByText("12 / 24 mastered")).toBeInTheDocument();
    expect(screen.getByText("7d best streak")).toBeInTheDocument();

    // Ready for today card
    const readyCard = screen.getByTestId("student-quiz-card-quiz-ready");
    expect(within(readyCard).getByText("Cell Biology")).toBeInTheDocument();
    expect(within(readyCard).getByText("Ready for today")).toBeInTheDocument();
    expect(within(readyCard).getByText("4 / 10 mastered")).toBeInTheDocument();
    expect(within(readyCard).getByText("40%")).toBeInTheDocument();
    expect(
      within(readyCard).getByRole("progressbar", {
        name: "Cell Biology mastery progress",
      })
    ).toHaveAttribute("aria-valuenow", "40");
    expect(within(readyCard).getByText("3d streak")).toBeInTheDocument();
    expect(within(readyCard).getByText("5 / session")).toBeInTheDocument();
    expect(
      within(readyCard).getByRole("link", { name: /Start Daily Quiz/i })
    ).toHaveAttribute("href", "/student/quizzes/quiz-ready/run?mode=daily");
    expect(
      within(readyCard).getByRole("link", { name: /Review Mastered/i })
    ).toHaveAttribute(
      "href",
      "/student/quizzes/quiz-ready/run?mode=review_mastered"
    );

    // Done today card
    const doneCard = screen.getByTestId("student-quiz-card-quiz-done");
    expect(within(doneCard).getByText("Done today")).toBeInTheDocument();
    expect(within(doneCard).getByText("2 / 8 mastered")).toBeInTheDocument();
    expect(within(doneCard).getByText("25%")).toBeInTheDocument();
    expect(within(doneCard).getByText("5d streak")).toBeInTheDocument();
    expect(
      within(doneCard).getByRole("link", { name: /Practice Again/i })
    ).toHaveAttribute("href", "/student/quizzes/quiz-done/run?mode=practice");

    // All Mastered card
    const masteredCard = screen.getByTestId("student-quiz-card-quiz-mastered");
    expect(within(masteredCard).getByText("All Mastered!")).toBeInTheDocument();
    expect(
      within(masteredCard).getByText("6 / 6 mastered")
    ).toBeInTheDocument();
    expect(within(masteredCard).getByText("100%")).toBeInTheDocument();
    expect(
      within(masteredCard).queryByRole("link", {
        name: /Start Daily Quiz|Practice Again/i,
      })
    ).not.toBeInTheDocument();
    expect(
      within(masteredCard).getByRole("link", { name: /Review Mastered/i })
    ).toHaveAttribute(
      "href",
      "/student/quizzes/quiz-mastered/run?mode=review_mastered"
    );

    // No questions yet card
    const emptyCard = screen.getByTestId("student-quiz-card-quiz-empty");
    expect(within(emptyCard).getByText("No questions yet")).toBeInTheDocument();
    expect(
      within(emptyCard).queryByRole("button", { name: /Reset Progress/i })
    ).not.toBeInTheDocument();
  });

  it("renders empty state when no quizzes exist", async () => {
    mockedSessionsApi.getStudentDashboard.mockResolvedValue([]);

    render(
      <MemoryRouter>
        <StudentDashboardPage />
      </MemoryRouter>
    );

    expect(
      await screen.findByText("No quizzes available yet")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Switch to Educator Mode to create your first quiz/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Switch to Educator Mode/i })
    ).toHaveAttribute("href", "/educator");
  });

  it("refetches dashboard when activeProfile changes", async () => {
    const alice = makeProfile({ id: "student-alice", name: "Alice" });
    const bob = makeProfile({ id: "student-bob", name: "Bob" });

    mockProfileState(alice);
    mockedSessionsApi.getStudentDashboard.mockResolvedValueOnce([
      makeCard({
        quizId: "quiz-1",
        title: "Cell Biology",
        masteredCount: 2,
        totalQuestions: 10,
        activeCount: 8,
        currentStreak: 1,
      }),
    ]);

    const { rerender } = render(
      <MemoryRouter>
        <StudentDashboardPage />
      </MemoryRouter>
    );

    const aliceCard = await screen.findByTestId("student-quiz-card-quiz-1");
    expect(within(aliceCard).getByText("2 / 10 mastered")).toBeInTheDocument();
    expect(mockedSessionsApi.getStudentDashboard).toHaveBeenCalledWith(
      "student-alice"
    );

    mockProfileState(bob);
    mockedSessionsApi.getStudentDashboard.mockResolvedValueOnce([
      makeCard({
        quizId: "quiz-1",
        title: "Cell Biology",
        masteredCount: 9,
        totalQuestions: 10,
        activeCount: 1,
        currentStreak: 6,
      }),
    ]);

    rerender(
      <MemoryRouter>
        <StudentDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockedSessionsApi.getStudentDashboard).toHaveBeenCalledWith(
        "student-bob"
      );
    });
    const bobCard = await screen.findByTestId("student-quiz-card-quiz-1");
    expect(
      await within(bobCard).findByText("9 / 10 mastered")
    ).toBeInTheDocument();
    expect(screen.getByText(/Welcome back, Bob/i)).toBeInTheDocument();
    expect(within(bobCard).getByText("6d streak")).toBeInTheDocument();
  });

  it("confirms and executes Reset Progress and refreshes cards", async () => {
    const user = userEvent.setup();
    mockedSessionsApi.getStudentDashboard
      .mockResolvedValueOnce([
        makeCard({
          quizId: "quiz-1",
          title: "Cell Biology",
          totalQuestions: 10,
          masteredCount: 6,
          activeCount: 4,
          doneToday: true,
          currentStreak: 4,
        }),
      ])
      .mockResolvedValueOnce([
        makeCard({
          quizId: "quiz-1",
          title: "Cell Biology",
          totalQuestions: 10,
          masteredCount: 0,
          activeCount: 10,
          doneToday: false,
          currentStreak: 0,
        }),
      ]);
    mockedSessionsApi.resetQuizMastery.mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <StudentDashboardPage />
      </MemoryRouter>
    );

    const card = await screen.findByTestId("student-quiz-card-quiz-1");
    expect(within(card).getByText("6 / 10 mastered")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Reset Progress for Cell Biology" })
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Reset Progress" })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Are you sure you want to reset all mastery progress/i)
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: "Confirm Reset" })
    );

    await waitFor(() => {
      expect(mockedSessionsApi.resetQuizMastery).toHaveBeenCalledWith(
        "student-1",
        "quiz-1"
      );
    });

    await waitFor(() => {
      expect(mockedSessionsApi.getStudentDashboard).toHaveBeenCalledTimes(2);
    });

    const refreshedCard = await screen.findByTestId("student-quiz-card-quiz-1");
    expect(
      await within(refreshedCard).findByText("0 / 10 mastered")
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      within(refreshedCard).getByText("Ready for today")
    ).toBeInTheDocument();
  });
});
