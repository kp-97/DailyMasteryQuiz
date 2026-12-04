import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Flame,
  GraduationCap,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
} from "lucide-react";
import {
  getStudentDashboard,
  resetQuizMastery,
  type StudentQuizCard,
} from "../../api/sessions";
import { useStudentProfile } from "../../context/StudentProfileContext";

function formatError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    return err.message;
  }
  if (typeof err === "string") {
    return err;
  }
  return fallback;
}

interface StatusPillInfo {
  label: string;
  className: string;
}

function getStatusPill(card: StudentQuizCard): StatusPillInfo {
  if (card.totalQuestions === 0) {
    return {
      label: "No questions yet",
      className: "border-slate-200 bg-slate-100 text-slate-600",
    };
  }
  if (card.activeCount === 0 && card.masteredCount === card.totalQuestions) {
    return {
      label: "All Mastered!",
      className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    };
  }
  if (card.doneToday) {
    return {
      label: "Done today",
      className: "border-indigo-200 bg-indigo-50 text-indigo-700",
    };
  }
  return {
    label: "Ready for today",
    className: "border-amber-200 bg-amber-50 text-amber-700",
  };
}

export function StudentDashboardPage() {
  const { activeProfile, loading: profileLoading } = useStudentProfile();
  const [cards, setCards] = useState<StudentQuizCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [resettingCard, setResettingCard] = useState<StudentQuizCard | null>(
    null
  );
  const [isResetting, setIsResetting] = useState(false);

  const fetchDashboard = useCallback(async (studentId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getStudentDashboard(studentId);
      setCards(data);
    } catch (err: unknown) {
      setError(formatError(err, "Failed to load student dashboard."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (profileLoading) {
      return;
    }
    if (!activeProfile?.id) {
      setCards([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);

    getStudentDashboard(activeProfile.id)
      .then((data) => {
        if (!cancelled) {
          setCards(data);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(formatError(err, "Failed to load student dashboard."));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeProfile?.id, profileLoading]);

  const summaryStats = useMemo(() => {
    const totalMastered = cards.reduce((sum, c) => sum + c.masteredCount, 0);
    const totalQuestions = cards.reduce((sum, c) => sum + c.totalQuestions, 0);
    const bestStreak = cards.reduce(
      (max, c) => Math.max(max, c.currentStreak),
      0
    );
    return { totalMastered, totalQuestions, bestStreak };
  }, [cards]);

  const handleConfirmReset = async () => {
    if (!activeProfile || !resettingCard) {
      return;
    }
    setIsResetting(true);
    setError(null);
    try {
      await resetQuizMastery(activeProfile.id, resettingCard.quizId);
      setResettingCard(null);
      await fetchDashboard(activeProfile.id);
    } catch (err: unknown) {
      setError(formatError(err, "Failed to reset quiz progress."));
    } finally {
      setIsResetting(false);
    }
  };

  const showLoading = profileLoading || isLoading;

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Student Dashboard
            </h2>
            <p className="text-sm text-slate-500">
              {activeProfile
                ? `Welcome back, ${activeProfile.name}. Build lasting mastery with short daily sessions.`
                : "Short, repeatable daily quizzes designed to build lasting exam mastery."}
            </p>
          </div>
        </div>

        {!showLoading && cards.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
              <Trophy className="h-4 w-4 text-emerald-600" />
              <span>
                {summaryStats.totalMastered} / {summaryStats.totalQuestions}{" "}
                mastered
              </span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800">
              <Flame className="h-4 w-4 text-amber-600" />
              <span>{summaryStats.bestStreak}d best streak</span>
            </div>
          </div>
        )}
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
          {activeProfile && (
            <button
              type="button"
              onClick={() => void fetchDashboard(activeProfile.id)}
              className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {showLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          <span>Loading your quizzes...</span>
        </div>
      ) : !activeProfile ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <GraduationCap className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-slate-900">
            No student profile selected
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-500">
            Select or create a student profile from the top bar to view your
            daily quizzes and mastery progress.
          </p>
        </div>
      ) : cards.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <BookOpen className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-slate-900">
            No quizzes available yet
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-500">
            Switch to Educator Mode to create your first quiz and add questions
            to practice.
          </p>
          <Link
            to="/educator"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
          >
            <BookOpen className="h-4 w-4" />
            Switch to Educator Mode
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => {
            const statusPill = getStatusPill(card);
            const isAllMastered =
              card.totalQuestions > 0 &&
              card.activeCount === 0 &&
              card.masteredCount === card.totalQuestions;
            const masteryPercent =
              card.totalQuestions > 0
                ? Math.round((card.masteredCount / card.totalQuestions) * 100)
                : 0;
            const canStartPractice =
              card.totalQuestions > 0 && card.activeCount > 0;
            const canReviewMastered = card.masteredCount > 0;
            const canResetProgress =
              card.masteredCount > 0 ||
              card.doneToday ||
              card.currentStreak > 0;

            return (
              <article
                key={card.quizId}
                data-testid={`student-quiz-card-${card.quizId}`}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-xs transition hover:shadow-sm ${
                  isAllMastered
                    ? "border-emerald-200 hover:border-emerald-300"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="line-clamp-2 text-base font-semibold text-slate-900">
                      {card.title}
                    </h3>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusPill.className}`}
                    >
                      {isAllMastered && (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {statusPill.label}
                    </span>
                  </div>

                  <p className="mt-2 min-h-[2.5rem] line-clamp-2 text-sm text-slate-600">
                    {card.description || "No description provided."}
                  </p>

                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-slate-600">
                        {card.masteredCount} / {card.totalQuestions} mastered
                      </span>
                      <span
                        className={
                          isAllMastered
                            ? "font-semibold text-emerald-700"
                            : "text-slate-700"
                        }
                      >
                        {masteryPercent}%
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`${card.title} mastery progress`}
                      aria-valuenow={masteryPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isAllMastered ? "bg-emerald-500" : "bg-indigo-600"
                        }`}
                        style={{ width: `${masteryPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        card.currentStreak > 0
                          ? "border-amber-200 bg-amber-50 text-amber-800"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      <Flame
                        className={`h-3.5 w-3.5 ${
                          card.currentStreak > 0
                            ? "text-amber-500"
                            : "text-slate-400"
                        }`}
                      />
                      {card.currentStreak}d streak
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                      <CalendarDays className="h-3.5 w-3.5 text-slate-500" />
                      {card.dailyQuestionCount} / session
                    </span>
                  </div>
                </div>

                <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
                  {card.totalQuestions === 0 ? (
                    <p className="text-xs text-slate-500">
                      Add questions in Educator Mode to start practicing.
                    </p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {canStartPractice && (
                        <Link
                          to={`/student/quizzes/${card.quizId}/run?mode=${card.doneToday ? "practice" : "daily"}`}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {card.doneToday
                            ? "Practice Again"
                            : "Start Daily Quiz"}
                        </Link>
                      )}

                      {canReviewMastered && (
                        <Link
                          to={`/student/quizzes/${card.quizId}/run?mode=review_mastered`}
                          className={
                            isAllMastered
                              ? "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                              : "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                          }
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Review Mastered
                        </Link>
                      )}
                    </div>
                  )}

                  {canResetProgress && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setResettingCard(card)}
                        aria-label={`Reset Progress for ${card.title}`}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset Progress
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {resettingCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-progress-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isResetting) {
              setResettingCard(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3
              id="reset-progress-dialog-title"
              className="text-lg font-semibold text-slate-900"
            >
              Reset Progress
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to reset all mastery progress for{" "}
              <span className="font-semibold text-slate-900">
                {resettingCard.title}
              </span>
              ? Every question in this quiz will return to the active daily pool
              for{" "}
              <span className="font-semibold text-slate-900">
                {activeProfile?.name}
              </span>
              .
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setResettingCard(null)}
                disabled={isResetting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmReset()}
                disabled={isResetting}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-50"
              >
                {isResetting ? "Resetting..." : "Confirm Reset"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
