import { invoke } from "@tauri-apps/api/core";

export interface QuizSummary {
  id: string;
  title: string;
  description: string;
  dailyQuestionCount: number;
  masteryRequiredCorrect: number;
  masteryWindowSize: number;
  questionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuizInput {
  title: string;
  description: string;
  dailyQuestionCount: number;
  masteryRequiredCorrect: number;
  masteryWindowSize: number;
}

export async function listQuizzes(): Promise<QuizSummary[]> {
  return invoke<QuizSummary[]>("list_quizzes");
}

export async function getQuizDetail(quizId: string): Promise<QuizSummary> {
  return invoke<QuizSummary>("get_quiz_detail", { quizId });
}

export async function createQuiz(input: QuizInput): Promise<QuizSummary> {
  return invoke<QuizSummary>("create_quiz", { input });
}

export async function updateQuiz(
  quizId: string,
  input: QuizInput
): Promise<QuizSummary> {
  return invoke<QuizSummary>("update_quiz", { quizId, input });
}

export async function duplicateQuiz(quizId: string): Promise<QuizSummary> {
  return invoke<QuizSummary>("duplicate_quiz", { quizId });
}

export async function deleteQuiz(quizId: string): Promise<void> {
  return invoke<void>("delete_quiz", { quizId });
}
