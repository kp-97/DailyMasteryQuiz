import { useCallback, useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Loader2,
  Sparkles,
  Trophy,
  XCircle,
  ZoomIn,
} from "lucide-react";
import { resolveMediaUrl } from "../../api/media";
import {
  completeSession,
  startQuizSession,
  submitAnswer,
  type ActiveSession,
  type AnswerFeedback,
  type SessionMode,
  type SessionQuestion,
} from "../../api/sessions";
import { ImageLightbox } from "../../components/ImageLightbox";
import { useStudentProfile } from "../../context/StudentProfileContext";

function parseSessionMode(raw: string | null): SessionMode {
  if (raw === "daily" || raw === "practice" || raw === "review_mastered") {
    return raw;
  }
  return "daily";
}

function getModeLabel(mode: SessionMode): string {
  switch (mode) {
    case "daily":
      return "Daily Quiz";
    case "practice":
      return "Extra Practice";
    case "review_mastered":
      return "Review Mastered";
  }
}

function getModeBadgeClasses(mode: SessionMode): string {
  switch (mode) {
    case "daily":
      return "bg-indigo-50 text-indigo-700 ring-indigo-200";
    case "practice":
      return "bg-sky-50 text-sky-700 ring-sky-200";
    case "review_mastered":
      return "bg-amber-50 text-amber-800 ring-amber-200";
  }
}

