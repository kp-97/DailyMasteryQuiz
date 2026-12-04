import { GraduationCap } from "lucide-react";

export function StudentHomePage() {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
          <GraduationCap className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Student Dashboard</h2>
          <p className="text-sm text-slate-500">
            Short, repeatable daily quizzes designed to build lasting exam mastery.
          </p>
        </div>
      </div>
      <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">
        Your daily quizzes, mastery progress bars, and streaks will appear here once Milestone 3 is wired up.
      </div>
    </section>
  );
}
