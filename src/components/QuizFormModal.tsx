import { useEffect, useState, type FormEvent } from "react";
import { X, Sparkles, AlertCircle } from "lucide-react";
import type { QuizInput, QuizSummary } from "../api/quizzes";

export interface QuizFormModalProps {
  isOpen: boolean;
  initialQuiz?: QuizSummary | null;
  onClose: () => void;
  onSubmit: (input: QuizInput) => Promise<void> | void;
}

interface FormErrors {
  title?: string;
  dailyQuestionCount?: string;
  masteryRequiredCorrect?: string;
  masteryWindowSize?: string;
  submit?: string;
}

export function validateQuizForm(values: {
  title: string;
  dailyQuestionCount: number;
  masteryRequiredCorrect: number;
  masteryWindowSize: number;
}): FormErrors {
  const errors: FormErrors = {};

  if (!values.title.trim()) {
    errors.title = "Quiz title is required.";
  }

  if (!Number.isInteger(values.dailyQuestionCount) || values.dailyQuestionCount < 1) {
    errors.dailyQuestionCount = "Daily session size must be at least 1.";
  }

  if (!Number.isInteger(values.masteryRequiredCorrect) || values.masteryRequiredCorrect < 1) {
    errors.masteryRequiredCorrect = "Required correct answers must be at least 1.";
  }

  if (
    !Number.isInteger(values.masteryWindowSize) ||
    values.masteryWindowSize < 1 ||
    (Number.isInteger(values.masteryRequiredCorrect) &&
      values.masteryWindowSize < values.masteryRequiredCorrect)
  ) {
    errors.masteryWindowSize =
      "Mastery window size must be greater than or equal to required correct answers.";
  }

  return errors;
}

