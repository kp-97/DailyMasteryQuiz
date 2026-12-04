import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as quizzesApi from "../../api/quizzes";
import type { QuizSummary } from "../../api/quizzes";
import * as questionsApi from "../../api/questions";
import type { Question } from "../../api/questions";
import { QuizEditorPage } from "./QuizEditorPage";

vi.mock("../../api/quizzes", () => ({
  listQuizzes: vi.fn(),
  getQuizDetail: vi.fn(),
  createQuiz: vi.fn(),
  updateQuiz: vi.fn(),
  duplicateQuiz: vi.fn(),
  deleteQuiz: vi.fn(),
}));

vi.mock("../../api/questions", () => ({
  listQuizQuestions: vi.fn(),
  createQuestion: vi.fn(),
  updateQuestion: vi.fn(),
  deleteQuestion: vi.fn(),
}));

const mockedQuizzesApi = vi.mocked(quizzesApi);
const mockedQuestionsApi = vi.mocked(questionsApi);

function makeQuiz(overrides: Partial<QuizSummary> = {}): QuizSummary {
  return {
    id: "quiz-1",
    title: "Cell Biology",
    description: "Organelles, mitosis, and cellular respiration.",
    dailyQuestionCount: 5,
    masteryRequiredCorrect: 3,
    masteryWindowSize: 4,
    questionCount: 3,
    createdAt: "2026-05-01T10:00:00Z",
    updatedAt: "2026-05-01T10:00:00Z",
    ...overrides,
  };
}

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: "q-1",
    questionType: "single_choice",
    promptText: "Which organelle produces ATP?",
    explanation: "Mitochondria generate most of the cell's supply of ATP.",
    imageFilename: null,
    imageAlt: "",
    options: [
      { id: "o-1", label: "Mitochondrion", isCorrect: true, sortOrder: 0 },
      { id: "o-2", label: "Ribosome", isCorrect: false, sortOrder: 1 },
      { id: "o-3", label: "Golgi apparatus", isCorrect: false, sortOrder: 2 },
    ],
    sortOrder: 0,
    createdAt: "2026-05-01T10:05:00Z",
    updatedAt: "2026-05-01T10:05:00Z",
    ...overrides,
  };
}

function samplePool(): Question[] {
  return [
    makeQuestion({
      id: "q-1",
      questionType: "single_choice",
      promptText: "Which organelle produces ATP?",
      explanation: "Mitochondria generate most of the cell's supply of ATP.",
      imageFilename: "cell-diagram.png",
      imageAlt: "Labeled animal cell diagram",
      sortOrder: 0,
    }),
    makeQuestion({
      id: "q-2",
      questionType: "multi_select",
      promptText: "Select all stages of mitosis.",
      explanation: "Interphase precedes mitosis; prophase and metaphase are stages.",
      imageFilename: null,
      imageAlt: "",
      options: [
        { id: "o-21", label: "Prophase", isCorrect: true, sortOrder: 0 },
        { id: "o-22", label: "Metaphase", isCorrect: true, sortOrder: 1 },
        { id: "o-23", label: "Glycolysis", isCorrect: false, sortOrder: 2 },
        { id: "o-24", label: "Fermentation", isCorrect: false, sortOrder: 3 },
      ],
      sortOrder: 1,
    }),
    makeQuestion({
      id: "q-3",
      questionType: "true_false",
      promptText: "Prokaryotes have a membrane-bound nucleus.",
      explanation: "",
      imageFilename: null,
      imageAlt: "",
      options: [
        { id: "o-31", label: "True", isCorrect: false, sortOrder: 0 },
        { id: "o-32", label: "False", isCorrect: true, sortOrder: 1 },
      ],
      sortOrder: 2,
    }),
  ];
}

