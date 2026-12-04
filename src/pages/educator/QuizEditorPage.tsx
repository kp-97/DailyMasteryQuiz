import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { getQuizDetail, type QuizSummary } from "../../api/quizzes";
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

const TYPE_BADGE_LABELS: Record<QuestionType, string> = {
  single_choice: "MCQ",
  multi_select: "Multi-Select",
  true_false: "T / F",
};

export function QuizEditorPage() {
  const { quizId } = useParams<{ quizId: string }>();
  const [quiz, setQuiz] = useState<QuizSummary | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);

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
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [quizId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveQuestion = async (input: QuestionInput) => {
    if (!quizId) return;
    if (editingQuestion) {
      await updateQuestion(editingQuestion.id, input);
    } else {
      await createQuestion(quizId, input);
    }
    await loadData();
  };

  const handleDeleteQuestion = async (questionId: string) => {
    await deleteQuestion(questionId);
    await loadData();
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Loading quiz pool...
      </div>
    );
  }

  if (error || !quiz) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {error ?? "Quiz not found."}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/educator"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Quizzes
          </Link>
          <h2 className="mt-2 text-2xl font-bold text-slate-900">{quiz.title}</h2>
          {quiz.description && (
            <p className="mt-1 text-sm text-slate-600">{quiz.description}</p>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingQuestion(null);
            setEditorOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Add Question
        </button>
      </div>

      {questions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="text-base font-medium text-slate-900">
            This quiz pool has no questions yet
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Add single-choice, multi-select, or true/false questions to get started.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q, index) => (
            <article
              key={q.id}
              className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-400">
                    #{index + 1}
                  </span>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                    {TYPE_BADGE_LABELS[q.questionType]}
                  </span>
                  <span className="text-xs text-slate-500">
                    {q.options.length} options
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-900">{q.promptText}</p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuestion(q);
                    setEditorOpen(true);
                  }}
                  aria-label={`Edit question ${index + 1}`}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteQuestion(q.id)}
                  aria-label={`Delete question ${index + 1}`}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <QuestionEditorModal
        isOpen={editorOpen}
        initialQuestion={editingQuestion}
        onClose={() => setEditorOpen(false)}
        onSubmit={handleSaveQuestion}
      />
    </div>
  );
}
