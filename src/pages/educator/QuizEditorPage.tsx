import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  HelpCircle,
  ImageIcon,
  Loader2,
  Pencil,
  Plus,
  Search,
  Settings,
  Target,
  Trash2,
  X,
} from "lucide-react";
import {
  getQuizDetail,
  updateQuiz,
  type QuizInput,
  type QuizSummary,
} from "../../api/quizzes";
import {
  createQuestion,
  deleteQuestion,
  listQuizQuestions,
  updateQuestion,
  type Question,
  type QuestionInput,
  type QuestionType,
} from "../../api/questions";
import { QuestionEditorModal } from "../../components/QuestionEditorModal";
import { QuestionMediaUpload } from "../../components/QuestionMediaUpload";
import { QuizFormModal } from "../../components/QuizFormModal";
import { ProgressOverviewPanel } from "./ProgressOverviewPanel";

type TypeFilter = "all" | QuestionType;

const TYPE_BADGE_LABELS: Record<QuestionType, string> = {
  single_choice: "MCQ",
  multi_select: "Multi-Select",
  true_false: "T / F",
};

const TYPE_BADGE_STYLES: Record<QuestionType, string> = {
  single_choice: "bg-indigo-50 text-indigo-700",
  multi_select: "bg-violet-50 text-violet-700",
  true_false: "bg-sky-50 text-sky-700",
};

const TYPE_FILTER_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "single_choice", label: "MCQ" },
  { value: "multi_select", label: "Multi-Select" },
  { value: "true_false", label: "T / F" },
];