function renderQuizEditor(quizId = "quiz-1") {
  return render(
    <MemoryRouter initialEntries={[`/educator/quizzes/${quizId}`]}>
      <Routes>
        <Route path="/educator/quizzes/:quizId" element={<QuizEditorPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("QuizEditorPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders quiz header metadata badges and question cards including image indicator", async () => {
    mockedQuizzesApi.getQuizDetail.mockResolvedValue(makeQuiz());
    mockedQuestionsApi.listQuizQuestions.mockResolvedValue(samplePool());

    renderQuizEditor();

    expect(await screen.findByText("Cell Biology")).toBeInTheDocument();
    expect(
      screen.getByText("Organelles, mitosis, and cellular respiration.")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to Quizzes/i })).toHaveAttribute(
      "href",
      "/educator"
    );
    expect(screen.getByText("3 questions")).toBeInTheDocument();
    expect(screen.getByText("Daily: 5")).toBeInTheDocument();
    expect(screen.getByText("Mastery: 3 of last 4 tries")).toBeInTheDocument();

    const firstCard = screen.getByTestId("question-card-q-1");
    expect(within(firstCard).getByText("#1")).toBeInTheDocument();
    expect(within(firstCard).getByText("MCQ")).toBeInTheDocument();
    expect(within(firstCard).getByText("3 options")).toBeInTheDocument();
    expect(within(firstCard).getByText("1 correct")).toBeInTheDocument();
    expect(within(firstCard).getByText("Image attached")).toBeInTheDocument();
    expect(
      within(firstCard).getByText(/Mitochondria generate most of the cell/i)
    ).toBeInTheDocument();

    const secondCard = screen.getByTestId("question-card-q-2");
    expect(within(secondCard).getByText("#2")).toBeInTheDocument();
    expect(within(secondCard).getByText("Multi-Select")).toBeInTheDocument();
    expect(within(secondCard).getByText("4 options")).toBeInTheDocument();
    expect(within(secondCard).getByText("2 correct")).toBeInTheDocument();
    expect(
      within(secondCard).queryByText("Image attached")
    ).not.toBeInTheDocument();

    const thirdCard = screen.getByTestId("question-card-q-3");
    expect(within(thirdCard).getByText("#3")).toBeInTheDocument();
    expect(within(thirdCard).getByText("T / F")).toBeInTheDocument();
    expect(within(thirdCard).getByText("2 options")).toBeInTheDocument();
    expect(within(thirdCard).getByText("1 correct")).toBeInTheDocument();
  });

  it("renders an empty state with Add First Question CTA when quiz has 0 questions", async () => {
    mockedQuizzesApi.getQuizDetail.mockResolvedValue(
      makeQuiz({ questionCount: 0 })
    );
    mockedQuestionsApi.listQuizQuestions.mockResolvedValue([]);

    renderQuizEditor();

    expect(
      await screen.findByText("This quiz pool has no questions yet")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Add First Question/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Search questions")
    ).not.toBeInTheDocument();
  });

  it("filters questions by search text matching prompt and explanation case-insensitively", async () => {
    const user = userEvent.setup();
    mockedQuizzesApi.getQuizDetail.mockResolvedValue(makeQuiz());
    mockedQuestionsApi.listQuizQuestions.mockResolvedValue(samplePool());

    renderQuizEditor();
    await screen.findByText("Cell Biology");

    const searchInput = screen.getByLabelText("Search questions");

    // Match by prompt text (case-insensitive)
    await user.type(searchInput, "PROKARYOTES");
    expect(screen.getByTestId("question-card-q-3")).toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-2")).not.toBeInTheDocument();
    expect(screen.getByText(/Showing/i)).toHaveTextContent(
      "Showing 1 of 3 questions"
    );

    // Match by explanation text
    await user.clear(searchInput);
    await user.type(searchInput, "interphase");
    expect(screen.getByTestId("question-card-q-2")).toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-3")).not.toBeInTheDocument();

    // No matches shows separate empty state with Clear Filters CTA
    await user.clear(searchInput);
    await user.type(searchInput, "nonexistent term");
    expect(screen.getByText("No matching questions")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear Filters" }));
    expect(screen.getByTestId("question-card-q-1")).toBeInTheDocument();
    expect(screen.getByTestId("question-card-q-2")).toBeInTheDocument();
    expect(screen.getByTestId("question-card-q-3")).toBeInTheDocument();
  });

  it("filters questions by question type pills and Has Image toggle", async () => {
    const user = userEvent.setup();
    mockedQuizzesApi.getQuizDetail.mockResolvedValue(makeQuiz());
    mockedQuestionsApi.listQuizQuestions.mockResolvedValue(samplePool());

    renderQuizEditor();
    await screen.findByText("Cell Biology");

    const typeGroup = screen.getByRole("group", {
      name: /Filter by question type/i,
    });

    await user.click(within(typeGroup).getByRole("button", { name: "MCQ" }));
    expect(screen.getByTestId("question-card-q-1")).toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-2")).not.toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-3")).not.toBeInTheDocument();

    await user.click(
      within(typeGroup).getByRole("button", { name: "Multi-Select" })
    );
    expect(screen.getByTestId("question-card-q-2")).toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-3")).not.toBeInTheDocument();

    await user.click(within(typeGroup).getByRole("button", { name: "T / F" }));
    expect(screen.getByTestId("question-card-q-3")).toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-2")).not.toBeInTheDocument();

    await user.click(within(typeGroup).getByRole("button", { name: "All" }));
    expect(screen.getByTestId("question-card-q-1")).toBeInTheDocument();
    expect(screen.getByTestId("question-card-q-2")).toBeInTheDocument();
    expect(screen.getByTestId("question-card-q-3")).toBeInTheDocument();

    // Toggle "Has Image"
    const hasImageBtn = screen.getByRole("button", { name: /Has Image/i });
    await user.click(hasImageBtn);
    expect(hasImageBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("question-card-q-1")).toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-2")).not.toBeInTheDocument();
    expect(screen.queryByTestId("question-card-q-3")).not.toBeInTheDocument();

    // Clear filters from toolbar
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(hasImageBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("question-card-q-2")).toBeInTheDocument();
    expect(screen.getByTestId("question-card-q-3")).toBeInTheDocument();
  });

  it("edits quiz settings inline via QuizFormModal and updates header in place", async () => {
    const user = userEvent.setup();
    const initialQuiz = makeQuiz();
    const updatedQuiz = makeQuiz({
      title: "Advanced Cell Biology",
      description: "Deep dive into organelles and metabolism.",
      dailyQuestionCount: 8,
      masteryRequiredCorrect: 4,
      masteryWindowSize: 5,
    });

    mockedQuizzesApi.getQuizDetail.mockResolvedValue(initialQuiz);
    mockedQuestionsApi.listQuizQuestions.mockResolvedValue(samplePool());
    mockedQuizzesApi.updateQuiz.mockResolvedValue(updatedQuiz);

    renderQuizEditor();
    await screen.findByText("Cell Biology");

    await user.click(
      screen.getByRole("button", { name: /Edit Quiz Settings/i })
    );

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Edit Quiz")).toBeInTheDocument();

    const titleInput = within(dialog).getByLabelText(/Title/i);
    await user.clear(titleInput);
    await user.type(titleInput, "Advanced Cell Biology");

    const descInput = within(dialog).getByLabelText(/Description/i);
    await user.clear(descInput);
    await user.type(descInput, "Deep dive into organelles and metabolism.");

    const dailyInput = within(dialog).getByLabelText(/Daily Session Size/i);
    await user.clear(dailyInput);
    await user.type(dailyInput, "8");

    const reqInput = within(dialog).getByLabelText(/Required Correct/i);
    await user.clear(reqInput);
    await user.type(reqInput, "4");

    const windowInput = within(dialog).getByLabelText(/Window Size/i);
    await user.clear(windowInput);
    await user.type(windowInput, "5");

    await user.click(within(dialog).getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(mockedQuizzesApi.updateQuiz).toHaveBeenCalledWith("quiz-1", {
        title: "Advanced Cell Biology",
        description: "Deep dive into organelles and metabolism.",
        dailyQuestionCount: 8,
        masteryRequiredCorrect: 4,
        masteryWindowSize: 5,
      });
    });

    expect(await screen.findByText("Advanced Cell Biology")).toBeInTheDocument();
    expect(
      screen.getByText("Deep dive into organelles and metabolism.")
    ).toBeInTheDocument();
    expect(screen.getByText("Daily: 8")).toBeInTheDocument();
    expect(screen.getByText("Mastery: 4 of last 5 tries")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Questions remain rendered without leaving the page
    expect(screen.getByTestId("question-card-q-1")).toBeInTheDocument();
  });

  it("deletes a question after confirmation", async () => {
    const user = userEvent.setup();
    mockedQuizzesApi.getQuizDetail.mockResolvedValue(makeQuiz());
    mockedQuestionsApi.listQuizQuestions.mockResolvedValue(samplePool());
    mockedQuestionsApi.deleteQuestion.mockResolvedValue(undefined);

    renderQuizEditor();
    await screen.findByText("Cell Biology");

    // Clicking delete opens confirmation dialog first
    await user.click(screen.getByRole("button", { name: "Delete question 2" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Delete Question")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Select all stages of mitosis.")
    ).toBeInTheDocument();
    expect(mockedQuestionsApi.deleteQuestion).not.toHaveBeenCalled();

    // Cancel closes without deleting
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mockedQuestionsApi.deleteQuestion).not.toHaveBeenCalled();

    // Confirm delete removes the question
    await user.click(screen.getByRole("button", { name: "Delete question 2" }));
    const confirmDialog = screen.getByRole("dialog");
    await user.click(
      within(confirmDialog).getByRole("button", { name: "Confirm Delete" })
    );

    await waitFor(() => {
      expect(mockedQuestionsApi.deleteQuestion).toHaveBeenCalledWith("q-2");
    });

    await waitFor(() => {
      expect(screen.queryByTestId("question-card-q-2")).not.toBeInTheDocument();
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("2 questions")).toBeInTheDocument();
  });
});
