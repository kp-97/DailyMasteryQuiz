import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  Award,
  CheckCircle2,
  Flame,
  LayoutDashboard,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { completeSession, type SessionMode, type SessionSummary } from "../../api/sessions";

interface SummaryLocationState {
  summary?: SessionSummary;
}

const MODE_LABELS: Record<SessionMode, string> = {
  daily: "Daily Quiz",
  practice: "Extra Practice",
  review_mastered: "Review Mastered",
};

export function SessionSummaryPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const location = useLocation();
  const stateSummary = (location.state as SummaryLocationState | null)?.summary ?? null;

  const [summary, setSummary] = useState<SessionSummary | null>(stateSummary);
  const [loading, setLoading] = useState(!stateSummary);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (stateSummary) {
      setSummary(stateSummary);
      setLoading(false);
      return;
    }
    if (!sessionId) {
      setError("Session ID is missing.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    completeSession(sessionId)
      .then((res) => {
        if (!cancelled) {
          setSummary(res);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sessionId, stateSummary]);

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-xs">
        Loading session summary...
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
        <p className="text-sm font-medium text-rose-700">
          {error ?? "Unable to load session summary."}
        </p>
        <Link
          to="/student"
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs ring-1 ring-slate-200 transition hover:bg-slate-50"
        >
          <LayoutDashboard className="h-4 w-4" />
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const accuracyPct =
    summary.totalQuestions > 0
      ? Math.round((summary.correctCount / summary.totalQuestions) * 100)
      : 0;
  const masteryPct =
    summary.poolTotal > 0
      ? Math.round((summary.masteredCount / summary.poolTotal) * 100)
      : 0;
  const allMastered = summary.poolTotal > 0 && summary.remainingActiveCount === 0;

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600">
            <Award className="h-8 w-8" />
          </div>
          <span className="mt-4 inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            {MODE_LABELS[summary.mode]} Complete
          </span>
          <h2 className="mt-2 text-2xl font-bold text-slate-900">
            {summary.quizTitle}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {allMastered
              ? "Incredible work — you have mastered every question in this pool!"
              : "Great job showing up for your daily practice."}
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              Session Score
            </div>
            <p className="mt-1.5 text-2xl font-bold text-slate-900">
              {summary.correctCount} / {summary.totalQuestions}
            </p>
            <p className="text-xs text-slate-500">{accuracyPct}% accuracy</p>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-700">
              <Sparkles className="h-4 w-4 text-emerald-600" />
              Newly Mastered
            </div>
            <p className="mt-1.5 text-2xl font-bold text-emerald-800">
              {summary.newlyMasteredCount}
            </p>
            <p className="text-xs text-emerald-700">
              {summary.newlyMasteredCount === 1
                ? "question graduated"
                : "questions graduated"}
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-amber-800">
              <Flame className="h-4 w-4 text-amber-500" />
              Daily Streak
            </div>
            <p className="mt-1.5 text-2xl font-bold text-amber-900">
              {summary.currentStreak}{" "}
              <span className="text-base font-semibold">
                {summary.currentStreak === 1 ? "day" : "days"}
              </span>
            </p>
            <p className="text-xs text-amber-700">Keep it going tomorrow!</p>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-slate-700">Overall Quiz Mastery</span>
            <span className="font-semibold text-slate-900">
              {summary.masteredCount} / {summary.poolTotal} mastered ({masteryPct}%)
            </span>
          </div>
          <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${masteryPct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {summary.remainingActiveCount === 0
              ? "All questions graduated from the active daily pool."
              : `${summary.remainingActiveCount} active ${
                  summary.remainingActiveCount === 1 ? "question" : "questions"
                } remaining in the daily pool.`}
          </p>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {summary.remainingActiveCount > 0 && (
            <Link
              to={`/student/quizzes/${summary.quizId}/run?mode=practice`}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <RefreshCw className="h-4 w-4" />
              Practice Again
            </Link>
          )}

          {summary.masteredCount > 0 && (
            <Link
              to={`/student/quizzes/${summary.quizId}/run?mode=review_mastered`}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-2.5 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-100"
            >
              <RotateCcw className="h-4 w-4" />
              Review Mastered
            </Link>
          )}

          <Link
            to="/student"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <LayoutDashboard className="h-4 w-4" />
            Back to Dashboard
          </Link>
        </div>
      </div>
    </section>
  );
}
