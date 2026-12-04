import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as mediaApi from "../../api/media";
import * as sessionsApi from "../../api/sessions";
import type {
  ActiveSession,
  AnswerFeedback,
  SessionSummary,
} from "../../api/sessions";
import * as profileContext from "../../context/StudentProfileContext";
import { QuizRunnerPage } from "./QuizRunnerPage";

vi.mock("../../api/sessions", () => ({
  getStudentDashboard: vi.fn(),
  startQuizSession: vi.fn(),
  submitAnswer: vi.fn(),
  completeSession: vi.fn(),
  resetQuizMastery: vi.fn(),
}));

vi.mock("../../api/media", () => ({
  ALLOWED_IMAGE_EXTENSIONS: ["png", "jpg", "jpeg", "webp", "svg"],
  importQuestionImage: vi.fn(),
  resolveMediaPath: vi.fn(),
  resolveMediaUrl: vi.fn(),
  pickImageFile: vi.fn(),
}));

vi.mock("../../context/StudentProfileContext", () => ({
  useStudentProfile: vi.fn(),
}));

const mockedSessions = vi.mocked(sessionsApi);
const mockedMedia = vi.mocked(mediaApi);
const mockedProfileContext = vi.mocked(profileContext);

function SummaryRouteProbe() {
  const location = useLocation();
  const state = location.state as { summary?: SessionSummary } | null;
  return (
    <div data-testid="summary-probe">
      <span>Path: {location.pathname}</span>
      <span>Score: {state?.summary?.correctCount ?? "none"}</span>
    </div>
  );
}

function renderRunner(initialEntry = "/student/quizzes/quiz-1/run") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/student" element={<div>Student Dashboard</div>} />
        <Route
          path="/student/quizzes/:quizId/run"
          element={<QuizRunnerPage />}
        />
        <Route
          path="/student/sessions/:sessionId/summary"
          element={<SummaryRouteProbe />}
        />
      </Routes>
    </MemoryRouter>
  );
}

function makeDefaultProfileContext() {
  return {
    profiles: [
      {
        id: "student-1",
        name: "Demo Student",
        role: "student" as const,
        createdAt: "2026-05-01T10:00:00Z",
      },
    ],
    activeProfile: {
      id: "student-1",
      name: "Demo Student",
      role: "student" as const,
      createdAt: "2026-05-01T10:00:00Z",
    },
    loading: false,
    error: null,
    selectProfile: vi.fn(),
    addProfile: vi.fn(),
    removeProfile: vi.fn(),
    refreshProfiles: vi.fn(),
  };
}

