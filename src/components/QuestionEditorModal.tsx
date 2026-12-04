import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import type {
  Question,
  QuestionInput,
  QuestionOptionInput,
  QuestionType,
} from "../api/questions";

interface QuestionEditorModalProps {
  isOpen: boolean;
  initialQuestion?: Question | null;
  onClose: () => void;
  onSubmit: (input: QuestionInput) => Promise<void>;
  /** Optional slot for Issue #7 private diagram/photo upload controls */
  renderMediaSlot?: (props: {
    imageFilename: string | null;
    imageAlt: string;
    onChangeImage: (filename: string | null) => void;
    onChangeAlt: (alt: string) => void;
  }) => ReactNode;
}

const DEFAULT_MCQ_OPTIONS: QuestionOptionInput[] = [
  { label: "", isCorrect: true },
  { label: "", isCorrect: false },
  { label: "", isCorrect: false },
  { label: "", isCorrect: false },
];

const TRUE_FALSE_OPTIONS: QuestionOptionInput[] = [
  { label: "True", isCorrect: true },
  { label: "False", isCorrect: false },
];

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: "Multiple Choice (Single Answer)",
  multi_select: "Multi-Select (Multiple Answers)",
  true_false: "True / False",
};

export function validateQuestionDraft(
  questionType: QuestionType,
  promptText: string,
  options: QuestionOptionInput[]
): string | null {
  if (!promptText.trim()) {
    return "Question prompt is required.";
  }

  for (let i = 0; i < options.length; i++) {
    if (!options[i].label.trim()) {
      return `Option ${i + 1} cannot be empty.`;
    }
  }

  const correctCount = options.filter((o) => o.isCorrect).length;

  if (questionType === "single_choice") {
    if (options.length < 2 || options.length > 6) {
      return "Single-choice questions must have between 2 and 6 options.";
    }
    if (correctCount !== 1) {
      return "Select exactly 1 correct option.";
    }
  } else if (questionType === "multi_select") {
    if (options.length < 2 || options.length > 6) {
      return "Multi-select questions must have between 2 and 6 options.";
    }
    if (correctCount < 1) {
      return "Select at least 1 correct option.";
    }
  } else if (questionType === "true_false") {
    if (options.length !== 2) {
      return "True/False questions must have exactly 2 options.";
    }
    if (correctCount !== 1) {
      return "Select either True or False as the correct answer.";
    }
  }

  return null;
}

