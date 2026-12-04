import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as sessionsApi from "../../api/sessions";
import type { SessionSummary } from "../../api/sessions";
import { SessionSummaryPage } from "./SessionSummaryPage";

vi.mock("../../api/sessions", () => ({
  completeSession: vi.fn(),
}));

const mockedApi = vi.mocked(sessionsApi);

const SAMPLE_SUMMARY: SessionSummary = {
  sessionId: "sess-1",
  quizId: "quiz-1",
  quizTitle: "Cell Biology",
  mode: "daily",
  totalQuestions: 5,
  correctCount: 4,
  newlyMasteredCount: 2,
  masteredCount: 6,
  poolTotal: 10,
  remainingActiveCount: 4,
  currentStreak: 3,
};

describe("SessionSummaryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders summary passed via router state with Practice Again, Review Mastered, and Dashboard links", () => {
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/student/sessions/sess-1/summary",
            state: { summary: SAMPLE_SUMMARY },
          },
        ]}
      >
        <Routes>
          <Route
            path="/student/sessions/:sessionId/summary"
            element={<SessionSummaryPage />}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Cell Biology")).toBeInTheDocument();
    expect(screen.getByText("4 / 5")).toBeInTheDocument();
    expect(screen.getByText("80% accuracy")).toBeInTheDocument();
    expect(screen.getByText("6 / 10 mastered (60%)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Practice Again/i })).toHaveAttribute(
      "href",
      "/student/quizzes/quiz-1/run?mode=practice"
    );
    expect(screen.getByRole("link", { name: /Review Mastered/i })).toHaveAttribute(
      "href",
      "/student/quizzes/quiz-1/run?mode=review_mastered"
    );
    expect(screen.getByRole("link", { name: /Back to Dashboard/i })).toHaveAttribute(
      "href",
      "/student"
    );
    expect(mockedApi.completeSession).not.toHaveBeenCalled();
  });

  it("fetches summary via completeSession when navigated directly without state", async () => {
    mockedApi.completeSession.mockResolvedValue({
      ...SAMPLE_SUMMARY,
      masteredCount: 10,
      remainingActiveCount: 0,
    });

    render(
      <MemoryRouter initialEntries={["/student/sessions/sess-1/summary"]}>
        <Routes>
          <Route
            path="/student/sessions/:sessionId/summary"
            element={<SessionSummaryPage />}
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("10 / 10 mastered (100%)")).toBeInTheDocument();
    });
    expect(mockedApi.completeSession).toHaveBeenCalledWith("sess-1");
    expect(screen.queryByRole("link", { name: /Practice Again/i })).not.toBeInTheDocument();
  });
});
