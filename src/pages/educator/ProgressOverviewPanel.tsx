import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Flame,
  Loader2,
  RefreshCw,
  Users,
} from "lucide-react";
import {
  getEducatorProgressOverview,
  type EducatorProgressOverview,
} from "../../api/progress";

interface ProgressOverviewPanelProps {
  quizId: string;
}

function formatLastPracticed(isoTimestamp: string | null): string {
  if (!isoTimestamp) {
    return "Never";
  }
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatPct(value: number): string {
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

export function ProgressOverviewPanel({ quizId }: ProgressOverviewPanelProps) {
  const [overview, setOverview] = useState<EducatorProgressOverview | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getEducatorProgressOverview(quizId);
      setOverview(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Failed to load progress overview."
      );
    } finally {
      setLoading(false);
    }
  }, [quizId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (loading) {
    return (
      <div
        className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-slate-500"
        role="status"
      >
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
        <p className="mt-3 text-sm font-medium">Loading progress overview...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800"
        role="alert"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div className="flex-1">
            <h3 className="text-sm font-semibold">
              Unable to load student progress
            </h3>
            <p className="mt-1 text-sm text-rose-700">{error}</p>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-rose-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!overview) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* Student Progress Table */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Student Progress
              </h2>
              <p className="text-xs text-slate-500">
                Mastery, accuracy, and daily streaks across{" "}
                {overview.totalQuestions}{" "}
                {overview.totalQuestions === 1 ? "question" : "questions"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {overview.students.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Users className="mx-auto h-8 w-8 text-slate-300" />
            <h3 className="mt-3 text-sm font-semibold text-slate-800">
              No student profiles yet
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Switch to Student Mode to create a student profile and start
              practicing this quiz.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-3">
                    Student
                  </th>
                  <th scope="col" className="px-5 py-3">
                    Mastery
                  </th>
                  <th scope="col" className="px-5 py-3">
                    Accuracy
                  </th>
                  <th scope="col" className="px-5 py-3">
                    Daily Streak
                  </th>
                  <th scope="col" className="px-5 py-3">
                    Last Practiced
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {overview.students.map((student) => {
                  const masteryPct =
                    student.totalQuestions > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (student.masteredCount / student.totalQuestions) *
                              100
                          )
                        )
                      : 0;
                  const isFullyMastered =
                    student.totalQuestions > 0 &&
                    student.masteredCount >= student.totalQuestions;

                  return (
                    <tr
                      key={student.studentId}
                      className="transition hover:bg-slate-50/70"
                    >
                      <td className="whitespace-nowrap px-5 py-3.5 font-medium text-slate-900">
                        {student.studentName}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isFullyMastered
                                  ? "bg-emerald-500"
                                  : "bg-indigo-600"
                              }`}
                              style={{ width: `${masteryPct}%` }}
                              role="progressbar"
                              aria-label={`${student.studentName} mastery progress`}
                              aria-valuenow={student.masteredCount}
                              aria-valuemin={0}
                              aria-valuemax={student.totalQuestions}
                            />
                          </div>
                          <span className="whitespace-nowrap text-xs font-medium text-slate-700">
                            {student.masteredCount} / {student.totalQuestions}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        {student.totalAttempts > 0 ? (
                          <div className="flex items-baseline gap-1.5">
                            <span className="font-medium text-slate-900">
                              {formatPct(student.overallAccuracyPct)}
                            </span>
                            <span className="text-xs text-slate-500">
                              ({student.totalCorrect}/{student.totalAttempts})
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            No attempts
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            student.currentStreak > 0
                              ? "bg-amber-50 text-amber-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          <Flame
                            className={`h-3.5 w-3.5 ${
                              student.currentStreak > 0
                                ? "text-amber-500"
                                : "text-slate-400"
                            }`}
                          />
                          {student.currentStreak}{" "}
                          {student.currentStreak === 1 ? "day" : "days"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                        {formatLastPracticed(student.lastPracticedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Most-Missed Questions */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-5 py-4">
          <AlertTriangle className="h-5 w-5 text-amber-500" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Most-Missed Questions
            </h2>
            <p className="text-xs text-slate-500">
              Top questions students are missing most frequently in this quiz
            </p>
          </div>
        </div>

        {overview.mostMissedQuestions.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-800">
              No missed questions yet
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Questions that students answer incorrectly will appear here to
              help you spot tricky concepts.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {overview.mostMissedQuestions.map((item, index) => (
              <li
                key={item.questionId}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-50 text-xs font-semibold text-rose-700">
                    {index + 1}
                  </span>
                  <p className="text-sm font-medium text-slate-900">
                    {item.promptText}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 pl-9 sm:pl-0">
                  <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700">
                    {item.incorrectCount} missed of {item.totalAttempts}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                    {formatPct(item.accuracyPct)} accuracy
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