export function QuestionEditorModal({
  isOpen,
  initialQuestion,
  onClose,
  onSubmit,
  renderMediaSlot,
}: QuestionEditorModalProps) {
  const isEditing = Boolean(initialQuestion);

  const [questionType, setQuestionType] = useState<QuestionType>("single_choice");
  const [promptText, setPromptText] = useState("");
  const [explanation, setExplanation] = useState("");
  const [imageFilename, setImageFilename] = useState<string | null>(null);
  const [imageAlt, setImageAlt] = useState("");
  const [options, setOptions] = useState<QuestionOptionInput[]>(DEFAULT_MCQ_OPTIONS);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (initialQuestion) {
      setQuestionType(initialQuestion.questionType);
      setPromptText(initialQuestion.promptText);
      setExplanation(initialQuestion.explanation);
      setImageFilename(initialQuestion.imageFilename);
      setImageAlt(initialQuestion.imageAlt);
      setOptions(
        initialQuestion.options.map((o) => ({
          label: o.label,
          isCorrect: o.isCorrect,
        }))
      );
    } else {
      setQuestionType("single_choice");
      setPromptText("");
      setExplanation("");
      setImageFilename(null);
      setImageAlt("");
      setOptions(DEFAULT_MCQ_OPTIONS.map((o) => ({ ...o })));
    }
    setError(null);
    setSubmitting(false);
  }, [isOpen, initialQuestion]);

  if (!isOpen) return null;

  const handleTypeChange = (nextType: QuestionType) => {
    if (nextType === questionType) return;
    setError(null);
    setQuestionType(nextType);

    if (nextType === "true_false") {
      setOptions(TRUE_FALSE_OPTIONS.map((o) => ({ ...o })));
      return;
    }

    if (questionType === "true_false") {
      setOptions(DEFAULT_MCQ_OPTIONS.map((o) => ({ ...o })));
      return;
    }

    if (nextType === "single_choice") {
      const firstCorrectIdx = options.findIndex((o) => o.isCorrect);
      const keepIdx = firstCorrectIdx >= 0 ? firstCorrectIdx : 0;
      setOptions(
        options.map((o, idx) => ({
          ...o,
          isCorrect: idx === keepIdx,
        }))
      );
    }
  };

  const handleOptionLabelChange = (index: number, label: string) => {
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, label } : o)));
  };

  const handleOptionCorrectChange = (index: number) => {
    if (questionType === "multi_select") {
      setOptions((prev) =>
        prev.map((o, i) => (i === index ? { ...o, isCorrect: !o.isCorrect } : o))
      );
    } else {
      setOptions((prev) => prev.map((o, i) => ({ ...o, isCorrect: i === index })));
    }
  };

  const handleAddOption = () => {
    if (options.length >= 6) return;
    setOptions((prev) => [...prev, { label: "", isCorrect: false }]);
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (questionType === "single_choice" && !next.some((o) => o.isCorrect)) {
        next[0] = { ...next[0], isCorrect: true };
      }
      return next;
    });
  };

  const handleMoveOption = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= options.length) return;
    setOptions((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateQuestionDraft(questionType, promptText, options);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        questionType,
        promptText: promptText.trim(),
        explanation: explanation.trim(),
        imageFilename,
        imageAlt: imageAlt.trim(),
        options: options.map((o) => ({
          label: o.label.trim(),
          isCorrect: o.isCorrect,
        })),
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="question-editor-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="question-editor-title" className="text-lg font-semibold text-slate-900">
            {isEditing ? "Edit Question" : "Add Question"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close question editor"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="question-type-select"
              className="block text-sm font-medium text-slate-700"
            >
              Question Type
            </label>
            <select
              id="question-type-select"
              value={questionType}
              onChange={(e) => handleTypeChange(e.target.value as QuestionType)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((type) => (
                <option key={type} value={type}>
                  {QUESTION_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="question-prompt-input"
              className="block text-sm font-medium text-slate-700"
            >
              Question Prompt <span className="text-red-500">*</span>
            </label>
            <textarea
              id="question-prompt-input"
              rows={3}
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              placeholder="Write the question prompt..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {renderMediaSlot &&
            renderMediaSlot({
              imageFilename,
              imageAlt,
              onChangeImage: setImageFilename,
              onChangeAlt: setImageAlt,
            })}

          <div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">
                Answer Options{" "}
                <span className="font-normal text-slate-500">
                  (
                  {questionType === "multi_select"
                    ? "check all correct answers"
                    : "select the single correct answer"}
                  )
                </span>
              </span>
              {questionType !== "true_false" && options.length < 6 && (
                <button
                  type="button"
                  onClick={handleAddOption}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Option
                </button>
              )}
            </div>

            <div className="mt-2.5 space-y-2.5">
              {options.map((opt, idx) => (
                <div
                  key={idx}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 transition ${
                    opt.isCorrect
                      ? "border-emerald-300 bg-emerald-50/50"
                      : "border-slate-200 bg-slate-50/50"
                  }`}
                >
                  <input
                    type={questionType === "multi_select" ? "checkbox" : "radio"}
                    name="correct-option"
                    checked={opt.isCorrect}
                    onChange={() => handleOptionCorrectChange(idx)}
                    aria-label={`Mark option ${idx + 1} as correct`}
                    className="h-4 w-4 accent-emerald-600"
                  />

                  <input
                    type="text"
                    value={opt.label}
                    readOnly={questionType === "true_false"}
                    onChange={(e) => handleOptionLabelChange(idx, e.target.value)}
                    placeholder={`Option ${idx + 1}`}
                    aria-label={`Option ${idx + 1} text`}
                    className={`flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none ${
                      questionType === "true_false" ? "font-medium" : ""
                    }`}
                  />

                  {questionType !== "true_false" && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMoveOption(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move option ${idx + 1} up`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveOption(idx, 1)}
                        disabled={idx === options.length - 1}
                        aria-label={`Move option ${idx + 1} down`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveOption(idx)}
                        disabled={options.length <= 2}
                        aria-label={`Remove option ${idx + 1}`}
                        className="rounded p-1 text-slate-400 hover:bg-red-100 hover:text-red-600 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="question-explanation-input"
              className="block text-sm font-medium text-slate-700"
            >
              Explanation <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="question-explanation-input"
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Shown to students immediately after they submit an answer..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? "Saving..." : isEditing ? "Save Changes" : "Add Question"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
