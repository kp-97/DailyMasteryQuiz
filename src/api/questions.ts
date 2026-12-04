import { invoke } from "@tauri-apps/api/core";

export type QuestionType = "single_choice" | "multi_select" | "true_false";

export interface QuestionOption {
  id: string;
  label: string;
  isCorrect: boolean;
  sortOrder: number;
}

export interface Question {
  id: string;
  questionType: QuestionType;
  promptText: string;
  explanation: string;
  imageFilename: string | null;
  imageAlt: string;
  options: QuestionOption[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionOptionInput {
  label: string;
  isCorrect: boolean;
}

export interface QuestionInput {
  questionType: QuestionType;
  promptText: string;
  explanation: string;
  imageFilename?: string | null;
  imageAlt?: string;
  options: QuestionOptionInput[];
}

export async function listQuizQuestions(quizId: string): Promise<Question[]> {
  return invoke<Question[]>("list_quiz_questions", { quizId });
}

export async function createQuestion(
  quizId: string,
  input: QuestionInput
): Promise<Question> {
  return invoke<Question>("create_question", { quizId, input });
}

export async function updateQuestion(
  questionId: string,
  input: QuestionInput
): Promise<Question> {
  return invoke<Question>("update_question", { questionId, input });
}

export async function deleteQuestion(questionId: string): Promise<void> {
  return invoke<void>("delete_question", { questionId });
}
