import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as quizzesApi from "../../api/quizzes";
import type { QuizSummary } from "../../api/quizzes";
import { QuizListPage } from "./QuizListPage";

vi.mock("../../api/quizzes", () => ({
  listQuizzes: vi.fn(),
  getQuizDetail: vi.fn(),
  createQuiz: vi.fn(),
  updateQuiz: vi.fn(),
  duplicateQuiz: vi.fn(),
  deleteQuiz: vi.fn(),
}));

const mockedApi = vi.mocked(quizzesApi);

function makeQuiz(overrides: Partial<QuizSummary> = {}): QuizSummary {
  return {
    id: "quiz-1",
    title: "Cell Biology",
    description: "Organelles, mitosis, and cellular respiration.",
    dailyQuestionCount: 5,
    masteryRequiredCorrect: 3,
    masteryWindowSize: 4,
    questionCount: 12,
    createdAt: "2026-05-01T10:00:00Z",
    updatedAt: "2026-05-01T10:00:00Z",
    ...overrides,
  };
}

describe("QuizListPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders quiz cards with metadata badges", async () => {
    mockedApi.listQuizzes.mockResolvedValue([
      makeQuiz(),
      makeQuiz({
        id: "quiz-2",
        title: "Linear Algebra",
        description: "Vectors and eigenvalues.",
        dailyQuestionCount: 8,
        masteryRequiredCorrect: 4,
        masteryWindowSize: 5,
        questionCount: 1,
      }),
    ]);

    render(<MemoryRouter><QuizListPage /></MemoryRouter>);

    expect(await screen.findByText("Cell Biology")).toBeInTheDocument();
    const firstCard = screen.getByTestId("quiz-card-quiz-1");
    expect(within(firstCard).getByText("12 questions")).toBeInTheDocument();
    expect(within(firstCard).getByText("Daily: 5")).toBeInTheDocument();
    expect(
      within(firstCard).getByText("Mastery: 3 of last 4 tries")
    ).toBeInTheDocument();

    const secondCard = screen.getByTestId("quiz-card-quiz-2");
    expect(within(secondCard).getByText("Linear Algebra")).toBeInTheDocument();
    expect(within(secondCard).getByText("1 question")).toBeInTheDocument();
    expect(
      within(secondCard).getByText("Mastery: 4 of last 5 tries")
    ).toBeInTheDocument();
  });

  it("renders a helpful empty state when no quizzes exist", async () => {
    mockedApi.listQuizzes.mockResolvedValue([]);

    render(<MemoryRouter><QuizListPage /></MemoryRouter>);

    expect(await screen.findByText("No quizzes yet")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Create Your First Quiz/i })
    ).toBeInTheDocument();
  });

  it("opens the modal and creates a new quiz", async () => {
    const user = userEvent.setup();
    mockedApi.listQuizzes.mockResolvedValue([]);
    const createdQuiz = makeQuiz({
      id: "quiz-new",
      title: "Organic Chemistry",
      description: "Functional groups and nomenclature.",
      dailyQuestionCount: 6,
      masteryRequiredCorrect: 3,
      masteryWindowSize: 5,
      questionCount: 0,
    });
    mockedApi.createQuiz.mockResolvedValue(createdQuiz);

    render(<MemoryRouter><QuizListPage /></MemoryRouter>);
    await screen.findByText("No quizzes yet");

    await user.click(screen.getByRole("button", { name: /^New Quiz$/i }));

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByTestId("mastery-rule-preview")
    ).toHaveTextContent(
      "Students must answer a question correctly at least 3 times within their last 4 tries to master it."
    );

    await user.type(within(dialog).getByLabelText(/Title/i), "Organic Chemistry");
    await user.type(
      within(dialog).getByLabelText(/Description/i),
      "Functional groups and nomenclature."
    );

    const dailyInput = within(dialog).getByLabelText(/Daily Session Size/i);
    await user.clear(dailyInput);
    await user.type(dailyInput, "6");

    const windowInput = within(dialog).getByLabelText(/Window Size/i);
    await user.clear(windowInput);
    await user.type(windowInput, "5");

    expect(
      within(dialog).getByTestId("mastery-rule-preview")
    ).toHaveTextContent(
      "Students must answer a question correctly at least 3 times within their last 5 tries to master it."
    );

    await user.click(within(dialog).getByRole("button", { name: "Create Quiz" }));

    await waitFor(() => {
      expect(mockedApi.createQuiz).toHaveBeenCalledWith({
        title: "Organic Chemistry",
        description: "Functional groups and nomenclature.",
        dailyQuestionCount: 6,
        masteryRequiredCorrect: 3,
        masteryWindowSize: 5,
      });
    });

    expect(await screen.findByText("Organic Chemistry")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("rejects invalid mastery rules when required_correct > window_size", async () => {
    const user = userEvent.setup();
    mockedApi.listQuizzes.mockResolvedValue([]);

    render(<MemoryRouter><QuizListPage /></MemoryRouter>);
    await screen.findByText("No quizzes yet");

    await user.click(screen.getByRole("button", { name: /^New Quiz$/i }));
    const dialog = screen.getByRole("dialog");

    await user.type(within(dialog).getByLabelText(/Title/i), "Invalid Mastery Quiz");

    const requiredInput = within(dialog).getByLabelText(/Required Correct/i);
    await user.clear(requiredInput);
    await user.type(requiredInput, "5");

    const windowInput = within(dialog).getByLabelText(/Window Size/i);
    await user.clear(windowInput);
    await user.type(windowInput, "3");

    await user.click(within(dialog).getByRole("button", { name: "Create Quiz" }));

    expect(
      await within(dialog).findByText(
        /Mastery window size must be greater than or equal to required correct answers/i
      )
    ).toBeInTheDocument();
    expect(mockedApi.createQuiz).not.toHaveBeenCalled();
  });

  it("duplicates a quiz and adds the copy to the list", async () => {
    const user = userEvent.setup();
    const original = makeQuiz();
    const copy = makeQuiz({
      id: "quiz-copy",
      title: "Cell Biology (Copy)",
    });
    mockedApi.listQuizzes.mockResolvedValue([original]);
    mockedApi.duplicateQuiz.mockResolvedValue(copy);

    render(<MemoryRouter><QuizListPage /></MemoryRouter>);
    await screen.findByText("Cell Biology");

    await user.click(
      screen.getByRole("button", { name: "Duplicate Cell Biology" })
    );

    await waitFor(() => {
      expect(mockedApi.duplicateQuiz).toHaveBeenCalledWith("quiz-1");
    });
    expect(await screen.findByText("Cell Biology (Copy)")).toBeInTheDocument();
  });

  it("deletes a quiz after confirmation", async () => {
    const user = userEvent.setup();
    mockedApi.listQuizzes.mockResolvedValue([makeQuiz()]);
    mockedApi.deleteQuiz.mockResolvedValue(undefined);

    render(<MemoryRouter><QuizListPage /></MemoryRouter>);
    await screen.findByText("Cell Biology");

    await user.click(
      screen.getByRole("button", { name: "Delete Cell Biology" })
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(/Are you sure you want to delete/i)
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: "Confirm Delete" })
    );

    await waitFor(() => {
      expect(mockedApi.deleteQuiz).toHaveBeenCalledWith("quiz-1");
    });
    await waitFor(() => {
      expect(screen.queryByText("Cell Biology")).not.toBeInTheDocument();
    });
    expect(screen.getByText("No quizzes yet")).toBeInTheDocument();
  });
});
