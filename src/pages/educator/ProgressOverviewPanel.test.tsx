import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as progressApi from "../../api/progress";
import type { EducatorProgressOverview } from "../../api/progress";
import { ProgressOverviewPanel } from "./ProgressOverviewPanel";

vi.mock("../../api/progress", () => ({
  getEducatorProgressOverview: vi.fn(),
}));

const mockedProgressApi = vi.mocked(progressApi);

function makeOverview(
  overrides: Partial<EducatorProgressOverview> = {}
): EducatorProgressOverview {
  return {
    quizId: "quiz-1",
    quizTitle: "Cell Biology",
    totalQuestions: 10,
    students: [
      {
        studentId: "stu-1",
        studentName: "Alice",
        masteredCount: 7,
        totalQuestions: 10,
        totalAttempts: 15,
        totalCorrect: 13,
        overallAccuracyPct: 86.7,
        currentStreak: 4,
        lastPracticedAt: "2026-05-10T14:30:00Z",
      },
      {
        studentId: "stu-2",
        studentName: "Bob",
        masteredCount: 0,
        totalQuestions: 10,
        totalAttempts: 0,
        totalCorrect: 0,
        overallAccuracyPct: 0,
        currentStreak: 0,
        lastPracticedAt: null,
      },
    ],
    mostMissedQuestions: [
      {
        questionId: "q-1",
        promptText: "Which phase of mitosis aligns chromosomes at the equator?",
        totalAttempts: 8,
        incorrectCount: 5,
        accuracyPct: 37.5,
      },
      {
        questionId: "q-2",
        promptText: "Which organelle synthesizes lipids?",
        totalAttempts: 4,
        incorrectCount: 2,
        accuracyPct: 50,
      },
    ],
    ...overrides,
  };
}

describe("ProgressOverviewPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders student progress table and most-missed questions", async () => {
    mockedProgressApi.getEducatorProgressOverview.mockResolvedValue(
      makeOverview()
    );

    render(<ProgressOverviewPanel quizId="quiz-1" />);

    expect(
      screen.getByText(/loading progress overview/i)
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Alice")).toBeInTheDocument();
    });

    expect(mockedProgressApi.getEducatorProgressOverview).toHaveBeenCalledWith(
      "quiz-1"
    );

    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row");
    // Header + 2 student rows
    expect(rows).toHaveLength(3);

    const aliceRow = rows[1];
    expect(within(aliceRow).getByText("Alice")).toBeInTheDocument();
    expect(within(aliceRow).getByText("7 / 10")).toBeInTheDocument();
    expect(within(aliceRow).getByText("86.7%")).toBeInTheDocument();
    expect(within(aliceRow).getByText("(13/15)")).toBeInTheDocument();
    expect(within(aliceRow).getByText("4 days")).toBeInTheDocument();
    expect(within(aliceRow).queryByText("Never")).not.toBeInTheDocument();

    const bobRow = rows[2];
    expect(within(bobRow).getByText("Bob")).toBeInTheDocument();
    expect(within(bobRow).getByText("0 / 10")).toBeInTheDocument();
    expect(within(bobRow).getByText("No attempts")).toBeInTheDocument();
    expect(within(bobRow).getByText("0 days")).toBeInTheDocument();
    expect(within(bobRow).getByText("Never")).toBeInTheDocument();

    // Most-missed questions section
    expect(
      screen.getByText(
        "Which phase of mitosis aligns chromosomes at the equator?"
      )
    ).toBeInTheDocument();
    expect(screen.getByText("5 missed of 8")).toBeInTheDocument();
    expect(screen.getByText("37.5% accuracy")).toBeInTheDocument();

    expect(
      screen.getByText("Which organelle synthesizes lipids?")
    ).toBeInTheDocument();
    expect(screen.getByText("2 missed of 4")).toBeInTheDocument();
    expect(screen.getByText("50% accuracy")).toBeInTheDocument();
  });

  it("renders empty states when there are no students and no missed questions", async () => {
    mockedProgressApi.getEducatorProgressOverview.mockResolvedValue(
      makeOverview({
        students: [],
        mostMissedQuestions: [],
      })
    );

    render(<ProgressOverviewPanel quizId="quiz-1" />);

    await waitFor(() => {
      expect(screen.getByText(/no student profiles yet/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/no missed questions yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("renders an error state and retries when requested", async () => {
    const user = userEvent.setup();
    mockedProgressApi.getEducatorProgressOverview
      .mockRejectedValueOnce(new Error("Database unavailable"))
      .mockResolvedValueOnce(makeOverview({ mostMissedQuestions: [] }));

    render(<ProgressOverviewPanel quizId="quiz-1" />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Database unavailable"
      );
    });

    await user.click(screen.getByRole("button", { name: /retry/i }));

    await waitFor(() => {
      expect(screen.getByText("Alice")).toBeInTheDocument();
    });
    expect(mockedProgressApi.getEducatorProgressOverview).toHaveBeenCalledTimes(
      2
    );
  });
});