export function QuizFormModal({
  isOpen,
  initialQuiz,
  onClose,
  onSubmit,
}: QuizFormModalProps) {
  const isEditing = Boolean(initialQuiz);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dailyQuestionCount, setDailyQuestionCount] = useState("5");
  const [masteryRequiredCorrect, setMasteryRequiredCorrect] = useState("3");
  const [masteryWindowSize, setMasteryWindowSize] = useState("4");
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    if (initialQuiz) {
      setTitle(initialQuiz.title);
      setDescription(initialQuiz.description);
      setDailyQuestionCount(String(initialQuiz.dailyQuestionCount));
      setMasteryRequiredCorrect(String(initialQuiz.masteryRequiredCorrect));
      setMasteryWindowSize(String(initialQuiz.masteryWindowSize));
    } else {
      setTitle("");
      setDescription("");
      setDailyQuestionCount("5");
      setMasteryRequiredCorrect("3");
      setMasteryWindowSize("4");
    }
    setErrors({});
    setIsSubmitting(false);
  }, [isOpen, initialQuiz]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const parsedDaily = Number(dailyQuestionCount);
  const parsedRequired = Number(masteryRequiredCorrect);
  const parsedWindow = Number(masteryWindowSize);

  const previewM =
    Number.isInteger(parsedRequired) && parsedRequired >= 1 ? parsedRequired : "?";
  const previewN =
    Number.isInteger(parsedWindow) && parsedWindow >= 1 ? parsedWindow : "?";
  const timesWord = previewM === 1 ? "time" : "times";
  const triesWord = previewN === 1 ? "try" : "tries";
  const isPreviewRuleInvalid =
    Number.isInteger(parsedRequired) &&
    Number.isInteger(parsedWindow) &&
    parsedRequired >= 1 &&
    parsedWindow < parsedRequired;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const validationErrors = validateQuizForm({
      title,
      dailyQuestionCount: parsedDaily,
      masteryRequiredCorrect: parsedRequired,
      masteryWindowSize: parsedWindow,
    });

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        dailyQuestionCount: parsedDaily,
        masteryRequiredCorrect: parsedRequired,
        masteryWindowSize: parsedWindow,
      });
    } catch (err: unknown) {
      setErrors({
        submit:
          err instanceof Error
            ? err.message
            : typeof err === "string"
              ? err
              : "Failed to save quiz.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quiz-form-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3
            id="quiz-form-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            {isEditing ? "Edit Quiz" : "New Quiz"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-5 px-6 py-5">
          {errors.submit && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errors.submit}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="quiz-title"
              className="block text-sm font-medium text-slate-700"
            >
              Title <span className="text-rose-500">*</span>
            </label>
            <input
              id="quiz-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Cell Biology Foundations"
              className={`mt-1.5 block w-full rounded-lg border px-3.5 py-2 text-sm text-slate-900 shadow-xs outline-none transition focus:ring-2 ${
                errors.title
                  ? "border-rose-300 focus:border-rose-500 focus:ring-rose-200"
                  : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-200"
              }`}
              autoFocus
            />
            {errors.title && (
              <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                {errors.title}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="quiz-description"
              className="block text-sm font-medium text-slate-700"
            >
              Description{" "}
              <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="quiz-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of what students will practice..."
              className="mt-1.5 block w-full resize-none rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="quiz-daily-count"
                className="block text-sm font-medium text-slate-700"
              >
                Daily Session Size
              </label>
              <input
                id="quiz-daily-count"
                type="number"
                min={1}
                step={1}
                value={dailyQuestionCount}
                onChange={(e) => setDailyQuestionCount(e.target.value)}
                className={`mt-1.5 block w-full rounded-lg border px-3 py-2 text-sm text-slate-900 shadow-xs outline-none transition focus:ring-2 ${
                  errors.dailyQuestionCount
                    ? "border-rose-300 focus:border-rose-500 focus:ring-rose-200"
                    : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-200"
                }`}
              />
              {errors.dailyQuestionCount && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {errors.dailyQuestionCount}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="quiz-required-correct"
                className="block text-sm font-medium text-slate-700"
              >
                Required Correct (M)
              </label>
              <input
                id="quiz-required-correct"
                type="number"
                min={1}
                step={1}
                value={masteryRequiredCorrect}
                onChange={(e) => setMasteryRequiredCorrect(e.target.value)}
                className={`mt-1.5 block w-full rounded-lg border px-3 py-2 text-sm text-slate-900 shadow-xs outline-none transition focus:ring-2 ${
                  errors.masteryRequiredCorrect
                    ? "border-rose-300 focus:border-rose-500 focus:ring-rose-200"
                    : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-200"
                }`}
              />
              {errors.masteryRequiredCorrect && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {errors.masteryRequiredCorrect}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="quiz-window-size"
                className="block text-sm font-medium text-slate-700"
              >
                Window Size (N)
              </label>
              <input
                id="quiz-window-size"
                type="number"
                min={1}
                step={1}
                value={masteryWindowSize}
                onChange={(e) => setMasteryWindowSize(e.target.value)}
                className={`mt-1.5 block w-full rounded-lg border px-3 py-2 text-sm text-slate-900 shadow-xs outline-none transition focus:ring-2 ${
                  errors.masteryWindowSize
                    ? "border-rose-300 focus:border-rose-500 focus:ring-rose-200"
                    : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-200"
                }`}
              />
              {errors.masteryWindowSize && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {errors.masteryWindowSize}
                </p>
              )}
            </div>
          </div>

          <div
            data-testid="mastery-rule-preview"
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
              isPreviewRuleInvalid
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-indigo-100 bg-indigo-50/70 text-indigo-900"
            }`}
          >
            <Sparkles
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                isPreviewRuleInvalid ? "text-amber-600" : "text-indigo-600"
              }`}
            />
            <p>
              {isPreviewRuleInvalid ? (
                <>
                  Window size ({previewN}) cannot be smaller than required correct
                  answers ({previewM}).
                </>
              ) : (
                <>
                  Students must answer a question correctly at least{" "}
                  <span className="font-semibold">
                    {previewM} {timesWord}
                  </span>{" "}
                  within their last{" "}
                  <span className="font-semibold">
                    {previewN} {triesWord}
                  </span>{" "}
                  to master it.
                </>
              )}
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {isSubmitting
                ? "Saving..."
                : isEditing
                  ? "Save Changes"
                  : "Create Quiz"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
