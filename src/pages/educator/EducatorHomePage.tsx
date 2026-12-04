import { BookOpen } from "lucide-react";

export function EducatorHomePage() {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          <BookOpen className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Educator Studio</h2>
          <p className="text-sm text-slate-500">
            Author private quizzes, attach local diagrams, and configure mastery rules.
          </p>
        </div>
      </div>
      <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">
        Quiz authoring and question pool management will be wired up in Milestone 2.
      </div>
    </section>
  );
}