describe("QuizRunnerPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedProfileContext.useStudentProfile.mockReturnValue(
      makeDefaultProfileContext()
    );
  });

  it("handles single-choice question flow with correct banner, explanation, and mastery badge", async () => {
    const user = userEvent.setup();
    const session: ActiveSession = {
      sessionId: "sess-1",
      quizId: "quiz-1",
      quizTitle: "Cell Biology",
      mode: "daily",
      questions: [
        {
          id: "q-1",
          questionType: "single_choice",
          promptText: "Which organelle produces ATP?",
          imageFilename: null,
          imageAlt: "",
          options: [
            { id: "opt-1", label: "Mitochondria" },
            { id: "opt-2", label: "Ribosome" },
            { id: "opt-3", label: "Golgi apparatus" },
          ],
          masteryStatus: "active",
          windowCorrect: 2,
          requiredCorrect: 3,
          windowSize: 4,
        },
      ],
    };
    const feedback: AnswerFeedback = {
      isCorrect: true,
      correctOptionIds: ["opt-1"],
      explanation: "Mitochondria generate ATP through oxidative phosphorylation.",
      windowCorrect: 3,
      requiredCorrect: 3,
      windowSize: 4,
      newlyMastered: true,
      status: "mastered",
    };

    mockedSessions.startQuizSession.mockResolvedValue(session);
    mockedSessions.submitAnswer.mockResolvedValue(feedback);

    renderRunner("/student/quizzes/quiz-1/run");

    expect(await screen.findByText("Cell Biology")).toBeInTheDocument();
    expect(mockedSessions.startQuizSession).toHaveBeenCalledWith(
      "student-1",
      "quiz-1",
      "daily"
    );
    expect(screen.getByText("Daily Quiz")).toBeInTheDocument();
    expect(screen.getByText("Question 1 of 1")).toBeInTheDocument();
    expect(screen.getByText("Choose one")).toBeInTheDocument();

    const submitButton = screen.getByRole("button", { name: /Submit Answer/i });
    expect(submitButton).toBeDisabled();

    await user.click(screen.getByTestId("option-opt-1"));
    expect(submitButton).toBeEnabled();

    await user.click(submitButton);

    expect(mockedSessions.submitAnswer).toHaveBeenCalledWith(
      "sess-1",
      "q-1",
      ["opt-1"]
    );
    expect(await screen.findByText("Correct!")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Mitochondria generate ATP through oxidative phosphorylation."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText("Mastered! Graduated from daily pool")
    ).toBeInTheDocument();
    expect(screen.getByTestId("option-opt-1")).toBeDisabled();
  });

  it("handles multi-select flow, advances questions, completes session, and navigates to summary", async () => {
    const user = userEvent.setup();
    const session: ActiveSession = {
      sessionId: "sess-multi",
      quizId: "quiz-1",
      quizTitle: "Number Theory",
      mode: "practice",
      questions: [
        {
          id: "q-1",
          questionType: "multi_select",
          promptText: "Select all prime numbers.",
          imageFilename: null,
          imageAlt: "",
          options: [
            { id: "o-2", label: "2" },
            { id: "o-3", label: "3" },
            { id: "o-4", label: "4" },
          ],
          masteryStatus: "active",
          windowCorrect: 0,
          requiredCorrect: 3,
          windowSize: 4,
        },
        {
          id: "q-2",
          questionType: "true_false",
          promptText: "1 is a prime number.",
          imageFilename: null,
          imageAlt: "",
          options: [
            { id: "tf-t", label: "True" },
            { id: "tf-f", label: "False" },
          ],
          masteryStatus: "active",
          windowCorrect: 1,
          requiredCorrect: 3,
          windowSize: 4,
        },
      ],
    };

    const feedbackQ1: AnswerFeedback = {
      isCorrect: true,
      correctOptionIds: ["o-2", "o-3"],
      explanation: "2 and 3 are prime; 4 is composite.",
      windowCorrect: 1,
      requiredCorrect: 3,
      windowSize: 4,
      newlyMastered: false,
      status: "active",
    };

    const feedbackQ2: AnswerFeedback = {
      isCorrect: false,
      correctOptionIds: ["tf-f"],
      explanation: "By definition, prime numbers are greater than 1.",
      windowCorrect: 1,
      requiredCorrect: 3,
      windowSize: 4,
      newlyMastered: false,
      status: "active",
    };

    const summary: SessionSummary = {
      sessionId: "sess-multi",
      quizId: "quiz-1",
      quizTitle: "Number Theory",
      mode: "practice",
      totalQuestions: 2,
      correctCount: 1,
      newlyMasteredCount: 0,
      masteredCount: 2,
      poolTotal: 5,
      remainingActiveCount: 3,
      currentStreak: 4,
    };

    mockedSessions.startQuizSession.mockResolvedValue(session);
    mockedSessions.submitAnswer
      .mockResolvedValueOnce(feedbackQ1)
      .mockResolvedValueOnce(feedbackQ2);
    mockedSessions.completeSession.mockResolvedValue(summary);

    renderRunner("/student/quizzes/quiz-1/run?mode=practice");

    expect(await screen.findByText("Number Theory")).toBeInTheDocument();
    expect(mockedSessions.startQuizSession).toHaveBeenCalledWith(
      "student-1",
      "quiz-1",
      "practice"
    );
    expect(screen.getByText("Extra Practice")).toBeInTheDocument();
    expect(screen.getByText("Select all that apply")).toBeInTheDocument();
    expect(screen.getByText("Question 1 of 2")).toBeInTheDocument();

    // Select two options
    await user.click(screen.getByTestId("option-o-2"));
    await user.click(screen.getByTestId("option-o-3"));
    await user.click(screen.getByRole("button", { name: /Submit Answer/i }));

    expect(mockedSessions.submitAnswer).toHaveBeenNthCalledWith(
      1,
      "sess-multi",
      "q-1",
      ["o-2", "o-3"]
    );
    expect(
      await screen.findByText(
        "Mastery progress: 1 / 3 correct in last 4 tries"
      )
    ).toBeInTheDocument();

    // Advance to second question
    await user.click(screen.getByRole("button", { name: /Next Question/i }));

    expect(screen.getByText("Question 2 of 2")).toBeInTheDocument();
    expect(screen.getByText("1 is a prime number.")).toBeInTheDocument();

    await user.click(screen.getByTestId("option-tf-t"));
    await user.click(screen.getByRole("button", { name: /Submit Answer/i }));

    expect(await screen.findByText("Incorrect")).toBeInTheDocument();

    // Finish session
    await user.click(
      screen.getByRole("button", { name: /Finish & View Summary/i })
    );

    expect(mockedSessions.completeSession).toHaveBeenCalledWith("sess-multi");
    const probe = await screen.findByTestId("summary-probe");
    expect(probe).toHaveTextContent(
      "Path: /student/sessions/sess-multi/summary"
    );
    expect(probe).toHaveTextContent("Score: 1");
  });

  it("renders diagram image and opens/closes ImageLightbox via click and Escape", async () => {
    const user = userEvent.setup();
    const session: ActiveSession = {
      sessionId: "sess-img",
      quizId: "quiz-1",
      quizTitle: "Anatomy",
      mode: "daily",
      questions: [
        {
          id: "q-img",
          questionType: "single_choice",
          promptText: "Identify the highlighted chamber.",
          imageFilename: "heart.png",
          imageAlt: "Diagram of the human heart",
          options: [
            { id: "opt-a", label: "Left ventricle" },
            { id: "opt-b", label: "Right atrium" },
          ],
          masteryStatus: "active",
          windowCorrect: 0,
          requiredCorrect: 3,
          windowSize: 4,
        },
      ],
    };

    mockedSessions.startQuizSession.mockResolvedValue(session);
    mockedMedia.resolveMediaUrl.mockResolvedValue("asset://localhost/heart.png");

    renderRunner("/student/quizzes/quiz-1/run");

    const thumbnail = await screen.findByAltText("Diagram of the human heart");
    expect(thumbnail).toHaveAttribute("src", "asset://localhost/heart.png");
    expect(screen.getByText("Click to enlarge")).toBeInTheDocument();

    // Open lightbox
    await user.click(thumbnail);

    const dialog = screen.getByRole("dialog", {
      name: "Diagram of the human heart",
    });
    expect(dialog).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Close diagram preview" })
    ).toBeInTheDocument();

    // Close via Escape
    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("supports keyboard shortcuts (1 + Enter) to select and submit an answer", async () => {
    const user = userEvent.setup();
    const session: ActiveSession = {
      sessionId: "sess-kb",
      quizId: "quiz-1",
      quizTitle: "Keyboard Quiz",
      mode: "daily",
      questions: [
        {
          id: "q-kb",
          questionType: "single_choice",
          promptText: "What is 2 + 2?",
          imageFilename: null,
          imageAlt: "",
          options: [
            { id: "opt-1", label: "4" },
            { id: "opt-2", label: "5" },
          ],
          masteryStatus: "active",
          windowCorrect: 0,
          requiredCorrect: 3,
          windowSize: 4,
        },
      ],
    };
    const feedback: AnswerFeedback = {
      isCorrect: true,
      correctOptionIds: ["opt-1"],
      explanation: "2 + 2 equals 4.",
      windowCorrect: 1,
      requiredCorrect: 3,
      windowSize: 4,
      newlyMastered: false,
      status: "active",
    };

    mockedSessions.startQuizSession.mockResolvedValue(session);
    mockedSessions.submitAnswer.mockResolvedValue(feedback);

    renderRunner("/student/quizzes/quiz-1/run");

    await screen.findByText("What is 2 + 2?");

    // Press '1' to select first option
    await user.keyboard("1");
    expect(screen.getByTestId("option-opt-1")).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    // Press 'Enter' to submit
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(mockedSessions.submitAnswer).toHaveBeenCalledWith(
        "sess-kb",
        "q-kb",
        ["opt-1"]
      );
    });
    expect(await screen.findByText("Correct!")).toBeInTheDocument();
  });

  it("renders empty state with Back to Dashboard link when session has 0 questions", async () => {
    const session: ActiveSession = {
      sessionId: "sess-empty",
      quizId: "quiz-1",
      quizTitle: "Empty Quiz",
      mode: "review_mastered",
      questions: [],
    };
    mockedSessions.startQuizSession.mockResolvedValue(session);

    renderRunner("/student/quizzes/quiz-1/run?mode=review_mastered");

    expect(
      await screen.findByText("No mastered questions to review yet")
    ).toBeInTheDocument();
    const backLink = screen.getByRole("link", { name: /Back to Dashboard/i });
    expect(backLink).toHaveAttribute("href", "/student");
  });
});