export function QuizEditorPage() {
  const { quizId } = useParams<{ quizId: string }>();
  const [quiz, setQuiz] = useState<QuizSummary | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deletingQuestion, setDeletingQuestion] = useState<Question | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [hasImageOnly, setHasImageOnly] = useState(false);
  const [activeTab, setActiveTab] = useState<"pool" | "progress">("pool");

  const loadData = useCallback(async () => {
    if (!quizId) return;
    setLoading(true);
    setError(null);
    try {
      const [quizDetail, pool] = await Promise.all([
        getQuizDetail(quizId),
        listQuizQuestions(quizId),
      ]);
      setQuiz(quizDetail);
      setQuestions(pool);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Failed to load quiz."
      );
    } finally {
      setLoading(false);
    }
  }, [quizId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!deletingQuestion) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isDeleting) {
        setDeletingQuestion(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deletingQuestion, isDeleting]);

  const indexedQuestions = useMemo(
    () =>
      questions.map((question, index) => ({
        question,
        poolNumber: index + 1,
      })),
    [questions]
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const hasActiveFilters =
    normalizedSearch.length > 0 || typeFilter !== "all" || hasImageOnly;

  const filteredQuestions = useMemo(() => {
    return indexedQuestions.filter(({ question }) => {
      if (typeFilter !== "all" && question.questionType !== typeFilter) {
        return false;
      }
      if (hasImageOnly && !question.imageFilename) {
        return false;
      }
      if (normalizedSearch) {
        const matchesPrompt = question.promptText
          .toLowerCase()
          .includes(normalizedSearch);
        const matchesExplanation = question.explanation
          .toLowerCase()
          .includes(normalizedSearch);
        if (!matchesPrompt && !matchesExplanation) {
          return false;
        }
      }
      return true;
    });
  }, [indexedQuestions, typeFilter, hasImageOnly, normalizedSearch]);

  const handleClearFilters = () => {
    setSearchQuery("");
    setTypeFilter("all");
    setHasImageOnly(false);
  };

  const handleOpenAddQuestion = () => {
    setEditingQuestion(null);
    setEditorOpen(true);
  };

  const handleOpenEditQuestion = (question: Question) => {
    setEditingQuestion(question);
    setEditorOpen(true);
  };

  const handleSaveQuestion = async (input: QuestionInput) => {
    if (!quizId) return;
    setActionError(null);
    if (editingQuestion) {
      const updated = await updateQuestion(editingQuestion.id, input);
      setQuestions((prev) =>
        prev.map((q) => (q.id === updated.id ? updated : q))
      );
    } else {
      const created = await createQuestion(quizId, input);
      setQuestions((prev) => [...prev, created]);
      setQuiz((prev) =>
        prev ? { ...prev, questionCount: prev.questionCount + 1 } : prev
      );
    }
  };

  const handleUpdateQuizSettings = async (input: QuizInput) => {
    if (!quiz) return;
    const updated = await updateQuiz(quiz.id, input);
    setQuiz(updated);
    setSettingsOpen(false);
  };

  const handleConfirmDeleteQuestion = async () => {
    if (!deletingQuestion) return;
    setIsDeleting(true);
    setActionError(null);
    try {
      await deleteQuestion(deletingQuestion.id);
      setQuestions((prev) => prev.filter((q) => q.id !== deletingQuestion.id));
      setQuiz((prev) =>
        prev
          ? { ...prev, questionCount: Math.max(0, prev.questionCount - 1) }
          : prev
      );
      setDeletingQuestion(null);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Failed to delete question."
      );
    } finally {
      setIsDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        <span>Loading quiz pool...</span>
      </div>
    );
  }

  if (error || !quiz) {
    return (
      <div className="space-y-4">
        <Link
          to="/educator"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-indigo-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Quizzes
        </Link>
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error ?? "Quiz not found."}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const totalQuestions = questions.length;
  const questionCountLabel =
    totalQuestions === 1 ? "1 question" : `${totalQuestions} questions`;
  const triesLabel = quiz.masteryWindowSize === 1 ? "try" : "tries";

  return (
    <section className="space-y-6">
      {/* Quiz Header Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <Link
          to="/educator"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-indigo-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Quizzes
        </Link>

        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-bold text-slate-900">{quiz.title}</h2>
            {quiz.description && (
              <p className="mt-1.5 text-sm text-slate-600">{quiz.description}</p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                <HelpCircle className="h-3.5 w-3.5 text-slate-500" />
                {questionCountLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                <CalendarDays className="h-3.5 w-3.5 text-slate-500" />
                Daily: {quiz.dailyQuestionCount}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
                <Target className="h-3.5 w-3.5 text-indigo-500" />
                Mastery: {quiz.masteryRequiredCorrect} of last{" "}
                {quiz.masteryWindowSize} {triesLabel}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <Settings className="h-4 w-4 text-slate-500" />
              Edit Quiz Settings
            </button>
            <button
              type="button"
              onClick={handleOpenAddQuestion}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add Question
            </button>
          </div>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss error"
            className="rounded-md p-1 text-rose-500 transition hover:bg-rose-100 hover:text-rose-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Section Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "pool"}
          onClick={() => setActiveTab("pool")}
          className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
            activeTab === "pool"
              ? "bg-indigo-600 text-white shadow-xs"
              : "bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          Question Pool ({questions.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "progress"}
          onClick={() => setActiveTab("progress")}
          className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
            activeTab === "progress"
              ? "bg-indigo-600 text-white shadow-xs"
              : "bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          Student Progress
        </button>
      </div>

      {activeTab === "progress" ? (
        <ProgressOverviewPanel quizId={quiz.id} />
      ) : (
        <>
      {/* Search & Filter Toolbar */}
      {questions.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search prompts or explanations..."
                aria-label="Search questions"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter by question type"
                className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1"
              >
                {TYPE_FILTER_OPTIONS.map((option) => {
                  const isSelected = typeFilter === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setTypeFilter(option.value)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        isSelected
                          ? "bg-white text-indigo-700 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-pressed={hasImageOnly}
                onClick={() => setHasImageOnly((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  hasImageOnly
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Has Image
              </button>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
              <span>
                Showing{" "}
                <span className="font-semibold text-slate-700">
                  {filteredQuestions.length}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-700">
                  {questions.length}
                </span>{" "}
                {questions.length === 1 ? "question" : "questions"}
              </span>
              <button
                type="button"
                onClick={handleClearFilters}
                className="font-medium text-indigo-600 transition hover:text-indigo-700 hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>
      )}

      {/* Question Pool List / Empty States */}
      {questions.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <HelpCircle className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-slate-900">
            This quiz pool has no questions yet
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-500">
            Add single-choice, multi-select, or true/false questions with optional
            explanations and diagrams to build your daily practice pool.
          </p>
          <button
            type="button"
            onClick={handleOpenAddQuestion}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Add First Question
          </button>
        </div>
      ) : filteredQuestions.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Search className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            No matching questions
          </h3>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Try adjusting your search query or clearing the active filters to see
            all questions in this quiz pool.
          </p>
          <button
            type="button"
            onClick={handleClearFilters}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredQuestions.map(({ question: q, poolNumber }) => {
            const optionCount = q.options.length;
            const correctCount = q.options.filter((o) => o.isCorrect).length;
            const optionLabel =
              optionCount === 1 ? "1 option" : `${optionCount} options`;
            const hasExplanation = q.explanation.trim().length > 0;

            return (
              <article
                key={q.id}
                data-testid={`question-card-${q.id}`}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300 sm:flex-row sm:items-start"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-400">
                      #{poolNumber}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${TYPE_BADGE_STYLES[q.questionType]}`}
                    >
                      {TYPE_BADGE_LABELS[q.questionType]}
                    </span>
                    <span className="text-xs text-slate-500">{optionLabel}</span>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      {correctCount} correct
                    </span>
                    {q.imageFilename && (
                      <span
                        title={q.imageAlt || q.imageFilename}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800"
                      >
                        <ImageIcon className="h-3 w-3 text-amber-600" />
                        Image attached
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-medium text-slate-900">
                    {q.promptText}
                  </p>

                  {hasExplanation && (
                    <p className="line-clamp-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-600">
                        Explanation:
                      </span>{" "}
                      {q.explanation}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenEditQuestion(q)}
                    aria-label={`Edit question ${poolNumber}`}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingQuestion(q)}
                    aria-label={`Delete question ${poolNumber}`}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
        </>
      )}

      <QuizFormModal
        isOpen={settingsOpen}
        initialQuiz={quiz}
        onClose={() => setSettingsOpen(false)}
        onSubmit={handleUpdateQuizSettings}
      />

      <QuestionEditorModal
        isOpen={editorOpen}
        initialQuestion={editingQuestion}
        onClose={() => {
          setEditorOpen(false);
          setEditingQuestion(null);
        }}
        onSubmit={handleSaveQuestion}
        renderMediaSlot={({ imageFilename, imageAlt, onChangeImage, onChangeAlt }) => (
          <QuestionMediaUpload
            imageFilename={imageFilename}
            imageAlt={imageAlt}
            onChangeImage={onChangeImage}
            onChangeAlt={onChangeAlt}
          />
        )}
      />

      {deletingQuestion && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-question-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeleting) {
              setDeletingQuestion(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3
              id="delete-question-dialog-title"
              className="text-lg font-semibold text-slate-900"
            >
              Delete Question
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to delete this question? This action cannot be
              undone.
            </p>
            <p className="mt-3 line-clamp-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700">
              {deletingQuestion.promptText}
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingQuestion(null)}
                disabled={isDeleting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteQuestion()}
                disabled={isDeleting}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-50"
              >
                {isDeleting ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