function formatError(err: unknown, fallback: string): string {
  if (typeof err === "string" && err.trim().length > 0) {
    return err;
  }
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

export function QuizRunnerPage() {
  const { quizId } = useParams<{ quizId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { activeProfile, loading: profileLoading } = useStudentProfile();

  const mode = parseSessionMode(searchParams.get("mode"));

  const [session, setSession] = useState<ActiveSession | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState<number>(0);

  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isCompleting, setIsCompleting] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState<boolean>(false);

  useEffect(() => {
    if (profileLoading) {
      return;
    }

    if (!quizId) {
      setSessionError("Quiz ID is missing.");
      setIsLoadingSession(false);
      return;
    }

    if (!activeProfile) {
      setSessionError("Please select a student profile to start a quiz.");
      setIsLoadingSession(false);
      return;
    }

    let cancelled = false;
    setIsLoadingSession(true);
    setSessionError(null);
    setSession(null);
    setCurrentIndex(0);
    setSelectedIds([]);
    setFeedback(null);
    setActionError(null);
    setIsLightboxOpen(false);

    startQuizSession(activeProfile.id, quizId, mode)
      .then((started) => {
        if (cancelled) return;
        setSession(started);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSessionError(formatError(err, "Failed to start quiz session."));
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingSession(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeProfile, profileLoading, quizId, mode, retryCounter]);

  const currentQuestion: SessionQuestion | null =
    session && session.questions.length > 0
      ? (session.questions[currentIndex] ?? null)
      : null;

  useEffect(() => {
    const filename = currentQuestion?.imageFilename ?? null;
    if (!filename) {
      setImageUrl(null);
      setIsLightboxOpen(false);
      return;
    }

    let cancelled = false;
    setImageUrl(null);
    setIsLightboxOpen(false);

    resolveMediaUrl(filename)
      .then((url) => {
        if (!cancelled) {
          setImageUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setImageUrl(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentQuestion?.id, currentQuestion?.imageFilename]);

  const isMultiSelect = currentQuestion?.questionType === "multi_select";
  const isLastQuestion =
    session !== null && currentIndex === session.questions.length - 1;

  const handleSelectOption = useCallback(
    (optionId: string) => {
      if (feedback !== null || isSubmitting || !currentQuestion) {
        return;
      }
      setActionError(null);
      if (currentQuestion.questionType === "multi_select") {
        setSelectedIds((prev) =>
          prev.includes(optionId)
            ? prev.filter((id) => id !== optionId)
            : [...prev, optionId]
        );
      } else {
        setSelectedIds([optionId]);
      }
    },
    [feedback, isSubmitting, currentQuestion]
  );

  const handleSubmit = useCallback(async () => {
    if (
      !session ||
      !currentQuestion ||
      feedback !== null ||
      isSubmitting ||
      selectedIds.length === 0
    ) {
      return;
    }

    setIsSubmitting(true);
    setActionError(null);
    try {
      const result = await submitAnswer(
        session.sessionId,
        currentQuestion.id,
        selectedIds
      );
      setFeedback(result);
    } catch (err: unknown) {
      setActionError(formatError(err, "Failed to submit answer."));
    } finally {
      setIsSubmitting(false);
    }
  }, [session, currentQuestion, feedback, isSubmitting, selectedIds]);

  const handleAdvance = useCallback(async () => {
    if (!session || feedback === null || isCompleting) {
      return;
    }

    if (currentIndex < session.questions.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      setSelectedIds([]);
      setFeedback(null);
      setActionError(null);
      setIsLightboxOpen(false);
      return;
    }

    setIsCompleting(true);
    setActionError(null);
    try {
      const summary = await completeSession(session.sessionId);
      navigate(`/student/sessions/${session.sessionId}/summary`, {
        state: { summary },
      });
    } catch (err: unknown) {
      setActionError(formatError(err, "Failed to complete session."));
    } finally {
      setIsCompleting(false);
    }
  }, [session, feedback, isCompleting, currentIndex, navigate]);

  useEffect(() => {
    if (
      isLightboxOpen ||
      !session ||
      !currentQuestion ||
      isSubmitting ||
      isCompleting
    ) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (event.key >= "1" && event.key <= "6") {
        if (feedback !== null) {
          return;
        }
        const optionIndex = Number(event.key) - 1;
        const option = currentQuestion.options[optionIndex];
        if (option) {
          event.preventDefault();
          handleSelectOption(option.id);
        }
        return;
      }

      if (event.key === "Enter") {
        if (target instanceof HTMLAnchorElement) {
          return;
        }
        if (feedback === null) {
          if (selectedIds.length > 0) {
            event.preventDefault();
            void handleSubmit();
          }
        } else {
          event.preventDefault();
          void handleAdvance();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isLightboxOpen,
    session,
    currentQuestion,
    isSubmitting,
    isCompleting,
    feedback,
    selectedIds,
    handleSelectOption,
    handleSubmit,
    handleAdvance,
  ]);

  if (profileLoading || isLoadingSession) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col items-center justify-center gap-3 py-24 text-slate-600">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
        <p className="text-sm font-medium">Starting your quiz session...</p>
      </div>
    );
  }

  if (sessionError) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <div className="rounded-2xl border border-rose-200 bg-white p-8 shadow-sm">
          <div className="flex items-start gap-3 text-rose-700">
            <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" />
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                Could not start quiz
              </h1>
              <p className="mt-1 text-sm text-slate-600">{sessionError}</p>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setRetryCounter((c) => c + 1)}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
            >
              Try Again
            </button>
            <Link
              to="/student"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!session || session.questions.length === 0 || !currentQuestion) {
    const emptyTitle =
      mode === "review_mastered"
        ? "No mastered questions to review yet"
        : "No questions available for this session";
    const emptyDescription =
      mode === "review_mastered"
        ? "Master questions in your daily quiz first, then come back here to review them."
        : "Every question in this quiz is either already mastered or no questions have been added yet.";

    return (
      <div className="mx-auto max-w-2xl py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <Trophy className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-semibold text-slate-900">
            {emptyTitle}
          </h1>
          <p className="mt-2 text-sm text-slate-600">{emptyDescription}</p>
          <div className="mt-6">
            <Link
              to="/student"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const totalQuestions = session.questions.length;
  const progressPercent = Math.round(
    ((currentIndex + 1) / totalQuestions) * 100
  );
  const questionHint = isMultiSelect ? "Select all that apply" : "Choose one";
  const imageAlt = currentQuestion.imageAlt || "Question diagram";

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-12">
      {/* Header */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/student"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>

          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${getModeBadgeClasses(
              session.mode
            )}`}
          >
            {getModeLabel(session.mode)}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {session.quizTitle}
          </h1>
          <span className="text-sm font-medium text-slate-600">
            Question {currentIndex + 1} of {totalQuestions}
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Quiz progress"
          aria-valuenow={currentIndex + 1}
          aria-valuemin={0}
          aria-valuemax={totalQuestions}
          className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
        >
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      {/* Question Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
            {questionHint}
          </span>
          <span className="hidden text-xs text-slate-400 sm:inline">
            Keys 1–{currentQuestion.options.length} to select · Enter to{" "}
            {feedback ? "continue" : "submit"}
          </span>
        </div>

        <h2 className="mt-3 whitespace-pre-wrap text-lg font-semibold leading-relaxed text-slate-900 sm:text-xl">
          {currentQuestion.promptText}
        </h2>

        {/* Optional Diagram / Photo */}
        {currentQuestion.imageFilename && imageUrl && (
          <div className="mt-5">
            <button
              type="button"
              onClick={() => setIsLightboxOpen(true)}
              className="group relative inline-flex max-w-full flex-col items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2 transition hover:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <img
                src={imageUrl}
                alt={imageAlt}
                className="max-h-72 max-w-full rounded-lg object-contain"
              />
              <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 group-hover:text-indigo-600">
                <ZoomIn className="h-3.5 w-3.5" />
                Click to enlarge
              </span>
            </button>
          </div>
        )}

        {/* Options */}
        <div className="mt-6 space-y-3" role="group" aria-label="Answer options">
          {currentQuestion.options.map((option, index) => {
            const isSelected = selectedIds.includes(option.id);
            const isCorrectOption =
              feedback?.correctOptionIds.includes(option.id) ?? false;
            const isWrongSelected =
              feedback !== null && isSelected && !isCorrectOption;

            let optionClasses =
              "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50";
            if (feedback !== null) {
              if (isCorrectOption) {
                optionClasses =
                  "border-emerald-500 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-500";
              } else if (isWrongSelected) {
                optionClasses =
                  "border-rose-500 bg-rose-50 text-rose-950 ring-1 ring-rose-500";
              } else {
                optionClasses =
                  "border-slate-200 bg-white text-slate-500 opacity-75";
              }
            } else if (isSelected) {
              optionClasses =
                "border-indigo-500 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-500";
            }

            return (
              <button
                key={option.id}
                type="button"
                disabled={feedback !== null || isSubmitting}
                aria-pressed={isSelected}
                data-testid={`option-${option.id}`}
                onClick={() => handleSelectOption(option.id)}
                className={`flex w-full items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left transition focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-default ${optionClasses}`}
              >
                {/* Radio / Checkbox indicator */}
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 shrink-0 items-center justify-center border transition ${
                    isMultiSelect ? "rounded-md" : "rounded-full"
                  } ${
                    feedback !== null && isCorrectOption
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : isWrongSelected
                        ? "border-rose-600 bg-rose-600 text-white"
                        : isSelected
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-300 bg-white"
                  }`}
                >
                  {isMultiSelect ? (
                    (isSelected || (feedback !== null && isCorrectOption)) && (
                      <Check className="h-3.5 w-3.5" />
                    )
                  ) : (
                    (isSelected || (feedback !== null && isCorrectOption)) && (
                      <span className="h-2 w-2 rounded-full bg-white" />
                    )
                  )}
                </span>

                {/* Keyboard shortcut badge */}
                <span
                  aria-hidden="true"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500"
                >
                  {index + 1}
                </span>

                {/* Option label */}
                <span className="flex-1 text-sm font-medium leading-snug sm:text-base">
                  {option.label}
                </span>

                {/* Post-submit icon */}
                {feedback !== null && isCorrectOption && (
                  <CheckCircle2
                    aria-label="Correct option"
                    className="h-5 w-5 shrink-0 text-emerald-600"
                  />
                )}
                {isWrongSelected && (
                  <XCircle
                    aria-label="Incorrect selection"
                    className="h-5 w-5 shrink-0 text-rose-600"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Action error */}
        {actionError && (
          <div
            role="alert"
            className="mt-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Feedback section */}
        {feedback && (
          <div className="mt-6 space-y-4">
            {/* Correct / Incorrect Banner */}
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3.5 ${
                feedback.isCorrect
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
              }`}
            >
              <div className="flex items-center gap-2.5 font-semibold">
                {feedback.isCorrect ? (
                  <>
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    <span>Correct!</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-5 w-5 text-rose-600" />
                    <span>Incorrect</span>
                  </>
                )}
              </div>

              {/* Live mastery progress pill */}
              {feedback.newlyMastered ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-inset ring-amber-300">
                  <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                  Mastered! Graduated from daily pool
                </span>
              ) : session.mode === "review_mastered" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                  <Award className="h-3.5 w-3.5 text-amber-600" />
                  Mastered (Review mode)
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
                  Mastery progress: {feedback.windowCorrect} /{" "}
                  {feedback.requiredCorrect} correct in last{" "}
                  {feedback.windowSize} tries
                </span>
              )}
            </div>

            {/* Educator Explanation */}
            {feedback.explanation.trim().length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Explanation
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {feedback.explanation}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-6 flex items-center justify-end border-t border-slate-100 pt-5">
          {feedback === null ? (
            <button
              type="button"
              disabled={selectedIds.length === 0 || isSubmitting}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit Answer
            </button>
          ) : (
            <button
              type="button"
              disabled={isCompleting}
              onClick={() => void handleAdvance()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCompleting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isLastQuestion ? "Finish & View Summary" : "Next Question"}
              {!isCompleting && <ArrowRight className="h-4 w-4" />}
            </button>
          )}
        </div>
      </section>

      {/* Diagram Lightbox */}
      {imageUrl && (
        <ImageLightbox
          isOpen={isLightboxOpen}
          src={imageUrl}
          alt={imageAlt}
          onClose={() => setIsLightboxOpen(false)}
        />
      )}
    </div>
  );
}
