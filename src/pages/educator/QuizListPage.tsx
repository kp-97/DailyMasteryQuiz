import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  Plus,
  Pencil,
  Copy,
  Trash2,
  Target,
  CalendarDays,
  HelpCircle,
  AlertCircle,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  createQuiz,
  deleteQuiz,
  duplicateQuiz,
  listQuizzes,
  updateQuiz,
  type QuizInput,
  type QuizSummary,
} from "../../api/quizzes";
import { seedSampleQuiz } from "../../api/seed";
import { QuizFormModal } from "../../components/QuizFormModal";

export function QuizListPage() {
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingQuiz, setEditingQuiz] = useState<QuizSummary | null>(null);
  const [deletingQuiz, setDeletingQuiz] = useState<QuizSummary | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  const fetchQuizzes = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await listQuizzes();
      setQuizzes(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Failed to load quizzes."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchQuizzes();
  }, [fetchQuizzes]);

  const handleOpenCreate = () => {
    setEditingQuiz(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (quiz: QuizSummary) => {
    setEditingQuiz(quiz);
    setIsFormOpen(true);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setEditingQuiz(null);
  };

  const handleFormSubmit = async (input: QuizInput) => {
    if (editingQuiz) {
      const updated = await updateQuiz(editingQuiz.id, input);
      setQuizzes((prev) =>
        prev.map((q) => (q.id === updated.id ? updated : q))
      );
    } else {
      const created = await createQuiz(input);
      setQuizzes((prev) => [created, ...prev]);
    }
    handleCloseForm();
  };

  const handleDuplicate = async (quiz: QuizSummary) => {
    setDuplicatingId(quiz.id);
    setError(null);
    try {
      const copy = await duplicateQuiz(quiz.id);
      setQuizzes((prev) => [copy, ...prev]);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Failed to duplicate quiz."
      );
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingQuiz) return;
    setIsDeleting(true);
    setError(null);
    try {
      await deleteQuiz(deletingQuiz.id);
      setQuizzes((prev) => prev.filter((q) => q.id !== deletingQuiz.id));
      setDeletingQuiz(null);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Failed to delete quiz."
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSeedSample = async () => {
    setIsSeeding(true);
    setError(null);
    try {
      const seeded = await seedSampleQuiz();
      setQuizzes((prev) => [seeded, ...prev]);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Failed to load sample quiz."
      );
    } finally {
      setIsSeeding(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Educator Studio
            </h2>
            <p className="text-sm text-slate-500">
              Create quizzes, organize question pools, and configure daily mastery
              rules.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleSeedSample()}
            disabled={isSeeding}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-amber-500" />
            {isSeeding ? "Loading..." : "Load Sample Quiz"}
          </button>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            New Quiz
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchQuizzes()}
            className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          <span>Loading quizzes...</span>
        </div>
      ) : quizzes.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <BookOpen className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-slate-900">
            No quizzes yet
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-500">
            Start by creating your first quiz. You can customize how many
            questions students practice each day and set the sliding-window
            mastery rule.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Your First Quiz
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {quizzes.map((quiz) => {
            const questionLabel =
              quiz.questionCount === 1 ? "1 question" : `${quiz.questionCount} questions`;
            const triesLabel = quiz.masteryWindowSize === 1 ? "try" : "tries";
            const isDuplicating = duplicatingId === quiz.id;

            return (
              <article
                key={quiz.id}
                data-testid={`quiz-card-${quiz.id}`}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300 hover:shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-slate-900 line-clamp-2">
                      {quiz.title}
                    </h3>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      <HelpCircle className="h-3.5 w-3.5 text-slate-500" />
                      {questionLabel}
                    </span>
                  </div>

                  <p className="mt-2 min-h-[2.5rem] text-sm text-slate-600 line-clamp-2">
                    {quiz.description || "No description provided."}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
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

                <div className="mt-5 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-3.5">
                  <Link
                    to={`/educator/quizzes/${quiz.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                  >
                    Manage Questions
                  </Link>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(quiz)}
                      aria-label={`Edit ${quiz.title}`}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  <button
                    type="button"
                    onClick={() => void handleDuplicate(quiz)}
                    disabled={isDuplicating}
                    aria-label={`Duplicate ${quiz.title}`}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {isDuplicating ? "Copying..." : "Duplicate"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingQuiz(quiz)}
                    aria-label={`Delete ${quiz.title}`}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <QuizFormModal
        isOpen={isFormOpen}
        initialQuiz={editingQuiz}
        onClose={handleCloseForm}
        onSubmit={handleFormSubmit}
      />

      {deletingQuiz && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-quiz-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeleting) {
              setDeletingQuiz(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3
              id="delete-quiz-dialog-title"
              className="text-lg font-semibold text-slate-900"
            >
              Delete Quiz
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to delete{" "}
              <span className="font-semibold text-slate-900">
                {deletingQuiz.title}
              </span>
              ? This will remove the quiz and its student mastery records.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingQuiz(null)}
                disabled={isDeleting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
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
