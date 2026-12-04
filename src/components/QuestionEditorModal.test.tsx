import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { QuestionEditorModal } from "./QuestionEditorModal";

describe("QuestionEditorModal", () => {
  it("submits a valid single-choice question", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(
      <QuestionEditorModal isOpen={true} onClose={onClose} onSubmit={onSubmit} />
    );

    await user.type(
      screen.getByLabelText(/Question Prompt/i),
      "Which organelle generates ATP?"
    );
    // Remove 2 of the 4 default options so we only fill 2
    await user.click(screen.getByLabelText("Remove option 4"));
    await user.click(screen.getByLabelText("Remove option 3"));

    await user.type(screen.getByLabelText("Option 1 text"), "Ribosome");
    await user.type(screen.getByLabelText("Option 2 text"), "Mitochondria");
    await user.click(screen.getByLabelText("Mark option 2 as correct"));
    await user.type(
      screen.getByLabelText(/Explanation/i),
      "Mitochondria are the site of oxidative phosphorylation."
    );

    await user.click(screen.getByRole("button", { name: "Add Question" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        questionType: "single_choice",
        promptText: "Which organelle generates ATP?",
        explanation: "Mitochondria are the site of oxidative phosphorylation.",
        imageFilename: null,
        imageAlt: "",
        options: [
          { label: "Ribosome", isCorrect: false },
          { label: "Mitochondria", isCorrect: true },
        ],
      });
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("adapts cleanly when switching to True/False and submits", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <QuestionEditorModal isOpen={true} onClose={vi.fn()} onSubmit={onSubmit} />
    );

    await user.selectOptions(screen.getByLabelText(/Question Type/i), "true_false");
    expect(screen.getByLabelText("Option 1 text")).toHaveValue("True");
    expect(screen.getByLabelText("Option 2 text")).toHaveValue("False");

    await user.type(screen.getByLabelText(/Question Prompt/i), "DNA is single-stranded.");
    await user.click(screen.getByLabelText("Mark option 2 as correct"));
    await user.click(screen.getByRole("button", { name: "Add Question" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          questionType: "true_false",
          options: [
            { label: "True", isCorrect: false },
            { label: "False", isCorrect: true },
          ],
        })
      );
    });
  });

  it("validates empty prompts and multi-select with zero correct answers", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <QuestionEditorModal isOpen={true} onClose={vi.fn()} onSubmit={onSubmit} />
    );

    await user.click(screen.getByRole("button", { name: "Add Question" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Question prompt is required.");
    expect(onSubmit).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText(/Question Type/i), "multi_select");
    await user.type(screen.getByLabelText(/Question Prompt/i), "Select prime numbers");
    await user.click(screen.getByLabelText("Remove option 4"));
    await user.click(screen.getByLabelText("Remove option 3"));
    await user.type(screen.getByLabelText("Option 1 text"), "2");
    await user.type(screen.getByLabelText("Option 2 text"), "4");
    // Uncheck default option 1 so 0 are checked
    await user.click(screen.getByLabelText("Mark option 1 as correct"));

    await user.click(screen.getByRole("button", { name: "Add Question" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Select at least 1 correct option."
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
